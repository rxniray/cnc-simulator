import { createRequire } from "module"; import { fileURLToPath } from "url"; const require = createRequire(import.meta.url); const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const St = require(O + "scene/stock.js"), { latheMesh } = St;
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL:", m); } }; const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const len = es => es.reduce((s, e) => s + Math.hypot(e.a1 - e.a0, e.z1 - e.z0), 0);

// ── 1. значення за замовчуванням і константи ──
ok(St.DEFAULT_VIEW.mode === "solid", "за замовчуванням — цільна деталь"); ok(near(St.XRAY_OPACITY, 0.35), "рентген: opacity 0.35");
ok(JSON.stringify(St.VIEW_MODES) === '["solid","section","xray","wire","paths"]', "режими: " + St.VIEW_MODES); ok(St.SECTION_POS_MIN === -50 && St.SECTION_POS_MAX === 50, "діапазон повзунка ±50%");

// ── 2. токарка: кути вирізу узгоджені з геометрією latheMesh ──
{ const full = St.lathePhi({ ...St.DEFAULT_VIEW, mode: "solid" }); ok(near(full.len, Math.PI * 2) && full.caps.length === 0, "цільна: 360°, без граней зрізу");
  for (const mode of ["xray", "wire", "paths"]) ok(St.lathePhi({ ...St.DEFAULT_VIEW, mode }).len === Math.PI * 2, mode + ": без вирізу");
  const prof = [{ r: 10, z: 0 }, { r: 10, z: -20 }, { r: 0, z: -20 }, { r: 0, z: 0 }, { r: 10, z: 0 }];
  for (const [cut, deg] of [[90, 270], [180, 180]]) {
    const ph = St.lathePhi({ ...St.DEFAULT_VIEW, mode: "section", turnCut: cut }); ok(near(ph.len * 180 / Math.PI, deg), `виріз ${cut}°: залишається ${deg}°`);
    const m = latheMesh(prof, 64, ph.start, ph.len); let wrong = 0;   // локальна (x,y,z) = (r·sinφ, z, r·cosφ) → сцена y = −x, z = z
    for (let i = 0; i < m.pos.length; i += 3) { const sy = -m.pos[i], sz = m.pos[i + 2], removed = cut === 90 ? (sy < -1e-5 && sz > 1e-5) : sy < -1e-5; if (removed) wrong++; }
    ok(wrong === 0, `виріз ${cut}°: ${wrong} вершин у видаленому секторі (y<0${cut === 90 ? ", z>0" : ""})`);
    ok(ph.caps.length === 2, "дві грані зрізу");
    for (const a of ph.caps) { const sy = -Math.sin(a) * 10, sz = Math.cos(a) * 10; ok(sy <= 1e-9 && (cut === 180 || sz >= -1e-9), `грань зрізу φ=${(a * 180 / Math.PI).toFixed(0)}° лежить на межі видаленого сектора (${sy.toFixed(1)}, ${sz.toFixed(1)})`); }
    // межі видимого діапазону збігаються з гранями зрізу
    ok(near(ph.start, ph.caps[0]) && near((ph.start + ph.len) % (Math.PI * 2), ph.caps[1] % (Math.PI * 2)), "грані = межі діапазону φ"); } }

// ── 3. площина перерізу фрезера ──
{ const o = { W: 80, H: 40, T: 20, OX: -20, OY: -10, R: 3 };
  ok(near(St.sectionCoord(o, "x", 0), 20), "X, 0% = центр (20)"); ok(near(St.sectionCoord(o, "y", 0), 10), "Y, 0% = центр (10)");
  ok(near(St.sectionCoord(o, "x", 25), 40), "X +25% = центр + 0.25·W"); ok(near(St.sectionCoord(o, "y", -25), 0), "Y −25% = центр − 0.25·H");
  ok(St.sectionCoord(o, "x", 50) < 60 && St.sectionCoord(o, "x", 50) > 59.99, "X +50% — біля краю, але всередині"); ok(St.sectionCoord(o, "x", -50) > -20 && St.sectionCoord(o, "x", -50) < -19.99, "X −50%");
  ok(near(St.sectionCoord(o, "x", 999), St.sectionCoord(o, "x", 50)) && near(St.sectionCoord(o, "x", NaN), 20), "обмеження й NaN"); }

// ── 4. перетини, інтервали ──
{ const mp = [[rect(-20, -20, 20, 20), rect(-5, -5, 5, 5)]];   // брусок 40×40 з квадратним отвором 10×10
  const a = St.crossIntervals(mp, "x", 0); ok(a.length === 2 && near(a[0][0], -20) && near(a[0][1], -5) && near(a[1][0], 5) && near(a[1][1], 20), "x=0 через отвір: два інтервали " + JSON.stringify(a));
  const b = St.crossIntervals(mp, "y", 12); ok(b.length === 1 && near(b[0][0], -20) && near(b[0][1], 20), "y=12 поза отвором: суцільний інтервал");
  ok(St.crossIntervals(mp, "x", 25).length === 0 && St.crossIntervals(mp, "x", -25).length === 0, "площина поза заготовкою — порожньо");
  ok(St.crossIntervals([[rect(0, 0, 10, 10)], [rect(20, 0, 30, 10)]], "x", 5).length === 1 && St.crossIntervals([[rect(0, 0, 10, 10)], [rect(20, 0, 30, 10)]], "y", 5).length === 2, "два окремі полігони");
  const d = St.ivDiff([[0, 10], [20, 30]], [[0, 30]]); ok(d.length === 1 && near(d[0][0], 10) && near(d[0][1], 20), "ivDiff " + JSON.stringify(d)); ok(St.ivDiff([[0, 5]], [[0, 5]]).length === 0, "ivDiff однакових = ∅"); }

// ── 5. переріз по шарах: заливка + контур без внутрішніх швів ──
{ const L1 = { zTop: 0, zBot: -4, material: [[rect(-20, -20, 20, 20), rect(-5, -5, 5, 5)]] }, L2 = { zTop: -4, zBot: -10, material: [[rect(-20, -20, 20, 20)]] };
  const c = St.millSection([L1, L2], "x", 0);
  ok(c.rects.length === 3, "3 прямокутники (2 над кишенею + 1 під нею): " + c.rects.length);
  const area = c.rects.reduce((s, r) => s + (r.a1 - r.a0) * (r.z1 - r.z0), 0); ok(near(area, 30 * 4 + 40 * 6), "площа перерізу " + area + " = 360");
  ok(near(len(c.edges), 108), "периметр контуру 108 (кишеня 10×4 включена): " + len(c.edges).toFixed(2));
  ok(!c.edges.some(e => near(e.z0, -4) && near(e.z1, -4) && (e.a0 < -5 + 1e-9 || e.a1 > 5 - 1e-9) && !(e.a0 >= -5 - 1e-9 && e.a1 <= 5 + 1e-9)), "на стику шарів горизонтальний контур — лише дно кишені");
  const S = St.millSection([{ zTop: 0, zBot: -5, material: [[rect(-20, -20, 20, 20)]] }, { zTop: -5, zBot: -10, material: [[rect(-20, -20, 20, 20)]] }], "y", 3);
  ok(S.rects.length === 2 && S.edges.length === 6 && !S.edges.some(e => near(e.z0, -5) && near(e.z1, -5)), "однакові шари: шва на стику немає (" + S.edges.length + " ребер)");
  ok(near(len(S.edges), 40 * 2 + 10 * 2), "периметр суцільного бруска 40×10");
  ok(St.millSection([], "x", 0).rects.length === 0 && St.millSection([L1], "x", 99).rects.length === 0, "порожньо, якщо немає матеріалу / площина поза деталлю");
  const sy = St.millSection([L1], "y", 0); ok(sy.rects.length === 2 && near(sy.rects[0].a0, -20) && near(sy.rects[0].a1, -5), "вісь Y: інтервали вздовж X"); }

// ── 6. камера ──
{ for (const asp of [2, 1, 0.5]) { const r = 100, d = St.fitDistance(r, 50, asp), v = 50 * Math.PI / 180, h = 2 * Math.atan(Math.tan(v / 2) * asp);
    ok(Math.asin(r / d) < Math.min(v, h) / 2, `сфера r=${r} вміщується в кадр при aspect ${asp} (d=${d.toFixed(0)})`); }
  ok(St.fitDistance(100, 50, 0.5) > St.fitDistance(100, 50, 2), "на вузькому екрані камера далі"); ok(St.fitDistance(0, 50, 1) >= 1, "мінімальна відстань");
  const bt = St.stockBox("turn", { D: 60, L: 100, P: 80, Z: 0, ID: 0 }, St.DEFAULT_MILL), bm = St.stockBox("mill", St.DEFAULT_TURN, { W: 80, H: 40, T: 20, OX: -20, OY: -10, R: 3 });
  ok(bt.min[0] <= -100 && bt.max[0] === 0 && bt.max[1] >= 30, "габарит токарки включає всю довжину й патрон: " + JSON.stringify(bt));
  ok(bm.min[0] <= -20 && bm.max[0] >= 60 && bm.min[1] <= -10 && bm.max[1] >= 30 && bm.min[2] <= -20 && bm.max[2] === 0, "габарит фрезера: " + JSON.stringify(bm));
  const D = St.CAM_DIRS; ok(Object.keys(D).sort().join() === "fit,front,iso,side,top", "ракурси: " + Object.keys(D));
  ok(D.top[2] > 0 && Math.abs(D.top[0]) < 1e-9 && Math.abs(D.top[1]) < 0.01, "зверху: уздовж −Z"); ok(D.front[1] < 0 && D.front[0] === 0 && D.front[2] === 0, "спереду: з −Y"); ok(D.side[0] > 0 && D.side[1] === 0 && D.side[2] === 0, "збоку: з +X");
  ok(D.iso.every(Number.isFinite) && D.iso[2] > 0 && D.iso[1] < 0 && D.iso[0] > 0, "ізометрія зверху-спереду-справа"); ok(JSON.stringify(D.fit) === JSON.stringify(D.iso), "Fit — ізометричний напрямок"); }
console.log(bad ? bad + " FAILED" : "VIEW ALL OK"); process.exit(bad ? 1 : 0);
