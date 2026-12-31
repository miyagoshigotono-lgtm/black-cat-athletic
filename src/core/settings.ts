/** 遊び方の設定（この端末に残す）。変えた瞬間から効く */
export interface Settings {
  /** 視点の速さの倍率 */
  lookSpeed: number;
  /** 横へ走ったとき、カメラがゆっくり後ろへ回り込む（スマホ） */
  follow: boolean;
  /** 振動（対応している端末だけ） */
  haptics: boolean;
  /** 左きき用に、スティックとボタンを入れ替える */
  leftHanded: boolean;
  /** スティックの大きさの倍率（スマホ） */
  stickSize: number;
  /** 視点の上下を逆にする */
  invertY: boolean;
}

const KEY = 'kuroneko.settings';
/** スティックの大きさの範囲 */
export const STICK_SIZE = { min: 0.7, max: 1.6, step: 0.05 } as const;
const DEFAULTS: Settings = { lookSpeed: 1, stickSize: 1, follow: true, haptics: true, leftHanded: false, invertY: false };

function load(): Settings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    const s = { ...DEFAULTS };
    if (typeof v.lookSpeed === 'number' && v.lookSpeed >= 0.4 && v.lookSpeed <= 2) s.lookSpeed = v.lookSpeed;
    if (typeof v.stickSize === 'number' && v.stickSize >= STICK_SIZE.min && v.stickSize <= STICK_SIZE.max) s.stickSize = v.stickSize;
    for (const k of ['follow', 'haptics', 'leftHanded', 'invertY'] as const) if (typeof v[k] === 'boolean') s[k] = v[k];
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

/** いまの設定。読むだけにして、変えるときは changeSetting を使う */
export const settings: Settings = load();

export function changeSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  settings[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // 保存できなくても、この回のあいだは効く
  }
}

/** 短い振動。対応していない端末（iPhone など）では何も起きない */
export function buzz(ms: number): void {
  if (settings.haptics) navigator.vibrate?.(ms);
}
