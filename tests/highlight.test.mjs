import { createRequire } from "module"; import { fileURLToPath } from "url"; const require = createRequire(import.meta.url); const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const { highlight, highlightLine } = require(O + "editor/highlight.js"); const { PRESETS } = require(O + "data/presets.js"); const { DIALECTS } = require(O + "parser/dialects/index.js");
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL:", m); } };
const text = h => h.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const has = (h, c, t) => h.includes(`<span class="t-${c}">${t}</span>`);
{ const h = highlightLine("N10 G1 X-5.5 Y2 Z.5 F100 S800 T0101 M3 I1 J2 K3 R4 U1 W2 #100 P1 Q2", "fanuc");
  for (const [c, t] of [["n", "N10"], ["g", "G1"], ["ax", "X-5.5"], ["ax", "Y2"], ["ax", "Z.5"], ["fst", "F100"], ["fst", "S800"], ["fst", "T0101"], ["m", "M3"], ["par", "I1"], ["par", "J2"], ["par", "K3"], ["par", "R4"], ["ax", "U1"], ["ax", "W2"], ["var", "#100"], ["var", "P1"], ["var", "Q2"]]) ok(has(h, c, t), `${c} ${t}: ${h}`); }
ok(has(highlightLine("G0X10Y20Z5"), "g", "G0") && has(highlightLine("G0X10Y20Z5"), "ax", "Y20"), "без пробілів");
ok(has(highlightLine("G1 X1 ; коментар G1 X2"), "c", "; коментар G1 X2") && !has(highlightLine("G1 X1 ; коментар G1 X2"), "g", "G1") === false, "; коментар");
{ const h = highlightLine("G1 (comment X5 M3) X2"); ok(has(h, "c", "(comment X5 M3)") && has(h, "ax", "X2") && !h.includes("t-m"), "(коментар): " + h); }
ok(has(highlightLine("O0001 (FANUC)"), "lbl", "O0001") && has(highlightLine("N5 O0010"), "lbl", "O0010") && has(highlightLine("N5 O0010"), "n", "N5"), "O-мітка");
ok(!highlightLine("G1 O5").includes("t-lbl"), "O не на початку — не мітка");
ok(!has(highlightLine("G1 N5 X1"), "n", "N5"), "N не на початку — не номер кадру");
ok(!highlightLine("TOOL CALL 1 Z S3000", "heidenhain").includes('t-ax">CALL'), "слова не розбиваються на літери");
ok(!highlightLine('CYCLE95("A:B",1,0.1)', "siemens").includes("t-c"), "Siemens: дужки — не коментар");
ok(highlightLine("G1 X1 ; <b>&", "fanuc").includes("&lt;b&gt;&amp;"), "екранування HTML");
ok(has(highlightLine("m3 s800 g1 x5"), "m", "m3") && has(highlightLine("m3 s800 g1 x5"), "ax", "x5"), "нижній регістр");
// ключова інваріанта: текст після підсвітки ідентичний вихідному (+ один пробіл), тож курсор/відступи не зсуваються
for (const d of Object.keys(DIALECTS)) for (const m of ["mill", "turn"]) { const c = PRESETS[d][m]; ok(text(highlight(c, d)) === c + " ", `${d}/${m}: текст змінився`); }
const weird = "  \tG1\t X1  \n\n/N5 G2 X<1>&\n(unclosed (\nG1 ;\n";
ok(text(highlight(weird)) === weird + " ", "табуляції / порожні рядки / незакритий коментар");
ok(highlight("a\nb").split("\n").length === 2, "кількість рядків збережена");
console.log(bad ? bad + " FAILED" : "HIGHLIGHT ALL OK"); process.exit(bad ? 1 : 0);
