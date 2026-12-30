/**
 * ステージの寸法・高さ・接地の検算（npm run verify:course）。
 *
 * 全ステージ共通：
 *  1. 地面より下に潜っている箱がないか
 *  2. 宙に浮いている箱がないか（底面が地面 y=0、または他の箱の上面に接し XZ で重なる。
 *     横から支えられる物（枝など）は attachedTo の箱の側面に接していること）
 *  3. 箱同士がめり込んでいないか（接しているのは可）
 *  4. 地面の範囲からはみ出していないか
 *  5. 開始地点で猫が箱と重ならないか（どの向きでも重ならないよう、回転の外接円で判定）
 * 自然物（幹・傾いた枝・丸い塊）：
 *  6. 宙に浮いていないか（地面に着く、または attachedTo の物に刺さる／載る）
 *  7. 地面の範囲・開始地点・歩ける傾き（枝 30° 以下）、軸にそろった箱（塀など）にめり込まないか
 * 検証コース：隙間・トンネル・通路・机・ドアの開閉
 * 森：3つのルート（ツタ／倒木／岩）で、跳ぶ距離と高さが猫のジャンプで届くか、塀に当たらないか、樹冠に頭が当たらないか
 *   （実際に通れるかは、ブラウザでのルート自動テストで確かめる）
 *
 * 登れる面・ゴールの段ボール・ご飯皿も、動かない箱として 1〜5 に含める（当たり判定の無い登れる範囲は除く）。
 */
import { CAT_WIDTH, CAT_HEIGHT, CAT_LENGTH } from '../src/greybox/protoCourseData.ts';
import { catParams, CAT_SHAPE } from '../src/player/CatParams.ts';
import { PROTO_STAGE } from '../src/greybox/protoStage.ts';
import { FOREST_STAGE } from '../src/stages/forest/forestData.ts';
import { FACTORY_STAGE } from '../src/stages/factory/factoryData.ts';
import { HOUSE_STAGE } from '../src/stages/house/houseData.ts';
import { goalParts, conveyorBeam, pendantBox, type BoxDef, type DoorDef, type StageDef, type SolidDef, type InteractableDef } from '../src/stages/stageTypes.ts';
import * as THREE from 'three';
import { INTRO_TENSION, introPoints } from '../src/camera/introPoints.ts';
import { solidAabb, pointInSolid, beamFrame, beamOverlapsBox, clumpTopRadius, type Vec3 } from '../src/stages/geometry.ts';

/** 歩ける枝の傾きの上限 [度]（CatParams の滑り始める角度 30°） */
const MAX_WALK_SLOPE = 30;

const EPS = 1e-6;
/** 猫の能力（ゲーム本体と同じ値を CatParams から読む） */
const JUMP_HEIGHT = catParams.jumpHeight;
const GRAVITY = catParams.gravity;
/**
 * 跳べる・跳べないは「走っているとき」を基準に調べる。
 * 歩き（1.0）でしか届かない所は作れるが、走り（3.0）で届いてしまう近道は見逃せないため、
 * 猫にできる最大＝走りの速さで判定する。
 */
const MOVE_SPEED = catParams.runSpeed;
/** 段差を乗り上げられる高さ。跳んだ頂点からさらにこれだけ上に乗れる */
const AUTOSTEP = CAT_SHAPE.autostepHeight;

interface Aabb {
  minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number;
}

function aabb(b: BoxDef): Aabb {
  return {
    minX: b.x - b.w / 2, maxX: b.x + b.w / 2,
    minY: b.top - b.h, maxY: b.top,
    minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2,
  };
}

/** 区間の重なり量（負なら離れている、0 なら接している） */
function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.min(a1, b1) - Math.max(a0, b0);
}

const fmt = (v: number) => Number(v.toFixed(4)).toString();

const catTurnDiameter = Math.hypot(CAT_WIDTH, CAT_LENGTH);

/** 重なってよい組（登れる面の埋め込み、引き出しと入れ物） */
function allowedOverlap(stage: StageDef, a: string, b: string): boolean {
  return stage.interactables.some((d) => {
    const host = d.kind === 'climbable' ? d.embeddedIn : d.kind === 'movable' ? d.insideOf : undefined;
    if (!host) return false;
    return (d.name === a && host === b) || (d.name === b && host === a);
  });
}

/** 箱として検算する物すべて（配置の箱＋登れる面＋ゴール＋皿＋スイッチ＋台車） */
/**
 * その点の真下に、ちょうどその高さの箱の上面があるか。
 * 森の「台地」のように地面以外の面の上に岩や倒木を置くときの、接地判定に使う。
 */
function restsOnBox(stage: StageDef, x: number, z: number, y: number): boolean {
  return allBoxes(stage).some((b) => {
    const c = aabb(b);
    return Math.abs(c.maxY - y) < 0.03 && x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ;
  });
}

/** 何度も呼ばれるので、ステージごとに1回だけ組み立てる */
const boxCache = new WeakMap<StageDef, BoxDef[]>();
function allBoxes(stage: StageDef): BoxDef[] {
  const known = boxCache.get(stage);
  if (known) return known;
  const list: BoxDef[] = [...stage.boxes];
  boxCache.set(stage, list);
  for (const d of stage.interactables) {
    if (d.kind === 'climbable' && !d.sensor) {
      list.push({
        name: d.name, x: d.x, z: d.z, w: d.w, d: d.d, top: d.top, h: d.h, color: 'fence',
        ...(d.attachedTo ? { attachedTo: d.attachedTo } : {}),
      });
    }
    if (d.kind === 'goal') list.push(...goalParts(d));
    if (d.kind === 'dish') list.push({ name: d.name, x: d.x, z: d.z, w: d.radius * 2, d: d.radius * 2, top: (d.baseY ?? 0) + d.height, h: d.height, color: 'metal' });
    if (d.kind === 'switch') list.push({ name: d.name, x: d.x, z: d.z, w: d.w, d: d.d, top: d.y + d.height / 2, h: d.height, color: 'metal', attachedTo: [] });
    if (d.kind === 'movable') list.push({ name: d.name, x: d.x, z: d.z, w: d.w, d: d.d, top: d.top, h: d.h, color: 'metal' });
    // クレーンの荷：天井から吊られているので、支えは要らない。通り道は checkCarriers で調べる
    if (d.kind === 'carrier') list.push({ name: d.name, x: d.x, z: d.z, w: d.w, d: d.d, top: d.top, h: d.h, color: 'crate', attachedTo: [] }, pendantBox(d));
  }
  return list;
}

/** 傾いた板として検算する物すべて（自然物＋コンベア） */
function allSolids(stage: StageDef): SolidDef[] {
  const extra = stage.interactables
    .filter((d): d is Extract<InteractableDef, { kind: 'conveyor' }> => d.kind === 'conveyor')
    .map(conveyorBeam);
  return [...(stage.solids ?? []), ...extra];
}

/**
 * 導入演出のカメラが、箱や自然物の中を通り抜けないか。
 * ゲームと同じ曲線を細かくたどり、どの物からも INTRO_CLEAR 以上離れていることを確かめる。
 * 最後の点（プレイ用カメラ）は、スマホとパソコンの両方の距離で調べる。
 */
const INTRO_CLEAR = 0.07;
function checkIntro(stage: StageDef, boxes: BoxDef[], errors: string[], infos: string[]): void {
  const goal = stage.interactables.find((d) => d.kind === 'goal');
  if (!goal || goal.kind !== 'goal' || !stage.introPath) return;
  const s = stage.start;
  let nearest = Infinity;
  let near = '';
  const hits = new Set<string>();
  for (const dist of [1.45, 1.8]) {
    const pitch = 0.35;
    const pts = introPoints([goal.x, (goal.baseY ?? 0) + goal.height, goal.z], stage.introPath).map((p) => new THREE.Vector3(...p));
    pts.push(new THREE.Vector3(
      s.x + Math.sin(s.facing) * Math.cos(pitch) * dist, s.y + 0.22 + Math.sin(pitch) * dist, s.z + Math.cos(s.facing) * Math.cos(pitch) * dist,
    ));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', INTRO_TENSION);
    for (let i = 0; i <= 4000; i++) {
      const p = curve.getPoint(i / 4000);
      const at = `(${[p.x, p.y, p.z].map((v) => v.toFixed(2)).join(', ')})`;
      for (const b of boxes) {
        const a = aabb(b);
        const d = Math.hypot(
          Math.max(a.minX - p.x, 0, p.x - a.maxX), Math.max(a.minY - p.y, 0, p.y - a.maxY), Math.max(a.minZ - p.z, 0, p.z - a.maxZ),
        );
        if (d < nearest) { nearest = d; near = b.name; }
        if (d < INTRO_CLEAR && !hits.has(b.name)) { hits.add(b.name); errors.push(`導入演出のカメラが ${b.name} に当たる ${at}`); }
      }
      for (const o of allSolids(stage)) {
        if (pointInSolid([p.x, p.y, p.z], o, INTRO_CLEAR) && !hits.has(o.name)) { hits.add(o.name); errors.push(`導入演出のカメラが ${o.name} に当たる ${at}`); }
      }
    }
  }
  infos.push(`導入演出のカメラ：いちばん近い物まで ${nearest.toFixed(2)}（${near}）`);
}

function verifyStage(stage: StageDef, extra: (ctx: Ctx) => void): boolean {
  const boxes = allBoxes(stage);
  const errors: string[] = [];
  const infos: string[] = [];
  const byName = (n: string): Aabb => {
    const b = boxes.find((o) => o.name === n);
    if (!b) throw new Error(`箱が見つからない: ${n}`);
    return aabb(b);
  };
  const ground = boxes.find((b) => b.isGround);
  if (!ground) throw new Error(`${stage.name}: 地面が無い`);
  const g = aabb(ground);

  checkIntro(stage, boxes, errors, infos);

  // 1〜2. 潜り込み・支持
  for (const b of boxes) {
    if (b.w <= 0 || b.d <= 0 || b.h <= 0) errors.push(`${b.name}: 寸法が0以下`);
    if (b.isGround) continue;
    const a = aabb(b);
    if (a.minY < -EPS) {
      errors.push(`${b.name}: 底面 ${fmt(a.minY)} が地面(0)より下`);
      continue;
    }
    if (b.attachedTo) {
      for (const n of b.attachedTo) {
        const c = byName(n);
        const ox = overlap(a.minX, a.maxX, c.minX, c.maxX);
        const oy = overlap(a.minY, a.maxY, c.minY, c.maxY);
        const oz = overlap(a.minZ, a.maxZ, c.minZ, c.maxZ);
        // ちょうど1軸で接し（重なり 0）、残り2軸で重なっていること
        const touching = [ox, oy, oz].filter((o) => Math.abs(o) < EPS).length === 1
          && [ox, oy, oz].filter((o) => o > EPS).length === 2;
        if (!touching) errors.push(`${b.name}: ${n} の側面に接していない（横からの支持が無い）`);
      }
      infos.push(`${b.name}: ${b.attachedTo.join('・')} から張り出し（底面 ${fmt(a.minY)}）`);
      continue;
    }
    if (Math.abs(a.minY) < EPS) continue; // 地面に接地
    // 埋め込まれた登れる面（金網）・入れ物の中の引き出しは、入れ物が支えている
    if (stage.interactables.some((d) => d.name === b.name
      && ((d.kind === 'climbable' && d.embeddedIn) || (d.kind === 'movable' && d.insideOf)))) continue;
    const supporters = boxes.filter((o) => {
      if (o === b) return false;
      const c = aabb(o);
      return Math.abs(c.maxY - a.minY) < EPS
        && overlap(a.minX, a.maxX, c.minX, c.maxX) > EPS
        && overlap(a.minZ, a.maxZ, c.minZ, c.maxZ) > EPS;
    });
    // 梁や幹の上に載っている物（猫ベッドなど）も支えとして認める
    const onSolid = allSolids(stage).some((o) => {
      const sa = solidAabb(o);
      return Math.abs(sa.maxY - a.minY) < 0.02
        && b.x > sa.minX && b.x < sa.maxX && b.z > sa.minZ && b.z < sa.maxZ;
    });
    if (supporters.length === 0 && !onSolid) errors.push(`${b.name}: 底面 ${fmt(a.minY)} を支える物がない（宙に浮いている）`);
  }

  // 3. めり込み
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = aabb(boxes[i]);
      const c = aabb(boxes[j]);
      const ox = overlap(a.minX, a.maxX, c.minX, c.maxX);
      const oy = overlap(a.minY, a.maxY, c.minY, c.maxY);
      const oz = overlap(a.minZ, a.maxZ, c.minZ, c.maxZ);
      if (ox > EPS && oy > EPS && oz > EPS && !allowedOverlap(stage, boxes[i].name, boxes[j].name)) {
        errors.push(`${boxes[i].name} と ${boxes[j].name} がめり込んでいる（${fmt(ox)} × ${fmt(oy)} × ${fmt(oz)}）`);
      }
    }
  }

  // 4. 地面の範囲
  for (const b of boxes) {
    const a = aabb(b);
    if (a.minX < g.minX - EPS || a.maxX > g.maxX + EPS || a.minZ < g.minZ - EPS || a.maxZ > g.maxZ + EPS) {
      errors.push(`${b.name}: 地面の範囲からはみ出している`);
    }
  }

  // 5. 開始地点
  const s = stage.start;
  const r = catTurnDiameter / 2;
  for (const b of boxes) {
    if (b.isGround) continue;
    const a = aabb(b);
    if (overlap(a.minX, a.maxX, s.x - r, s.x + r) > EPS
      && overlap(a.minY, a.maxY, s.y, s.y + CAT_HEIGHT) > EPS
      && overlap(a.minZ, a.maxZ, s.z - r, s.z + r) > EPS) {
      errors.push(`開始地点の猫が ${b.name} と重なっている`);
    }
  }

  // 当たり判定の無い登れる範囲（センサー）：丸い幹の表面にかかっていること
  for (const d of stage.interactables) {
    if (d.kind !== 'climbable' || !d.sensor) continue;
    const host = stage.solids?.find((o) => o.name === d.embeddedIn);
    if (!host || host.kind !== 'cylinder') { errors.push(`${d.name}：埋め込み先の幹（円柱）が無い`); continue; }
    // 範囲の手前の面（幹の外側）までの距離が、幹の半径〜半径+3cm にあること
    const dirX = d.x - host.x, dirZ = d.z - host.z;
    const dirLen = Math.hypot(dirX, dirZ);
    const front = dirLen + (Math.abs(dirZ) >= Math.abs(dirX) ? d.d : d.w) / 2;
    const ok = front >= host.r - EPS && front <= host.r + 0.03 && Math.abs(d.top - host.top) < EPS && d.w <= host.r * 2;
    if (!ok) errors.push(`${d.name}：幹の表面にかかっていない（手前の面まで ${fmt(front)}、幹の半径 ${host.r}）`);
    else infos.push(`${d.name}：${host.name} の表面に登れる範囲（手前の面まで ${fmt(front)}、半径 ${host.r}、上端 = 股 ${host.top}）`);
  }

  // 埋め込んだ登れる面：埋め込み先の中に収まり、どれか1面が埋め込み先の表面とそろう（はみ出し・段差なし）
  for (const d of stage.interactables) {
    if (d.kind !== 'climbable' || !d.embeddedIn || d.sensor) continue;
    const a = byName(d.name);
    const h = byName(d.embeddedIn);
    const inside = a.minX >= h.minX - EPS && a.maxX <= h.maxX + EPS && a.minY >= h.minY - EPS
      && a.maxY <= h.maxY + EPS && a.minZ >= h.minZ - EPS && a.maxZ <= h.maxZ + EPS;
    const flush = [a.minX - h.minX, a.maxX - h.maxX, a.minZ - h.minZ, a.maxZ - h.maxZ].some((v) => Math.abs(v) < EPS);
    if (!inside) errors.push(`${d.name}：${d.embeddedIn} からはみ出している（歩くと段差に引っかかる）`);
    else if (!flush) errors.push(`${d.name}：${d.embeddedIn} の表面とそろっていない（爪が届かない）`);
    else infos.push(`${d.name}：${d.embeddedIn} に埋め込み、表面がそろっている（段差なし）`);
  }

  checkSolids(stage, boxes, errors, infos);
  checkCarriers(stage, boxes, errors, infos);

  extra({ stage, boxes, byName, errors, infos });

  console.log(`\n=== ${stage.name}（箱 ${boxes.length} 個）===`);
  for (const i of infos) console.log('  ' + i);
  if (errors.length > 0) {
    for (const e of errors) console.error('  ✗ ' + e);
    return false;
  }
  console.log('  ✓ 潜り込み・浮き・めり込み・はみ出しなし');
  return true;
}

/** クレーンの荷：猫を乗せて端から端まで動くあいだ、荷と猫の通り道に何も無いこと */
function checkCarriers(stage: StageDef, boxes: BoxDef[], errors: string[], infos: string[]): void {
  for (const d of stage.interactables) {
    if (d.kind !== 'carrier') continue;
    const m = 0.05;
    const minX = d.x - d.w / 2 + Math.min(0, d.moveX) - m, maxX = d.x + d.w / 2 + Math.max(0, d.moveX) + m;
    const minZ = d.z - d.d / 2 + Math.min(0, d.moveZ) - m, maxZ = d.z + d.d / 2 + Math.max(0, d.moveZ) + m;
    const minY = d.top - d.h - m, maxY = d.top + JUMP_HEIGHT + CAT_HEIGHT;
    const hits = (a: Aabb): boolean => overlap(a.minX, a.maxX, minX, maxX) > EPS && overlap(a.minY, a.maxY, minY, maxY) > EPS && overlap(a.minZ, a.maxZ, minZ, maxZ) > EPS;
    for (const b of boxes) if (!b.name.startsWith(d.name) && hits(aabb(b))) errors.push(`${d.name}の通り道に ${b.name} がある`);
    for (const s of allSolids(stage)) if (hits(solidAabb(s))) errors.push(`${d.name}の通り道に ${s.name} がある`);
    infos.push(`${d.name}：${fmt(Math.hypot(d.moveX, d.moveZ))} m を ${d.speed} m/s で行き来する。通り道（${fmt(minY)}〜${fmt(maxY)}）に何も無い`);
  }
}

/** 自然物（幹・傾いた枝・丸い塊）の共通チェック */
function checkSolids(stage: StageDef, boxes: BoxDef[], errors: string[], infos: string[]): void {
  const solids = allSolids(stage);
  if (solids.length === 0) return;
  const find = (n: string): SolidDef | undefined => solids.find((o) => o.name === n);
  const ground = boxes.find((b) => b.isGround)!;
  const g = aabb(ground);

  for (const s of solids) {
    const a = solidAabb(s);
    // 地面の範囲・地面より下
    if (a.minX < g.minX - EPS || a.maxX > g.maxX + EPS || a.minZ < g.minZ - EPS || a.maxZ > g.maxZ + EPS) {
      errors.push(`${s.name}: 地面の範囲からはみ出している`);
    }
    if (a.minY < -0.02) errors.push(`${s.name}: 地面より下に潜っている（最下点 ${fmt(a.minY)}）`);

    // 支え（自然物どうしでも、箱（壁・機械など）に刺さっていてもよい）
    const hostBoxes: BoxDef[] = [];
    const hosts = (s.attachedTo ?? []).map((n) => {
      const h = find(n);
      if (!h) {
        const box = boxes.find((o) => o.name === n);
        if (box) hostBoxes.push(box);
        else errors.push(`${s.name}: 支えの ${n} が見つからない`);
      }
      return h;
    }).filter((h): h is SolidDef => !!h);
    /** 点が支えの箱の中にあるか */
    const inHostBox = (p: Vec3, margin = 0.03): boolean => hostBoxes.some((b) => {
      const c = aabb(b);
      return p[0] >= c.minX - margin && p[0] <= c.maxX + margin
        && p[1] >= c.minY - margin && p[1] <= c.maxY + margin
        && p[2] >= c.minZ - margin && p[2] <= c.maxZ + margin;
    });
    if (s.kind === 'cylinder') {
      if (Math.abs(s.bottom) > EPS) {
        // 下の幹の上面に載る（自分の中心が上面の円の中）か、箱の上面に載る
        const onCylinder = hosts.some((h) => h.kind === 'cylinder' && Math.abs(h.top - s.bottom) < EPS && Math.hypot(h.x - s.x, h.z - s.z) < h.r);
        const onBox = boxes.some((b) => {
          const c = aabb(b);
          return Math.abs(c.maxY - s.bottom) < EPS && s.x > c.minX && s.x < c.maxX && s.z > c.minZ && s.z < c.maxZ;
        });
        if (!onCylinder && !onBox) errors.push(`${s.name}: 底 ${s.bottom} を支える物が無い（宙に浮いている）`);
      }
    } else if (s.kind === 'clump') {
      const onGround = Math.abs(s.y - s.ry) < 0.01 || restsOnBox(stage, s.x, s.z, s.y - s.ry);
      const held = hosts.some((h) => {
        if (h.kind === 'cylinder') return pointInSolid([h.x, h.top, h.z], s);
        if (h.kind === 'beam') return pointInSolid(h.p1, s) || pointInSolid(h.p2, s);
        return false;
      });
      if (!onGround && !held) errors.push(`${s.name}: 地面にも支えにも着いていない（宙に浮いている）`);
    } else {
      // 傾いた枝：各端が地面に着く（上面の高さ = 厚み程度）か、支えの中にある
      const f = beamFrame(s);
      for (const [label, end] of [['始点', s.p1], ['終点', s.p2]] as Array<[string, Vec3]>) {
        const onGround = end[1] - s.thickness < 0.02 || restsOnBox(stage, end[0], end[2], end[1] - s.thickness);
        const inHost = hosts.some((h) => pointInSolid(end, h, 0.03)) || inHostBox(end);
        if (!onGround && !inHost) {
          // 片持ち（片方の端だけ支えられた枝）は、もう片方の端が支えの中にあれば可
          const other = end === s.p1 ? s.p2 : s.p1;
          const otherHeld = hosts.some((h) => pointInSolid(other, h, 0.03)) || inHostBox(other);
          if (!otherHeld) errors.push(`${s.name}: ${label}が宙に浮いている`);
        }
      }
      if (!s.steep && f.slopeDeg > MAX_WALK_SLOPE) errors.push(`${s.name}: 傾き ${fmt(f.slopeDeg)}° は歩けない（上限 ${MAX_WALK_SLOPE}°）`);
    }

    // 開始地点の猫と重ならない
    const st = stage.start;
    const r = catTurnDiameter / 2;
    if (overlap(a.minX, a.maxX, st.x - r, st.x + r) > EPS && overlap(a.minY, a.maxY, st.y, st.y + CAT_HEIGHT) > EPS
      && overlap(a.minZ, a.maxZ, st.z - r, st.z + r) > EPS) {
      errors.push(`開始地点の猫が ${s.name} と重なっている`);
    }

    // 軸にそろった箱（塀・壁など）にめり込まない（支えに指定した箱は、刺さっていてよい）
    for (const b of boxes) {
      if (b.isGround) continue;
      if ((s.attachedTo ?? []).includes(b.name)) continue;
      const bb = aabb(b);
      let hit: boolean;
      if (s.kind === 'beam') {
        hit = beamOverlapsBox(s, [b.x, b.top - b.h / 2, b.z], [b.w / 2, b.h / 2, b.d / 2]);
      } else {
        hit = overlap(a.minX, a.maxX, bb.minX, bb.maxX) > EPS && overlap(a.minY, a.maxY, bb.minY, bb.maxY) > EPS
          && overlap(a.minZ, a.maxZ, bb.minZ, bb.maxZ) > EPS;
      }
      if (hit) errors.push(`${s.name} が ${b.name} にめり込んでいる`);
    }
  }
  // --- 梁の途中が柱で塞がれていないか ---
  // 到達の調べは梁を「端から端まで歩ける」とみなすので、途中に立つ柱はここで見つける。
  // （工場のダクト（東）が柱に貫かれて通れないのに、検算もテストも通っていたことがある）
  for (const s of solids) {
    if (s.kind !== 'beam' || s.steep) continue;
    const dx = s.p2[0] - s.p1[0];
    const dz = s.p2[2] - s.p1[2];
    const len = Math.hypot(dx, dz);
    if (len < EPS) continue;
    for (const c of solids) {
      if (c.kind !== 'cylinder') continue;
      const along = ((c.x - s.p1[0]) * dx + (c.z - s.p1[2]) * dz) / len;
      // 端に立つ柱（枝の付け根の幹など）は、梁を分断しないので数えない
      if (along - c.r < CAT_LENGTH || along + c.r > len - CAT_LENGTH) continue;
      const topY = s.p1[1] + ((s.p2[1] - s.p1[1]) * along) / len;
      if (c.top < topY + AUTOSTEP || c.bottom > topY + CAT_HEIGHT) continue;
      const side = Math.abs((c.x - s.p1[0]) * dz - (c.z - s.p1[2]) * dx) / len;
      // 柱の脇に残る幅。猫の体の中心が梁の上に載ったまま、体の半分が柱に触れずに通れるか
      const room = s.width / 2 + side - c.r;
      if (side - c.r < s.width / 2 && room < CAT_WIDTH / 2 + 0.05) {
        errors.push(`${s.name} の途中が ${c.name} で塞がれている（脇に残る幅 ${fmt(room)}）`);
      }
    }
  }
  infos.push(`自然物 ${solids.length} 個：浮き・はみ出し・塀などへのめり込みなし、枝の傾きは ${MAX_WALK_SLOPE}° 以下`);
}

// ---------------------------------------------------------------
// 到達できる足場の調べ（どこからどこへ跳べるかをたどる）
// ---------------------------------------------------------------

/** 立てる面（上面）と、その上の代表点 */
interface Surface {
  name: string;
  points: Vec3[];
}

/** 猫が跳んで進める水平距離（rise が負なら、跳ばずに歩いて落ちる場合も考える） */
function reachFor(rise: number): number {
  const jump = jumpReach(rise);
  if (rise >= 0) return jump;
  // 跳ばずに端から落ちる：高さの差 |rise| を落ちる間に進む距離
  const fall = MOVE_SPEED * Math.sqrt((2 * -rise) / GRAVITY);
  return Math.max(jump, fall);
}

/**
 * 面の上に代表点を並べる（端から 5cm 内側まで必ず含める）。
 * 端まで点を置かないと、広い面の縁から跳べるかを見落とす。
 */
function sampleRange(min: number, max: number, step = 0.5): number[] {
  const inset = Math.min(0.05, (max - min) / 2);
  const a = min + inset;
  const b = max - inset;
  const n = Math.max(1, Math.ceil((b - a) / step));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(a + ((b - a) * i) / n);
  return out;
}

/** 円周上の点（中心＋半径 r の輪） */
function ringPoints(x: number, y: number, z: number, r: number, n = 8): Vec3[] {
  const pts: Vec3[] = [[x, y, z]];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]);
  }
  return pts;
}

/** 到達の調べ方（ステージごとに違う所） */
interface ReachSetup {
  /** 地面の点をどの足場に入れるか（塀の手前／奥、建物の中／外 など） */
  region: (x: number, z: number) => string;
  /** 足場にしない箱（高い壁・天井など） */
  skipBox: (b: BoxDef) => boolean;
  /** 地面の点の間隔 [m] */
  groundStep?: number;
  /** 使えないことにする足場（道が2本以上あるかを確かめるとき） */
  ban?: RegExp;
}

/** ステージの「立てる面」を集める */
function collectSurfaces(stage: StageDef, setup: ReachSetup): Surface[] {
  const out: Surface[] = [];
  // ゴールや登れる面の上にも立てるので、箱として扱う物すべてを見る
  const regions = new Map<string, Vec3[]>();
  const ground = stage.boxes.find((b) => b.isGround)!;
  const g = aabb(ground);
  const step = setup.groundStep ?? 1;
  const solidHere = allBoxes(stage).filter((b) => !b.isGround && b.top - b.h < 0.2 && b.top > 0.2);
  for (let x = g.minX + step / 2; x < g.maxX; x += step) {
    for (let z = g.minZ + step / 2; z < g.maxZ; z += step) {
      // 箱が置かれている所には立てない
      if (solidHere.some((b) => Math.abs(x - b.x) < b.w / 2 + 0.1 && Math.abs(z - b.z) < b.d / 2 + 0.1)) continue;
      const name = setup.region(x, z);
      const list = regions.get(name) ?? [];
      list.push([x, 0, z]);
      regions.set(name, list);
    }
  }
  for (const [name, points] of regions) out.push({ name, points });

  for (const b of allBoxes(stage)) {
    if (b.isGround || setup.skipBox(b)) continue;
    if (b.w < 0.12 || b.d < 0.12) continue; // 細すぎて猫が立てない（机の脚・画面など）
    const pts: Vec3[] = [];
    for (const x of sampleRange(b.x - b.w / 2, b.x + b.w / 2)) {
      for (const z of sampleRange(b.z - b.d / 2, b.z + b.d / 2)) {
        pts.push([x, b.top, z]);
      }
    }
    if (pts.length > 0) out.push({ name: b.name, points: pts });
  }

  for (const s of allSolids(stage)) {
    // 急なベルト（止まっていると立てない）は足場にしない。動かしたときのつながりは extraEdges で渡す
    if (s.kind === 'beam' && s.steep) continue;
    if (s.kind === 'cylinder') {
      out.push({ name: s.name, points: ringPoints(s.x, s.top, s.z, s.r * 0.6) });
    } else if (s.kind === 'clump') {
      out.push({ name: s.name, points: ringPoints(s.x, s.y + s.ry, s.z, clumpTopRadius(s) * 0.8) });
    } else {
      // 枝・倒木：上面の中心線を刻む
      const pts: Vec3[] = [];
      const steps = Math.max(2, Math.ceil(Math.hypot(s.p2[0] - s.p1[0], s.p2[1] - s.p1[1], s.p2[2] - s.p1[2]) / 0.3));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        pts.push([
          s.p1[0] + (s.p2[0] - s.p1[0]) * t,
          s.p1[1] + (s.p2[1] - s.p1[1]) * t,
          s.p1[2] + (s.p2[2] - s.p1[2]) * t,
        ]);
      }
      out.push({ name: s.name, points: pts });
    }
  }
  return setup.ban ? out.filter((o) => !setup.ban!.test(o.name)) : out;
}

/** a から b へ移れるか（歩いて渡る／跳ぶ／落ちる）。塀などに遮られる線は通さない */
function canMove(stage: StageDef, a: Surface, b: Surface): { ok: boolean; gap: number; rise: number } {
  let best = { ok: false, gap: Infinity, rise: 0 };
  for (const pa of a.points) {
    for (const pb of b.points) {
      const gap = Math.hypot(pb[0] - pa[0], pb[2] - pa[2]);
      const rise = pb[1] - pa[1];
      if (rise > JUMP_HEIGHT - 0.15) continue;
      const walkable = gap < 0.12 && Math.abs(rise) < 0.13;
      if (!walkable && gap > reachFor(rise) - 0.25) continue;
      if (blocked(stage, pa, pb)) continue;
      if (gap < best.gap) best = { ok: true, gap, rise };
      // 歩いて渡れる所が見つかれば、それ以上は調べない（広い面どうしの総当たりを避ける）
      if (best.ok && best.gap < 0.12) return best;
    }
  }
  return best;
}

/**
 * a から b へ移るとき、途中で箱にぶつかるか。
 * 直線ではなく実際の道筋をたどる：水平は等速 MOVE_SPEED、上下は初速と重力で決まる。
 * 「跳ぶ」「歩く（同じ高さ）」「跳ばずに落ちる」を試し、どれか通れれば通れるとみなす。
 */
function blocked(stage: StageDef, a: Vec3, b: Vec3): boolean {
  const rise = b[1] - a[1];
  if (!arcBlocked(stage, a, b, 'jump')) return false;
  if (Math.abs(rise) <= 0.13 && !arcBlocked(stage, a, b, 'walk')) return false;
  if (rise < 0 && !arcBlocked(stage, a, b, 'fall')) return false;
  return true;
}

/** 道筋を細かく刻み、猫の体（高さ 0.26）が箱と重なる所があるか調べる */
function arcBlocked(stage: StageDef, a: Vec3, b: Vec3, mode: 'jump' | 'walk' | 'fall'): boolean {
  const dist = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const v0 = mode === 'jump' ? Math.sqrt(2 * GRAVITY * JUMP_HEIGHT) : 0;
  const tEnd = dist / MOVE_SPEED;
  // 目的の高さまで下りてくる時刻（そこで着地する）
  const disc = v0 * v0 + 2 * GRAVITY * (a[1] - b[1]);
  const tLand = mode === 'walk' || disc < 0 ? tEnd : (v0 + Math.sqrt(disc)) / GRAVITY;
  /**
   * 跳ばずに落ちる場合、着地までに水平距離が足りなければ、そもそも b へは届かない。
   * ここを「ぶつからなかった＝通れる」と答えてしまうと、
   * 「落ち始めてすぐ着地する」短い道筋しか調べずに、その先にある塀をすり抜けたことになる。
   */
  if (mode === 'fall' && tLand + 1e-9 < tEnd) return true;
  const tMax = Math.max(tEnd, Math.min(tLand, tEnd + 2));
  // 短い距離を高く跳ぶとき、薄い物（ふすまなど）を飛び越して見落とさないよう、時間でも刻む
  const steps = Math.max(8, Math.ceil((dist + Math.abs(b[1] - a[1])) / 0.04), Math.ceil(tMax / 0.008));
  // 通り道の近くの箱だけを見る（毎回すべての箱を調べると遅い）
  const near = allBoxes(stage).filter((box) => {
    if (box.isGround) return false;
    const bb = aabb(box);
    return bb.maxX > Math.min(a[0], b[0]) - 0.2 && bb.minX < Math.max(a[0], b[0]) + 0.2
      && bb.maxZ > Math.min(a[2], b[2]) - 0.2 && bb.minZ < Math.max(a[2], b[2]) + 0.2
      && bb.maxY > Math.min(a[1], b[1]) - 0.1;
  });
  for (let i = 1; i < steps; i++) {
    const t = (i / steps) * tMax;
    if (t > tLand + 1e-9) break; // 着地した
    const f = tEnd > 1e-9 ? Math.min(1, t / tEnd) : 1;
    const x = a[0] + (b[0] - a[0]) * f;
    const z = a[2] + (b[2] - a[2]) * f;
    const y = mode === 'walk' ? a[1] : a[1] + v0 * t - 0.5 * GRAVITY * t * t;
    for (const box of near) {
      const bb = aabb(box);
      // 端ちょうどを通る道もぶつかるとみなす（塀の端と茂みの境目をすり抜けないように）。
      // 上面がその時の足元より 12cm 以上高く（またげない）、体（高さ 0.26）と重なっていればぶつかる
      if (x > bb.minX - 0.01 && x < bb.maxX + 0.01
        && z > bb.minZ - 0.01 && z < bb.maxZ + 0.01
        && bb.maxY > y + 0.12 && bb.minY < y + CAT_HEIGHT - 0.03) return true;
    }
  }
  return false;
}

/**
 * 地面（手前）から順にたどり、何回の移動で各足場へ行けるかを調べる。
 * extraEdges：ツタのように、跳ぶ以外の方法でつながる所（[登り口, 登り切り先]）。
 */
const moveCache = new WeakMap<StageDef, Map<string, boolean>>();
function reachability(stage: StageDef, setup: ReachSetup, startName: string, extraEdges: Array<[string, string]>): Map<string, string[]> {
  const surfaces = collectSurfaces(stage, setup);
  const index = new Map(surfaces.map((s, i) => [s.name, i]));
  const edges: number[][] = surfaces.map(() => []);
  // 足場どうしのつながりは、使えない足場を変えて何度も調べても同じなので、控えておく
  let known = moveCache.get(stage);
  if (!known) moveCache.set(stage, known = new Map());
  for (let i = 0; i < surfaces.length; i++) {
    for (let j = 0; j < surfaces.length; j++) {
      if (i === j) continue;
      const key = `${surfaces[i].name}>${surfaces[j].name}`;
      let ok = known.get(key);
      if (ok === undefined) known.set(key, ok = canMove(stage, surfaces[i], surfaces[j]).ok);
      if (ok) edges[i].push(j);
    }
  }
  for (const [from, to] of extraEdges) {
    const i = index.get(from);
    const j = index.get(to);
    if (i !== undefined && j !== undefined) edges[i].push(j);
  }
  // 各足場へ「どうたどり着いたか」（開始地点からの並び）を覚えておく
  const route = new Map<string, string[]>();
  const startIndex = index.get(startName);
  if (startIndex === undefined) throw new Error('開始の足場が見つからない: ' + startName);
  const queue = [startIndex];
  route.set(startName, [startName]);
  while (queue.length > 0) {
    const i = queue.shift()!;
    const here = route.get(surfaces[i].name)!;
    for (const j of edges[i]) {
      if (route.has(surfaces[j].name)) continue;
      route.set(surfaces[j].name, [...here, surfaces[j].name]);
      queue.push(j);
    }
  }
  return route;
}

/** 足場までの移動回数（たどり着けなければ undefined） */
function moves(route: Map<string, string[]>, name: string): number | undefined {
  const r = route.get(name);
  return r ? r.length - 1 : undefined;
}

interface Ctx {
  stage: StageDef;
  boxes: BoxDef[];
  byName: (n: string) => Aabb;
  errors: string[];
  infos: string[];
}

// ---------------------------------------------------------------
// 検証コース固有
// ---------------------------------------------------------------
function protoChecks({ stage, boxes, byName, errors, infos }: Ctx): void {
  const gap1 = byName('隙間塀2').minX - byName('隙間塀1').maxX;
  const gap2 = byName('隙間塀3').minX - byName('隙間塀2').maxX;
  infos.push(`猫：幅 ${fmt(CAT_WIDTH)}、高さ ${fmt(CAT_HEIGHT)}、長さ ${fmt(CAT_LENGTH)}（振り向くのに必要な幅 ${fmt(catTurnDiameter)}）`);
  infos.push(`隙間1：幅 ${fmt(gap1)} → ${gap1 > CAT_WIDTH ? '通れる' : '通れない'}`);
  infos.push(`隙間2：幅 ${fmt(gap2)} → ${gap2 > CAT_WIDTH ? '通れる' : '通れない'}`);
  if (!(gap1 > CAT_WIDTH)) errors.push('隙間1は通れる想定だが猫の幅以下');
  if (!(gap2 < CAT_WIDTH)) errors.push('隙間2は通れない想定だが猫の幅以上');

  const tunnelWidth = byName('トンネル右壁').minX - byName('トンネル左壁').maxX;
  const tunnelHeight = byName('トンネル天井').minY;
  const tunnelPass = tunnelWidth > CAT_WIDTH && tunnelHeight > CAT_HEIGHT;
  infos.push(`トンネル：内寸 幅 ${fmt(tunnelWidth)} × 高さ ${fmt(tunnelHeight)} → ${tunnelPass ? '通れる' : '通れない'}、中で${tunnelWidth > catTurnDiameter ? '振り向ける' : '振り向けない'}`);
  if (!tunnelPass) errors.push('トンネルを猫が通れない');

  const cw = byName('通路東壁').minX - byName('通路西壁').maxX;
  const cw2 = byName('通路北壁').minZ - byName('通路南壁').maxZ;
  infos.push(`L字通路：幅 ${fmt(cw)} / ${fmt(cw2)} → 中で${Math.min(cw, cw2) > catTurnDiameter ? '振り向ける' : '振り向けない'}`);

  const tableUnder = byName('机・天板').minY;
  infos.push(`机：天板の下 ${fmt(tableUnder)} → ${tableUnder > CAT_HEIGHT ? 'くぐれる' : 'くぐれない'}`);

  // ドア：閉 → ±90° の開閉で壁に当たらないか（板の輪郭を細かく分けた点で判定）
  for (const door of stage.interactables.filter((d): d is DoorDef => d.kind === 'door')) {
    const bottom = door.bottomGap;
    const top = door.bottomGap + door.height;
    const corners = (angle: number) => {
      const yaw = door.baseYaw + angle;
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      const pts: Array<[number, number]> = [];
      for (const lx of [0, door.width]) for (const lz of [-door.thickness / 2, door.thickness / 2]) {
        // Y軸回りの回転：x' = x cos + z sin、z' = -x sin + z cos
        pts.push([door.hingeX + lx * c + lz * sn, door.hingeZ - lx * sn + lz * c]);
      }
      return pts;
    };
    const hitsBox = (angle: number): string | null => {
      const cs = corners(angle);
      const order = [0, 1, 3, 2, 0];
      for (let e = 0; e < 4; e++) {
        const [ax, az] = cs[order[e]], [bx, bz] = cs[order[e + 1]];
        for (let t = 0; t <= 1.0001; t += 0.05) {
          const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
          for (const b of boxes) {
            if (b.isGround) continue;
            const a = aabb(b);
            if (px > a.minX + EPS && px < a.maxX - EPS && pz > a.minZ + EPS && pz < a.maxZ - EPS
              && top > a.minY + EPS && bottom < a.maxY - EPS) return b.name;
          }
        }
      }
      return null;
    };
    let blocked: string | null = null;
    for (let deg = -90; deg <= 90; deg += 2) {
      const hit = hitsBox((deg * Math.PI) / 180);
      if (hit) { blocked = `${deg}° で ${hit}`; break; }
    }
    if (blocked) errors.push(`${door.name}：開閉の途中で壁に当たる（${blocked}）`);
    else infos.push(`${door.name}：閉 → ±90° の開閉で壁に当たらない`);
  }
}

// ---------------------------------------------------------------
// 森固有：ルートと近道
// ---------------------------------------------------------------
/** 高さ rise だけ上の足場へ跳び移るとき、空中で進める水平距離（走りながらのジャンプ） */
function jumpReach(rise: number): number {
  const v = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
  // rise + ½gt² − vt = 0 の大きい方の解（上昇して下りてくる途中で rise の高さを通る時刻）
  const disc = v * v - 2 * GRAVITY * rise;
  if (disc < 0) return 0;
  const t = (v + Math.sqrt(disc)) / GRAVITY;
  return MOVE_SPEED * t;
}


/** 到達の調べの結果を、決めごとと照らし合わせる（ステージ共通） */
interface Expect {
  /** ここからここへ、これより少ない手数で行けたら近道 */
  goal: string; atLeast: number;
  /** 途中の要所。必ずどれかを通ること（組ごとに） */
  through?: string[][];
  /** 行けないと困る所 */
  reach: string[];
}
function expectRoute(ctx: Ctx, route: Map<string, string[]>, e: Expect): void {
  const { errors, infos } = ctx;
  infos.push('到達できるまでの移動回数：' + e.reach.map((k) => `${k} ${moves(route, k) ?? '×'}`).join('、'));
  for (const k of e.reach) if (!route.has(k)) errors.push(`${k} へ行けない`);
  const path = route.get(e.goal);
  if (!path) { errors.push(`ゴール（${e.goal}）へ行けない`); return; }
  infos.push(`ゴールまで最短 ${path.length - 1} 回の移動：${path.join(' → ')}`);
  if (path.length - 1 < e.atLeast) errors.push(`ゴールへ ${path.length - 1} 回で行けてしまう（近道がある。${e.atLeast} 回以上にする）`);
  infos.push(`立てる場所のうち ${route.size} か所へ到達できる（行き止まりを含む）`);
}

/** 指定した足場を使えないことにして、それでも goal へ行けるか（道が2本以上あることの確かめ） */
function without(stage: StageDef, setup: ReachSetup, start: string, edges: Array<[string, string]>, banned: RegExp, goal: string): string[] | undefined {
  const r = reachability(stage, { ...setup, ban: banned }, start, edges.filter(([a, b]) => !banned.test(a) && !banned.test(b)));
  if (!r.has(goal) && process.env.TRACE) console.log(`（${start} から行ける所：${[...r.keys()].join('、')}）`);
  return r.get(goal);
}

function forestChecks(ctx: Ctx): void {
  const { stage, byName, errors, infos } = ctx;
  const fence = byName('板塀');
  const setup: ReachSetup = {
    region: (_x, z) => (z > fence.maxZ ? '裏庭' : '沢の底'),
    skipBox: (b) => b.name.startsWith('茂み') || b.name === '工場の壁',
    groundStep: 0.5,
  };
  const ivy: Array<[string, string]> = [['裏庭', 'ツタの木・幹']];
  const goal = '段ボール・底';
  const route = reachability(stage, setup, '裏庭', ivy);
  expectRoute(ctx, route, {
    goal, atLeast: 9,
    reach: ['ツタの木・幹', '小屋の屋根', '荷台の丸太', '板塀', '沢の底', '岸・北', '②の木・幹', '③の木・幹', '大クスノキの枝1', '大クスノキの枝6', '排水口3', '台地', '社の段'],
  });

  // どの段にも道が2本以上あること：1本ずつ塞いで、残りで行けるかを見る
  const others: Array<[string, string, RegExp, string]> = [
    ['塀：ツタだけ', '裏庭', /小屋の屋根|荷台の丸太$/, '板塀'],
    ['塀：小屋だけ', '裏庭', /ツタの木|荷台の丸太$/, '板塀'],
    ['塀：軽トラだけ', '裏庭', /ツタの木|小屋の屋根/, '板塀'],
    ['石垣：大クスノキ（下から）', '岸・北', /排水口|②の|③の/, '台地'],
    ['石垣：大クスノキ（塀の上から、地面に降りずに）', '板塀', /排水口|^岸|沢の底|^大クスノキの枝[123]$/, '台地'],
    ['石垣：排水口', '岸・北', /大クスノキ/, '台地'],
    ['石段：柵の下', '台地', /社の岩$/, '社の段'],
    ['石段：脇の岩', '台地', /石段/, '社の段'],
    ['沢から裏庭へ戻る', '岸・南', /ツタの木/, '裏庭'],
  ];
  for (const [label, from, ban, to] of others) {
    const p = without(stage, setup, from, ivy, ban, to);
    if (p) infos.push(`${label}：${p.length - 1} 回（${p.join(' → ')}）`);
    else errors.push(`${label}：行けない`);
  }
  // 塀の面・石垣の面・石段の段は、跳んでも越えられない
  if (fence.maxY <= JUMP_HEIGHT + AUTOSTEP) errors.push('板塀が低く、地面から跳び乗れてしまう');
  if (byName('台地').maxY - byName('岸・北').maxY <= JUMP_HEIGHT + AUTOSTEP) errors.push('石垣が低く、岸から跳び乗れてしまう');
  const step = byName('社の段').maxY - byName('台地').maxY;
  if (step <= JUMP_HEIGHT + AUTOSTEP) errors.push(`社の段が ${fmt(step)} しかなく、そのまま跳び乗れてしまう`);
  // 柵の下は、猫だけがくぐれる
  const under = byName('通行止めの柵').minY - byName('台地').maxY;
  infos.push(`通行止めの柵の下：${fmt(under)}（猫の高さ ${CAT_HEIGHT}）`);
  if (!(under > CAT_HEIGHT + 0.04 && under < 0.45)) errors.push('柵の下の高さが合わない');
  checkBox(ctx);
}

/** 段ボールに猫が入るか */
function checkBox({ stage, errors, infos }: Ctx): void {
  const goal = stage.interactables.find((d) => d.kind === 'goal');
  if (!goal || goal.kind !== 'goal') { errors.push('ゴールが無い'); return; }
  const iw = goal.w - 2 * goal.wall;
  const id = goal.d - 2 * goal.wall;
  infos.push(`ゴール：段ボールの内寸 ${fmt(iw)} × ${fmt(id)}（猫 ${CAT_LENGTH} × ${CAT_WIDTH} が丸まって入る）`);
  if (!(iw > CAT_LENGTH + 0.02 && id > CAT_WIDTH + 0.02)) errors.push('段ボールに猫が入らない');
}

// ---------------------------------------------------------------
// 工場：床からゴール（事務所のキーボード）まで行けるか
// ---------------------------------------------------------------
function factoryChecks(ctx: Ctx): void {
  const { stage, byName, errors, infos } = ctx;
  const setup: ReachSetup = {
    // 地面は「工場の中」と「屋外」に分ける（壁は blocked() が遮る。シャッターの下だけ通れる）
    region: (x, z) => (x > -14 && x < 6 && z > -7 && z < 20 ? '工場の床' : '屋外の地面'),
    // 壁・シャッター・屋根の上には立てない
    skipBox: (b) => /^工場・(?!北壁（東の口の下）)|^事務所・(?!2階の床)|^工場の屋根|^屋根の換気|^事務所の屋根|の押しボタン$|ボタン$|^排気ダクトの(横|天井)/.test(b.name),
  };
  const crane = stage.interactables.find((d) => d.kind === 'carrier')!;
  if (crane.kind !== 'carrier') return;
  // 呼び寄せた荷へ、棚の上から跳べるか（荷は北に停まっているので、つながりとして渡す）
  const rack = byName('棚西4.2');
  const load = { south: crane.z + crane.moveZ + crane.d / 2, rise: crane.top - rack.maxY };
  const jump = rack.minZ - load.south;
  infos.push(`呼び寄せた吊り荷：棚から ${fmt(jump)} 先・+${fmt(load.rise)}（届く距離 ${fmt(jumpReach(load.rise))}）`);
  if (!(jump > 0.3 && load.rise <= JUMP_HEIGHT - 0.15 && jump < jumpReach(load.rise) - 0.25)) errors.push('棚の上から吊り荷へ跳べない');
  const edges: Array<[string, string]> = [['棚西4.2', '吊り荷'], ['吊り荷', '棚西4.2']];

  const goal = 'キーボード・本体';
  const start = '屋外の地面';
  const route = reachability(stage, setup, start, edges);
  expectRoute(ctx, route, {
    goal, atLeast: 13,
    reach: ['工場の床', '棚西4.2', '吊り荷', 'プレス機', '横引きダクト', 'キャットウォーク', '排気ダクトの底', '渡り屋根', '庇1', '庇2', '庇3', '庇（東）', '窓台', '事務所・2階の床', '中2階の物置'],
  });
  const path = route.get(goal);
  if (path && !path.includes('庇（東）')) errors.push('庇を通らずに窓へ行けてしまう：' + path.join(' → '));

  const others: Array<[string, string, RegExp, string]> = [
    ['棚を跳んで登る', '工場の床', /フォーク|作業台|旋盤|工作機械|プレス機/, 'キャットウォーク'],
    ['フォークリフトから棚へ', '工場の床', /^棚東0\.7|^棚西1\.4|作業台|旋盤|工作機械|プレス機/, 'キャットウォーク'],
    ['機械の頭づたい（クレーンを使わない）', '工場の床', /^棚|吊り荷/, 'キャットウォーク'],
    ['外へ：東の口 → 渡り屋根 → 室外機', 'キャットウォーク', /排気ダクト/, '庇1'],
    ['事務室へ：小窓を抜ける', '事務所・2階の床', /^$/, goal],
    ['屋外に落ちてもシャッターから戻れる', '屋外の地面', /^$/, '工場の床'],
  ];
  for (const [label, from, ban, to] of others) {
    const p = without(stage, setup, from, edges, ban, to);
    if (p) infos.push(`${label}：${p.length - 1} 回（${p.join(' → ')}）`);
    else errors.push(`${label}：行けない`);
  }
  // 外の地面から、工場の中を通らずに渡り屋根へは上がれない
  const outside = without(stage, setup, start, edges, /工場の床/, '渡り屋根') ?? without(stage, setup, start, edges, /工場の床/, '渡り屋根（東）');
  if (outside) errors.push('工場に入らずに渡り屋根へ上がれてしまう：' + outside.join(' → '));
  // 庇を踏み外しても、短く戻れる
  for (const roof of ['渡り屋根', '渡り屋根（東）']) {
    const p = without(stage, setup, roof, edges, /キャットウォーク|工場の床/, '庇1');
    if (!p) errors.push(`${roof} に落ちると庇へ戻れない`);
    else infos.push(`${roof} に落ちても ${p.length - 1} 回で庇へ戻れる（${p.join(' → ')}）`);
    if (without(stage, setup, roof, edges, /^庇|キャットウォーク/, '窓台')) errors.push(`${roof} から庇を通らずに窓へ行けてしまう`);
  }
  // 荷物のある段は、真上の段とのすき間に猫が入れないこと（荷の上を歩いて抜けられない）
  for (const b of stage.boxes.filter((o) => /（棚[東西]/.test(o.name) && o.h > 1)) {
    const above = stage.boxes.filter((o) => /^棚[東西]\d/.test(o.name) && o.x === stage.boxes.find((r) => b.name.includes(`（${r.name}・`))?.x && o.top - o.h > b.top - 0.01)
      .map((o) => o.top - o.h - b.top).sort((a, c) => a - c)[0];
    if (above !== undefined && above >= CAT_HEIGHT) errors.push(`${b.name} の上に猫が入れてしまう（すき間 ${fmt(above)}）`);
  }
  // 腹ばいで抜ける所の寸法
  const duct = { w: byName('排気ダクトの横（東）').minX - byName('排気ダクトの横（西）').maxX, h: byName('排気ダクトの天井').minY - byName('排気ダクトの底').maxY };
  infos.push(`排気ダクトの内のり：${fmt(duct.w)} × ${fmt(duct.h)}（猫 ${CAT_WIDTH} × ${CAT_HEIGHT}）`);
  if (!(duct.w > CAT_WIDTH + 0.2 && duct.h > CAT_HEIGHT + 0.1)) errors.push('排気ダクトを猫が通れない');
  const win = byName('事務所・窓の上').minY - byName('窓台').maxY;
  infos.push(`事務所の窓：高さ ${fmt(win)}`);
  if (!(win > CAT_HEIGHT + 0.3)) errors.push('窓の開口が猫に対して低い');
}

/** 家：庭から入って、梁の上の猫ベッドまで行けるか */
function houseChecks(ctx: Ctx): void {
  const { stage, byName, errors, infos } = ctx;
  const setup: ReachSetup = {
    region: (x, z) => (x > -8 && x < 8 && z > -7 && z < 6.5 && !(x > 0 && z > 5) && !(x < -6.8 && z > 5) ? '床下' : '庭'),
    skipBox: (b) => /^家・|^家の屋根|^間仕切り|^基礎|^束|^窓ガラス|^網戸|^ふすま|^敷居$|の束\d/.test(b.name),
    groundStep: 0.35,
  };
  const hatch: [string, string] = ['床下', '台所の床'];
  const rope: [string, string] = ['茶だんす', '2階の床（北）'];
  const fusuma: [string, string] = ['居間の床', '北の間の床'];
  const drawer: [string, string] = ['2階の床（北西）', 'タンス'];
  const edges = [hatch, rope, fusuma, drawer];
  const goal = '猫ベッド・クッション';
  const route = reachability(stage, setup, '庭', edges);
  expectRoute(ctx, route, {
    goal, atLeast: 11,
    reach: ['床下', '縁側', '居間の床', '台所の床', '北の間の床', '玄関の床', '壁の棚2', '茶だんす', '箱階段8', '2階の床（北）', '渡り廊下', 'タンス', '廊下の本棚（高い）', '西の梁（南北）', '中の梁（西）', '南の梁（中）', '中の梁（東）'],
  });
  const only = (...keep: Array<[string, string]>): Array<[string, string]> => keep;
  const others: Array<[string, string, Array<[string, string]>, RegExp, string]> = [
    ['家へ：網戸のすき間', '庭', only(), /^床下/, '居間の床'],
    ['家へ：床下から台所の穴', '庭', only(hatch), /^縁側/, '台所の床'],
    ['2階へ：壁の棚', '居間の床', only(), /茶だんす|箱階段/, '渡り廊下'],
    ['2階へ：麻ひもの柱', '居間の床', only(rope), /壁の棚|箱階段/, '2階の床（北）'],
    ['2階へ：ふすまの奥の箱階段', '居間の床', only(fusuma), /壁の棚|茶だんす/, '2階の床（北）'],
    ['梁へ：箪笥の引き出し', '2階の床（北）', only(drawer), /本棚/, goal],
    ['梁へ：廊下の本棚', '渡り廊下', only(), /タンス/, goal],
  ];
  for (const [label, from, use, ban, to] of others) {
    const p = without(stage, setup, from, use, ban, to);
    if (p) infos.push(`${label}：${p.length - 1} 回（${p.join(' → ')}）`);
    else errors.push(`${label}：行けない`);
  }
  // 仕掛けを使わないと行けないこと
  const slip = without(stage, setup, '居間の床', only(), /^2階|^渡り|茶だんす|壁の棚/, '北の間の床');
  if (slip) errors.push('ふすまを開けずに北の間へ行けてしまう：' + slip.join(' → '));
  if (without(stage, setup, '2階の床（北）', only(), /本棚/, goal)) errors.push('引き出しも本棚も使わずに梁へ行けてしまう');
  if (without(stage, setup, '中の梁（西）', only(), /^南の梁/, goal)) errors.push('梁を跳び移らずに猫ベッドへ行けてしまう');
  // 手すりから梁へは届かない
  const rail = byName('手すり（南）').maxY;
  const beamTop = Math.max(...(stage.solids ?? []).filter((s) => s.kind === 'beam').map((s) => s.p1[1]));
  infos.push(`梁の天端 ${fmt(beamTop)}（手すり ${fmt(rail)} からの到達上限 ${fmt(rail + JUMP_HEIGHT)}）`);
  if (beamTop <= rail + JUMP_HEIGHT) errors.push('手すりから梁へ直接跳べてしまう');
  // すき間の寸法
  const gap = byName('家・南壁（東）').minX - byName('網戸').maxX;
  const under = byName('居間の床').minY;
  infos.push(`網戸のすき間：${fmt(gap)}、床下の高さ：${fmt(under)}、縁の下：${fmt(byName('縁側').minY)}（猫 ${CAT_WIDTH} × ${CAT_HEIGHT}）`);
  if (!(gap > CAT_WIDTH + 0.1)) errors.push('網戸のすき間が狭すぎて通れない');
  if (!(under > CAT_HEIGHT + 0.05)) errors.push('床下を猫がくぐれない');
  const holeX = byName('台所の床（北東）').minX - byName('台所の床（北西）').maxX;
  const holeZ = byName('台所の床').minZ - byName('台所の床（奥）').maxZ;
  infos.push(`床下収納の穴：${fmt(holeX)} × ${fmt(holeZ)}（猫の長さ ${CAT_LENGTH}）`);
  if (!(holeX > catTurnDiameter && holeZ > catTurnDiameter)) errors.push('床下収納の穴が猫に対して狭い');
}

const ok = [
  verifyStage(PROTO_STAGE, protoChecks),
  verifyStage(FOREST_STAGE, forestChecks),
  verifyStage(FACTORY_STAGE, factoryChecks),
  verifyStage(HOUSE_STAGE, houseChecks),
].every(Boolean);
if (!ok) {
  console.error('\n✗ 検算エラーあり');
  process.exit(1);
}
console.log('\n✓ 全ステージ検算OK');
