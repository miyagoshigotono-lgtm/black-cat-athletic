import * as THREE from 'three';
import { CatView } from '../player/CatView';
import { CAT_SKINS, loadSkin, saveSkin, type CatSkin } from '../player/cat/catSkins';
import { currentQuality } from '../render/quality';
import { surface } from '../render/surfaces';
import { makeUmbrella } from '../render/umbrella';
import { seeded } from '../render/noise';

/** 表紙の空と灯り。物語の前は雨の夜、読み終えたら雨のあがった夕方 */
const MOODS = {
  rain: { top: '#0e131b', low: '#33455c', key: 0xbfd2ee, keyPower: 2.3, rim: 0xffc27a, rimPower: 4.2, light: '255, 190, 110', ground: 0x59656f },
  dusk: { top: '#38415c', low: '#dc9461', key: 0xfff0dc, keyPower: 3.6, rim: 0xffc48a, rimPower: 3.4, light: '255, 214, 150', ground: 0x8a7a6c },
} as const;

/**
 * 表紙：青い傘の下にいる、選んだ猫。画面いっぱいに描き、なぞると回せる。
 * 下に並んだ毛色を選ぶと、その場で着替える（この端末に残る）。
 */
export class CoverScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(27, 1, 0.05, 30);
  private readonly holder = new THREE.Group();
  private readonly observer: ResizeObserver;
  private readonly name = document.createElement('div');
  private readonly buttons: HTMLButtonElement[] = [];
  private readonly rain: THREE.LineSegments | null = null;
  private readonly rainTop = 2.4;
  private cat: CatView | null = null;
  /** 正面のやや斜めから見せ始める（猫は -Z を向く） */
  private angle = Math.PI - 0.55;
  private drift = 0;
  private dragging = false;
  private last = 0;

  constructor(parent: HTMLElement, finished: boolean) {
    const mood = finished ? MOODS.dusk : MOODS.rain;
    const view = document.createElement('div');
    view.className = 'cover-view';
    parent.append(view, this.skinBar());

    const q = currentQuality();
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, Math.max(1.5, q.pixelRatio)));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    view.appendChild(this.renderer.domElement);

    const sky = backdrop(mood.top, mood.low, mood.light);
    this.scene.background = sky;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromEquirectangular(sky).texture;
    this.scene.environmentIntensity = finished ? 0.75 : 1.15;
    pmrem.dispose();
    this.scene.fog = new THREE.Fog(new THREE.Color(mood.low), 3, 9);

    const key = new THREE.DirectionalLight(mood.key, mood.keyPower);
    key.position.set(-1.6, 1.3, -2.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 0.5, far: 6 });
    key.shadow.normalBias = 0.006;
    // 後ろの町あかりで、毛と傘の縁を浮かび上がらせる
    const rim = new THREE.DirectionalLight(mood.rim, mood.rimPower);
    rim.position.set(1.7, 0.8, 1.9);
    this.scene.add(key, rim, this.holder);

    // ぬれた地面
    const wet = surface('concrete').clone();
    wet.color.setHex(mood.ground);
    wet.roughness = 0.42;
    const ground = new THREE.PlaneGeometry(16, 16);
    const uv = ground.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5, uv.getY(i) * 5);
    const floor = new THREE.Mesh(ground, wet);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.131;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // 立てかけた傘。猫の上に差しかかる
    const umbrella = makeUmbrella(0.5, { shaft: true });
    umbrella.position.set(0.06, 0.6, 0.1);
    umbrella.rotation.set(0.3, 0.4, 0.34);
    this.scene.add(umbrella);

    if (!finished) {
      this.rain = makeRain(this.rainTop);
      this.scene.add(this.rain);
    }

    view.addEventListener('pointerdown', (e) => { this.dragging = true; view.setPointerCapture(e.pointerId); });
    view.addEventListener('pointerup', () => { this.dragging = false; });
    view.addEventListener('pointercancel', () => { this.dragging = false; });
    view.addEventListener('pointermove', (e) => { if (this.dragging) { this.angle += e.movementX * 0.009; this.drift = 0; } });
    this.observer = new ResizeObserver(() => this.resize(view.clientWidth, view.clientHeight));
    this.observer.observe(view);
    this.show(loadSkin());
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  private skinBar(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'skin-bar';
    this.name.className = 'skin-name';
    const row = document.createElement('div');
    row.className = 'skin-row';
    const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
    for (const skin of CAT_SKINS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'skin-chip';
      b.title = skin.label;
      b.setAttribute('aria-label', skin.label);
      const mark = skin.style === 3 ? skin.light : skin.mark;
      b.style.background = `linear-gradient(135deg, ${css(skin.base)} 0 45%, ${css(mark)} 45% 72%, ${css(skin.style === 3 ? skin.base : skin.light)} 72%)`;
      b.addEventListener('click', () => { saveSkin(skin.id); this.show(skin); });
      this.buttons.push(b);
      row.appendChild(b);
    }
    el.append(this.name, row);
    return el;
  }

  private resize(w: number, h: number): void {
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // 猫は左半分のまんなかへ寄せる（右には話の一覧が並ぶ）。縦長の画面では上へ寄せる
    if (w > h) this.camera.setViewOffset(w, h, w * 0.235, h * 0.035, w, h);
    else this.camera.setViewOffset(w, h, 0, h * 0.27, w, h);
    this.camera.updateProjectionMatrix();
  }

  private show(skin: CatSkin): void {
    this.clearCat();
    this.cat = new CatView(this.holder, skin, { ...currentQuality(), shadowSize: 1024 });
    this.name.textContent = skin.label;
    this.buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(CAT_SKINS[i].id === skin.id)));
  }

  private clearCat(): void {
    this.holder.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    this.holder.clear();
  }

  private frame(now: number): void {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.drift = this.dragging ? 0 : Math.min(1, this.drift + dt * 0.4);
    // ほうっておくと、正面の近くでゆっくり揺れる
    const home = Math.PI - 0.55 + Math.sin(now * 0.00016) * 0.28;
    const turns = Math.round((this.angle - home) / (Math.PI * 2)) * Math.PI * 2;
    this.angle += (home + turns - this.angle) * (1 - Math.exp(-dt * 0.5 * this.drift));
    this.cat?.pose(dt, 0, true);
    this.camera.position.set(Math.sin(this.angle) * 2.05, 0.12, Math.cos(this.angle) * 2.05);
    this.camera.lookAt(0, 0.21, 0);
    if (this.rain) {
      this.rain.position.y = -((now * 0.0034) % this.rainTop);
      this.rain.rotation.y = this.angle;
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    this.clearCat();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** 空と、にじんだ町あかり（ぐるりと一周の絵。映り込みにも使う） */
function backdrop(top: string, low: string, light: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1024;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 1024);
  g.addColorStop(0, top);
  g.addColorStop(0.5, low);
  g.addColorStop(0.56, top);
  g.addColorStop(1, top);
  x.fillStyle = g;
  x.fillRect(0, 0, 2048, 1024);
  const rand = seeded(17);
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 150; i++) {
    const px = rand() * 2048;
    const py = 505 - rand() ** 2 * 120;
    const r = 5 + rand() * 20;
    const a = 0.08 + rand() * 0.24;
    const b = x.createRadialGradient(px, py, 0, px, py, r);
    b.addColorStop(0, `rgba(${light}, ${a})`);
    b.addColorStop(0.8, `rgba(${light}, ${a * 0.8})`);
    b.addColorStop(1, `rgba(${light}, 0)`);
    x.fillStyle = b;
    x.beginPath();
    x.arc(px, py, r, 0, 7);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

/** 雨の筋。同じ並びを上下に2つ重ね、ずらして流す（傘の下には降らない） */
function makeRain(top: number): THREE.LineSegments {
  const rand = seeded(8);
  const pos: number[] = [];
  for (let i = 0; i < 420; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.62 + rand() * 2.2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = rand() * top;
    const len = 0.05 + rand() * 0.07;
    for (const k of [0, 1]) pos.push(x, y + k * top - 0.13, z, x + 0.004, y + k * top + len - 0.13, z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc8d6ea, transparent: true, opacity: 0.16, depthWrite: false }));
  m.frustumCulled = false;
  return m;
}
