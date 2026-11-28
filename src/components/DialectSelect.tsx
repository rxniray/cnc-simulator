import { useEffect, useRef, useState } from "react";
import { DIALECTS } from "../parser/dialects";
import { DialectId } from "../parser/dialects/types";

export function BrandLogo({ id, size = 18 }: { id: DialectId; size?: number }) {
  const s = size;
  switch (id) {
    case "fanuc":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#facc15" />
          <path d="M6 5h12v3.2h-8v2.6h6.5v3H10V19H6V5z" fill="#111827" />
        </svg>
      );
    case "siemens":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#009999" />
          <path d="M16.5 8.2c-.8-.6-2-.9-3.4-.9-1.6 0-2.6.6-2.6 1.5 0 2.3 6.8 1.3 6.8 5.6 0 2.6-2.2 4.3-5.6 4.3-2 0-3.8-.5-5-1.2l1.1-2.6c1.1.7 2.4 1.1 3.8 1.1 1.6 0 2.6-.6 2.6-1.5 0-2.4-6.8-1.3-6.8-5.6 0-2.5 2.1-4.2 5.4-4.2 1.8 0 3.4.4 4.6 1l-.9 2.5z" fill="#ffffff" />
        </svg>
      );
    case "haas":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#dc2626" />
          <path d="M4.5 5.5h15v6.5c0 4.2-3.2 6.8-7.5 8-4.3-1.2-7.5-3.8-7.5-8V5.5z" fill="none" stroke="#ffffff" strokeWidth="1.6" />
          <path d="M8.5 8.5v7M15.5 8.5v7M8.5 12h7" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );
    case "mazak":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#ea580c" />
          <path d="M5 18L7.5 6h3.2l1.8 6.4L15.8 6H19l-2.5 12h-3l1.4-7.2-2.6 7.2h-2.1L8.9 10.8 7.5 18H5z" fill="#ffffff" />
        </svg>
      );
    case "okuma":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#1d4ed8" />
          <circle cx="12" cy="12" r="6.2" fill="none" stroke="#ffffff" strokeWidth="2.8" />
          <circle cx="12" cy="12" r="2" fill="#93c5fd" />
        </svg>
      );
    case "heidenhain":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#1e3a8a" />
          <path d="M5.5 6.5v11M10.5 6.5v11M5.5 12h5M13.5 6.5v11M18.5 6.5v11M13.5 12h5" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
          <rect x="3" y="19.5" width="18" height="2" rx="1" fill="#ef4444" />
        </svg>
      );
    case "mitsubishi":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#1e293b" />
          <polygon points="12,3.5 15,8.8 12,13.5 9,8.8" fill="#e11d48" />
          <polygon points="12,13.5 17.5,13.5 20.2,18.2 14.7,18.2" fill="#e11d48" />
          <polygon points="12,13.5 6.5,13.5 3.8,18.2 9.3,18.2" fill="#e11d48" />
        </svg>
      );
    case "dmgmori":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#0f172a" stroke="#475569" strokeWidth="1" />
          <polygon points="12,4 20,12 12,20 4,12" fill="none" stroke="#38bdf8" strokeWidth="1.8" />
          <text x="12" y="14.5" textAnchor="middle" fontSize="7.2" fontWeight="bold" fill="#f8fafc" fontFamily="sans-serif">DM</text>
        </svg>
      );
    case "makino":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#be123c" />
          <path d="M4.5 17.5L8.2 6.5h2.6l2.2 6.5 3.8-6.5h2.7l-3.7 11h-2.6l2.1-6.5-3.6 6.5H9.8L8.3 11l-1.5 6.5H4.5z" fill="#ffffff" />
        </svg>
      );
    case "fagor":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#b91c1c" />
          <circle cx="12" cy="12" r="6.8" fill="none" stroke="#fca5a5" strokeWidth="1.5" strokeDasharray="3 2" />
          <text x="12" y="15" textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#ffffff" fontFamily="sans-serif">FG</text>
        </svg>
      );
    case "pal":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#0284c7" />
          <text x="12" y="15" textAnchor="middle" fontSize="8" fontWeight="bold" fill="#ffffff" fontFamily="sans-serif">PAL</text>
        </svg>
      );
    case "bennet":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#059669" />
          <path d="M7 6h5.5a3.2 3.2 0 0 1 0 6.4H7V6zm0 6.4h6a3.3 3.3 0 0 1 0 6.6H7v-6.6z" fill="none" stroke="#ffffff" strokeWidth="2.1" />
        </svg>
      );
    case "selca":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#4f46e5" />
          <text x="12" y="15" textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#ffffff" fontFamily="sans-serif">S3</text>
        </svg>
      );
    default:
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" className="shrink-0 rounded-[4px]" aria-hidden="true">
          <rect width="24" height="24" rx="4" fill="#334155" />
          <text x="12" y="15.5" textAnchor="middle" fontSize="9.5" fontWeight="bold" fill="#38bdf8" fontFamily="monospace">G#</text>
        </svg>
      );
  }
}

export function DialectSelect({
  value,
  onChange,
  className = "",
}: {
  value: DialectId;
  onChange: (id: DialectId) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = DIALECTS[value];

  return (
    <div ref={wrapRef} className={"relative min-w-0 " + className}>
      <button
        type="button"
        aria-label="Діалект"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between gap-2 bg-slate-700 hover:bg-slate-600/90 text-slate-100 rounded px-2 py-1 text-left transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <BrandLogo id={current.id} size={18} />
          <span className="truncate font-medium">{current.name}</span>
        </span>
        <span className="text-slate-400 text-xs shrink-0">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Список стійок ЧПК"
          className="absolute left-0 top-full mt-1 z-50 w-72 max-w-[92vw] max-h-80 overflow-y-auto bg-slate-800 border border-slate-600 rounded-lg shadow-2xl py-1"
        >
          {Object.values(DIALECTS).map(d => {
            const active = d.id === value;
            return (
              <button
                key={d.id}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(d.id);
                  setOpen(false);
                }}
                className={
                  "w-full flex items-center gap-2.5 px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer " +
                  (active
                    ? "bg-sky-700/80 text-white font-semibold"
                    : "text-slate-200 hover:bg-slate-700/80")
                }
              >
                <BrandLogo id={d.id} size={20} />
                <div className="min-w-0 flex-1">
                  <div className="truncate">{d.name}</div>
                  <div className="truncate text-[10px] text-slate-400">{d.note}</div>
                </div>
                {active && <span className="text-sky-300 text-xs shrink-0">✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
