import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 「あの人」の色。傘・長ぐつの跡のそばの布・座布団など、あの人の物にだけ使う（SPEC 3.4） */
export const AI_BLUE = 0x2b4e85;

const RIBS = 8;

/**
 * 青い傘。原点は石突きの下（布のてっぺん）で、柄は -Y へ伸びる。
 * 布は骨と骨のあいだが少したるみ、縁が弧を描く。
 */
export function makeUmbrella(radius: number, options: { shaft?: boolean } = {}): THREE.Group {
  const group = new THREE.Group();
  const around = 72;
  const rings = 12;
  const depth = radius * 0.52;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const point = (t: number, a: number): THREE.Vector3 => {
    const part = ((a / (Math.PI * 2)) * RIBS) % 1;
    const between = Math.sin(part * Math.PI); // 骨の上で 0、骨のあいだで 1
    const r = radius * t * (1 - 0.075 * between * t * t);
    const y = -depth * (1 - Math.cos(t * 1.25)) / (1 - Math.cos(1.25)) - 0.02 * radius * between * Math.sin(t * Math.PI);
    return new THREE.Vector3(Math.cos(a) * r, y + 0.055 * radius * between * t ** 4, Math.sin(a) * r);
  };
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= around; i++) {
    const p = point(j / rings, (i / around) * Math.PI * 2);
    pos.push(p.x, p.y, p.z);
    uv.push((i / around) * RIBS, j / rings);
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i;
    idx.push(a, a + 1, a + around + 1, a + 1, a + around + 2, a + around + 1);
  }
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cloth.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  cloth.setIndex(idx);
  cloth.computeVertexNormals();
  const canopy = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({
    map: clothTexture(), roughness: 0.42, metalness: 0, side: THREE.DoubleSide,
    // 薄い布ごしに、日の光が青く透ける
    emissive: AI_BLUE, emissiveIntensity: 0.18,
  }));
  canopy.castShadow = canopy.receiveShadow = true;
  group.add(canopy);

  const steel: THREE.BufferGeometry[] = [];
  for (let k = 0; k < RIBS; k++) {
    const a = (k / RIBS) * Math.PI * 2;
    const curve = new THREE.CatmullRomCurve3([0.04, 0.35, 0.7, 1.01].map((t) => point(t, a).add(new THREE.Vector3(0, -0.006, 0))));
    steel.push(new THREE.TubeGeometry(curve, 10, 0.0025, 5));
    // 骨を支える腕
    const from = new THREE.Vector3(0, -radius * 0.42, 0);
    steel.push(new THREE.TubeGeometry(new THREE.LineCurve3(from, point(0.52, a)), 1, 0.002, 4));
  }
  steel.push(new THREE.CylinderGeometry(0.004, 0.006, 0.05, 8).translate(0, 0.022, 0));
  steel.push(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 10).translate(0, -radius * 0.42, 0));
  if (options.shaft) steel.push(new THREE.CylinderGeometry(0.006, 0.006, 0.8, 8).translate(0, -0.4, 0));
  const frame = new THREE.Mesh(mergeGeometries(steel), new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.3, metalness: 0.9 }));
  frame.castShadow = true;
  group.add(frame);

  if (options.shaft) {
    const hook = new THREE.CatmullRomCurve3([[0, -0.76, 0], [0, -0.88, 0], [0.012, -0.925, 0], [0.045, -0.935, 0], [0.066, -0.905, 0]].map((v) => new THREE.Vector3(...v as [number, number, number])));
    const handle = new THREE.Mesh(new THREE.TubeGeometry(hook, 24, 0.012, 10), new THREE.MeshStandardMaterial({ color: 0x6b3f22, roughness: 0.45 }));
    handle.castShadow = true;
    group.add(handle);
  }
  return group;
}

/** 防水の布：細い織り目、骨ごとの縫い目、縁のふちどりと白い線、乾きかけの水のしみ */
function clothTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const x = c.getContext('2d')!;
  x.fillStyle = '#2b4e85';
  x.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 9000; i++) {
    x.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,20,0.05)';
    x.fillRect((i * 97.3) % 256, (i * 41.7) % 512, 2, 1);
  }
  const seam = x.createLinearGradient(0, 0, 256, 0);
  seam.addColorStop(0, 'rgba(8,16,34,0.6)');
  seam.addColorStop(0.05, 'rgba(8,16,34,0)');
  seam.addColorStop(0.5, 'rgba(180,205,240,0.10)');
  seam.addColorStop(0.95, 'rgba(8,16,34,0)');
  seam.addColorStop(1, 'rgba(8,16,34,0.6)');
  x.fillStyle = seam;
  x.fillRect(0, 0, 256, 512);
  x.fillStyle = 'rgba(241,232,214,0.85)';
  x.fillRect(0, 26, 256, 5);
  x.fillStyle = 'rgba(10,20,42,0.7)';
  x.fillRect(0, 0, 256, 8);
  for (let i = 0; i < 46; i++) {
    const r = 3 + ((i * 7) % 9);
    x.fillStyle = 'rgba(12,24,50,0.28)';
    x.beginPath();
    x.ellipse((i * 53.7) % 256, 40 + ((i * 131.3) % 460), r * 0.7, r, 0, 0, 7);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
