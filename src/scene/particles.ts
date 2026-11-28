import * as THREE from "three";
import { Mode } from "../parser/core";

const MAX_PARTICLES = 450;

interface Particle {
  active: boolean;
  kind: "chip" | "spark" | "coolant";
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
}

export class CuttingEffectsSystem {
  group = new THREE.Group();
  private pool: Particle[] = [];
  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;
  private points: THREE.Points;
  private cursor = 0;

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.pool.push({ active: false, kind: "chip", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1 });
    }
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3);
    this.colAttr = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3);
    geo.setAttribute("position", this.posAttr);
    geo.setAttribute("color", this.colAttr);

    const mat = new THREE.PointsMaterial({
      size: 1.85,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 120;
    this.group.add(this.points);
  }

  private spawn(kind: Particle["kind"], x: number, y: number, z: number, vx: number, vy: number, vz: number, maxLife: number) {
    for (let n = 0; n < MAX_PARTICLES; n++) {
      const idx = (this.cursor + n) % MAX_PARTICLES;
      const p = this.pool[idx];
      if (!p.active) {
        this.cursor = (idx + 1) % MAX_PARTICLES;
        p.active = true; p.kind = kind;
        p.x = x; p.y = y; p.z = z;
        p.vx = vx; p.vy = vy; p.vz = vz;
        p.life = 0; p.maxLife = maxLife;
        return;
      }
    }
  }

  update(dt: number, tip: THREE.Vector3, mode: Mode, isCutting: boolean, coolantOn: boolean, tscMode = false) {
    // 1. Стружка та іскри при контакті інструмента з металом
    if (isCutting) {
      const count = 6;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 18 + Math.random() * 42;
        const isSpark = Math.random() < 0.28;
        if (mode === "mill") {
          this.spawn(
            isSpark ? "spark" : "chip",
            tip.x + (Math.random() - 0.5) * 1.2,
            tip.y + (Math.random() - 0.5) * 1.2,
            tip.z + 0.4,
            Math.cos(a) * spd,
            Math.sin(a) * spd,
            18 + Math.random() * 28,
            isSpark ? 0.25 + Math.random() * 0.2 : 0.45 + Math.random() * 0.35
          );
        } else {
          // У токарці X сцени = Z верстата, Y сцени = радіус, Z сцени = дотична швидкість
          this.spawn(
            isSpark ? "spark" : "chip",
            tip.x + (Math.random() - 0.5) * 0.8,
            tip.y,
            tip.z,
            8 + Math.random() * 24,
            (Math.random() - 0.3) * 20,
            -(25 + Math.random() * 45),
            isSpark ? 0.25 + Math.random() * 0.2 : 0.45 + Math.random() * 0.35
          );
        }
      }
    }

    // 2. Струмінь СОЖ (COOLNT / TSC)
    if (coolantOn) {
      const jetCount = 7;
      for (let i = 0; i < jetCount; i++) {
        if (tscMode) {
          // TSC — подача крізь шпиндель прямо з вістря інструмента
          const a = Math.random() * Math.PI * 2;
          const rSpd = 12 + Math.random() * 22;
          this.spawn(
            "coolant",
            tip.x, tip.y, tip.z + 0.3,
            Math.cos(a) * rSpd,
            Math.sin(a) * rSpd,
            mode === "mill" ? 8 + Math.random() * 14 : (Math.random() - 0.5) * 14,
            0.32 + Math.random() * 0.18
          );
        } else {
          // Зовнішнє сопло СОЖ б'є в зону різання збоку
          const nozX = tip.x + (mode === "mill" ? 18 : 14);
          const nozY = tip.y + (mode === "mill" ? -18 : 16);
          const nozZ = tip.z + (mode === "mill" ? 22 : 14);
          const t = Math.random() * 0.35;
          const vx = (tip.x - nozX) * 4.2 + (Math.random() - 0.5) * 8;
          const vy = (tip.y - nozY) * 4.2 + (Math.random() - 0.5) * 8;
          const vz = (tip.z - nozZ) * 4.2 + (Math.random() - 0.5) * 8;
          this.spawn(
            "coolant",
            nozX + (tip.x - nozX) * t,
            nozY + (tip.y - nozY) * t,
            nozZ + (tip.z - nozZ) * t,
            vx, vy, vz,
            0.28 + Math.random() * 0.14
          );
        }
      }
    }

    // 3. Інтеграція фізики (гравітація по -Z у фрезері та по -Y у токарці)
    const gx = 0;
    const gy = mode === "turn" ? -120 : 0;
    const gz = mode === "mill" ? -120 : 0;

    const pos = this.posAttr.array as Float32Array;
    const col = this.colAttr.array as Float32Array;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.pool[i];
      if (!p.active) {
        pos[i * 3] = 0; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = -9999;
        continue;
      }
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        pos[i * 3] = 0; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = -9999;
        continue;
      }
      p.vx += gx * dt;
      p.vy += gy * dt;
      p.vz += gz * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const fade = 1 - p.life / p.maxLife;
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;

      if (p.kind === "spark") {
        col[i * 3] = 1.0;
        col[i * 3 + 1] = 0.65 * fade + 0.25;
        col[i * 3 + 2] = 0.15 * fade;
      } else if (p.kind === "chip") {
        col[i * 3] = 0.78 * fade + 0.15;
        col[i * 3 + 1] = 0.82 * fade + 0.15;
        col[i * 3 + 2] = 0.88 * fade + 0.15;
      } else {
        // СОЖ: напівпрозора блакитно-біла емульсія
        col[i * 3] = 0.35 * fade + 0.2;
        col[i * 3 + 1] = 0.78 * fade + 0.2;
        col[i * 3 + 2] = 0.98;
      }
    }

    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  clear() {
    for (const p of this.pool) p.active = false;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
