import { CHAPTERS } from '../story/story';
import { hasMemory } from '../core/progress';
import { changeSetting, settings, STICK_SIZE } from '../core/settings';
import { JOYSTICK_RADIUS } from './TouchControls';
import { loadQuality, QUALITY_LABELS, saveQuality, type QualityLevel } from '../render/quality';

/** 画面に重ねて開く紙（設定・思い出帖・遊び方）。外側か「とじる」で閉じる */
export function openPanel(title: string, body: HTMLElement, onClose?: () => void): void {
  const veil = document.createElement('div');
  veil.className = 'panel';
  const sheet = document.createElement('div');
  sheet.className = 'panel-sheet';
  const head = document.createElement('div');
  head.className = 'panel-head';
  const h = document.createElement('h2');
  h.textContent = title;
  const x = button('とじる', 'link-button', () => close());
  head.append(h, x);
  sheet.append(head, body);
  veil.appendChild(sheet);
  const close = (): void => { veil.remove(); onClose?.(); };
  veil.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.target === veil) close(); });
  document.body.appendChild(veil);
}

export function button(label: string, className: string, run: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = label;
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', run);
  return b;
}

/** 2つ以上から1つを選ぶ行 */
function choice<T extends string>(label: string, options: ReadonlyArray<readonly [T, string]>, now: T, pick: (v: T) => void, note = ''): HTMLElement {
  const row = document.createElement('div');
  row.className = 'setting-row';
  const name = document.createElement('div');
  name.className = 'setting-name';
  name.textContent = label;
  if (note) {
    const n = document.createElement('small');
    n.textContent = note;
    name.appendChild(n);
  }
  const group = document.createElement('div');
  group.className = 'segmented';
  const all: HTMLButtonElement[] = [];
  for (const [value, text] of options) {
    const b = button(text, '', () => {
      pick(value);
      for (const o of all) o.setAttribute('aria-pressed', String(o === b));
    });
    b.setAttribute('aria-pressed', String(value === now));
    all.push(b);
    group.appendChild(b);
  }
  row.append(name, group);
  return row;
}

/** スティックの大きさ。つまみを動かしている間、実物大の見本を画面に出す */
function stickSizeRow(): HTMLElement {
  const row = document.createElement('label');
  row.className = 'setting-row';
  const name = document.createElement('div');
  name.className = 'setting-name';
  name.textContent = 'スティックの大きさ';
  const note = document.createElement('small');
  note.textContent = '小さいほど、少しの動きで走る（スマホ）';
  name.appendChild(note);

  const slider = document.createElement('div');
  slider.className = 'slider';
  const range = document.createElement('input');
  range.type = 'range';
  range.min = String(STICK_SIZE.min);
  range.max = String(STICK_SIZE.max);
  range.step = String(STICK_SIZE.step);
  range.value = String(settings.stickSize);
  const value = document.createElement('output');
  slider.append(range, value);

  const sample = document.createElement('div');
  sample.className = 'joy-base joy-sample';
  const knob = document.createElement('div');
  knob.className = 'joy-knob';
  sample.appendChild(knob);

  const show = (): void => {
    value.textContent = `${Math.round(settings.stickSize * 100)}%`;
    sample.style.setProperty('--r', `${JOYSTICK_RADIUS * settings.stickSize}px`);
  };
  show();
  let timer = 0;
  range.addEventListener('input', () => {
    changeSetting('stickSize', Number(range.value));
    show();
    sample.classList.toggle('right', settings.leftHanded);
    sample.classList.add('visible');
    clearTimeout(timer);
    timer = window.setTimeout(() => sample.classList.remove('visible'), 1200);
  });
  row.append(name, slider, sample);
  return row;
}

const ON_OFF = [['on', 'あり'], ['off', 'なし']] as const;
const onOff = (v: boolean): 'on' | 'off' => (v ? 'on' : 'off');

/**
 * 設定。
 * @param inGame 遊んでいる最中か（画質は次に開くときから効くので、その断りを出す）
 */
export function settingsBody(inGame: boolean): HTMLElement {
  const el = document.createElement('div');
  el.className = 'setting-list';
  const speeds = [['0.65', 'ゆっくり'], ['1', 'ふつう'], ['1.5', 'はやい']] as const;
  const near = speeds.reduce((a, b) => (Math.abs(Number(b[0]) - settings.lookSpeed) < Math.abs(Number(a[0]) - settings.lookSpeed) ? b : a));
  el.append(
    choice('視点の速さ', speeds, near[0], (v) => changeSetting('lookSpeed', Number(v))),
    choice('カメラの回り込み', ON_OFF, onOff(settings.follow), (v) => changeSetting('follow', v === 'on'), '横へ走ると、後ろへゆっくり付いてくる（スマホ）'),
    choice('視点の上下', [['off', 'そのまま'], ['on', '逆にする']] as const, onOff(settings.invertY), (v) => changeSetting('invertY', v === 'on')),
    stickSizeRow(),
    choice('ボタンの位置', [['off', '右'], ['on', '左']] as const, onOff(settings.leftHanded), (v) => changeSetting('leftHanded', v === 'on')),
    choice('振動', ON_OFF, onOff(settings.haptics), (v) => changeSetting('haptics', v === 'on'), '対応している端末だけ'),
    choice<QualityLevel>('画質', (['low', 'mid', 'high'] as const).map((l) => [l, QUALITY_LABELS[l]] as const), loadQuality(), saveQuality,
      inGame ? '次に話を開いたときから効く' : ''),
  );
  return el;
}

/** 思い出帖：見つけた「においの記憶」。まだの分は、あることだけが分かる */
export function memoryBody(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'memory-list';
  for (const [id, c] of Object.entries(CHAPTERS)) {
    const s = document.createElement('section');
    const h = document.createElement('h3');
    h.textContent = `${c.number}　${c.title}`;
    s.appendChild(h);
    for (const m of c.memories) {
      const p = document.createElement('p');
      const found = hasMemory(id, m.id);
      p.textContent = found ? m.text : '……';
      p.classList.toggle('unfound', !found);
      s.appendChild(p);
    }
    el.appendChild(s);
  }
  return el;
}

export function helpBody(touch: boolean): HTMLElement {
  const el = document.createElement('div');
  el.className = 'help-list';
  const rows = touch
    ? [
      ['動く', '左がわに触れて、倒す。少しならそろそろ歩き、大きく倒すほど速く走る'],
      ['見まわす', '右がわをなぞる。2本の指でつまむと、近づく・離れる'],
      ['跳ぶ・爪', '右下のボタン。押したままなぞっても見まわせる'],
    ]
    : [
      ['動く', 'W A S D。Shift を押している間は歩き'],
      ['見まわす', 'マウス（画面をクリックで開始、Esc で解除）。ホイールで近づく・離れる'],
      ['跳ぶ・爪', 'Space で跳ぶ。左クリックか E で爪'],
      ['一時停止', 'P'],
    ];
  rows.push(
    ['細い所', '枝や梁の上は、歩いてわたる'],
    ['登る', '登れる所は、体を押し当てると登りはじめる'],
  );
  for (const [a, b] of rows) {
    const p = document.createElement('p');
    const s = document.createElement('strong');
    s.textContent = a;
    p.append(s, b);
    el.appendChild(p);
  }
  return el;
}
