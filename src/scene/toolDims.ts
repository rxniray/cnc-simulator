/** Чиста геометрія інструментів (без Three.js — тестується в Node). Система координат різця — площина (Z, r) токарного верстата:
 *  початок = вістря (X, Z програми), вісь +Z від шпинделя, +r від осі обертання; третя вісь (товщина) — угору, до камери. */
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface MillToolDims { R: number; D: number; cutLen: number; shankR: number; shankLen: number; nutR: number; nutLen: number; bodyR: number; bodyLen: number; spindleR: number; spindleLen: number; total: number; flutes: number; helixDeg: number }
/** Кінцева фреза діаметром 2R: ріжуча частина з канавками, хвостовик того ж діаметра, цанга-гайка, оправка, шпиндель. Вістря (центр торця) — у початку. */
export function millToolDims(R: number): MillToolDims {
  const r = Math.max(R, 0.1), D = 2 * r, cutLen = clamp(D * 1.5, 6, 30), shankLen = clamp(D * 2.5, 14, 36);
  const nutR = Math.max(r * 1.8, r + 3), nutLen = 12, bodyR = Math.max(r * 2, 7), bodyLen = 14, spindleR = bodyR * 1.25, spindleLen = 14;
  return { R: r, D, cutLen, shankR: r, shankLen, nutR, nutLen, bodyR, bodyLen, spindleR, spindleLen, flutes: r < 1.5 ? 2 : 4, helixDeg: 30,
    total: cutLen + shankLen + nutLen + bodyLen + spindleLen };
}

export const INSERT = { edge: 10, thick: 4, angle: 80 } as const;    // ромбічна пластина типу CNMG/DCMT 80°
/** Контур пластини (Z, r) від вістря. Зовнішнє точіння: пластина над вістрям (r ≥ 0), розточування: під ним (r ≤ 0).
 *  Гострий кут 80° у початку; ріжуча кромка вздовж +Z (обробка циліндра), друга — майже радіально (підрізання торця). */
export function insertOutline(internal: boolean, edge: number = INSERT.edge, angleDeg: number = INSERT.angle): [number, number][] {
  const sg = internal ? -1 : 1, a = angleDeg * Math.PI / 180, ux = edge, vx = edge * Math.cos(a), vy = sg * edge * Math.sin(a);
  return [[0, 0], [ux, 0], [ux + vx, vy], [vx, vy]];
}
export interface Box { z0: number; z1: number; r0: number; r1: number; t0: number; t1: number }   // Z від вістря, радіально, товщина (вгору)
/** Державка (брусок із різцетримачем) / борштанга. Верх бруска t=0 збігається з нижньою гранню пластини. */
export function turnHolder(internal: boolean): { bar: Box; post: Box; tipMarker: number } {
  const z0 = INSERT.edge * 0.55, L = internal ? 62 : 48, zEnd = z0 + L;
  const bar: Box = internal ? { z0, z1: zEnd, r0: -8, r1: 0, t0: -8, t1: 0 } : { z0, z1: zEnd, r0: 0, r1: 16, t0: -16, t1: 0 };
  const post: Box = internal ? { z0: zEnd - 6, z1: zEnd + 16, r0: -22, r1: 6, t0: -26, t1: 2 } : { z0: zEnd - 6, z1: zEnd + 16, r0: -4, r1: 28, t0: -26, t1: 2 };
  return { bar, post, tipMarker: 0.5 };
}
