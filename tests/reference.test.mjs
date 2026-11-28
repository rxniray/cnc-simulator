import { createRequire } from "module"; import { fileURLToPath } from "url"; const require = createRequire(import.meta.url); const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const { parse } = require(O + "parser/core.js"); const { DIALECTS } = require(O + "parser/dialects/index.js"); const { reference } = require(O + "data/reference.js");
let bad = 0, n = 0; const flag = (c, m) => { if (!c) { bad++; console.log("FAIL", m); } };
for (const d of Object.keys(DIALECTS)) for (const mode of ["mill", "turn"]) {
  const list = reference(d, mode); flag(list.length >= 15, `${d}/${mode}: замало записів (${list.length})`);
  const seen = new Set();
  for (const c of list) {
    flag(!seen.has(c.code), `${d}/${mode}: дубль ${c.code}`); seen.add(c.code);
    flag(c.desc.length >= 25 && c.title && c.syntax && c.example, `${d}/${mode} ${c.code}: порожні поля`);
    const r = parse(c.example, d, mode), real = r.diags.filter(x => !/(Контур|Підпрограму) .* не знайдено/.test(x.msg)); n++;
    if (c.sim === false) flag(r.diags.length >= 1, `${d}/${mode} ${c.code}: sim:false, але розібрано без діагностики`);
    else flag(real.length === 0, `${d}/${mode} ${c.code} "${c.example.split("\n")[0]}" → ${JSON.stringify(real)}`);
  }
}
const total = new Set(Object.keys(DIALECTS).flatMap(d => ["mill", "turn"].flatMap(m => reference(d, m).map(c => d + c.code + c.mode)))).size;
console.log(`перевірено прикладів: ${n}, унікальних записів по діалектах: ${total}`);
console.log(bad ? bad + " FAILED" : "REFERENCE ALL OK");
