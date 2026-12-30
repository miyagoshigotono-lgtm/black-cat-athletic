import * as THREE from 'three';
import type { Game } from '../core/Game';
import { ROUTES, type Step } from './routes';

/**
 * ルートの自動テスト（開発時のみ。本番ビルドには含めない）。
 * 猫を自動操作（目標地点へ歩く・跳ぶ・ツタを登る）して、各ルートで塀の向こうまで行けるかを確かめる。
 * 物理は描画と関係なく固定刻みで直接進めるので、画面が止まっていても動く。
 * 使い方：ブラウザのコンソールで  await runRouteTests()
 */

const DT = 1 / 60;
type Debug = Game['debug'];

class Bot {
  private readonly tmp = new THREE.Vector3();
  readonly log: string[] = [];
  /**
   * 走っているか。猫はふだん走っていて、歩くボタンを押している間だけ遅くなる。
   * コースの跳躍はすべて走り（3.0）を前提に引いてあるので、ふだんは走り。
   * 細い枝や梁の上など、行き過ぎると落ちる所だけ歩き（1.0）に落とす。
   */
  private running = true;

  constructor(private readonly g: Debug) {}

  /** 以後の移動を走りにする／歩きにする */
  setRunning(on: boolean): void {
    this.running = on;
    this.g.input.walkHeld = !on;
  }

  get pos(): THREE.Vector3 {
    return this.g.cat.getFootPosition(this.tmp).clone();
  }

  private step(): void {
    this.g.interactions.fixedUpdate(DT, this.g.input);
    this.g.cat.fixedUpdate(DT, this.g.input, 0); // カメラの水平角 0：前 = -Z
    this.g.physics.step(DT);
  }

  /** 目標 (x, z) の方へスティックを倒す */
  private steer(x: number, z: number): number {
    const p = this.pos;
    const dx = x - p.x;
    const dz = z - p.z;
    const d = Math.hypot(dx, dz);
    this.g.input.walkHeld = !this.running;
    if (d > 1e-4) {
      this.g.input.moveX = dx / d;
      this.g.input.moveY = -dz / d;
    }
    return d;
  }

  private release(): void {
    this.g.input.moveX = 0;
    this.g.input.moveY = 0;
  }

  start(x: number, y: number, z: number, facing = 0): void {
    this.g.cat.facing = facing;
    this.g.cat.teleport({ x, y, z });
    this.wait(0.3);
  }

  wait(sec: number): void {
    this.release();
    for (let i = 0; i < Math.round(sec / DT); i++) this.step();
  }

  /** 目標へ歩く。着いたら 'ok'、進めなくなったら 'stuck'、時間切れは 'timeout' */
  goto(x: number, z: number, tol = 0.12, timeout = 6): 'ok' | 'stuck' | 'timeout' {
    let t = 0;
    let last = this.pos;
    let still = 0;
    while (t < timeout) {
      if (this.steer(x, z) < tol) { this.release(); return 'ok'; }
      this.step();
      t += DT;
      const p = this.pos;
      still = p.distanceTo(last) < 0.004 ? still + DT : 0;
      last = p;
      if (still > 0.4) { this.release(); return 'stuck'; }
    }
    this.release();
    return 'timeout';
  }

  /** 目標の方へ走りながら跳び、着地するまで目標へスティックを倒し続ける */
  /**
   * 目標の方へ跳ぶ。
   * @param mode run：いまの勢いのまま跳ぶ（遠くへ届く）／stand：勢いを消してその場から跳ぶ（狭い足場用）
   */
  jumpToward(x: number, z: number, timeout = 3, mode: 'run' | 'stand' = 'run'): void {
    if (mode === 'stand') {
      // 勢いを消してその場から跳ぶ（狭い足場用）
      this.release();
      for (let i = 0; i < 10 && this.g.cat.velocity.lengthSq() > 0.04; i++) this.step();
      this.steer(x, z);
      this.step();
    } else {
      // 少し助走してから跳ぶ（立ち止まったまま跳ぶと届かないため）
      for (let i = 0; i < 8; i++) {
        this.steer(x, z);
        const p = this.pos;
        const dx = x - p.x;
        const dz = z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        const v = this.g.cat.velocity;
        if ((v.x * dx + v.z * dz) / d > 1.5) break;
        this.step();
      }
    }
    this.g.input.pressJump();
    let t = 0;
    let airborne = false;
    let landed = 0;
    while (t < timeout) {
      const left = this.steer(x, z);
      // その場からの跳躍では、真上に来たら倒す量をゆるめて行き過ぎないようにする（人の指と同じ）
      if (mode === 'stand' && left < 0.4) { const k = left / 0.4; this.g.input.moveX *= k; this.g.input.moveY *= k; }
      this.step();
      t += DT;
      // 縁をかすめた一瞬を着地と取り違えないよう、続けて足が着いているかを見る
      if (!this.g.cat.grounded) { airborne = true; landed = 0; }
      else if (airborne && ++landed >= 3) break;
    }
    this.g.input.releaseJump();
    // 着地した直後も少しだけ目標へ入力を続ける（縁に乗っただけで止まると落ちるため）。
    // 狭い足場（stand）では踏み外すので、その場に止める
    if (mode === 'run') { for (let i = 0; i < 6; i++) { this.steer(x, z); this.step(); } }
    this.release();
    // 着地して落ち着くまで待つ（次の跳躍を空中で始めないため）
    let settled = 0;
    let t2 = 0;
    while (t2 < 1.0 && settled < 6) {
      this.step();
      t2 += DT;
      settled = this.g.cat.grounded ? settled + 1 : 0;
    }
    this.wait(0.1);
  }

  /** 目の前の登れる面に体を押し当てて登り切る（爪は使わない）。向きは (dirX, dirZ) */
  climb(dirX = 0, dirZ = -1, timeout = 8): boolean {
    let t = 0;
    this.g.input.moveX = dirX;
    this.g.input.moveY = -dirZ;
    // 押し当てて登り始めるのを待つ
    while (t < 1 && !this.g.cat.isClimbing) { this.step(); t += DT; }
    if (!this.g.cat.isClimbing) { this.release(); return false; }
    // 張り付いたら、上方向の入力に切り替えて登る（登り中は上下＝登り降り）
    this.g.input.moveX = 0;
    this.g.input.moveY = 1;
    while (t < timeout && this.g.cat.isClimbing) { this.step(); t += DT; }
    this.release();
    this.wait(0.4);
    return !this.g.cat.isClimbing;
  }

  /** 跳びついてから登る（床からは届かない高さの、登れる面） */
  leap(dirX: number, dirZ: number): boolean {
    this.g.input.walkHeld = true;
    this.g.input.moveX = dirX;
    this.g.input.moveY = -dirZ;
    this.step();
    this.g.input.pressJump();
    for (let t = 0; t < 1.2 && !this.g.cat.isClimbing; t += DT) this.step();
    this.g.input.releaseJump();
    return this.g.cat.isClimbing && this.climb(dirX, dirZ);
  }

  /** 届くまで何回か跳んでみる（際どい跳躍の確認用）。届いたら true */
  jumpUntil(x: number, z: number, minY: number, tries = 3, mode: 'run' | 'stand' = 'run'): boolean {
    for (let i = 0; i < tries; i++) {
      this.jumpToward(x, z, 3, mode);
      if (this.pos.y >= minY) return true;
    }
    return false;
  }

  /**
   * その場で目標の方へ向き直る。
   * 爪は鼻先の前に当たるので、引き出しのように「隣に立って横を向いて使う物」は
   * 歩いて行っただけでは向きがそろわない。CatController と同じ式で facing を決める。
   */
  face(x: number, z: number): void {
    const p = this.pos;
    this.g.cat.facing = Math.atan2(-(x - p.x), -(z - p.z));
    this.release();
    this.step();
  }

  claw(): void {
    this.g.input.pressClaw();
    this.step();
    this.g.input.releaseClaw();
    this.log.push('  爪 → ' + this.g.interactions.lastResult);
    this.wait(0.1);
  }

  /** 通るはずの足場に乗れていなかった所（1つでもあれば、ゴールに着いても不合格） */
  readonly missed: string[] = [];

  /**
   * いまの位置を記録する。
   * @param expectY その時点で乗っているはずの足場の高さ。0.3 以上ずれていたら道を外れたとみなす。
   *   途中で落ちても、たまたま別の道でゴールに着くことがある（工場ルートBで実際に起きた）ため。
   */
  note(label: string, expectY?: number): void {
    const p = this.pos;
    const off = expectY !== undefined && Math.abs(p.y - expectY) > 0.3;
    if (off) this.missed.push(label);
    this.log.push(`${label}：(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}) ${this.g.cat.mode}${off ? ` ← ✗ 高さ ${expectY} のはず` : ''}`);
  }

  /** 歩いた後の位置だけを残す（道を外れたときの手がかり） */
  trace(label: string): void {
    const p = this.pos;
    this.log.push(`  ${label}（${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}）`);
  }

  /** 結果の1行。道を外れていたら、ゴールに着いていても ✗ にする */
  verdict(result: string): string {
    return this.missed.length > 0 ? `✗ 道を外れた（${this.missed.join('、')}）／${result}` : result;
  }
}

/**
 * 急な斜面を「跳んで登れない」ことの確認（不具合の再発防止）。
 *
 * 斜面の下に猫を置き、上り方向へ走りながらジャンプを繰り返して、高さが上がらないことを見る。
 * 以前は、立てない角度の面でも足元の判定が働かず、ジャンプを連打するとどんな斜面でも
 * 登れてしまっていた（止まっているコンベアを登ってスイッチを無視できた）。
 *
 * @param limit 跳び終わったあと猫がいてよい高さの上限。これを超えていたら登れてしまっている
 */
function cannotClimb(g: Debug, label: string, from: [number, number, number], toward: [number, number], limit: number): string {
  const bot = new Bot(g);
  bot.start(from[0], from[1], from[2]);
  for (let i = 0; i < 6; i++) bot.jumpToward(toward[0], toward[1], 2);
  const y = bot.pos.y;
  return `${label}：${y <= limit ? '✓ 登れない' : '✗ 登れてしまう'}（跳んだ後の高さ ${y.toFixed(2)} / 上限 ${limit}）`;
}

/** 道順の1手を実行する */
function act(bot: Bot, s: Step): void {
  switch (s[0]) {
    case 'run': case 'walk':
      bot.setRunning(s[0] === 'run');
      bot.trace(`${s[0]} ${s[1]}, ${s[2]}：${bot.goto(s[1], s[2], s[3] ?? (s[0] === 'run' ? 0.22 : 0.1), 14)}`);
      return;
    case 'jump': case 'hop':
      bot.setRunning(true);
      bot.jumpUntil(s[1], s[2], s[3] - 0.12, 3, s[0] === 'hop' ? 'stand' : 'run');
      bot.note(s[4], s[3]);
      return;
    case 'climb': {
      const ok = bot.climb(s[1], s[2]);
      bot.note(`${s[4]}（${ok ? '登り切り' : '失敗'}）`, s[3]);
      return;
    }
    case 'leap': {
      const ok = bot.leap(s[1], s[2]);
      bot.note(`${s[4]}（${ok ? '登り切り' : '失敗'}）`, s[3]);
      return;
    }
    case 'claw': bot.face(s[1], s[2]); bot.claw(); return;
    case 'wait': bot.wait(s[1]); return;
    case 'at': bot.note(s[2], s[1]);
  }
}

/** 今のステージの道順（routes.ts）をすべて通す */
export function runRouteTests(game: Game): string {
  const g = game.debug;
  const nl = String.fromCharCode(10);
  const plan = ROUTES[g.stage.id];
  if (!plan) return '森・工場・家のステージで実行してください';
  const results: string[] = [];
  for (const route of plan.routes) {
    // 前の道順で動かした物（引き出し・スイッチ・ふすま）を元に戻してから始める
    for (const item of g.interactions.all) (item as { reset?: () => void }).reset?.();
    const bot = new Bot(g);
    const s = g.stage.start;
    bot.start(s.x, s.y, s.z, s.facing);
    for (const step of route.steps) {
      act(bot, step);
      if (bot.missed.length > 0) break; // 道を外れたら、そこで止めて場所を見る
    }
    results.push(`${route.name}：${bot.verdict(g.cat.isResting ? '✓ クリア' : '✗ ゴールに届かなかった')}${nl}  ${bot.log.join(nl + '  ')}`);
  }
  for (const item of g.interactions.all) (item as { reset?: () => void }).reset?.();
  for (const c of plan.cannot ?? []) results.push(cannotClimb(g, c.name, c.from, c.toward, c.limit));
  const report = results.join(nl);
  console.log(report);
  return report;
}
