import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { QualitySettings } from './quality';

/** 仕上げの色調整：周辺をわずかに暗く、暗部を冷たく・明部を暖かく、細かい粒子を足す */
const GRADE = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uWarm: { value: new THREE.Vector3(1.03, 1.0, 0.95) },
    uCool: { value: new THREE.Vector3(0.96, 1.0, 1.05) },
    uSaturation: { value: 1.05 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform vec3 uWarm; uniform vec3 uCool; uniform float uSaturation;
    varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSaturation);
      c *= mix(uCool, uWarm, smoothstep(0.1, 0.75, l));
      vec2 q = vUv - 0.5;
      c *= 1.0 - dot(q, q) * 0.55;
      float n = fract(sin(dot(vUv * 913.7 + fract(uTime), vec2(12.9898, 78.233))) * 43758.5453);
      c += (n - 0.5) * 0.018;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/** 画面全体にかける効果。品質「軽い」では使わず、そのまま描く */
export class PostFx {
  private readonly composer: EffectComposer | null = null;
  private readonly grade: ShaderPass | null = null;
  private readonly bokeh: BokehPass | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    q: QualitySettings,
  ) {
    if (!q.post) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    if (q.ao) {
      const ao = new GTAOPass(scene, camera, size.x, size.y);
      ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1, scale: 1.1, samples: 8 });
      // 際の影はぼんやりした物なので、縦横半分の解像度で足りる（全解像度だと描画時間の半分以上を使う）
      const resize = ao.setSize.bind(ao);
      ao.setSize = (w: number, h: number) => resize(Math.ceil(w / 2), Math.ceil(h / 2));
      ao.setSize(size.x, size.y);
      ao.blendIntensity = 0.9;
      // 毛の層は半透明の点の集まりなので、遮蔽の計算では隠す（入れると毛の外側に濃い縁が出る）
      const render = ao.render.bind(ao);
      ao.render = (...args: Parameters<typeof render>) => {
        const hidden: THREE.Object3D[] = [];
        scene.traverse((o) => { if (o.userData.noAO && o.visible) { o.visible = false; hidden.push(o); } });
        render(...args);
        for (const o of hidden) o.visible = true;
      };
      composer.addPass(ao);
    }
    if (q.dof) {
      this.bokeh = new BokehPass(scene, camera, { focus: 3, aperture: 0.0012, maxblur: 0.008 });
      this.bokeh.enabled = false;
      composer.addPass(this.bokeh);
    }
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.22, 0.6, 1.0));
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE);
    composer.addPass(this.grade);
    this.composer = composer;
  }

  /** 被写界深度のピントの距離 [m]。null で切る（遊んでいる間はぼかさない） */
  setFocus(distance: number | null): void {
    if (!this.bokeh) return;
    this.bokeh.enabled = distance !== null;
    if (distance !== null) (this.bokeh.uniforms as Record<string, THREE.IUniform>).focus.value = distance;
  }

  render(dt: number): void {
    if (!this.composer) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    if (this.grade) this.grade.uniforms.uTime.value += dt;
    this.composer.render(dt);
  }

  setSize(w: number, h: number): void {
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
  }
}
