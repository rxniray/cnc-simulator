import { createRequire } from "module"; import { fileURLToPath } from "url"; const require = createRequire(import.meta.url); const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const { parse, arcPoints } = require(O + "parser/core.js");
const { LatheStock, MillStock, clipWith, safeClip, clipStats, pointInMP, parseStockComment, parseStockMeta, turnOptFrom, millOptFrom, DEFAULT_TURN, DEFAULT_MILL } = require(O + "scene/stock.js");
const { PRESETS } = require(O + "data/presets.js"); const { TURN_EXAMPLES: EX } = require(O + "data/turningExamples.js");
let bad = 0; const near = (a, b, m, tol = 0.15) => { if (Math.abs(a - b) > tol) { bad++; console.log("FAIL", m, "отримано", a.toFixed(3), "очікується", b); } };
const flag = (c, m) => { if (!c) { bad++; console.log("FAIL", m); } };
const run = (code, d = "fanuc") => { const kv = parseStockComment(code), st = new LatheStock(); st.reset(turnOptFrom(kv, DEFAULT_TURN, parseStockMeta(code)));
  const p = parse(code, d, "turn"); st.apply(p.ops, p.ops.length, o => arcPoints(o, "turn")); flag(!p.diags.length, "diags " + JSON.stringify(p.diags)); return { st, p }; };
const ro = (st, z) => st.ro[Math.round(st.idx(z))], ri = (st, z) => st.ri[Math.round(st.idx(z))];
const crash = (st, n) => flag(st.crashOps.length === 0, n + ": зіткнень " + st.crashOps.length);

flag(JSON.stringify(parseStockComment("; STOCK D=50 L=100 P=80")) === '{"D":50,"L":100,"P":80}', "коментар STOCK");
let { st } = run(PRESETS.fanuc.turn);                                        // G71+G70+G76
near(ro(st, -25), 15, "fanuc z-25"); near(ro(st, -40), 20, "fanuc z-40"); near(ro(st, -10), 8.8, "fanuc різьба"); near(ro(st, -55), 30, "fanuc хвіст"); crash(st, "fanuc");
({ st } = run(EX[0].code)); near(ro(st, -5), 0, "G72 торець"); near(ro(st, -15), 20, "G72 уступ"); near(ro(st, -30), 30, "G72 хвіст"); crash(st, "G72");
({ st } = run(EX[2].code)); near(ro(st, -20), 12, "тип II кишеня"); near(ro(st, -12), 13.8, "тип II скіс"); near(ro(st, -35), 20, "тип II"); crash(st, "тип II");
({ st } = run(EX[1].code)); near(ro(st, -45), 30, "G73 хвіст"); flag(ro(st, -10) < 30 && ro(st, -10) > 5, "G73 щось знято"); crash(st, "G73");
({ st } = run(EX[4].code, "siemens")); near(ro(st, -25), 15, "CYCLE95 9"); near(ro(st, -10), 10, "CYCLE95 9 z-10"); crash(st, "CYCLE95-9");
({ st } = run(EX[5].code, "siemens")); near(ro(st, -5), 0, "CYCLE95 10"); near(ro(st, -15), 20, "CYCLE95 10 уступ"); crash(st, "CYCLE95-10");
({ st } = run(EX[6].code, "siemens")); near(ri(st, -10), 14.6, "розточ. z-10 (припуск 0.4)"); near(ri(st, -25), 9.6, "розточ. z-25 (припуск 0.4)"); near(ro(st, -10), 30, "розточ. ro"); crash(st, "розточування");
({ st } = run(EX[7].code, "fagor")); near(ro(st, -25), 15, "G69"); near(ro(st, -40), 20, "G69 z-40"); crash(st, "G69");
({ st } = run(EX[8].code, "fagor")); near(ro(st, -5), 0, "G68"); near(ro(st, -15), 20, "G68 уступ"); crash(st, "G68");
// заготовка: різ у патроні/ЗРИВ — швидкий рух у матеріал дає crash
const c = new LatheStock(); c.reset({ D: 40, L: 50, P: 50, Z: 0, ID: 0 }); const bp = parse("G0 X60 Z2\nG0 X10 Z-5", "fanuc", "turn"); c.apply(bp.ops, bp.ops.length, () => []);
flag(c.crashOps.length === 1, "G0 у матеріал має давати crash");
// ── явний тип різця / підказки циклів / внутрішнє торцеве ──
flag(parseStockMeta("; STOCK D=60 TOOL=BORING").tool === "ID", "meta TOOL=BORING");
{ const m = parseStockMeta("; STOCK D=60 TYPE=ID\n; TOOL T2=OD"); flag(m.tool === "ID" && m.tools[2] === "OD", "meta TYPE + TOOL T2"); }
({ st } = run(EX[9].code)); near(ri(st, -10), 15, "Fanuc G71 U<0 z-10"); near(ri(st, -25), 10, "Fanuc G71 U<0 z-25"); near(ro(st, -10), 30, "G71 U<0 ro"); crash(st, "G71 U<0");
({ st } = run(EX[10].code, "siemens")); near(ri(st, -5), 29.6, "VARI4 (припуск 0.4) z-5"); near(ri(st, -15), 19.6, "VARI4 z-15"); near(ri(st, -30), 5, "VARI4 хвіст"); near(ro(st, -5), 40, "VARI4 ro"); crash(st, "VARI4");
({ st } = run(EX[10].code.replace(",4,0,0,1)", ",12,0,0,1)"), "siemens")); near(ri(st, -5), 30, "VARI12 комплексне z-5"); near(ri(st, -15), 20, "VARI12 z-15"); near(ri(st, -30), 5, "VARI12 хвіст"); crash(st, "VARI12");
({ st } = run(EX[6].code.replace(",3,0,0,1)", ",7,0,0,1)"), "siemens")); near(ri(st, -10), 15, "VARI7 чистове розточування"); near(ri(st, -25), 10, "VARI7 z-25"); near(ro(st, -10), 30, "VARI7 ro не чіпається");
// чистовий ЗОВНІШНІЙ прохід по заготовці з отвором: раніше евристика бачила б «внутрішній» через малий радіус старту
({ st } = run(EX[4].code.replace("D=60 L=60", "D=60 L=60 ID=10").replace(",9,0,0,1)", ",5,0,0,1)"), "siemens")); near(ri(st, -25), 5, "VARI5: отвір не чіпається"); near(ro(st, -25), 15, "VARI5: зовнішній контур");
// явний прапорець: однакова програма, різний результат
({ st } = run(EX[11].code)); near(ri(st, -10), 10, "TOOL=BORING ri"); near(ro(st, -10), 30, "TOOL=BORING ro"); crash(st, "TOOL=BORING");
({ st } = run(EX[11].code.replace(" TOOL=BORING", ""))); flag(ro(st, -10) < 12 && ri(st, -10) === 5, "без прапорця — зовнішній різець");
({ st } = run(EX[11].code + "\n; TOOL T1=OD")); flag(ro(st, -10) < 12, "TOOL T1=OD перекриває STOCK TOOL=BORING");
// DIAMON / DIAMOF / DIAM90
const x = (code, d = "siemens") => parse(code, d, "turn").ops.filter(o => o.to).map(o => o.to.x);
near(x("DIAMON\nG0 X20 Z0")[0], 10, "DIAMON"); near(x("DIAMOF\nG0 X20 Z0")[0], 20, "DIAMOF");
near(x("DIAM90\nG90 G0 X20 Z0\nG91 G1 X-4 F100")[1], 6, "DIAM90 G91 радіус"); near(x("DIAMOF\nG0 X20\nDIAMON\nG0 X10")[1], 5, "перемикання");
// фрезер (полігональна модель MillStock: шари {zTop, zBot, material}, material = MultiPolygon)
// пресет Fanuc: заготовка X −10..70, Y −10..50, Z 20, R=3; G83 у (10,10), (40,10), (40,40) на −12; врізання в (60,50) на −3 і півколо G2 до (60,10)
const ms = new MillStock(); ms.reset(millOptFrom(parseStockComment(PRESETS.fanuc.mill), DEFAULT_MILL));
const mp = parse(PRESETS.fanuc.mill, "fanuc", "mill"); ms.apply(mp.ops, mp.ops.length, o => arcPoints(o, "mill"));
const levels = ms.getSliceLevels(), info = () => "; шари: " + JSON.stringify(levels.map(l => [l.zTop, l.zBot, l.material.length]));
// матеріал у точці (x, y) на глибині z — за шаром, що містить z, і правилом парності
const inMat = (px, py, z) => { const lv = levels.find(l => l.zTop > z && z > l.zBot); return !!lv && pointInMP(lv.material, px, py); };
// структура шарів: суцільна колонка від поверхні (0) до дна (−Z), без дір і перекриттів
flag(levels.length >= 2, "є кілька шарів" + info());
near(levels[0].zTop, 0, "верхній шар від поверхні z=0", 1e-6); near(levels[levels.length - 1].zBot, -20, "нижній шар до дна −Z", 1e-6);
flag(levels.every((l, i) => l.zTop > l.zBot && l.material.length > 0 && (i === 0 || Math.abs(levels[i - 1].zBot - l.zTop) < 1e-6)), "шари безперервні та впорядковані зверху вниз" + info());
// отвори: свердло 1 (10,10) і свердло 3 (40,40) до −12
flag(!inMat(10, 10, -11) && inMat(10, 10, -13), "свердло 1: отвір до −12"); flag(!inMat(40, 40, -11) && inMat(40, 40, -13), "свердло 3: отвір до −12");
// нова модель: поле біля поверхні — всередині заготовки й поза всіма різами (раніше тут була точка (−5, 55), яка лежить ПОЗА заготовкою Y ≤ 50)
flag(inMat(-5, 45, -1e-4), "ціле поле біля поверхні (−5, 45)" + info()); flag(inMat(-5, 45, -10), "ціле поле на глибині −10");
flag(!inMat(-5, 55, -1e-4) && !inMat(-15, 10, -1e-4), "поза габаритом заготовки матеріалу немає");
// врізання G1 Z-3 у (60,50) (беремо (60,48): сама (60,50) лежить на краю заготовки): над −3 вибрано, нижче залишився матеріал
flag(!inMat(60, 48, -1.5) && inMat(60, 48, -5), "врізання (60,48): вибрано до −3, нижче матеріал");
flag(ms.crashOps.length === 0, "mill crash " + ms.crashOps.length);
// швидкий вхід G0 у матеріал мусить давати crash; у вже вибраний отвір — ні
{ const m = new MillStock(); m.reset({ W: 40, H: 40, T: 10, OX: 0, OY: 0, R: 2 });
  const pr = parse("G90\nG0 X20 Y20 Z5\nG0 Z-5", "fanuc", "mill"); m.apply(pr.ops, pr.ops.length, o => arcPoints(o, "mill")); flag(m.crashOps.length === 1, "G0 у матеріал фрезера має давати crash");
  const pr2 = parse("G90\nG0 X20 Y20 Z5\nG1 Z-6 F100\nG0 Z5\nG0 Z-5", "fanuc", "mill"); const m2 = new MillStock(); m2.reset({ W: 40, H: 40, T: 10, OX: 0, OY: 0, R: 2 }); m2.apply(pr2.ops, pr2.ops.length, o => arcPoints(o, "mill")); flag(m2.crashOps.length === 0, "G0 у вже висвердлений отвір — без crash"); }

// ── стійкість до polygon-clipping: обгортка не кидає винятків ──
const sq = (x, y, s) => [[[[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]]]];   // MultiPolygon з одного квадрата
const area = mpl => mpl.reduce((t, poly) => t + poly.reduce((a, ring, k) => { let s2 = 0; for (let i = 0; i + 1 < ring.length; i++) s2 += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return a + (k ? -1 : 1) * Math.abs(s2) / 2; }, 0), 0);
// фейковий двигун, що падає N разів, як справжній на дотичних відрізках
const flaky = (n, err = "Unable to complete output ring starting at [-15.627068864856236, 3.374100785822792]. Last matching segment found ends at [-7.9417, 3.5022].") => { let calls = 0, seen = null;
  const e = { calls: () => calls, seen: () => seen, union: (...g) => { if (calls++ < n) throw new Error(err); seen = g; return g.flat(); }, intersection: (...g) => { if (calls++ < n) throw new Error(err); seen = g; return g[0]; }, difference: (...g) => { if (calls++ < n) throw new Error(err); seen = g; return g[0]; } }; return e; };
{ const eng = flaky(2); clipStats.retried = clipStats.failed = 0;
  let r, threw = false; try { r = clipWith(eng, "difference", [sq(0, 0, 10), sq(3, 3, 2)]); } catch { threw = true; }
  flag(!threw && r.length === 1, "clipWith: збій двигуна не кидає виняток (повтор)"); flag(clipStats.retried === 1 && clipStats.failed === 0, "clipWith: повтор відображено в clipStats " + JSON.stringify(clipStats)); }
{ const eng = flaky(1e9); clipStats.retried = clipStats.failed = 0; const w = console.warn; console.warn = () => {};
  let ru, rd, ri2, threw = false; try { ru = clipWith(eng, "union", [sq(0, 0, 10), sq(20, 0, 10)]); rd = clipWith(eng, "difference", [sq(0, 0, 10), sq(3, 3, 2)]); ri2 = clipWith(eng, "intersection", [sq(0, 0, 10), sq(5, 5, 10)]); } catch { threw = true; } console.warn = w;
  flag(!threw, "clipWith: постійний збій не кидає виняток"); flag(clipStats.failed === 3, "clipWith: деградація пораховано " + JSON.stringify(clipStats));
  flag(rd && Math.abs(area(rd) - 100) < 1e-6, "деградація difference повертає матеріал без змін"); flag(ru && ru.length >= 1, "деградація union зберігає першого"); flag(ri2 && ri2.length === 1, "деградація intersection повертає перший операнд"); }
// округлення входу: координати з шумом float64 потрапляють у двигун на сітці 1e-5; дегенеровані кільця відкидаються
{ const eng = flaky(0); const noisy = [[[[0.123456789012345, 0], [10.000000000000002, 1e-13], [10, 10.000000000000004], [0, 10], [0.123456789012345, 0]]]];
  clipWith(eng, "union", [noisy, sq(20, 0, 5)]); const g = eng.seen(); flag(g && g.every(mpl => mpl.every(poly => poly.every(ring => ring.every(([x, y]) => Math.abs(x * 1e5 - Math.round(x * 1e5)) < 1e-6 && Math.abs(y * 1e5 - Math.round(y * 1e5)) < 1e-6)))), "вхід двигуна округлено до 1e-5");
  const e2 = flaky(0); const r2 = clipWith(e2, "union", [[[[[0, 0], [5, 0], [10, 0], [0, 0]]]], sq(0, 0, 4)]); flag(r2.length === 1, "виродкове кільце (нульова площа) відкидається"); }
// справжній двигун: дотичні капсули (крок = діаметр фрези) і дробові кроки не повинні ронити рендер
{ clipStats.retried = clipStats.failed = 0; let err = null;
  try {
    for (const step of [6, 5.9999999, 6.0000001, 2.9, 0.37]) { const m = new MillStock(); m.reset({ W: 80, H: 60, T: 20, OX: -10, OY: -10, R: 3 });
      let g = "G90 G17 G21\nG0 Z5\n"; for (let i = 0, y = 0; y < 40 && i < 40; i++, y += step) g += `G0 X0 Y${y}\nG1 Z-2 F100\nG1 X60 F200\nG0 Z5\n`;
      g += "G0 X60 Y30\nG1 Z-4 F100\nG2 X60 Y10 R20 F300\nG3 X60 Y30 R20\nG0 Z50\n";
      const p = parse(g, "fanuc", "mill"); m.apply(p.ops, p.ops.length, o => arcPoints(o, "mill")); const lv = m.getSliceLevels(); if (!lv.length) throw new Error("порожні шари, крок " + step); }
  } catch (e) { err = e; }
  flag(!err, "дотичні проходи не падають: " + (err && err.message)); flag(clipStats.failed === 0, "жодна операція не деградувала: " + JSON.stringify(clipStats)); }
console.log(bad ? bad + " FAILED" : "STOCK ALL OK");
