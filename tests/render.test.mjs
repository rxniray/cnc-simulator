import { createRequire } from "module"; import { fileURLToPath } from "url"; const require = createRequire(import.meta.url); const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const { parse, arcPoints, arcSegments } = require(O + "parser/core.js");
const { MillStock, LatheStock, latheMesh, simplify, MESH_SIZE, MILL_MIN_CELL, meshSizeFor } = require(O + "scene/stock.js");
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL:", m); } };
const mn = a => { let m = Infinity; for (let i = 0; i < a.length; i++) if (a[i] < m) m = a[i]; return m; }, mx = a => { let m = -Infinity; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
const lin = (from, to, f = 100) => ({ t: "Linear", from, to, line: 1, tool: 1, s: 0, f });
const V = (x, y, z) => ({ x, y, z });
const mk = (opt, ops, arc = o => arcPoints(o, "mill")) => { const m = new MillStock(); m.reset({ W: 40, H: 40, T: 10, OX: -20, OY: -20, R: 3, ...opt }); m.apply(ops, ops.length, arc); return m; };
// білінійна вибірка карти висот
const bil = (m, arr, x, y) => { const fx = (x - m.opt.OX) / m.cx, fy = (y - m.opt.OY) / m.cy, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, g = (a, b) => arr[Math.min(m.ny - 1, b) * m.nx + Math.min(m.nx - 1, a)];
  return (1 - u) * (1 - v) * g(i, j) + u * (1 - v) * g(i + 1, j) + (1 - u) * v * g(i, j + 1) + u * v * g(i + 1, j + 1); };
// ── 8. токарка: меш обертання ──
{ const st = new LatheStock(); st.reset({ D: 40, L: 50, P: 50, Z: 0, ID: 0 });
  const p = parse("G0 X42 Z2\nG0 X20 Z2\nG1 Z-20 F0.2\nG1 X30 Z-25\nG1 Z-35\nG1 X36 Z-37\nG1 X40\nG0 X60", "fanuc", "turn"); st.apply(p.ops, p.ops.length, o => arcPoints(o, "turn"));
  const prof = st.outline(); ok(prof.length >= 6 && prof.length < 60, "профіль спрощено: " + prof.length + " точок (було ~1500)");
  for (const [segs, a, b, nm] of [[128, 0, Math.PI * 2, "повний"], [96, Math.PI / 2, Math.PI * 1.5, "розріз"]]) {
    const mesh = latheMesh(prof.map(q => ({ r: Math.max(q.r, 0), z: q.z })), segs, a, b), nv = mesh.pos.length / 3;
    ok(nv > 0 && nv % (segs + 1) === 0 && mesh.idx.length % 3 === 0, nm + ": структура меша"); ok(mesh.pos.every(Number.isFinite) && mesh.nor.every(Number.isFinite), nm + ": NaN");
    let wrong = 0, tri = 0, unitBad = 0; for (let i = 0; i < mesh.idx.length; i += 3) { const [A, B, C] = [0, 1, 2].map(k => mesh.idx[i + k]), g = k => [mesh.pos[k * 3], mesh.pos[k * 3 + 1], mesh.pos[k * 3 + 2]], a0 = g(A), b0 = g(B), c0 = g(C);
      const u = b0.map((v, k) => v - a0[k]), w = c0.map((v, k) => v - a0[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); if (l < 1e-9) continue; tri++;
      const vn = [0, 1, 2].map(j => (mesh.nor[A * 3 + j] + mesh.nor[B * 3 + j] + mesh.nor[C * 3 + j])); if (n[0] * vn[0] + n[1] * vn[1] + n[2] * vn[2] <= 0) wrong++; }
    for (let k = 0; k < nv; k++) if (Math.abs(Math.hypot(mesh.nor[k * 3], mesh.nor[k * 3 + 1], mesh.nor[k * 3 + 2]) - 1) > 1e-4) unitBad++;
    ok(wrong === 0 && tri > 0, `${nm}: ${wrong} з ${tri} трикутників мають орієнтацію проти нормалей`); ok(unitBad === 0, nm + ": нормалі не одиничні " + unitBad);
    // гострі ребра: однакова позиція — різні нормалі (уступ/торець/фаска не «розмазані»)
    const seen = new Map(); let hard = 0; for (let k = 0; k < nv; k++) { const key = [0, 1, 2].map(j => mesh.pos[k * 3 + j].toFixed(4)).join(","), nrm = [0, 1, 2].map(j => mesh.nor[k * 3 + j]); const o = seen.get(key);
      if (o && o.some(q => q[0] * nrm[0] + q[1] * nrm[1] + q[2] * nrm[2] < 0.9)) hard++; (o ?? seen.set(key, []).get(key)).push(nrm); }
    ok(hard > 0, nm + ": немає гострих ребер на зламах профілю (" + hard + ")"); console.log(`  ${nm}: ${nv} вершин, ${tri} трикутників, ${segs} сегментів, профіль ${prof.length} точок`); }
  // зовнішня циліндрична ділянка: нормаль дивиться від осі
  const mesh = latheMesh([{ r: 10, z: 0 }, { r: 10, z: -10 }, { r: 0, z: -10 }, { r: 0, z: 0 }, { r: 10, z: 0 }], 64); let out = 0; for (let k = 0; k < mesh.pos.length / 3; k++) { const r = Math.hypot(mesh.pos[k * 3], mesh.pos[k * 3 + 2]); if (r > 9.99 && mesh.nor[k * 3 + 1] === 0) { const d = (mesh.pos[k * 3] * mesh.nor[k * 3] + mesh.pos[k * 3 + 2] * mesh.nor[k * 3 + 2]) / r; if (d < 0.999) out++; } } ok(out === 0, "циліндр: нормалі радіально назовні"); }
{ const line = Array.from({ length: 1000 }, (_, i) => ({ r: 5 + (i % 2) * 1e-4, z: -i * 0.01 })); ok(simplify(line, 0.01).length === 2, "simplify прибирає шум нижче допуску"); ok(simplify([{ r: 0, z: 0 }, { r: 10, z: -1 }, { r: 10, z: -9 }, { r: 0, z: -10 }], 0.01).length === 4, "simplify зберігає кути"); }
// ── власна якість сітки ──
{ ok(meshSizeFor("custom", 1000) === 1000 && meshSizeFor("custom", 1) === 64 && meshSizeFor("custom", 1e9) === 1500 && meshSizeFor("custom", NaN) === 640 && meshSizeFor("high", 5) === 800, "meshSizeFor: обмеження та пресети"); }
console.log(bad ? bad + " FAILED" : "RENDER ALL OK"); process.exit(bad ? 1 : 0);
