import { useEffect, useRef, useState } from "react";
import { parse, Mode } from "../parser/core";
import { DIALECTS } from "../parser/dialects";
import { DialectId } from "../parser/dialects/types";
import { CamPreset, ViewOpt } from "../scene/stock";
import { BrandLogo } from "./DialectSelect";

type Op = ReturnType<typeof parse>["ops"][number];
type ScreenTab = "GRAPH" | "PROG" | "EDIT" | "MDI" | "POSIT";
type Axis = "X" | "Y" | "Z";
type StepScale = 0.01 | 0.1 | 1;

interface PanelSkin {
  series: string;
  bezelBorder: string;
  panelBg: string;
  keyBg: string;
  keyBorder: string;
  accentClass: string;
  activeAxisClass: string;
  startLabel: [string, string];
  stopLabel: [string, string];
  mdiLabel: string;
  posLabel: string;
  zeroPrefix: string;
  stepLabels: [string, string, string];
  doorAlarm: string;
  overTravelAlarm: (ax: Axis, dir: string) => string;
  klartextKeys?: { label: string; snippet: string }[];
}

function getPanelSkin(id: DialectId): PanelSkin {
  switch (id) {
    case "fanuc":
    case "mitsubishi":
    case "makino":
      return {
        series: id === "fanuc" ? "FANUC Series 0i-TF / 31i" : id === "mitsubishi" ? "MITSUBISHI M800" : "MAKINO Pro6",
        bezelBorder: "border-amber-400/60",
        panelBg: "bg-[#1a1d24]",
        keyBg: "bg-[#262b36] hover:bg-[#323947]",
        keyBorder: "border-[#454e61]",
        accentClass: "bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950",
        activeAxisClass: "bg-sky-500 hover:bg-sky-400 border-sky-200 text-slate-950",
        startLabel: ["CYCLE", "START"],
        stopLabel: ["FEED", "HOLD"],
        mdiLabel: "MDI",
        posLabel: "POS",
        zeroPrefix: "Touch",
        stepLabels: ["×1", "×10", "×100"],
        doorAlarm: "SR0105 SAFETY DOOR OPEN",
        overTravelAlarm: (ax, dir) => `OT0500 ${dir}${ax} OVER TRAVEL (SOFT LIMIT)`,
      };
    case "siemens":
      return {
        series: "SINUMERIK 840D sl / 828D",
        bezelBorder: "border-teal-400/60",
        panelBg: "bg-[#141a1f]",
        keyBg: "bg-[#1e272e] hover:bg-[#28353f]",
        keyBorder: "border-[#384a57]",
        accentClass: "bg-teal-400 hover:bg-teal-300 border-teal-200 text-slate-950",
        activeAxisClass: "bg-cyan-500 hover:bg-cyan-400 border-cyan-200 text-slate-950",
        startLabel: ["CYCLE", "START"],
        stopLabel: ["CYCLE", "STOP"],
        mdiLabel: "MDA",
        posLabel: "OFFSET",
        zeroPrefix: "Zero",
        stepLabels: ["1", "10", "100"],
        doorAlarm: "10725 Channel 1: Protective door open",
        overTravelAlarm: (ax, dir) => `10720 Axis ${ax}1 software limit switch ${dir}`,
      };
    case "haas":
      return {
        series: "HAAS NGC (Next Gen Control)",
        bezelBorder: "border-red-500/60",
        panelBg: "bg-[#18181b]",
        keyBg: "bg-[#27272a] hover:bg-[#3f3f46]",
        keyBorder: "border-[#52525b]",
        accentClass: "bg-red-600 hover:bg-red-500 border-red-300 text-white",
        activeAxisClass: "bg-amber-500 hover:bg-amber-400 border-amber-200 text-slate-950",
        startLabel: ["CYCLE", "START"],
        stopLabel: ["FEED", "HOLD"],
        mdiLabel: "MDI/DNC",
        posLabel: "POSIT",
        zeroPrefix: "PART",
        stepLabels: [".01", ".1", "1."],
        doorAlarm: "310 DOOR OPEN — Close enclosure door",
        overTravelAlarm: (ax, dir) => `10${ax === "X" ? "1" : ax === "Y" ? "2" : "3"} ${ax} AXIS OVER TRAVEL (${dir})`,
      };
    case "heidenhain":
      return {
        series: "HEIDENHAIN TNC 640 Klartext",
        bezelBorder: "border-blue-500/60",
        panelBg: "bg-[#0d1526]",
        keyBg: "bg-[#16233d] hover:bg-[#1f3154]",
        keyBorder: "border-[#314c80]",
        accentClass: "bg-blue-500 hover:bg-blue-400 border-blue-200 text-white",
        activeAxisClass: "bg-rose-500 hover:bg-rose-400 border-rose-200 text-white",
        startLabel: ["NC", "START"],
        stopLabel: ["NC", "STOP"],
        mdiLabel: "MDI",
        posLabel: "STATUS",
        zeroPrefix: "Preset",
        stepLabels: ["×1", "×10", "×100"],
        doorAlarm: "GUARD DOOR OPEN — Close cabin guard",
        overTravelAlarm: (ax, dir) => `SOFTWARE LIMIT SWITCH ${ax}${dir}`,
        klartextKeys: [
          { label: "BLK FORM", snippet: "BLK FORM 0.1 Z X-40 Y-30 Z-20\nBLK FORM 0.2 X+40 Y+30 Z+0" },
          { label: "TOOL CALL", snippet: "TOOL CALL 1 Z S2500" },
          { label: "L", snippet: "L X+0 Y+0 FMAX M3" },
          { label: "CC", snippet: "CC X+0 Y+0" },
          { label: "C", snippet: "C X+15 Y+0 DR- F400" },
          { label: "CYCL 200", snippet: "CYCL DEF 200 DRILLING Q200=2 Q201=-10 Q206=150 Q202=5\nCYCL CALL" },
        ],
      };
    case "mazak":
    case "dmgmori":
      return {
        series: id === "mazak" ? "MAZATROL SmoothG / EIA" : "DMG MORI CELOS MAPPS",
        bezelBorder: "border-orange-500/50",
        panelBg: "bg-[#12161f]",
        keyBg: "bg-[#1d2433] hover:bg-[#283247]",
        keyBorder: "border-[#3b4863]",
        accentClass: "bg-orange-500 hover:bg-orange-400 border-orange-200 text-slate-950",
        activeAxisClass: "bg-sky-500 hover:bg-sky-400 border-sky-200 text-slate-950",
        startLabel: ["CYCLE", "START"],
        stopLabel: ["FEED", "HOLD"],
        mdiLabel: "MDI",
        posLabel: "POSIT",
        zeroPrefix: "Touch",
        stepLabels: ["×1", "×10", "×100"],
        doorAlarm: "ALARM 214: FRONT DOOR INTERLOCK",
        overTravelAlarm: (ax, dir) => `ALARM 101: ${ax}${dir} STROKE LIMIT EXCEEDED`,
      };
    case "okuma":
      return {
        series: "OKUMA OSP-P300",
        bezelBorder: "border-blue-400/60",
        panelBg: "bg-[#0e1726]",
        keyBg: "bg-[#182740] hover:bg-[#223659]",
        keyBorder: "border-[#345080]",
        accentClass: "bg-blue-500 hover:bg-blue-400 border-blue-200 text-white",
        activeAxisClass: "bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950",
        startLabel: ["CYCLE", "START"],
        stopLabel: ["SLIDE", "HOLD"],
        mdiLabel: "MDI",
        posLabel: "ACTUAL",
        zeroPrefix: "Zero",
        stepLabels: ["×1", "×10", "×100"],
        doorAlarm: "1715-01 Door interlock alarm",
        overTravelAlarm: (ax, dir) => `1205-01 ${ax}-axis stroke end limit (${dir})`,
      };
    case "bennet":
      return {
        series: "BENNET ABM Nesting CNC",
        bezelBorder: "border-emerald-400/60",
        panelBg: "bg-[#111c18]",
        keyBg: "bg-[#1a2b24] hover:bg-[#243b31]",
        keyBorder: "border-[#335446]",
        accentClass: "bg-emerald-400 hover:bg-emerald-300 border-emerald-200 text-slate-950",
        activeAxisClass: "bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950",
        startLabel: ["START", "JOB"],
        stopLabel: ["HOLD", "FEED"],
        mdiLabel: "MDI",
        posLabel: "TABLE",
        zeroPrefix: "Ref",
        stepLabels: ["×1", "×10", "×100"],
        doorAlarm: "SAFETY BUMPER / CURTAIN TRIPPED",
        overTravelAlarm: (ax, dir) => `GANTRY LIMIT ${ax}${dir} EXCEEDED`,
      };
    case "fagor":
      return {
        series: "FAGOR 8055 / 8065 CNC",
        bezelBorder: "border-indigo-400/60",
        panelBg: "bg-[#131524]",
        keyBg: "bg-[#1e2138] hover:bg-[#2a2e4d]",
        keyBorder: "border-[#3f4573]",
        accentClass: "bg-indigo-400 hover:bg-indigo-300 border-indigo-200 text-slate-950",
        activeAxisClass: "bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950",
        startLabel: ["CYCLE", "START"],
        stopLabel: ["CYCLE", "STOP"],
        mdiLabel: "MDI",
        posLabel: "P-VARS",
        zeroPrefix: "Zero",
        stepLabels: ["×1", "×10", "×100"],
        doorAlarm: "0105: Safety enclosure door open",
        overTravelAlarm: (ax, dir) => `0201: ${ax}${dir} travel limit exceeded`,
      };
    case "selca":
      return {
        series: "SELCA S3000 / S4000",
        bezelBorder: "border-cyan-400/60",
        panelBg: "bg-[#101922]",
        keyBg: "bg-[#192836] hover:bg-[#23384c]",
        keyBorder: "border-[#355573]",
        accentClass: "bg-cyan-400 hover:bg-cyan-300 border-cyan-200 text-slate-950",
        activeAxisClass: "bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950",
        startLabel: ["START", "EXEC"],
        stopLabel: ["HOLD", "EXEC"],
        mdiLabel: "MDI",
        posLabel: "COORD",
        zeroPrefix: "Zero",
        stepLabels: ["×1", "×10", "×100"],
        doorAlarm: "ERR 42: PORTA APERTA (DOOR OPEN)",
        overTravelAlarm: (ax, dir) => `ERR 18: FINE CORSA ASSE ${ax}${dir}`,
      };
    case "pal":
      return {
        series: "PAL Industrial CNC",
        bezelBorder: "border-lime-400/50",
        panelBg: "bg-[#141914]",
        keyBg: "bg-[#202920] hover:bg-[#2c382c]",
        keyBorder: "border-[#415241]",
        accentClass: "bg-lime-400 hover:bg-lime-300 border-lime-200 text-slate-950",
        activeAxisClass: "bg-sky-400 hover:bg-sky-300 border-sky-200 text-slate-950",
        startLabel: ["CYCLE", "START"],
        stopLabel: ["FEED", "HOLD"],
        mdiLabel: "MDI",
        posLabel: "POSIT",
        zeroPrefix: "Zero",
        stepLabels: ["×1", "×10", "×100"],
        doorAlarm: "AL-09: GUARD DOOR UNLOCKED",
        overTravelAlarm: (ax, dir) => `AL-03: AXIS ${ax}${dir} LIMIT`,
      };
    default:
      return {
        series: "ISO RS-274 / GRBL / LinuxCNC",
        bezelBorder: "border-emerald-500/40",
        panelBg: "bg-[#0b1526]",
        keyBg: "bg-[#132238] hover:bg-[#1b304f]",
        keyBorder: "border-[#29456e]",
        accentClass: "bg-amber-500 hover:bg-amber-400 border-amber-300 text-slate-950",
        activeAxisClass: "bg-sky-600 hover:bg-sky-500 border-sky-300 text-white",
        startLabel: ["RUN", "GCODE"],
        stopLabel: ["FEED", "HOLD"],
        mdiLabel: "CONSOLE",
        posLabel: "DRO",
        zeroPrefix: "Zero",
        stepLabels: ["0.01", "0.1", "1.0"],
        doorAlarm: "ALARM:6 — Safety door ajar",
        overTravelAlarm: (ax, dir) => `ALARM:2 — Soft limit ${ax}${dir} exceeded`,
      };
  }
}

export interface CncConsoleProps {
  dialect: DialectId;
  mode: Mode;
  code: string;
  onChangeCode: (v: string) => void;
  ops: Op[];
  step: number;
  playing: boolean;
  speed: number;
  view: ViewOpt;
  toolPos: { x: number; y: number; z: number };
  execOp?: Op;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (n: number) => void;
  onSpeed: (s: number) => void;
  onView: (p: Partial<ViewOpt>) => void;
  onCam: (p: CamPreset) => void;
  onSetToolOffset?: (x: number, y: number, z: number) => void;
  onMachineState?: (coolant: boolean, tailIn: boolean) => void;
  onExport?: () => void;
  onImport?: () => void;
  children?: React.ReactNode;
}

function RotaryKnob({
  label,
  value,
  min,
  max,
  step = 10,
  ticks,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  ticks: number[];
  onChange: (v: number) => void;
}) {
  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const deg = -130 + ratio * 260;

  const cycle = () => {
    const idx = ticks.findIndex(t => t >= value);
    const next = ticks[(idx + 1) % ticks.length];
    onChange(next);
  };

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    const next = Math.max(min, Math.min(max, value + dir * step));
    onChange(next);
  };

  return (
    <div className="flex flex-col items-center select-none" onWheel={onWheel}>
      <span className="text-[9px] font-bold tracking-wider text-slate-300 mb-1">{label}</span>
      <button
        type="button"
        onClick={cycle}
        title={`${label}: ${value}% (клік або колесо миші)`}
        className="relative w-12 h-12 rounded-full bg-slate-900 border-2 border-slate-600 shadow-inner flex items-center justify-center cursor-pointer hover:border-sky-400 transition-colors"
      >
        {ticks.map(t => {
          const r = (t - min) / (max - min);
          const a = (-130 + r * 260 - 90) * (Math.PI / 180);
          const tx = 24 + Math.cos(a) * 19;
          const ty = 24 + Math.sin(a) * 19;
          return (
            <span
              key={t}
              style={{ left: tx, top: ty }}
              className={
                "absolute w-1 h-1 rounded-full -translate-x-1/2 -translate-y-1/2 " +
                (t === value ? "bg-amber-400 scale-125" : "bg-slate-500")
              }
            />
          );
        })}
        <div
          style={{ transform: `rotate(${deg}deg)` }}
          className="w-7 h-7 rounded-full bg-gradient-to-b from-slate-300 to-slate-500 border border-slate-700 shadow flex justify-center pt-0.5 transition-transform duration-150"
        >
          <span className="w-1 h-2.5 rounded-full bg-slate-900" />
        </div>
      </button>
      <span className="text-[10px] font-mono text-amber-300 mt-0.5">{value}%</span>
    </div>
  );
}

export function CncConsole({
  dialect,
  mode,
  code,
  onChangeCode,
  ops,
  step,
  playing,
  view,
  toolPos,
  execOp,
  onPlay,
  onPause,
  onSeek,
  onSpeed,
  onView,
  onCam,
  onSetToolOffset,
  onMachineState,
  onExport,
  onImport,
}: CncConsoleProps) {
  const skin = getPanelSkin(dialect);
  const [screen, setScreen] = useState<ScreenTab>("GRAPH");
  const [axis, setAxis] = useState<Axis>("Z");
  const [scale, setScale] = useState<StepScale>(1);
  const [singleBlk, setSingleBlk] = useState(false);
  const [optStop, setOptStop] = useState(false);
  const [dryRun, setDryRun] = useState(false);
  const [estop, setEstop] = useState(false);
  const [opMode, setOpMode] = useState<"MEM" | "JOG">("MEM");

  // Захисні двері кабіни, лічильник деталей та таймер циклу
  const [doorClosed, setDoorClosed] = useState(true);
  const [partsCount, setPartsCount] = useState(0);
  const [cycleSec, setCycleSec] = useState(0);
  const prevStepRef = useRef(step);
  const lastOffRef = useRef({ x: 0, y: 0, z: 0 });
  useEffect(() => { if (playing) setJogOff({ x: 0, y: 0, z: 0 }); }, [playing]);

  // Таблиця коректорів зносу інструмента (WEAR X/D, WEAR Z)
  const [toolWear, setToolWear] = useState<Record<number, { d: number; z: number }>>({
    1: { d: 0, z: 0 },
    2: { d: 0, z: 0 },
    3: { d: 0, z: 0 },
    4: { d: 0, z: 0 },
  });

  // Токарні стани
  const [chuckClamped, setChuckClamped] = useState(true);
  const [tailstockIn, setTailstockIn] = useState(false);
  const [turretTool, setTurretTool] = useState(1);
  const [cssMode, setCssMode] = useState(false);

  // Спеціалізовані стани верстатів (всі 14 стійок)
  const [blockDelete, setBlockDelete] = useState(false); // Fanuc / Haas BDT "/"
  const [machineLock, setMachineLock] = useState(false); // Fanuc MLK (координати біжать, 3D стоїть)
  const [zLock, setZLock] = useState(false); // Z-axis neglect
  const [coolant, setCoolant] = useState(false); // СОЖ / TSC
  const [chipAuger, setChipAuger] = useState<"STOP" | "FWD" | "REV">("STOP"); // Haas стружковідвід
  const [spindleOrient, setSpindleOrient] = useState(false); // M19
  const [hsmMode, setHsmMode] = useState<"ROUGH" | "SEMI" | "FINISH">("FINISH"); // Haas G187 / DMG / Mitsubishi SSS / Makino SGI.5
  const [casActive, setCasActive] = useState(true); // Okuma Collision Avoidance System
  const [wcsIdx, setWcsIdx] = useState(0); // G54 / G55 / G56 або Okuma G15 H1/H2/H3
  const [mirrorX, setMirrorX] = useState(false); // Selca Mirror X
  const [mirrorY, setMirrorY] = useState(false); // Selca Mirror Y
  const [vacZone1, setVacZone1] = useState(true); // Bennet Vacuum Zone 1
  const [vacZone2, setVacZone2] = useState(true); // Bennet Vacuum Zone 2
  const [refPinsUp, setRefPinsUp] = useState(false); // Bennet пневмоупори
  const [dustHood, setDustHood] = useState(true); // Bennet аспірація
  const [pVars, setPVars] = useState<Record<string, number>>({ P1: 10, P2: 25, P3: 0, P4: -5, P5: 100, P6: 1 });

  const [spindlePct, setSpindlePct] = useState(100);
  const [feedPct, setFeedPct] = useState(100);
  const [rapidPct, setRapidPct] = useState(100);

  const [zeroOff, setZeroOff] = useState({ x: 0, y: 0, z: 0 });
  const [jogOff, setJogOff] = useState({ x: 0, y: 0, z: 0 });
  const [mlkAnchor, setMlkAnchor] = useState<{ x: number; y: number; z: number } | null>(null);
  const [mdiText, setMdiText] = useState(mode === "turn" ? "G0 X50 Z5" : "G0 X0 Y0 Z10");
  const [mdiLog, setMdiLog] = useState<string[]>(["; Готово до ручного вводу MDI"]);
  const [wheelAngle, setWheelAngle] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string>("READY");
  const dragAngleRef = useRef<number | null>(null);
  const wheelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (mode === "turn" && axis === "Y") setAxis("Z");
  }, [mode, axis]);

  // Таймер циклу та підрахунок готових деталей (PARTS COUNT)
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setCycleSec(s => +(s + 0.1).toFixed(1));
    }, 100);
    return () => window.clearInterval(id);
  }, [playing]);

  useEffect(() => {
    if (ops.length > 0 && prevStepRef.current < ops.length && step >= ops.length) {
      setPartsCount(c => c + 1);
      setStatusMsg(`M30 END — Деталь #${partsCount + 1} готова (${cycleSec.toFixed(1)}s)`);
    }
    prevStepRef.current = step;
  }, [step, ops.length, partsCount, cycleSec]);

  useEffect(() => {
    onMachineState?.(coolant, tailstockIn);
  }, [coolant, tailstockIn, onMachineState]);

  // Застосування Z-LOCK, MIRROR X/Y, WEAR-офсетів та Machine Lock (MLK) до 3D-позиції інструмента
  useEffect(() => {
    const activeToolId = execOp?.tool ?? turretTool;
    const wear = toolWear[activeToolId] ?? { d: 0, z: 0 };
    if (machineLock && mlkAnchor) {
      onSetToolOffset?.(mlkAnchor.x - toolPos.x, mlkAnchor.y - toolPos.y, mlkAnchor.z - toolPos.z);
      return;
    }
    const mx = mirrorX ? -2 * toolPos.x : 0;
    const my = mirrorY ? -2 * toolPos.y : 0;
    const lz = zLock ? Math.max(0, 20 - toolPos.z) : 0;
    const ox = jogOff.x + mx + wear.d, oy = jogOff.y + my, oz = jogOff.z + lz + wear.z;
    if (ox !== 0 || oy !== 0 || oz !== 0 || lastOffRef.current.x !== 0 || lastOffRef.current.y !== 0 || lastOffRef.current.z !== 0) {
      lastOffRef.current = { x: ox, y: oy, z: oz };
      onSetToolOffset?.(ox, oy, oz);
    }
  }, [zLock, mirrorX, mirrorY, jogOff, toolPos.x, toolPos.y, toolPos.z, toolWear, execOp?.tool, turretTool, machineLock, mlkAnchor, onSetToolOffset]);

  const lines = code.split("\n");
  const activeLine = execOp?.line ?? 1;
  const wcsNames = dialect === "okuma" ? ["G15 H1", "G15 H2", "G15 H3"] : ["G54", "G55", "G56"];

  // Розрахунок DISTANCE TO GO (залишок шляху до кінця поточного кадру)
  const dtg = execOp && "to" in execOp && execOp.to
    ? {
        x: +(execOp.to.x - toolPos.x).toFixed(2),
        y: +(execOp.to.y - toolPos.y).toFixed(2),
        z: +(execOp.to.z - toolPos.z).toFixed(2),
      }
    : { x: 0, y: 0, z: 0 };

  // Розрахунок навантаження шпинделя та вібрації
  const spindleLoad = playing && execOp && execOp.t !== "Rapid"
    ? Math.min(98, Math.round(18 + ((execOp.f ?? 200) / 25) * (feedPct / 100)))
    : playing
    ? 8
    : 0;
  const vibLevel = playing && execOp && execOp.t !== "Rapid" ? (hsmMode === "FINISH" ? "0.4 mm/s" : "1.2 mm/s") : "0.0 mm/s";

  const handleFeedChange = (pct: number) => {
    setFeedPct(pct);
    onSpeed(Math.max(0.1, Number((pct / 100).toFixed(2))));
  };

  const toggleDryRun = () => {
    const next = !dryRun;
    setDryRun(next);
    onView({ mode: next ? "paths" : "solid" });
    setStatusMsg(next ? "DRY RUN ON (Холостий хід)" : "DRY RUN OFF");
  };

  const jogMove = (dir: -1 | 1) => {
    if (estop) {
      setStatusMsg("ALARM: E-STOP ACTIVE — Натисніть RESET");
      return;
    }
    const delta = dir * scale;
    const curVal =
      axis === "X" ? toolPos.x + jogOff.x : axis === "Y" ? toolPos.y + jogOff.y : toolPos.z + jogOff.z;
    const nextVal = curVal + delta;
    if (Math.abs(nextVal) > 250) {
      setStatusMsg(skin.overTravelAlarm(axis, dir > 0 ? "+" : "-"));
      return;
    }
    setWheelAngle(a => a + dir * 18);
    setJogOff(p => ({
      x: axis === "X" ? +(p.x + delta).toFixed(3) : p.x,
      y: axis === "Y" ? +(p.y + delta).toFixed(3) : p.y,
      z: axis === "Z" ? +(p.z + delta).toFixed(3) : p.z,
    }));
    setStatusMsg(`JOG ${axis} ${delta > 0 ? "+" : ""}${delta.toFixed(2)} мм`);
  };

  const getPointerAngle = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return (Math.atan2(clientY - (r.top + r.height / 2), clientX - (r.left + r.width / 2)) * 180) / Math.PI;
  };

  const onWheelPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragAngleRef.current = getPointerAngle(e.clientX, e.clientY);
  };

  const onWheelPointerMove = (e: React.PointerEvent) => {
    if (dragAngleRef.current === null) return;
    const ang = getPointerAngle(e.clientX, e.clientY);
    let diff = ang - dragAngleRef.current;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    if (Math.abs(diff) >= 12) {
      dragAngleRef.current = ang;
      jogMove(diff > 0 ? 1 : -1);
    }
  };

  const onWheelPointerUp = () => {
    dragAngleRef.current = null;
  };

  const touchZero = (ax: Axis) => {
    const curX = toolPos.x + jogOff.x;
    const curY = toolPos.y + jogOff.y;
    const curZ = toolPos.z + jogOff.z;
    setZeroOff(p => ({
      x: ax === "X" ? curX : p.x,
      y: ax === "Y" ? curY : p.y,
      z: ax === "Z" ? curZ : p.z,
    }));
    setStatusMsg(`${skin.zeroPrefix.toUpperCase()} ZERO (${wcsNames[wcsIdx]}): ${ax}0`);
  };

  const zeroAll = () => {
    setZeroOff({
      x: toolPos.x + jogOff.x,
      y: toolPos.y + jogOff.y,
      z: toolPos.z + jogOff.z,
    });
    setStatusMsg(`${skin.zeroPrefix.toUpperCase()} ALL (${wcsNames[wcsIdx]}): X0 Y0 Z0`);
  };

  const handleZProbe = () => {
    if (estop || playing) return;
    const probeOffsetZ = -toolPos.z;
    setJogOff(p => ({ ...p, z: +probeOffsetZ.toFixed(3) }));
    setZeroOff(p => ({ ...p, z: 0 }));
    setStatusMsg("Z-PROBE OK — Щуп торкнувся поверхні (Z = 0.000)");
  };

  const handleRepos = () => {
    setJogOff({ x: 0, y: 0, z: 0 });
    setStatusMsg("REPOS — Повернення на контур програми");
  };

  const handleCycleStart = () => {
    if (estop) {
      setStatusMsg("ALARM: E-STOP — Скиньте RESET");
      return;
    }
    if (!doorClosed) {
      setStatusMsg(skin.doorAlarm);
      return;
    }
    if (mode === "turn" && !chuckClamped) {
      setStatusMsg("ALARM: CHUCK OPEN — Затисніть патрон перед пуском!");
      return;
    }
    if (dialect === "bennet" && !vacZone1 && !vacZone2) {
      setStatusMsg("ALARM: VACUUM OFF — Увімкніть вакуумний притиск столу!");
      return;
    }
    if (dialect === "bennet" && refPinsUp) {
      setStatusMsg("ALARM: PINS UP — Опустіть базові упори перед стартом!");
      return;
    }
    if (screen === "MDI") {
      const cmd = mdiText.trim();
      if (!cmd) return;
      setMdiLog(l => [...l.slice(-12), `> ${cmd}`]);
      onChangeCode(code.trimEnd() + "\n" + cmd);
      setStatusMsg(`MDI EXEC: ${cmd}`);
      onSeek(Math.min(ops.length + 1, step + 1));
      return;
    }

    let nextStep = step;
    if (blockDelete) {
      while (nextStep < ops.length) {
        const rawLine = lines[(ops[nextStep]?.line ?? 1) - 1]?.trim() ?? "";
        if (rawLine.startsWith("/")) {
          nextStep++;
        } else {
          break;
        }
      }
      if (nextStep !== step) onSeek(nextStep);
    }

    if (singleBlk) {
      onPause();
      onSeek(Math.min(ops.length, nextStep + 1));
      setStatusMsg(`SINGLE BLOCK: Крок ${Math.min(ops.length, nextStep + 1)}/${ops.length}`);
      return;
    }

    if (step === 0) setCycleSec(0);
    setJogOff({ x: 0, y: 0, z: 0 });
    onPlay();
    setStatusMsg(machineLock ? "CYCLE RUNNING (MLK — Осі заблоковані)" : "CYCLE RUNNING");
  };

  const handleReset = () => {
    setEstop(false);
    setSpindleOrient(false);
    setMachineLock(false);
    setMlkAnchor(null);
    onPause();
    onSeek(0);
    setCycleSec(0);
    setJogOff({ x: 0, y: 0, z: 0 });
    setStatusMsg("RESET OK — Програму скинуто на початок");
  };

  const handleG28 = () => {
    if (estop) return;
    onPause();
    const targetX = mode === "turn" ? 35 : 0;
    const targetY = 0;
    const targetZ = mode === "turn" ? 45 : 30;
    const off = {
      x: +(targetX - toolPos.x).toFixed(3),
      y: +(targetY - toolPos.y).toFixed(3),
      z: +(targetZ - toolPos.z).toFixed(3),
    };
    setJogOff(off);
    setStatusMsg(`${dialect === "siemens" ? "REF POINT" : "G28 HOME"} (X${targetX} Y${targetY} Z${targetZ})`);
  };

  const handleTurretIndex = () => {
    if (playing) return;
    const next = (turretTool % 8) + 1;
    setTurretTool(next);
    const tCmd = mode === "turn" ? `T0${next}0${next}` : `T${next} M6`;
    setMdiLog(l => [...l.slice(-12), `> ${tCmd} (Зміна інструмента)`]);
    setStatusMsg(`${mode === "turn" ? "TURRET" : "ATC"} → ${tCmd}`);
  };

  useEffect(() => {
    if (estop && playing) onPause();
  }, [estop, playing, onPause]);

  const absX = (mirrorX ? -toolPos.x : toolPos.x) + jogOff.x;
  const absY = (mirrorY ? -toolPos.y : toolPos.y) + jogOff.y;
  const absZ = (zLock ? Math.max(20, toolPos.z) : toolPos.z) + jogOff.z;
  const relX = absX - zeroOff.x;
  const relY = absY - zeroOff.y;
  const relZ = absZ - zeroOff.z;

  const keyBase =
    "h-10 rounded-md border text-[11px] font-bold tracking-tight flex flex-col items-center justify-center px-1 select-none transition-all cursor-pointer active:scale-95 shadow";
  const subKey =
    "h-7 rounded border text-[10px] font-bold tracking-tight flex items-center justify-center gap-1 px-1 select-none transition-all cursor-pointer active:scale-95";
  const keyDark = `${keyBase} ${skin.keyBg} ${skin.keyBorder} text-slate-200`;
  const keyAccent = `${keyBase} ${skin.accentClass}`;
  const keyActive = `${keyBase} ${skin.activeAxisClass}`;
  const keyRed = `${keyBase} bg-rose-900/90 hover:bg-rose-800 border-rose-500 text-rose-100`;
  const keyGreen = `${keyBase} bg-emerald-700 hover:bg-emerald-600 border-emerald-400 text-white`;

  const subDark = `${subKey} ${skin.keyBg} ${skin.keyBorder} text-slate-200`;
  const subOn = `${subKey} ${skin.activeAxisClass}`;
  const subWarn = `${subKey} bg-rose-900/90 border-rose-500 text-rose-100`;

  // Специфічний верхній ряд клавіш для кожної з 14 стійок + двері кабіни
  const renderMachineSpecificBar = () => {
    const doorBtn = (
      <button
        type="button"
        onClick={() => {
          setDoorClosed(d => !d);
          setStatusMsg(!doorClosed ? "DOOR LOCKED (Кабіна зачинена)" : skin.doorAlarm);
        }}
        className={doorClosed ? subDark : subWarn}
        title="Захисні двері кабіни верстата"
      >
        {doorClosed ? "DOOR 🔒" : "DOOR 🔓"}
      </button>
    );

    switch (dialect) {
      case "fanuc":
        return (
          <>
            <button type="button" onClick={() => setBlockDelete(v => !v)} className={blockDelete ? subOn : subDark} title="Block Delete — Пропуск кадрів із '/'">
              BDT /
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !machineLock;
                setMachineLock(next);
                setMlkAnchor(next ? { ...toolPos } : null);
                setStatusMsg(next ? "MLK ON (Координати без руху осей)" : "MLK OFF");
              }}
              className={machineLock ? subOn : subDark}
              title="Machine Lock — Відпрацювання програми без фізичного руху осей"
            >
              MLK
            </button>
            <button type="button" onClick={() => setZLock(v => !v)} className={zLock ? subOn : subDark} title="Z-Axis Neglect — Блокування руху по осі Z">
              Z-LOCK
            </button>
            <button type="button" onClick={() => { setSpindleOrient(v => !v); setStatusMsg(!spindleOrient ? "M19 SPINDLE ORIENT" : "M19 OFF"); }} className={spindleOrient ? subOn : subDark}>
              M19
            </button>
            {doorBtn}
          </>
        );
      case "mitsubishi":
        return (
          <>
            <button type="button" onClick={() => setHsmMode(m => (m === "FINISH" ? "ROUGH" : "FINISH"))} className={hsmMode === "FINISH" ? subOn : subDark} title="Super Smooth Surface G05.1">
              SSS {hsmMode === "FINISH" ? "ON" : "OFF"}
            </button>
            <button type="button" onClick={() => setZLock(v => !v)} className={zLock ? subOn : subDark}>
              Z-LOCK
            </button>
            <button type="button" onClick={() => setCoolant(v => !v)} className={coolant ? subOn : subDark}>
              COOLNT
            </button>
            <button type="button" onClick={() => setScreen("POSIT")} className={subDark}>
              LOAD {spindleLoad}%
            </button>
            {doorBtn}
          </>
        );
      case "makino":
        return (
          <>
            <button type="button" onClick={() => setHsmMode(m => (m === "FINISH" ? "ROUGH" : "FINISH"))} className={hsmMode === "FINISH" ? subOn : subDark} title="Super Geometric Intelligence SGI.5">
              SGI.5
            </button>
            <button type="button" onClick={() => setCoolant(v => !v)} className={coolant ? subOn : subDark} title="Through Spindle Coolant">
              TSC
            </button>
            <button type="button" onClick={handleTurretIndex} className={subDark}>
              ATC T{turretTool}
            </button>
            <button type="button" onClick={() => setZLock(v => !v)} className={zLock ? subOn : subDark}>
              Z-LOCK
            </button>
            {doorBtn}
          </>
        );
      case "mazak":
        return (
          <>
            <button type="button" onClick={() => { onSeek(0); setStatusMsg("PROGRAM RESTART READY"); }} className={subDark}>
              RESTART
            </button>
            <button type="button" onClick={() => setCoolant(v => !v)} className={coolant ? subOn : subDark}>
              COOLNT
            </button>
            {mode === "turn" ? (
              <button type="button" onClick={() => setTailstockIn(v => !v)} className={tailstockIn ? subOn : subDark} title="Підвід пінолі задньої бабки">
                TAIL {tailstockIn ? "IN" : "OUT"}
              </button>
            ) : (
              <button type="button" onClick={() => setZLock(v => !v)} className={zLock ? subOn : subDark}>
                Z-LOCK
              </button>
            )}
            <button type="button" onClick={() => setWcsIdx(i => (i + 1) % 3)} className={subDark}>
              {wcsNames[wcsIdx]}
            </button>
            {doorBtn}
          </>
        );
      case "dmgmori":
        return (
          <>
            <button
              type="button"
              onClick={() => setHsmMode(m => (m === "ROUGH" ? "SEMI" : m === "SEMI" ? "FINISH" : "ROUGH"))}
              className={subOn}
            >
              {hsmMode}
            </button>
            <button type="button" onClick={handleTurretIndex} className={subDark}>
              ATC T{turretTool}
            </button>
            <button type="button" onClick={() => setCoolant(v => !v)} className={coolant ? subOn : subDark}>
              COOLNT
            </button>
            <button type="button" onClick={() => setScreen("POSIT")} className={subDark}>
              VIB {spindleLoad}%
            </button>
            {doorBtn}
          </>
        );
      case "okuma":
        return (
          <>
            <button type="button" onClick={() => setCasActive(v => !v)} className={casActive ? subOn : subDark} title="Collision Avoidance System (CAS)">
              CAS {casActive ? "ON" : "OFF"}
            </button>
            <button type="button" onClick={() => setWcsIdx(i => (i + 1) % 3)} className={subDark}>
              {wcsNames[wcsIdx]}
            </button>
            {mode === "turn" ? (
              <button type="button" onClick={() => setTailstockIn(v => !v)} className={tailstockIn ? subOn : subDark}>
                TAIL {tailstockIn ? "IN" : "OUT"}
              </button>
            ) : (
              <button type="button" onClick={handleRepos} className={subDark}>
                MID-RET
              </button>
            )}
            <button type="button" onClick={() => setCoolant(v => !v)} className={coolant ? subOn : subDark}>
              COOLNT
            </button>
            {doorBtn}
          </>
        );
      case "siemens":
        return (
          <>
            <button type="button" onClick={handleRepos} className={subOn} title="REPOS — Повернення на контур після Jog">
              REPOS
            </button>
            <button type="button" onClick={() => setZLock(v => !v)} className={zLock ? subOn : subDark}>
              PRT / Z0
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeCode(code.trimEnd() + "\nCYCLE81(10, 0, 2, -12, 0)");
                setStatusMsg("Вставлено цикл свердління CYCLE81");
              }}
              className={subDark}
            >
              +CYC81
            </button>
            <button type="button" onClick={() => setWcsIdx(i => (i + 1) % 3)} className={subDark}>
              {wcsNames[wcsIdx]}
            </button>
            {doorBtn}
          </>
        );
      case "heidenhain":
        return (
          <>
            <button
              type="button"
              onClick={() => {
                onChangeCode(code.trimEnd() + "\nTOOL CALL 1 Z S2500");
                setScreen("EDIT");
              }}
              className={subDark}
            >
              TOOL
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeCode(code.trimEnd() + "\nL X+0 Y+0 FMAX M3");
                setScreen("EDIT");
              }}
              className={subDark}
            >
              + L
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeCode(code.trimEnd() + "\nCC X+0 Y+0\nC X+15 Y+0 DR- F350");
                setScreen("EDIT");
              }}
              className={subDark}
            >
              + CC/C
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeCode(code.trimEnd() + "\nCYCL DEF 200 DRILLING Q200=2 Q201=-10 Q206=150 Q202=5\nCYCL CALL");
                setScreen("EDIT");
              }}
              className={subOn}
            >
              CYCL
            </button>
            {doorBtn}
          </>
        );
      case "haas":
        return (
          <>
            <button type="button" onClick={zeroAll} className={subOn} title="Прив'язка нуля деталі по всіх осях">
              PART 0
            </button>
            <button
              type="button"
              onClick={() => setHsmMode(m => (m === "ROUGH" ? "SEMI" : m === "SEMI" ? "FINISH" : "ROUGH"))}
              className={subDark}
            >
              G187 {hsmMode === "ROUGH" ? "P1" : hsmMode === "SEMI" ? "P2" : "P3"}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = chipAuger === "STOP" ? "FWD" : chipAuger === "FWD" ? "REV" : "STOP";
                setChipAuger(next);
                setStatusMsg(`CHIP AUGER: ${next}`);
              }}
              className={chipAuger !== "STOP" ? subOn : subDark}
              title="Шнек стружковідводу"
            >
              CHIP {chipAuger}
            </button>
            <button type="button" onClick={() => setCoolant(v => !v)} className={coolant ? subOn : subDark}>
              COOLNT
            </button>
            {doorBtn}
          </>
        );
      case "fagor":
        return (
          <>
            <button type="button" onClick={() => setScreen("POSIT")} className={subOn}>
              P-VARS
            </button>
            <button type="button" onClick={() => setWcsIdx(i => (i + 1) % 3)} className={subDark}>
              {wcsNames[wcsIdx]}
            </button>
            <button type="button" onClick={() => setCoolant(v => !v)} className={coolant ? subOn : subDark}>
              COOLNT
            </button>
            <button type="button" onClick={() => setZLock(v => !v)} className={zLock ? subOn : subDark}>
              Z-LOCK
            </button>
            {doorBtn}
          </>
        );
      case "selca":
        return (
          <>
            <button type="button" onClick={() => setMirrorX(v => !v)} className={mirrorX ? subOn : subDark}>
              MIRR X
            </button>
            <button type="button" onClick={() => setMirrorY(v => !v)} className={mirrorY ? subOn : subDark}>
              MIRR Y
            </button>
            <button type="button" onClick={() => setWcsIdx(i => (i + 1) % 3)} className={subDark}>
              {wcsNames[wcsIdx]}
            </button>
            <button type="button" onClick={() => setCoolant(v => !v)} className={coolant ? subOn : subDark}>
              COOLNT
            </button>
            {doorBtn}
          </>
        );
      case "pal":
        return (
          <>
            <button type="button" onClick={() => setSpindleOrient(v => !v)} className={spindleOrient ? subOn : subDark}>
              M19 ORI
            </button>
            <button type="button" onClick={() => setZLock(v => !v)} className={zLock ? subOn : subDark}>
              Z-LOCK
            </button>
            <button type="button" onClick={() => setCoolant(v => !v)} className={coolant ? subOn : subDark}>
              COOLNT
            </button>
            <button type="button" onClick={() => setWcsIdx(i => (i + 1) % 3)} className={subDark}>
              {wcsNames[wcsIdx]}
            </button>
            {doorBtn}
          </>
        );
      case "bennet":
        return (
          <>
            <button type="button" onClick={() => setVacZone1(v => !v)} className={vacZone1 ? subOn : subWarn}>
              VAC Z1
            </button>
            <button type="button" onClick={() => setVacZone2(v => !v)} className={vacZone2 ? subOn : subWarn}>
              VAC Z2
            </button>
            <button type="button" onClick={() => setRefPinsUp(v => !v)} className={refPinsUp ? subWarn : subDark}>
              {refPinsUp ? "PINS UP" : "PINS DN"}
            </button>
            <button type="button" onClick={() => setDustHood(v => !v)} className={dustHood ? subOn : subDark}>
              DUST
            </button>
            <button type="button" onClick={handleTurretIndex} className={subDark} title="Свердлильний блок присадки">
              DRL T1{turretTool}
            </button>
          </>
        );
      default:
        return (
          <>
            <button type="button" onClick={handleZProbe} className={subOn} title="Автопошук нуля по осі Z">
              Z-PROBE
            </button>
            <button type="button" onClick={zeroAll} className={subDark}>
              ZERO ALL
            </button>
            <button type="button" onClick={() => setWcsIdx(i => (i + 1) % 3)} className={subDark}>
              {wcsNames[wcsIdx]}
            </button>
            <button type="button" onClick={() => setCoolant(v => !v)} className={coolant ? subOn : subDark}>
              M8 COOL
            </button>
            {doorBtn}
          </>
        );
    }
  };

  // Динамічні софт-клавіші Siemens Sinumerik F1..F6 під екраном
  const renderSiemensSoftkeys = () => {
    if (dialect !== "siemens") return null;
    const keys = [
      { label: "F1 3D", action: () => onCam("iso") },
      { label: "F2 XY", action: () => onCam("top") },
      { label: "F3 РОЗРІЗ", action: () => onView({ mode: view.mode === "section" ? "solid" : "section" }) },
      { label: "F4 OFS", action: () => setScreen("POSIT") },
      { label: "F5 REPOS", action: handleRepos },
      { label: "F6 FIT", action: () => onCam("fit") },
    ];
    return (
      <div className="pointer-events-auto grid grid-cols-6 gap-1 pt-1">
        {keys.map(k => (
          <button
            key={k.label}
            type="button"
            onClick={k.action}
            className="h-6 rounded bg-[#1e272e] hover:bg-teal-900/70 border border-teal-500/40 text-[10px] font-mono font-bold text-teal-200 cursor-pointer"
          >
            {k.label}
          </button>
        ))}
      </div>
    );
  };

  return (
    <div className="contents text-slate-100 select-none">
      {/* ПАНЕЛЬ ЗАГОЛОВКА ДИСПЛЕЯ ТА ОВЕРЛЕЙ ЕКРАНІВ PROG/EDIT/MDI/POSIT */}
      <div className="pointer-events-none absolute inset-x-0 top-0 bottom-[340px] lg:bottom-0 lg:right-[440px] z-10 flex flex-col p-2 gap-1.5">
        {/* Заголовок дисплея з маркою стійки, часом циклу та статусом */}
        <div className="pointer-events-auto flex items-center justify-between px-2.5 py-1 rounded bg-[#0d192b] border border-slate-700/80 text-xs h-7">
          <div className="flex items-center gap-2 min-w-0">
            <BrandLogo id={dialect} size={16} />
            <span className="font-bold text-amber-400 truncate">{skin.series}</span>
            <span className="hidden sm:inline text-slate-400 text-[11px]">
              · {mode === "mill" ? "Фрезерний" : "Токарний"} · {wcsNames[wcsIdx]}
            </span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <span className="hidden xl:inline text-slate-400">
              TIME {cycleSec.toFixed(1)}s · PCS {partsCount}
            </span>
            {machineLock && <span className="px-1.5 py-0.5 rounded bg-purple-900/90 text-purple-200 font-bold">MLK</span>}
            {zLock && <span className="px-1.5 py-0.5 rounded bg-amber-900/90 text-amber-200 font-bold">Z-LOCK</span>}
            {mode === "turn" && (
              <span
                className={
                  "px-1.5 py-0.5 rounded font-bold " +
                  (chuckClamped ? "bg-emerald-900/80 text-emerald-300" : "bg-rose-900 text-rose-200 animate-pulse")
                }
              >
                {chuckClamped ? "CHUCK LOCK" : "CHUCK OPEN"}
              </span>
            )}
            <span
              className={
                "px-1.5 py-0.5 rounded font-bold " +
                (estop || !doorClosed
                  ? "bg-rose-600 text-white animate-pulse"
                  : playing
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-700 text-sky-300")
              }
            >
              {estop ? "E-STOP" : !doorClosed ? "DOOR" : playing ? "RUN" : opMode}
            </span>
            <span className="text-slate-300 hidden md:inline truncate max-w-[190px]">{statusMsg}</span>
          </div>
        </div>

        {/* Екран стійки */}
        <div
          className={
            "relative flex-1 min-h-0 rounded-lg overflow-hidden " +
            (screen === "GRAPH"
              ? "pointer-events-none"
              : `pointer-events-auto bg-[#050b14] border-2 ${skin.bezelBorder} shadow-inner`)
          }
        >
          {/* HUD елементи поверх прозорого 3D-вікна GRAPH */}
          <div className={"w-full h-full " + (screen === "GRAPH" ? "block" : "hidden")}>
            <button
              type="button"
              onClick={() => onCam("fit")}
              title="Додому (Скинути камеру)"
              className="pointer-events-auto absolute top-2.5 left-1/2 -translate-x-1/2 z-10 w-9 h-9 rounded-full bg-slate-900/85 hover:bg-slate-800 border border-slate-500 text-slate-100 flex items-center justify-center shadow-lg cursor-pointer"
            >
              ⌂
            </button>
            <div className="pointer-events-auto absolute bottom-2 left-2 z-10 flex gap-1">
              {(["iso", "top", "front", "side"] as CamPreset[]).map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onCam(c)}
                  className="px-2 py-1 rounded bg-slate-900/85 hover:bg-slate-700 border border-slate-600 text-[10px] font-mono uppercase text-slate-200 cursor-pointer"
                >
                  {c === "iso" ? "3D" : c === "top" ? "XY" : c === "front" ? "XZ" : "YZ"}
                </button>
              ))}
            </div>
            {/* Табло координат + DISTANCE TO GO */}
            <div className="absolute top-2 right-2 z-10 bg-slate-950/85 border border-slate-700 rounded px-2.5 py-1.5 font-mono text-[11px] space-y-0.5 pointer-events-none">
              <div className="text-sky-300 flex justify-between gap-3">
                <span>{mode === "turn" ? `ØX ${(absX * 2).toFixed(2)}` : `X ${absX.toFixed(2)}`}</span>
                <span className="text-slate-500">Δ{dtg.x.toFixed(1)}</span>
              </div>
              {mode === "mill" && (
                <div className="text-emerald-300 flex justify-between gap-3">
                  <span>Y {absY.toFixed(2)}</span>
                  <span className="text-slate-500">Δ{dtg.y.toFixed(1)}</span>
                </div>
              )}
              <div className="text-amber-300 flex justify-between gap-3">
                <span>Z {absZ.toFixed(2)}</span>
                <span className="text-slate-500">Δ{dtg.z.toFixed(1)}</span>
              </div>
              <div className="text-slate-400 border-t border-slate-800 pt-0.5">
                {mode === "turn" ? `T0${turretTool}0${turretTool}` : `T${turretTool}`} · {wcsNames[wcsIdx]}
              </div>
            </div>
          </div>

          {/* Екран PROG */}
          {screen === "PROG" && (
            <div className="w-full h-full overflow-auto p-3 font-mono text-xs space-y-0.5">
              <div className="text-amber-400 font-bold mb-2 border-b border-slate-800 pb-1 flex justify-between">
                <span>PROGRAM MEMORY — Кадр {step}/{ops.length} (Рядок N{activeLine})</span>
                {blockDelete && <span className="text-rose-400">BDT "/" ACTIVE</span>}
              </div>
              {lines.map((ln, idx) => {
                const lineNo = idx + 1;
                const isCur = lineNo === activeLine;
                const isSkipped = blockDelete && ln.trim().startsWith("/");
                return (
                  <div
                    key={idx}
                    onClick={() => {
                      const found = ops.findIndex(o => o.line >= lineNo);
                      if (found >= 0) onSeek(found);
                    }}
                    className={
                      "flex gap-3 px-2 py-0.5 rounded cursor-pointer " +
                      (isCur
                        ? "bg-amber-500/25 text-amber-200 font-bold"
                        : isSkipped
                        ? "text-slate-500 line-through"
                        : "text-slate-300 hover:bg-slate-800/60")
                    }
                  >
                    <span className="text-slate-500 w-8 text-right select-none">{lineNo}</span>
                    <span className="whitespace-pre">{ln || " "}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Екран EDIT */}
          {screen === "EDIT" && (
            <div className="w-full h-full flex flex-col p-2.5 gap-1.5">
              <div className="text-xs font-mono text-amber-400 flex justify-between items-center">
                <span>EDIT MODE — {skin.series}</span>
                <span className="text-slate-400">{lines.length} рядків</span>
              </div>
              {skin.klartextKeys && (
                <div className="flex flex-wrap gap-1">
                  {skin.klartextKeys.map(k => (
                    <button
                      key={k.label}
                      type="button"
                      onClick={() => onChangeCode(code.trimEnd() + "\n" + k.snippet)}
                      className="px-2 py-0.5 rounded bg-blue-900/80 hover:bg-blue-700 border border-blue-500 text-[11px] font-mono text-blue-100 cursor-pointer"
                    >
                      + {k.label}
                    </button>
                  ))}
                </div>
              )}
              {dialect === "haas" && (
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeCode(
                        code.trimEnd() +
                          "\n; VPS BOLT HOLE CIRCLE\nG81 G99 X20 Y0 Z-10 R2 F120\nX0 Y20\nX-20 Y0\nX0 Y-20\nG80"
                      )
                    }
                    className="px-2 py-0.5 rounded bg-red-900/80 hover:bg-red-700 border border-red-400 text-[11px] font-mono text-red-100 cursor-pointer"
                  >
                    + VPS ОТВОРИ ПО КОЛУ
                  </button>
                </div>
              )}
              <textarea
                value={code}
                onChange={e => onChangeCode(e.target.value)}
                spellCheck={false}
                className="flex-1 w-full bg-[#091220] text-emerald-300 font-mono text-xs p-2.5 rounded border border-slate-700 focus:outline-none focus:border-amber-400 resize-none"
              />
            </div>
          )}

          {/* Екран MDI */}
          {screen === "MDI" && (
            <div className="w-full h-full flex flex-col justify-between p-3 font-mono text-xs">
              <div className="space-y-1 overflow-auto">
                <div className="text-amber-400 font-bold border-b border-slate-800 pb-1">
                  {skin.mdiLabel} — MANUAL DATA INPUT ({skin.series})
                </div>
                {mdiLog.map((entry, i) => (
                  <div key={i} className="text-emerald-300">
                    {entry}
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-2 border-t border-slate-800">
                <input
                  value={mdiText}
                  onChange={e => setMdiText(e.target.value.toUpperCase())}
                  onKeyDown={e => e.key === "Enter" && handleCycleStart()}
                  placeholder="Введіть кадр (напр. G0 X20 Y15)..."
                  className="flex-1 bg-slate-900 border border-slate-600 rounded px-2.5 py-1.5 text-amber-200 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={handleCycleStart}
                  className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                >
                  EXEC
                </button>
              </div>
            </div>
          )}

          {/* Екран POSIT / DISTANCE TO GO / TOOL WEAR OFFSETS / P-VARS */}
          {screen === "POSIT" && (
            <div className="w-full h-full p-2.5 font-mono flex flex-col justify-between gap-2 overflow-auto">
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-[#0b1526] border border-slate-700 rounded-lg p-2">
                  <div className="text-[10px] text-slate-400 mb-1">ABSOLUTE (МАШИННІ)</div>
                  <div className="space-y-1 text-sm sm:text-base font-bold">
                    <div className="flex justify-between text-sky-300">
                      <span>{mode === "turn" ? "X (Ø)" : "X"}</span>
                      <span>{(mode === "turn" ? absX * 2 : absX).toFixed(3)}</span>
                    </div>
                    {mode === "mill" && (
                      <div className="flex justify-between text-emerald-300">
                        <span>Y</span>
                        <span>{absY.toFixed(3)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-amber-300">
                      <span>Z</span>
                      <span>{absZ.toFixed(3)}</span>
                    </div>
                  </div>
                </div>
                <div className="bg-[#0b1526] border border-slate-700 rounded-lg p-2">
                  <div className="text-[10px] text-slate-400 mb-1">RELATIVE ({wcsNames[wcsIdx]})</div>
                  <div className="space-y-1 text-sm sm:text-base font-bold">
                    <div className="flex justify-between text-sky-200">
                      <span>U (X)</span>
                      <span>{(mode === "turn" ? relX * 2 : relX).toFixed(3)}</span>
                    </div>
                    {mode === "mill" && (
                      <div className="flex justify-between text-emerald-200">
                        <span>V (Y)</span>
                        <span>{relY.toFixed(3)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-amber-200">
                      <span>W (Z)</span>
                      <span>{relZ.toFixed(3)}</span>
                    </div>
                  </div>
                </div>
                <div className="bg-[#0b1526] border border-amber-500/40 rounded-lg p-2">
                  <div className="text-[10px] text-amber-300 mb-1">DISTANCE TO GO</div>
                  <div className="space-y-1 text-sm sm:text-base font-bold">
                    <div className="flex justify-between text-slate-200">
                      <span>X</span>
                      <span>{dtg.x.toFixed(2)}</span>
                    </div>
                    {mode === "mill" && (
                      <div className="flex justify-between text-slate-200">
                        <span>Y</span>
                        <span>{dtg.y.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-200">
                      <span>Z</span>
                      <span>{dtg.z.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Таблиця коректорів зносу інструмента (OFS/SET / TOOL DATA) */}
              <div className="bg-[#0b1526] border border-slate-700 rounded-lg p-2 text-xs">
                <div className="flex justify-between text-amber-400 font-bold mb-1">
                  <span>TOOL WEAR OFFSETS (КОРЕКТОРИ ЗНОСУ ІНСТРУМЕНТА)</span>
                  <span className="text-slate-400">мм</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map(tId => (
                    <div key={tId} className="bg-slate-900/90 border border-slate-700 rounded p-1.5 space-y-1">
                      <div className="text-sky-300 font-bold">T0{tId}</div>
                      <label className="flex justify-between items-center text-[11px]">
                        <span className="text-slate-400">WEAR Z:</span>
                        <input
                          type="number"
                          step="0.1"
                          value={toolWear[tId]?.z ?? 0}
                          onChange={e =>
                            setToolWear(prev => ({
                              ...prev,
                              [tId]: { ...(prev[tId] ?? { d: 0, z: 0 }), z: Number(e.target.value) },
                            }))
                          }
                          className="w-12 bg-slate-800 rounded px-1 text-right text-amber-300 focus:outline-none"
                        />
                      </label>
                      <label className="flex justify-between items-center text-[11px]">
                        <span className="text-slate-400">WEAR X:</span>
                        <input
                          type="number"
                          step="0.1"
                          value={toolWear[tId]?.d ?? 0}
                          onChange={e =>
                            setToolWear(prev => ({
                              ...prev,
                              [tId]: { ...(prev[tId] ?? { d: 0, z: 0 }), d: Number(e.target.value) },
                            }))
                          }
                          className="w-12 bg-slate-800 rounded px-1 text-right text-emerald-300 focus:outline-none"
                        />
                      </label>
                    </div>
                  ))}
                </div>
              </div>

              {dialect === "fagor" && (
                <div className="bg-[#0b1526] border border-indigo-500/40 rounded-lg p-2 text-xs">
                  <div className="text-indigo-300 font-bold mb-1">FAGOR P-PARAMETERS</div>
                  <div className="grid grid-cols-3 gap-2">
                    {Object.entries(pVars).map(([k, val]) => (
                      <label key={k} className="flex items-center justify-between bg-slate-900 px-2 py-1 rounded border border-slate-700">
                        <span className="text-slate-400">{k}=</span>
                        <input
                          type="number"
                          value={val}
                          onChange={e => setPVars(prev => ({ ...prev, [k]: Number(e.target.value) }))}
                          className="w-14 bg-transparent text-right text-amber-300 focus:outline-none"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-4 gap-2 bg-[#0b1526] border border-slate-700 rounded-lg p-2 text-[11px]">
                <div>
                  <span className="text-slate-400">MODAL:</span>{" "}
                  <span className="text-white font-bold">G90 {wcsNames[wcsIdx]}</span>
                </div>
                <div>
                  <span className="text-slate-400">{cssMode ? "CSS:" : "SPINDLE:"}</span>{" "}
                  <span className="text-amber-300 font-bold">
                    S{Math.round(((execOp?.s ?? 0) * spindlePct) / 100)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">LOAD / VIB:</span>{" "}
                  <span className="text-sky-300 font-bold">{spindleLoad}% · {vibLevel}</span>
                </div>
                <div>
                  <span className="text-slate-400">TIME / PCS:</span>{" "}
                  <span className="text-emerald-300 font-bold">{cycleSec.toFixed(1)}s · #{partsCount}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Нижні софт-клавіші Siemens Sinumerik F1..F6 */}
        {renderSiemensSoftkeys()}
      </div>

      {/* ПРАВА / НИЖНЯ ЧАСТИНА: АДАПТИВНИЙ ПУЛЬТ ОПЕРАТОРА */}
      <div
        className={`w-full lg:w-[440px] shrink-0 ${skin.panelBg} border-t lg:border-t-0 lg:border-l border-slate-700/90 p-2.5 flex flex-col justify-between gap-2 overflow-y-auto`}
      >
        {/* Спеціалізована панель функцій конкретної моделі верстата (5 кнопок) */}
        <div className="grid grid-cols-5 gap-1 pb-1.5 border-b border-slate-800/90">
          {renderMachineSpecificBar()}
        </div>

        {/* Сітка кнопок стійки 7x5 */}
        <div className="grid grid-cols-7 gap-1.5">
          {/* Ряд 1: Екрани стійки */}
          <button type="button" onClick={() => setScreen("GRAPH")} className={screen === "GRAPH" ? keyAccent : keyDark}>
            GRAPH
          </button>
          <button type="button" onClick={() => setScreen("PROG")} className={screen === "PROG" ? keyAccent : keyDark}>
            PROG
          </button>
          <button type="button" onClick={() => setScreen("EDIT")} className={screen === "EDIT" ? keyAccent : keyDark}>
            EDIT
          </button>
          <button type="button" onClick={() => setScreen("MDI")} className={screen === "MDI" ? keyAccent : keyDark}>
            {skin.mdiLabel}
          </button>
          <button type="button" onClick={() => setScreen("POSIT")} className={screen === "POSIT" ? keyAccent : keyDark}>
            {skin.posLabel}
          </button>
          <button type="button" onClick={() => setOpMode("MEM")} className={opMode === "MEM" ? keyActive : keyDark}>
            {dialect === "siemens" ? "AUTO" : "MEM"}
          </button>
          <button type="button" onClick={() => setOpMode("JOG")} className={opMode === "JOG" ? keyActive : keyDark}>
            JOG
          </button>

          {/* Ряд 2: Осі та специфічні вузли верстата */}
          <button
            type="button"
            onClick={() => {
              setAxis("X");
              setOpMode("JOG");
            }}
            className={axis === "X" ? keyActive : keyDark}
          >
            <span className="text-sm">X</span>
          </button>
          {mode === "mill" ? (
            <button
              type="button"
              onClick={() => {
                setAxis("Y");
                setOpMode("JOG");
              }}
              className={axis === "Y" ? keyActive : keyDark}
            >
              <span className="text-sm">Y</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleTurretIndex}
              title="Поворот револьверної головки (наступний різець)"
              className={keyDark}
            >
              <span>TURR</span>
              <span className="text-[9px] text-amber-300">T0{turretTool}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setAxis("Z");
              setOpMode("JOG");
            }}
            className={axis === "Z" ? keyActive : keyDark}
          >
            <span className="text-sm">Z</span>
          </button>
          <button type="button" onClick={() => setScale(0.01)} className={scale === 0.01 ? keyActive : keyDark}>
            {skin.stepLabels[0]}
          </button>
          <button type="button" onClick={() => setScale(0.1)} className={scale === 0.1 ? keyActive : keyDark}>
            {skin.stepLabels[1]}
          </button>
          <button type="button" onClick={() => setScale(1)} className={scale === 1 ? keyActive : keyDark}>
            {skin.stepLabels[2]}
          </button>
          <button type="button" onClick={handleG28} className={keyGreen} title="Повернення в референтну точку">
            {dialect === "siemens" ? "REF" : "G28"}
          </button>

          {/* Ряд 3: Режими траєкторій та циклу */}
          <button
            type="button"
            onClick={() => onView({ mode: view.mode === "xray" ? "solid" : "xray" })}
            className={view.mode === "xray" ? keyActive : keyDark}
          >
            <span>TRC</span>
            <span>X-RAY</span>
          </button>
          <button
            type="button"
            onClick={() => onView({ mode: view.mode === "wire" ? "solid" : "wire" })}
            className={view.mode === "wire" ? keyActive : keyDark}
          >
            <span>TRC</span>
            <span>WIRE</span>
          </button>
          <button type="button" onClick={toggleDryRun} className={dryRun ? keyAccent : keyDark}>
            <span>DRY</span>
            <span>RUN</span>
          </button>
          <button type="button" onClick={() => setOptStop(v => !v)} className={optStop ? keyAccent : keyDark}>
            <span>OPT</span>
            <span>STOP</span>
          </button>
          <button type="button" onClick={() => setSingleBlk(v => !v)} className={singleBlk ? keyAccent : keyDark}>
            <span>SINGL</span>
            <span>BLK</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onPause();
              setStatusMsg(`${skin.stopLabel.join(" ")}`);
            }}
            className={!playing ? keyRed : keyDark}
          >
            <span>{skin.stopLabel[0]}</span>
            <span>{skin.stopLabel[1]}</span>
          </button>
          <button type="button" onClick={handleCycleStart} className={playing ? keyGreen : keyDark}>
            <span>{skin.startLabel[0]}</span>
            <span>{skin.startLabel[1]}</span>
          </button>

          {/* Ряд 4: Навігація і прив'язка нулів / патрон */}
          <button type="button" onClick={() => onSeek(Math.max(0, step - 1))} className={keyDark} title="Попередній кадр">
            ◀
          </button>
          <button type="button" onClick={() => jogMove(1)} className={keyDark} title={`+${scale} мм по ${axis}`}>
            ▲
          </button>
          <button type="button" onClick={() => onSeek(Math.min(ops.length, step + 1))} className={keyDark} title="Наступний кадр">
            ▶
          </button>
          <button type="button" onClick={() => touchZero("X")} className={keyDark}>
            <span>{skin.zeroPrefix}</span>
            <span>X0</span>
          </button>
          {mode === "mill" ? (
            <button type="button" onClick={() => touchZero("Y")} className={keyDark}>
              <span>{skin.zeroPrefix}</span>
              <span>Y0</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setChuckClamped(c => !c);
                setStatusMsg(!chuckClamped ? "CHUCK CLAMPED (Затиснуто)" : "CHUCK UNCLAMPED (Розтиснуто)");
              }}
              className={chuckClamped ? keyDark : keyRed}
              title="Затиск / розтиск кулачків токарного патрона"
            >
              <span>CHUCK</span>
              <span className="text-[9px]">{chuckClamped ? "LOCK" : "OPEN"}</span>
            </button>
          )}
          <button type="button" onClick={() => touchZero("Z")} className={keyDark}>
            <span>{skin.zeroPrefix}</span>
            <span>Z0</span>
          </button>
          <button type="button" onClick={handleReset} className={keyRed}>
            RESET
          </button>

          {/* Ряд 5: Сервісні кнопки */}
          <button type="button" onClick={onImport} className={keyDark}>
            ІМПРТ
          </button>
          <button type="button" onClick={() => jogMove(-1)} className={keyDark} title={`-${scale} мм по ${axis}`}>
            ▼
          </button>
          <button type="button" onClick={onExport} className={keyDark}>
            ЕКСПРТ
          </button>
          {mode === "turn" ? (
            <button
              type="button"
              onClick={() => {
                setCssMode(v => !v);
                setStatusMsg(!cssMode ? "G96 CSS ON" : "G97 RPM ON");
              }}
              className={cssMode ? keyActive : keyDark}
            >
              <span>{cssMode ? "G96" : "G97"}</span>
              <span className="text-[9px]">{cssMode ? "CSS" : "RPM"}</span>
            </button>
          ) : (
            <button type="button" onClick={() => setScreen("POSIT")} className={keyDark} title="Коректори зносу інструмента">
              <span>OFS</span>
              <span>SET</span>
            </button>
          )}
          <button type="button" onClick={() => setScreen("PROG")} className={keyDark}>
            <span>ВИД</span>
            <span>ПРОГ.</span>
          </button>
          <button type="button" onClick={() => setScreen("GRAPH")} className={keyDark}>
            <span>ВИД</span>
            <span>3D</span>
          </button>
          <button
            type="button"
            onClick={() => onView({ mode: view.mode === "section" ? "solid" : "section" })}
            className={view.mode === "section" ? keyActive : keyDark}
          >
            РОЗРІЗ
          </button>
        </div>

        {/* Нижня панель: E-STOP, 3 крутилки (SPINDLE/FEED/RAPID) та маховичок MPG */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800">
          <button
            type="button"
            onClick={() => {
              setEstop(true);
              setStatusMsg("EMERGENCY STOP PRESSED!");
            }}
            title="Аварійна зупинка E-STOP"
            className={
              "w-14 h-14 rounded-full border-4 border-amber-400 bg-gradient-to-b from-red-500 to-red-700 text-white font-black text-[10px] shadow-lg flex items-center justify-center cursor-pointer active:scale-90 shrink-0 " +
              (estop ? "ring-4 ring-red-500/60 animate-pulse" : "")
            }
          >
            STOP
          </button>

          <div className="flex items-center gap-2">
            <RotaryKnob
              label="SPINDLE"
              value={spindlePct}
              min={50}
              max={150}
              ticks={[50, 70, 90, 100, 110, 130, 150]}
              onChange={setSpindlePct}
            />
            <RotaryKnob
              label="FEED"
              value={feedPct}
              min={0}
              max={200}
              ticks={[0, 25, 50, 80, 100, 120, 150, 200]}
              onChange={handleFeedChange}
            />
            <RotaryKnob
              label="RAPID"
              value={rapidPct}
              min={25}
              max={100}
              ticks={[25, 50, 75, 100]}
              onChange={setRapidPct}
            />
          </div>

          <div className="flex flex-col items-center shrink-0">
            <div
              ref={wheelRef}
              onPointerDown={onWheelPointerDown}
              onPointerMove={onWheelPointerMove}
              onPointerUp={onWheelPointerUp}
              style={{ transform: `rotate(${wheelAngle}deg)` }}
              title="Маховичок MPG — потягніть по колу для ручного переміщення"
              className="w-16 h-16 rounded-full bg-gradient-to-br from-slate-700 via-slate-900 to-slate-800 border-2 border-dashed border-sky-400/80 shadow-xl flex flex-col items-center justify-center cursor-grab active:cursor-grabbing"
            >
              <span className="text-[9px] font-black text-sky-300 leading-none">
                {dialect === "haas" ? "HAAS" : dialect === "siemens" ? "840D" : "CNC"}
              </span>
              <span className="text-[7px] text-slate-400">MPG {axis}</span>
            </div>
            <div className="flex items-center gap-1 mt-1">
              <button
                type="button"
                onClick={() => jogMove(-1)}
                className={`w-7 h-6 rounded ${skin.keyBg} border border-sky-500/50 text-white font-bold text-sm cursor-pointer`}
              >
                −
              </button>
              <span className="text-[9px] text-slate-400 font-mono">Jog</span>
              <button
                type="button"
                onClick={() => jogMove(1)}
                className={`w-7 h-6 rounded ${skin.keyBg} border border-sky-500/50 text-white font-bold text-sm cursor-pointer`}
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
