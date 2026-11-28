/** Плавне відтворення: програмний час замість «один хід = один тик». Тривалість ходу ∝ довжині (при 1× — BASE_SPEED мм/с),
 *  між MIN_DUR і MAX_DUR; позиція всередині ходу (frac) оновлюється кожен кадр, тож довгі відрізки й дуги
 *  інструмент проходить мікрокроками, а не стрибком — навіть на 0.1×. */
import { IR } from "./parser/ir";
import { Mode, opLength, isMotion } from "./parser/core";

export const BASE_SPEED = 150, MIN_DUR = 0.04, MAX_DUR = 1.5, IDLE_DUR = 0.03;
export type Motion = "step" | "30" | "60";
export const MOTIONS: Motion[] = ["step", "30", "60"];
export const motionFps = (m: Motion) => m === "30" ? 30 : 60;

const cache = new WeakMap<IR[], Map<Mode, Float64Array>>();
/** Тривалості ходів (с при 1×), кешуються на масив ops. */
export function durations(ops: IR[], mode: Mode): Float64Array {
  let m = cache.get(ops); if (!m) cache.set(ops, m = new Map());
  let d = m.get(mode);
  if (!d) { d = new Float64Array(ops.length); for (let i = 0; i < ops.length; i++) d[i] = isMotion(ops[i]) ? Math.min(MAX_DUR, Math.max(MIN_DUR, opLength(ops[i], mode) / BASE_SPEED)) : IDLE_DUR; m.set(mode, d); }
  return d;
}
/** Просуває «головку» на dt секунд програмного часу. Повертає нові idx (виконано ходів) і frac (частка ходу idx). */
export function advance(ops: IR[], mode: Mode, idx: number, frac: number, dt: number): { idx: number; frac: number } {
  const d = durations(ops, mode), n = ops.length;
  idx = Math.min(Math.max(0, Math.floor(idx)), n); frac = Math.min(Math.max(0, frac), 1);
  while (dt > 1e-12 && idx < n) {
    const remain = (1 - frac) * d[idx];
    if (dt >= remain) { dt -= remain; idx++; frac = 0; } else { frac += dt / d[idx]; dt = 0; }
  }
  return { idx, frac: idx >= n ? 0 : frac };
}
