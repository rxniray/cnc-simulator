import { createRequire } from "module"; import { fileURLToPath } from "url"; const require = createRequire(import.meta.url); const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const { millToolDims, insertOutline, turnHolder, INSERT } = require(O + "scene/toolDims.js"); const { opAt, opPrefix, opLength, arcPoints, parse } = require(O + "parser/core.js");
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL:", m); } }; const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
// ── фреза: діаметр = 2R ──
for (const R of [0.5, 1, 3, 6, 12]) { const d = millToolDims(R); ok(near(d.D, 2 * R) && near(d.shankR, R), `R=${R}: діаметр ${d.D}`); ok(d.cutLen >= 6 && d.shankLen >= 14 && d.nutR > d.shankR && d.bodyR >= d.nutR * 0.9 && d.total > d.cutLen + d.shankLen, `R=${R}: пропорції`); }
ok(millToolDims(0.5).flutes === 2 && millToolDims(3).flutes === 4, "кількість канавок"); ok(millToolDims(0).R > 0, "R=0 не дає виродженої фрези");
// ── пластина 80°: вістря в початку, орієнтація OD/ID ──
for (const internal of [false, true]) {
  const p = insertOutline(internal), sg = internal ? -1 : 1; ok(p.length === 4 && p[0][0] === 0 && p[0][1] === 0, "вістря в початку (X,Z програми)");
  const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1]], e2 = [p[3][0] - p[0][0], p[3][1] - p[0][1]], ang = Math.acos((e1[0] * e2[0] + e1[1] * e2[1]) / (Math.hypot(...e1) * Math.hypot(...e2))) * 180 / Math.PI;
  ok(near(ang, 80, 1e-6), "кут при вістрі 80°: " + ang); ok(near(Math.hypot(...e1), INSERT.edge) && near(Math.hypot(...e2), INSERT.edge), "ромб: рівні сторони");
  ok(p.every(q => q[1] * sg >= -1e-9), `${internal ? "ID" : "OD"}: пластина по ${internal ? "менший" : "більший"} радіус від вістря`); ok(p.every(q => q[0] >= -1e-9), "пластина лежить за вістрям у +Z (вістря веде до патрона)");
  const h = turnHolder(internal); ok(h.bar.t1 === 0 && h.bar.z0 > 0 && h.bar.z1 > h.bar.z0, "брусок за пластиною, верх на t=0"); ok(internal ? (h.bar.r1 <= 0 && h.bar.r0 < 0) : (h.bar.r0 >= 0 && h.bar.r1 > 0), `${internal ? "борштанга всередині отвору (r ≤ 0)" : "державка над вістрям (r ≥ 0)"}`);
  ok(h.post.z1 > h.bar.z1 && h.post.z0 < h.bar.z1, "різцетримач охоплює хвіст бруска"); }
ok(turnHolder(true).bar.z1 - turnHolder(true).bar.z0 > turnHolder(false).bar.z1 - turnHolder(false).bar.z0, "борштанга довша за державку");
// ── точка на ході: лінія й дуга ──
const V = (x, y, z) => ({ x, y, z });
{ const l = { t: "Linear", from: V(0, 0, 0), to: V(10, 20, -4), line: 1, tool: 1, s: 0, f: 1 }; const m = opAt(l, 0.25, "mill"); ok(near(m.x, 2.5) && near(m.y, 5) && near(m.z, -1), "лінія 25%"); ok(near(opLength(l, "mill"), Math.hypot(10, 20, 4)), "довжина лінії"); }
{ const a = { t: "Arc", from: V(10, 0, -2), to: V(-10, 0, -2), center: V(0, 0, -2), cw: false, line: 1, tool: 1, s: 0, f: 1 };
  const q = opAt(a, 0.5, "mill"); ok(near(q.x, 0, 1e-9) && near(q.y, 10, 1e-9), "півколо: середина (0,10) а не хорда: " + JSON.stringify(q)); ok(near(opLength(a, "mill"), Math.PI * 10, 1e-9), "довжина півкола");
  for (const f of [0.1, 0.37, 0.8]) { const p = opAt(a, f, "mill"); ok(near(Math.hypot(p.x, p.y), 10, 1e-9), `точка дуги на радіусі (f=${f})`); }
  const pre = opPrefix(a, 0.3, "mill"); ok(pre.t === "Arc" && near(pre.center.x, 0) && pre.cw === false, "префікс дуги лишається дугою"); const pts = arcPoints(pre, "mill", 20); ok(near(Math.hypot(pts[20].x - opAt(a, 0.3, "mill").x, pts[20].y - opAt(a, 0.3, "mill").y), 0, 1e-6), "префікс закінчується в точці 30%");
  const z = opPrefix(a, 0, "mill"); ok(z.t === "Linear" && near(z.to.x, 10), "нульовий префікс не перетворюється на повне коло"); ok(opPrefix(a, 1, "mill") === a, "повний префікс = той самий хід");
  const hz = { ...a, from: V(10, 0, 0), to: V(-10, 0, -6) }; ok(near(opAt(hz, 0.5, "mill").z, -3), "гвинтова дуга: Z лінійно"); }
{ const t = parse("G0 X40 Z2\nG2 X40 Z-20 R15 F0.1", "fanuc", "turn"), a = t.ops.find(o => o.t === "Arc"); if (a) { const m = opAt(a, 0.5, "turn"); ok(Number.isFinite(m.x) && Number.isFinite(m.z) && m.z < 2 && m.z > -20, "токарна дуга: середина між кінцями по Z: " + JSON.stringify(m)); ok(opLength(a, "turn") > 22, "довжина токарної дуги > хорди"); } else ok(false, "немає дуги в токарній програмі"); }
console.log(bad ? bad + " FAILED" : "TOOLS ALL OK"); process.exit(bad ? 1 : 0);
