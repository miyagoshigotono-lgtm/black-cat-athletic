import * as THREE from 'three';
import { Physics } from './Physics';
import { catParams } from '../player/CatParams';
import { CatController } from '../player/CatController';
import { CatView } from '../player/CatView';
import { PlayCamera } from '../camera/PlayCamera';
import { CameraRig } from '../camera/CameraRig';
import { repairNormals } from '../render/safeNormals';
import { IntroCamera } from '../camera/IntroCamera';
import { InputState } from '../input/InputState';
import { KeyboardMouseInput } from '../input/KeyboardMouseInput';
import { TouchInput } from '../input/TouchInput';
import { TouchControls } from '../ui/TouchControls';
import { DebugHud } from '../ui/DebugHud';
import { OrientationOverlay } from '../ui/OrientationOverlay';
import { buildStage } from '../stages/buildStage';
import type { StageDef } from '../stages/stageTypes';
import { ClearOverlay } from '../ui/ClearOverlay';
import { PauseMenu } from '../ui/PauseMenu';
import { markCleared } from './progress';
import { nextStage } from '../stages';
import { InteractionSystem } from '../interact/InteractionSystem';
import { ScratchMarks } from '../interact/ScratchMarks';
import { createInteractable } from '../interact/registry';
import { Atmosphere } from '../render/atmosphere';
import { AdaptiveResolution } from '../render/adaptive';
import { PostFx } from '../render/postfx';
import { updateWind } from '../render/foliage';
import { currentQuality } from '../render/quality';
import { buildScenery, type Scenery } from '../render/scenery';
import { CHAPTERS } from '../story/story';
import { MemorySystem } from '../story/MemorySystem';
import { StoryCaption } from '../ui/StoryCaption';
import { playCameraParams } from '../camera/PlayCamera';
import { buzz, settings } from './settings';
import { loadSkin } from '../player/cat/catSkins';

/** 物理の固定刻み [s] */
const FIXED_DT = 1 / 60;
/** 1描画フレームで進める物理ステップの上限（処理落ち時に追いつこうとして固まるのを防ぐ） */
const MAX_STEPS_PER_FRAME = 5;
/** この高さより下に落ちたら開始地点へ戻す（ステージの外に抜けた時の安全策。本番のリスポーンではない） */
const OUT_OF_WORLD_Y = -5;

/** 導入演出：最初の文が出るまでと、1文あたりの時間 [s] */
const INTRO_LEAD = 0.6;
const INTRO_LINE = 3.0;

/** 性能表示（FPS・座標など）を出すかどうか。URL に ?debug=1 を付けたときだけ */
const SHOW_DEBUG_HUD = new URLSearchParams(location.search).get('debug') === '1';

/**
 * ゲーム全体のまとめ役。
 * 物理は固定刻み、描画は可変フレームで回し、猫の表示位置はステップ間を補間する。
 */
export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  /** 描画の品質（ステージ選択画面で選ぶ） */
  private readonly quality = currentQuality();
  private readonly atmosphere: Atmosphere;
  private readonly postFx: PostFx;
  private readonly adaptive = new AdaptiveResolution();
  private readonly physics = new Physics();
  private readonly input = new InputState();
  /** 導入演出の間に猫へ渡す、何も押していない入力 */
  private readonly idleInput = new InputState();
  private readonly cat: CatController;
  private readonly catView: CatView;
  private readonly rig: CameraRig;
  private readonly keyboardMouse: KeyboardMouseInput;
  private readonly touchControls: TouchControls;
  private readonly touch: TouchInput;
  private readonly caption: StoryCaption;
  private readonly memories: MemorySystem;
  private readonly scenery: Scenery;
  private readonly hud: DebugHud | null;
  private readonly lockHint: HTMLDivElement;
  private readonly interactions: InteractionSystem;
  private readonly scratches: ScratchMarks;
  private readonly clearOverlay: ClearOverlay;
  private readonly pauseMenu: PauseMenu;
  private readonly startPosition: { x: number; y: number; z: number };
  private readonly skipHint: HTMLDivElement | null;
  private skipHandlers: (() => void) | null;

  /** ゴール済み（操作案内を出さない） */
  private cleared = false;
  /** 結びの文を流しているときの、文の番号と残り時間。-1 は流していない */
  private endingLine = -1;
  private endingWait = 0;
  private endingTime = 0;
  private introLine = -1;
  private wasSupported = true;
  private fallSpeed = 0;
  private lastFootY = 0;
  private accumulator = 0;
  private lastTime = 0;
  private readonly catCenter = new THREE.Vector3();
  private readonly footTmp = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    private readonly stage: StageDef,
  ) {
    // --- 描画 ---
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.applyPixelRatio();
    // 画面効果で何度も描くので、描画回数は1フレーム分をまとめて数える
    this.renderer.info.autoReset = false;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.renderer.shadowMap.enabled = this.quality.shadowSize > 0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.atmosphere = new Atmosphere(this.renderer, this.scene, stage.id, this.quality);
    this.renderer.toneMappingExposure = this.atmosphere.exposure;

    // ニアクリップを小さくして、狭所でカメラが壁に寄っても手前が欠けにくくする
    const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.03, 200);
    this.postFx = new PostFx(this.renderer, this.scene, camera, this.quality);

    // --- ワールド ---
    buildStage(this.scene, this.physics, stage, this.quality);
    this.scenery = buildScenery(this.scene, stage, this.quality);
    this.startPosition = { x: stage.start.x, y: stage.start.y, z: stage.start.z };
    this.cat = new CatController(this.physics.world, this.startPosition);
    this.cat.facing = stage.start.facing;
    this.cat.teleport(this.startPosition); // 向きを当たり判定にも反映する
    this.scratches = new ScratchMarks(this.scene);
    this.interactions = new InteractionSystem(this.physics.world, this.cat, this.scratches);
    const next = nextStage(stage.id);
    const retry = () => location.reload();
    const toStageSelect = () => { location.href = location.pathname; };
    const chapter = CHAPTERS[stage.id] ?? null;
    this.clearOverlay = new ClearOverlay(document.body, stage.id, chapter, stage.name, {
      onRetry: retry,
      onSelect: toStageSelect,
      ...(next ? { onNext: () => { location.href = `${location.pathname}?stage=${next.id}`; } } : {}),
    });
    this.caption = new StoryCaption(document.body);
    this.memories = new MemorySystem(stage.id, chapter?.memories ?? [], (text) => this.caption.whisper(text));
    const ctx = { physics: this.physics, scene: this.scene, stage, onGoal: () => this.onGoal() };
    for (const def of stage.interactables) {
      this.interactions.add(createInteractable(def, ctx));
    }
    // 爪の対象にも影を付ける
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
      if (!(o.material instanceof THREE.MeshStandardMaterial) || o.material.transparent) return;
      o.castShadow = true;
      o.receiveShadow = true;
    });
    this.interactions.link();
    this.physics.refreshQueries();
    this.catView = new CatView(this.scene, loadSkin(), this.quality);
    this.interactions.onSwipe = () => this.catView.playSwipe();
    const playCamera = new PlayCamera(camera, this.physics.world, this.cat.collider);
    // カメラは猫の真後ろから始める（カメラの水平角 = 猫の向き）
    playCamera.yaw = stage.start.facing;
    this.rig = new CameraRig(playCamera);

    // --- 入力と UI ---
    const canvas = this.renderer.domElement;
    this.keyboardMouse = new KeyboardMouseInput(this.input, canvas);
    this.touchControls = new TouchControls(document.body);
    this.touch = new TouchInput(this.input, this.touchControls, document.body);

    this.lockHint = document.createElement('div');
    this.lockHint.className = 'lock-hint';
    this.lockHint.textContent = '画面をクリックではじめる　WASD 移動・Shift 歩き・Space 跳ぶ・左クリック 爪';
    document.body.appendChild(this.lockHint);

    // 一時停止メニュー（右上のボタン、または P キー）
    const label = chapter ? `${chapter.number}　${chapter.title}` : stage.name;
    this.pauseMenu = new PauseMenu(document.body, label, () => this.touchControls.visible, {
      onResume: () => this.setPaused(false),
      onRetry: retry,
      onSelect: toStageSelect,
      onSettings: () => this.applySettings(),
    });
    // 電話や通知で画面を離れたら、止めておく
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && this.rig.mode === 'play' && !this.pauseMenu.isOpen) this.setPaused(true);
    });
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyP' || this.cleared || this.rig.mode === 'intro') return;
      this.setPaused(!this.pauseMenu.isOpen);
    });

    // --- 導入演出（ゴールを見せてから猫へ寄る。触ると飛ばせる） ---
    const goal = stage.interactables.find((d) => d.kind === 'goal');
    if (goal && goal.kind === 'goal') {
      this.skipHint = document.createElement('div');
      this.skipHint.className = 'lock-hint skip';
      this.skipHint.textContent = '触れるととばす';
      document.body.appendChild(this.skipHint);
      const goalPos = new THREE.Vector3(goal.x, (goal.baseY ?? 0) + goal.height, goal.z);
      this.rig.startIntro(new IntroCamera(goalPos, stage.introPath,
        chapter ? INTRO_LEAD + chapter.opening.length * INTRO_LINE + 1.2 : 7));
      this.lockHint.classList.add('hidden'); // 演出中は操作案内を出さない
      document.body.classList.add('intro');
      const skip = () => this.endIntro();
      this.skipHandlers = skip;
      window.addEventListener('pointerdown', skip);
      window.addEventListener('keydown', skip);
      this.pauseMenu.setAvailable(false); // 演出中は一時停止ボタンを出さない
    } else {
      this.skipHint = null;
      this.skipHandlers = null;
    }

    const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;
    this.setTouchMode(isTouchDevice);
    this.applySettings();
    // 途中でタッチされた場合（タッチ対応PCなど）もタッチ操作に切り替える
    this.touch.onFirstTouch = () => {
      if (!this.touchControls.visible) this.setTouchMode(true);
    };
    this.keyboardMouse.onLockChange = (locked) => {
      this.lockHint.classList.toggle('hidden', locked || this.touchControls.visible || this.cleared);
    };

    // 性能の確認用（?debug=1 のときだけ）。ふだんの画面には何も出さない
    this.hud = SHOW_DEBUG_HUD ? new DebugHud(document.body) : null;
    new OrientationOverlay(document.body);
    repairNormals(this.scene);

    window.addEventListener('resize', () => this.onResize());
    window.visualViewport?.addEventListener('resize', () => this.onResize());
  }

  start(): void {
    this.lastTime = performance.now();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  private frame(now: number): void {
    // タブ復帰直後などの大きな間隔は切り詰める
    const dt = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;

    // 重い端末では解像度を下げる
    if (!this.pauseMenu.isOpen && this.adaptive.sample(dt)) {
      this.applyPixelRatio();
      this.onResize();
    }

    // 一時停止中は物理も入力も止め、最後の画を出し続ける
    if (this.pauseMenu.isOpen) {
      this.postFx.render(0);
      return;
    }

    this.keyboardMouse.update();
    const intro = this.rig.mode === 'intro';
    // 演出中は操作を受け付けない（猫はその場で立っている）
    const input = intro ? this.idleInput : this.input;
    if (intro) this.updateIntroText();
    if (this.endingLine >= 0) this.updateEnding(dt);
    // 横へ走っている間だけ回り込む。歩き（枝や梁の上）・空中・登りでは、進む向きを変えない。
    // 速さはなめらかに変わるので、回り込みも歩きの速さを超えた所から少しずつ効かせる
    const pace = Math.hypot(input.moveX, input.moveY) * (input.walkHeld ? catParams.walkSpeed : catParams.runSpeed);
    this.rig.play.follow = settings.follow && this.touchControls.visible && this.cat.supported && !this.cat.isClimbing
      ? THREE.MathUtils.smoothstep(pace, 1.2, 2.4) : 0;

    // --- 物理（固定刻み） ---
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
      // 爪の処理（登りの開始・終了、ドアの開閉など）→ 猫の移動 → 物理
      this.interactions.fixedUpdate(FIXED_DT, input);
      this.cat.fixedUpdate(FIXED_DT, input, this.rig.controlYaw);
      this.physics.step(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;

    const foot = this.cat.getFootPosition(this.footTmp);
    if (foot.y < OUT_OF_WORLD_Y) this.cat.teleport(this.startPosition);

    // --- 描画 ---
    const alpha = this.accumulator / FIXED_DT;
    this.cat.getInterpolatedCenter(alpha, this.catCenter);
    this.rig.update(dt, input, this.catCenter);
    if (intro && this.rig.mode === 'play') this.endIntro();
    this.catView.update(
      dt,
      this.physics.world,
      this.cat.collider,
      this.catCenter,
      this.cat.facing,
      this.cat.pitch,
      this.rig.play.catOpacity,
      this.cat.animSpeed,
      this.cat.supported,
    );
    this.scratches.update(dt);
    this.scenery.update(dt);
    if (!intro && !this.cleared) this.memories.update(dt, foot);
    // 高い所から降りたときの、足に来る感じ
    if (this.cat.supported && !this.wasSupported && this.fallSpeed > 5) buzz(Math.min(28, this.fallSpeed * 2));
    if (!this.cat.supported && dt > 0) this.fallSpeed = Math.max(0, (this.lastFootY - foot.y) / dt);
    this.wasSupported = this.cat.supported;
    this.lastFootY = foot.y;

    this.atmosphere.update(dt, this.catCenter);
    updateWind(dt);
    // 演出中とゴールの後だけ、猫（ゴール）にピントを合わせて周りをぼかす
    this.postFx.setFocus(intro ? this.rig.introFocus : this.cleared ? this.rig.camera.position.distanceTo(this.catCenter) : null);
    this.renderer.info.reset();
    this.postFx.render(dt);

    if (this.hud) {
      this.hud.setExtra(
        `足元 (${foot.x.toFixed(2)}, ${foot.y.toFixed(2)}, ${foot.z.toFixed(2)}) ${this.cat.isClimbing ? '登り' : this.cat.grounded ? '接地' : '空中'}\n` +
        `爪：${this.interactions.lastResult}\n` +
        `速さ ${this.cat.animSpeed.toFixed(2)} m/s / カメラ距離 ${this.rig.play.currentDistance.toFixed(2)} m`,
      );
      this.hud.update(dt, this.renderer);
    }
  }

  /**
   * 一時停止の切り替え。
   * 止めている間に押しっぱなしだったキーは捨てる（再開した瞬間に猫が走り出さないように）。
   */
  private setPaused(paused: boolean): void {
    if (this.cleared) return;
    this.pauseMenu.setOpen(paused);
    this.touchControls.layer.classList.toggle('paused', paused);
    this.input.reset();
    this.touch.release();
    if (paused) {
      if (document.pointerLockElement) document.exitPointerLock();
    } else {
      // 止まっていた分の時間を物理に流し込まない
      this.lastTime = performance.now();
      this.accumulator = 0;
    }
  }

  /** 導入演出を終える（飛ばした・最後まで再生した） */
  private endIntro(): void {
    this.rig.skipIntro();
    this.caption.line(null);
    this.pauseMenu.setAvailable(true);
    this.skipHint?.classList.add('hidden');
    document.body.classList.remove('intro');
    this.lockHint.classList.toggle('hidden',
      this.touchControls.visible || this.keyboardMouse.isLocked || this.cleared);
    if (this.skipHandlers) {
      window.removeEventListener('pointerdown', this.skipHandlers);
      window.removeEventListener('keydown', this.skipHandlers);
      this.skipHandlers = null;
    }
  }

  /** ゴールに爪を当てた：猫は丸くなり、少し間をおいてクリア表示 */
  private onGoal(): void {
    this.cleared = true;
    markCleared(this.stage.id);
    this.pauseMenu.setAvailable(false);
    this.catView.setResting(true);
    this.caption.clearWhisper();
    this.lockHint.classList.add('hidden');
    this.touchControls.setVisible(false);
    buzz(20);
    // 丸くなるのを見届けてから、結びの文を流す（触れると次の文へ進む）
    this.endingLine = 0;
    this.endingWait = 1.8;
    window.addEventListener('pointerdown', this.nextEndingLine);
    window.addEventListener('keydown', this.nextEndingLine);
  }

  private readonly nextEndingLine = (): void => {
    // 丸くなりきる前と、出たばかりの文は飛ばさない
    if (this.endingTime > 1.6) this.endingWait = Math.min(this.endingWait, 0);
  };

  /** 結び：猫の周りをゆっくり回りながら、文を1つずつ見せる */
  private updateEnding(dt: number): void {
    this.endingTime += dt;
    const k = Math.min(1, this.endingTime / 3);
    // 机の前だけは画面が後ろをふさぐので、手前側で左右にゆれる（画面の文字も見せる）
    const back = Math.atan2(Math.sin(this.rig.play.yaw), Math.cos(this.rig.play.yaw));
    const turn = this.stage.id === 'factory' ? (Math.sin(this.endingTime * 0.2) * 0.6 - back) * 0.6 : 0.1;
    this.input.addLook(dt * turn * k, (0.42 - this.rig.play.pitch) * dt * 0.6);
    this.input.addZoom(1 + (1.15 / this.rig.play.distance - 1) * Math.min(1, dt * 0.7));
    this.scenery.ending(this.endingTime);
    if (this.stage.id === 'house') this.atmosphere.setNight(Math.min(1, this.endingTime / 16));
    this.endingWait -= dt;
    if (this.endingWait > 0) return;
    const lines = CHAPTERS[this.stage.id]?.ending ?? [];
    if (this.endingLine < lines.length) {
      const text = lines[this.endingLine++];
      this.caption.line(text);
      this.endingWait = 1.9 + text.length * 0.12;
      return;
    }
    if (this.endingLine === lines.length) {
      this.endingLine++;
      this.caption.line(null);
      window.removeEventListener('pointerdown', this.nextEndingLine);
      window.removeEventListener('keydown', this.nextEndingLine);
      this.clearOverlay.show();
      if (document.pointerLockElement) document.exitPointerLock();
    }
  }

  /** 導入演出に合わせて文を進める */
  private updateIntroText(): void {
    const lines = CHAPTERS[this.stage.id]?.opening ?? [];
    const i = Math.floor((this.rig.introTime - INTRO_LEAD) / INTRO_LINE);
    if (i === this.introLine) return;
    this.introLine = i;
    this.caption.line(lines[i] ?? null);
  }

  /** 遊んでいる途中で変えた設定を反映する */
  private applySettings(): void {
    this.touchControls.setLeftHanded(settings.leftHanded);
    this.touchControls.setJoystickSize(settings.stickSize);
    document.body.classList.toggle('left-handed', settings.leftHanded);
  }

  private setTouchMode(enabled: boolean): void {
    this.touchControls.setVisible(enabled);
    this.rig.play.distance = enabled ? playCameraParams.phoneDistance : playCameraParams.distance;
    // 導入演出の間は出さない（「演出を飛ばす」の案内と同じ位置に重なってしまう）
    this.lockHint.classList.toggle('hidden',
      enabled || this.keyboardMouse.isLocked || this.cleared || this.rig.mode === 'intro');
  }

  private applyPixelRatio(): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.quality.pixelRatio) * this.adaptive.scale);
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.postFx.setSize(w, h);
    this.rig.camera.aspect = w / h;
    this.rig.camera.updateProjectionMatrix();
  }

  /** 開発時の確認用（コンソールから状態を見る） */
  get debug() {
    return { catView: this.catView, scene: this.scene, frame: (dt: number) => { this.lastTime = 0; this.frame(dt * 1000); }, cat: this.cat, rig: this.rig, input: this.input, renderer: this.renderer, physics: this.physics, interactions: this.interactions, stage: this.stage };
  }
}
