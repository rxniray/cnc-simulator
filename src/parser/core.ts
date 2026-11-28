import { IR, V3, Program, Diag } from "./ir";
import { DIALECTS } from "./dialects";
import { DialectId } from "./dialects/types";
import { contourPoly, roughCycle, patternPasses, threadPasses, Seg } from "./turning";
export type Mode = "mill" | "turn";
const KNOWN_G = new Set([0,1,70,71,72,73,74,76,84,85,86,89,90.1,91.1,61,64,96,97,2,3,4,17,18,19,20,21,40,41,42,43,49,54,55,56,57,58,59,80,81,82,83,90,91,94,95,98,99]);
const KNOWN_M = new Set([0,1,2,3,4,5,6,7,8,9,21,22,30]);
const MAX_DEPTH = 10, MAX_STEPS = 50000;   // ліміти підпрограм: глибина вкладеності та загальна кількість виконаних кадрів
const dist = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function parse(src: string, dialect: DialectId, mode: Mode, diameter = true, start?: V3): Program {
  const d = DIALECTS[dialect], ctx = { vars: {} as Record<string, number>, mode };
  const ops: IR[] = [], diags: Diag[] = [];
  let p: V3 = start ? { ...start } : { x: 0, y: 0, z: 0 };
  let abs = true, inch = false, tool = 0, s = 0, f = 100, g = 0, cycle = 0, time = 0;
  // Siemens: DIAMON/DIAM90/DIAMOF — режим програмування X (діаметр / радіус); DIAM90: діаметр лише в G90
  let dm: "on" | "off" | "90" = diameter ? "on" : "off";
  const isDia = () => dm === "on" || (dm === "90" && abs);
  let cr = 0, cq = 0, cp = 0, cz = 0, retInit = true;
  const base = (line: number) => ({ line, tool, s, f });
  const sc = () => (inch ? 25.4 : 1);
  const unitsG = !!d.unitsG;                                      // Siemens/Fagor/Selca: G70/G71 = дюйм/мм, а не цикли
  const knownGs = new Set([...KNOWN_G, ...(d.knownG ?? [])]), knownMs = new Set([...KNOWN_M, ...(d.knownM ?? [])]);
  let arcAbs = false;                                              // G90.1: центр дуги (I/J/K) — абсолютний
  const turnInc = mode === "turn" && !unitsG;                    // U/W — інкрементальні осі (Fanuc-стиль)
  const known = (g: number) => (knownGs.has(g) && !(unitsG && [72, 73, 76].includes(g))) || (dialect === "fagor" && (g === 68 || g === 69));
  const push = (o: IR) => {
    ops.push(o);
    if (o.t === "Rapid") time += dist(o.from, o.to) / 5000 * 60;
    else if (o.t === "Linear" || o.t === "Arc") {
      const fe = mode === "turn" && o.f < 5 && o.s ? o.f * o.s : o.f; // подача мм/об -> мм/хв
      time += dist(o.from, o.to) / Math.max(fe, 1) * 60;
    }
    else if (o.t === "Dwell") time += o.sec;
  };
  const rawLines = src.split(/\r?\n/);
  let ended = false, skipUntil = -1, rough = { d: 1, r: 0.5 }, pat = { rx: 0, rz: 0, n: 1 };
  const keyRe = (k: number | string) => typeof k === "number" ? new RegExp(`^\\s*N0*${k}(?!\\d)`, "i") : new RegExp(`^\\s*${k}\\s*:`, "i");
  const range = (a: number | string, b: number | string) => {
    const i0 = rawLines.findIndex(r => keyRe(a).test(r));
    const i1 = i0 < 0 ? -1 : rawLines.findIndex((r, j) => j >= i0 && keyRe(b).test(r));
    return i0 < 0 || i1 < 0 ? null : { lines: rawLines.slice(i0, i1 + 1), i0, i1 };
  };
  const emit = (segs: Seg[], ln: number, feed?: number) => {
    if (feed) f = feed;
    for (const q of segs) {
      if (q.t === "Dwell") { push({ t: "Dwell", sec: q.sec, ...base(ln) }); continue; }
      const to = { x: q.x, y: 0, z: q.z };
      push({ t: q.t, from: { ...p }, to, ...base(ln), ...(q.f ? { f: q.f } : {}), ...(q.plunge ? { plunge: true } : {}), ...(insideHint ? { inside: true } : {}) } as IR); p = to;
    }
  };
  let insideHint = false, lastInside = false;   // ознака «внутрішній цикл» для заготовки (розточування)
  const arcFn = (c: Extract<IR, { t: "Arc" }>) => arcPoints(c, "turn");
  /** Контур як підпрограма з поточної позиції; блоки контуру після циклу пропускаються (як у Fanuc) */
  const contour = (a: number | string, b: number | string, ln: number) => {
    const r = range(a, b);
    if (!r) { diags.push({ line: ln, msg: `Контур ${a}…${b} не знайдено` }); return null; }
    if (r.i0 > ln - 1 && r.i1 > skipUntil) skipUntil = r.i1;
    return parse(r.lines.join("\n"), dialect, "turn", isDia(), p);
  };
  const play = (ops: IR[], feed: number, ln: number, isFinish = false) => {
    for (const o of ops) if (o.t === "Rapid" || o.t === "Linear" || o.t === "Arc") {
      push({ ...o, line: ln, tool, s, f: o.t === "Rapid" ? f : feed, ...(insideHint ? { inside: true } : {}), ...(isFinish ? { finish: true } : {}) } as IR); p = { ...o.to };
    }
  };
  const doFinish = (a: number | string, b: number | string, feed: number, ln: number, inside = false) => {
    const sub = contour(a, b, ln); if (!sub) return;
    insideHint = inside; play(sub.ops, feed, ln, true); insideHint = false;
  };
  type RO = { face?: boolean; inside?: boolean; depth: number; ret: number; allowX: number; allowZ: number; feed: number;
              plunge?: number; chip?: { dam: number; dt: number }; finFeed?: number };
  const doRough = (a: number | string, b: number | string, o: RO, ln: number) => {
    if (mode !== "turn") { diags.push({ line: ln, msg: "Токарний цикл доступний лише в режимі «Точіння»" }); return; }
    const st0 = { x: p.x, z: p.z };
    const sub = contour(a, b, ln); if (!sub || !sub.ops.length) return;
    const m = sub.ops[0] as any;   // тип II: перший кадр контуру рухається по обох осях
    const typeII = !!m.to && Math.abs(m.to.x - m.from.x) > 1e-9 && Math.abs(m.to.z - m.from.z) > 1e-9;
    insideHint = !!o.inside; lastInside = !!o.inside;
    emit(roughCycle(contourPoly(sub.ops, arcFn), st0, { face: !!o.face, inside: !!o.inside, typeII, depth: o.depth,
      ret: o.ret, allowX: o.allowX, allowZ: o.allowZ, chip: o.chip, plungeFeed: o.plunge }), ln, o.feed);
    if (o.finFeed) play(sub.ops, o.finFeed, ln, true);   // комплексна обробка: чистовий прохід
    insideHint = false;
  };
  const doPattern = (a: number | string, b: number | string, n: number, rx: number, rz: number, ux: number, uz: number, feed: number, ln: number) => {
    if (mode !== "turn") { diags.push({ line: ln, msg: "Токарний цикл доступний лише в режимі «Точіння»" }); return; }
    const sub = contour(a, b, ln); if (!sub || !sub.ops.length) return;
    emit(patternPasses(contourPoly(sub.ops, arcFn), { x: p.x, z: p.z }, Math.max(1, Math.round(n)), { x: rx, z: rz }, { x: ux, z: uz }), ln, feed);
  };
  // --- Підпрограми M98/M99: мітки Oxxxx у межах поточного файлу ---
  const labels = new Map<number, number>();
  rawLines.forEach((r, i) => {
    const m = r.replace(/\(.*?\)/g, "").replace(/;.*$/, "").replace(/^\/\s*/, "").replace(/^N\d+\s*/i, "").trim().match(/^O0*(\d+)\b/i);
    if (m && !labels.has(+m[1])) labels.set(+m[1], i);
  });
  let callReq: { num: number; count: number; ln: number; raw: string } | null = null, retReq = false;
  const takeCall = () => { const c = callReq; callReq = null; return c; };
  const execLine = (raw: string, i: number): void => {
    if (ended || i <= skipUntil) return;
    const ln = i + 1;
    let l = (dialect === "siemens" ? raw : raw.replace(/\(.*?\)/g, "")).replace(/;.*$/, "").replace(/^\/\s*/, "").replace(/^N\d+\s*/i, "").trim();
    if (!l || l === "%" || /^O\d+/i.test(l)) return;
    if (dialect === "siemens") {
      l = l.replace(/\bDIAM(ON|OF|90|CYCOF)\b/gi, m => {
        const u = m.toUpperCase();
        if (u === "DIAMON") dm = "on"; else if (u === "DIAMOF") dm = "off"; else if (u === "DIAM90") dm = "90";
        return " ";
      }).trim();
      if (!l) return;
    }
    const c95 = dialect === "siemens" && l.toUpperCase().match(/^CYCLE95\s*\(\s*"([^":]+):([^"]+)"\s*,([^)]*)\)/);
    if (c95) { // CYCLE95("START:END",MID,FALZ,FALX,FAL,FF1,FF2,FF3,VARI,DT,DAM,_VRT)
      const [mid, falz, falx, fal, ff1, ff2, ff3, vari, dt, dam, vrt] = c95[3].split(",").map(v => v.trim() === "" ? 0 : parseFloat(v));
      const v = vari || 1, n = (v - 1) % 4, face = n % 2 === 1, inside = n >= 2;
      if (v >= 5 && v <= 8) doFinish(c95[1], c95[2], (ff3 || f / sc()) * sc(), ln, inside);        // лише чистова
      else doRough(c95[1], c95[2], { face, inside, depth: (mid || 1) * sc(), ret: (vrt || 1) * sc(),
        allowX: ((falx || 0) + (fal || 0)) * sc(), allowZ: ((falz || 0) + (fal || 0)) * sc(),   // FALX — радіальний
        feed: (ff1 || f / sc()) * sc(), plunge: ff2 ? ff2 * sc() : undefined,
        chip: dam > 0 ? { dam: dam * sc(), dt: dt || 0 } : undefined, finFeed: v >= 9 ? (ff3 || f / sc()) * sc() : undefined }, ln);
      return;
    }
    const ex = d.pre!(l.toUpperCase(), ctx);
    if (ex === null) { diags.push({ line: ln, msg: `Кадр не підтримується для ${d.name} (невідомий, макро або цикл поза профілем): «${l}»` }); return; }
    for (const el of ex) {
      const fagCycle = dialect === "fagor" && /\bG6[89]\b/.test(el);   // там «M» — припуск по Z, а не M-код
      const w: Record<string, number> = {}, gs: number[] = [];
      let subCall = false;
      for (const m of el.matchAll(/([A-Z])\s*(-?\d*\.?\d+)/g)) {
        const k = m[1], v = parseFloat(m[2]);
        if (k === "G") gs.push(v);
        else if (k === "M" && !fagCycle && !d.noSubs && (v === 98 || v === 99)) { if (v === 98) subCall = true; else retReq = true; }
        else if (k === "M" && !fagCycle) {
          if (!knownMs.has(v) && !d.lenientM) diags.push({ line: ln, msg: `M${v}: не підтримується симулятором` });
          if (v === 3 || v === 4) push({ t: "Spindle", on: true, cw: v === 3, ...base(ln) });
          if (v === 5) push({ t: "Spindle", on: false, cw: true, ...base(ln) });
          if (v === 7 || v === 8) push({ t: "Coolant", on: true, tsc: v === 7, ...base(ln) });
          if (v === 9) push({ t: "Coolant", on: false, ...base(ln) });
          if (v === 21) push({ t: "Tailstock", on: true, ...base(ln) });
          if (v === 22) push({ t: "Tailstock", on: false, ...base(ln) });
          if (v === 30 || v === 2) ended = true;
        } else w[k] = v;
      }
      if (subCall) {   // M98 Pnnnn [Lk] | M98 Pkkkknnnn (Fanuc-стиль: старші цифри — повтори, молодші 4 — номер O)
        if (w.P === undefined) diags.push({ line: ln, msg: "M98 без параметра P (номер підпрограми Oxxxx)" });
        else {
          const P = Math.floor(w.P), packed = !d.noPackedRepeat && P > 9999;
          callReq = { num: packed ? P % 10000 : P, count: Math.min(packed ? Math.floor(P / 10000) : Math.floor(w.L ?? 1), 9999), ln, raw: l };
        }
      }
      let tc = 0;
      for (const gc of gs) {
        if (!known(gc)) { diags.push({ line: ln, msg: `G${gc}: невідомий або непідтримуваний код` }); continue; }
        if (unitsG && gc === 70) inch = true;
        else if (unitsG && gc === 71) inch = false;
        else if (gc === 74 && mode === "turn") diags.push({ line: ln, msg: "G74 (торцева канавка) у точінні не підтримується" });
        else if (dialect === "fagor" && mode === "turn" && (gc === 81 || gc === 82)) tc = gc;   // Fagor: прямі цикли точіння/торцювання
        else if (!unitsG && mode === "mill" && (gc === 73 || gc === 74)) cycle = gc;              // G73 peck / G74 лівий мітчик
        else if (!unitsG && [70, 71, 72, 73, 76].includes(gc)) tc = gc;
        else if (gc === 90.1) arcAbs = true; else if (gc === 91.1) arcAbs = false;
        else if (dialect === "fagor" && (gc === 68 || gc === 69)) tc = gc;
        else if (gc === 90) abs = true; else if (gc === 91) abs = false;
        else if (gc === 20) inch = true; else if (gc === 21) inch = false;
        else if (gc <= 3) { g = gc; cycle = 0; }
        else if ([81, 82, 83, 84, 85, 86, 89].includes(gc)) cycle = gc;
        else if (gc === 80) cycle = 0;
        else if (gc === 98) retInit = true; else if (gc === 99) retInit = false;
        else if (gc === 4) push({ t: "Dwell", sec: w.P ? w.P / 1000 : (w.X ?? 0), ...base(ln) });
      }
      if (w.T !== undefined) { tool = mode === "turn" && w.T >= 100 ? Math.floor(w.T / 100) : w.T;   // T0101 = інструмент 1, коректор 01
         push({ t: "ToolChange", n: tool, ...base(ln) }); }
      if (w.S !== undefined && tc !== 68 && tc !== 69) s = w.S;   // у Fagor G68/G69 «S» — номер блоку
      if (w.F !== undefined) f = w.F * sc();
      if (tc) {
        if (mode !== "turn") { diags.push({ line: ln, msg: `G${tc}: токарний цикл, перемкніть режим на «Точіння»` }); continue; }
        const fd = w.F !== undefined ? w.F * sc() : f;
        const ux = Math.abs(w.U ?? 0) * sc() / (isDia() ? 2 : 1), uz = (w.W ?? 0) * sc();   // припуски: X → радіальний
        if (tc === 71 || tc === 72) {      // 1-й блок: G71 U(глибина R) / G72 W(глибина) R;  2-й: P Q U W F
          if (w.P === undefined) rough = { d: ((tc === 71 ? w.U : w.W) ?? w.D ?? 1) * sc(), r: (w.R ?? 0.5) * sc() };
          else doRough(w.P, w.Q ?? w.P, { face: tc === 72, inside: (w.U ?? 0) < 0, depth: w.D !== undefined ? w.D * sc() : rough.d,   // Haas: D — глибина в одному кадрі
 ret: rough.r, allowX: ux, allowZ: uz, feed: fd }, ln);
        } else if (tc === 73) {            // G73 U(зсув X, радіус) W(зсув Z) R(к-ть проходів);  P Q U W F
          if (w.P === undefined) pat = { rx: (w.U ?? 0) * sc(), rz: (w.W ?? 0) * sc(), n: w.R ?? 1 };
          else doPattern(w.P, w.Q ?? w.P, w.D ?? pat.n, w.I !== undefined ? w.I * sc() : pat.rx, w.K !== undefined ? w.K * sc() : pat.rz, ux, uz, fd, ln);   // Haas: D, I, K
        } else if (tc === 68 || tc === 69) { // Fagor: G68 — вздовж X, G69 — вздовж Z; X Z C D L M F H S E
          if (w.X !== undefined || w.Z !== undefined)
            emit([{ t: "Rapid", x: w.X !== undefined ? (isDia() ? w.X / 2 : w.X) * sc() : p.x, z: w.Z !== undefined ? w.Z * sc() : p.z }], ln);
          doRough(w.S ?? 0, w.E ?? 0, { face: tc === 68, depth: (w.C ?? 1) * sc(), ret: (w.D ?? 0.5) * sc(),
            allowX: (w.L ?? 0) * sc() / (isDia() ? 2 : 1), allowZ: (w.M ?? 0) * sc(), feed: fd,
            finFeed: w.H !== undefined ? w.H * sc() : undefined }, ln);
        } else if (tc === 81 || tc === 82) { // Fagor токарка: G81 — прямий прохід вздовж Z, G82 — торцювання
          const x0 = p.x, z0 = p.z, xe = w.X !== undefined ? (isDia() ? w.X / 2 : w.X) * sc() : x0, ze = w.Z !== undefined ? w.Z * sc() : z0;
          emit(tc === 81 ? [{ t: "Rapid", x: xe, z: z0 }, { t: "Linear", x: xe, z: ze }, { t: "Linear", x: x0, z: ze }, { t: "Rapid", x: x0, z: z0 }]
                         : [{ t: "Rapid", x: x0, z: ze }, { t: "Linear", x: xe, z: ze }, { t: "Linear", x: xe, z: z0 }, { t: "Rapid", x: x0, z: z0 }], ln, fd);
        } else if (tc === 70) doFinish(w.P, w.Q ?? w.P, fd, ln, lastInside);
        else if (tc === 76 && w.X !== undefined && w.Z !== undefined) { // 2-й блок G76 (або однокадровий X Z K F)
          const pitch = (w.F ?? w.E ?? 1) * sc();
          const xMinor = (isDia() ? w.X / 2 : w.X) * sc();
          const h = (w.K !== undefined ? w.K : w.P !== undefined ? w.P / 1000 : 0.6134 * (w.F ?? 1)) * sc();
          const d1 = (w.Q !== undefined ? w.Q / 1000 : w.D !== undefined ? w.D : h / 4) * sc();   // Haas: D — перша глибина
          const beforeLen = ops.length;
          emit(threadPasses({ x: p.x, z: p.z }, xMinor, w.Z * sc(), h, d1), ln, pitch * (s || 1));
          for (let k = beforeLen; k < ops.length; k++) { const op = ops[k]; if (op.t === "Linear" && Math.abs(op.to.z - op.from.z) > 1e-4) op.thread = { kind: "turn", pitch }; }
        }
        continue;
      }
      const hasMove = w.X !== undefined || w.Y !== undefined || w.Z !== undefined || (turnInc && (w.U !== undefined || w.W !== undefined));
      if (cycle && (hasMove || w.R !== undefined)) {   // розгортання постійного циклу
        if (w.R !== undefined) cr = w.R; if (w.Q !== undefined) cq = w.Q; if (w.P !== undefined) cp = w.P; if (w.Z !== undefined) cz = w.Z;
        const x = w.X !== undefined ? (abs ? w.X * sc() : p.x + w.X * sc()) : p.x;
        const y = w.Y !== undefined ? (abs ? w.Y * sc() : p.y + w.Y * sc()) : p.y;
        const zInit = p.z, zr = cr * sc(), zd = cz * sc();
        const mv = (t: "Rapid" | "Linear", z: number, nx = p.x, ny = p.y, isTap = false) => {
          const pitch = s > 0 ? Math.max(0.4, Math.min(4, f / s)) : 1.5;
          push({ t, from: { ...p }, to: { x: nx, y: ny, z }, ...base(ln), ...(isTap ? { thread: { kind: "mill" as const, pitch } } : {}) } as IR); p = { x: nx, y: ny, z }; };
        mv("Rapid", p.z, x, y); mv("Rapid", zr);
        const feedOut = [74, 84, 85, 89].includes(cycle);          // мітчик/розточування: хід назад на подачі
        if ((cycle === 83 || cycle === 73) && cq > 0) {
          let cur = zr; const q = cq * sc();
          while (cur > zd + 1e-6) {
            const nx = Math.max(cur - q, zd);
            mv("Linear", nx);
            if (nx > zd) {
              if (cycle === 83) { mv("Rapid", zr); mv("Rapid", nx + 0.5 * sc()); }   // G83: повний відхід на R
              else mv("Rapid", nx + 0.5 * sc());                                      // G73: короткий відхід (злам стружки)
            }
            cur = nx;
          }
        } else { mv("Linear", zd, p.x, p.y, cycle === 84 || cycle === 74); if (cycle === 82 || cycle === 89 || cp) push({ t: "Dwell", sec: cp / 1000, ...base(ln) }); }
        if (feedOut) mv("Linear", zr);
        mv("Rapid", retInit ? Math.max(zInit, zr) : zr);
        continue;
      }
      if (hasMove && !cycle) {
        const X = w.X !== undefined ? (mode === "turn" && isDia() ? w.X / 2 : w.X) * sc() : undefined;
        const to: V3 = {
          x: X !== undefined ? (abs ? X : p.x + X) : turnInc && w.U !== undefined ? p.x + (isDia() ? w.U / 2 : w.U) * sc() : p.x,
          y: mode === "turn" ? 0 : w.Y !== undefined ? (abs ? w.Y * sc() : p.y + w.Y * sc()) : p.y,
          z: w.Z !== undefined ? (abs ? w.Z * sc() : p.z + w.Z * sc()) : turnInc && w.W !== undefined ? p.z + w.W * sc() : p.z };
        if (g === 0) push({ t: "Rapid", from: { ...p }, to, ...base(ln) });
        else if (g === 1) push({ t: "Linear", from: { ...p }, to, ...base(ln) });
        else {
          const cw = g === 2;
          const c = arcAbs ? (mode === "turn" ? { x: (w.I !== undefined ? (isDia() ? w.I / 2 : w.I) * sc() : p.x), y: 0, z: (w.K ?? p.z / sc()) * sc() }
                                               : { x: (w.I ?? p.x / sc()) * sc(), y: (w.J ?? p.y / sc()) * sc(), z: p.z })
            : w.R !== undefined ? arcCenterR(p, to, w.R * sc(), cw, mode)
            : mode === "turn" ? { x: p.x + (w.I ?? 0) * sc(), y: 0, z: p.z + (w.K ?? 0) * sc() }
                              : { x: p.x + (w.I ?? 0) * sc(), y: p.y + (w.J ?? 0) * sc(), z: p.z };
          push({ t: "Arc", from: { ...p }, to, center: c, cw, ...base(ln) });
        }
        p = to;
      }
    }
  };
  // Головний цикл виконання: лічильник кадрів + стек викликів (M98 -> Oxxxx ... M99)
  const stack: { ret: number; left: number; start: number }[] = [];
  let pc = 0, steps = 0;
  while (pc < rawLines.length && !ended) {
    if (++steps > MAX_STEPS) { diags.push({ line: pc + 1, msg: `Перевищено ліміт виконання (${MAX_STEPS} кадрів): перевірте повтори L/P та рекурсію підпрограм` }); break; }
    execLine(rawLines[pc], pc);
    if (ended) break;
    const call = takeCall();
    if (call) {
      if (call.count < 1) { pc++; continue; }                         // L0 — виклик пропускається
      const tgt = labels.get(call.num), name = "O" + String(call.num).padStart(4, "0");
      if (tgt === undefined) diags.push({ line: call.ln, msg: `Підпрограму ${name} не знайдено (M98 P${call.num}): у файлі немає рядка «${name}»` });
      else if (stack.length >= MAX_DEPTH) diags.push({ line: call.ln, msg: `Перевищено глибину викликів підпрограм (${MAX_DEPTH} рівнів) на виклику ${name}: імовірна нескінченна рекурсія` });
      else { stack.push({ ret: pc + 1, left: call.count - 1, start: tgt + 1 }); pc = tgt + 1; continue; }
    } else if (retReq) {
      retReq = false;
      const fr = stack[stack.length - 1];
      if (!fr) { ended = true; break; }                               // M99 у головній програмі — кінець
      if (fr.left > 0) { fr.left--; pc = fr.start; } else { stack.pop(); pc = fr.ret; }
      continue;
    }
    pc++;
  }
  const seen = new Set<string>();   // підпрограма з повторами не має дублювати однакові діагностики
  return { ops, diags: diags.filter(x => { const k = x.line + "|" + x.msg; return seen.has(k) ? false : (seen.add(k), true); }), timeSec: time };
}
function arcCenterR(a: V3, b: V3, r: number, cw: boolean, mode: Mode): V3 {
  const [u1, v1, u2, v2] = mode === "turn" ? [a.z, a.x, b.z, b.x] : [a.x, a.y, b.x, b.y];
  const dx = u2 - u1, dy = v2 - v1, q = Math.hypot(dx, dy) || 1e-9;
  const h = Math.sqrt(Math.max(r * r - q * q / 4, 0)) * (cw === (r > 0) ? -1 : 1);
  const cu = (u1 + u2) / 2 - h * dy / q, cv = (v1 + v2) / 2 + h * dx / q;
  return mode === "turn" ? { x: cv, y: 0, z: cu } : { x: cu, y: cv, z: a.z };
}
function arcGeom(o: Extract<IR, { t: "Arc" }>, mode: Mode) {
  const [a0, a1, a2, a3, cu, cv] = mode === "turn"
    ? [o.from.z, o.from.x, o.to.z, o.to.x, o.center.z, o.center.x] : [o.from.x, o.from.y, o.to.x, o.to.y, o.center.x, o.center.y];
  const s = Math.atan2(a1 - cv, a0 - cu); let e = Math.atan2(a3 - cv, a2 - cu);
  if (o.cw && e >= s) e -= 2 * Math.PI; if (!o.cw && e <= s) e += 2 * Math.PI;
  return { a0, a1, cu, cv, s, e, r: Math.hypot(a0 - cu, a1 - cv) };
}
/** Кількість відрізків дуги, при якій хорда не довша за `chord` мм (для гладких країв канавок і отворів). */
export function arcSegments(o: Extract<IR, { t: "Arc" }>, mode: Mode, chord = 0.4): number {
  const g = arcGeom(o, mode), n = Math.ceil(Math.abs(g.e - g.s) * g.r / chord);
  return Math.min(720, Math.max(16, Number.isFinite(n) ? n : 16));
}
export function arcPoints(o: Extract<IR, { t: "Arc" }>, mode: Mode, n = 32): V3[] {
  const { cu, cv, s, e, r } = arcGeom(o, mode), pts: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = s + (e - s) * i / n, u = cu + r * Math.cos(t), v = cv + r * Math.sin(t);
    pts.push(mode === "turn" ? { x: v, y: 0, z: u } : { x: u, y: v, z: o.from.z + (o.to.z - o.from.z) * i / n });
  }
  return pts;
}

/** Довжина ходу (мм): лінійний — 3D-відрізок; дуга — довжина дуги (+ крок по Z для гвинтової); решта — 0. */
export function opLength(o: IR, mode: Mode): number {
  if (o.t === "Linear" || o.t === "Rapid") return Math.hypot(o.to.x - o.from.x, o.to.y - o.from.y, o.to.z - o.from.z);
  if (o.t === "Arc") { const g = arcGeom(o, mode); return Math.hypot(Math.abs(g.e - g.s) * g.r, mode === "turn" ? 0 : o.to.z - o.from.z); }
  return 0;
}
export const isMotion = (o: IR): o is Extract<IR, { t: "Rapid" | "Linear" | "Arc" }> => o.t === "Rapid" || o.t === "Linear" || o.t === "Arc";
/** Точка на ході за часткою f∈[0,1] уздовж траєкторії (дуга — за кутом, а не по хорді). */
export function opAt(o: Extract<IR, { t: "Rapid" | "Linear" | "Arc" }>, f: number, mode: Mode): V3 {
  if (f <= 0) return { ...o.from }; if (f >= 1) return { ...o.to };
  if (o.t === "Arc") {
    const g = arcGeom(o, mode), t = g.s + (g.e - g.s) * f, u = g.cu + g.r * Math.cos(t), v = g.cv + g.r * Math.sin(t);
    return mode === "turn" ? { x: v, y: 0, z: u } : { x: u, y: v, z: o.from.z + (o.to.z - o.from.z) * f };
  }
  return { x: o.from.x + (o.to.x - o.from.x) * f, y: o.from.y + (o.to.y - o.from.y) * f, z: o.from.z + (o.to.z - o.from.z) * f };
}
/** Початкова частина ходу [0, f] як окремий хід (для часткового зйому матеріалу під час плавної анімації). */
export function opPrefix(o: Extract<IR, { t: "Rapid" | "Linear" | "Arc" }>, f: number, mode: Mode): IR {
  if (f >= 1 - 1e-9) return o;
  if (o.t === "Arc") return f <= 1e-6 ? { ...o, t: "Linear", to: { ...o.from } } as IR : { ...o, to: opAt(o, f, mode) };   // нульова дуга = повне коло, тому вироджуємо
  return { ...o, to: opAt(o, f, mode) };
}
