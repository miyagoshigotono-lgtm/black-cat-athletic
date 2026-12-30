import * as THREE from 'three';

/**
 * 「計算できない明るさ（NaN）」の対策。
 *
 * 形を作る途中で長さ 0 の法線が残ると、その1画素の明るさが NaN になり、
 * にじみ（ブルーム）が画面じゅうへ広げて、画面全体が真っ黒になる（竹で実際に起きた）。
 *  1. repairNormals：長さ 0 の法線を、その三角形の向きで埋める
 *  2. 下の書き換え：それでも NaN が出たら、その画素だけ黒にして外へ広げない
 */
THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace(
  'gl_FragColor = vec4( outgoingLight',
  'if ( ! ( outgoingLight.r + outgoingLight.g + outgoingLight.b < 1.0e6 ) ) outgoingLight = vec3( 0.0 );\ngl_FragColor = vec4( outgoingLight',
);

/** 場面の中の、長さ 0 の法線を直す。直した数を返す */
export function repairNormals(scene: THREE.Object3D): number {
  let fixed = 0;
  const done = new Set<THREE.BufferGeometry>();
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  scene.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!(o as THREE.Mesh).isMesh || !g || done.has(g)) return;
    done.add(g);
    const n = g.getAttribute('normal');
    const p = g.getAttribute('position');
    if (!n || !p) return;
    const bad = new Map<number, THREE.Vector3>();
    for (let i = 0; i < n.count; i++) {
      const l = n.getX(i) ** 2 + n.getY(i) ** 2 + n.getZ(i) ** 2;
      if (!(l > 1e-8)) bad.set(i, new THREE.Vector3());
    }
    if (!bad.size) return;
    const idx = g.getIndex();
    const count = idx ? idx.count : p.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const v = [0, 1, 2].map((k) => (idx ? idx.getX(i + k) : i + k));
      if (!v.some((k) => bad.has(k))) continue;
      a.fromBufferAttribute(p, v[0]);
      b.fromBufferAttribute(p, v[1]).sub(a);
      c.fromBufferAttribute(p, v[2]).sub(a);
      b.cross(c);
      for (const k of v) bad.get(k)?.add(b);
    }
    for (const [i, v] of bad) {
      if (v.lengthSq() < 1e-16) v.set(0, 1, 0);
      v.normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    n.needsUpdate = true;
    fixed += bad.size;
  });
  return fixed;
}
