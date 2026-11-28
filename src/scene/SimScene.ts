import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { IR } from "../parser/ir";
import { arcPoints, arcSegments, opAt, opPrefix, isMotion, Mode } from "../parser/core";
import { LatheStock, MillStock, latheMesh, TurnStockOpt, MillStockOpt, DEFAULT_TURN, DEFAULT_MILL, MeshQuality, meshSizeFor, Pt, MILL_TOP, MILL_DEEP,
  ViewOpt, DEFAULT_VIEW, XRAY_OPACITY, lathePhi, sectionCoord, millSection, stockBox, fitDistance, CamPreset, CAM_DIRS, surfaceHexFor, safeClip } from "./stock";
import { CuttingEffectsSystem } from "./particles";
import { FixtureSystem } from "./fixtures";
import { millToolDims, insertOutline, turnHolder, INSERT, Box } from "./toolDims";

const LATHE_SEGS = 128, LATHE_SEGS_SECTION = 96, MAX_PARTIAL = 160, SPIN_RATE = 14;   // SPIN_RATE — рад/с обертання фрези на екрані
const CAP_FILL = 0xf59e0b, CAP_LINE = 0xffffff, WIRE = 0x7dd3fc, FLY_MS = 650;   // заливка/контур площини зрізу, колір каркаса, тривалість перельоту камери
const COLORS = [0x38bdf8, 0x4ade80, 0xfacc15, 0xf472b6, 0xa78bfa, 0xfb923c];
const disposeObj = (o: THREE.Object3D) => {
  const m = o as THREE.Mesh;
  m.geometry?.dispose();
  const mat = m.material as THREE.Material | THREE.Material[] | undefined;
  if (Array.isArray(mat)) mat.forEach(x => x.dispose()); else mat?.dispose();
};
const disposeTree = (o: THREE.Object3D) => o.traverse(disposeObj);

export class SimScene {
  r = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(50, 1, 0.1, 5000); ctl: OrbitControls;
  /** Група інструмента: початок координат = вістря (центр торця фрези / вершина пластини) у поточній точці траєкторії. */
  tool = new THREE.Group();
  stockGroup = new THREE.Group(); pathGroup = new THREE.Group(); raf = 0; ro: ResizeObserver;
  lathe = new LatheStock(); mill = new MillStock();
  /** Оберти фрези на екрані (для канавок): вмикає App, коли йде відтворення зі шпинделем. */
  spin = false;
  /** Обмеження частоти оновлення меша заготовки під час плавної анімації (кадрів/с). */
  fps = 60;
  /** Поточна позиція вістря в координатах програми (X — як у IR). */
  pos = { x: 0, y: 0, z: 0 };
  private toolOffset = { x: 0, y: 0, z: 0 };
  private turnOpt: TurnStockOpt = DEFAULT_TURN; private millOpt: MillStockOpt = DEFAULT_MILL; private quality: MeshQuality = "mid"; private meshCustom = 640;
  private view: ViewOpt = DEFAULT_VIEW; private optKey = ""; private lastW = 0; private lastH = 0; private lastDpr = 0;
  private opsRef: IR[] | null = null; private lastMode: Mode = "mill"; private lastN = -1; private lastFrac = 0; private lastUp = 0; private lastMillFrac = -1;
  private millGroup: THREE.Group | null = null; private uploadedVer = -1;
  private latheVer = -1; private latheKey = "";
  /** Площина відсікання фрезерної заготовки (спільна для всіх матеріалів — зсув повзунка не перебудовує меш). */
  private clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
  private capGroup: THREE.Group | null = null; private millBodyKey = ""; private millCapKey = ""; private millLevels: ReturnType<MillStock["getSliceLevels"]> = []; private millLevelsVer = -1;
  private fly: { tFrom: THREE.Vector3; tTo: THREE.Vector3; u0: THREE.Vector3; q: THREE.Quaternion; L0: number; L1: number; t0: number } | null = null;
  // траєкторії: усі ходи будуються один раз, а «виконана частина» — це лише drawRange (швидка перемотка)
  private pathOps: IR[] | null = null; private pathMode: Mode = "mill"; private feed: THREE.LineSegments | null = null; private rapid: THREE.LineSegments | null = null;
  private partialLine: THREE.Line; private feedEnd = new Uint32Array(1); private rapidEnd = new Uint32Array(1); private endPos = new Float32Array(3);
  // інструмент
  private millTool: THREE.Group | null = null; private millKey = ""; private spinner: THREE.Object3D | null = null;
  private turnTools: { od: THREE.Group; id: THREE.Group } | null = null;
  private crashGroup = new THREE.Group();
  private threadGroup = new THREE.Group();
  private effects = new CuttingEffectsSystem();
  private fixtures = new FixtureSystem();
  private fixtureCrashOps: number[] = [];
  private manualCoolant = false;
  private manualTailIn = false;
  private activeCoolant = false;
  private activeTsc = false;
  private activeTailIn = false;
  private crashPoints: { line: number; pt: THREE.Vector3 }[] = [];
  private threadUpTo = -1;
  private threadOps: IR[] | null = null;
  private threadMode: Mode | null = null;
  private pathSegs: { opIdx: number; line: number; t0: number; t1: number; ax: number; ay: number; az: number; bx: number; by: number; bz: number }[] = [];
  private pickedSegLine: THREE.Line | null = null;

  constructor(public el: HTMLElement) {
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2)); this.r.localClippingEnabled = true; el.appendChild(this.r.domElement);
    this.cam.position.set(80, -120, 100); this.cam.up.set(0, 0, 1);
    this.ctl = new OrbitControls(this.cam, this.r.domElement); this.ctl.enableDamping = true;
    this.ctl.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.ctl.addEventListener("start", () => { this.fly = null; });                         // користувач узяв камеру — переліт скасовується
    this.scene.background = new THREE.Color(0x0f172a);
    const grid = new THREE.GridHelper(400, 40, 0x475569, 0x1e293b); grid.rotation.x = Math.PI / 2;
    const dl = new THREE.DirectionalLight(0xffffff, 1.1); dl.position.set(100, -150, 200);
    const dl2 = new THREE.DirectionalLight(0x93c5fd, 0.4); dl2.position.set(-120, 100, -50);
    const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_PARTIAL * 3), 3)); pg.setDrawRange(0, 0);
    this.partialLine = new THREE.Line(pg, new THREE.LineBasicMaterial({ color: 0xffffff })); this.partialLine.frustumCulled = false; this.partialLine.visible = false;
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.55), dl, dl2, grid, new THREE.AxesHelper(40), this.stockGroup, this.fixtures.group, this.pathGroup, this.partialLine, this.tool, this.crashGroup, this.threadGroup, this.effects.group);
    this.r.domElement.style.display = "block";
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(el); this.resize();
    let prev = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
      if (this.spin && this.spinner && this.millTool?.visible) this.spinner.rotation.y -= dt * SPIN_RATE;
      this.fixtures.stepSpin(dt, this.spin, this.lastMode);
      const isCuttingNow = this.spin && (this.lastMode === "turn" ? this.lathe.didCut : this.mill.didCut);
      const tipWorld = new THREE.Vector3().copy(this.tool.position).add(new THREE.Vector3(
        this.lastMode === "turn" ? this.toolOffset.z : this.toolOffset.x,
        this.lastMode === "turn" ? this.toolOffset.x : this.toolOffset.y,
        this.lastMode === "turn" ? 0 : this.toolOffset.z
      ));
      this.effects.update(dt, tipWorld, this.lastMode, isCuttingNow, this.activeCoolant || this.manualCoolant, this.activeTsc);
      this.stepFly(now); this.ctl.update(); this.r.render(this.scene, this.cam); this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  resize() {
    const w = Math.max(1, Math.floor(this.el.clientWidth)), h = Math.max(1, Math.floor(this.el.clientHeight)), dpr = Math.min(devicePixelRatio, 2);
    if (w === this.lastW && h === this.lastH && dpr === this.lastDpr) return;          // setSize скидає буфер кадру — без зайвих викликів
    this.lastW = w; this.lastH = h; this.lastDpr = dpr;
    this.r.setPixelRatio(dpr);
    this.r.setSize(w, h, false); // розмір у CSS задає .sim-host canvas (100% x 100%), тут лише буфер
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }

  /** Параметри заготовки. Зміна будь-якого параметра скидає симуляцію зйому до початкового стану. */
  setStock(turn: TurnStockOpt, mill: MillStockOpt, quality: MeshQuality = "mid", meshCustom = 640) {
    const key = JSON.stringify([turn, mill, quality, meshCustom]);
    if (key === this.optKey) return;
    this.optKey = key; this.turnOpt = turn; this.millOpt = mill; this.quality = quality; this.meshCustom = meshCustom;
    this.opsRef = null;                        // примусове перестворення при наступному draw()
  }
  /** Режим відображення заготовки. Симуляцію зйому НЕ скидає: міняється лише вигляд (меш перебудовується при наступному draw()). */
  setView(v: ViewOpt) { this.view = v; this.stockGroup.visible = v.mode !== "paths"; }
  setMachineState(coolant: boolean, tailIn: boolean) {
    this.manualCoolant = coolant;
    this.manualTailIn = tailIn;
  }

  // ───────── камера ─────────
  /** Габарит заготовки в сцені: центр і радіус описаної сфери. */
  private bounds() {
    const b = stockBox(this.lastMode, this.turnOpt, this.millOpt), c = new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
    return { c, r: Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2 };
  }
  /** Плавний переліт камери до стандартного ракурсу з автоматичним підбором відстані (заготовка завжди повністю в кадрі). */
  flyTo(p: CamPreset, animate = true) {
    const { c, r } = this.bounds(), dir = new THREE.Vector3(...CAM_DIRS[p]).normalize(), dist = fitDistance(r, this.cam.fov, this.cam.aspect);
    const tFrom = this.ctl.target.clone(), d0 = this.cam.position.clone().sub(tFrom), L0 = d0.length() || dist, u0 = d0.divideScalar(L0);
    if (!animate) { this.fly = null; this.ctl.target.copy(c); this.cam.position.copy(c).addScaledVector(dir, dist); this.cam.lookAt(c); return; }
    this.fly = { tFrom, tTo: c, u0, q: new THREE.Quaternion().setFromUnitVectors(u0, dir), L0, L1: dist, t0: performance.now() };
  }
  private stepFly(now: number) {
    const f = this.fly; if (!f) return;
    const k = Math.min(1, (now - f.t0) / FLY_MS), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;   // easeInOutCubic
    this.ctl.target.lerpVectors(f.tFrom, f.tTo, e);
    const dir = f.u0.clone().applyQuaternion(new THREE.Quaternion().slerp(f.q, e));                              // сферична інтерполяція напрямку — камера облітає деталь, а не проходить крізь неї
    this.cam.position.copy(this.ctl.target).addScaledVector(dir, f.L0 + (f.L1 - f.L0) * e);
    if (k >= 1) this.fly = null;
  }
  /** Рядки програми, де кінчик різця/фрези заходить у матеріал на швидкому ході або в патрон */
  crashLines(): number[] {
    if (!this.opsRef) return [];
    const baseSrc = this.lastMode === "turn" ? this.lathe.crashOps : this.mill.crashOps;
    const src = [...baseSrc, ...this.fixtureCrashOps];
    return [...new Set(src.map(k => this.opsRef![k]?.line).filter((x): x is number => x !== undefined))].sort((a, b) => a - b);
  }

  /** Плавний підліт камери до місця зіткнення у вказаному рядку G-коду */
  focusLine(line: number) {
    const hit = this.crashPoints.find(c => c.line === line);
    if (!hit) return;
    const tFrom = this.ctl.target.clone();
    const d0 = this.cam.position.clone().sub(tFrom);
    const L0 = d0.length() || 60;
    const u0 = d0.clone().normalize();
    const dir = u0.lengthSq() > 1e-6 ? u0 : new THREE.Vector3(0.6, -0.6, 0.5).normalize();
    const L1 = Math.max(38, Math.min(L0, this.bounds().r * 0.75));
    this.fly = { tFrom, tTo: hit.pt.clone(), u0: dir, q: new THREE.Quaternion(), L0, L1, t0: performance.now() };
  }

  private rebuildCrashMarkers() {
    this.crashGroup.children.slice().forEach(disposeObj);
    this.crashGroup.clear();
    this.crashPoints = [];
    if (!this.opsRef) return;
    const src = [...(this.lastMode === "turn" ? this.lathe.crashOps : this.mill.crashOps), ...this.fixtureCrashOps];
    if (!src.length) return;
    const lineMat = new THREE.LineBasicMaterial({ color: 0xff2a2a, depthTest: false, transparent: true, opacity: 0.95 });
    const seen = new Set<string>();
    for (const k of src) {
      const op = this.opsRef[k];
      if (!op || !isMotion(op)) continue;
      const mx = (op.from.x + op.to.x) / 2, my = (op.from.y + op.to.y) / 2, mz = (op.from.z + op.to.z) / 2;
      const [sx, sy, sz] = this.mapPt({ x: mx, y: my, z: mz }, this.lastMode);
      const key = `${op.line}:${sx.toFixed(1)}:${sy.toFixed(1)}:${sz.toFixed(1)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      this.crashPoints.push({ line: op.line, pt: new THREE.Vector3(sx, sy, sz) });
      const s = 3.2;
      const pts: number[] = [
        sx - s, sy - s, sz - s, sx + s, sy + s, sz + s,
        sx - s, sy + s, sz - s, sx + s, sy - s, sz + s,
        sx - s, sy - s, sz + s, sx + s, sy + s, sz - s,
        sx - s, sy + s, sz + s, sx + s, sy - s, sz - s,
      ];
      for (let i = 0; i < 24; i++) {
        const a0 = (2 * Math.PI * i) / 24, a1 = (2 * Math.PI * (i + 1)) / 24;
        if (this.lastMode === "turn") {
          pts.push(sx, sy + s * 1.2 * Math.cos(a0), sz + s * 1.2 * Math.sin(a0), sx, sy + s * 1.2 * Math.cos(a1), sz + s * 1.2 * Math.sin(a1));
        } else {
          pts.push(sx + s * 1.2 * Math.cos(a0), sy + s * 1.2 * Math.sin(a0), sz, sx + s * 1.2 * Math.cos(a1), sy + s * 1.2 * Math.sin(a1), sz);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      const mesh = new THREE.LineSegments(g, lineMat);
      mesh.renderOrder = 999;
      this.crashGroup.add(mesh);
    }
  }

  private rebuildThreads(ops: IR[], upTo: number, mode: Mode) {
    if (this.threadOps === ops && this.threadMode === mode && this.threadUpTo === upTo) return;
    this.threadOps = ops; this.threadMode = mode; this.threadUpTo = upTo;
    this.threadGroup.children.slice().forEach(disposeObj);
    this.threadGroup.clear();
    const crestPts: number[] = [];
    const rootPts: number[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < upTo && i < ops.length; i++) {
      const o = ops[i];
      if (o.t !== "Linear" || !o.thread) continue;
      const step = Math.max(0.7, Math.min(2.2, o.thread.pitch));
      if (o.thread.kind === "mill" && mode === "mill") {
        const key = `m:${o.to.x.toFixed(2)}:${o.to.y.toFixed(2)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const rCrest = Math.max(0.5, this.millOpt.R - 0.16);
        const rRoot = Math.max(0.45, this.millOpt.R - 0.06);
        const zTop = Math.min(0, Math.max(o.from.z, o.to.z));
        const zBot = Math.max(-this.millOpt.T, Math.min(o.from.z, o.to.z));
        for (let z = zTop - step * 0.4; z >= zBot + 0.15; z -= step) {
          for (let k = 0; k < 36; k++) {
            const a0 = (2 * Math.PI * k) / 36, a1 = (2 * Math.PI * (k + 1)) / 36;
            const z0 = z - (step * 0.5 * k) / 36, z1 = z - (step * 0.5 * (k + 1)) / 36;
            crestPts.push(o.to.x + rCrest * Math.cos(a0), o.to.y + rCrest * Math.sin(a0), z0, o.to.x + rCrest * Math.cos(a1), o.to.y + rCrest * Math.sin(a1), z1);
            rootPts.push(o.to.x + rRoot * Math.cos(a0), o.to.y + rRoot * Math.sin(a0), z0 - step * 0.25, o.to.x + rRoot * Math.cos(a1), o.to.y + rRoot * Math.sin(a1), z1 - step * 0.25);
          }
        }
      } else if (o.thread.kind === "turn" && mode === "turn") {
        const z0 = Math.min(o.from.z, o.to.z), z1 = Math.max(o.from.z, o.to.z);
        const key = `t:${z0.toFixed(1)}:${z1.toFixed(1)}`;
        // беремо найглибший (останній) прохід різьби на цій ділянці
        const rBase = Math.abs(o.to.x);
        const rCrest = rBase + 0.22;
        const rRoot = rBase + 0.05;
        if (seen.has(key)) {
          crestPts.length = 0;
          rootPts.length = 0;
        }
        seen.add(key);
        for (let z = z0 + step * 0.3; z <= z1 - 0.15; z += step) {
          for (let k = 0; k < 40; k++) {
            const a0 = (2 * Math.PI * k) / 40, a1 = (2 * Math.PI * (k + 1)) / 40;
            const zz0 = z + (step * 0.5 * k) / 40, zz1 = z + (step * 0.5 * (k + 1)) / 40;
            crestPts.push(zz0, rCrest * Math.cos(a0), rCrest * Math.sin(a0), zz1, rCrest * Math.cos(a1), rCrest * Math.sin(a1));
            rootPts.push(zz0 + step * 0.25, rRoot * Math.cos(a0), rRoot * Math.sin(a0), zz1 + step * 0.25, rRoot * Math.cos(a1), rRoot * Math.sin(a1));
          }
        }
      }
    }
    if (crestPts.length) {
      const g1 = new THREE.BufferGeometry();
      g1.setAttribute("position", new THREE.Float32BufferAttribute(crestPts, 3));
      const m1 = new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.95 });
      const l1 = new THREE.LineSegments(g1, m1);
      l1.renderOrder = 50;
      this.threadGroup.add(l1);
    }
    if (rootPts.length) {
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute("position", new THREE.Float32BufferAttribute(rootPts, 3));
      const m2 = new THREE.LineBasicMaterial({ color: 0xb45309, transparent: true, opacity: 0.85 });
      const l2 = new THREE.LineSegments(g2, m2);
      l2.renderOrder = 49;
      this.threadGroup.add(l2);
    }
  }

  /** Малює стан: виконано `upTo` ходів + частка `frac` ходу з номером upTo (плавна анімація). `live` — кадр відтворення (меш заготовки оновлюється не частіше за `fps`). */
  draw(ops: IR[], upTo: number, mode: Mode, frac = 0, live = false) {
    if (this.pathOps !== ops || this.pathMode !== mode) this.buildPaths(ops, mode);
    const n = Math.min(Math.max(0, upTo), ops.length), op = n < ops.length ? ops[n] : undefined;
    const part = frac > 1e-9 && op && isMotion(op) ? op : null;
    this.feed!.geometry.setDrawRange(0, this.feedEnd[n]); this.rapid!.geometry.setDrawRange(0, this.rapidEnd[n]);
    let sx = this.endPos[n * 3], sy = this.endPos[n * 3 + 1], sz = this.endPos[n * 3 + 2];
    if (part) {
      const pts = this.partialPoints(part, frac, mode), pa = this.partialLine.geometry.attributes.position as THREE.BufferAttribute;
      pts.forEach((p, i) => pa.setXYZ(i, p[0], p[1], p[2])); pa.needsUpdate = true; this.partialLine.geometry.setDrawRange(0, pts.length);
      (this.partialLine.material as THREE.LineBasicMaterial).color.setHex(part.t === "Rapid" ? 0xef4444 : COLORS[part.tool % COLORS.length]); this.partialLine.visible = true;
      [sx, sy, sz] = pts[pts.length - 1];
    } else this.partialLine.visible = false;
    this.tool.position.set(sx, sy, sz);
    this.pos = mode === "turn" ? { x: sy, y: 0, z: sx } : { x: sx, y: sy, z: sz };
    let cOn = false, tscOn = false, tOn = false;
    for (let i = 0; i < n && i < ops.length; i++) {
      const x = ops[i];
      if (x.t === "Coolant") { cOn = x.on; tscOn = !!x.tsc; }
      if (x.t === "Tailstock") { tOn = x.on; }
    }
    this.activeCoolant = cOn;
    this.activeTsc = tscOn;
    this.activeTailIn = tOn || this.manualTailIn;

    const curOp = ops[part ? n : Math.max(0, n - 1)];
    this.showTool(mode, curOp);
    this.updateStock(ops, n, mode, part ? frac : 0, live);

    this.fixtures.rebuild(mode, this.turnOpt, this.millOpt, this.activeTailIn, this.view.mode !== "paths");
    const tipScene = new THREE.Vector3(
      sx + (mode === "turn" ? this.toolOffset.z : this.toolOffset.x),
      sy + (mode === "turn" ? this.toolOffset.x : this.toolOffset.y),
      sz + (mode === "turn" ? 0 : this.toolOffset.z)
    );
    const fixHit = this.fixtures.checkCollision(mode, tipScene, this.millOpt.R, this.isInternal(curOp));
    if (fixHit && curOp) {
      const opIdx = part ? n : Math.max(0, n - 1);
      if (!this.fixtureCrashOps.includes(opIdx)) this.fixtureCrashOps.push(opIdx);
    }

    this.rebuildCrashMarkers();
    this.rebuildThreads(ops, n, mode);
  }

  // ───────── траєкторії ─────────
  private mapPt(v: { x: number; y: number; z: number }, mode: Mode): [number, number, number] { return mode === "turn" ? [v.z, v.x, 0] : [v.x, v.y, v.z]; }
  private partialPoints(o: Extract<IR, { t: "Rapid" | "Linear" | "Arc" }>, frac: number, mode: Mode): [number, number, number][] {
    if (o.t !== "Arc") return [this.mapPt(o.from, mode), this.mapPt(opAt(o, frac, mode), mode)];
    const pre = opPrefix(o, frac, mode);
    if (pre.t !== "Arc") return [this.mapPt(o.from, mode), this.mapPt(opAt(o, frac, mode), mode)];
    const nseg = Math.min(MAX_PARTIAL - 2, Math.max(2, Math.ceil(arcSegments(o, mode, 0.5) * frac)));
    return arcPoints(pre, mode, nseg).map(p => this.mapPt(p, mode));
  }
  private clearPaths() { this.pathGroup.children.slice().forEach(disposeObj); this.pathGroup.clear(); this.feed = this.rapid = null; this.pickedSegLine = null; this.pathSegs = []; }
  private buildPaths(ops: IR[], mode: Mode) {
    this.clearPaths(); this.pathOps = ops; this.pathMode = mode;
    const fp: number[] = [], fc: number[] = [], rp: number[] = [], n = ops.length, col = new THREE.Color();
    this.feedEnd = new Uint32Array(n + 1); this.rapidEnd = new Uint32Array(n + 1); this.endPos = new Float32Array((n + 1) * 3);
    let last: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const o = ops[i];
      if (isMotion(o)) {
        const pts = (o.t === "Arc" ? arcPoints(o, mode, Math.min(160, arcSegments(o, mode, 0.5))) : [o.from, o.to]).map(p => this.mapPt(p, mode));
        const tgt = o.t === "Rapid" ? rp : fp; if (o.t !== "Rapid") col.setHex(COLORS[o.tool % COLORS.length]);
        const segCount = Math.max(1, pts.length - 1);
        for (let j = 0; j + 1 < pts.length; j++) {
          tgt.push(...pts[j], ...pts[j + 1]);
          if (o.t !== "Rapid") fc.push(col.r, col.g, col.b, col.r, col.g, col.b);
          this.pathSegs.push({
            opIdx: i, line: o.line, t0: j / segCount, t1: (j + 1) / segCount,
            ax: pts[j][0], ay: pts[j][1], az: pts[j][2],
            bx: pts[j + 1][0], by: pts[j + 1][1], bz: pts[j + 1][2],
          });
        }
        last = pts[pts.length - 1];
      }
      this.feedEnd[i + 1] = fp.length / 3; this.rapidEnd[i + 1] = rp.length / 3; this.endPos.set(last, (i + 1) * 3);
    }
    const fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3)); fg.setAttribute("color", new THREE.Float32BufferAttribute(fc, 3));
    const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.Float32BufferAttribute(rp, 3));
    this.feed = new THREE.LineSegments(fg, new THREE.LineBasicMaterial({ vertexColors: true })); this.feed.frustumCulled = false;
    this.rapid = new THREE.LineSegments(rg, new THREE.LineDashedMaterial({ color: 0xef4444, dashSize: 2, gapSize: 2 })); this.rapid.computeLineDistances(); this.rapid.frustumCulled = false;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_PARTIAL * 3), 3));
    pg.setDrawRange(0, 0);
    this.pickedSegLine = new THREE.Line(pg, new THREE.LineBasicMaterial({ color: 0x38bdf8, depthTest: false, transparent: true, opacity: 0.95 }));
    this.pickedSegLine.frustumCulled = false;
    this.pickedSegLine.renderOrder = 950;
    this.pickedSegLine.visible = false;
    this.pathGroup.add(this.feed, this.rapid, this.pickedSegLine);
  }

  /** Вибір відрізка або дуги 3D-траєкторії кліком миші -> повертає індекс операції, частку [0..1] та номер рядка G-коду */
  pickTrajectory(clientX: number, clientY: number, maxOpIdx: number): { opIdx: number; frac: number; line: number } | null {
    if (!this.pathOps || !this.pathSegs.length) return null;
    const rect = this.r.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.cam);

    const clipActive = this.lastMode === "mill" && this.view.mode === "section";
    const segStart = new THREE.Vector3();
    const segEnd = new THREE.Vector3();
    const closestRay = new THREE.Vector3();
    const closestSeg = new THREE.Vector3();

    let best: { seg: { opIdx: number; line: number; t0: number; t1: number; ax: number; ay: number; az: number; bx: number; by: number; bz: number }; segT: number; score: number } | null = null;
    for (const seg of this.pathSegs) {
      if (seg.opIdx > maxOpIdx) continue;
      segStart.set(seg.ax, seg.ay, seg.az);
      segEnd.set(seg.bx, seg.by, seg.bz);
      if (clipActive && this.clipPlane.distanceToPoint(segStart) < -1e-4 && this.clipPlane.distanceToPoint(segEnd) < -1e-4) continue;
      const distSq = this.raycaster.ray.distanceSqToSegment(segStart, segEnd, closestRay, closestSeg);
      const camDist = this.cam.position.distanceTo(closestSeg);
      const threshold = Math.max(1.4, camDist * 0.018);
      if (distSq > threshold * threshold) continue;
      const d = Math.sqrt(distSq);
      const score = d + camDist * 0.0015;
      if (!best || score < best.score) {
        const lenSq = segStart.distanceToSquared(segEnd);
        const segT = lenSq > 1e-9 ? Math.max(0, Math.min(1, closestSeg.clone().sub(segStart).dot(segEnd.clone().sub(segStart)) / lenSq)) : 1;
        best = { seg, segT, score };
      }
    }

    if (!best) {
      if (this.pickedSegLine) this.pickedSegLine.visible = false;
      return null;
    }

    const op = this.pathOps[best.seg.opIdx];
    if (op && isMotion(op) && this.pickedSegLine) {
      const pts = (op.t === "Arc" ? arcPoints(op, this.lastMode, Math.min(MAX_PARTIAL - 2, Math.max(2, arcSegments(op, this.lastMode, 0.5)))) : [op.from, op.to]).map(p => this.mapPt(p, this.lastMode));
      const pa = this.pickedSegLine.geometry.attributes.position as THREE.BufferAttribute;
      pts.forEach((p, i) => pa.setXYZ(i, p[0], p[1], p[2]));
      pa.needsUpdate = true;
      this.pickedSegLine.geometry.setDrawRange(0, pts.length);
      this.pickedSegLine.visible = true;
    }

    const frac = Math.max(0.01, Math.min(1, best.seg.t0 + (best.seg.t1 - best.seg.t0) * best.segT));
    return { opIdx: best.seg.opIdx, frac, line: best.seg.line };
  }

  // ───────── інструмент ─────────
  private isInternal(o?: IR): boolean {
    if (!o) return false;
    const side = this.turnOpt.tools?.[o.tool] ?? this.turnOpt.tool;       // така ж логіка, що й у LatheStock: явно → підказка циклу → зовнішній
    return side ? side === "ID" : !!o.inside;
  }
  private showTool(mode: Mode, o?: IR) {
    if (mode === "mill") {
      this.ensureMillTool(); this.millTool!.visible = true;
      if (this.turnTools) this.turnTools.od.visible = this.turnTools.id.visible = false;
    } else {
      if (!this.turnTools) { this.turnTools = { od: this.buildTurnTool(false), id: this.buildTurnTool(true) }; this.tool.add(this.turnTools.od, this.turnTools.id); }
      const internal = this.isInternal(o);
      this.turnTools.od.visible = !internal; this.turnTools.id.visible = internal;
      if (this.millTool) this.millTool.visible = false;
    }
  }
  /** Кінцева фреза: діаметр 2R (R із налаштувань заготовки), ріжуча частина з гвинтовими канавками, хвостовик, цанга, оправка, шпиндель. Вісь — +Z, вістря — початок. */
  private ensureMillTool() {
    const R = this.millOpt.R, key = String(R);
    if (this.millTool && key === this.millKey) return;
    if (this.millTool) { this.tool.remove(this.millTool); disposeTree(this.millTool); }
    const d = millToolDims(R), g = new THREE.Group(), inner = new THREE.Group(), spin = new THREE.Group();
    inner.rotation.x = Math.PI / 2; inner.add(spin); g.add(inner);                           // локальна вісь Y -> +Z сцени
    const mat = (color: number, metalness: number, roughness: number) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
    const cyl = (r0: number, r1: number, h: number, y: number, m: THREE.Material) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, 48), m); c.position.y = y; spin.add(c); return c; };   // (низ, верх, висота, центр)
    cyl(d.R, d.R, d.cutLen, d.cutLen / 2, mat(0x7c8aa0, 0.8, 0.3));                         // ріжуча частина
    for (let k = 0; k < d.flutes; k++) {                                                    // гвинтові канавки
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 40; i++) { const y = d.cutLen * i / 40, a = 2 * Math.PI * k / d.flutes + y * Math.tan(d.helixDeg * Math.PI / 180) / d.R; pts.push(new THREE.Vector3(d.R * 0.97 * Math.cos(a), y, d.R * 0.97 * Math.sin(a))); }
      spin.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, Math.max(d.R * 0.16, 0.1), 6, false), mat(0x0f172a, 0.2, 0.9)));
    }
    const face = new THREE.Mesh(new THREE.CircleGeometry(d.R, 48), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.25, side: THREE.DoubleSide }));
    face.rotation.x = Math.PI / 2; face.position.y = 0.02; spin.add(face);                    // плоский торець, дивиться вниз
    let y = d.cutLen;
    cyl(d.shankR, d.shankR, d.shankLen, y + d.shankLen / 2, mat(0xe2e8f0, 0.85, 0.2)); y += d.shankLen;                        // хвостовик
    cyl(d.shankR + 0.8, d.nutR, d.nutLen, y + d.nutLen / 2, mat(0x475569, 0.6, 0.45)); y += d.nutLen;                          // цанга-гайка (конус)
    cyl(d.bodyR, d.bodyR, d.bodyLen, y + d.bodyLen / 2, mat(0x334155, 0.5, 0.5)); y += d.bodyLen;                              // оправка
    cyl(d.spindleR, d.spindleR, d.spindleLen, y + d.spindleLen / 2, mat(0x1e293b, 0.5, 0.5));                                  // шпиндель
    this.tool.add(g); this.millTool = g; this.millKey = key; this.spinner = spin;
  }
  /** Токарний різець: державка/борштанга (брусок) + ромбічна пластина 80° (CNMG/DCMT) зверху; вістря — початок координат (X, Z програми).
   *  Зовнішнє точіння: державка над вістрям; розточування: борштанга під вістрям, у отворі. */
  private buildTurnTool(internal: boolean): THREE.Group {
    const g = new THREE.Group(), h = turnHolder(internal), pts = insertOutline(internal);
    const box = (b: Box, color: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.z1 - b.z0, b.r1 - b.r0, b.t1 - b.t0), new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.5 }));
      m.position.set((b.z0 + b.z1) / 2, (b.r0 + b.r1) / 2, (b.t0 + b.t1) / 2); return m;
    };
    g.add(box(h.post, 0x334155), box(h.bar, internal ? 0x64748b : 0x475569));
    const shape = new THREE.Shape(); shape.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: INSERT.thick, bevelEnabled: false });            // z ∈ [0, товщина] — лежить на бруску
    g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xd4a017, metalness: 0.65, roughness: 0.3 })),
      new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x1e293b })));
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.4, 24), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
    screw.rotation.x = Math.PI / 2; screw.position.set((pts[0][0] + pts[2][0]) / 2, (pts[0][1] + pts[2][1]) / 2, INSERT.thick + 0.2); g.add(screw);
    g.add(new THREE.Mesh(new THREE.SphereGeometry(h.tipMarker, 12, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 })));   // точка вістря
    return g;
  }

  // ───────── заготовка ─────────
  private clearStock() {
    this.stockGroup.children.slice().forEach(disposeTree);
    this.stockGroup.clear();
    this.millGroup = null; this.capGroup = null;
    this.latheVer = -1; this.millBodyKey = this.millCapKey = ""; this.millLevelsVer = -1;
  }
  /** Мікрокроки зйому: дуги діляться хордою ≤ 1.0 мм (фрезер) / 0.3 мм (токарка) */
  private arcMill = (o: Extract<IR, { t: "Arc" }>) => arcPoints(o, "mill", arcSegments(o, "mill", 3.0));
  private arcTurn = (o: Extract<IR, { t: "Arc" }>) => arcPoints(o, "turn", arcSegments(o, "turn", 0.3));
  private due(live: boolean): boolean {
    const now = performance.now();
    const targetFps = live ? Math.min(this.fps, 15) : this.fps;
    if (live && now - this.lastUp < 1000 / targetFps - 2) return false;     // кадр анімації: меш — не частіше за fps (дані заготовки накопичуються й так)
    this.lastUp = now; return true;
  }

  private updateStock(ops: IR[], n: number, mode: Mode, frac: number, live: boolean) {
    this.lastMode = mode;
    const fresh = this.opsRef !== ops;
    const regress = !fresh && n === this.lastN && frac < this.lastFrac - 1e-9;     // частковий хід «відмотали» — старий частковий зйом треба скасувати
    if (fresh || regress) {
      this.opsRef = ops;
      this.lastMillFrac = -1;
      if (fresh) this.fixtureCrashOps = [];
      if (mode === "turn") this.lathe.reset(this.turnOpt); else this.mill.reset(this.millOpt, meshSizeFor(this.quality, this.meshCustom));
      if (fresh) { this.clearStock(); if (mode === "mill") this.initMill(); }
    }
    const o = ops[n];
    if (mode === "turn") {
      this.lathe.apply(ops, n, this.arcTurn);
      if (frac > 0 && o && isMotion(o)) this.lathe.applyPartial(opPrefix(o, frac, "turn"), n, this.arcTurn);
      this.updateLathe(live);
    } else {
      this.mill.apply(ops, n, this.arcMill);
      if (frac > 0 && o && isMotion(o)) {
        if (!live || Math.abs(frac - this.lastMillFrac) >= 0.15 || frac >= 0.999) {
          this.mill.applyPartial(opPrefix(o, frac, "mill"), n, this.arcMill);
          this.lastMillFrac = frac;
        }
      } else {
        this.lastMillFrac = -1;
      }
      this.updateMill(live);
    }
    this.lastN = n; this.lastFrac = frac;
  }

  /** Матеріал заготовки за режимом: рентген — напівпрозорий (XRAY_OPACITY, без запису глибини), каркас — wireframe, розріз фрезера — з площиною відсікання. */
  private stockMat(color: THREE.ColorRepresentation, metalness: number, roughness: number, side: THREE.Side = THREE.FrontSide, clip = false): THREE.Material {
    const mode = this.view.mode;
    if (mode === "wire") return new THREE.MeshBasicMaterial({ color: WIRE, wireframe: true });
    const m = new THREE.MeshStandardMaterial({ color, metalness, roughness, side });
    if (mode === "xray") { m.transparent = true; m.opacity = XRAY_OPACITY; m.depthWrite = false; m.side = THREE.DoubleSide; }
    if (clip && mode === "section") m.clippingPlanes = [this.clipPlane];
    return m;
  }
  /** Контрастна заливка площини зрізу (зсунута назад у буфері глибини, щоб лінії траєкторій на ній не мерехтіли). */
  private capMat() { return new THREE.MeshStandardMaterial({ color: CAP_FILL, emissive: 0x6b3d00, metalness: 0.1, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); }
  /** Токарна: тіло обертання (власний latheMesh) — цільне / з вирізом 90°|180° (з заливкою й контуром площин зрізу) / рентген / каркас + патрон. Перебудовується лише коли змінився зйом чи вигляд. */
  private updateLathe(live: boolean) {
    if (this.view.mode === "paths") return;                                          // заготовка прихована — меш не будуємо (зйом усе одно рахується)
    const key = this.view.mode + ":" + (this.view.colorBy ?? "tool") + (this.view.mode === "section" ? this.view.turnCut : "");
    if (this.latheVer === this.lathe.ver && this.latheKey === key) return;
    if (!this.due(live)) return;
    this.buildLathe(); this.latheVer = this.lathe.ver; this.latheKey = key;
  }
  private buildLathe() {
    this.clearStock();
    const o = this.lathe.opt;
    const pts = this.lathe.outline().map(q => new THREE.Vector2(Math.max(q.r, 0), q.z));   // y = z (вісь шпинделя)
    // власна побудова тіла обертання: 128 сегментів (96 для розрізу 270°), нормалі за профілем, гострі ребра на уступах/фасках
    const phi = lathePhi(this.view), segs = phi.len < Math.PI * 2 - 1e-6 ? Math.max(48, Math.round(LATHE_SEGS * phi.len / (Math.PI * 2))) : LATHE_SEGS;
    const colorMode = this.view.colorBy ?? "tool";
    const lm = latheMesh(this.lathe.outline(), segs, phi.start, phi.len, 30, colorMode);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(lm.pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(lm.nor, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(lm.col, 3));
    geo.setIndex(new THREE.BufferAttribute(lm.idx, 1)); geo.computeBoundingSphere();
    const mat = this.stockMat(0xffffff, 0.45, 0.4, THREE.DoubleSide);
    if (mat instanceof THREE.MeshStandardMaterial) mat.vertexColors = true;
    const body = new THREE.Mesh(geo, mat);
    body.rotation.z = -Math.PI / 2;                                                         // вісь Y → вісь X сцени (X сцени = Z верстата)
    this.stockGroup.add(body);
    if (this.view.mode === "xray") {                                                        // крізь напівпрозору деталь видно зовнішній і внутрішній контури
      const line = (p: Pt[], sign: number) => new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(p.map(q => new THREE.Vector3(q.z, sign * q.r, 0.05))),
        new THREE.LineBasicMaterial({ color: 0xfbbf24 }));
      const outer = this.lathe.outer(), inner = this.lathe.inner();
      this.stockGroup.add(line(outer, 1), line(outer, -1));
      if (inner.length) this.stockGroup.add(line(inner, 1), line(inner, -1));
    }
    if (phi.caps.length) this.addLatheCaps(this.lathe.outline(), phi.caps);
    const rc = o.D / 2 * 1.6;
    const chuck = new THREE.Mesh(new THREE.CylinderGeometry(rc, rc, 40, 96), this.stockMat(0x334155, 0, 1, THREE.FrontSide));
    chuck.rotation.z = Math.PI / 2; chuck.position.set(o.Z - o.P - 20, 0, 0);
    this.stockGroup.add(chuck);
  }

  /** Грані зрізу тіла обертання: переріз (кільце ri…ro по всій довжині) у півплощині під кутом φ — заливка + білий контур. Точка (r, z) → сцена (z, −r·sinφ, r·cosφ). */
  private addLatheCaps(outline: Pt[], angles: number[]) {
    const ring = outline.slice(); const f = ring[0], l = ring[ring.length - 1]; if (ring.length > 1 && f.r === l.r && f.z === l.z) ring.pop();
    if (ring.length < 3) return;
    const sg = new THREE.ShapeGeometry(new THREE.Shape(ring.map(q => new THREE.Vector2(q.z, Math.max(q.r, 0))))), sp = sg.attributes.position;
    for (const a of angles) {
      const sn = Math.sin(a), cs = Math.cos(a), map = (z: number, r: number) => new THREE.Vector3(z, -r * sn, r * cs);
      const pos = new Float32Array(sp.count * 3); for (let i = 0; i < sp.count; i++) { const v = map(sp.getX(i), sp.getY(i)); pos.set([v.x, v.y, v.z], i * 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(sg.index!.clone()); g.computeVertexNormals();
      this.stockGroup.add(new THREE.Mesh(g, this.capMat()),
        new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ring.map(q => map(q.z, Math.max(q.r, 0)))), new THREE.LineBasicMaterial({ color: CAP_LINE })));
    }
    sg.dispose();
  }

  /** Фрезерна: векторна 3D-геометрія по рівнях Z (гладкі отвори та пази без піксельних сходинок) + контур бруска. */
  private initMill() {
    const o = this.mill.opt;
    this.uploadedVer = -1;

    const box = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(o.W, o.H, o.T)),
      new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55 })
    );
    box.position.set(o.OX + o.W / 2, o.OY + o.H / 2, -o.T / 2);

    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(o.W + 16, o.H + 16, 10),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.55 })
    );
    plate.position.set(o.OX + o.W / 2, o.OY + o.H / 2, -o.T - 5);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(plate.geometry),
      new THREE.LineBasicMaterial({ color: 0x1e293b })
    );
    edges.position.copy(plate.position);

    this.millGroup = new THREE.Group(); this.capGroup = new THREE.Group();
    this.stockGroup.add(this.millGroup, this.capGroup, plate, edges, box);
    this.rebuildMillMesh();
  }

  /** Шари матеріалу (полігональні булеві операції) — кешуються за версією зйому, тож зміна вигляду чи повзунка перерізу їх не перераховує. */
  private levels() {
    if (this.millLevelsVer !== this.mill.ver) { this.millLevels = this.mill.getSliceLevels(); this.millLevelsVer = this.mill.ver; }
    return this.millLevels;
  }
  private rebuildMillMesh() {
    if (!this.millGroup) return;
    this.millGroup.children.slice().forEach(disposeObj);
    this.millGroup.clear();
    this.rebuildMillCap();
    if (this.view.mode === "paths") return;

    const levels = this.levels();
    if (!levels.length) return;
    const T = Math.max(this.mill.opt.T, 1e-6);

    const polyToShapes = (mp: typeof levels[0]["material"]): THREE.Shape[] => {
      const shapes: THREE.Shape[] = [];
      for (const poly of mp) {
        if (!poly.length || poly[0].length < 3) continue;
        const outer = poly[0];
        const shape = new THREE.Shape();
        shape.moveTo(outer[0][0], outer[0][1]);
        for (let i = 1; i < outer.length; i++) shape.lineTo(outer[i][0], outer[i][1]);
        shape.closePath();

        for (let h = 1; h < poly.length; h++) {
          const holeRing = poly[h];
          if (holeRing.length < 3) continue;
          const hole = new THREE.Path();
          hole.moveTo(holeRing[0][0], holeRing[0][1]);
          for (let i = 1; i < holeRing.length; i++) hole.lineTo(holeRing[i][0], holeRing[i][1]);
          hole.closePath();
          shape.holes.push(hole);
        }
        shapes.push(shape);
      }
      return shapes;
    };

    const colorMode = this.view.colorBy ?? "tool";
    const colorAtZ = (z: number) => {
      const mix = Math.min(1, Math.max(0, -z / T));
      return new THREE.Color(
        MILL_TOP[0] + (MILL_DEEP[0] - MILL_TOP[0]) * mix * 0.65,
        MILL_TOP[1] + (MILL_DEEP[1] - MILL_TOP[1]) * mix * 0.65,
        MILL_TOP[2] + (MILL_DEEP[2] - MILL_TOP[2]) * mix * 0.65
      );
    };
    const paintColor = (tool: number, finish: boolean, z: number) => {
      if (colorMode === "metal") return colorAtZ(z);
      return new THREE.Color(surfaceHexFor(colorMode, tool, finish, true));
    };

    const makeCap = (mp: typeof levels[0]["material"], z: number, flipDown = false) => {
      const shapes = polyToShapes(mp);
      if (!shapes.length) return;
      const geo = new THREE.ShapeGeometry(shapes, 1);
      const mesh = new THREE.Mesh(
        geo,
        this.stockMat(colorAtZ(z), 0.35, 0.45, flipDown ? THREE.BackSide : THREE.FrontSide, true)
      );
      mesh.position.z = z;
      this.millGroup!.add(mesh);
    };

    // 1. Верхня грань заготовки (Z = 0)
    makeCap(levels[0].material, 0, false);

    // 2. Нижня грань заготовки (Z = -T)
    makeCap(levels[levels.length - 1].material, -T, true);

    // 3. Для кожного шару: тільки вертикальні стінки + горизонтальне дно уступів
    for (let idx = 0; idx < levels.length; idx++) {
      const lvl = levels[idx];
      const depth = lvl.zTop - lvl.zBot;
      if (depth <= 1e-5) continue;

      const wallPos: number[] = [];
      const wallNor: number[] = [];
      for (const poly of lvl.material) {
        for (const ring of poly) {
          for (let i = 0; i + 1 < ring.length; i++) {
            const [x0, y0] = ring[i], [x1, y1] = ring[i + 1];
            const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
            if (len < 1e-7) continue;
            const nx = dy / len, ny = -dx / len;
            wallPos.push(x0, y0, 0, x1, y1, 0, x1, y1, depth, x0, y0, 0, x1, y1, depth, x0, y0, depth);
            for (let v = 0; v < 6; v++) wallNor.push(nx, ny, 0);
          }
        }
      }
      if (!wallPos.length) continue;

      const wallGeo = new THREE.BufferGeometry();
      wallGeo.setAttribute("position", new THREE.Float32BufferAttribute(wallPos, 3));
      wallGeo.setAttribute("normal", new THREE.Float32BufferAttribute(wallNor, 3));

      const wallMesh = new THREE.Mesh(
        wallGeo,
        this.stockMat(colorAtZ((lvl.zTop + lvl.zBot) / 2), 0.35, 0.45, THREE.FrontSide, true)
      );
      wallMesh.position.z = lvl.zBot;
      this.millGroup.add(wallMesh);

      if (idx + 1 < levels.length) {
        const nextMat = levels[idx + 1].material;
        if (colorMode === "metal" || !lvl.paints.length) {
          makeCap(nextMat, lvl.zBot, false);
        } else {
          // Фарбуємо дно кожного уступу кольором інструмента / чистового проходу
          let unpainted = nextMat;
          for (const p of lvl.paints) {
            const patch = safeClip("intersection", nextMat, p.poly);
            if (!patch.length) continue;
            unpainted = safeClip("difference", unpainted, patch);
            const shapes = polyToShapes(patch);
            if (!shapes.length) continue;
            const geo = new THREE.ShapeGeometry(shapes, 1);
            const mesh = new THREE.Mesh(geo, this.stockMat(paintColor(p.tool, p.finish, lvl.zBot), 0.42, 0.38, THREE.FrontSide, true));
            mesh.position.z = lvl.zBot + 0.002;
            this.millGroup.add(mesh);
          }
          if (unpainted.length) makeCap(unpainted, lvl.zBot, false);
        }
      }
    }
  }

  private updateMill(live: boolean) {
    const m = this.mill, v = this.view;
    if (!this.millGroup || v.mode === "paths") return;
    const bodyKey = v.mode + ":" + (v.colorBy ?? "tool");
    if (this.uploadedVer === m.ver && this.millBodyKey === bodyKey) {
      if (this.millCapKey !== this.capKey()) this.rebuildMillCap();                  // лише повзунок/вісь перерізу: міняється площина й заливка, меш тіла лишається
      return;
    }
    if (!this.due(live)) return;
    this.uploadedVer = m.ver; this.millBodyKey = bodyKey;
    this.rebuildMillMesh();
  }
  private capKey() { return this.view.mode === "section" ? `${this.view.axis}${this.view.pos}` : "-"; }
  /** Інтерактивна площина перерізу фрезерної заготовки: відсікання (clipping plane) + заливка й контур перерізу по шарах + рамка площини. */
  private rebuildMillCap() {
    const g = this.capGroup; if (!g) return;
    g.children.slice().forEach(disposeTree); g.clear(); this.millCapKey = this.capKey();
    if (this.view.mode !== "section") return;
    const { axis, pos } = this.view, o = this.mill.opt, c = sectionCoord(o, axis, pos);
    this.clipPlane.normal.set(axis === "x" ? -1 : 0, axis === "y" ? 1 : 0, 0); this.clipPlane.constant = axis === "x" ? c : -c;   // x: лишається x ≤ c; y: лишається y ≥ c (видалена частина — з боку камери)
    const P = (a: number, z: number) => axis === "x" ? [c, a, z] : [a, c, z];
    const cap = millSection(this.levels(), axis, c), pos3: number[] = [], idx: number[] = [], ln: number[] = [];
    for (const r of cap.rects) { const n = pos3.length / 3; pos3.push(...P(r.a0, r.z0), ...P(r.a1, r.z0), ...P(r.a1, r.z1), ...P(r.a0, r.z1)); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
    for (const e of cap.edges) ln.push(...P(e.a0, e.z0), ...P(e.a1, e.z1));
    if (idx.length) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos3, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(ln, 3));
      g.add(new THREE.Mesh(geo, this.capMat()), new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: CAP_LINE })));
    }
    const a0 = axis === "x" ? o.OY : o.OX, a1 = a0 + (axis === "x" ? o.H : o.W), fr = [P(a0, 0), P(a1, 0), P(a1, -o.T), P(a0, -o.T)].flat();   // тонка рамка площини (видно, де проходить зріз, навіть крізь порожнини)
    g.add(new THREE.LineLoop(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(fr, 3)), new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.6 })));
  }


  // ── Розумна 3D-лінійка (Object Snap: центр отвору, кромка 360° + Shift 45°, кут, середина, поверхня) ──
  private rulerGroup = new THREE.Group();
  private hoverDot = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 16), new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false }));
  private holeRing = new THREE.LineLoop(
    new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(64 * 3), 3)),
    new THREE.LineBasicMaterial({ color: 0xf59e0b, depthTest: false })
  );
  private ptA = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 16), new THREE.MeshBasicMaterial({ color: 0x10b981, depthTest: false }));
  private ptB = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 16), new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false }));
  private rulerLine = new THREE.Line(
    new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3)),
    new THREE.LineBasicMaterial({ color: 0x38bdf8, depthTest: false })
  );
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private snapCacheVer = -1;
  private snapFeatures: Array<{ x: number; y: number; z: number; kind: "center" | "corner" | "mid"; dia?: number; depth?: number }> = [];
  private rulerA: { x: number; y: number; z: number; kind: "center" | "edge" | "corner" | "mid" | "surface"; dia?: number; depth?: number; angle?: number } | null = null;
  private rulerB: { x: number; y: number; z: number; kind: "center" | "edge" | "corner" | "mid" | "surface"; dia?: number; depth?: number; angle?: number } | null = null;

  private rebuildSnapFeatures() {
    if (this.snapCacheVer === this.millLevelsVer) return;
    this.snapCacheVer = this.millLevelsVer;
    this.snapFeatures = [];
    if (this.lastMode !== "mill" || !this.millLevels.length) return;

    const fitCircle = (pts: [number, number][]) => {
      const n = pts.length - 1;
      if (n < 8) return null;
      const [x1, y1] = pts[0], [x2, y2] = pts[Math.floor(n / 3)], [x3, y3] = pts[Math.floor((2 * n) / 3)];
      const d = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
      if (Math.abs(d) < 1e-5) return null;
      const ux = ((x1 * x1 + y1 * y1) * (y2 - y3) + (x2 * x2 + y2 * y2) * (y3 - y1) + (x3 * x3 + y3 * y3) * (y1 - y2)) / d;
      const uy = ((x1 * x1 + y1 * y1) * (x3 - x2) + (x2 * x2 + y2 * y2) * (x1 - x3) + (x3 * x3 + y3 * y3) * (x2 - x1)) / d;
      const r = Math.hypot(x1 - ux, y1 - uy);
      if (r < 0.25 || r > 500) return null;
      let maxErr = 0;
      for (let i = 0; i < n; i++) {
        const err = Math.abs(Math.hypot(pts[i][0] - ux, pts[i][1] - uy) - r);
        if (err > maxErr) maxErr = err;
      }
      return maxErr <= 0.08 ? { cx: ux, cy: uy, dia: 2 * r } : null;
    };

    for (const lvl of this.millLevels) {
      const depth = lvl.zTop - lvl.zBot;
      if (depth <= 1e-5) continue;
      for (const poly of lvl.material) {
        for (let rIdx = 0; rIdx < poly.length; rIdx++) {
          const ring = poly[rIdx];
          if (ring.length < 4) continue;
          const circle = rIdx > 0 ? fitCircle(ring) : null;
          if (circle) {
            for (const z of [lvl.zTop, lvl.zBot]) {
              this.snapFeatures.push({ x: circle.cx, y: circle.cy, z, kind: "center", dia: circle.dia, depth });
            }
            continue;
          }
          const n = ring.length - 1;
          for (let i = 0; i < n; i++) {
            const prev = ring[(i - 1 + n) % n], curr = ring[i], next = ring[(i + 1) % n];
            const v1x = curr[0] - prev[0], v1y = curr[1] - prev[1], l1 = Math.hypot(v1x, v1y);
            const v2x = next[0] - curr[0], v2y = next[1] - curr[1], l2 = Math.hypot(v2x, v2y);
            if (l1 > 1e-4 && l2 > 1e-4) {
              const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
              if (Math.acos(dot) > 0.42) {
                for (const z of [lvl.zTop, lvl.zBot]) {
                  this.snapFeatures.push({ x: curr[0], y: curr[1], z, kind: "corner" });
                }
              }
            }
            if (l2 > 1.5) {
              const mx = (curr[0] + next[0]) / 2, my = (curr[1] + next[1]) / 2;
              for (const z of [lvl.zTop, lvl.zBot]) {
                this.snapFeatures.push({ x: mx, y: my, z, kind: "mid" });
              }
            }
          }
        }
      }
    }
  }

  initRuler() {
    if (this.rulerGroup.parent) return;
    this.hoverDot.visible = this.holeRing.visible = this.ptA.visible = this.ptB.visible = this.rulerLine.visible = false;
    this.hoverDot.renderOrder = this.holeRing.renderOrder = this.ptA.renderOrder = this.ptB.renderOrder = this.rulerLine.renderOrder = 999;
    this.rulerGroup.add(this.hoverDot, this.holeRing, this.ptA, this.ptB, this.rulerLine);
    this.scene.add(this.rulerGroup);
  }

  pickSurface(clientX: number, clientY: number, shiftKey = false): { x: number; y: number; z: number; kind: "center" | "edge" | "corner" | "mid" | "surface"; dia?: number; depth?: number; angle?: number } | null {
    this.initRuler();
    this.rebuildSnapFeatures();
    const rect = this.r.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.cam);
    const clipActive = this.lastMode === "mill" && this.view.mode === "section";

    const showHole = (f: { x: number; y: number; z: number; dia: number; depth?: number }, px: number, py: number, kind: "center" | "edge", angle?: number) => {
      this.hoverDot.position.set(px, py, f.z);
      (this.hoverDot.material as THREE.MeshBasicMaterial).color.setHex(kind === "center" ? 0x22d3ee : 0x38bdf8);
      this.hoverDot.visible = true;
      const r = f.dia / 2;
      const arr = (this.holeRing.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
      for (let i = 0; i < 64; i++) {
        const a = (2 * Math.PI * i) / 64;
        arr[i * 3] = f.x + r * Math.cos(a);
        arr[i * 3 + 1] = f.y + r * Math.sin(a);
        arr[i * 3 + 2] = f.z;
      }
      this.holeRing.geometry.attributes.position.needsUpdate = true;
      this.holeRing.visible = true;
      return { x: px, y: py, z: f.z, kind, dia: f.dia, depth: f.depth, angle };
    };

    // 1. Перевірка центра отвору напряму по променю камери (працює навіть у порожнечі наскрізних отворів!)
    const planeZ = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const planeHit = new THREE.Vector3();
    let bestCenter: { f: { x: number; y: number; z: number; dia: number; depth?: number }; score: number } | null = null;
    for (const f of this.snapFeatures) {
      if (f.kind !== "center" || !f.dia) continue;
      if (clipActive && this.clipPlane.distanceToPoint(new THREE.Vector3(f.x, f.y, f.z)) < -1e-4) continue;
      planeZ.constant = -f.z;
      if (!this.raycaster.ray.intersectPlane(planeZ, planeHit)) continue;
      const d = Math.hypot(planeHit.x - f.x, planeHit.y - f.y);
      const R = f.dia / 2;
      const snapR = Math.max(1.8, Math.min(R * 0.45, 6.0));
      if (d <= snapR) {
        const camDist = this.cam.position.distanceTo(planeHit);
        const score = d + camDist * 0.002;
        if (!bestCenter || score < bestCenter.score) bestCenter = { f: f as { x: number; y: number; z: number; dia: number; depth?: number }, score };
      }
    }
    if (bestCenter) return showHole(bestCenter.f, bestCenter.f.x, bestCenter.f.y, "center");

    const hits = this.raycaster.intersectObjects(this.stockGroup.children, true);
    let hitPt: THREE.Vector3 | null = null;
    for (const h of hits) {
      if (!(h.object instanceof THREE.Mesh)) continue;
      if (clipActive && this.clipPlane.distanceToPoint(h.point) < -1e-4) continue;
      hitPt = h.point;
      break;
    }
    if (!hitPt) {
      this.hoverDot.visible = this.holeRing.visible = false;
      return null;
    }

    // 2. Перевіряємо кромку отвору по 360° (і Shift -> крок 45°)
    let bestEdge: { f: { x: number; y: number; z: number; dia: number; depth?: number }; dEdge: number } | null = null;
    for (const f of this.snapFeatures) {
      if (f.kind !== "center" || !f.dia) continue;
      if (clipActive && this.clipPlane.distanceToPoint(new THREE.Vector3(f.x, f.y, f.z)) < -1e-4) continue;
      const R = f.dia / 2;
      const rXY = Math.hypot(hitPt.x - f.x, hitPt.y - f.y);
      const dz = Math.abs(hitPt.z - f.z);
      const dEdge = Math.abs(rXY - R);
      if (dz <= 3.0 && dEdge <= 3.0 && (!bestEdge || dEdge + dz < bestEdge.dEdge)) {
        bestEdge = { f: f as { x: number; y: number; z: number; dia: number; depth?: number }, dEdge: dEdge + dz };
      }
    }
    if (bestEdge) {
      const f = bestEdge.f, R = f.dia / 2;
      let rad = Math.atan2(hitPt.y - f.y, hitPt.x - f.x);
      if (shiftKey) {
        const step = Math.PI / 4;
        rad = Math.round(rad / step) * step;
      }
      const deg = ((rad * 180) / Math.PI + 360) % 360;
      return showHole(f, f.x + R * Math.cos(rad), f.y + R * Math.sin(rad), "edge", deg);
    }

    this.holeRing.visible = false;

    // 3. Інакше шукаємо кут або середину прямого ребра
    let best: (typeof this.snapFeatures)[number] | null = null;
    let bestScore = Infinity;
    for (const f of this.snapFeatures) {
      if (f.kind === "center") continue;
      if (clipActive && this.clipPlane.distanceToPoint(new THREE.Vector3(f.x, f.y, f.z)) < -1e-4) continue;
      const d = Math.hypot(f.x - hitPt.x, f.y - hitPt.y, f.z - hitPt.z);
      if (d > 3.2) continue;
      const score = d * (f.kind === "corner" ? 0.75 : 1.0);
      if (score < bestScore) { bestScore = score; best = f; }
    }

    let res: { x: number; y: number; z: number; kind: "center" | "edge" | "corner" | "mid" | "surface"; dia?: number; depth?: number; angle?: number } = best
      ? { x: best.x, y: best.y, z: best.z, kind: best.kind }
      : { x: hitPt.x, y: hitPt.y, z: hitPt.z, kind: "surface" };

    if (shiftKey && this.rulerA && !this.rulerB && res.kind === "surface") {
      const dx = res.x - this.rulerA.x, dy = res.y - this.rulerA.y, len = Math.hypot(dx, dy);
      if (len > 1e-4) {
        const step = Math.PI / 4;
        const rad = Math.round(Math.atan2(dy, dx) / step) * step;
        res = { ...res, x: this.rulerA.x + len * Math.cos(rad), y: this.rulerA.y + len * Math.sin(rad) };
      }
    }

    this.hoverDot.position.set(res.x, res.y, res.z);
    (this.hoverDot.material as THREE.MeshBasicMaterial).color.setHex(
      res.kind === "corner" ? 0xf43f5e : res.kind === "mid" ? 0xa855f7 : 0xf59e0b
    );
    this.hoverDot.visible = true;
    return res;
  }

  clickRuler(clientX: number, clientY: number, shiftKey = false) {
    const p = this.pickSurface(clientX, clientY, shiftKey);
    if (!p) return { a: this.rulerA, b: this.rulerB };
    if (!this.rulerA || this.rulerB) {
      this.rulerA = { ...p };
      this.rulerB = null;
      this.ptA.position.set(p.x, p.y, p.z);
      this.ptA.visible = true;
      this.ptB.visible = false;
      this.rulerLine.visible = false;
    } else {
      this.rulerB = { ...p };
      this.ptB.position.set(p.x, p.y, p.z);
      this.ptB.visible = true;
      const arr = (this.rulerLine.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
      arr[0] = this.rulerA.x; arr[1] = this.rulerA.y; arr[2] = this.rulerA.z;
      arr[3] = this.rulerB.x; arr[4] = this.rulerB.y; arr[5] = this.rulerB.z;
      this.rulerLine.geometry.attributes.position.needsUpdate = true;
      this.rulerLine.visible = true;
    }
    return { a: this.rulerA, b: this.rulerB };
  }

  setToolOffset(x: number, y: number, z: number) {
    this.toolOffset = { x, y, z };
    if (this.millTool) {
      this.millTool.position.set(x, y, z);
    }
    if (this.turnTools) {
      this.turnTools.od.position.set(z, x, 0);
      this.turnTools.id.position.set(z, x, 0);
    }
  }

  clearRuler() {
    this.rulerA = this.rulerB = null;
    this.hoverDot.visible = this.holeRing.visible = this.ptA.visible = this.ptB.visible = this.rulerLine.visible = false;
  }

  dispose() {
    cancelAnimationFrame(this.raf); this.ro.disconnect(); this.clearStock(); this.clearPaths();
    if (this.millTool) disposeTree(this.millTool); if (this.turnTools) { disposeTree(this.turnTools.od); disposeTree(this.turnTools.id); }
    this.partialLine.geometry.dispose(); disposeTree(this.rulerGroup); this.effects.dispose(); this.fixtures.dispose(); this.r.dispose();
  }
}