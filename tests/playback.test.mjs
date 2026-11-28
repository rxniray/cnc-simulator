import { createRequire } from "module"; import { fileURLToPath } from "url"; const require = createRequire(import.meta.url); const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const { advance, durations, BASE_SPEED, MIN_DUR, MAX_DUR, IDLE_DUR, motionFps } = require(O + "playback.js"); const { parse, opAt } = require(O + "parser/core.js");
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL:", m); } };
const code = "G90 G0 X0 Y0 Z5\nG1 Z-3 F100\nG1 X100 F300\nG2 X100 Y40 I0 J20\nG0 Z5\nM30"; const p = parse(code, "fanuc", "mill"), ops = p.ops, n = ops.length;
const d = durations(ops, "mill"); ok(d.length === n && durations(ops, "mill") === d, "тривалості кешуються"); ok(d.every(x => x >= Math.min(MIN_DUR, IDLE_DUR) && x <= MAX_DUR), "тривалості в межах");
const long = ops.findIndex(o => o.t === "Linear" && Math.abs(o.to.x - 100) < 1e-9); ok(long >= 0 && d[long] > 0.6 && d[long] < 0.7, "довгий хід 100 мм ≈ 0.67 с: " + d[long]);
// суцільний рух без стрибків: на 60 FPS і швидкості 0.1× позиція на довгому відрізку змінюється мікрокроками
for (const speed of [0.1, 0.5, 1, 4]) { let idx = long, frac = 0, prev = opAt(ops[long], 0, "mill").x, maxJump = 0, frames = 0, mono = true;
  while (idx === long && frames < 1e5) { const r = advance(ops, "mill", idx, frac, 1 / 60 * speed); idx = r.idx; frac = r.frac; frames++; if (idx !== long) break; const x = opAt(ops[long], frac, "mill").x; if (x < prev) mono = false; maxJump = Math.max(maxJump, x - prev); prev = x; }
  const expect = BASE_SPEED * speed / 60; ok(mono, `x монотонний (${speed}×)`); ok(Math.abs(maxJump - expect) < 0.01, `${speed}×: макс. крок/кадр ${maxJump.toFixed(3)} мм ≈ ${expect.toFixed(3)}`);
  if (speed === 0.1) ok(maxJump <= 0.26 && frames > 300, `0.1×: ${frames} кадрів, крок ≤ 0.25 мм`); }
// сума часу = сума тривалостей; завершення; зворотної дії немає
{ let idx = 0, frac = 0, t = 0; const dt = 1 / 60, tot = Array.from(d).reduce((a, b) => a + b, 0); while (idx < n && t < 1e3) { const r = advance(ops, "mill", idx, frac, dt); ok(r.idx > idx || r.frac >= frac - 1e-12, "прогрес не йде назад"); idx = r.idx; frac = r.frac; t += dt; } ok(idx === n && frac === 0, "дійшли до кінця"); ok(Math.abs(t - tot) < 2 * dt + 1e-9, `повний час ${t.toFixed(3)} ≈ ${tot.toFixed(3)}`); }
{ const r = advance(ops, "mill", 0, 0, 1e6); ok(r.idx === n && r.frac === 0, "великий dt не виходить за межі"); const z = advance(ops, "mill", 2, 0.4, 0); ok(z.idx === 2 && z.frac === 0.4, "dt=0 — без змін"); const c = advance(ops, "mill", 999, 5, 1); ok(c.idx === n, "некоректні вхідні значення обмежуються"); }
// великий dt переходить через кілька ходів і зберігає залишок
{ const r = advance(ops, "mill", 0, 0, d[0] + d[1] + d[2] * 0.5); ok(r.idx === 2 && Math.abs(r.frac - 0.5) < 1e-9, "перехід через кілька ходів: " + JSON.stringify(r)); }
ok(motionFps("30") === 30 && motionFps("60") === 60 && motionFps("step") === 60, "FPS режимів");
console.log(bad ? bad + " FAILED" : "PLAYBACK ALL OK"); process.exit(bad ? 1 : 0);
