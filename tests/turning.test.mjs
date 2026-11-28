import { createRequire } from "module"; import { fileURLToPath } from "url"; const require = createRequire(import.meta.url); const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const { parse } = require(O + "parser/core.js"); const { PRESETS } = require(O + "data/presets.js"); const { TURN_EXAMPLES } = require(O + "data/turningExamples.js");
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL:", m); } };
const mv = r => r.ops.filter(o => o.to);
for (const x of TURN_EXAMPLES) {
  const r = parse(x.code, x.dialect, "turn"); const c = {}; r.ops.forEach(o => c[o.t] = (c[o.t] || 0) + 1);
  ok(!r.diags.length, x.name + " diags " + JSON.stringify(r.diags)); ok(r.ops.length > 5, x.name + " порожньо");
  console.log(x.name.padEnd(52), JSON.stringify(c), r.timeSec.toFixed(0) + "s");
}
// тип II: різ у кишені (x≈12.x, z між -25 та -15)
const t2 = parse(TURN_EXAMPLES[2].code, "fanuc", "turn");
ok(mv(t2).some(o => o.t === "Linear" && o.to.x > 12 && o.to.x < 13.5 && o.to.z <= -15 && o.to.z >= -25), "тип II: немає проходів у кишені");
// G72: різ вздовж X на рівнях z
const g72 = parse(TURN_EXAMPLES[0].code, "fanuc", "turn");
ok(mv(g72).some(o => o.t === "Linear" && Math.abs(o.to.z - 0) < 1e-6 && o.to.x < 1), "G72: прохід до центру");
// U/W
const uw = mv(parse(TURN_EXAMPLES[3].code, "fanuc", "turn")); const l = uw[uw.length - 1];
ok(Math.abs(uw[2].to.x - 15) < 1e-6 && Math.abs(uw[2].to.z + 5) < 1e-6, "U/W інкремент " + JSON.stringify(uw[2].to));
// Siemens: розлом стружки -> Dwell
ok(parse(TURN_EXAMPLES[5].code, "siemens", "turn").ops.some(o => o.t === "Dwell"), "DT/DAM Dwell");
// розточування: радіус росте
const bore = mv(parse(TURN_EXAMPLES[6].code, "siemens", "turn")); ok(Math.max(...bore.map(o => o.to.x)) <= 15.01 && bore.some(o => o.t === "Linear" && o.to.x > 9 && o.to.x < 10), "розточування");
// Siemens G70/G71 = дюйм/мм, не цикли
ok(parse("G70\nG1 X1 F100", "siemens", "mill").ops[0].to.x === 25.4, "Siemens G70 = дюйм");
console.log(bad ? bad + " FAILED" : "ALL OK");
