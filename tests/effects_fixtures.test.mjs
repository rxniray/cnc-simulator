import { createRequire } from "module";
import { fileURLToPath } from "url";
const require = createRequire(import.meta.url);
const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const THREE = require("three");

const { parse } = require(O + "parser/core.js");
const St = require(O + "scene/stock.js");
const { CuttingEffectsSystem } = require(O + "scene/particles.js");
const { FixtureSystem } = require(O + "scene/fixtures.js");

let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log("FAIL:", m); } };

// ── 1. Парсер: СОЖ (M07/M08/M09), задня бабка (M21/M22) та прапорець чистового проходу (finish) ──
{
  const p = parse("T1 M6\nM08\nG1 X10 Z-10 F100\nM07\nM09\nM21\nM22\nM30", "fanuc", "turn");
  const cool = p.ops.filter(o => o.t === "Coolant");
  const tail = p.ops.filter(o => o.t === "Tailstock");
  ok(cool.length === 3 && cool[0].on && !cool[0].tsc && cool[1].on && cool[1].tsc && !cool[2].on, "M08/M07/M09 розпізнаються у Coolant");
  ok(tail.length === 2 && tail[0].on && !tail[1].on, "M21/M22 розпізнаються у Tailstock");

  const turnProg = parse(`
    G0 X62 Z2
    G71 U1.5 R0.5
    G71 P10 Q20 U0.4 W0.2 F0.25
    N10 G0 X30
    G1 Z-20 F0.12
    N20 X60
    G70 P10 Q20 F0.08
    M30
  `, "fanuc", "turn");
  const roughLinear = turnProg.ops.filter(o => o.t === "Linear" && !o.finish);
  const finLinear = turnProg.ops.filter(o => o.t === "Linear" && o.finish);
  ok(roughLinear.length > 0 && finLinear.length > 0, `G71/G70 розділяє чорнові (${roughLinear.length}) та чистові (${finLinear.length}) проходи`);
}

// ── 2. Розфарбування металу та детекція контакту (didCut) у LatheStock та MillStock ──
{
  ok(
    St.surfaceHexFor("op", 1, false, false) !== St.surfaceHexFor("op", 1, false, true) &&
    St.surfaceHexFor("op", 1, false, true) !== St.surfaceHexFor("op", 1, true, true),
    "surfaceHexFor у режимі 'op' повертає різні кольори для сирого металу, чорнового та чистового проходів"
  );
  ok(
    St.surfaceHexFor("tool", 1, false, true) !== St.surfaceHexFor("tool", 2, false, true),
    "surfaceHexFor у режимі 'tool' розрізняє інструменти T1 та T2"
  );

  const ls = new St.LatheStock();
  ls.reset({ D: 60, L: 80, P: 60, Z: 0, ID: 0 });
  ok(!ls.didCut, "початково didCut === false");

  ls.apply([{ t: "Linear", from: { x: 35, y: 0, z: 2 }, to: { x: 35, y: 0, z: -10 }, line: 1, tool: 1, s: 1000, f: 100 }], 1, () => []);
  ok(!ls.didCut, "хід у повітрі не встановлює didCut");

  ls.apply([
    { t: "Linear", from: { x: 25, y: 0, z: 0 }, to: { x: 25, y: 0, z: -20 }, line: 2, tool: 1, s: 1000, f: 0.3, finish: false },
    { t: "Linear", from: { x: 24, y: 0, z: -20 }, to: { x: 24, y: 0, z: -35 }, line: 3, tool: 2, s: 1500, f: 0.1, finish: true },
  ], 2, () => []);
  ok(ls.didCut, "різання металу встановлює didCut = true");

  const meshTool = St.latheMesh(ls.outline(), 16, 0, Math.PI * 2, 30, "tool");
  ok(meshTool.col.length === meshTool.pos.length && meshTool.col.length > 0, "latheMesh генерує буфер vertex colors");

  const ms = new St.MillStock();
  ms.reset({ W: 80, H: 80, T: 20, OX: 0, OY: 0, R: 4 }, 240);
  ms.apply([
    { t: "Linear", from: { x: 20, y: 20, z: -5 }, to: { x: 50, y: 20, z: -5 }, line: 1, tool: 1, s: 2000, f: 500 },
    { t: "Linear", from: { x: 20, y: 50, z: -5 }, to: { x: 50, y: 50, z: -5 }, line: 2, tool: 2, s: 3000, f: 150, finish: true },
  ], 2, () => []);
  ok(ms.didCut, "MillStock.didCut = true після проходу в матеріалі");
  const levels = ms.getSliceLevels();
  ok(levels.length >= 1 && levels[0].paints.length === 2, "MillStock зберігає окремі CutPaint для T1 і T2");
  ok(levels[0].paints[0].tool === 1 && !levels[0].paints[0].finish, "перший CutPaint — T1 чорновий");
  ok(levels[0].paints[1].tool === 2 && levels[0].paints[1].finish, "другий CutPaint — T2 чистовий");
}

// ── 3. Система частинок (CuttingEffectsSystem): спавн стружки/СОЖ та згасання ──
{
  const fx = new CuttingEffectsSystem();
  const pts = fx.group.children[0];
  const posAttr = pts.geometry.getAttribute("position");
  const countActive = () => {
    let n = 0;
    for (let i = 0; i < posAttr.count; i++) if (posAttr.getZ(i) > -5000) n++;
    return n;
  };

  fx.update(0.016, new THREE.Vector3(10, 10, -2), "mill", false, false, false);
  ok(countActive() === 0, "без різання та СОЖ активних частинок 0");

  fx.update(0.016, new THREE.Vector3(10, 10, -2), "mill", true, true, false);
  const activeAfterCut = countActive();
  ok(activeAfterCut >= 10, "при різанні з СОЖ з'являються частинки стружки та емульсії: " + activeAfterCut);

  for (let i = 0; i < 60; i++) fx.update(0.05, new THREE.Vector3(10, 10, -2), "mill", false, false, false);
  ok(countActive() === 0, "після завершення часу життя всі частинки деактивуються");
  fx.dispose();
}

// ── 4. 3D-оснастка (FixtureSystem): лещата, 3-кулачковий патрон, задня бабка та колізії ──
{
  const fix = new FixtureSystem();
  const millOpt = { W: 80, H: 60, T: 20, OX: 0, OY: 0, R: 5 };
  fix.rebuild("mill", St.DEFAULT_TURN, millOpt, false, true);

  ok(fix.checkCollision("mill", new THREE.Vector3(40, 30, 2), 5, false) === null, "над заготовкою колізії з лещатами немає");

  const hitVise = fix.checkCollision("mill", new THREE.Vector3(40, 72, -12), 5, false);
  ok(hitVise !== null && hitVise.includes("губка лещат"), "детектовано зіткнення з губкою лещат: " + hitVise);

  const turnOpt = { D: 60, L: 100, P: 80, Z: 0, ID: 0 };
  fix.rebuild("turn", turnOpt, millOpt, false, true);
  ok(fix.checkCollision("turn", new THREE.Vector3(5, 32, 0), 3, false) === null, "без TAIL IN біля торця Z=+5 колізій немає");

  const hitChuck = fix.checkCollision("turn", new THREE.Vector3(-72, 34, 0), 3, false);
  ok(hitChuck !== null && hitChuck.includes("патрона"), "детектовано зіткнення з кулачками патрона: " + hitChuck);

  fix.rebuild("turn", turnOpt, millOpt, true, true);
  const hitTail = fix.checkCollision("turn", new THREE.Vector3(8, 4, 0), 3, false);
  ok(hitTail !== null && hitTail.includes("задньої бабки"), "при TAIL IN детектовано зіткнення з конусом задньої бабки: " + hitTail);

  const rot0 = fix.chuckSpinGroup.rotation.x;
  fix.stepSpin(0.1, true, "turn");
  ok(fix.chuckSpinGroup.rotation.x > rot0, "патрон обертається разом зі шпинделем");

  fix.dispose();
}

console.log(bad ? bad + " FAILED" : "EFFECTS & FIXTURES ALL OK");
process.exit(bad ? 1 : 0);
