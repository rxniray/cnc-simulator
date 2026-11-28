/** Легка підсвітка G-коду без зовнішніх бібліотек. Повертає HTML-рядок: текст НЕ змінюється (лише обгортки <span>),
 *  тому моноширинні метрики шару-підсвітки збігаються з прозорим <textarea> над ним. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const span = (c: string, s: string) => `<span class="t-${c}">${esc(s)}</span>`;
/** клас за літерою слова: g — G-коди, m — M-коди, ax — осі, par — параметри дуги (I J K R), fst — F S T, var — P/Q та #змінні */
const CLS: Record<string, string> = {
  G: "g", M: "m", X: "ax", Y: "ax", Z: "ax", U: "ax", W: "ax", A: "ax", B: "ax", C: "ax",
  I: "par", J: "par", K: "par", R: "par", F: "fst", S: "fst", T: "fst", P: "var", Q: "var",
};
// без lookbehind (старі WebKitGTK): слово = серія літер + необов'язкове число; усе інше — прості символи
const TOKEN = /#\d+|([A-Za-z]+)(\s*[-+]?\d*\.?\d+)?|[^A-Za-z#;(]+|[\s\S]/y;

export function highlightLine(line: string, dialect = "iso"): string {
  const parens = dialect !== "siemens";            // у Siemens дужки — частина синтаксису (CYCLE95(...)), а не коментар
  let out = "", i = 0, head = true;                // head: поки не було нічого, крім «/» та номера кадру N
  while (i < line.length) {
    const ch = line[i];
    if (ch === ";") { out += span("c", line.slice(i)); break; }
    if (ch === "(" && parens) { const j = line.indexOf(")", i), e = j < 0 ? line.length : j + 1; out += span("c", line.slice(i, e)); i = e; continue; }
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(line)!, t = m[0]; i += t.length;
    if (t[0] === "#") { out += span("var", t); head = false; continue; }
    if (m[1]) {
      const L = m[1].toUpperCase(), hasNum = m[2] !== undefined && /\d/.test(m[2]);
      if (L.length === 1 && hasNum) {
        if (head && L === "N") { out += span("n", t); continue; }          // номер кадру: head лишається true
        if (head && L === "O") { out += span("lbl", t); head = false; continue; }  // мітка програми/підпрограми Oxxxx
        const c = CLS[L];
        if (c) { out += span(c, t); head = false; continue; }
      }
      out += esc(t); head = false; continue;
    }
    if (/[^\s/]/.test(t)) head = false;
    out += esc(t);
  }
  return out;
}

/** Увесь текст -> HTML. Останній « » потрібен, щоб порожній останній рядок мав висоту (як у textarea). */
export function highlight(code: string, dialect = "iso"): string {
  return code.split("\n").map(l => highlightLine(l, dialect)).join("\n") + " ";
}
