import { createRequire } from "module"; import { fileURLToPath } from "url"; const require = createRequire(import.meta.url); const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const { parse } = require(O + "parser/core.js"); const { DIALECTS } = require(O + "parser/dialects/index.js");
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL:", m); } };
const lin = r => r.ops.filter(o => o.t === "Linear"), xs = r => lin(r).map(o => o.to.x);
const sub = `O1000
G91 G1 X5 F100
M99`;
// 1. простий виклик, підпрограма після M30
{ const r = parse(`G90 G0 X0 Y0 Z0\nM98 P1000\nG0 Z5\nM30\n${sub}`, "fanuc", "mill");
  ok(!r.diags.length, "простий виклик: diags " + JSON.stringify(r.diags)); ok(lin(r).length === 1 && lin(r)[0].to.x === 5, "один хід підпрограми");
  ok(r.ops[r.ops.length - 1].to.z === 5, "після повернення виконується кадр після M98");
  ok(lin(r)[0].line === 6, "line хід = рядок підпрограми (6), отримано " + lin(r)[0].line); }
// 2. L-повтори (відносні ходи накопичуються)
{ const r = parse(`G0 X0 Y0 Z0\nM98 P1000 L3\nM30\n${sub}`, "fanuc", "mill"); ok(JSON.stringify(xs(r)) === "[5,10,15]", "L3: " + JSON.stringify(xs(r))); ok(!r.diags.length, "L3 diags"); }
// 3. Fanuc: P31000 — 3 повтори O1000, але Haas — ні (O31000)
{ const r = parse(`G0 X0 Y0 Z0\nM98 P31000\nM30\n${sub}`, "fanuc", "mill"); ok(JSON.stringify(xs(r)) === "[5,10,15]", "P31000 Fanuc: " + JSON.stringify(xs(r))); }
{ const r = parse(`M98 P31000\nM30\n${sub}`, "haas", "mill"); ok(r.diags.length === 1 && /O31000/.test(r.diags[0].msg), "Haas: P31000 = O31000 (не знайдено)"); }
{ const r = parse(`G0 X0 Y0 Z0\nM98 P1000 L2\nM30\n${sub}`, "haas", "mill"); ok(JSON.stringify(xs(r)) === "[5,10]" && !r.diags.length, "Haas L2: " + JSON.stringify(xs(r))); }
// 4. номер із нулями та N/коментарем у мітці
{ const r = parse(`G0 X0 Y0 Z0\nM98 P0010\nM30\nN5 O0010 (SUB)\nG91 G1 X2 F10\nM99`, "iso", "mill"); ok(!r.diags.length && xs(r).join() === "2", "O0010 / N5 / коментар: " + JSON.stringify(r.diags)); }
// 5. вкладений виклик + повернення на правильний кадр
{ const r = parse(`G0 X0 Y0 Z0\nM98 P2000\nG1 Y1 F100\nM30\nO2000\nM98 P1000 L2\nG1 Y9 F100\nM99\n${sub}`, "fanuc", "mill");
  ok(!r.diags.length, "вкладені diags " + JSON.stringify(r.diags)); ok(xs(r).join() === "5,10,10,10", "вкладені: " + xs(r).join() ); }
// 6. не знайдено
{ const r = parse("M98 P7777\nM30", "fanuc", "mill"); ok(r.diags.length === 1 && r.diags[0].line === 1 && /O7777 не знайдено/.test(r.diags[0].msg), "не знайдено: " + JSON.stringify(r.diags)); }
// 7. нескінченна рекурсія — ліміт 10 рівнів, одна діагностика, скінченний час
{ const t0 = Date.now(); const r = parse(`G0 X0 Y0 Z0\nM98 P3000\nM30\nO3000\nG91 G1 X1 F100\nM98 P3000\nM99`, "fanuc", "mill");
  ok(r.diags.length === 1 && /глибину/.test(r.diags[0].msg) && /10/.test(r.diags[0].msg), "рекурсія: " + JSON.stringify(r.diags)); ok(lin(r).length === 10, "10 рівнів → 10 ходів, отримано " + lin(r).length);
  ok(Date.now() - t0 < 2000, "рекурсія не має зависати"); }
// 8. експоненційний вибух повторів зупиняється ліміт кадрів
{ const t0 = Date.now(); const r = parse(`M98 P90004000\nM30\nO4000\nM98 P90004000\nG1 X1 F1\nM99`, "fanuc", "mill"); ok(r.diags.some(d => /ліміт/.test(d.msg)) || r.diags.some(d => /глибину/.test(d.msg)), "вибух повторів: " + JSON.stringify(r.diags)); ok(Date.now() - t0 < 5000, "вибух: час"); }
// 9. M99 у головній програмі — кінець; M30 у підпрограмі — кінець усього; L0 — пропуск; M98 без P
{ const r = parse("G1 X1 F1\nM99\nG1 X2 F1", "fanuc", "mill"); ok(xs(r).join() === "1" && !r.diags.length, "M99 у main"); }
{ const r = parse("M98 P1000\nG1 X9 F1\nM30\nO1000\nG1 X1 F1\nM30", "fanuc", "mill"); ok(xs(r).join() === "1", "M30 у підпрограмі завершує все: " + xs(r).join()); }
{ const r = parse("M98 P1000 L0\nG1 X9 F1\nM30\nO1000\nG1 X1 F1\nM99", "fanuc", "mill"); ok(xs(r).join() === "9" && !r.diags.length, "L0"); }
{ const r = parse("M98 L2", "fanuc", "mill"); ok(r.diags.length === 1 && /без параметра P/.test(r.diags[0].msg), "M98 без P"); }
// 10. діагностики в тілі підпрограми не дублюються при повторах
{ const r = parse(`M98 P1000 L3\nM30\nO1000\nG999\nM99`, "fanuc", "mill"); ok(r.diags.length === 1, "дедуплікація діагностик: " + r.diags.length); }
// 11. токарка: U/W у підпрограмі (X — діаметр, U/2 по радіусу)
{ const r = parse(`G0 X40 Z2\nM98 P5 L2\nM30\nO0005\nG1 U-2 W-1 F0.2\nM99`, "fanuc", "turn"); const m = lin(r);
  ok(m.length === 2 && Math.abs(m[1].to.x - 18) < 1e-9 && Math.abs(m[1].to.z - 0) < 1e-9, "токарка L2: " + JSON.stringify(m.map(o => o.to))); }
// 12. діалекти без підпрограм M98/M99
for (const d of ["siemens", "okuma", "fagor", "heidenhain"]) ok(DIALECTS[d].noSubs, d + ": noSubs");
console.log(bad ? bad + " FAILED" : "SUBPROGRAMS ALL OK");
process.exit(bad ? 1 : 0);
