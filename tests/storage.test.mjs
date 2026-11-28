import { createRequire } from "module"; import { fileURLToPath } from "url"; const require = createRequire(import.meta.url); const O = fileURLToPath(new URL("../.test-build/", import.meta.url));
const S = require(O + "storage.js");
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL:", m); } };
const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => void m.set(k, v), m }; };
{ const s = mem(); ok(S.loadSession(s) === null, "порожня сесія"); ok(S.saveSession({ code: "G1 X1", dialect: "haas", mode: "turn" }, s), "save");
  const r = S.loadSession(s); ok(r && r.code === "G1 X1" && r.dialect === "haas" && r.mode === "turn", "roundtrip сесії"); }
{ const s = mem(); s.setItem(S.K_SESSION, "{не json"); ok(S.loadSession(s) === null, "битий JSON");
  s.setItem(S.K_SESSION, JSON.stringify({ code: "x", dialect: "nope", mode: "mill" })); ok(S.loadSession(s) === null, "невідомий діалект");
  s.setItem(S.K_SESSION, JSON.stringify({ code: "x", dialect: "fanuc", mode: "lathe" })); ok(S.loadSession(s) === null, "невідомий режим");
  s.setItem(S.K_SESSION, JSON.stringify({ code: 5, dialect: "fanuc", mode: "mill" })); ok(S.loadSession(s) === null, "code не рядок"); }
{ const s = mem(); for (let i = 1; i <= 7; i++) S.addRecent(`/home/u/dir/f${i}.nc`, s, i);
  let r = S.loadRecent(s); ok(r.length === 5 && r[0].name === "f7.nc" && r[4].name === "f3.nc", "останні 5, новіші першими: " + r.map(x => x.name));
  S.addRecent("/home/u/dir/f4.nc", s, 99); r = S.loadRecent(s); ok(r.length === 5 && r[0].name === "f4.nc" && r.filter(x => x.name === "f4.nc").length === 1, "дублікат піднімається нагору");
  ok(S.baseName("C:\\a\\b\\c.tap") === "c.tap", "basename Windows"); r = S.removeRecent("/home/u/dir/f4.nc", s); ok(r.length === 4, "removeRecent"); }
{ const s = mem(); let l = S.savePreset("  Мій  ", "G1 X1", "fanuc", "mill", s, 1); ok(l.length === 1 && l[0].name === "Мій", "створення + trim");
  l = S.savePreset("Мій", "G1 X2", "fanuc", "mill", s, 2); ok(l.length === 1 && l[0].code === "G1 X2", "перезапис того ж імені");
  l = S.savePreset("Мій", "G1 X3", "fanuc", "turn", s, 3); ok(l.length === 2, "те саме ім'я в іншому режимі — окремий пресет");
  l = S.savePreset("   ", "x", "fanuc", "mill", s); ok(l.length === 2, "порожнє ім'я ігнорується");
  const id = l[0].id; l = S.deletePreset(id, s); ok(l.length === 1 && l[0].id !== id && S.loadPresets(s).length === 1, "видалення"); }
{ const bad1 = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("quota"); } };
  ok(S.loadSession(bad1) === null && S.saveSession({ code: "", dialect: "fanuc", mode: "mill" }, bad1) === false && S.loadRecent(bad1).length === 0 && S.loadPresets(bad1).length === 0, "збій сховища не кидає винятків");
  ok(S.loadSession(null) === null && S.saveSession({ code: "", dialect: "fanuc", mode: "mill" }, null) === false, "сховища немає"); }
// ── налаштування UI / симуляції ──
{ const s = mem(); const d = S.loadSettings(s); ok(d.quality === "mid" && d.motion === "60" && d.leftOpen && d.rightOpen && d.tab === "sim" && d.leftW === 400, "значення за замовчуванням");
  const v = { ...d, quality: "high", motion: "30", speed: 0.4, view: { mode: "section", turnCut: 180, axis: "y", pos: -25 }, leftW: 512, rightW: 260, leftOpen: false, rightOpen: false, tab: "set", turn: { ...d.turn, D: 45, tool: "ID" }, mill: { ...d.mill, R: 5 } };
  ok(S.saveSettings(v, s), "save"); const r = S.loadSettings(s); ok(JSON.stringify(r) === JSON.stringify(v), "roundtrip налаштувань: " + JSON.stringify(r)); }
{ const s = mem(); s.setItem(S.K_SETTINGS, JSON.stringify({ quality: "ultra", motion: 7, speed: 99, leftW: 5, rightW: 1e9, tab: "x", leftOpen: "yes", turn: { D: -3, tool: "XX" }, mill: { R: "5" } })); const r = S.loadSettings(s);
  ok(r.quality === "mid" && r.motion === "60", "невідомі значення замінюються типовими"); ok(r.speed === 10 && r.leftW === S.PANEL_MIN && r.rightW === S.PANEL_MAX, "числа обмежуються діапазоном"); ok(r.tab === "sim" && r.leftOpen === true, "tab/bool");
  ok(r.turn.D === 0.1 && r.turn.tool === undefined && r.mill.R === 3, "вкладені параметри заготовки санітизуються");
  s.setItem(S.K_SETTINGS, "{битий"); ok(S.loadSettings(s).quality === "mid", "битий JSON → типові"); ok(S.loadSettings(null).quality === "mid" && S.saveSettings(S.DEFAULT_SETTINGS, null) === false, "без сховища"); }
// режим відображення заготовки: за замовчуванням «Цільна», зберігається, некоректні значення відкидаються
{ const s = mem(); const d = S.loadSettings(s); ok(d.view.mode === "solid" && d.view.turnCut === 90 && d.view.axis === "x" && d.view.pos === 0, "типовий вигляд — Цільна: " + JSON.stringify(d.view));
  ok(S.DEFAULT_SETTINGS.view.mode === "solid", "DEFAULT_SETTINGS.view.mode = solid");
  for (const mode of ["solid", "section", "xray", "wire", "paths"]) { S.saveSettings({ ...d, view: { ...d.view, mode } }, s); ok(S.loadSettings(s).view.mode === mode, "режим " + mode + " зберігається"); }
  s.setItem(S.K_SETTINGS, JSON.stringify({ view: { mode: "ghost", turnCut: 45, axis: "z", pos: 999 } })); let r = S.loadSettings(s).view;
  ok(r.mode === "solid" && r.turnCut === 90 && r.axis === "x" && r.pos === 50, "некоректний view → типові, pos обмежено: " + JSON.stringify(r));
  s.setItem(S.K_SETTINGS, JSON.stringify({ view: { mode: "section", turnCut: 180, axis: "y", pos: -73.6 } })); r = S.loadSettings(s).view; ok(r.mode === "section" && r.turnCut === 180 && r.axis === "y" && r.pos === -50, "section/180/y, pos −50: " + JSON.stringify(r));
  s.setItem(S.K_SETTINGS, JSON.stringify({ view: { pos: 12.4 } })); ok(S.loadSettings(s).view.pos === 12, "pos округлюється до цілого %");
  s.setItem(S.K_SETTINGS, JSON.stringify({ view: "x" })); ok(S.loadSettings(s).view.mode === "solid", "view не об'єкт → Цільна");
  s.setItem(S.K_SETTINGS, JSON.stringify({ quality: "high", showStock: false, section: true })); r = S.loadSettings(s); ok(r.view.mode === "solid" && r.quality === "high", "старі налаштування (showStock/section) → Цільна, решта збережена");
  ok(S.sanitizeView(null).mode === "solid" && S.sanitizeView(undefined).pos === 0, "sanitizeView(null)"); }
// власна якість сітки: збереження, обмеження діапазону, некоректні значення
{ const s = mem(); const v = { ...S.DEFAULT_SETTINGS, quality: "custom", meshCustom: 1000 }; S.saveSettings(v, s); const r = S.loadSettings(s); ok(r.quality === "custom" && r.meshCustom === 1000, "custom зберігається");
  for (const [inp, exp] of [[5, 64], [99999, 1500], [123.6, 124], ["abc", 640], [null, 640]]) { s.setItem(S.K_SETTINGS, JSON.stringify({ quality: "custom", meshCustom: inp })); ok(S.loadSettings(s).meshCustom === exp, `meshCustom ${inp} → ${exp}`); } }
console.log(bad ? bad + " FAILED" : "STORAGE ALL OK"); process.exit(bad ? 1 : 0);
