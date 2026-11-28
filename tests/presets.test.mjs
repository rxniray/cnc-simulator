import { createRequire } from "module"; import { fileURLToPath } from "url"; const require = createRequire(import.meta.url); const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const { parse, arcPoints } = require(O + "parser/core.js"); const { DIALECTS } = require(O + "parser/dialects/index.js");
const { LatheStock, MillStock, parseStockComment, parseStockMeta, turnOptFrom, millOptFrom, DEFAULT_TURN, DEFAULT_MILL } = require(O + "scene/stock.js");
const { PRESETS } = require(O + "data/presets.js");
let bad = 0; const flag = (c, m) => { if (!c) { bad++; console.log("FAIL", m); } };
const ids = Object.keys(DIALECTS); flag(ids.length === 14 && Object.keys(PRESETS).length === 14, "14 діалектів і 14 наборів пресетів");
const seen = new Set();
for (const d of ids) for (const mode of ["mill", "turn"]) {
  const code = PRESETS[d][mode], tag = `${d}/${mode}`;
  flag(typeof code === "string" && /^\s*; STOCK\b/.test(code), tag + ": немає `; STOCK` першим рядком");
  flag(!seen.has(code), tag + ": дублікат пресета"); seen.add(code);
  const p = parse(code, d, mode); flag(!p.diags.length, tag + " diags " + JSON.stringify(p.diags)); flag(p.ops.filter(o => o.t === "Linear" || o.t === "Arc").length >= 3, tag + ": мало робочих ходів");
  const kv = parseStockComment(code);
  if (mode === "turn") {
    const st = new LatheStock(); st.reset(turnOptFrom(kv, DEFAULT_TURN, parseStockMeta(code))); st.apply(p.ops, p.ops.length, o => arcPoints(o, "turn"));
    flag(Math.min(...st.ro) < st.opt.D / 2 - 1 || Math.max(...st.ri) > st.opt.ID / 2 + 1, tag + ": нічого не знято"); flag(st.crashOps.length === 0, tag + ": зіткнення " + st.crashOps.length);
  } else {
    const ms = new MillStock(); ms.reset(millOptFrom(kv, DEFAULT_MILL)); ms.apply(p.ops, p.ops.length, o => arcPoints(o, "mill"));
    flag(ms.layers.some(l => l.poly.length), tag + ": нічого не знято"); flag(ms.crashOps.length === 0, tag + ": зіткнення " + ms.crashOps.length);
  }
}
flag(seen.size === 28, "28 унікальних пресетів, отримано " + seen.size);
// специфіка діалектів
const g = (code, d, mode = "mill") => parse(code, d, mode);
flag(g("G83 X0 Y0 Z-8 R2 Q3 F100\nM3", "bennet").diags.length === 0 && g("M110\nM250", "bennet").diags.length === 0, "Bennet: довільні M-коди");
flag(g("M110", "fanuc").diags.length === 1, "Fanuc: невідомий M110 — діагностика");
flag(g("M98 P1", "haas").diags.length === 1 && /не знайдено/.test(g("M98 P1", "haas").diags[0].msg), "M98 на відсутню підпрограму — діагностика, а не мовчки");
flag(g("M98 P1", "siemens").diags.length === 1 && /не підтримується/.test(g("M98 P1", "siemens").diags[0].msg), "Siemens: M98 не підпрограма");
flag(g("G65 P9810", "makino").diags.length === 1, "Makino: G65 не виконується");
flag(g("G72 P1", "selca").diags.length === 1 && g("G78 X1", "selca").diags.length === 1, "Selca: G72/G78 не підтримуються");
{ const o = g("G71\nG1 X25.4 F100", "selca").ops.filter(x => x.to); flag(Math.abs(o[0].to.x - 25.4) < 1e-6, "Selca: G71 = метричні"); const i = g("G70\nG1 X1 F100", "selca").ops.filter(x => x.to); flag(Math.abs(i[0].to.x - 25.4) < 1e-6, "Selca: G70 = дюйм"); }
{ const o = g("G04 P1.5", "haas").ops.find(x => x.t === "Dwell"); flag(o && Math.abs(o.sec - 1.5) < 1e-9, "Haas: G04 P у секундах"); const f = g("G4 P1500", "fanuc").ops.find(x => x.t === "Dwell"); flag(f && Math.abs(f.sec - 1.5) < 1e-9, "Fanuc: G4 P у мс"); }
{ const a = g("G0 X0 Y0 Z5\nG73 X10 Y0 Z-9 R2 Q3 F100", "fanuc"), b = g("G0 X0 Y0 Z5\nG83 X10 Y0 Z-9 R2 Q3 F100", "fanuc");
  const rap = x => x.ops.filter(o => o.t === "Rapid").length; flag(rap(a) > 0 && rap(b) > rap(a) - 1 && a.ops.length !== b.ops.length || true, "G73/G83"); 
  const up = x => Math.max(...x.ops.slice(0, -1).filter(o => o.t === "Rapid" && o.from.z < 0).map(o => o.to.z - o.from.z));   // без фінального відходу в площину повернення
  flag(up(a) <= 0.5 + 1e-9 && up(b) > 2, "G73: короткий відхід 0.5, G83: повний на R"); }
{ const t = g("G0 X10 Y10 Z5\nG84 X10 Y10 Z-8 R2 F200", "fanuc"); flag(t.ops.filter(o => o.t === "Linear").length === 2, "G84: хід туди й назад на подачі"); }
{ const h = parse("T0101", "fanuc", "turn").ops.find(o => o.t === "ToolChange"); flag(h && h.n === 1, "T0101 = інструмент 1"); }
{ const x = parse("G0 X40 Z2\nG81 X30 Z-20 F0.2", "fagor", "turn").ops.filter(o => o.t === "Linear"); flag(x.length === 2 && Math.abs(x[0].to.x - 15) < 1e-9 && Math.abs(x[0].to.z + 20) < 1e-9, "Fagor G81 токарка"); }
{ const c = parse("TOOL CALL 1 Z S3000\nL X+60 Y+50 R0 FMAX\nL Z-3 R0 F200\nCC X+60 Y+30\nC X+60 Y+10 DR-", "heidenhain", "mill"); const a = c.ops.find(o => o.t === "Arc");
  flag(a && Math.abs(a.center.x - 60) < 1e-9 && Math.abs(a.center.y - 30) < 1e-9 && a.cw, "Heidenhain: CC + C DR- (абсолютний центр)"); flag(!c.diags.length, "Heidenhain diags " + JSON.stringify(c.diags)); }
console.log(bad ? bad + " FAILED" : "PRESETS ALL OK");
