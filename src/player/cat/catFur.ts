import * as THREE from 'three';
import type { CatSkin } from './catSkins';

/** 猫の材料すべてで共有する値 */
export interface CatUniforms {
  uFade: { value: number };
  uStyle: { value: number };
  uBase: { value: THREE.Color };
  uMark: { value: THREE.Color };
  uLight: { value: THREE.Color };
  uSheen: { value: number };
}

export function catUniforms(skin: CatSkin): CatUniforms {
  return {
    uFade: { value: 1 }, uStyle: { value: skin.style }, uBase: { value: new THREE.Color(skin.base) },
    uMark: { value: new THREE.Color(skin.mark) }, uLight: { value: new THREE.Color(skin.light) }, uSheen: { value: skin.sheen },
  };
}

/** 近すぎるカメラで猫を消すとき、点を間引いて薄くする（半透明にすると毛の重なりが崩れるため） */
const FADE = `if (uFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFade) discard;`;

/** 立ち姿の座標 p から毛色を決める。体のどこに模様が来るかは猫の柄の付き方に合わせてある */
const COAT = `
  uniform float uFade, uStyle, uSheen; uniform vec3 uBase, uMark, uLight;
  varying vec3 vRest;
  float ch(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float cn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(ch(i), ch(i+vec3(1,0,0)), f.x), mix(ch(i+vec3(0,1,0)), ch(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(ch(i+vec3(0,0,1)), ch(i+vec3(1,0,1)), f.x), mix(ch(i+vec3(0,1,1)), ch(i+vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 coat(vec3 p){
    float n = cn(p * 70.0), m = cn(p * 26.0 + 3.7);
    vec3 c = uBase;
    float head = smoothstep(-0.135, -0.155, p.z) * smoothstep(0.055, 0.075, p.y);
    float leg = smoothstep(-0.015, -0.045, p.y);
    float tail = smoothstep(0.16, 0.175, p.z);
    // 腹：脚の外側へは回り込ませない
    float inner = smoothstep(0.034, 0.02, abs(p.x) + (n - 0.5) * 0.006);
    float belly = smoothstep(0.012, -0.012, p.y) * max(inner, smoothstep(0.03, 0.0, abs(p.z + 0.005) - 0.02)) * (1.0 - leg);
    if (uStyle > 0.5 && uStyle < 1.5) {
      // 縞：胴は背から下りる帯、脚と尾は輪、額は縦の筋
      float w = (n - 0.5) * 1.5 + (m - 0.5) * 2.4;
      float s = sin(p.z * 330.0 + w + abs(p.x) * 26.0);
      s = mix(s, sin(p.y * 400.0 + w), leg);
      s = mix(s, sin(p.z * 235.0 + w * 0.5), tail);
      float brow = sin(abs(p.x) * 560.0 + 0.9 + w * 0.3) * smoothstep(0.118, 0.13, p.y);
      s = mix(s, mix(sin(p.y * 520.0 + abs(p.x) * 260.0 + w) * 0.7, brow, step(0.118, p.y)), head);
      float spine = (1.0 - smoothstep(0.004, 0.013, abs(p.x) + (n - 0.5) * 0.006)) * smoothstep(0.05, 0.07, p.y) * (1.0 - head) * (1.0 - tail);
      c = mix(uBase * (0.85 + n * 0.3), uMark, max(smoothstep(0.05, 0.55, s), spine) * 0.92);
      float pale = max(belly, head * smoothstep(0.104, 0.097, p.y) * smoothstep(0.024, 0.013, abs(p.x) + (n - 0.5) * 0.006));
      c = mix(c, uLight, pale * 0.85);
      c = mix(c, uMark, tail * smoothstep(0.36, 0.375, p.z));
    } else if (uStyle > 1.5 && uStyle < 2.5) {
      // 三毛：左右で違う大きなぶち。腹と足先は白
      float a = cn(p * vec3(24.0, 17.0, 16.0) + vec3(4.1, 0.0, 9.2)) + (n - 0.5) * 0.12;
      float b = cn(p * vec3(20.0, 15.0, 15.0) + vec3(1.7, 6.3, 2.6)) + (n - 0.5) * 0.12;
      float keep = smoothstep(0.0, 0.03, p.y + (n - 0.5) * 0.02);
      float muzzle = head * smoothstep(0.112, 0.1, p.y + abs(p.x) * 0.25);
      c = mix(c, uLight, smoothstep(0.5, 0.54, a) * keep * (1.0 - muzzle));
      c = mix(c, uMark, smoothstep(0.55, 0.59, b) * keep * (1.0 - muzzle));
      c = mix(c, p.x > 0.0 ? uMark : uLight, head * smoothstep(0.012, 0.016, abs(p.x + 0.003)) * smoothstep(0.112, 0.12, p.y));
      c = mix(c, uMark, tail * smoothstep(0.23, 0.24, p.z + n * 0.01));
    } else if (uStyle > 2.5 && uStyle < 3.5) {
      // ハチワレ：額から口もとへ八の字に割れる白、胸・腹・足先も白
      float split = smoothstep(0.128, 0.121, p.y + abs(p.x) * 1.15 + (n - 0.5) * 0.004) * smoothstep(-0.17, -0.18, p.z);
      float chest = smoothstep(0.045, 0.03, p.y + (n - 0.5) * 0.012) * smoothstep(-0.085, -0.1, p.z) * (1.0 - head);
      float under = smoothstep(0.006, -0.008, p.y + (n - 0.5) * 0.012) * inner * (1.0 - leg);
      float sock = smoothstep(-0.07, -0.078, p.y + (n - 0.5) * 0.012 + (p.z > 0.0 ? -0.004 : 0.012));
      c = mix(c, uLight, clamp(max(max(split * head, chest), max(under, sock)), 0.0, 1.0));
    } else if (uStyle > 3.5) {
      // シャム：体温の低い所（顔・耳・足・尾）だけ濃い
      float mask = head * smoothstep(0.034, 0.02, length(p.xy - vec2(0.0, 0.106))) * smoothstep(-0.178, -0.195, p.z);
      float ears = smoothstep(0.138, 0.15, p.y);
      float ends = smoothstep(-0.045, -0.1, p.y);
      c = mix(c, uMark, clamp(max(max(mask, ears), max(ends, tail)) + (n - 0.5) * 0.12, 0.0, 1.0) * 0.94);
      c = mix(c, uLight, belly * 0.5);
    }
    // 目のふち
    float eye = length(vec3(abs(p.x) - 0.0178, p.y - 0.1165, (p.z + 0.1965) * 0.7));
    c = mix(c, c * 0.18, (1.0 - smoothstep(0.0115, 0.0145, eye)) * head);
    return c * (0.88 + n * 0.24);
  }`;

function patch(m: THREE.MeshStandardMaterial, u: CatUniforms, key: string, vertex: [string, string], fragment: (src: string) => string): void {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = `attribute vec3 aRest;\nvarying vec3 vRest;\n${vertex[0]}\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = aRest;\n${vertex[1]}`);
    s.fragmentShader = fragment(s.fragmentShader);
  };
  m.customProgramCacheKey = () => `cat-${key}`;
}

/** 肌（毛の奥に見える暗い地） */
export function skinMaterial(u: CatUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  patch(m, u, 'skin', ['', ''], (f) => (`${COAT}\n${f}`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FADE}`)
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= coat(vRest) * 0.55;'));
  return m;
}

/** 毛の層。1本ずつの毛は、体の座標を細かい升目に区切って決める */
export function furMaterial(u: CatUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0, envMapIntensity: 0.8, alphaToCoverage: true });
  patch(m, u, 'fur', [
    'attribute vec2 aShell; attribute vec3 aFlow; varying float vShell; varying float vLen;',
    `vShell = aShell.x; vLen = aShell.y;
     vec3 flow = normalize(aFlow - normal * dot(aFlow, normal) + 1e-5);
     // 根元は立ち、先へ行くほど体に沿って寝る
     transformed += aShell.y * (normal * aShell.x * 0.72 + flow * aShell.x * aShell.x * 0.95);`,
  ], (f) => (`varying float vShell; varying float vLen;\n${COAT}\n${f}`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FADE}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      // 毛は流れる向きに長い。胴は前後、脚は上下
      vec3 q = vRest * (vRest.y < -0.03 ? vec3(520.0, 300.0, 520.0) : vec3(520.0, 520.0, 260.0));
      vec3 cell = floor(q);
      float tall = 0.45 + 0.55 * ch(cell + 0.5);
      // 毛束：近くの毛どうしで長さをそろえ、束の割れ目を作る
      tall *= 0.66 + 0.5 * cn(vRest * vec3(150.0, 130.0, 95.0));
      float t = vShell / tall;
      float d = length(fract(q) - 0.5);
      float a = (1.0 - smoothstep(0.75, 1.0, t)) * (1.0 - smoothstep(0.62 - t * 0.42, 0.78 - t * 0.42, d));
      if (vLen < 0.0016) a = vShell < 0.5 ? 1.0 : 0.0;
      if (a < 0.12) discard;
      vec3 hair = coat(vRest);
      hair *= mix(0.42, 1.12, vShell);
      hair += uSheen * vec3(0.012, 0.0105, 0.0095) * vShell * vShell * (0.6 + ch(cell + 9.1));
      diffuseColor = vec4(hair, a);`)
    // 毛先は光を透かすので、輪郭がほんのり明るくなる
    .replace('#include <opaque_fragment>', `
      float rim = pow(clamp(1.0 - abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 3.0) * vShell;
      outgoingLight = outgoingLight * mix(0.62, 1.0, smoothstep(0.0, 0.25, dot(diffuseColor.rgb, vec3(0.333)))) + (hair * 0.5 + 0.004) * rim * 0.5;
      #include <opaque_fragment>`));
  return m;
}

/** 目・鼻・ひげなど、毛の無い部品にも同じ消え方をさせる */
export function withFade<T extends THREE.Material>(m: T, u: CatUniforms): T {
  m.onBeforeCompile = (s) => {
    s.uniforms.uFade = u.uFade;
    s.fragmentShader = `uniform float uFade;\n${s.fragmentShader}`.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FADE}`);
  };
  m.customProgramCacheKey = () => 'cat-fade';
  return m;
}
