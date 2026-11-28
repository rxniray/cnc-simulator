import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { highlight } from "./highlight";

/** Редактор: прозорий <textarea> зверху, підсвічений <pre> під ним, колонка номерів рядків зліва.
 *  Усі три шари мають однакові шрифт/інтервал/відступи (.code-font), а скрол textarea дзеркально
 *  переноситься на шари через transform — тому зсув курсору й номерів рядків неможливий. */
export function CodeEditor({ value, onChange, dialect, lineClass, scrollToLine }: {
  value: string; onChange: (v: string) => void; dialect: string; lineClass: (line: number) => string; scrollToLine?: { line: number; seq: number } | null;
}) {
  const ta = useRef<HTMLTextAreaElement>(null), hl = useRef<HTMLPreElement>(null), gut = useRef<HTMLDivElement>(null);
  const html = useMemo(() => highlight(value, dialect), [value, dialect]);
  const count = useMemo(() => value.split("\n").length, [value]);
  const sync = () => {
    const t = ta.current; if (!t) return;
    const x = -t.scrollLeft, y = -t.scrollTop;
    if (hl.current) hl.current.style.transform = `translate(${x}px, ${y}px)`;
    if (gut.current) gut.current.style.transform = `translateY(${y}px)`;
  };
  useLayoutEffect(sync, [html, count]);
  useEffect(() => {
    const t = ta.current;
    if (!t || !scrollToLine || scrollToLine.line < 1) return;
    const lines = value.split("\n");
    const targetIdx = Math.min(lines.length - 1, scrollToLine.line - 1);
    const lh = parseFloat(getComputedStyle(t).lineHeight) || 20;
    const targetTop = Math.max(0, targetIdx * lh - t.clientHeight * 0.4);
    t.scrollTop = targetTop;
    sync();
    let start = 0;
    for (let i = 0; i < targetIdx; i++) start += lines[i].length + 1;
    const end = start + (lines[targetIdx]?.length ?? 0);
    t.focus({ preventScroll: true });
    t.setSelectionRange(start, end);
  }, [scrollToLine]);
  return (
    <div className="flex-1 flex min-h-0 code-font">
      <div className="code-gutter select-none">
        <div ref={gut} className="code-gutter-in">{Array.from({ length: count }, (_, i) => <div key={i} className={lineClass(i + 1)}>{i + 1}</div>)}</div>
      </div>
      <div className="code-wrap">
        <div className="code-layer code-hl-clip" aria-hidden="true"><pre ref={hl} className="code-hl" dangerouslySetInnerHTML={{ __html: html }} /></div>
        <textarea ref={ta} className="code-layer code-ta" spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off"
          value={value} onChange={e => onChange(e.target.value)} onScroll={sync} />
      </div>
    </div>
  );
}
