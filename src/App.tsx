import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { parse, Mode } from "./parser/core";
import { DIALECTS } from "./parser/dialects";
import { DialectId } from "./parser/dialects/types";
import { PRESETS } from "./data/presets";
import { TURN_EXAMPLES } from "./data/turningExamples";
import { reference } from "./data/reference";
import { loadSession, saveSession, loadRecent, addRecent, removeRecent, loadPresets, savePreset, deletePreset, baseName,
  loadSettings, saveSettings, DEFAULT_SETTINGS, PANEL_MIN, PANEL_MAX, Settings, Tab } from "./storage";
import { CodeEditor } from "./editor/CodeEditor";
import { DialectSelect, BrandLogo } from "./components/DialectSelect";
import { CncConsole } from "./components/CncConsole";
import { SimScene } from "./scene/SimScene";
import { parseStockComment, parseStockMeta, turnOptFrom, millOptFrom, ToolSide, MeshQuality, MESH_LEVELS, MESH_CUSTOM_MIN, MESH_CUSTOM_MAX, MILL_MIN_CELL,
  MillStockOpt, ViewOpt, ViewMode, VIEW_MODES, TurnCut, SectionAxis, CamPreset, SECTION_POS_MIN, SECTION_POS_MAX, sectionCoord, STOCK_COLOR_MODES, StockColorMode } from "./scene/stock";
import { advance, motionFps, Motion, MOTIONS } from "./playback";

const EXT = ["nc", "tap", "gcode", "mpf", "spf", "h", "eia", "iso", "pim", "txt"];
const QUALITY_LABEL: Record<MeshQuality, string> = { low: "Низька / Швидко — 240×240", mid: "Середня — 480×480", high: "Висока / Гладка — 800×800", custom: "Користувацька" };
const MOTION_LABEL: Record<Motion, string> = { step: "Покроково (один рядок коду за тик)", "30": "Плавно · 30 FPS", "60": "Плавно · 60 FPS" };
const MOTION_HINT: Record<Motion, string> = {
  step: "Інструмент стрибає від точки до точки — найменше навантаження.",
  "30": "Довгі відрізки й дуги проходяться мікрокроками, 30 кадрів/с.",
  "60": "Максимально плавний рух без ривків, навіть на швидкості 0.1×.",
};
const TABS: { id: Tab; label: string; icon: string }[] = [{ id: "code", label: "Код", icon: "⌨" }, { id: "sim", label: "3D Сцена", icon: "🧊" }, { id: "ref", label: "Довідник", icon: "📖" }, { id: "set", label: "Налаштування", icon: "⚙" }];
const btn = "px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-sm";

/** Реактивний media query (для переключення мобільної/десктопної розкладки). */
function useMedia(q: string) {
  const [m, setM] = useState(() => typeof matchMedia !== "undefined" && matchMedia(q).matches);
  useEffect(() => { const mq = matchMedia(q), f = () => setM(mq.matches); mq.addEventListener("change", f); f(); return () => mq.removeEventListener("change", f); }, [q]);
  return m;
}

export default function App() {
  const [boot] = useState(() => loadSession());                      // відновлення сесії (localStorage)
  const [cfg, setCfg] = useState<Settings>(() => loadSettings());     // налаштування: якість, плавність, заготовка, розкладка
  const upd = useCallback((p: Partial<Settings>) => setCfg(c => ({ ...c, ...p })), []);
  const { quality, meshCustom, motion, speed, view, leftOpen, rightOpen, tab } = cfg, mt = cfg.turn, mm = cfg.mill;
  const isMobile = useMedia("(max-width: 767px)");
  const [dialect, setDialect] = useState<DialectId>(boot?.dialect ?? "fanuc");
  const [mode, setMode] = useState<Mode>(boot?.mode ?? "mill");
  const [code, setCode] = useState(boot?.code ?? PRESETS.fanuc.mill);
  const [recent, setRecent] = useState(() => loadRecent()), [userPresets, setUserPresets] = useState(() => loadPresets());
  const [presetSel, setPresetSel] = useState(""), [naming, setNaming] = useState<string | null>(null), [delArm, setDelArm] = useState(false), [fileMsg, setFileMsg] = useState("");
  const [step, setStep] = useState(0), [playing, setPlaying] = useState(false);
  const [q, setQ] = useState(""), [showSet, setShowSet] = useState(false);
  const [crash, setCrash] = useState<number[]>([]);
  type SnapKind = "center" | "edge" | "corner" | "mid" | "surface";
  type Pt3 = { x: number; y: number; z: number; kind: SnapKind; dia?: number; depth?: number; angle?: number };
  const SNAP_BADGE: Record<SnapKind, string> = { center: "⊕ Центр", edge: "◯ Кромка", corner: "⬦ Кут", mid: "◈ Середина", surface: "● Поверхня" };
  const [rulerOn, setRulerOn] = useState(false);
  const [hoverPt, setHoverPt] = useState<Pt3 | null>(null);
  const [meas, setMeas] = useState<{ a: Pt3 | null; b: Pt3 | null }>({ a: null, b: null });
  const ptrDown = useRef<{ x: number; y: number } | null>(null);
  const lastPtr = useRef<{ x: number; y: number } | null>(null);
  const toggleRuler = () => setRulerOn(on => {
    if (on) { sim.current?.clearRuler(); setHoverPt(null); setMeas({ a: null, b: null }); lastPtr.current = null; }
    return !on;
  });
  const clearMeas = () => { sim.current?.clearRuler(); setMeas({ a: null, b: null }); };
  useEffect(() => {
    if (!rulerOn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Shift" && lastPtr.current) {
        setHoverPt(sim.current?.pickSurface(lastPtr.current.x, lastPtr.current.y, e.type === "keydown") ?? null);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); };
  }, [rulerOn]);

  const [scrollToLine, setScrollToLine] = useState<{ line: number; seq: number } | null>(null);
  const [consoleMode, setConsoleMode] = useState(false);
  const kv = useMemo(() => parseStockComment(code), [code]);          // `; STOCK D=50 L=100 P=80` має пріоритет над полями
  const meta = useMemo(() => parseStockMeta(code), [code]);          // TOOL=BORING / `; TOOL T2=ID`
  const turnOpt = useMemo(() => turnOptFrom(kv, mt, meta), [kv, mt, meta]);
  const millOpt = useMemo(() => millOptFrom(kv, mm), [kv, mm]);
  const host = useRef<HTMLDivElement>(null), sim = useRef<SimScene>();
  const prog = useMemo(() => parse(code, dialect, mode), [code, dialect, mode]);
  const nOps = prog.ops.length;
  const smooth = motion !== "step";
  // «виконується зараз»: у плавному режимі під час відтворення — хід, що йде (ops[step]), інакше — останній виконаний
  const execOp = playing && smooth ? prog.ops[Math.min(step, nOps - 1)] : prog.ops[Math.min(step, nOps) - 1];

  // ── позиція відтворення: idx (виконано ходів) + frac (частка поточного ходу) живуть у ref, щоб кадри анімації не перерендерювали React ──
  const idxRef = useRef(0), fracRef = useRef(0), stepRef = useRef(step), speedRef = useRef(speed), readout = useRef<HTMLSpanElement>(null), progBar = useRef<HTMLInputElement>(null), liveStepRef = useRef(false), lastUiSync = useRef(0);
  stepRef.current = step; speedRef.current = speed;
  const seek = (n: number) => { idxRef.current = n; fracRef.current = 0; stepRef.current = n; setStep(n); };
  const updateReadout = () => {
    const el = readout.current, sc = sim.current; if (!el || !sc) return;
    const i = idxRef.current, o = fracRef.current > 0 ? prog.ops[i] : prog.ops[i - 1], p = sc.pos;
    el.textContent = `T${o?.tool ?? 0} S${o?.s ?? 0} F${(o?.f ?? 0).toFixed(0)} | X${p.x.toFixed(2)}${mode === "mill" ? ` Y${p.y.toFixed(2)}` : ""} Z${p.z.toFixed(2)} | ⏱ ${prog.timeSec.toFixed(1)}с`;
  };

  useEffect(() => { if (host.current && !sim.current) sim.current = new SimScene(host.current); return () => { sim.current?.dispose(); sim.current = undefined; }; }, []);
  useEffect(() => {
    const sc = sim.current; if (!sc) return;
    sc.resize(); sc.setStock(turnOpt, millOpt, quality, meshCustom); sc.setView(view); sc.fps = motionFps(motion);
    if (liveStepRef.current) { liveStepRef.current = false; return; }
    const idx = Math.min(step, nOps); if (idx !== idxRef.current) { idxRef.current = idx; fracRef.current = 0; }
    sc.draw(prog.ops, idx, mode, fracRef.current, false);
    const c = sc.crashLines(); setCrash(p => p.join() === c.join() ? p : c);
    updateReadout();
  }, [prog, step, mode, tab, isMobile, leftOpen, rightOpen, consoleMode, turnOpt, millOpt, view, quality, meshCustom, motion]);
  useEffect(() => { if (sim.current) sim.current.spin = playing && (execOp?.s ?? 0) > 0; }, [playing, execOp?.s]);

  // ── автозбереження: сесія (код/діалект/режим) і налаштування ──
  const latest = useRef({ code, dialect, mode }); latest.current = { code, dialect, mode };
  const cfgRef = useRef(cfg); cfgRef.current = cfg;
  useEffect(() => { const id = setTimeout(() => saveSession(latest.current), 300); return () => clearTimeout(id); }, [code, dialect, mode]);
  useEffect(() => { const id = setTimeout(() => saveSettings(cfg), 300); return () => clearTimeout(id); }, [cfg]);
  useEffect(() => {
    const flush = () => { saveSession(latest.current); saveSettings(cfgRef.current); };
    window.addEventListener("pagehide", flush); window.addEventListener("beforeunload", flush);
    return () => { window.removeEventListener("pagehide", flush); window.removeEventListener("beforeunload", flush); };
  }, []);

  // ── відтворення ──
  useEffect(() => {
    if (!playing) return;
    const ops = prog.ops;
    if (idxRef.current >= ops.length) seek(0);                        // ▶ в кінці програми — з початку
    if (motion === "step") {                                          // «покроково»: один хід за тик, без підкроків
      const id = setInterval(() => { const s = idxRef.current; if (s >= ops.length) { setPlaying(false); return; } seek(s + 1); }, 100 / speed);
      return () => clearInterval(id);
    }
    const sc = sim.current; if (!sc) return;
    const interval = 1000 / motionFps(motion); let raf = 0, last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = now - last; if (dt < interval - 2) return; last = now;
      const r = advance(ops, mode, idxRef.current, fracRef.current, Math.min(dt, 100) / 1000 * speedRef.current);   // програмний час → (хід, частка ходу)
      idxRef.current = r.idx; fracRef.current = r.frac;
      sc.draw(ops, r.idx, mode, r.frac, true); updateReadout();
      if (progBar.current) progBar.current.value = String(r.idx);
      if (r.idx !== stepRef.current && (now - lastUiSync.current > 90 || r.idx >= ops.length)) { lastUiSync.current = now; stepRef.current = r.idx; liveStepRef.current = true; setStep(r.idx); }
      if (r.idx >= ops.length) setPlaying(false);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, motion, prog, mode, motion === "step" ? speed : 0]);

  // ── файли / пресети ──
  const loadPath = async (p: string) => {
    try { setCode(await readTextFile(p)); seek(0); setPresetSel(""); setFileMsg(""); setRecent(addRecent(p)); }
    catch { setRecent(removeRecent(p)); setFileMsg(`Не вдалося відкрити «${baseName(p)}» — файл видалено з історії`); }
  };
  const openFile = async () => { try { const p = await open({ filters: [{ name: "CNC", extensions: EXT }] }); if (typeof p === "string") await loadPath(p); } catch { setFileMsg("Діалог відкриття файлу недоступний"); } };
  const saveFile = async () => { try { const p = await save({ filters: [{ name: "CNC", extensions: EXT }] }); if (p) await writeTextFile(p, code); } catch { setFileMsg("Не вдалося зберегти файл"); } };
  const loadPreset = (d: DialectId, m: Mode) => { setCode(PRESETS[d][m] ?? PRESETS[d].mill); seek(0); setPresetSel(""); setDelArm(false); };
  const pickPreset = (v: string) => {
    setDelArm(false); seek(0);
    if (v === "std") { setCode(PRESETS[dialect][mode]); setPresetSel(""); }
    else if (v.startsWith("ex:")) { const x = TURN_EXAMPLES[+v.slice(3)]; if (x) { setDialect(x.dialect); setCode(x.code); } setPresetSel(""); }
    else if (v.startsWith("u:")) { const u = userPresets.find(p => p.id === v.slice(2)); if (u) { setDialect(u.dialect); setMode(u.mode); setCode(u.code); setPresetSel(v); } }
  };
  const commitPreset = () => {
    const list = savePreset(naming ?? "", code, dialect, mode), nm = (naming ?? "").trim().slice(0, 60);
    setUserPresets(list); const it = list.find(p => p.name === nm && p.dialect === dialect && p.mode === mode); if (it) setPresetSel("u:" + it.id); setNaming(null);
  };
  const removePreset = () => {
    if (!delArm) { setDelArm(true); return; }
    setUserPresets(deletePreset(presetSel.slice(2))); setPresetSel(""); setDelArm(false);
  };

  // ── розкладка: перетягування розділювачів (ширина змінюється напряму в DOM, у стан/localStorage — після відпускання) ──
  const body = useRef<HTMLDivElement>(null), leftEl = useRef<HTMLElement>(null), rightEl = useRef<HTMLElement>(null);
  const drag = useRef<{ side: "left" | "right"; x0: number; w0: number; w: number } | null>(null);
  const maxFor = (side: "left" | "right") => {
    const total = body.current?.clientWidth ?? 1200, other = side === "left" ? (rightOpen ? cfg.rightW : 0) : (leftOpen ? cfg.leftW : 0);
    return Math.max(PANEL_MIN, Math.min(PANEL_MAX, total - other - 240 - 16));         // центр завжди ≥ 240 px
  };
  const clampW = (side: "left" | "right", w: number) => Math.round(Math.min(maxFor(side), Math.max(PANEL_MIN, w)));
  const startDrag = (side: "left" | "right", x: number) => {
    const w0 = (side === "left" ? leftEl : rightEl).current?.getBoundingClientRect().width ?? (side === "left" ? cfg.leftW : cfg.rightW);
    drag.current = { side, x0: x, w0, w: Math.round(w0) }; document.body.style.userSelect = "none"; document.body.style.cursor = "col-resize";
  };
  const moveDrag = (x: number) => {
    const d = drag.current; if (!d) return;
    d.w = clampW(d.side, d.w0 + (d.side === "left" ? x - d.x0 : d.x0 - x)); (d.side === "left" ? leftEl : rightEl).current?.style.setProperty("width", d.w + "px");
  };
  const endDrag = () => {
    const d = drag.current; drag.current = null; document.body.style.userSelect = ""; document.body.style.cursor = "";
    if (d) upd(d.side === "left" ? { leftW: d.w } : { rightW: d.w });
  };
  const nudge = (side: "left" | "right", dx: number) => upd(side === "left" ? { leftW: clampW("left", cfg.leftW + dx) } : { rightW: clampW("right", cfg.rightW + dx) });
  const toggleAll = () => upd(leftOpen || rightOpen ? { leftOpen: false, rightOpen: false } : { leftOpen: true, rightOpen: true });

  // popover «Налаштування» (десктоп): закриття по кліку поза ним / Escape
  const pop = useRef<HTMLDivElement>(null), popBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!showSet) return;
    const away = (e: PointerEvent) => { const t = e.target as Node; if (!pop.current?.contains(t) && !popBtn.current?.contains(t)) setShowSet(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setShowSet(false); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [showSet]);

  const bad = new Set(prog.diags.map(d => d.line));
  const sel = "bg-slate-700 rounded p-1 min-w-0";
  const dialectSel = (
    <DialectSelect value={dialect} onChange={d => { setDialect(d); loadPreset(d, mode); }} />
  );
  const modeSel = (
    <select aria-label="Режим" className={sel} value={mode} onChange={e => { const m = e.target.value as Mode; setMode(m); loadPreset(dialect, m); }}>
      <option value="mill">Фрезерування XYZ</option><option value="turn">Точіння XZ</option></select>);
  const fileControls = (
    <>
      <select aria-label="Пресети" className={sel + (isMobile ? " w-full" : "")} title="Пресети" value={presetSel} onChange={e => pickPreset(e.target.value)}>
        <option value="">Пресети…</option>
        <optgroup label="Стандартні">
          <option value="std">Стандартний — {DIALECTS[dialect].name}</option>
          {mode === "turn" && TURN_EXAMPLES.map((x, i) => <option key={i} value={"ex:" + i}>{x.name}</option>)}</optgroup>
        {userPresets.length > 0 && <optgroup label="Власні">
          {userPresets.map(p => <option key={p.id} value={"u:" + p.id}>{p.name} · {DIALECTS[p.dialect].name.split(" ")[0]} · {p.mode === "mill" ? "Фрезер." : "Точіння"}</option>)}</optgroup>}
      </select>
      {naming === null
        ? <button className={btn} onClick={() => setNaming("")}>Зберегти пресет</button>
        : <span className="flex items-center gap-1">
            <input autoFocus className="bg-slate-700 rounded p-1 text-sm w-40" placeholder="Назва пресета" maxLength={60} value={naming}
              onChange={e => setNaming(e.target.value)} onKeyDown={e => { if (e.key === "Enter") commitPreset(); else if (e.key === "Escape") setNaming(null); }} />
            <button className={btn + " bg-sky-700"} disabled={!naming.trim()} onClick={commitPreset}>OK</button>
            <button className={btn} onClick={() => setNaming(null)}>✕</button></span>}
      {presetSel.startsWith("u:") && <button className={btn + (delArm ? " bg-red-700" : " text-red-300")} onClick={removePreset} onBlur={() => setDelArm(false)}>{delArm ? "Точно видалити?" : "Видалити пресет"}</button>}
      <button className={btn} onClick={openFile}>Відкрити</button><button className={btn} onClick={saveFile}>Зберегти</button>
      {recent.length > 0 && <select aria-label="Останні файли" className={sel + (isMobile ? " w-full" : " max-w-[12rem]")} title="Останні відкриті файли" value="" onChange={e => { if (e.target.value) loadPath(e.target.value); }}>
        <option value="">Останні файли…</option>{recent.map(r => <option key={r.path} value={r.path} title={r.path}>{r.name}</option>)}</select>}
    </>);
  const stockControls = (
    <>
      {mode === "turn" ? <>
        <Num l="D" v={turnOpt.D} dis={!!kv} on={v => upd({ turn: { ...mt, D: v } })} />
        <Num l="L" v={turnOpt.L} dis={!!kv} on={v => upd({ turn: { ...mt, L: v, P: Math.min(mt.P, v) } })} />
        <Num l="Виліт" v={turnOpt.P} dis={!!kv} on={v => upd({ turn: { ...mt, P: Math.min(v, mt.L) } })} />
        <Num l="Z торця" v={turnOpt.Z} dis={!!kv} on={v => upd({ turn: { ...mt, Z: v } })} />
        <Num l="ID" v={turnOpt.ID} dis={!!kv} on={v => upd({ turn: { ...mt, ID: v } })} />
        <label className="flex items-center gap-1">Різець
          <select className="bg-slate-700 rounded p-1 disabled:opacity-50" disabled={!!meta.tool} value={turnOpt.tool ?? "auto"}
            onChange={e => upd({ turn: { ...mt, tool: e.target.value === "auto" ? undefined : (e.target.value as ToolSide) } })}>
            <option value="auto">з циклу (авто)</option><option value="OD">зовнішній</option><option value="ID">розточувальний</option></select></label>
      </> : <>
        <Num l="X" v={millOpt.W} dis={!!kv} on={v => upd({ mill: { ...mm, W: v } })} />
        <Num l="Y" v={millOpt.H} dis={!!kv} on={v => upd({ mill: { ...mm, H: v } })} />
        <Num l="Z" v={millOpt.T} dis={!!kv} on={v => upd({ mill: { ...mm, T: v } })} />
        <Num l="R фрези" v={millOpt.R} dis={!!kv} on={v => upd({ mill: { ...mm, R: v } })} />
      </>}
      {kv && <span className="text-amber-300">; STOCK з коментаря</span>}
    </>);
  const note = DIALECTS[dialect].note;

  // клас/стиль панелей: на мобільному показується одна з вкладок, на десктопі — три колонки з регульованою шириною
  const panelCls = (t: Tab, openDesk: boolean) => isMobile ? (tab === t ? "flex flex-col flex-1 w-full min-h-0" : "hidden") : (openDesk ? "flex flex-col shrink-0 min-h-0" : "hidden");
  const showBar = !consoleMode && (!isMobile || tab === "sim" || tab === "code");

  return (
    <div className="h-full flex flex-col text-slate-100 bg-slate-900">
      <header className={"flex gap-2 p-2 bg-slate-800 items-center relative " + (isMobile ? "" : "flex-wrap")}>
        {isMobile
          ? <div className="flex gap-1.5 w-full items-center"><div className="flex-1 min-w-0">{dialectSel}</div><div className="flex-1 min-w-0">{modeSel}</div><button className={btn + (consoleMode ? " bg-amber-600 text-slate-950 font-bold" : "")} title="Режим пульта стійки ЧПК" onClick={() => setConsoleMode(v => !v)}>🎛</button></div>
          : <>
              {dialectSel}{modeSel}{fileControls}
              <div className="ml-auto flex items-center gap-1">
                <button className={btn + (consoleMode ? " bg-amber-600 text-slate-950 font-bold" : "")} aria-pressed={consoleMode} title="Перемкнути в режим промислового пульта оператора ЧПК" onClick={() => setConsoleMode(v => !v)}>🎛 Пульт ЧПК</button>
                {!consoleMode && <button className={btn + (leftOpen ? " bg-sky-700" : "")} aria-pressed={leftOpen} title="Показати/сховати редактор коду" onClick={() => upd({ leftOpen: !leftOpen })}>▤ Редактор</button>}
                {!consoleMode && <button className={btn + (rightOpen ? " bg-sky-700" : "")} aria-pressed={rightOpen} title="Показати/сховати довідник" onClick={() => upd({ rightOpen: !rightOpen })}>📖 Довідник</button>}
                {!consoleMode && <button className={btn} title={leftOpen || rightOpen ? "3D-сцена на весь екран" : "Повернути панелі"} onClick={toggleAll}>⛶</button>}
                <button ref={popBtn} className={btn + (showSet ? " bg-sky-700" : "")} aria-expanded={showSet} onClick={() => setShowSet(s => !s)}>⚙ Налаштування</button>
              </div>
              {showSet && <div ref={pop} className="absolute right-2 top-full mt-1 z-50 w-80 max-w-[95vw] max-h-[80vh] overflow-auto bg-slate-800 border border-slate-600 rounded-lg shadow-xl p-3">
                <SettingsPanel cfg={cfg} upd={upd} isMobile={false} /></div>}
            </>}
      </header>
      {fileMsg && <div className="px-2 py-1 text-xs text-red-300 bg-slate-800/60">{fileMsg}</div>}
      {!isMobile && note && <div className="px-2 py-1 text-xs text-slate-400 bg-slate-800/40 flex items-center gap-1.5"><BrandLogo id={dialect} size={15} /><span className="text-slate-300 font-medium">{DIALECTS[dialect].name}:</span><span>{note}</span></div>}
      {!isMobile && <div className="flex flex-wrap items-center gap-3 px-2 py-1 bg-slate-800/60 text-xs">{stockControls}</div>}
      {crash.length > 0 && <div className="px-2 py-1 text-xs text-red-400 bg-slate-800/60 flex flex-wrap items-center gap-1"><span>⚠ Зіткнення (G0 у матеріал / патрон), рядки:</span>{crash.slice(0, 8).map(ln => <button key={ln} onClick={() => sim.current?.focusLine(ln)} title="Показати місце зіткнення в 3D" className="px-1.5 py-0.2 rounded bg-red-950/80 hover:bg-red-800 text-red-200 border border-red-700/60 font-mono cursor-pointer">{ln}</button>)}</div>}
      <div ref={body} className="flex-1 min-h-0 flex">
        {!consoleMode && <section ref={leftEl} className={panelCls("code", leftOpen)} style={isMobile ? undefined : { width: cfg.leftW, maxWidth: "55%" }}>
          <CodeEditor value={code} onChange={setCode} dialect={dialect} scrollToLine={scrollToLine}
            lineClass={n => bad.has(n) ? "text-red-400 bg-red-950/40" : execOp?.line === n ? "text-yellow-300 bg-amber-950/40 font-semibold" : ""} />
          <div className="h-24 overflow-auto bg-slate-950 border-t border-slate-700 p-2 text-xs text-red-300">
            {prog.diags.length ? prog.diags.map((d, i) => <div key={i}>Рядок {d.line}: {d.msg}</div>) : <span className="text-green-400">Помилок немає</span>}</div>
        </section>}
        {!consoleMode && !isMobile && leftOpen && <Resizer side="left" onStart={x => startDrag("left", x)} onMove={moveDrag} onEnd={endDrag} onNudge={dx => nudge("left", dx)} onReset={() => upd({ leftW: DEFAULT_SETTINGS.leftW })} />}
        <section className={"relative min-w-0 min-h-0 " + (consoleMode ? "flex flex-col flex-1" : isMobile ? (tab === "sim" ? "flex flex-col flex-1" : "hidden") : "flex flex-col flex-1")}>
          <div className={consoleMode ? "flex-1 min-h-0 flex flex-col lg:flex-row bg-[#08101c]" : "flex-1 min-h-0 flex flex-col relative"}>
            <div className={consoleMode ? "flex-1 min-h-[240px] flex flex-col p-2 pb-0 lg:pb-2 relative" : "flex-1 min-h-0 flex flex-col relative"}>
              <div className={consoleMode ? "flex-1 min-h-0 relative rounded-lg border-2 border-emerald-500/40 bg-[#050b14] overflow-hidden mt-8" : "flex-1 min-h-0 relative flex flex-col"}>
                <div ref={host}
            className={"sim-host flex-1 h-full w-full min-h-0 relative overflow-hidden " + (rulerOn ? "cursor-crosshair" : "")}
            onPointerDown={e => { ptrDown.current = { x: e.clientX, y: e.clientY }; }}
            onPointerMove={e => { if (rulerOn) { lastPtr.current = { x: e.clientX, y: e.clientY }; setHoverPt(sim.current?.pickSurface(e.clientX, e.clientY, e.shiftKey) ?? null); } }}
            onPointerLeave={() => { if (rulerOn) setHoverPt(null); }}
            onPointerUp={e => {
              if (!ptrDown.current) return;
              const moved = Math.hypot(e.clientX - ptrDown.current.x, e.clientY - ptrDown.current.y);
              ptrDown.current = null;
              if (moved >= 4) return;
              if (rulerOn) {
                setMeas(sim.current?.clickRuler(e.clientX, e.clientY, e.shiftKey) ?? { a: null, b: null });
              } else {
                const hit = sim.current?.pickTrajectory(e.clientX, e.clientY, Math.max(step, prog.ops.length));
                if (hit) {
                  setPlaying(false);
                  idxRef.current = hit.opIdx;
                  fracRef.current = hit.frac;
                  stepRef.current = hit.opIdx;
                  setStep(hit.opIdx);
                  if (!isMobile && !leftOpen) upd({ leftOpen: true });
                  if (isMobile) upd({ tab: "code" });
                  setScrollToLine((s: { line: number; seq: number } | null) => ({ line: hit.line, seq: (s?.seq ?? 0) + 1 }));
                }
              }
            }}
          />
              </div>
            </div>
            {!consoleMode ? (sim.current?.setToolOffset(0, 0, 0), null) : null}
            {consoleMode && (
              <CncConsole
                dialect={dialect}
                mode={mode}
                code={code}
                onChangeCode={setCode}
                ops={prog.ops}
                step={step}
                playing={playing}
                speed={speed}
                view={view}
                toolPos={sim.current?.pos ?? { x: 0, y: 0, z: 0 }}
                execOp={execOp}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onSeek={seek}
                onSpeed={s => upd({ speed: s })}
                onView={p => upd({ view: { ...view, ...p } })}
                onCam={p => sim.current?.flyTo(p)}
                onSetToolOffset={(x, y, z) => sim.current?.setToolOffset(x, y, z)}
                onMachineState={(c, t) => sim.current?.setMachineState(c, t)}
              />
            )}
          </div>
          {!consoleMode && <ViewTools view={view} mode={mode} mill={millOpt} isMobile={isMobile} rulerOn={rulerOn} onToggleRuler={toggleRuler} onView={p => upd({ view: { ...view, ...p } })} onCam={p => sim.current?.flyTo(p)} />}
          {rulerOn && (
            <div className="absolute bottom-2 left-2 z-10 pointer-events-auto bg-slate-900/95 border border-slate-600 rounded-lg px-3 py-2 text-xs font-mono shadow-xl space-y-1 max-w-[94%]">
              <div className="flex items-center justify-between gap-3 text-amber-300">
                <span>
                  {hoverPt
                    ? (mode === "mill"
                        ? `[${SNAP_BADGE[hoverPt.kind]}${hoverPt.angle !== undefined ? ` ${hoverPt.angle.toFixed(0)}°` : ""}] X ${hoverPt.x.toFixed(2)}  Y ${hoverPt.y.toFixed(2)}  Z ${hoverPt.z.toFixed(2)}${hoverPt.dia ? `  |  Ø ${hoverPt.dia.toFixed(2)} мм` : hoverPt.z < -0.01 ? `  |  Глибина ${Math.abs(hoverPt.z).toFixed(2)} мм` : ""}`
                        : `[${SNAP_BADGE[hoverPt.kind]}] Ø ${(2 * Math.hypot(hoverPt.y, hoverPt.z)).toFixed(2)}  Z ${hoverPt.x.toFixed(2)}`)
                    : "Наведіть на отвір (центр або край 360°), кут чи ребро · Shift = крок 45°"}
                </span>
                {(meas.a || meas.b) && <button className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-200" onClick={clearMeas}>Скинути</button>}
              </div>
              {meas.a && (
                <div className="text-emerald-300">
                  A ({SNAP_BADGE[meas.a.kind]}{meas.a.angle !== undefined ? ` ${meas.a.angle.toFixed(0)}°` : ""}): {mode === "mill"
                    ? `X ${meas.a.x.toFixed(2)}  Y ${meas.a.y.toFixed(2)}  Z ${meas.a.z.toFixed(2)}${meas.a.dia ? `  (Ø ${meas.a.dia.toFixed(2)} мм)` : ""}`
                    : `Ø ${(2 * Math.hypot(meas.a.y, meas.a.z)).toFixed(2)}  Z ${meas.a.x.toFixed(2)}`}
                </div>
              )}
              {meas.a && meas.b && (() => {
                const dx = meas.b.x - meas.a.x, dy = meas.b.y - meas.a.y, dz = meas.b.z - meas.a.z;
                const dist3d = Math.hypot(dx, dy, dz);
                const distXY = Math.hypot(dx, dy);
                const angXY = (Math.atan2(dy, dx) * 180) / Math.PI;
                const dDia = 2 * (Math.hypot(meas.b.y, meas.b.z) - Math.hypot(meas.a.y, meas.a.z));
                return (
                  <>
                    <div className="text-sky-300">
                      B ({SNAP_BADGE[meas.b.kind]}{meas.b.angle !== undefined ? ` ${meas.b.angle.toFixed(0)}°` : ""}): {mode === "mill"
                        ? `X ${meas.b.x.toFixed(2)}  Y ${meas.b.y.toFixed(2)}  Z ${meas.b.z.toFixed(2)}${meas.b.dia ? `  (Ø ${meas.b.dia.toFixed(2)} мм)` : ""}`
                        : `Ø ${(2 * Math.hypot(meas.b.y, meas.b.z)).toFixed(2)}  Z ${meas.b.x.toFixed(2)}`}
                    </div>
                    <div className="text-white border-t border-slate-700 pt-1 font-semibold">
                      {mode === "mill"
                        ? `L = ${dist3d.toFixed(2)} мм (XY = ${distXY.toFixed(2)} мм, ∠${angXY.toFixed(1)}°)  |  ΔX ${dx.toFixed(2)}, ΔY ${dy.toFixed(2)}, ΔZ ${dz.toFixed(2)}`
                        : `L = ${dist3d.toFixed(2)} мм  |  ΔØ ${dDia.toFixed(2)} мм, ΔZ ${dx.toFixed(2)} мм`}
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </section>
        {!consoleMode && !isMobile && rightOpen && <Resizer side="right" onStart={x => startDrag("right", x)} onMove={moveDrag} onEnd={endDrag} onNudge={dx => nudge("right", -dx)} onReset={() => upd({ rightW: DEFAULT_SETTINGS.rightW })} />}
        {!consoleMode && <section ref={rightEl} className={panelCls("ref", rightOpen)} style={isMobile ? undefined : { width: cfg.rightW, maxWidth: "55%" }}>
          <input className="m-2 bg-slate-700 rounded p-1 text-sm" placeholder="Пошук у довіднику (G81, свердління…)" value={q} onChange={e => setQ(e.target.value)} />
          <div className="flex-1 overflow-auto p-2 pt-0 space-y-2">{reference(dialect, mode)
            .filter(c => !q || (c.code + " " + c.title + " " + c.desc).toLowerCase().includes(q.toLowerCase())).map(c =>
            <div key={c.code + c.title} className="bg-slate-800 p-2 rounded text-sm space-y-1">
              <div><b>{c.code}</b> — {c.title}{c.sim === false && <span className="ml-2 text-xs text-amber-300">не виконується симулятором</span>}</div>
              <div className="text-slate-300 text-xs">{c.desc}</div>
              <pre className="font-mono text-xs text-slate-400 whitespace-pre-wrap">{c.syntax}</pre>
              <pre className="font-mono text-xs text-emerald-300 whitespace-pre-wrap">{c.example}</pre>
              <button className={btn} onClick={() => setCode(code + "\n" + c.example)}>Вставити в код</button></div>)}</div>
        </section>}
        {isMobile && !consoleMode && tab === "set" && <section className="flex flex-col flex-1 min-h-0 overflow-auto p-3 gap-4">
          <div><h3 className="font-semibold mb-2">Файл і пресети</h3><div className="flex flex-wrap gap-2 items-center">{fileControls}</div></div>
          <div><h3 className="font-semibold mb-2">Заготовка</h3><div className="flex flex-wrap items-center gap-3 text-sm">{stockControls}</div></div>
          <div><h3 className="font-semibold mb-2">Симуляція</h3><SettingsPanel cfg={cfg} upd={upd} isMobile /></div>
          {note && <p className="text-xs text-slate-400">{DIALECTS[dialect].name}: {note}</p>}
        </section>}
      </div>
      {showBar && <div className="p-2 bg-slate-800 flex flex-wrap items-center gap-2 text-xs">
        <button className={btn} aria-label="На початок" onClick={() => { setPlaying(false); seek(0); }}>⏮</button>
        <button className={btn} aria-label="Крок назад" onClick={() => seek(Math.max(0, step - 1))}>◀</button>
        <button className={btn} aria-label={playing ? "Пауза" : "Відтворити"} onClick={() => setPlaying(p => !p)}>{playing ? "⏸" : "▶"}</button>
        <button className={btn} aria-label="Крок вперед" onClick={() => seek(Math.min(nOps, step + 1))}>▶|</button>
        <input type="range" aria-label="Швидкість" min={0.1} max={10} step={0.1} value={speed} onChange={e => upd({ speed: +e.target.value })} /> {speed}x
        <input ref={progBar} type="range" aria-label="Прогрес програми" className={"flex-1 " + (isMobile ? "basis-full order-last" : "")} min={0} max={nOps} value={step} onChange={e => seek(+e.target.value)} />
        <span ref={readout} className="font-mono" />
      </div>}
      {isMobile && !consoleMode && <nav className="grid grid-cols-4 bg-slate-800 border-t border-slate-700" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        {TABS.map(t => <button key={t.id} aria-current={tab === t.id} className={"tab-btn flex flex-col items-center justify-center text-xs " + (tab === t.id ? "bg-sky-700 text-white" : "text-slate-300")}
          onClick={() => upd({ tab: t.id })}><span className="text-lg leading-none">{t.icon}</span>{t.label}</button>)}</nav>}
    </div>);
}

const VIEW_UI: Record<ViewMode, { label: string; title: string }> = {
  solid: { label: "Цільна", title: "Цільна деталь — заготовка повністю закрита" },
  section: { label: "Розріз", title: "У розрізі — видно внутрішні отвори, канавки, кишені" },
  xray: { label: "Рентген", title: "Напівпрозора заготовка (X-Ray) — видно форму й внутрішні траєкторії" },
  wire: { label: "Каркас", title: "Каркас (Wireframe)" },
  paths: { label: "Траєкторії", title: "Приховати заготовку — лише траєкторії інструмента" },
};
const COLOR_UI: Record<StockColorMode, { label: string; title: string }> = {
  metal: { label: "Метал", title: "Однорідний колір сталі" },
  tool: { label: "Інструмент", title: "Фарбувати зрізаний матеріал за номером інструмента (T1 сірий, T2 синій, T3 золотий)" },
  op: { label: "Чорн./Чист.", title: "Розділяти чорновий знім (синій) та чистовий прохід (золотий)" },
};
const CAMS: { id: CamPreset; short: string; label: string; title: string; turnTitle?: string }[] = [
  { id: "iso", short: "3D", label: "Ізо", title: "Ізометрія (3D)" },
  { id: "top", short: "XY", label: "Зверху", title: "Зверху (XY) — вид зверху на площину обробки", turnTitle: "Зверху (XY) — профіль XZ верстата: вісь шпинделя горизонтально" },
  { id: "front", short: "XZ", label: "Спереду", title: "Спереду (XZ) — глибина фрезерування", turnTitle: "Спереду (XZ) — вигляд збоку на деталь і площину зрізу" },
  { id: "side", short: "YZ", label: "Збоку", title: "Збоку (YZ) — глибина фрезерування", turnTitle: "Збоку (YZ) — вигляд з торця вздовж шпинделя" },
  { id: "fit", short: "⤢", label: "Скинути", title: "Скинути камеру (Fit / Reset) — заготовка по центру кадру" },
];
/** Плаваюча панель огляду в кутах 3D-вікна: режим відображення заготовки (ліворуч) і ракурси камери (праворуч). На вузькому екрані — згортається в одну кнопку. */
function ViewTools({ view, mode, mill, isMobile, rulerOn, onToggleRuler, onView, onCam }: { view: ViewOpt; mode: Mode; mill: MillStockOpt; isMobile: boolean; rulerOn: boolean; onToggleRuler: () => void; onView: (p: Partial<ViewOpt>) => void; onCam: (p: CamPreset) => void }) {
  const [open, setOpen] = useState(() => !isMobile);
  useEffect(() => setOpen(!isMobile), [isMobile]);
  const panel = "pointer-events-auto bg-slate-800/90 border border-slate-600 rounded-lg backdrop-blur-sm shadow-lg p-1 ";
  const vb = (on: boolean) => "vt-btn rounded px-2 text-xs whitespace-nowrap " + (on ? "bg-sky-700 text-white" : "bg-slate-700 hover:bg-slate-600 text-slate-200");
  const coord = sectionCoord(mill, view.axis, view.pos);
  const curColor = view.colorBy ?? "tool";
  const modes = <div className="flex flex-wrap gap-1 items-center" role="radiogroup" aria-label="Режим відображення заготовки">
    {VIEW_MODES.map(m => <button key={m} role="radio" aria-checked={view.mode === m} className={vb(view.mode === m)} title={VIEW_UI[m].title} onClick={() => onView({ mode: m })}>{VIEW_UI[m].label}</button>)}
    <span className="text-slate-600 mx-0.5">|</span>
    {STOCK_COLOR_MODES.map(cm => <button key={cm} className={vb(curColor === cm)} title={COLOR_UI[cm].title} onClick={() => onView({ colorBy: cm })}>{COLOR_UI[cm].label}</button>)}
    <button aria-pressed={rulerOn} className={vb(rulerOn)} title="Інтерактивна лінійка та координати точки" onClick={onToggleRuler}>📏 Лінійка</button>
  </div>;
  const sec = view.mode === "section" && (mode === "turn"
    ? <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Кут вирізу">
        {([90, 180] as TurnCut[]).map(c => <button key={c} role="radio" aria-checked={view.turnCut === c} className={vb(view.turnCut === c)} onClick={() => onView({ turnCut: c })}>{c === 90 ? "1/4 виріз (90°)" : "Половина (180°)"}</button>)}</div>
    : <div className="flex flex-wrap items-center gap-1 text-xs text-slate-200">
        <span role="radiogroup" aria-label="Вісь перерізу" className="flex gap-1">
          {(["x", "y"] as SectionAxis[]).map(a => <button key={a} role="radio" aria-checked={view.axis === a} className={vb(view.axis === a)} title={`Площина перерізу ⟂ осі ${a.toUpperCase()}`} onClick={() => onView({ axis: a })}>{a.toUpperCase()}</button>)}</span>
        <input type="range" aria-label="Положення площини перерізу" className="w-28 sm:w-36" min={SECTION_POS_MIN} max={SECTION_POS_MAX} step={1} value={view.pos} onChange={e => onView({ pos: +e.target.value })} />
        <button className={vb(false)} title="Площина по центру" onClick={() => onView({ pos: 0 })}>{view.pos > 0 ? "+" : ""}{view.pos}%</button>
        <span className="font-mono text-slate-300">{view.axis.toUpperCase()}={coord.toFixed(1)}</span></div>);
  return (
    <div className="view-tools absolute top-0 inset-x-0 z-10 p-2 flex flex-col gap-1 pointer-events-none">
      <div className="flex items-start justify-between gap-2">
        <div className={panel + "min-w-0 " + (isMobile ? "" : "max-w-[calc(100%-5.5rem)]")}>
          {isMobile
            ? <button className={vb(open)} aria-expanded={open} aria-label="Режим відображення заготовки" onClick={() => setOpen(o => !o)}>👁 {VIEW_UI[view.mode].label} {open ? "▴" : "▾"}</button>
            : <div className="flex flex-col gap-1">{modes}{sec}</div>}</div>
        <div className={panel + "flex gap-1 " + (isMobile ? "flex-row" : "flex-col")} role="group" aria-label="Ракурси камери">
          {CAMS.map(c => <button key={c.id} className={vb(false) + (isMobile ? " w-9 px-0" : " text-left")} title={mode === "turn" && c.turnTitle ? c.turnTitle : c.title} aria-label={c.title} onClick={() => onCam(c.id)}>{isMobile ? c.short : c.label}</button>)}</div>
      </div>
      {isMobile && open && <div className={panel + "self-start max-w-full flex flex-col gap-1"}>{modes}{sec}</div>}
    </div>);
}

/** Поле для власної кількості вершин: вводиться довільно, значення застосовується (з обмеженням і округленням) по Enter або при втраті фокуса. */
function MeshCustomInput({ value, span, onCommit }: { value: number; span: number; onCommit: (n: number) => void }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => setTxt(String(value)), [value]);
  const commit = () => { const n = Math.round(Number(txt.replace(",", "."))); const v = Number.isFinite(n) && txt.trim() !== "" ? Math.min(MESH_CUSTOM_MAX, Math.max(MESH_CUSTOM_MIN, n)) : value; setTxt(String(v)); if (v !== value) onCommit(v); };
  const step = Math.max(MILL_MIN_CELL, span / (value - 1));
  return (
    <div className="mt-2 text-sm">
      <label className="flex items-center gap-2">Вершин на довшу сторону
        <input type="number" inputMode="numeric" aria-label="Власна кількість вершин" className="w-24 px-2 py-1 rounded bg-slate-700 border border-slate-600" min={MESH_CUSTOM_MIN} max={MESH_CUSTOM_MAX} step={10}
          value={txt} onChange={e => setTxt(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>
      <p className="text-xs text-slate-400 mt-1">Від {MESH_CUSTOM_MIN} до {MESH_CUSTOM_MAX}. Зараз крок сітки ≈ {step.toFixed(3)} мм{value > 1000 ? " — дуже важко для слабких пристроїв" : ""}. Крок не менший за {MILL_MIN_CELL} мм, тож для малих заготовок зайві вершини не додаються.</p>
    </div>
  );
}

/** Налаштування симуляції: якість сітки та плавність анімації (+ скидання розкладки на десктопі). Усе зберігається автоматично. */
function SettingsPanel({ cfg, upd, isMobile }: { cfg: Settings; upd: (p: Partial<Settings>) => void; isMobile: boolean }) {
  const seg = (on: boolean) => "px-3 py-2 rounded text-left text-sm " + (on ? "bg-sky-700 text-white" : "bg-slate-700 hover:bg-slate-600");
  return (
    <div className="space-y-4 text-sm">
      <fieldset>
        <legend className="font-semibold mb-1">Якість сітки заготовки</legend>
        <div className="grid gap-1" role="radiogroup" aria-label="Якість сітки">
          {MESH_LEVELS.map(l => <button key={l} role="radio" aria-checked={cfg.quality === l} className={seg(cfg.quality === l)} onClick={() => upd({ quality: l })}>{l === "custom" ? `Користувацька — ${cfg.meshCustom}×${cfg.meshCustom}` : QUALITY_LABEL[l]}</button>)}</div>
        {cfg.quality === "custom" && <MeshCustomInput value={cfg.meshCustom} span={Math.max(cfg.mill.W, cfg.mill.H)} onCommit={n => upd({ meshCustom: n })} />}
        <p className="text-xs text-slate-400 mt-1">Фрезерування: кількість вершин карти висот на довшу сторону. Вище — гладкіші краї отворів і пазів, але більше навантаження.</p>
      </fieldset>
      <fieldset>
        <legend className="font-semibold mb-1">Плавність анімації</legend>
        <div className="grid gap-1" role="radiogroup" aria-label="Плавність анімації">
          {MOTIONS.map(m => <button key={m} role="radio" aria-checked={cfg.motion === m} className={seg(cfg.motion === m)} onClick={() => upd({ motion: m })}>{MOTION_LABEL[m]}</button>)}</div>
        <p className="text-xs text-slate-400 mt-1">{MOTION_HINT[cfg.motion]}</p>
      </fieldset>
      <label className="flex items-center gap-2">Швидкість відтворення
        <input type="range" className="flex-1" min={0.1} max={10} step={0.1} value={cfg.speed} onChange={e => upd({ speed: +e.target.value })} /> <span className="w-10 text-right">{cfg.speed}x</span></label>
      {!isMobile && <div>
        <button className={btn} onClick={() => upd({ leftW: DEFAULT_SETTINGS.leftW, rightW: DEFAULT_SETTINGS.rightW, leftOpen: true, rightOpen: true })}>Скинути розкладку панелей</button>
        <p className="text-xs text-slate-400 mt-1">Ширину панелей змінюйте перетягуванням розділювачів (подвійний клік — скинути).</p></div>}
    </div>);
}

/** Вертикальний розділювач: перетягування мишею/пальцем, стрілки ←/→ з клавіатури, подвійний клік — скинути. */
function Resizer({ side, onStart, onMove, onEnd, onNudge, onReset }: { side: "left" | "right"; onStart: (x: number) => void; onMove: (x: number) => void; onEnd: () => void; onNudge: (dx: number) => void; onReset: () => void }) {
  return <div role="separator" aria-orientation="vertical" aria-label={side === "left" ? "Ширина редактора" : "Ширина довідника"} tabIndex={0}
    title="Потягніть, щоб змінити ширину (подвійний клік — скинути)" className="resizer"
    onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); onStart(e.clientX); }}
    onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) onMove(e.clientX); }}
    onPointerUp={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); onEnd(); }}
    onPointerCancel={onEnd} onDoubleClick={onReset}
    onKeyDown={e => { if (e.key === "ArrowLeft") { e.preventDefault(); onNudge(-16); } else if (e.key === "ArrowRight") { e.preventDefault(); onNudge(16); } }} />;
}

function Num({ l, v, on, dis }: { l: string; v: number; on: (v: number) => void; dis?: boolean }) {
  return <label className="flex items-center gap-1">{l}
    <input type="number" inputMode="decimal" className="w-16 bg-slate-700 rounded p-1 disabled:opacity-50" value={v} disabled={dis} onChange={e => on(+e.target.value)} /></label>;
}
