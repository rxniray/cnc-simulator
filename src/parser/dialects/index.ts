import { Dialect, DialectId, PreCtx } from "./types";
const num = (s: string) => parseFloat(s.replace("+", ""));
const pass: Dialect["pre"] = l => [l];

/** Siemens: CYCLE81/82/83(RTP,RFP,SDIS,DP,DPR,DTB/FDEP) -> G81/G82/G83; CR= -> R; інші CYCLEnn — не підтримуються */
const siemens: Dialect["pre"] = l => {
  if (/^MCALL\b/.test(l)) return null;                         // модальний виклик циклу не підтримується
  const m = l.match(/^CYCLE(\d+)\s*\(([^)]*)\)/);
  if (m) {
    const a = m[2].split(",").map(s => s.trim() === "" ? 0 : num(s));
    const [rtp, rfp, sdis, dp] = a, r = rfp + sdis;
    if (m[1] === "81") return [`G81 Z${dp} R${r}`];
    if (m[1] === "82") return [`G82 Z${dp} R${r} P${Math.round((a[5] || 0) * 1000)}`];
    if (m[1] === "83") return [`G83 Z${dp} R${r} Q${Math.abs(a[5]) || Math.abs(rfp - dp) / 3}`];
    return null;
  }
  return [l.replace(/\bCR=(-?[\d.]+)/g, "R$1").replace(/\b(RND|CHF)=[\d.]+/g, "")];
};

/** Heidenhain Klartext: TOOL CALL, L/C, CC (абсолютний центр через G90.1), Q-параметри, CYCL DEF 200 + CYCL CALL / M99 */
const heidCycle = (v: Record<string, number>): string[] | null => {
  if (v._cyc !== 200) return null;                              // підтримується лише цикл 200 (свердління)
  const q = (n: number, d = 0) => v["Q" + n] ?? d;
  const surf = q(203), R = surf + q(200), Z = surf + q(201), peck = q(202), f = q(206, 100), dw = q(211);
  if (peck > 0 && Math.abs(q(201)) > peck) return [`G83 Z${Z} R${R} Q${peck} F${f}`];
  if (dw > 0) return [`G82 Z${Z} R${R} P${Math.round(dw * 1000)} F${f}`];
  return [`G81 Z${Z} R${R} F${f}`];
};
const heid: Dialect["pre"] = (l, ctx: PreCtx) => {
  const v = ctx.vars;
  l = l.replace(/^\d+\s+/, "").replace(/\s*~\s*$/, "").trim();
  if (!l || /^(BEGIN PGM|END PGM|BLK FORM|FUNCTION MODE|TOOL DEF)/.test(l)) return [];
  for (const t of l.matchAll(/\bQ(\d+)\s*=\s*([+-]?\d*\.?\d+)/g)) v["Q" + t[1]] = num(t[2]);
  let m = l.match(/^CYCL DEF\s+(\d+)/);
  if (m) { v._cyc = +m[1]; return []; }
  if (/^Q\d+\s*=/.test(l)) return [];
  if (/^CYCL CALL/.test(l)) return heidCycle(v);
  m = l.match(/^TOOL CALL\s+(\d+)\s*[XYZ]?\s*(?:S(\d+))?/);
  if (m) return [`T${m[1]}`, m[2] ? `S${m[2]} M3` : ""];
  m = l.match(/^CC\s+(.*)$/);
  if (m) { for (const t of m[1].matchAll(/([XYZ])\s*([+-]?\d*\.?\d+)/g)) v["cc" + t[1]] = num(t[2]); return []; }
  m = l.match(/^(L|C)\s+(.*)$/);
  if (m) {
    const call = /\bM99\b/.test(m[2]), rapid = /FMAX/.test(m[2]), cw = /DR-/.test(m[2]);
    const body = m[2].replace(/\bM99\b/, "").replace(/\+(?=\d)/g, "").replace(/FMAX/, "").replace(/\bR[0LR]\b/g, "").replace(/DR[+-]/, "");
    const out = m[1] === "L" ? [`${rapid ? "G0" : "G1"} ${body}`]
      : ["G90.1", `${cw ? "G2" : "G3"} ${body} I${v.ccX ?? 0} J${v.ccY ?? 0} K${v.ccZ ?? 0}`, "G91.1"];
    if (call) { const c = heidCycle(v); if (!c) return null; out.push(...c); }
    return out;
  }
  if (/^M\d+/.test(l)) return [l];
  return null;
};
/** Fagor: P-параметри (P1=10) */
const fagor: Dialect["pre"] = (l, ctx) => {
  const a = l.match(/^P(\d+)\s*=\s*(-?[\d.]+)$/);
  if (a) { ctx.vars["P" + a[1]] = parseFloat(a[2]); return []; }
  return [l.replace(/\bP(\d+)\b/g, (s, n) => ("P" + n) in ctx.vars ? String(ctx.vars["P" + n]) : s)];
};
/** Okuma: G15 Hn (вибір зсуву) -> G54+; G85 = чорнове точіння (-> G71), G71 = різьба (-> G76 однокадровий); мітки NAT/NAM */
const okuma: Dialect["pre"] = (l, ctx) => {
  if (/^(NAT|NAM|\$)/.test(l)) return [];
  const h = l.match(/^G15\s+H(\d)\b(.*)$/);
  if (h) return [`G${53 + +h[1]}${h[2]}`];
  if (ctx.mode !== "turn") return [l];                       // на фрезері G85 — звичайне розточування
  return [l.replace(/^G71\b/, "G76").replace(/^G85\b/, "G71")];
};
/** Haas: G04 P — секунди (десяткові) -> G4 X; макровиклики G65 не виконуються */
const haas: Dialect["pre"] = l => {
  if (/^G65\b/.test(l)) return null;
  return [l.replace(/^G0?4\s+P\s*(-?\d*\.?\d+)/, "G4 X$1")];
};
const noMacro: Dialect["pre"] = l => /^G65\b/.test(l) ? null : [l];
/** Selca: G89 «диференційоване свердління» -> peck-цикл G83 */
const selca: Dialect["pre"] = l => [l.replace(/^G89\b/, "G83")];

export const DIALECTS: Record<DialectId, Dialect> = {
  fanuc: { id: "fanuc", name: "FANUC 0i/30i/31i", pre: noMacro, knownM: [19],
    note: "Еталонний профіль: G71/G72/G73/G70/G76, G81–G89, T0101." },
  siemens: { id: "siemens", noSubs: true, name: "SIEMENS SINUMERIK 840D/828D", pre: siemens, unitsG: true, knownM: [19],
    note: "CYCLE81/82/83/95, CR=, DIAMON/DIAMOF/DIAM90; G70/G71 = дюйм/мм." },
  haas: { id: "haas", noPackedRepeat: true, name: "HAAS", pre: haas, knownG: [154, 187], knownM: [19, 31, 33, 41, 42],
    note: "Однокадровий G71/G73/G76 (D, I, K), G04 P у секундах, G154 P, G187. M98/M99 — підпрограми Oxxxx (повтори лише через L); G65 не виконується." },
  mazak: { id: "mazak", name: "MAZAK EIA/ISO", pre: noMacro, knownM: [19],
    note: "EIA/ISO-режим Fanuc-сумісний. Mazatrol (діалогове програмування) не підтримується." },
  okuma: { id: "okuma", noSubs: true, name: "OKUMA OSP-P/OSP-U", pre: okuma, knownM: [19],
    note: "G15 Hn, G85 (чорнове точіння), G71 (різьба), мітки NAT/NAM." },
  heidenhain: { id: "heidenhain", noSubs: true, name: "HEIDENHAIN TNC (Klartext)", pre: heid, knownM: [19, 13, 14],
    note: "TOOL CALL, L/C/CC, Q-параметри, CYCL DEF 200 + CYCL CALL / M99. Інші цикли та FN-функції — ні." },
  mitsubishi: { id: "mitsubishi", name: "MITSUBISHI M700/M800", pre: noMacro, knownG: [5, 5.1, 8, 54.1, 61.1, 43.4], knownM: [19],
    note: "G05/G05.1 (швидкісний режим), G61.1, G54.1 Pn, G43.4 — приймаються без дії." },
  dmgmori: { id: "dmgmori", name: "DMG MORI CELOS/MAPPS", pre: noMacro, knownM: [19],
    note: "Профіль Fanuc-сумісного ISO (MAPPS). Специфічні функції CELOS-додатків не відтворюються." },
  makino: { id: "makino", name: "MAKINO Professional", pre: noMacro, knownG: [5, 5.1, 8], knownM: [19],
    note: "Fanuc-сумісний, G05/G05.1/G08 приймаються без дії. Макровиклики G65 Pxxxx не виконуються." },
  fagor: { id: "fagor", noSubs: true, name: "FAGOR 8055/8065", pre: fagor, unitsG: true, knownM: [19],
    note: "Фрезер: G81–G89. Токарка: G81/G82 (прямі цикли), G68/G69 (чорнове), P-параметри; G70/G71 = дюйм/мм." },
  pal: { id: "pal", name: "PAL", pre: pass, knownM: [19],
    note: "Цикли G81 (свердління), G83 (глибоке з повним відходом), G84, G85, G86 (розточування). G72 (кишеня), G31 (різьба) — не підтримуються." },
  bennet: { id: "bennet", name: "BENNET", pre: pass, lenientM: true,
    note: "ISO-профіль фрезерного центру для дерева. M-коди (вакуумні зони, притискачі) залежать від верстата, тому приймаються будь-які без дії." },
  selca: { id: "selca", name: "SELCA S3000/S4000", pre: selca, unitsG: true, knownM: [19],
    note: "G70/G71 = дюйм/мм, G81, G89 (-> peck), G20/G21. G72/G73 (підпрограми), G78/G79 (кишені) — не підтримуються." },
  iso: { id: "iso", name: "ISO RS-274 / GRBL / LinuxCNC", pre: pass,
    note: "Базовий стандарт: G0–G3, G81–G89 (LinuxCNC), G90/G91, G94." },
};
