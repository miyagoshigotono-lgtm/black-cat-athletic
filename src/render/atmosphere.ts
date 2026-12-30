import * as THREE from 'three';
import type { QualitySettings } from './quality';
import { fbm, noise, seeded } from './noise';

/** ステージごとの光と空気 */
interface Mood {
  /** 太陽のある向き */
  sun: [number, number, number];
  sunColor: number;
  sunPower: number;
  zenith: number;
  horizon: number;
  ground: number;
  /** 空からの回り込みの強さ */
  ambient: number;
  fog: [number, number, number];
  exposure: number;
  cloud: number;
  /** 遠景の山と木立の色（奥 → 手前） */
  hills: [number, number, number];
  /** 補助灯：位置・色・明るさ [cd] */
  lamps: Array<{ at: [number, number, number]; color: number; power: number; reach: number }>;
  /** 漂うほこり・花粉の範囲（中心と広がり） */
  dust: { center: [number, number, number]; size: [number, number, number]; count: number; color: number };
}

const MOODS: Record<string, Mood> = {
  // 1話：雨あがりの朝。ぬれた森に、低い光がやわらかく差す
  forest: {
    sun: [9, 13, 7], sunColor: 0xffe2b4, sunPower: 5.6,
    zenith: 0x6f9cc4, horizon: 0xe9ecdd, ground: 0x59613f, ambient: 1.35,
    fog: [0xc9d6c8, 9, 58], exposure: 1.08, cloud: 0.5,
    hills: [0x9fb3b4, 0x7d9689, 0x51694d], lamps: [],
    dust: { center: [0, 4, -11], size: [16, 9, 38], count: 700, color: 0xfff0c0 },
  },
  // 2話：昼。雲の切れ間から日が差し、中は昼休みで消し残しの蛍光灯
  factory: {
    sun: [-6, 17, 9], sunColor: 0xfff0dc, sunPower: 3.4,
    zenith: 0x7f9db5, horizon: 0xdadfe0, ground: 0x6c6a64, ambient: 0.66,
    fog: [0xbcc6ca, 26, 90], exposure: 1.0, cloud: 0.8,
    hills: [0xa3b2b8, 0x85979a, 0x66756a],
    lamps: [
      { at: [-10.5, 8.3, 14], color: 0xdff0ff, power: 60, reach: 20 },
      { at: [1, 8.3, 4], color: 0xdff0ff, power: 60, reach: 20 },
      { at: [0.5, 8.3, 14], color: 0xdff0ff, power: 60, reach: 20 },
      { at: [-10.5, 8.3, 3], color: 0xdff0ff, power: 60, reach: 20 },
      { at: [-7, 6.8, -18], color: 0xe8f2ff, power: 26, reach: 12 },
    ],
    dust: { center: [-4, 4.5, 6], size: [20, 9, 28], count: 500, color: 0xe8eef2 },
  },
  // 3話：夕方。低い光が掃き出し窓から部屋の奥まで差し込む
  house: {
    sun: [-3, 7.5, 13], sunColor: 0xffcf94, sunPower: 5.2,
    zenith: 0x5f86b0, horizon: 0xf6dcb8, ground: 0x6d6450, ambient: 0.5,
    fog: [0xe2d3bd, 30, 95], exposure: 1.0, cloud: 0.55,
    hills: [0xb9ab9f, 0x94907c, 0x67704f],
    lamps: [
      // 居間のペンダント・台所・北の間・2階の書斎
      { at: [-3, 3.55, 0.1], color: 0xffc98a, power: 24, reach: 12 },
      { at: [-4, 2.5, -4.2], color: 0xffd6a0, power: 9, reach: 8 },
      { at: [3.4, 2.5, -4], color: 0xffd6a0, power: 9, reach: 9 },
      { at: [5.4, 5.3, 0], color: 0xffd6a0, power: 12, reach: 10 },
    ],
    dust: { center: [-2.5, 3, 2], size: [10, 5.5, 7], count: 320, color: 0xffe2b0 },
  },
};
MOODS.proto = MOODS.forest;

const SKY_VERTEX = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`;
const SKY_FRAGMENT = `
  uniform vec3 uZenith, uHorizon, uGround, uSun, uSunColor; uniform float uCloud, uTime;
  varying vec3 vDir;
  float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += n(p) * a; p = p * 2.03 + 7.1; a *= 0.5; } return s; }
  void main(){
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0);
    vec3 c = mix(uHorizon, uZenith, pow(up, 0.55));
    float s = max(dot(d, uSun), 0.0);
    c += uSunColor * (pow(s, 900.0) * 12.0 + pow(s, 24.0) * 0.28 + pow(s, 5.0) * 0.1);
    if (d.y > 0.02) {
      vec2 p = d.xz / (d.y + 0.18) * 1.5 + uTime * 0.006;
      float f = fbm(p);
      float m = smoothstep(1.0 - uCloud * 0.62, 1.05 - uCloud * 0.3, f + 0.16) * smoothstep(0.02, 0.2, d.y);
      float lit = clamp(fbm(p + uSun.xz * 0.16) - f + 0.55, 0.0, 1.0);
      c = mix(c, mix(vec3(1.05, 1.02, 0.98), uHorizon * 0.72, lit), m * 0.85);
    }
    c = mix(c, uGround, smoothstep(0.0, -0.12, d.y));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** 太陽・空・映り込み・補助灯・遠景・ほこりをまとめて作り、毎フレーム動かす */
export class Atmosphere {
  readonly exposure: number;
  private readonly sun: THREE.DirectionalLight;
  private readonly sunDir: THREE.Vector3;
  private readonly sky: THREE.ShaderMaterial;
  private readonly day: { sun: number; ambient: number; zenith: THREE.Color; horizon: THREE.Color; fog: THREE.Color; sunColor: THREE.Color };
  private readonly scene: THREE.Scene;
  private readonly dust: THREE.Points;
  private readonly snap = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly upv = new THREE.Vector3();
  private readonly texel: number;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, stageId: string, q: QualitySettings) {
    const m = MOODS[stageId] ?? MOODS.forest;
    this.exposure = m.exposure;
    this.scene = scene;
    this.day = { sun: m.sunPower, ambient: m.ambient, zenith: new THREE.Color(m.zenith), horizon: new THREE.Color(m.horizon), fog: new THREE.Color(m.fog[0]), sunColor: new THREE.Color(m.sunColor) };
    this.sunDir = new THREE.Vector3(...m.sun).normalize();

    this.sky = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(m.zenith) }, uHorizon: { value: new THREE.Color(m.horizon) },
        uGround: { value: new THREE.Color(m.ground) }, uSun: { value: this.sunDir },
        uSunColor: { value: new THREE.Color(m.sunColor) }, uCloud: { value: m.cloud }, uTime: { value: 0 },
      },
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), this.sky);
    dome.frustumCulled = false;
    dome.renderOrder = -10;

    // 空そのものを、物の映り込みと環境光に使う
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(dome);
    scene.environment = pmrem.fromScene(envScene, 0.03).texture;
    scene.environmentIntensity = m.ambient;
    pmrem.dispose();
    scene.add(dome);
    scene.fog = new THREE.Fog(m.fog[0], m.fog[1], m.fog[2]);

    this.sun = new THREE.DirectionalLight(m.sunColor, m.sunPower);
    this.texel = 22 / Math.max(1, q.shadowSize);
    if (q.shadowSize > 0) {
      this.sun.castShadow = true;
      const s = this.sun.shadow;
      s.mapSize.set(q.shadowSize, q.shadowSize);
      s.camera.left = s.camera.bottom = -11;
      s.camera.right = s.camera.top = 11;
      s.camera.near = 1;
      s.camera.far = 60;
      s.bias = -0.0004;
      s.normalBias = 0.04;
      s.radius = 2.5;
    }
    scene.add(this.sun, this.sun.target);
    // 影になった所の底上げ（地面からの照り返し）
    scene.add(new THREE.HemisphereLight(m.horizon, m.ground, 0.35));

    for (const l of m.lamps.slice(0, q.lamps)) {
      const p = new THREE.PointLight(l.color, l.power, l.reach, 2);
      p.position.set(...l.at);
      scene.add(p);
    }

    scene.add(makeHills(m));

    const count = Math.round(m.dust.count * q.foliage);
    const pos = new Float32Array(count * 3);
    const rand = seeded(5);
    for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = m.dust.center[k] + (rand() - 0.5) * m.dust.size[k];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({
      color: m.dust.color, size: 0.012, transparent: true, opacity: 0.4, depthWrite: false,
      blending: THREE.AdditiveBlending, map: softDot(),
    }));
    this.dust.frustumCulled = false;
    scene.add(this.dust);
  }

  /** 日が暮れる（0 = いま、1 = 夜）。3話の結びで使う。部屋のあかりは残る */
  setNight(k: number): void {
    const t = k * k * (3 - 2 * k);
    this.sun.intensity = this.day.sun * (1 - t * 0.97);
    this.sun.color.copy(this.day.sunColor).lerp(new THREE.Color(0xff7a3a), Math.min(1, t * 1.6));
    this.scene.environmentIntensity = this.day.ambient * (1 - t * 0.72);
    const u = this.sky.uniforms;
    (u.uZenith.value as THREE.Color).copy(this.day.zenith).lerp(new THREE.Color(0x0c1428), t);
    (u.uHorizon.value as THREE.Color).copy(this.day.horizon).lerp(new THREE.Color(0x2c3552), t);
    (u.uSunColor.value as THREE.Color).copy(this.day.sunColor).multiplyScalar(1 - t);
    (this.scene.fog as THREE.Fog).color.copy(this.day.fog).lerp(new THREE.Color(0x1a2136), t);
  }

  /** 影の範囲を猫の周りに合わせる（画素単位で止めて、動いたときの縁のちらつきを防ぐ） */
  update(dt: number, center: THREE.Vector3): void {
    this.sky.uniforms.uTime.value += dt;
    const t = this.sky.uniforms.uTime.value as number;
    this.dust.position.set(Math.sin(t * 0.13) * 0.4, Math.sin(t * 0.09) * 0.3, Math.cos(t * 0.11) * 0.4);

    this.right.set(0, 1, 0).cross(this.sunDir).normalize();
    this.upv.copy(this.sunDir).cross(this.right);
    const r = Math.round(center.dot(this.right) / this.texel) * this.texel;
    const u = Math.round(center.dot(this.upv) / this.texel) * this.texel;
    const f = center.dot(this.sunDir);
    this.snap.set(0, 0, 0).addScaledVector(this.right, r).addScaledVector(this.upv, u).addScaledVector(this.sunDir, f);
    this.sun.target.position.copy(this.snap);
    this.sun.position.copy(this.snap).addScaledVector(this.sunDir, 30);
  }
}

function softDot(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** 遠景：かすんだ山並みと木立を、周りをぐるりと囲む帯に描く */
function makeHills(m: Mood): THREE.Mesh {
  const w = 2048;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  m.hills.forEach((color, layer) => {
    x.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
    x.beginPath();
    x.moveTo(0, h);
    for (let i = 0; i <= w; i++) {
      const u = (i % w) / w;
      let y = (0.3 + layer * 0.17) * h + (fbm(u, 0.3, 5 + layer * 5, 4, 4, layer * 9 + 2) - 0.5) * h * 0.62;
      // 手前ほど木のこずえのぎざぎざを付ける
      if (layer > 0) y -= Math.abs(noise(u * (240 + layer * 90), 0.5, 240 + layer * 90, 4, 60) - 0.5) * (7 + layer * 13);
      x.lineTo(i, y);
    }
    x.lineTo(w, h);
    x.fill();
    // 層の間にたまる霞
    const g = x.createLinearGradient(0, h * (0.35 + layer * 0.17), 0, h);
    const f = new THREE.Color(m.fog[0]).getStyle().replace('rgb(', 'rgba(').replace(')', '');
    g.addColorStop(0, `${f},0)`);
    g.addColorStop(1, `${f},0.55)`);
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'source-over';
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(85, 85, 26, 48, 1, true),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  mesh.position.y = 7;
  mesh.renderOrder = -9;
  return mesh;
}
