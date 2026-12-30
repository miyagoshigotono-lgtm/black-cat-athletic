/**
 * ステージの配置データの型。
 * 配置データのファイルは描画・物理のモジュールに依存しない（Node から直接検算できるようにするため）。
 *
 * 座標の約束：単位はメートル、Y が上、地面の上面を y = 0 とする。
 * 箱は「上面の高さ top」と「厚み h」で指定する。底面 = top - h、中心 y = top - h / 2。
 */

export type BoxColor =
  | 'ground'
  | 'wall'
  | 'step'
  | 'platform'
  | 'fence'
  | 'furniture'
  | 'tunnel'
  | 'factory'
  | 'bush'
  | 'bark'
  | 'branch'
  | 'leaves'
  | 'rock'
  | 'boards'
  | 'cardboard'
  | 'metal'
  | 'concrete'
  | 'machine'
  | 'steel'
  | 'roof'
  | 'crate'
  | 'desk'
  | 'screen'
  | 'paper'
  | 'cloth'
  | 'wood';

export interface BoxDef {
  /** 識別名（検算ログ用） */
  name: string;
  /** 中心の X */
  x: number;
  /** 中心の Z */
  z: number;
  /** X 方向の幅 */
  w: number;
  /** Z 方向の奥行き */
  d: number;
  /** 上面の高さ */
  top: number;
  /** 厚み（Y 方向） */
  h: number;
  color: BoxColor;
  /** 地面そのもの（支持判定の対象外） */
  isGround?: boolean;
  /**
   * 横から支えられている物（木から張り出した枝など）。
   * 下からの支持の代わりに、ここに挙げた箱の側面に接していることを検算する。
   */
  attachedTo?: string[];
}

// ---------------------------------------------------------------
// 自然物の形（計算は geometry.ts）
// ---------------------------------------------------------------

/** 縦の円柱（幹） */
export interface CylinderDef {
  kind: 'cylinder';
  name: string;
  x: number;
  z: number;
  r: number;
  bottom: number;
  top: number;
  color: BoxColor;
  /** 下の物に載っている／刺さっている場合、その名前（検算用） */
  attachedTo?: string[];
}

/**
 * 傾いた板（枝・倒木）。p1・p2 は上面の中心線の両端 [x, y, z]。
 * 端は幹などに埋め込むか、地面に着ける（検算で確認）。
 */
export interface BeamDef {
  kind: 'beam';
  name: string;
  p1: [number, number, number];
  p2: [number, number, number];
  width: number;
  thickness: number;
  color: BoxColor;
  attachedTo?: string[];
  /** 歩いて上れる傾き（30°）の上限を当てはめない（動くコンベアなど） */
  steep?: boolean;
}

/** 丸い塊（葉の塊・岩）。中心 (x, y, z)、横の半径 r、縦の半径 ry。上面は平ら（乗れる） */
export interface ClumpDef {
  kind: 'clump';
  name: string;
  x: number;
  y: number;
  z: number;
  r: number;
  ry: number;
  /** 上面・下面の半径の比（既定 0.6・0.5） */
  topRatio?: number;
  bottomRatio?: number;
  color: BoxColor;
  attachedTo?: string[];
}

export type SolidDef = CylinderDef | BeamDef | ClumpDef;

/** 登れる面（金網・ツタ）。箱として置き、上面 top・厚み h で指定する */
export interface ClimbableDef {
  kind: 'climbable';
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  top: number;
  h: number;
  /** 見た目（登れる動作はどちらも同じ） */
  look: 'mesh' | 'vine';
  /**
   * 埋め込み先の箱の名前。指定すると、この面は埋め込み先の表面とぴったりそろい（はみ出さない）、
   * 埋め込み先との重なりは検算で許す。壁沿いに歩いたとき段差に引っかからないようにするため。
   */
  embeddedIn?: string;
  /**
   * true：当たり判定を持たない「登れる範囲」だけを置く（ぶつかるのは埋め込み先の形）。
   * 丸い幹に絡んだツタなど、表面が平らでない物に使う。爪の判定と登り中の面の判定にだけ使う。
   */
  sensor?: boolean;
  /**
   * 宙に吊られている物（カーテンなど）の支え。
   * 指定した箱の側面か下面に接していることを検算する。
   */
  attachedTo?: string[];
}

/** 開閉するドア。蝶番（回転軸）の位置から +X 方向（baseYaw で回転）に板が伸びる */
export interface DoorDef {
  kind: 'door';
  name: string;
  /** 蝶番の位置（板の厚みの中心線上） */
  hingeX: number;
  hingeZ: number;
  width: number;
  height: number;
  thickness: number;
  /** 床からのすき間（床と常に接触しないように） */
  bottomGap: number;
  /** 閉じた状態の向き（Y軸回り）。0 で板は +X 方向へ伸びる */
  baseYaw: number;
}

/**
 * ゴール：爪を当てるとクリアになる物。X 方向に長い向きで置く。
 * 形（当たり判定の箱）は goalParts() で求める。
 *  - cardboard：上の開いた段ボール箱（中に布、横に傘）。猫は中で丸くなる（森）
 *  - keyboard：机の上のキーボード。猫は上で丸くなる（工場の事務所）
 */
export interface GoalDef {
  kind: 'goal';
  name: string;
  /** 見た目と形（既定：段ボール） */
  look?: 'cardboard' | 'keyboard' | 'bed';
  /** 中心 */
  x: number;
  z: number;
  /** 置かれている面の高さ（机の上など。既定 0 ＝ 床） */
  baseY?: number;
  /** 外寸：X 方向の長さ・Z 方向の奥行き・高さ */
  w: number;
  d: number;
  height: number;
  /** 段ボールの厚み（keyboard では使わない） */
  wall: number;
}

/** ご飯皿：爪を当てると揺れる（反応するがクリアではない） */
export interface DishDef {
  kind: 'dish';
  name: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  /** 置く面の高さ（省略すると地面 0）。崖の上など、地面以外に置くときに使う */
  baseY?: number;
}

/**
 * スイッチ：爪で押すたびに、つながっている物（コンベアなど）が動く／止まる（可逆）。
 * 壁や機械の面に付ける板として置く。
 */
export interface SwitchDef {
  kind: 'switch';
  name: string;
  /** 盤の中心 */
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  height: number;
  /** つながっている物（コンベア・クレーンなど）の名前 */
  targets: string[];
  /** 最初から動いているか（既定：止まっている） */
  on?: boolean;
}

/**
 * 動くベルト（コンベア）。動いているとき、上に乗った猫を p1 → p2 の向きへ運ぶ。
 * 止まっているときはただの坂（急なら登れない）。p1・p2 は上面の中心線の両端。
 */
export interface ConveyorDef {
  kind: 'conveyor';
  name: string;
  p1: [number, number, number];
  p2: [number, number, number];
  width: number;
  thickness: number;
  /** 運ぶ速さ [m/s] */
  speed: number;
  on?: boolean;
  attachedTo?: string[];
}

/**
 * 押して動かせる台車。爪を当てるたびに、ずれた位置 ↔ 元の位置 を行き来する（可逆）。
 * 猫が上に乗っている間は動かない（乗ったまま運ばれない）。
 */
export interface MovableDef {
  kind: 'movable';
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  top: number;
  h: number;
  /** 押したときに動く量 */
  moveX: number;
  moveZ: number;
  /** 入れ物（タンスなど）の名前。中に収まっている状態を検算で許す */
  insideOf?: string;
}

/**
 * 天井クレーンの荷。**猫を乗せたまま**、決まった2点の間を水平に行き来する（可逆）。
 * 荷の角から下がった押しボタン（pendant）か、つながった壁のスイッチに爪を当てるたびに、反対側へ動く。
 */
export interface CarrierDef {
  kind: 'carrier';
  name: string;
  /** 荷の中心と外寸（元の位置） */
  x: number;
  z: number;
  w: number;
  d: number;
  top: number;
  h: number;
  /** 反対側までの移動量 */
  moveX: number;
  moveZ: number;
  speed: number;
  /** 桁の高さと、桁が渡っている X の範囲（見た目） */
  rail: { y: number; from: number; to: number };
  /** 押しボタンの位置（荷の中心から）と大きさ。荷の上面から立ち上がる */
  pendant: { x: number; z: number; w: number; d: number; h: number };
}

/** 押しボタンの当たり判定の箱（荷が元の位置にあるとき） */
export function pendantBox(c: CarrierDef): BoxDef {
  const p = c.pendant;
  return { name: `${c.name}の押しボタン`, x: c.x + p.x, z: c.z + p.z, w: p.w, d: p.d, top: c.top + p.h, h: p.h, color: 'metal' };
}

export type InteractableDef = ClimbableDef | DoorDef | GoalDef | DishDef | SwitchDef | ConveyorDef | MovableDef | CarrierDef;

/** コンベアの形（検算と組み立てでは、傾いた板と同じ扱いにする） */
export function conveyorBeam(c: ConveyorDef): BeamDef {
  return {
    kind: 'beam', name: c.name, p1: c.p1, p2: c.p2, width: c.width, thickness: c.thickness,
    color: 'metal', steep: true, ...(c.attachedTo ? { attachedTo: c.attachedTo } : {}),
  };
}

/** ステージ全体 */
export interface StageDef {
  id: string;
  /** 表示名 */
  name: string;
  boxes: readonly BoxDef[];
  /** 自然物の形（幹・枝・葉の塊・岩） */
  solids?: readonly SolidDef[];
  interactables: readonly InteractableDef[];
  /** 開始地点（猫の足元）と向き（0 で -Z を向く） */
  start: { x: number; y: number; z: number; facing: number };
  /** 背景色（空） */
  sky: number;
  /**
   * 導入演出でカメラが通る点（ゴールのそば → ここ → 猫）。
   * 壁を突き抜けないよう、窓の外・屋根の上などを順に指定する。
   */
  introPath?: ReadonlyArray<readonly [number, number, number]>;
  /** 地面に 1m 間隔の目盛りを出すか（検証用） */
  showGrid?: boolean;
}

/**
 * ゴールを構成する箱。
 *  - keyboard：薄い板 1 枚（机の上に載る）
 *  - cardboard：底・左右の壁・前後の壁。底は壁の内側に収め、壁と重ならないようにする
 * baseY は置かれている面の高さ（机の上など）。
 */
export function goalParts(g: GoalDef): BoxDef[] {
  const base = g.baseY ?? 0;
  const look = g.look ?? 'cardboard';
  if (look === 'keyboard') {
    return [{ name: `${g.name}・本体`, x: g.x, z: g.z, w: g.w, d: g.d, top: base + g.height, h: g.height, color: 'desk' }];
  }
  if (look === 'bed') {
    // 猫ベッド：低いクッション1枚（縁は見た目だけ）
    return [{ name: `${g.name}・クッション`, x: g.x, z: g.z, w: g.w, d: g.d, top: base + g.height, h: g.height, color: 'cloth' }];
  }
  const hw = g.w / 2;
  const hd = g.d / 2;
  const t = g.wall;
  const innerW = g.w - 2 * t;
  const innerD = g.d - 2 * t;
  const color = 'cardboard' as const;
  return [
    { name: `${g.name}・底`, x: g.x, z: g.z, w: innerW, d: innerD, top: base + t, h: t, color },
    { name: `${g.name}・左壁`, x: g.x - hw + t / 2, z: g.z, w: t, d: g.d, top: base + g.height, h: g.height, color },
    { name: `${g.name}・右壁`, x: g.x + hw - t / 2, z: g.z, w: t, d: g.d, top: base + g.height, h: g.height, color },
    { name: `${g.name}・奥壁`, x: g.x, z: g.z - hd + t / 2, w: innerW, d: t, top: base + g.height, h: g.height, color },
    { name: `${g.name}・手前壁`, x: g.x, z: g.z + hd - t / 2, w: innerW, d: t, top: base + g.height, h: g.height, color },
  ];
}
