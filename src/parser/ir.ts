export type V3 = { x: number; y: number; z: number };
export interface Base { line: number; tool: number; s: number; f: number; plunge?: boolean; inside?: boolean; finish?: boolean; thread?: { kind: "mill" | "turn"; pitch: number } }
export type IR = Base & (
 | { t: "Rapid"; from: V3; to: V3 }
 | { t: "Linear"; from: V3; to: V3 }
 | { t: "Arc"; from: V3; to: V3; center: V3; cw: boolean }
 | { t: "ToolChange"; n: number }
 | { t: "Spindle"; on: boolean; cw: boolean }
 | { t: "Coolant"; on: boolean; tsc?: boolean }
 | { t: "Tailstock"; on: boolean }
 | { t: "Dwell"; sec: number });
export interface Diag { line: number; msg: string }
export interface Program { ops: IR[]; diags: Diag[]; timeSec: number }
