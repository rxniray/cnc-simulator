/** Offline-first: сесія, історія файлів і власні пресети у localStorage. Усі операції безпечні (без винятків). */
import { DIALECTS } from "./parser/dialects";
import type { DialectId } from "./parser/dialects/types";
import type { Mode } from "./parser/core";
import { DEFAULT_TURN, DEFAULT_MILL, MESH_LEVELS, DEFAULT_VIEW, VIEW_MODES, SECTION_AXES, TURN_CUTS, SECTION_POS_MIN, SECTION_POS_MAX } from "./scene/stock";
import { MESH_CUSTOM_MIN, MESH_CUSTOM_MAX, MESH_CUSTOM_DEFAULT } from "./scene/stock";
import type { MeshQuality, TurnStockOpt, MillStockOpt, ToolSide, ViewOpt } from "./scene/stock";
import { MOTIONS } from "./playback";
import type { Motion } from "./playback";

export const RECENT_LIMIT = 5, K_SETTINGS = "cncsim.settings.v1", K_SESSION = "cncsim.session.v1", K_RECENT = "cncsim.recent.v1", K_PRESETS = "cncsim.presets.v1";
export interface Session { code: string; dialect: DialectId; mode: Mode }
export interface RecentFile { path: string; name: string; at: number }
export interface UserPreset { id: string; name: string; code: string; dialect: DialectId; mode: Mode; at: number }
export type Store = Pick<Storage, "getItem" | "setItem">;

const std = (): Store | null => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };
const isDialect = (d: unknown): d is DialectId => typeof d === "string" && Object.prototype.hasOwnProperty.call(DIALECTS, d);
const isMode = (m: unknown): m is Mode => m === "mill" || m === "turn";
const rd = (key: string, s: Store | null): unknown => { try { const v = s?.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; } };
const wr = (key: string, v: unknown, s: Store | null): boolean => { try { if (!s) return false; s.setItem(key, JSON.stringify(v)); return true; } catch { return false; } };  // квота / приватний режим

export function loadSession(s: Store | null = std()): Session | null {
  const v = rd(K_SESSION, s) as Partial<Session> | null;
  return v && typeof v.code === "string" && isDialect(v.dialect) && isMode(v.mode) ? { code: v.code, dialect: v.dialect, mode: v.mode } : null;
}
export const saveSession = (v: Session, s: Store | null = std()) => wr(K_SESSION, v, s);

export function loadRecent(s: Store | null = std()): RecentFile[] {
  const v = rd(K_RECENT, s);
  return Array.isArray(v) ? v.filter((x): x is RecentFile => !!x && typeof x.path === "string" && typeof x.name === "string").slice(0, RECENT_LIMIT) : [];
}
export const baseName = (p: string) => p.split(/[\\/]/).pop() || p;
/** Додає файл на початок списку (без дублікатів за шляхом), зберігає не більше RECENT_LIMIT. */
export function addRecent(path: string, s: Store | null = std(), now = Date.now()): RecentFile[] {
  const list = [{ path, name: baseName(path), at: now }, ...loadRecent(s).filter(r => r.path !== path)].slice(0, RECENT_LIMIT);
  wr(K_RECENT, list, s); return list;
}
export function removeRecent(path: string, s: Store | null = std()): RecentFile[] {
  const list = loadRecent(s).filter(r => r.path !== path); wr(K_RECENT, list, s); return list;
}

export function loadPresets(s: Store | null = std()): UserPreset[] {
  const v = rd(K_PRESETS, s);
  return Array.isArray(v) ? v.filter((x): x is UserPreset => !!x && typeof x.id === "string" && typeof x.name === "string" && typeof x.code === "string" && isDialect(x.dialect) && isMode(x.mode)) : [];
}
/** Новий пресет; той самий name+діалект+режим перезаписується. Порожня назва — нічого не робить. */
export function savePreset(name: string, code: string, dialect: DialectId, mode: Mode, s: Store | null = std(), now = Date.now()): UserPreset[] {
  const nm = name.trim().slice(0, 60), list = loadPresets(s); if (!nm) return list;
  const old = list.find(p => p.name === nm && p.dialect === dialect && p.mode === mode);
  const item: UserPreset = { id: old?.id ?? now.toString(36) + Math.random().toString(36).slice(2, 6), name: nm, code, dialect, mode, at: now };
  const next = [...list.filter(p => p !== old), item]; wr(K_PRESETS, next, s); return next;
}
export function deletePreset(id: string, s: Store | null = std()): UserPreset[] {
  const next = loadPresets(s).filter(p => p.id !== id); wr(K_PRESETS, next, s); return next;
}

// ───────── налаштування інтерфейсу та симуляції ─────────
export type Tab = "code" | "sim" | "ref" | "set";
export interface Settings {
  quality: MeshQuality; meshCustom: number; motion: Motion; speed: number;                         // якість сітки, плавність анімації, швидкість відтворення
  view: ViewOpt; turn: TurnStockOpt; mill: MillStockOpt;   // режим відображення заготовки (за замовч. «Цільна») і її параметри з панелі
  leftW: number; rightW: number; leftOpen: boolean; rightOpen: boolean; tab: Tab; // розкладка: ширини панелей (px), згортання, вкладка на мобільному
}
export const PANEL_MIN = 200, PANEL_MAX = 1200;
export const DEFAULT_SETTINGS: Settings = {
  quality: "mid", meshCustom: MESH_CUSTOM_DEFAULT, motion: "60", speed: 1, view: { ...DEFAULT_VIEW }, turn: { ...DEFAULT_TURN }, mill: { ...DEFAULT_MILL },
  leftW: 400, rightW: 340, leftOpen: true, rightOpen: true, tab: "sim",
};
const num = (v: unknown, d: number, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
const bool = (v: unknown, d: boolean) => typeof v === "boolean" ? v : d;
const pick = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all as readonly string[]).includes(v as string) ? v as T : d;
/** Режим перегляду заготовки: невідомі/некоректні поля → типові («Цільна»). Положення площини — ціле, у межах −50…+50 %. */
export function sanitizeView(raw: unknown): ViewOpt {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, D = DEFAULT_VIEW;
  return {
    mode: pick(v.mode, VIEW_MODES, D.mode),
    turnCut: (TURN_CUTS as readonly unknown[]).includes(v.turnCut) ? v.turnCut as ViewOpt["turnCut"] : D.turnCut, axis: pick(v.axis, SECTION_AXES, D.axis),
    pos: Math.round(num(v.pos, D.pos, SECTION_POS_MIN, SECTION_POS_MAX)),
  };
}
/** Приводить довільне значення до коректних налаштувань: невідомі/некоректні поля замінюються значеннями за замовчуванням. */
export function sanitizeSettings(raw: unknown): Settings {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>, D = DEFAULT_SETTINGS, t = v.turn ?? {}, m = v.mill ?? {};
  const tool = t.tool === "OD" || t.tool === "ID" ? t.tool as ToolSide : undefined;
  return {
    quality: pick(v.quality, MESH_LEVELS, D.quality), meshCustom: Math.round(num(v.meshCustom, D.meshCustom, MESH_CUSTOM_MIN, MESH_CUSTOM_MAX)), motion: pick(v.motion, MOTIONS, D.motion), speed: num(v.speed, D.speed, 0.1, 10),
    view: sanitizeView(v.view),
    turn: { D: num(t.D, D.turn.D, 0.1, 2000), L: num(t.L, D.turn.L, 0.1, 5000), P: num(t.P, D.turn.P, 0, 5000), Z: num(t.Z, D.turn.Z, -5000, 5000), ID: num(t.ID, D.turn.ID, 0, 2000), ...(tool ? { tool } : {}) },
    mill: { W: num(m.W, D.mill.W, 0.1, 5000), H: num(m.H, D.mill.H, 0.1, 5000), T: num(m.T, D.mill.T, 0.1, 2000), OX: num(m.OX, D.mill.OX, -5000, 5000), OY: num(m.OY, D.mill.OY, -5000, 5000), R: num(m.R, D.mill.R, 0.05, 500) },
    leftW: num(v.leftW, D.leftW, PANEL_MIN, PANEL_MAX), rightW: num(v.rightW, D.rightW, PANEL_MIN, PANEL_MAX),
    leftOpen: bool(v.leftOpen, D.leftOpen), rightOpen: bool(v.rightOpen, D.rightOpen), tab: pick(v.tab, ["code", "sim", "ref", "set"] as const, D.tab),
  };
}
export const loadSettings = (s: Store | null = std()): Settings => sanitizeSettings(rd(K_SETTINGS, s));
export const saveSettings = (v: Settings, s: Store | null = std()) => wr(K_SETTINGS, v, s);
