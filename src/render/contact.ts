import * as THREE from 'three';
import type { StageDef } from '../stages/stageTypes';
import { solidAabb } from '../stages/geometry';

interface Rect { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; round: boolean }

/**
 * 物が床に触れている所の、やわらかい影。
 * 画面全体で計算する遮蔽（GTAO）はスマホには重すぎるので、置いてある物の形から先に作っておく。
 * これが無いと、家具も木も床から浮いて見える。
 */
export function addContactShadows(scene: THREE.Scene, stage: StageDef): void {
  const things: Rect[] = stage.boxes.map((b) => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2, y0: b.top - b.h, y1: b.top, round: false }));
  for (const s of stage.solids ?? []) {
    if (s.kind === 'beam') continue;
    const a = solidAabb(s);
    things.push({ x0: a.minX, x1: a.maxX, z0: a.minZ, z1: a.maxZ, y0: a.minY, y1: a.maxY, round: true });
  }
  const floors = things.filter((f) => !f.round && f.x1 - f.x0 > 0.3 && f.z1 - f.z0 > 0.3);
  const pos: number[] = [];
  const alpha: number[] = [];
  const put = (x: number, y: number, z: number, a: number): void => { pos.push(x, y, z); alpha.push(a); };

  for (const t of things) {
    const cx = (t.x0 + t.x1) / 2;
    const cz = (t.z0 + t.z1) / 2;
    for (const f of floors) {
      if (f === t || Math.abs(f.y1 - t.y0) > 0.34 || f.y1 > t.y0 + 0.02) continue;
      if (cx < f.x0 || cx > f.x1 || cz < f.z0 || cz > f.z1) continue;
      const gap = t.y0 - f.y1; // 脚で少し浮いた物は、影も薄く広く
      const size = Math.min(0.55, 0.07 + Math.min(t.y1 - t.y0, 2.2) * 0.17 + gap * 0.5);
      const dark = 0.62 / (1 + gap * 4);
      const y = f.y1 + 0.0055;
      const steps = [[-0.3, dark], [0, dark], [0.22, dark * 0.5], [0.55, dark * 0.17], [1, 0]] as const;
      const [hx, hz] = [(t.x1 - t.x0) / 2, (t.z1 - t.z0) / 2];
      const seg = t.round ? 20 : 24;
      const ring = (grow: number): Array<[number, number]> => {
        const out: Array<[number, number]> = [];
        for (let i = 0; i < seg; i++) {
          const a = ((i + 0.5) / seg) * Math.PI * 2;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          let x: number;
          let z: number;
          if (t.round) { x = cx + c * (hx + grow); z = cz + s * (hz + grow); }
          else {
            // 角は、広げた分だけ丸くする
            x = cx + Math.sign(c) * Math.max(0, hx + Math.min(0, grow)) + c * Math.max(0, grow);
            z = cz + Math.sign(s) * Math.max(0, hz + Math.min(0, grow)) + s * Math.max(0, grow);
          }
          // 台からはみ出した分は、縁で止める
          out.push([Math.min(f.x1, Math.max(f.x0, x)), Math.min(f.z1, Math.max(f.z0, z))]);
        }
        return out;
      };
      const rings = steps.map(([k]) => ring(k * size));
      for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < seg; i++) {
        const j = (i + 1) % seg;
        const [a, b, c, d] = [rings[r][i], rings[r][j], rings[r + 1][i], rings[r + 1][j]];
        const [p, q] = [steps[r][1], steps[r + 1][1]];
        put(a[0], y, a[1], p); put(b[0], y, b[1], p); put(c[0], y, c[1], q);
        put(b[0], y, b[1], p); put(d[0], y, d[1], q); put(c[0], y, c[1], q);
      }
    }
  }
  if (pos.length === 0) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDark', new THREE.Float32BufferAttribute(alpha, 1));
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: 'attribute float aDark; varying float vDark; void main(){ vDark = aDark; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vDark; void main(){ gl_FragColor = vec4(0.03, 0.022, 0.018, vDark); }',
  }));
  mesh.frustumCulled = false;
  mesh.userData.noAO = true;
  scene.add(mesh);
}
