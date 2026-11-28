export type DialectId = "fanuc"|"siemens"|"haas"|"mazak"|"okuma"|"heidenhain"|"mitsubishi"|"dmgmori"|"makino"|"fagor"|"pal"|"bennet"|"selca"|"iso";
export type PreCtx = { vars: Record<string, number>; mode?: "mill" | "turn" };
export interface Dialect {
  id: DialectId; name: string;
  note?: string;                     // що саме реалізовано / на що спиратись
  /** Рядок діалекту -> ISO-рядки; null = невідомий або непідтримуваний кадр */
  pre?: (line: string, ctx: PreCtx) => string[] | null;
  knownG?: number[]; knownM?: number[];   // додатково до базових (приймаються; якщо без руху — без дії)
  lenientM?: boolean;                // будь-який M-код приймається (машинно-залежні M: вакуум тощо)
  noSubs?: boolean;                  // M98/M99 не є підпрограмами в цьому діалекті (мають власний механізм)
  noPackedRepeat?: boolean;          // M98 Pnnnn: старші цифри P — не кількість повторів (Haas: O до 99999; повтори лише через L)
  unitsG?: boolean;                  // G70/G71 = дюйм/мм (а не токарні цикли), G72/G73/G76 не токарні
}
