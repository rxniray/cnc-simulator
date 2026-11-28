import { IR, V3 } from "./ir";
/** Точка в площині XZ: x — РАДІУС, z — вісь шпинделя */
export interface P2 { x: number; z: number }
export type Seg = { t: "Rapid" | "Linear"; x: number; z: number; f?: number; plunge?: boolean } | { t: "Dwell"; sec: number };
/** Робочі координати циклу: a — вісь РІВНІВ (глибина), b — вісь ПРОХОДУ (різання у бік спадання b) */
interface AB { a: number; b: number }

export function contourPoly(ops: IR[], arc: (o: Extract<IR, { t: "Arc" }>) => V3[]): P2[] {
  const out: P2[] = [];
  for (const o of ops) {
    if (o.t !== "Rapid" && o.t !== "Linear" && o.t !== "Arc") continue;
    if (!out.length) { out.push({ x: o.to.x, z: o.to.z }); continue; }
    if (o.t === "Arc") arc(o).slice(1).forEach(q => out.push({ x: q.x, z: q.z }));
    else out.push({ x: o.to.x, z: o.to.z });
  }
  return out;
}

/** Вільні проміжки по b на рівні lvl (де контур не вище рівня). Тип I — лише перший; тип II — також кишені. */
function intervals(poly: AB[], lvl: number, b0: number, typeII: boolean): [number, number][] {
  const out: [number, number][] = [];
  let start: number | null = null;
  if (poly[0].a <= lvl) start = b0;
  else if (!typeII) return out;
  else if (poly[0].b < b0) out.push([b0, poly[0].b]);
  for (let i = 0; i < poly.length - 1; i++) {
    const p = poly[i], q = poly[i + 1];
    const bc = () => p.b + (q.b - p.b) * (lvl - p.a) / (q.a - p.a);
    if (p.a <= lvl && q.a > lvl) { if (start !== null) { out.push([start, bc()]); start = null; } }
    else if (p.a > lvl && q.a <= lvl) start = bc();
  }
  if (start !== null) out.push([start, poly[poly.length - 1].b]);
  return out;
}

export interface RoughOpt {
  face: boolean;            // true: G72/Fagor G68/VARI 2,4 (проходи вздовж X), false: G71/G69 (вздовж Z)
  inside: boolean;          // розточування (рівні йдуть до більшого радіуса)
  typeII: boolean;          // контур з кишенями (перший кадр рухається по обох осях)
  depth: number; ret: number; allowX: number; allowZ: number;   // allowX — РАДІАЛЬНИЙ
  chip?: { dam: number; dt: number };                          // розлом стружки (Siemens DAM/DT)
  plungeFeed?: number;                                         // подача врізання в кишеню
}

export function roughCycle(raw: P2[], st: P2, o: RoughOpt): Seg[] {
  const out: Seg[] = [];
  if (!raw.length || o.depth <= 0) return out;
  const s = o.inside && !o.face ? -1 : 1;      // розточування: рівні йдуть до більшого радіуса
  const A = o.face ? o.allowZ : o.allowX, B = o.face ? o.allowX : o.allowZ;
  const toAB = (q: P2): AB => o.face ? { a: q.z, b: o.inside ? -q.x : q.x } : { a: s * q.x, b: q.z };   // торець внутрішній: прохід від осі назовні
  const back = (t: "Rapid" | "Linear", a: number, b: number, f?: number, plunge?: boolean): Seg =>
    o.face ? { t, x: o.inside ? -b : b, z: a, f, plunge } : { t, x: s * a, z: b, f, plunge };
  const poly = raw.map(toAB).map(q => ({ a: q.a + A, b: q.b + B }));
  const S = toAB(st);
  const amin = Math.min(...poly.map(q => q.a));
  const cut = (lvl: number, b0: number, b1: number) => {
    let b = b0;
    while (b > b1 + 1e-9) {
      b = Math.max(b - (o.chip?.dam || 1e9), b1);
      out.push(back("Linear", lvl, b));
      if (o.chip && o.chip.dt > 0 && b > b1 + 1e-9) out.push({ t: "Dwell", sec: o.chip.dt });
    }
  };
  let lvl = S.a;
  while (lvl > amin + 1e-9) {
    lvl = Math.max(lvl - o.depth, amin);
    let iv = intervals(poly, lvl, S.b, o.typeII);
    if (!o.typeII) iv = iv.slice(0, 1);
    iv.forEach(([b0, b1], k) => {
      if (b1 >= b0 - 1e-9) return;
      const first = k === 0 && b0 === S.b;
      if (first) out.push(back("Rapid", lvl, b0));
      else out.push(back("Rapid", S.a, S.b), back("Rapid", S.a, b0), back("Linear", lvl, b0, o.plungeFeed, true));
      cut(lvl, b0, b1);
      out.push(back("Linear", lvl + o.ret, b1 + o.ret));
      if (first) out.push(back("Rapid", lvl + o.ret, S.b));
      else out.push(back("Rapid", S.a, b1 + o.ret), back("Rapid", S.a, S.b));   // кишеня: вихід у безпечну площину, потім на старт
    });
  }
  out.push(back("Rapid", poly[0].a, S.b));                    // напівчистовий прохід по контуру з припуском
  poly.forEach(q => out.push(back("Linear", q.a, q.b)));
  const last = poly[poly.length - 1];
  out.push(back("Rapid", S.a, last.b), back("Rapid", S.a, S.b));
  return out;
}

/** G73 / Fagor G66: n проходів по еквідистанті контуру; зсув зменшується від relief+finish до finish */
export function patternPasses(raw: P2[], st: P2, n: number, relief: P2, finish: P2): Seg[] {
  const out: Seg[] = [];
  if (!raw.length) return out;
  for (let j = 1; j <= n; j++) {
    const k = n > 1 ? (n - j) / (n - 1) : 0;
    const pts = raw.map(q => ({ x: q.x + finish.x + relief.x * k, z: q.z + finish.z + relief.z * k }));
    out.push({ t: "Rapid", x: pts[0].x, z: pts[0].z });
    pts.forEach(q => out.push({ t: "Linear", x: q.x, z: q.z }));
    out.push({ t: "Rapid", x: st.x, z: pts[pts.length - 1].z }, { t: "Rapid", x: st.x, z: st.z });
  }
  return out;
}

/** Різьба: глибини d1·√i (стала площа стружки) + 2 зачисні проходи */
export function threadPasses(st: P2, xMinor: number, zEnd: number, h: number, d1: number): Seg[] {
  const out: Seg[] = [], xMaj = xMinor + h, safe = xMaj + 1, depths: number[] = [];
  for (let i = 1; d1 * Math.sqrt(i) < h - 1e-9 && i < 200; i++) depths.push(d1 * Math.sqrt(i));
  depths.push(h, h);
  out.push({ t: "Rapid", x: safe, z: st.z });
  for (const d of depths)
    out.push({ t: "Rapid", x: xMaj - d, z: st.z }, { t: "Linear", x: xMaj - d, z: zEnd },
             { t: "Rapid", x: safe, z: zEnd }, { t: "Rapid", x: safe, z: st.z });
  return out;
}
