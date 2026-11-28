import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from "polygon-clipping";
import { IR, V3 } from "../parser/ir";
/** Чиста логіка заготовки (тестується в Node). */

export type ToolSide = "OD" | "ID";
export interface TurnStockOpt { D: number; L: number; P: number; Z: number; ID: number; tool?: ToolSide; tools?: Record<number, ToolSide> }
export interface MillStockOpt { W: number; H: number; T: number; OX: number; OY: number; R: number }
export const DEFAULT_TURN: TurnStockOpt = { D: 60, L: 100, P: 100, Z: 0, ID: 0 };
export const DEFAULT_MILL: MillStockOpt = { W: 80, H: 80, T: 20, OX: -20, OY: -20, R: 3 };

export type StockColorMode = "metal" | "tool" | "op";
export const STOCK_COLOR_MODES: readonly StockColorMode[] = ["metal", "tool", "op"];

export const TOOL_SURFACE_HEX: Record<number, number> = {
  0: 0x94a3b8, // необроблений сирий метал
  1: 0xcbd5e1, // T1 — світло-сірий
  2: 0x60a5fa, // T2 — синюватий
  3: 0xfbbf24, // T3 — золотистий
  4: 0x34d399, // T4 — смарагдовий
  5: 0xf472b6, // T5 — рожево-мідний
  6: 0xa78bfa, // T6 — фіолетовий
};

export function surfaceHexFor(mode: StockColorMode, tool: number, isFinish: boolean, cut: boolean): number {
  if (!cut || mode === "metal") return 0x94a3b8;
  if (mode === "op") return isFinish ? 0xfbbf24 : 0x60a5fa; // чистовий — золотистий, чорновий — синюватий
  if (tool <= 0) return TOOL_SURFACE_HEX[0];
  return TOOL_SURFACE_HEX[tool] ?? TOOL_SURFACE_HEX[((tool - 1) % 6) + 1];
}

export function parseStockComment(src: string): Record<string, number> | null {
  const m = src.match(/(?:;|\()\s*STOCK\b([^\n)]*)/i);
  if (!m) return null;
  const kv: Record<string, number> = {};
  for (const t of m[1].matchAll(/([A-Z]+)\s*=\s*(-?\d*\.?\d+)/gi)) kv[t[1].toUpperCase()] = parseFloat(t[2]);
  return kv;
}
const SIDE: Record<string, ToolSide> = { ID: "ID", BORING: "ID", BORE: "ID", INTERNAL: "ID", OD: "OD", EXTERNAL: "OD", TURNING: "OD", OUTER: "OD" };
export interface StockMeta { tool?: ToolSide; tools: Record<number, ToolSide> }
export function parseStockMeta(src: string): StockMeta {
  const meta: StockMeta = { tools: {} };
  const st = src.match(/(?:;|\()\s*STOCK\b([^\n)]*)/i);
  if (st) { const t = st[1].match(/\b(?:TOOL|TYPE)\s*=\s*([A-Z]+)/i); if (t && SIDE[t[1].toUpperCase()]) meta.tool = SIDE[t[1].toUpperCase()]; }
  for (const m of src.matchAll(/(?:;|\()\s*TOOL\s+T?(\d+)\s*=\s*([A-Z]+)/gi)) if (SIDE[m[2].toUpperCase()]) meta.tools[+m[1]] = SIDE[m[2].toUpperCase()];
  return meta;
}
export function turnOptFrom(kv: Record<string, number> | null, base: TurnStockOpt, meta?: StockMeta): TurnStockOpt {
  const L = kv?.L ?? base.L;
  return {
    D: kv?.D ?? base.D, L, P: Math.min(kv?.P ?? (kv?.L !== undefined ? L : base.P), L), Z: kv?.Z ?? base.Z, ID: kv?.ID ?? base.ID,
    tool: meta?.tool ?? base.tool, tools: { ...base.tools, ...meta?.tools }
  };
}
export function millOptFrom(kv: Record<string, number> | null, base: MillStockOpt): MillStockOpt {
  if (!kv) return base;
  return { W: kv.X ?? base.W, H: kv.Y ?? base.H, T: kv.Z ?? base.T, OX: kv.OX ?? base.OX, OY: kv.OY ?? base.OY, R: kv.R ?? base.R };
}
type Arc = (o: Extract<IR, { t: "Arc" }>) => V3[];
export interface Pt { r: number; z: number; tool?: number; finish?: boolean; cut?: boolean }

function collapse(a: Float32Array, zOf: (i: number) => number, tools?: Int16Array, fin?: Uint8Array): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < a.length; i++) {
    if (i > 0 && i < a.length - 1) {
      const d1 = a[i] - a[i - 1], d2 = a[i + 1] - a[i];
      const sameMeta = !tools || (tools[i] === tools[i - 1] && tools[i] === tools[i + 1] && (!fin || (fin[i] === fin[i - 1] && fin[i] === fin[i + 1])));
      if (Math.abs(d1 - d2) < 1e-4 && sameMeta) continue;
    }
    const t = tools ? tools[i] : 0;
    const f = fin ? fin[i] === 1 : false;
    out.push({ r: a[i], z: zOf(i), tool: t, finish: f, cut: t > 0 });
  }
  return out;
}

export function simplify(pts: Pt[], tol = 0.01): Pt[] {
  const n = pts.length; if (n < 3) return pts.slice();
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  for (let i = 1; i < n - 1; i++) {
    if (pts[i].tool !== pts[i - 1].tool || pts[i].finish !== pts[i - 1].finish) keep[i] = 1;
  }
  const st: [number, number][] = [[0, n - 1]];
  while (st.length) {
    const [i0, i1] = st.pop()!; const A = pts[i0], B = pts[i1], dz = B.z - A.z, dr = B.r - A.r, len = Math.hypot(dz, dr) || 1e-12;
    let mx = 0, mi = -1;
    for (let i = i0 + 1; i < i1; i++) { const d = Math.abs((pts[i].z - A.z) * dr - (pts[i].r - A.r) * dz) / len; if (d > mx) { mx = d; mi = i; } }
    if (mi >= 0 && mx > tol) { keep[mi] = 1; st.push([i0, mi], [mi, i1]); }
  }
  return pts.filter((_, i) => keep[i]);
}

export interface LatheMesh { pos: Float32Array; nor: Float32Array; col: Float32Array; idx: Uint32Array }
export function latheMesh(profile: Pt[], segs: number, phiStart = 0, phiLen = Math.PI * 2, cornerDeg = 30, colorMode: StockColorMode = "metal"): LatheMesh {
  const cosT = Math.cos(cornerDeg * Math.PI / 180), EPS = 1e-9;
  type Seg = { nr: number; nz: number };
  const runs: { p: Pt[]; n: { r: number; z: number }[] }[] = [];
  let cur: Pt[] = [], segN: Seg[] = [];
  const flush = () => {
    if (cur.length >= 2) {
      const n = cur.map((_, i) => {
        const a = segN[i - 1], b = segN[i]; let r = (a?.nr ?? 0) + (b?.nr ?? 0), z = (a?.nz ?? 0) + (b?.nz ?? 0); const l = Math.hypot(r, z) || 1; return { r: r / l, z: z / l };
      });
      runs.push({ p: cur, n });
    }
    cur = []; segN = [];
  };
  let prev: Seg | null = null;
  for (let i = 0; i + 1 < profile.length; i++) {
    const A = profile[i], B = profile[i + 1], dr = B.r - A.r, dz = B.z - A.z, len = Math.hypot(dr, dz);
    if (len < EPS || (A.r < EPS && B.r < EPS)) { flush(); prev = null; continue; }
    const nrm: Seg = { nr: -dz / len, nz: dr / len };
    if (prev && prev.nr * nrm.nr + prev.nz * nrm.nz < cosT) flush();
    if (!cur.length) cur.push(A);
    cur.push(B); segN.push(nrm); prev = nrm;
  }
  flush();
  let nv = 0; for (const r of runs) nv += r.p.length * (segs + 1);
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx: number[] = []; let v = 0;
  for (const run of runs) {
    const base = v, m = run.p.length;
    for (let j = 0; j < m; j++) {
      const P = run.p[j], N = run.n[j];
      const hex = surfaceHexFor(colorMode, P.tool ?? 0, !!P.finish, !!P.cut);
      const cr = ((hex >> 16) & 255) / 255, cg = ((hex >> 8) & 255) / 255, cb = (hex & 255) / 255;
      for (let k = 0; k <= segs; k++) {
        const phi = phiStart + phiLen * k / segs, sn = Math.sin(phi), cs = Math.cos(phi);
        pos[v * 3] = P.r * sn; pos[v * 3 + 1] = P.z; pos[v * 3 + 2] = P.r * cs;
        nor[v * 3] = N.r * sn; nor[v * 3 + 1] = N.z; nor[v * 3 + 2] = N.r * cs;
        col[v * 3] = cr; col[v * 3 + 1] = cg; col[v * 3 + 2] = cb;
        v++;
      }
    }
    for (let j = 0; j + 1 < m; j++) for (let k = 0; k < segs; k++) {
      const A = base + j * (segs + 1) + k, B = A + segs + 1, C = A + 1, D = B + 1;
      idx.push(A, B, C, B, D, C);
    }
  }
  return { pos, nor, col, idx: Uint32Array.from(idx) };
}

/** Токарна заготовка: кільце ri(z) ≤ r ≤ ro(z), вісь Z. */
export class LatheStock {
  opt: TurnStockOpt = { ...DEFAULT_TURN };
  n = 0; dz = 0.1; ro = new Float32Array(0); ri = new Float32Array(0);
  roTool = new Int16Array(0); riTool = new Int16Array(0);
  roFin = new Uint8Array(0); riFin = new Uint8Array(0);
  applied = 0; crashOps: number[] = []; private moved = false; ver = 0;
  didCut = false;

  reset(opt: TurnStockOpt) {
    this.opt = { ...opt };
    this.dz = Math.max(opt.L / 1500, 0.02); this.n = Math.floor(opt.L / this.dz) + 1;
    this.ro = new Float32Array(this.n).fill(opt.D / 2);
    this.ri = new Float32Array(this.n).fill(Math.min(opt.ID / 2, opt.D / 2));
    this.roTool = new Int16Array(this.n).fill(0);
    this.riTool = new Int16Array(this.n).fill(0);
    this.roFin = new Uint8Array(this.n).fill(0);
    this.riFin = new Uint8Array(this.n).fill(0);
    this.applied = 0; this.crashOps = []; this.moved = false; this.ver++; this.didCut = false;
  }
  idx(z: number) { return (this.opt.Z - z) / this.dz; }
  zOf(i: number) { return this.opt.Z - i * this.dz; }

  private cut(x0: number, z0: number, x1: number, z1: number, internal: boolean, plunge: boolean, tool: number, isFinish: boolean): boolean {
    const n = this.n, i0 = this.idx(z0), i1 = this.idx(z1), E = 1e-9;
    const tId = Math.max(1, tool || 1);
    const finFlag = isFinish ? 1 : 0;
    let cutAny = false;
    if (Math.abs(z1 - z0) < 1e-9) {
      const xlo = Math.min(x0, x1), xhi = Math.max(x0, x1);
      if (i0 < -0.5) return false;
      if (plunge) {
        const i = Math.round(i0); if (i < 0 || i >= n) return false;
        if (internal) {
          const nv = Math.min(Math.max(this.ri[i], xhi), this.ro[i]);
          if (nv > this.ri[i] + 1e-5) { this.ri[i] = nv; this.riTool[i] = tId; this.riFin[i] = finFlag; cutAny = true; }
        } else {
          const nv = Math.max(Math.min(this.ro[i], xlo), this.ri[i]);
          if (nv < this.ro[i] - 1e-5) { this.ro[i] = nv; this.roTool[i] = tId; this.roFin[i] = finFlag; cutAny = true; }
        }
        return cutAny;
      }
      for (let i = 0, top = Math.min(Math.floor(i0 + E), n - 1); i <= top; i++) {
        if (internal) {
          if (this.ri[i] < xhi && this.ri[i] >= xlo - 1e-6) {
            const nv = Math.min(xhi, this.ro[i]);
            if (nv > this.ri[i] + 1e-5) { this.ri[i] = nv; this.riTool[i] = tId; this.riFin[i] = finFlag; cutAny = true; }
          }
        } else if (this.ro[i] > xlo && this.ro[i] <= xhi + 1e-6) {
          const nv = Math.max(xlo, this.ri[i]);
          if (nv < this.ro[i] - 1e-5) { this.ro[i] = nv; this.roTool[i] = tId; this.roFin[i] = finFlag; cutAny = true; }
        }
      }
      return cutAny;
    }
    let lo = Math.max(0, Math.ceil(Math.min(i0, i1) - E)), hi = Math.min(n - 1, Math.floor(Math.max(i0, i1) + E));
    if (lo > hi) { const i = Math.round((i0 + i1) / 2); if (i < 0 || i >= n) return false; lo = hi = i; }
    for (let i = lo; i <= hi; i++) {
      const x = x0 + (x1 - x0) * ((i - i0) / (i1 - i0));
      if (internal) {
        const nv = Math.min(Math.max(this.ri[i], x), this.ro[i]);
        if (nv > this.ri[i] + 1e-5) { this.ri[i] = nv; this.riTool[i] = tId; this.riFin[i] = finFlag; cutAny = true; }
      } else {
        const nv = Math.max(Math.min(this.ro[i], x), this.ri[i]);
        if (nv < this.ro[i] - 1e-5) { this.ro[i] = nv; this.roTool[i] = tId; this.roFin[i] = finFlag; cutAny = true; }
      }
    }
    return cutAny;
  }
  private hit(x0: number, z0: number, x1: number, z1: number, materialToo: boolean): boolean {
    const len = Math.hypot(x1 - x0, z1 - z0), steps = Math.min(3000, Math.ceil(len / (this.dz * 2)) + 1);
    const zChuck = this.opt.Z - this.opt.P, rChuck = this.opt.D / 2 * 1.6;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      if (z < zChuck - 1e-6 && x < rChuck && z > zChuck - 40) return true;
      if (!materialToo) continue;
      const i = Math.floor(this.idx(z));
      const inMat = (j: number) => j >= 0 && j < this.n && x > this.ri[j] + 1e-3 && x < this.ro[j] - 1e-3;
      if (inMat(i) && inMat(i + 1)) return true;
    }
    return false;
  }
  private applyOne(o: IR, k: number, arc: Arc): boolean {
    if (o.t === "Rapid") {
      if (this.moved && this.hit(o.from.x, o.from.z, o.to.x, o.to.z, true)) this.crashOps.push(k);
      this.moved = true; return false;
    }
    if (o.t !== "Linear" && o.t !== "Arc") return false;
    this.moved = true; this.ver++;
    const side = this.opt.tools?.[o.tool] ?? this.opt.tool;
    const internal = side ? side === "ID" : !!o.inside, plunge = !!o.plunge;
    const isFinish = !!o.finish || (o.f > 0 && o.f <= 0.14);
    const pts: V3[] = o.t === "Arc" ? arc(o) : [o.from, o.to];
    let cutAny = false;
    for (let j = 0; j < pts.length - 1; j++) {
      if (this.hit(pts[j].x, pts[j].z, pts[j + 1].x, pts[j + 1].z, false)) { this.crashOps.push(k); }
      if (this.cut(pts[j].x, pts[j].z, pts[j + 1].x, pts[j + 1].z, internal, plunge, o.tool, isFinish)) cutAny = true;
    }
    return cutAny;
  }
  apply(ops: IR[], upTo: number, arc: Arc) {
    if (upTo < this.applied) this.reset(this.opt);
    let cutAny = false;
    for (let k = this.applied; k < Math.min(upTo, ops.length); k++) {
      if (this.applyOne(ops[k], k, arc)) cutAny = true;
    }
    this.applied = Math.min(upTo, ops.length);
    this.didCut = cutAny;
  }
  applyPartial(o: IR, k: number, arc: Arc) {
    const m = this.moved;
    const c = this.applyOne(o, k, arc);
    this.moved = m;
    if (c) this.didCut = true;
  }
  outline(): Pt[] {
    const outer = this.outer(), inner = simplify(collapse(this.ri, i => this.zOf(i), this.riTool, this.riFin)).reverse();
    return [...outer, ...inner, outer[0]];
  }
  outer(): Pt[] { return simplify(collapse(this.ro, i => this.zOf(i), this.roTool, this.roFin)); }
  inner(): Pt[] { return this.opt.ID > 0 ? simplify(collapse(this.ri, i => this.zOf(i), this.riTool, this.riFin)) : []; }
}

export type MeshPreset = "low" | "mid" | "high";
export type MeshQuality = MeshPreset | "custom";
export const MESH_SIZE: Record<MeshPreset, number> = { low: 240, mid: 480, high: 800 };
export const MESH_LEVELS: MeshQuality[] = ["low", "mid", "high", "custom"];
export const MESH_CUSTOM_MIN = 64, MESH_CUSTOM_MAX = 1500, MESH_CUSTOM_DEFAULT = 640;
export function meshSizeFor(q: MeshQuality, custom: number = MESH_CUSTOM_DEFAULT): number {
  return q === "custom" ? Math.round(Math.min(MESH_CUSTOM_MAX, Math.max(MESH_CUSTOM_MIN, Number.isFinite(custom) ? custom : MESH_CUSTOM_DEFAULT))) : MESH_SIZE[q];
}
export const MILL_MIN_CELL = 0.1;
export const MILL_TOP: [number, number, number] = [0.80, 0.84, 0.88], MILL_DEEP: [number, number, number] = [0.26, 0.36, 0.52];

export interface CutPaint {
  tool: number;
  finish: boolean;
  poly: MultiPolygon;
}

interface CutLayer {
  z: number;
  poly: MultiPolygon;
  paints: CutPaint[];
}

export type ClipOp = "union" | "intersection" | "difference";
export type ClipEngine = Pick<typeof polygonClipping, "union" | "intersection" | "difference">;
export const CLIP_GRID = 1e5;
export const clipStats = { retried: 0, failed: 0 };

type P2 = [number, number];
const snap = (v: number, g: number) => Math.round(v * g) / g;

function dropCollinear(p: P2[], eps: number): P2[] {
  const n = p.length, out: P2[] = [];
  for (let i = 0; i < n; i++) {
    const a = out.length ? out[out.length - 1] : p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (len > 0 && Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / len < eps) continue;
    out.push(b);
  }
  return out;
}

function cleanRing(r: Ring, g: number, dx: number, dy: number, eps: number): Ring | null {
  let pts: P2[] = [];
  for (const q of r) {
    const x = snap(q[0] + dx, g), y = snap(q[1] + dy, g), l = pts[pts.length - 1];
    if (!l || l[0] !== x || l[1] !== y) pts.push([x, y]);
  }
  while (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (eps > 0) pts = dropCollinear(pts, eps);
  if (pts.length < 3) return null;
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
  if (Math.abs(area) / 2 < 1 / (g * g)) return null;
  pts.push([pts[0][0], pts[0][1]]);
  return pts;
}

function cleanMP(mp: MultiPolygon, g: number, dx = 0, dy = 0, eps = 0): MultiPolygon {
  const out: MultiPolygon = [];
  for (const poly of mp) {
    const outer = poly.length ? cleanRing(poly[0], g, dx, dy, eps) : null;
    if (!outer) continue;
    const holes = poly.slice(1).map(h => cleanRing(h, g, dx, dy, eps)).filter((h): h is Ring => !!h);
    out.push([outer, ...holes]);
  }
  return out;
}

const CLIP_ATTEMPTS: { g: number; dx: number; dy: number; eps: number }[] = [
  { g: CLIP_GRID, dx: 0, dy: 0, eps: 0 },
  { g: 1e4, dx: 0, dy: 0, eps: 0 },
  { g: CLIP_GRID, dx: 3e-5, dy: 2e-5, eps: 0 },
  { g: 1e3, dx: 3e-4, dy: 2e-4, eps: 1e-3 },
];

function runEngine(engine: ClipEngine, op: ClipOp, cl: MultiPolygon[]): MultiPolygon {
  if (op === "intersection") return cl.some(a => !a.length) ? [] : engine.intersection(cl[0], ...cl.slice(1));
  if (op === "difference") {
    if (!cl[0].length) return [];
    const rest = cl.slice(1).filter(a => a.length);
    return rest.length ? engine.difference(cl[0], ...rest) : cl[0];
  }
  const ne = cl.filter(a => a.length);
  return ne.length === 0 ? [] : ne.length === 1 ? ne[0] : engine.union(ne[0], ...ne.slice(1));
}

let warned = false;
export function clipWith(engine: ClipEngine, op: ClipOp, args: MultiPolygon[]): MultiPolygon {
  for (let k = 0; k < CLIP_ATTEMPTS.length; k++) {
    const { g, dx, dy, eps } = CLIP_ATTEMPTS[k];
    try {
      const res = runEngine(engine, op, args.map((a, i) => cleanMP(a, g, i ? dx : 0, i ? dy : 0, eps)));
      if (k) clipStats.retried++;
      return res;
    } catch { /* next */ }
  }
  clipStats.failed++;
  if (!warned) { warned = true; console.warn("polygon-clipping: операцію пропущено після всіх повторів (" + op + ")"); }
  const base = cleanMP(args[0] ?? [], CLIP_GRID);
  if (op === "union") {
    let acc = base;
    for (const a of args.slice(1)) {
      for (const at of CLIP_ATTEMPTS.slice(0, 2)) {
        try { acc = runEngine(engine, "union", [cleanMP(acc, at.g), cleanMP(a, at.g)]); break; } catch { /* next */ }
      }
    }
    return acc;
  }
  return base;
}

export const safeClip = (op: ClipOp, ...args: MultiPolygon[]): MultiPolygon => clipWith(polygonClipping, op, args);

export function pointInMP(mp: MultiPolygon, x: number, y: number): boolean {
  let c = 0;
  for (const poly of mp) for (const ring of poly) for (let i = 0; i + 1 < ring.length; i++) {
    const [x0, y0] = ring[i], [x1, y1] = ring[i + 1];
    if ((y0 > y) !== (y1 > y) && x < x0 + (y - y0) * (x1 - x0) / (y1 - y0)) c++;
  }
  return c % 2 === 1;
}

const circleCache = new Map<number, [number, number][]>();
function unitCircle(segs: number): [number, number][] {
  let c = circleCache.get(segs);
  if (!c) {
    c = [];
    for (let i = 0; i < segs; i++) {
      const a = (2 * Math.PI * i) / segs;
      c.push([Math.cos(a), Math.sin(a)]);
    }
    circleCache.set(segs, c);
  }
  return c;
}

function toolCapsule(ax: number, ay: number, bx: number, by: number, R: number, segs = 48): Polygon {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  const pts: P2[] = [];
  if (len < 1e-6) {
    for (const [cs, sn] of unitCircle(segs)) pts.push([ax + R * cs, ay + R * sn]);
  } else {
    const baseAngle = Math.atan2(dy, dx), half = Math.max(8, Math.round(segs / 2));
    for (let i = 0; i <= half; i++) {
      const a = baseAngle - Math.PI / 2 + (Math.PI * i) / half;
      pts.push([bx + R * Math.cos(a), by + R * Math.sin(a)]);
    }
    for (let i = 0; i <= half; i++) {
      const a = baseAngle + Math.PI / 2 + (Math.PI * i) / half;
      pts.push([ax + R * Math.cos(a), ay + R * Math.sin(a)]);
    }
  }
  const ring: Ring = pts.map(q => [snap(q[0], 1e4), snap(q[1], 1e4)] as P2);
  ring.push([ring[0][0], ring[0][1]]);
  return [ring];
}

function simplifyRing(ring: Ring, tol = 0.025): Ring {
  if (ring.length <= 12) return ring;
  const open = ring.slice(0, -1).map(([x, y]) => ({ r: x, z: y }));
  const simp = simplify(open, tol);
  if (simp.length < 3) return ring;
  const res: Ring = simp.map(p => [snap(p.r, 1e4), snap(p.z, 1e4)] as P2);
  res.push([res[0][0], res[0][1]]);
  return res;
}
function simplifyMP(mp: MultiPolygon, tol = 0.025): MultiPolygon {
  return mp.map(poly => poly.map(r => simplifyRing(r, tol)));
}

export class MillStock {
  opt: MillStockOpt = { ...DEFAULT_MILL };
  applied = 0;
  crashOps: number[] = [];
  ver = 0;
  didCut = false;
  private _layers: CutLayer[] = [];
  get layers(): CutLayer[] { this.flush(); return this._layers; }
  private pending = new Map<string, { z: number; tool: number; finish: boolean; caps: MultiPolygon[] }>();
  private segs = 24;
  private size = MESH_SIZE.mid;

  reset(opt: MillStockOpt, size: number = MESH_SIZE.mid) {
    this.opt = { ...opt };
    this.size = size;
    this.segs = size <= 240 ? 16 : size <= 480 ? 24 : 36;
    this.applied = 0;
    this.crashOps = [];
    this._layers = [];
    this.pending.clear();
    this.ver++;
    this.didCut = false;
  }

  private stockRect(): Polygon {
    const { OX, OY, W, H } = this.opt;
    return [[[OX, OY], [OX + W, OY], [OX + W, OY + H], [OX, OY + H], [OX, OY]]];
  }

  private mergePaints(paints: CutPaint[], tool: number, finish: boolean, poly: MultiPolygon): CutPaint[] {
    if (!poly.length) return paints;
    const out: CutPaint[] = [];
    let mergedNew = poly;
    for (const p of paints) {
      if (p.tool === tool && p.finish === finish) {
        mergedNew = simplifyMP(safeClip("union", p.poly, mergedNew));
      } else {
        const rem = simplifyMP(safeClip("difference", p.poly, poly));
        if (rem.length) out.push({ tool: p.tool, finish: p.finish, poly: rem });
      }
    }
    out.push({ tool, finish, poly: mergedNew });
    return out;
  }

  private sweepPath(pts: V3[], tool: number, finish: boolean): boolean {
    const { T, R, OX, OY, W, H } = this.opt;
    const tId = Math.max(1, tool || 1);
    let added = false;
    for (let j = 0; j < pts.length - 1; j++) {
      const a = pts[j], b = pts[j + 1];
      const minZ = Math.min(a.z, b.z);
      if (minZ >= 0) continue;
      const minX = Math.min(a.x, b.x) - R, maxX = Math.max(a.x, b.x) + R;
      const minY = Math.min(a.y, b.y) - R, maxY = Math.max(a.y, b.y) + R;
      if (maxX < OX || minX > OX + W || maxY < OY || minY > OY + H) continue;
      const z = Math.round(Math.max(-T, minZ) * 100) / 100;
      const cap = toolCapsule(a.x, a.y, b.x, b.y, R, this.segs);
      const key = `${z}:${tId}:${finish ? 1 : 0}`;
      let entry = this.pending.get(key);
      if (!entry) { entry = { z, tool: tId, finish, caps: [] }; this.pending.set(key, entry); }
      entry.caps.push([cap]);
      added = true;
    }
    if (added) this.ver++;
    return added;
  }

  flush() {
    if (!this.pending.size) return;
    const rect: MultiPolygon = [this.stockRect()];
    const entries = [...this.pending.values()];
    this.pending.clear();

    for (const { z, tool, finish, caps } of entries) {
      const mergedCaps = caps.length === 1 ? caps[0] : safeClip("union", ...caps);
      const clipped = safeClip("intersection", mergedCaps, rect);
      if (!clipped.length) continue;

      let found = false;
      for (const layer of this._layers) {
        if (Math.abs(layer.z - z) < 1e-4) {
          layer.poly = simplifyMP(safeClip("union", layer.poly, clipped));
          layer.paints = this.mergePaints(layer.paints, tool, finish, clipped);
          found = true;
        } else if (layer.z > z) {
          layer.poly = simplifyMP(safeClip("union", layer.poly, clipped));
          layer.paints = this.mergePaints(layer.paints, tool, finish, clipped);
        }
      }
      if (!found) {
        let merged: MultiPolygon = clipped;
        let paints: CutPaint[] = [{ tool, finish, poly: clipped }];
        for (const layer of this._layers) {
          if (layer.z < z) {
            merged = simplifyMP(safeClip("union", merged, layer.poly));
            for (const lp of layer.paints) {
              paints = this.mergePaints(paints, lp.tool, lp.finish, lp.poly);
            }
          }
        }
        this._layers.push({ z, poly: merged, paints });
        this._layers.sort((p, q) => q.z - p.z);
      }
    }

    for (let i = this._layers.length - 2; i >= 0; i--) {
      const diff = safeClip("difference", this._layers[i].poly, this._layers[i + 1].poly);
      if (!diff.length) this._layers.splice(i, 1);
    }
  }

  private applyOne(o: IR, k: number, arc: Arc): boolean {
    if (o.t !== "Rapid" && o.t !== "Linear" && o.t !== "Arc") return false;
    const pts: V3[] = o.t === "Arc" ? arc(o) : [o.from, o.to];
    if (o.t !== "Rapid") {
      const finish = !!o.finish || (o.f > 0 && o.f <= 250);
      return this.sweepPath(pts, o.tool, finish);
    }
    for (let j = 0; j < pts.length - 1; j++) {
      const a = pts[j], b = pts[j + 1];
      if (Math.min(a.z, b.z) < -1e-3 && Math.max(a.z, b.z) > -this.opt.T && b.z < a.z) {
        const { OX, OY, W, H } = this.opt;
        if (b.x >= OX && b.x <= OX + W && b.y >= OY && b.y <= OY + H) {
          this.flush();
          const zCheck = Math.min(a.z, b.z);
          const cutAtZ = this._layers.find(l => l.z <= zCheck);
          const e = 1e-3, cp = cutAtZ?.poly;
          const insideCut = !!cp && [[0, 0], [-e, -e], [e, -e], [e, e], [-e, e]].some(([ox, oy]) => pointInMP(cp, b.x + ox, b.y + oy));
          if (!insideCut) this.crashOps.push(k);
        }
      }
    }
    return false;
  }

  apply(ops: IR[], upTo: number, arc: Arc) {
    if (upTo < this.applied) this.reset(this.opt, this.size);
    let cutAny = false;
    for (let k = this.applied; k < Math.min(upTo, ops.length); k++) {
      if (this.applyOne(ops[k], k, arc)) cutAny = true;
    }
    this.applied = Math.min(upTo, ops.length);
    this.didCut = cutAny;
  }

  applyPartial(o: IR, k: number, arc: Arc) {
    if (this.applyOne(o, k, arc)) this.didCut = true;
  }

  getSliceLevels(): { zTop: number; zBot: number; material: MultiPolygon; paints: CutPaint[] }[] {
    this.flush();
    const { T } = this.opt;
    const rect: MultiPolygon = [this.stockRect()];
    const active = this._layers.filter(l => l.z < -1e-5 && l.z > -T + 1e-4);
    const out: { zTop: number; zBot: number; material: MultiPolygon; paints: CutPaint[] }[] = [];

    let curTop = 0;

    for (const l of active) {
      const mat = l.poly.length ? safeClip("difference", rect, l.poly) : rect;
      if (mat.length && curTop > l.z + 1e-5) {
        out.push({ zTop: curTop, zBot: l.z, material: mat, paints: l.paints });
      }
      curTop = l.z;
    }

    const bottomLayers = this._layers.filter(l => l.z <= -T + 1e-4);
    const bottomCut = bottomLayers.length ? bottomLayers[0].poly : [];
    const bottomPaints = bottomLayers.length ? bottomLayers[0].paints : [];
    const botMat = bottomCut.length ? safeClip("difference", rect, bottomCut) : rect;
    if (botMat.length && curTop > -T + 1e-5) {
      out.push({ zTop: curTop, zBot: -T, material: botMat, paints: bottomPaints });
    }
    return out;
  }
}

export type ViewMode = "solid" | "section" | "xray" | "wire" | "paths";
export const VIEW_MODES: readonly ViewMode[] = ["solid", "section", "xray", "wire", "paths"];
export type SectionAxis = "x" | "y";
export const SECTION_AXES: readonly SectionAxis[] = ["x", "y"];
export type TurnCut = 90 | 180;
export const TURN_CUTS: readonly TurnCut[] = [90, 180];
export interface ViewOpt { mode: ViewMode; turnCut: TurnCut; axis: SectionAxis; pos: number; colorBy?: StockColorMode }
export const SECTION_POS_MIN = -50, SECTION_POS_MAX = 50, XRAY_OPACITY = 0.35;
export const DEFAULT_VIEW: ViewOpt = { mode: "solid", turnCut: 90, axis: "x", pos: 0, colorBy: "tool" };

export function lathePhi(v: ViewOpt): { start: number; len: number; caps: number[] } {
  if (v.mode !== "section") return { start: 0, len: Math.PI * 2, caps: [] };
  return v.turnCut === 180 ? { start: Math.PI, len: Math.PI, caps: [Math.PI, Math.PI * 2] } : { start: Math.PI / 2, len: Math.PI * 1.5, caps: [Math.PI / 2, Math.PI * 2] };
}

export function sectionCoord(o: MillStockOpt, axis: SectionAxis, pct: number): number {
  const p = Math.min(SECTION_POS_MAX, Math.max(SECTION_POS_MIN, Number.isFinite(pct) ? pct : 0)), lo = axis === "x" ? o.OX : o.OY, size = axis === "x" ? o.W : o.H, e = Math.min(1e-3, size / 1000);
  return Math.min(lo + size - e, Math.max(lo + e, lo + size / 2 + p / 100 * size));
}

export type Iv = [number, number];
export function crossIntervals(mp: MultiPolygon, axis: SectionAxis, c: number): Iv[] {
  const k = axis === "x" ? 0 : 1, m = 1 - k, hits: number[] = [];
  for (const poly of mp) for (const ring of poly) for (let i = 0; i + 1 < ring.length; i++) {
    const p = ring[i], q = ring[i + 1];
    if ((p[k] < c) !== (q[k] < c)) hits.push(p[m] + (c - p[k]) * (q[m] - p[m]) / (q[k] - p[k]));
  }
  hits.sort((a, b) => a - b);
  const out: Iv[] = []; for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1] - hits[i] > 1e-9) out.push([hits[i], hits[i + 1]]);
  return out;
}
export function ivDiff(A: Iv[], B: Iv[]): Iv[] {
  const inside = (L: Iv[], x: number) => L.some(([a, b]) => x > a && x < b);
  const pts = [...new Set([...A, ...B].flat())].sort((a, b) => a - b), out: Iv[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    if (pts[i + 1] - pts[i] < 1e-9) continue;
    if (inside(A, (pts[i] + pts[i + 1]) / 2) !== inside(B, (pts[i] + pts[i + 1]) / 2)) { const l = out[out.length - 1]; if (l && Math.abs(l[1] - pts[i]) < 1e-9) l[1] = pts[i + 1]; else out.push([pts[i], pts[i + 1]]); }
  }
  return out;
}
export interface SectionCap {
  rects: { a0: number; a1: number; z0: number; z1: number }[];
  edges: { a0: number; z0: number; a1: number; z1: number }[];
}
export function millSection(levels: { zTop: number; zBot: number; material: MultiPolygon }[], axis: SectionAxis, c: number): SectionCap {
  const rects: SectionCap["rects"] = [], edges: SectionCap["edges"] = [], H = (L: Iv[], z: number) => L.forEach(([a, b]) => edges.push({ a0: a, z0: z, a1: b, z1: z }));
  let prev: { iv: Iv[]; zBot: number } | null = null;
  for (const lv of levels) {
    const iv = crossIntervals(lv.material, axis, c);
    for (const [a, b] of iv) { rects.push({ a0: a, a1: b, z0: lv.zBot, z1: lv.zTop }); edges.push({ a0: a, z0: lv.zBot, a1: a, z1: lv.zTop }, { a0: b, z0: lv.zBot, a1: b, z1: lv.zTop }); }
    if (!prev) H(iv, lv.zTop);
    else if (Math.abs(prev.zBot - lv.zTop) < 1e-6) H(ivDiff(prev.iv, iv), lv.zTop);
    else { H(prev.iv, prev.zBot); H(iv, lv.zTop); }
    prev = { iv, zBot: lv.zBot };
  }
  if (prev) H(prev.iv, prev.zBot);
  return { rects, edges };
}

export function stockBox(mode: "turn" | "mill", t: TurnStockOpt, m: MillStockOpt): { min: [number, number, number]; max: [number, number, number] } {
  if (mode === "turn") { const r = t.D / 2 * 1.6; return { min: [Math.min(t.Z - t.L, t.Z - t.P - 40), -r, -r], max: [t.Z, r, r] }; }
  return { min: [m.OX - 8, m.OY - 8, -m.T - 10], max: [m.OX + m.W + 8, m.OY + m.H + 8, 0] };
}
export function fitDistance(r: number, fovDeg: number, aspect: number): number {
  const v = fovDeg * Math.PI / 180, h = 2 * Math.atan(Math.tan(v / 2) * Math.max(aspect, 0.1)), half = Math.min(v, h) / 2;
  return Math.max(1, r / Math.sin(half) * 1.08);
}
export type CamPreset = "iso" | "top" | "front" | "side" | "fit";
export const CAM_DIRS: Record<CamPreset, [number, number, number]> = { iso: [80, -120, 100], top: [0, -0.002, 1], front: [0, -1, 0], side: [1, 0, 0], fit: [80, -120, 100] };
