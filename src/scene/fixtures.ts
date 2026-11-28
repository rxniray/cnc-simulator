import * as THREE from "three";
import { Mode } from "../parser/core";
import { MillStockOpt, TurnStockOpt } from "./stock";
import { millToolDims, turnHolder, INSERT } from "./toolDims";

export interface FixtureObstacle {
  id: string;
  label: string;
  box: THREE.Box3;
  mesh: THREE.Mesh;
  baseColor: number;
  hit: boolean;
}

export class FixtureSystem {
  group = new THREE.Group();
  chuckSpinGroup = new THREE.Group();
  private obstacles: FixtureObstacle[] = [];
  private key = "";
  private tailstockGroup: THREE.Group | null = null;
  private tailstockActive = false;

  private makeBoxMesh(
    id: string,
    label: string,
    w: number, h: number, d: number,
    cx: number, cy: number, cz: number,
    color: number,
    collidable = true,
    parent: THREE.Object3D = this.group
  ): THREE.Mesh {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = new THREE.MeshStandardMaterial({ color, metalness: 0.65, roughness: 0.4 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, cy, cz);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.6 })
    );
    mesh.add(edges);
    parent.add(mesh);

    if (collidable) {
      const box = new THREE.Box3(
        new THREE.Vector3(cx - w / 2, cy - h / 2, cz - d / 2),
        new THREE.Vector3(cx + w / 2, cy + h / 2, cz + d / 2)
      );
      this.obstacles.push({ id, label, box, mesh, baseColor: color, hit: false });
    }
    return mesh;
  }

  rebuild(mode: Mode, turnOpt: TurnStockOpt, millOpt: MillStockOpt, tailIn: boolean, visible: boolean) {
    this.group.visible = visible;
    this.tailstockActive = tailIn;
    const nextKey = JSON.stringify([mode, turnOpt, millOpt, tailIn]);
    if (nextKey === this.key) return;
    this.key = nextKey;

    this.clear();

    if (mode === "mill") {
      this.buildMillingVise(millOpt);
    } else {
      this.buildLatheChuckAndTailstock(turnOpt, tailIn);
    }
  }

  private buildMillingVise(o: MillStockOpt) {
    const cx = o.OX + o.W / 2;
    const yMin = o.OY;
    const yMax = o.OY + o.H;
    const viseW = Math.max(o.W + 24, 90);
    const jawH = Math.min(Math.max(o.T * 0.65, 8), 16);
    const jawZ0 = -o.T;
    const jawZ1 = jawZ0 + jawH;
    const jawCz = (jawZ0 + jawZ1) / 2;

    // Основа лещат під заготовкою
    const baseLen = o.H + 56;
    const baseCy = o.OY + o.H / 2 - 4;
    this.makeBoxMesh("vise-base", "Станина лещат", viseW, baseLen, 14, cx, baseCy, -o.T - 7, 0x1e293b, true);

    // Нерухома губка (з боку +Y)
    const fixedThick = 16;
    this.makeBoxMesh("vise-fixed-jaw", "Нерухома губка лещат", viseW, fixedThick, jawH + 4, cx, yMax + fixedThick / 2, jawCz + 2, 0x475569, true);
    // Сталева накладка нерухомої губки
    this.makeBoxMesh("vise-fixed-plate", "Накладка лещат", viseW - 4, 3, jawH, cx, yMax + 1.5, jawCz, 0x94a3b8, true);

    // Рухома губка (з боку -Y)
    const movThick = 14;
    this.makeBoxMesh("vise-mov-jaw", "Рухома губка лещат", viseW, movThick, jawH + 4, cx, yMin - movThick / 2, jawCz + 2, 0x475569, true);
    this.makeBoxMesh("vise-mov-plate", "Накладка лещат", viseW - 4, 3, jawH, cx, yMin - 1.5, jawCz, 0x94a3b8, true);

    // Каретка та гвинт затиску спереду
    this.makeBoxMesh("vise-screw-block", "Корпус гвинта лещат", 28, 18, 16, cx, yMin - movThick - 12, -o.T + 2, 0x334155, false);
    const screw = new THREE.Mesh(
      new THREE.CylinderGeometry(4.5, 4.5, 22, 20),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 })
    );
    screw.position.set(cx, yMin - movThick - 24, -o.T + 2);
    this.group.add(screw);
  }

  private buildLatheChuckAndTailstock(o: TurnStockOpt, tailIn: boolean) {
    const rStock = o.D / 2;
    const zChuckFace = o.Z - o.P;
    const rChuck = Math.max(rStock * 1.65, rStock + 18);

    this.chuckSpinGroup = new THREE.Group();
    this.chuckSpinGroup.position.set(0, 0, 0);
    this.group.add(this.chuckSpinGroup);

    // 1. Тіло 3-кулачкового патрона (обертається разом зі шпинделем)
    const bodyGeo = new THREE.CylinderGeometry(rChuck, rChuck, 42, 64);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.rotation.z = Math.PI / 2;
    bodyMesh.position.set(zChuckFace - 21, 0, 0);
    this.chuckSpinGroup.add(bodyMesh);

    // Пази на торці патрона + 3 ступінчасті кулачки під кутом 120°
    const jawLen = 22;
    const jawH = Math.max(10, rChuck - rStock + 4);
    const jawThick = Math.max(7, rStock * 0.28);

    for (let i = 0; i < 3; i++) {
      const ang = (i * 2 * Math.PI) / 3;
      const jawHolder = new THREE.Group();
      jawHolder.rotation.x = ang;

      // Основний кулачок
      const j1 = new THREE.Mesh(
        new THREE.BoxGeometry(jawLen, jawH, jawThick),
        new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.75, roughness: 0.35 })
      );
      j1.position.set(zChuckFace + jawLen / 2 - 2, rStock + jawH / 2 - 0.5, 0);
      j1.add(new THREE.LineSegments(new THREE.EdgesGeometry(j1.geometry), new THREE.LineBasicMaterial({ color: 0x0f172a })));
      jawHolder.add(j1);

      // Верхня сходинка кулачка
      const j2 = new THREE.Mesh(
        new THREE.BoxGeometry(jawLen * 0.55, jawH * 0.55, jawThick),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 })
      );
      j2.position.set(zChuckFace + jawLen * 0.25 - 2, rStock + jawH + jawH * 0.25 - 0.5, 0);
      jawHolder.add(j2);

      this.chuckSpinGroup.add(jawHolder);
    }

    // Невидимий статичний bounding box обертової зони кулачків для точної перевірки зіткнень
    const jawZoneR = rStock + jawH * 1.4;
    this.makeBoxMesh(
      "chuck-jaws",
      "Кулачки 3-кулачкового патрона",
      jawLen + 42,
      jawZoneR * 2,
      jawZoneR * 2,
      zChuckFace + jawLen / 2 - 21,
      0,
      0,
      0x64748b,
      true
    );
    // Приховуємо візуальний AABB, бо вже є 3D-кулачки
    const obs = this.obstacles[this.obstacles.length - 1];
    if (obs) obs.mesh.visible = false;

    // 2. Задня бабка (конус центру, висувається при TAIL IN)
    this.tailstockGroup = new THREE.Group();
    const tipZ = tailIn ? o.Z : o.Z + 55;
    const coneLen = 26;
    const coneR = Math.min(Math.max(rStock * 0.35, 6), 16);

    const coneGeo = new THREE.ConeGeometry(coneR, coneLen, 36);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 });
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.rotation.z = Math.PI / 2; // вістря дивиться в -X (в торець заготовки)
    coneMesh.position.set(tipZ + coneLen / 2, 0, 0);
    this.tailstockGroup.add(coneMesh);

    const quillLen = 36;
    const quillMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(coneR * 1.15, coneR * 1.15, quillLen, 36),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.45 })
    );
    quillMesh.rotation.z = Math.PI / 2;
    quillMesh.position.set(tipZ + coneLen + quillLen / 2, 0, 0);
    this.tailstockGroup.add(quillMesh);
    this.group.add(this.tailstockGroup);

    if (tailIn) {
      this.makeBoxMesh(
        "tailstock-center",
        "Конус задньої бабки (TAIL IN)",
        coneLen + quillLen,
        coneR * 2.1,
        coneR * 2.1,
        tipZ + (coneLen + quillLen) / 2,
        0,
        0,
        0xcbd5e1,
        true
      );
      const tObs = this.obstacles[this.obstacles.length - 1];
      if (tObs) tObs.mesh.visible = false;
    }
  }

  /** Перевірка зіткнення інструмента й оправки/тримача з лещатами, кулачками або задньою бабкою. */
  checkCollision(mode: Mode, tipScene: THREE.Vector3, millR: number, internalTurn: boolean): string | null {
    if (!this.group.visible || !this.obstacles.length) return null;

    const toolBoxes: THREE.Box3[] = [];
    if (mode === "mill") {
      const d = millToolDims(millR);
      // 1. Ріжуча частина + хвостовик
      const r1 = d.R;
      toolBoxes.push(new THREE.Box3(
        new THREE.Vector3(tipScene.x - r1, tipScene.y - r1, tipScene.z + 0.2),
        new THREE.Vector3(tipScene.x + r1, tipScene.y + r1, tipScene.z + d.cutLen + d.shankLen)
      ));
      // 2. Цанга та оправка (значно ширші за фрезу — часто б'ють у губки лещат!)
      const r2 = d.bodyR;
      const zHolder0 = tipScene.z + d.cutLen + d.shankLen;
      toolBoxes.push(new THREE.Box3(
        new THREE.Vector3(tipScene.x - r2, tipScene.y - r2, zHolder0),
        new THREE.Vector3(tipScene.x + r2, tipScene.y + r2, zHolder0 + d.nutLen + d.bodyLen)
      ));
    } else {
      // У токарній сцені X = Z верстата, Y = X верстата (радіус)
      const h = turnHolder(internalTurn);
      toolBoxes.push(new THREE.Box3(
        new THREE.Vector3(tipScene.x + h.bar.z0, tipScene.y + h.bar.r0, tipScene.z + h.bar.t0),
        new THREE.Vector3(tipScene.x + h.bar.z1, tipScene.y + h.bar.r1, tipScene.z + h.bar.t1)
      ));
      toolBoxes.push(new THREE.Box3(
        new THREE.Vector3(tipScene.x + h.post.z0, tipScene.y + h.post.r0, tipScene.z + h.post.t0),
        new THREE.Vector3(tipScene.x + h.post.z1, tipScene.y + h.post.r1, tipScene.z + h.post.t1)
      ));
    }

    let hitLabel: string | null = null;
    for (const obs of this.obstacles) {
      let collided = false;
      for (const tb of toolBoxes) {
        if (obs.box.intersectsBox(tb)) {
          collided = true;
          break;
        }
      }
      if (collided) {
        hitLabel = obs.label;
        if (!obs.hit) {
          obs.hit = true;
          (obs.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x991b1b);
        }
      } else if (obs.hit) {
        obs.hit = false;
        (obs.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x000000);
      }
    }
    return hitLabel;
  }

  stepSpin(dt: number, spinning: boolean, mode: Mode) {
    if (spinning && mode === "turn") {
      this.chuckSpinGroup.rotation.x += dt * 16;
    }
  }

  clear() {
    this.group.traverse(o => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach(x => x.dispose());
      else mat?.dispose();
    });
    this.group.clear();
    this.obstacles = [];
    this.tailstockGroup = null;
  }

  dispose() {
    this.clear();
  }
}
