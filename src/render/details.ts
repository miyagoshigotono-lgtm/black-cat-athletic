import type { BoxDef, StageDef, SolidDef } from '../stages/stageTypes';
import { Atlas, faceOf, MINCHO, type Pen, type Side } from './pen';

/**
 * 物ごとの描き込み（見た目だけ）。物の名前で引く。
 * 3話の町はひとつなので、社名・社章・注意書きの調子をそろえる。会社の名前は「山ねこ精機」。
 *
 * 文字や絵で道順を教えないこと（SPEC 1）。矢印や「こちら」は描かない。
 */
type Draw = (p: Pen, name: string) => void;
interface Rule { on: RegExp; sides: string; draw: Draw; /** 同じ絵を使い回さず、物ごとに変える種類の数 */ kinds?: number; scale?: number }

const INK = 'rgba(38,32,26,0.86)';
const COMPANY = '山ねこ精機';

// ------------------------------------------------------------------ 共通

const crate: Draw = (p, name) => {
  const b = Math.min(0.13, Math.min(p.w, p.h) * 0.2);
  // 縁の桟：光の当たる上側と、内側に落ちる影
  for (const [x, y, w, h] of [[0, 0, p.w, b], [0, p.h - b, p.w, b], [0, b, b, p.h - 2 * b], [p.w - b, b, b, p.h - 2 * b]]) {
    p.rect(x, y, w, h, 'rgba(214,176,122,0.34)');
    p.frame(x, y, w, h, 'rgba(44,26,12,0.5)', 0.005);
  }
  const g = p.x.createLinearGradient(0, b, 0, b + 0.07);
  g.addColorStop(0, 'rgba(20,10,4,0.6)');
  g.addColorStop(1, 'rgba(20,10,4,0)');
  p.x.fillStyle = g;
  p.x.fillRect(b, b, p.w - 2 * b, 0.07);
  const s = p.x.createLinearGradient(b, 0, b + 0.045, 0);
  s.addColorStop(0, 'rgba(20,10,4,0.45)');
  s.addColorStop(1, 'rgba(20,10,4,0)');
  p.x.fillStyle = s;
  p.x.fillRect(b, b, 0.045, p.h - 2 * b);
  for (const x of [b * 0.3, b * 0.7, p.w - b * 0.7, p.w - b * 0.3]) for (const y of [b / 2, p.h - b / 2]) p.dot(x, y, 0.006, 'rgba(30,24,20,0.8)');
  // 刷り込みの文字
  const size = Math.min(0.15, (p.w - 2 * b) / 6.2, (p.h - 2 * b) * 0.34);
  if (size > 0.045) {
    const y = p.h * 0.46;
    p.cat(b + size * 0.95, y, size * 0.52, INK);
    p.text(COMPANY, b + size * 1.8, y, size * 0.86, INK, { align: 'left', weight: 700, max: p.w - 2 * b - size * 2 });
    const second = ['取扱注意', '部品　第三倉庫', '天地無用'][name.length % 3];
    if (p.h - 2 * b > size * 3) p.text(second, b + size * 1.8, y + size * 1.35, size * 0.55, INK, { align: 'left', max: p.w - 2 * b - size * 2 });
    p.wear(b, y - size, p.w - 2 * b, size * 3, 60, 'erase');
  }
  p.grime(0.42);
};

const crateTop: Draw = (p) => {
  p.frame(0.004, 0.004, p.w - 0.008, p.h - 0.008, 'rgba(44,26,12,0.4)', 0.006);
  for (const x of [0.05, p.w - 0.05]) for (let y = 0.07; y < p.h; y += 0.15) p.dot(x, y, 0.006, 'rgba(30,24,20,0.7)');
  p.wear(0, 0, p.w, p.h, 26, 'dark');
};

const locker: Draw = (p) => {
  const n = Math.max(1, Math.round(p.w / 0.42));
  const w = p.w / n;
  for (let i = 0; i < n; i++) {
    const x = i * w;
    p.panel(x + 0.018, 0.03, w - 0.036, p.h - 0.09, 0.007);
    p.vents(x + w * 0.28, 0.13, w * 0.44, 5);
    p.vents(x + w * 0.28, p.h - 0.3, w * 0.44, 4);
    p.rect(x + w * 0.3, 0.3, w * 0.4, 0.05, '#ece6d6');
    p.text(['佐藤', '山田', '予備', '田中'][i % 4], x + w * 0.5, 0.326, 0.032, INK);
    p.rect(x + w - 0.085, p.h * 0.46, 0.028, 0.11, 'rgba(40,42,42,0.85)');
    p.rect(x + w - 0.082, p.h * 0.46, 0.008, 0.11, 'rgba(255,255,255,0.4)');
  }
  p.rect(0, p.h - 0.05, p.w, 0.05, 'rgba(20,20,20,0.55)');
  p.grime(0.3);
};

const cabinet: Draw = (p) => {
  const rows = Math.max(2, Math.round(p.h / 0.4));
  const h = (p.h - 0.05) / rows;
  for (let i = 0; i < rows; i++) {
    p.panel(0.014, i * h + 0.012, p.w - 0.028, h - 0.02, 0.006);
    p.rect(p.w * 0.5 - 0.075, i * h + h * 0.34, 0.15, 0.03, 'rgba(50,52,52,0.85)');
    p.rect(p.w * 0.5 - 0.075, i * h + h * 0.34, 0.15, 0.007, 'rgba(255,255,255,0.5)');
    p.rect(p.w * 0.5 - 0.05, i * h + h * 0.14, 0.1, 0.035, '#ece6d6');
    p.text(['見積', '図面', '日報', '保険'][i % 4], p.w * 0.5, i * h + h * 0.14 + 0.018, 0.024, INK);
  }
  p.grime(0.25);
};

const container: Draw = (p) => {
  for (let x = 0.06; x < p.w - 0.05; x += 0.2) {
    const g = p.x.createLinearGradient(x, 0, x + 0.2, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.36)');
    g.addColorStop(0.16, 'rgba(0,0,0,0.05)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.14)');
    g.addColorStop(0.62, 'rgba(0,0,0,0.05)');
    g.addColorStop(0.78, 'rgba(0,0,0,0.3)');
    g.addColorStop(1, 'rgba(0,0,0,0.05)');
    p.x.fillStyle = g;
    p.x.fillRect(x, 0.12, Math.min(0.2, p.w - 0.05 - x), p.h - 0.24);
  }
  for (const y of [0, p.h - 0.12]) { p.rect(0, y, p.w, 0.12, 'rgba(20,14,10,0.22)'); p.line(0, y + (y === 0 ? 0.12 : 0), p.w, y + (y === 0 ? 0.12 : 0), 'rgba(0,0,0,0.55)', 0.01); }
  const size = Math.min(0.42, p.w / 7);
  p.cat(p.w / 2 - size * 2.9, p.h * 0.36, size * 0.5, 'rgba(240,234,218,0.88)');
  p.text(COMPANY, p.w / 2 + size * 0.5, p.h * 0.36, size, 'rgba(240,234,218,0.88)', { max: size * 5.4 });
  p.text('ＹＮ－２０４', p.w - 0.55, p.h - 0.32, 0.12, 'rgba(240,234,218,0.8)');
  p.wear(0, 0, p.w, p.h, 170, 'erase');
  p.grime(0.5);
};

const machine: Draw = (p, name) => {
  const base = 0.16;
  const cols = Math.max(1, Math.round(p.w / 1.15));
  const rows = Math.max(1, Math.round((p.h - base) / 1.2));
  const [cw, ch] = [p.w / cols, (p.h - base) / rows];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const [x, y] = [i * cw + 0.03, j * ch + 0.03];
    const [w, h] = [cw - 0.06, ch - 0.06];
    p.panel(x, y, w, h, 0.011);
    p.bolts(x + 0.05, y + 0.05, w - 0.1, h - 0.1, 0.014);
    const kind = (i * 3 + j * 5 + name.length) % 5;
    const [cx, cy] = [x + w / 2, y + h / 2];
    if (kind === 0) p.vents(x + w * 0.2, y + h * 0.3, w * 0.6, Math.floor((h * 0.44) / 0.045), 0.045);
    else if (kind === 1) {
      for (const [k, s] of [-1, 1].entries()) {
        const gx = cx + s * Math.min(0.19, w * 0.22);
        p.dot(gx, cy, 0.135, 'rgba(24,26,26,0.95)');
        p.dot(gx, cy, 0.115, '#ebe6d6');
        for (let t = 0; t < 11; t++) { const a = (0.75 + t * 0.15) * Math.PI; p.line(gx + Math.cos(a) * 0.105, cy + Math.sin(a) * 0.105, gx + Math.cos(a) * 0.085, cy + Math.sin(a) * 0.085, '#26211d', 0.004); }
        const a = (0.95 + k * 0.62) * Math.PI;
        p.line(gx, cy, gx + Math.cos(a) * 0.085, cy + Math.sin(a) * 0.085, '#b3402e', 0.008);
        p.dot(gx, cy, 0.012, '#26211d');
        p.text(k ? '油温' : '圧力', gx, cy + 0.055, 0.03, '#26211d');
      }
    } else if (kind === 2) {
      const pw = Math.min(0.62, w * 0.76);
      p.rect(cx - pw / 2, cy - 0.12, pw, 0.24, 'rgba(196,200,196,0.92)');
      p.frame(cx - pw / 2, cy - 0.12, pw, 0.24, 'rgba(30,30,30,0.7)', 0.005);
      p.cat(cx - pw / 2 + 0.09, cy - 0.045, 0.045, '#26211d');
      p.text(COMPANY, cx + 0.05, cy - 0.05, 0.075, '#26211d', { max: pw * 0.66 });
      p.text(`昭和五十三年製　第${name.length + 2}号機`, cx, cy + 0.055, 0.042, '#26211d', { max: pw * 0.88, font: MINCHO });
    } else if (kind === 3) {
      const s = Math.min(0.36, w * 0.5);
      p.x.fillStyle = 'rgba(214,166,38,0.95)';
      p.x.beginPath(); p.x.moveTo(cx, cy - s * 0.62); p.x.lineTo(cx + s * 0.58, cy + s * 0.36); p.x.lineTo(cx - s * 0.58, cy + s * 0.36); p.x.closePath(); p.x.fill();
      p.x.strokeStyle = '#26211d'; p.x.lineWidth = 0.014; p.x.stroke();
      p.text('！', cx, cy + s * 0.06, s * 0.54, '#26211d', { weight: 800 });
      p.text('巻きこみ注意', cx, cy + s * 0.58, s * 0.2, 'rgba(236,230,214,0.92)');
    } else {
      p.line(cx - w * 0.3, y + h * 0.2, cx - w * 0.3, y + h * 0.8, 'rgba(12,12,12,0.5)', 0.05);
      p.line(cx - w * 0.31, y + h * 0.2, cx - w * 0.31, y + h * 0.8, 'rgba(255,255,255,0.25)', 0.012);
      p.dot(cx + w * 0.1, cy, 0.12, 'rgba(22,22,22,0.8)');
      for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283; p.line(cx + w * 0.1, cy, cx + w * 0.1 + Math.cos(a) * 0.11, cy + Math.sin(a) * 0.11, 'rgba(168,60,40,0.95)', 0.02); }
      p.x.strokeStyle = 'rgba(168,60,40,0.95)'; p.x.lineWidth = 0.022; p.x.beginPath(); p.x.arc(cx + w * 0.1, cy, 0.11, 0, 7); p.x.stroke();
    }
  }
  p.hazard(0, p.h - base, p.w, base);
  p.wear(0, 0, p.w, p.h, Math.round(p.w * p.h * 9), 'dark');
  p.grime(0.55);
};

const controlPanel: Draw = (p) => {
  p.panel(0.05, 0.05, p.w - 0.1, p.h - 0.2, 0.012);
  for (let j = 0; j < 4; j++) for (let i = 0; i < Math.floor((p.w - 0.3) / 0.17); i++) {
    const [x, y] = [0.22 + i * 0.17, 0.34 + j * 0.2];
    p.dot(x, y, 0.036, 'rgba(30,30,30,0.9)');
    p.dot(x, y, 0.026, ['#b3402e', '#5e8f54', '#d3a02c', '#d9d5c6'][(i + j * 2) % 4]);
    p.dot(x - 0.008, y - 0.008, 0.009, 'rgba(255,255,255,0.55)');
    p.rect(x - 0.045, y + 0.048, 0.09, 0.026, '#ece6d6');
  }
  p.text('制　御　盤', p.w / 2, 0.16, 0.1, INK);
  p.vents(p.w * 0.25, p.h * 0.66, p.w * 0.5, 7, 0.045);
  p.grime(0.4);
};

const fan: Draw = (p) => {
  const r = Math.min(p.h * 0.41, p.w * 0.27);
  const n = p.w > p.h * 2.2 ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const x = n === 1 ? p.w * 0.38 : p.w * (0.28 + k * 0.44);
    const y = p.h / 2;
    p.dot(x, y, r, 'rgba(16,18,18,0.88)');
    p.x.fillStyle = 'rgba(92,98,98,0.75)';
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283; p.x.beginPath(); p.x.moveTo(x, y); p.x.arc(x, y, r * 0.88, a, a + 0.85); p.x.fill(); }
    for (let i = 1; i <= 7; i++) { p.x.strokeStyle = 'rgba(214,212,202,0.75)'; p.x.lineWidth = 0.006; p.x.beginPath(); p.x.arc(x, y, (r * i) / 7, 0, 7); p.x.stroke(); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; p.line(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, 'rgba(214,212,202,0.75)', 0.005); }
    p.dot(x, y, r * 0.16, 'rgba(214,212,202,0.95)');
  }
  p.panel(0.012, 0.012, p.w - 0.024, p.h - 0.04);
  p.grime(0.4);
};

const carton = (label: 'mikan' | 'company'): Draw => (p) => {
  p.rect(p.w / 2 - 0.028, 0, 0.056, p.h * 0.34, 'rgba(206,176,120,0.75)');
  if (label === 'mikan') {
    const s = Math.min(p.h * 0.42, p.w * 0.24);
    p.dot(p.w * 0.24, p.h * 0.56, s * 0.52, '#d9792b');
    p.dot(p.w * 0.22, p.h * 0.5, s * 0.16, 'rgba(255,220,160,0.5)');
    p.x.fillStyle = '#4c7a3c';
    p.x.beginPath(); p.x.ellipse(p.w * 0.27, p.h * 0.56 - s * 0.55, s * 0.24, s * 0.1, -0.5, 0, 7); p.x.fill();
    p.text('みかん', p.w * 0.66, p.h * 0.5, s * 0.9, '#b04a1e', { font: MINCHO, weight: 800, max: p.w * 0.52 });
    p.text('山の農園　十キロ', p.w * 0.66, p.h * 0.82, s * 0.28, '#4a3a26', { max: p.w * 0.5 });
  } else {
    p.cat(p.w * 0.2, p.h * 0.6, Math.min(p.w, p.h) * 0.11, INK);
    p.text(COMPANY, p.w * 0.62, p.h * 0.6, Math.min(p.h * 0.18, p.w * 0.13), INK, { max: p.w * 0.6 });
  }
  p.wear(0, 0, p.w, p.h, 24, 'dark');
  p.grime(0.3);
};

const cartonTop: Draw = (p) => {
  p.line(0, p.h / 2, p.w, p.h / 2, 'rgba(50,30,14,0.7)', 0.006);
  p.rect(0, p.h / 2 - 0.028, p.w, 0.056, 'rgba(206,176,120,0.7)');
};

// ------------------------------------------------------------------ 家の物

/** 木の扉（把手つき） */
const doors = (count: number, knob: string): Draw => (p) => {
  const n = Math.max(1, Math.round(p.w / count));
  for (let i = 0; i < n; i++) {
    const w = p.w / n;
    p.panel(i * w + 0.01, 0.014, w - 0.02, p.h - 0.05, 0.007);
    p.frame(i * w + w * 0.14, 0.014 + p.h * 0.1, w * 0.72, p.h * 0.72, 'rgba(0,0,0,0.2)', 0.005);
    const kx = i % 2 === 0 ? (i + 1) * w - 0.05 : i * w + 0.05;
    p.dot(kx + 0.003, p.h * 0.42 + 0.005, 0.017, 'rgba(0,0,0,0.4)');
    p.dot(kx, p.h * 0.42, 0.015, knob);
    p.dot(kx - 0.004, p.h * 0.42 - 0.004, 0.005, 'rgba(255,255,255,0.6)');
  }
  p.rect(0, p.h - 0.036, p.w, 0.036, 'rgba(10,8,6,0.5)');
};

/** 和箪笥の引き出し。鉄の金具と引き手 */
export const tansu = (rows: number): Draw => (p) => {
  const h = p.h / rows;
  for (let j = 0; j < rows; j++) {
    const y = j * h;
    p.panel(0.016, y + 0.01, p.w - 0.032, h - 0.02, 0.008);
    for (const [x, s] of [[0.018, 1], [p.w - 0.018, -1]] as const) for (const [cy, t] of [[y + 0.012, 1], [y + h - 0.012, -1]] as const) {
      p.x.fillStyle = 'rgba(26,24,24,0.92)';
      p.x.beginPath(); p.x.moveTo(x, cy); p.x.lineTo(x + s * 0.09, cy); p.x.lineTo(x + s * 0.03, cy + t * 0.03); p.x.lineTo(x, cy + t * 0.09); p.x.fill();
    }
    for (const x of p.w > 0.9 ? [p.w * 0.27, p.w * 0.73] : [p.w * 0.5]) {
      p.x.fillStyle = 'rgba(26,24,24,0.95)';
      p.x.beginPath(); p.x.ellipse(x, y + h * 0.45, 0.075, 0.034, 0, 0, 7); p.x.fill();
      p.x.strokeStyle = 'rgba(12,12,12,0.95)'; p.x.lineWidth = 0.013;
      p.x.beginPath(); p.x.arc(x, y + h * 0.45, 0.056, 0.15, Math.PI - 0.15); p.x.stroke();
      p.x.strokeStyle = 'rgba(190,190,186,0.45)'; p.x.lineWidth = 0.004;
      p.x.beginPath(); p.x.arc(x, y + h * 0.45, 0.053, 0.2, Math.PI - 0.2); p.x.stroke();
    }
    p.dot(p.w / 2, y + h * 0.4, 0.022, 'rgba(26,24,24,0.9)');
    p.rect(p.w / 2 - 0.003, y + h * 0.4 - 0.004, 0.006, 0.016, 'rgba(200,196,180,0.7)');
  }
};

const fridge: Draw = (p) => {
  const cut = p.h * 0.34;
  for (const [y, h] of [[0.015, cut - 0.02], [cut + 0.01, p.h - cut - 0.07]]) p.panel(0.014, y, p.w - 0.028, h, 0.009);
  for (const [y, h] of [[cut - 0.3, 0.24], [cut + 0.08, 0.42]]) { p.rect(0.055, y, 0.026, h, 'rgba(120,124,124,0.95)'); p.rect(0.058, y, 0.008, h, 'rgba(255,255,255,0.75)'); }
  // 磁石で留めた、くらしの紙
  p.sheet(0.2, cut + 0.14, 0.2, 0.26, '#f3eddd', false);
  p.text('買う物', 0.3, cut + 0.175, 0.03, INK, { font: MINCHO });
  ['じゃがいも', 'にんじん', 'カリカリ', 'カリカリ'].forEach((s, i) => p.text(s, 0.3, cut + 0.22 + i * 0.042, 0.026, INK, { font: MINCHO, weight: 400 }));
  p.dot(0.3, cut + 0.142, 0.016, '#b3402e');
  p.sheet(0.44, cut + 0.18, 0.17, 0.13, '#f7f3e8', false);
  p.rect(0.452, cut + 0.192, 0.146, 0.092, '#73805e');
  p.cat(0.52, cut + 0.24, 0.028, '#2e2a28');
  p.dot(0.525, cut + 0.182, 0.013, '#d3a02c');
  p.text('ゴミ　月・木', 0.52, cut + 0.36, 0.03, INK);
};

const kitchenFront: Draw = (p) => {
  const n = Math.round(p.w / 0.6);
  const w = p.w / n;
  for (let i = 0; i < n; i++) {
    const x = i * w;
    p.panel(x + 0.008, 0.06, w - 0.016, 0.17, 0.006);
    p.panel(x + 0.008, 0.24, w - 0.016, p.h - 0.34, 0.006);
    for (const y of [0.11, 0.29]) { p.rect(x + w / 2 - 0.08, y, 0.16, 0.014, 'rgba(120,118,110,0.95)'); p.rect(x + w / 2 - 0.08, y, 0.16, 0.004, 'rgba(255,255,255,0.7)'); }
  }
  p.rect(0, 0, p.w, 0.045, 'rgba(196,196,190,0.95)');
  p.line(0, 0.045, p.w, 0.045, 'rgba(0,0,0,0.45)', 0.008);
  p.rect(0, p.h - 0.09, p.w, 0.09, 'rgba(16,14,12,0.7)');
  // 取っ手に掛けた布巾
  p.rect(w * 1.5 - 0.07, 0.112, 0.14, 0.24, '#e8e0cc');
  for (const o of [0.02, 0.035, 0.105, 0.12]) p.rect(w * 1.5 - 0.07 + o, 0.112, 0.006, 0.24, '#b3402e');
};

const kitchenTop: Draw = (p) => {
  p.rect(0, 0, p.w, p.h, 'rgba(178,180,176,0.96)');
  for (let i = 0; i < 500; i++) p.rect(p.rand() * p.w, p.rand() * p.h, 0.05, 0.001, p.rand() > 0.5 ? 'rgba(255,255,255,0.25)' : 'rgba(60,60,60,0.12)');
  // 流し
  const g = p.x.createLinearGradient(0.3, 0.12, 0.3, 0.58);
  g.addColorStop(0, 'rgba(66,70,70,1)');
  g.addColorStop(1, 'rgba(150,154,152,1)');
  p.x.fillStyle = g;
  p.x.fillRect(0.28, 0.12, 0.78, 0.44);
  p.frame(0.28, 0.12, 0.78, 0.44, 'rgba(230,232,230,0.9)', 0.012);
  p.dot(0.67, 0.36, 0.035, 'rgba(40,42,42,0.9)');
  // 二口のこんろ
  p.rect(1.78, 0.1, 0.78, 0.5, 'rgba(24,24,24,0.96)');
  for (const x of [1.98, 2.36]) {
    p.dot(x, 0.34, 0.115, 'rgba(62,62,60,1)');
    p.dot(x, 0.34, 0.07, 'rgba(20,20,20,1)');
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; p.line(x + Math.cos(a) * 0.05, 0.34 + Math.sin(a) * 0.05, x + Math.cos(a) * 0.14, 0.34 + Math.sin(a) * 0.14, 'rgba(110,108,104,1)', 0.012); }
  }
  // まな板と包丁のあと
  p.rect(1.16, 0.16, 0.5, 0.3, '#c9a672');
  p.frame(1.16, 0.16, 0.5, 0.3, 'rgba(70,44,20,0.6)', 0.005);
  for (let i = 0; i < 12; i++) p.line(1.22 + p.rand() * 0.38, 0.2 + p.rand() * 0.2, 1.24 + p.rand() * 0.38, 0.22 + p.rand() * 0.2, 'rgba(90,60,30,0.35)', 0.002);
};

const newspaper: Draw = (p) => {
  p.rect(0, 0, p.w, p.h, '#ddd7c6');
  p.text('山ねこ新聞', p.w * 0.9, p.h * 0.12, p.h * 0.1, '#26211d', { font: MINCHO, weight: 800, upright: true });
  for (let c = 0; c < 3; c++) for (let i = 0; i < 34; i++) p.rect(0.03 + i * p.w * 0.022, p.h * (0.08 + c * 0.3), 0.004, p.h * (0.18 + p.rand() * 0.06), 'rgba(40,36,32,0.55)');
  p.rect(0.04, p.h * 0.36, p.w * 0.34, p.h * 0.28, '#8f897c');
  p.text('梅雨、まもなく明け', p.w * 0.45, p.h * 0.06, p.h * 0.07, '#26211d', { font: MINCHO, weight: 800, max: p.w * 0.62 });
  p.line(p.w * 0.5, 0, p.w * 0.5, p.h, '#e6e0cf', 0.008);
  p.line(0, p.h * 0.5, p.w, p.h * 0.5, '#e6e0cf', 0.008);
};

const layers: Draw = (p) => { for (let y = 0.012; y < p.h; y += 0.012 + p.rand() * 0.006) p.line(0, y, p.w, y + (p.rand() - 0.5) * 0.006, 'rgba(60,50,36,0.4)', 0.003); };

const zabuton: Draw = (p) => {
  p.waves(0.03, 0.03, p.w - 0.06, p.h - 0.06, 0.055, 'rgba(236,228,210,0.62)');
  p.frame(0.018, 0.018, p.w - 0.036, p.h - 0.036, 'rgba(14,26,50,0.7)', 0.01);
  p.dot(p.w / 2, p.h / 2, 0.022, 'rgba(236,228,210,0.95)');
};

const futon: Draw = (p) => {
  for (let i = 0; i * 0.38 < p.w; i++) for (let j = 0; j * 0.38 < p.h; j++) {
    const [x, y] = [0.2 + i * 0.38 + (j % 2) * 0.19, 0.2 + j * 0.38];
    for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283 - 1.57; p.dot(x + Math.cos(a) * 0.034, y + Math.sin(a) * 0.034, 0.026, 'rgba(150,120,164,0.42)'); }
    p.dot(x, y, 0.014, 'rgba(226,190,110,0.75)');
  }
  // 折り返した衿の白
  p.rect(0, 0, p.w, 0.34, 'rgba(250,247,238,0.92)');
  p.line(0, 0.34, p.w, 0.34, 'rgba(60,50,60,0.4)', 0.012);
  for (let i = 0; i < 16; i++) { const y = 0.4 + p.rand() * (p.h - 0.5); p.x.strokeStyle = 'rgba(70,56,60,0.14)'; p.x.lineWidth = 0.02; p.x.beginPath(); p.x.moveTo(p.rand() * p.w, y); p.x.bezierCurveTo(p.rand() * p.w, y + 0.1, p.rand() * p.w, y - 0.1, p.rand() * p.w, y + 0.06); p.x.stroke(); }
};

const seams: Draw = (p) => {
  const n = Math.max(1, Math.round(p.w / 0.95));
  for (let i = 1; i < n; i++) { p.line((p.w * i) / n, 0, (p.w * i) / n, p.h, 'rgba(24,16,10,0.62)', 0.012); p.line((p.w * i) / n + 0.01, 0, (p.w * i) / n + 0.01, p.h, 'rgba(255,240,216,0.2)', 0.006); }
  p.frame(0.022, 0.022, p.w - 0.044, p.h - 0.044, 'rgba(40,28,18,0.4)', 0.005);
};

const photo: Draw = (p) => {
  p.rect(0, 0, p.w, p.h, '#6b4a2e');
  p.panel(0.004, 0.004, p.w - 0.008, p.h - 0.008, 0.005);
  const m = 0.026;
  p.rect(m, m, p.w - 2 * m, p.h - 2 * m, '#f5f0e2');
  const [x, y, w, h] = [m + 0.014, m + 0.014, p.w - 2 * m - 0.028, p.h - 2 * m - 0.028];
  const g = p.x.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#7f936c'); g.addColorStop(0.55, '#4f6143'); g.addColorStop(1, '#574b38');
  p.x.fillStyle = g; p.x.fillRect(x, y, w, h);
  p.rect(x + w * 0.2, y + h * 0.52, w * 0.58, h * 0.36, '#b98f5b');
  p.x.fillStyle = '#2f2b2a'; p.x.beginPath(); p.x.ellipse(x + w * 0.49, y + h * 0.52, w * 0.22, h * 0.13, 0, 0, 7); p.x.fill();
  p.x.fillStyle = '#2b4e85'; p.x.beginPath(); p.x.arc(x + w * 0.6, y + h * 0.42, w * 0.37, Math.PI, 0); p.x.fill();
};

const mailbox: Draw = (p) => {
  p.panel(0.02, 0.06, p.w - 0.04, 0.5, 0.008);
  p.rect(0.07, 0.15, p.w - 0.14, 0.032, 'rgba(12,8,8,0.9)');
  p.text('〒', p.w / 2, 0.34, 0.17, 'rgba(242,234,218,0.95)');
  p.rect(0, 0.62, p.w, p.h - 0.62, 'rgba(20,14,12,0.35)');
};

const riser: Draw = (p) => { p.rect(0, 0, p.w, 0.022, 'rgba(40,24,12,0.55)'); p.grime(0.2); };

const tvStand: Draw = (p) => {
  p.rect(0.05, 0.08, p.w * 0.56, p.h - 0.16, 'rgba(14,10,8,0.86)');
  p.rect(0.12, 0.19, 0.42, 0.1, '#30343a');
  p.dot(0.5, 0.24, 0.007, '#7fd07f');
  p.panel(p.w * 0.66, 0.06, p.w * 0.3, p.h - 0.12, 0.007);
  p.dot(p.w * 0.7, p.h * 0.45, 0.014, '#c9b58a');
};

const tower: Draw = (p) => {
  // 付いたままの値札
  p.line(p.w * 0.5, 0.012, p.w * 0.62, 0.06, 'rgba(236,230,214,0.9)', 0.003);
  p.x.save(); p.x.translate(p.w * 0.62, 0.05); p.x.rotate(0.24);
  p.rect(0, 0, 0.11, 0.068, '#f5efdf');
  p.text('６，９８０円', 0.055, 0.036, 0.018, '#b3402e', { max: 0.095 });
  p.x.restore();
};

const shed: Draw = (p) => {
  const n = 3;
  for (let i = 0; i < n; i++) {
    p.panel((p.w / n) * i + 0.01, 0.05, p.w / n - 0.02, p.h - 0.12, 0.009);
    for (let x = 0.07; x < p.w / n - 0.05; x += 0.07) p.line((p.w / n) * i + x, 0.09, (p.w / n) * i + x, p.h - 0.1, 'rgba(0,0,0,0.16)', 0.012);
    p.rect((p.w / n) * (i + (i % 2 ? 0.12 : 0.84)), p.h * 0.45, 0.024, 0.13, 'rgba(24,24,24,0.8)');
  }
  p.grime(0.45);
};

const cover: Draw = (p) => {
  // 自転車のカバー：たるみと、洗濯ばさみで留めた裾
  for (let i = 0; i < 11; i++) {
    const x = p.rand() * p.w;
    p.x.strokeStyle = i % 2 ? 'rgba(20,24,28,0.26)' : 'rgba(255,255,255,0.2)';
    p.x.lineWidth = 0.02 + p.rand() * 0.02;
    p.x.beginPath(); p.x.moveTo(x, 0); p.x.bezierCurveTo(x + 0.1, p.h * 0.3, x - 0.16 + p.rand() * 0.3, p.h * 0.6, x + (p.rand() - 0.5) * 0.4, p.h); p.x.stroke();
  }
  p.rect(0, p.h - 0.07, p.w, 0.07, 'rgba(10,10,12,0.5)');
};

const copier: Draw = (p) => {
  p.panel(0.02, 0.02, p.w - 0.04, 0.2, 0.007);
  p.rect(0.06, 0.06, 0.24, 0.11, '#1f2a2c');
  p.rect(0.07, 0.07, 0.22, 0.09, '#7f9a86');
  for (let i = 0; i < 6; i++) p.dot(0.4 + (i % 3) * 0.055, 0.09 + Math.floor(i / 3) * 0.055, 0.017, i === 5 ? '#5e8f54' : '#5a5f60');
  for (let i = 0; i < 3; i++) { p.panel(0.03, 0.27 + i * 0.22, p.w - 0.06, 0.19, 0.007); p.rect(p.w / 2 - 0.1, 0.34 + i * 0.22, 0.2, 0.03, 'rgba(30,30,30,0.7)'); }
};

const papers: Draw = (p) => {
  p.rect(0, 0, p.w, p.h, '#ece6d6');
  p.text('日　報', p.w / 2, p.h * 0.17, p.h * 0.13, INK, { font: MINCHO });
  for (let i = 0; i < 6; i++) p.line(p.w * 0.1, p.h * (0.32 + i * 0.1), p.w * (0.6 + p.rand() * 0.3), p.h * (0.32 + i * 0.1), 'rgba(40,36,32,0.6)', 0.003);
  p.paw(p.w * 0.76, p.h * 0.8, p.h * 0.1, 'rgba(70,58,48,0.6)');
};

/** 脚のある家具。当たり判定は箱のままなので、脚の間は暗い影として描く */
const legs = (leg: number): Draw => (p) => {
  const top = Math.min(0.075, p.h * 0.16);
  const g = p.x.createLinearGradient(0, top, 0, p.h);
  g.addColorStop(0, 'rgba(12,8,5,0.96)');
  g.addColorStop(1, 'rgba(26,18,12,0.9)');
  p.x.fillStyle = g;
  p.x.fillRect(leg, top, p.w - 2 * leg, p.h - top);
  p.rect(leg, p.h * 0.62, p.w - 2 * leg, 0.032, 'rgba(142,100,62,0.95)');
  p.rect(leg, p.h * 0.62 + 0.026, p.w - 2 * leg, 0.006, 'rgba(0,0,0,0.5)');
  p.line(0, top, p.w, top, 'rgba(20,12,6,0.7)', 0.007);
  for (const x of [leg, p.w - leg]) p.line(x, top, x, p.h, 'rgba(20,12,6,0.6)', 0.005);
};

/** 椅子の座面：ひもで留めた薄い座ぶとん */
const seat: Draw = (p) => {
  const m = 0.035;
  p.rect(m + 0.006, m + 0.008, p.w - 2 * m, p.h - 2 * m, 'rgba(20,12,6,0.45)');
  p.rect(m, m, p.w - 2 * m, p.h - 2 * m, '#8c6a52');
  for (let i = 1; i < 9; i++) { const t = m + ((p.w - 2 * m) * i) / 9; p.line(t, m, t, p.h - m, 'rgba(236,222,196,0.4)', 0.008); p.line(m, t, p.w - m, t, 'rgba(236,222,196,0.3)', 0.008); }
  p.frame(m, m, p.w - 2 * m, p.h - 2 * m, 'rgba(40,24,14,0.6)', 0.007);
};

const boxLabel: Draw = (p) => {
  p.sheet(p.w / 2 - 0.11, p.h * 0.36, 0.22, 0.075, '#efe7d2', false);
  p.text('冬もの', p.w / 2, p.h * 0.36 + 0.038, 0.046, INK, { font: MINCHO });
};

/** 段ボールを積んだ山：1箱ずつの継ぎ目と印 */
const cartons: Draw = (p) => {
  const cols = Math.max(1, Math.round(p.w / 0.56));
  const rows = Math.max(1, Math.round(p.h / 0.37));
  const [w, h] = [p.w / cols, p.h / rows];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const [x, y] = [i * w, j * h];
    p.rect(x, y, w, h, `rgba(${p.rand() > 0.5 ? '255,226,176' : '70,40,14'},${0.05 + p.rand() * 0.11})`);
    p.rect(x + w / 2 - 0.026, y, 0.052, h * 0.36, 'rgba(206,176,120,0.72)');
    p.line(x, y + 0.003, x + w, y + 0.003, 'rgba(24,12,4,0.85)', 0.012);
    p.line(x + 0.003, y, x + 0.003, y + h, 'rgba(24,12,4,0.8)', 0.011);
    if ((i * 2 + j) % 3 !== 2) {
      p.cat(x + w * 0.24, y + h * 0.64, h * 0.13, INK);
      p.text(COMPANY, x + w * 0.62, y + h * 0.62, h * 0.17, INK, { max: w * 0.5 });
    } else p.sheet(x + w * 0.56, y + h * 0.42, w * 0.3, h * 0.34, '#efe9da', false);
  }
  p.wear(0, 0, p.w, p.h, 40, 'dark');
  p.grime(0.35);
};
const cartonsTop: Draw = (p) => {
  const [nx, ny] = [Math.max(1, Math.round(p.w / 0.56)), Math.max(1, Math.round(p.h / 0.42))];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const [w, h] = [p.w / nx, p.h / ny];
    p.rect(i * w, j * h + h / 2 - 0.026, w, 0.052, 'rgba(206,176,120,0.7)');
    p.frame(i * w, j * h, w, h, 'rgba(24,12,4,0.7)', 0.01);
  }
};

/** 粉の紙袋を積んだ山 */
const sacks: Draw = (p) => {
  const rows = Math.max(2, Math.round(p.h / 0.16));
  const h = p.h / rows;
  for (let j = 0; j < rows; j++) {
    const w = 0.62;
    for (let x = j % 2 ? -w / 2 : 0; x < p.w; x += w) {
      const g = p.x.createLinearGradient(0, j * h, 0, (j + 1) * h);
      g.addColorStop(0, 'rgba(255,248,230,0.35)'); g.addColorStop(0.5, 'rgba(160,136,100,0.12)'); g.addColorStop(1, 'rgba(34,22,10,0.8)');
      p.x.fillStyle = g; p.x.fillRect(x, j * h, w, h);
      p.line(x, j * h, x, (j + 1) * h, 'rgba(34,22,10,0.75)', 0.016);
      if ((Math.round(x * 10) + j) % 3 === 0) p.text('研磨材　二十瓩', x + w / 2, j * h + h * 0.46, h * 0.36, 'rgba(120,52,34,0.75)', { max: w * 0.7 });
    }
  }
  p.grime(0.3);
};

/** 小さな部品の引き出しが並ぶ箱 */
const bins: Draw = (p) => {
  const [nx, ny] = [Math.max(2, Math.round(p.w / 0.2)), Math.max(2, Math.round(p.h / 0.16))];
  const [w, h] = [p.w / nx, p.h / ny];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    p.rect(i * w + 0.008, j * h + 0.008, w - 0.016, h - 0.016, ['#c98a3a', '#9fae8c', '#b8b3a2', '#a7523a'][(i * 5 + j * 3) % 4]);
    p.panel(i * w + 0.008, j * h + 0.008, w - 0.016, h - 0.016, 0.005);
    p.rect(i * w + w * 0.3, j * h + h * 0.24, w * 0.4, h * 0.26, '#ece6d6');
    p.rect(i * w + w * 0.36, j * h + h * 0.64, w * 0.28, 0.014, 'rgba(20,20,20,0.75)');
  }
  p.grime(0.3);
};

/** 自動販売機。釣り銭切れで、缶コーヒーだけ売り切れ */
const vending: Draw = (p) => {
  p.panel(0.012, 0.012, p.w - 0.024, p.h - 0.08, 0.01);
  p.rect(0.06, 0.1, p.w - 0.12, 0.86, '#f4f3ea');
  p.text('つめた〜い　あったか〜い', p.w / 2, 0.06, 0.05, '#a8472f', { max: p.w * 0.8, weight: 800 });
  const colors = ['#8c4a2a', '#5e8f54', '#c98a2a', '#b3402e', '#e8e0cc', '#6b5a48'];
  for (let r = 0; r < 3; r++) {
    const y = 0.14 + r * 0.275;
    p.rect(0.06, y + 0.2, p.w - 0.12, 0.012, '#8d918c');
    for (let i = 0; i < 7; i++) {
      const x = 0.095 + i * ((p.w - 0.2) / 6.6);
      p.rect(x, y + 0.035, 0.062, 0.165, colors[(i * 2 + r * 3) % 6]);
      p.rect(x + 0.006, y + 0.035, 0.012, 0.165, 'rgba(255,255,255,0.45)');
      p.rect(x, y + 0.095, 0.062, 0.04, 'rgba(248,244,232,0.85)');
      p.dot(x + 0.031, y + 0.234, 0.013, r === 2 && i < 3 ? '#b3402e' : '#4e6b52');
    }
  }
  p.rect(p.w - 0.23, 1.02, 0.15, 0.2, '#b9bdb8');
  p.rect(p.w - 0.18, 1.05, 0.05, 0.008, '#1c1c1c');
  p.dot(p.w - 0.115, 1.12, 0.018, '#6b6f6c');
  p.rect(p.w - 0.21, 1.32, 0.11, 0.09, 'rgba(20,20,20,0.85)');
  p.rect(0.12, 1.44, p.w - 0.42, 0.2, 'rgba(18,18,18,0.92)');
  p.frame(0.12, 1.44, p.w - 0.42, 0.2, '#9aa09c', 0.014);
  p.cat(0.24, 1.2, 0.09, '#a8472f');
  p.text('山ねこ飲料', 0.5, 1.2, 0.09, '#a8472f', { max: 0.42, weight: 800 });
  p.rect(0, p.h - 0.06, p.w, 0.06, 'rgba(14,14,14,0.7)');
};

/** 工作機械の正面：のぞき窓の付いた引き戸と操作盤 */
const cnc: Draw = (p) => {
  const w = Math.min(p.w * 0.62, 1.75);
  p.panel(0.05, 0.06, p.w - 0.1, p.h - 0.3, 0.014);
  p.panel(0.14, 0.3, w / 2, p.h - 0.85, 0.014);
  p.panel(0.14 + w / 2, 0.3, w / 2, p.h - 0.85, 0.014);
  for (const x of [0.14 + w * 0.08, 0.14 + w * 0.56]) {
    const g = p.x.createLinearGradient(x, 0.42, x + w * 0.36, 1.1);
    g.addColorStop(0, '#5d7170'); g.addColorStop(0.5, '#1f2a2a'); g.addColorStop(1, '#3b4a48');
    p.x.fillStyle = g; p.x.fillRect(x, 0.42, w * 0.36, 0.66);
    p.frame(x, 0.42, w * 0.36, 0.66, '#20262a', 0.022);
  }
  p.rect(0.14 + w / 2 - 0.09, 1.2, 0.03, 0.24, '#2a2d2c'); p.rect(0.14 + w / 2 + 0.06, 1.2, 0.03, 0.24, '#2a2d2c');
  const x = 0.14 + w + 0.1;
  const cw = p.w - x - 0.12;
  if (cw > 0.3) {
    p.rect(x, 0.4, cw, 1.15, '#5c665f'); p.panel(x, 0.4, cw, 1.15, 0.01);
    p.rect(x + 0.05, 0.46, cw - 0.1, 0.3, '#182420');
    ['Ｘ　１２．０４０', 'Ｚ　－３．５００', '休止中'].forEach((s, i) => p.text(s, x + 0.08, 0.52 + i * 0.085, 0.052, i === 2 ? '#d3a02c' : '#8fc79a', { align: 'left', max: cw - 0.18 }));
    for (let i = 0; i < 20; i++) p.rect(x + 0.06 + (i % 5) * ((cw - 0.12) / 5), 0.84 + Math.floor(i / 5) * 0.085, (cw - 0.12) / 5 - 0.016, 0.062, i === 7 ? '#d3a02c' : '#cfd3c8');
    p.dot(x + cw * 0.3, 1.38, 0.055, '#d3a02c'); p.dot(x + cw * 0.3, 1.38, 0.042, '#b3402e');
    p.dot(x + cw * 0.72, 1.38, 0.05, '#26292a');
  }
  p.cat(0.28, 0.17, 0.055, INK);
  p.text(COMPANY, 0.72, 0.17, 0.09, INK, { max: 0.62 });
  p.hazard(0, p.h - 0.16, p.w, 0.16);
  p.grime(0.4);
};

/** 本の背 */
const books: Draw = (p) => {
  const rows = Math.max(1, Math.round((p.h - 0.04) / 0.33));
  const h = (p.h - 0.03) / rows;
  const t = 0.022;
  for (let j = 0; j < rows; j++) {
    const y = j * h + t;
    p.rect(t, y, p.w - 2 * t, h - t, 'rgba(20,12,6,0.88)');
    let x = t + 0.006;
    const full = p.w - t - (j === rows - 1 ? 0.02 : p.rand() * 0.3 * p.w);
    while (x < full - 0.02) {
      const w = 0.016 + p.rand() * 0.028;
      const bh = (h - t) * (0.62 + p.rand() * 0.3);
      p.rect(x, y + h - t - bh, w, bh, ['#8c4a34', '#c7b68e', '#5e6b4c', '#4b3a32', '#b98f4a', '#d8d0bc', '#75665a', '#8f7f9a'][Math.floor(p.rand() * 8)]);
      p.rect(x, y + h - t - bh, w * 0.24, bh, 'rgba(255,255,255,0.16)');
      p.rect(x + w * 0.2, y + h - t - bh * 0.8, w * 0.6, bh * 0.2, 'rgba(240,232,208,0.6)');
      x += w + 0.002;
    }
  }
};

/** ふすま：黒い縁と引き手、すその青海波（藍は使わない） */
export const fusuma: Draw = (p) => {
  p.waves(0.03, p.h * 0.6, p.w - 0.06, p.h * 0.37, 0.12, 'rgba(120,138,104,0.42)');
  const g = p.x.createLinearGradient(0, p.h * 0.5, 0, p.h * 0.75);
  g.addColorStop(0, 'rgba(240,232,212,1)'); g.addColorStop(1, 'rgba(240,232,212,0)');
  p.x.fillStyle = g; p.x.fillRect(0, p.h * 0.55, p.w, p.h * 0.2);
  p.frame(0.014, 0.014, p.w - 0.028, p.h - 0.028, '#2a211b', 0.028);
  for (const x of [0.085, p.w - 0.085]) { p.dot(x, p.h * 0.53, 0.034, '#2a211b'); p.dot(x, p.h * 0.53, 0.026, '#7a5f3a'); p.dot(x + 0.004, p.h * 0.53 + 0.004, 0.02, '#3a2c1e'); }
};

/** 軽トラの運転台 */
const cab = (side: 'front' | 'back' | 'door'): Draw => (p) => {
  const pane = (x: number, y: number, w: number, h: number): void => {
    const g = p.x.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#a9babb'); g.addColorStop(0.4, '#39474a'); g.addColorStop(1, '#5d6d6e');
    p.x.fillStyle = g; p.x.fillRect(x, y, w, h);
    p.frame(x, y, w, h, '#1f2222', 0.028);
  };
  if (side === 'front') {
    pane(0.1, 0.1, p.w - 0.2, 0.48);
    p.line(0.3, 0.56, 0.72, 0.44, '#1b1c1c', 0.016); p.line(0.78, 0.56, 1.18, 0.44, '#1b1c1c', 0.016);
    for (const x of [0.2, p.w - 0.2]) { p.dot(x, 0.84, 0.1, '#8f9492'); p.dot(x, 0.84, 0.082, '#eef0e6'); p.dot(x - 0.02, 0.82, 0.03, '#ffffff'); p.rect(x - 0.08, 0.96, 0.16, 0.05, '#cf7a2e'); }
    p.vents(0.42, 0.78, p.w - 0.84, 4, 0.034);
    p.rect(0, 1.06, p.w, 0.16, '#3a3d3c');
    p.rect(p.w / 2 - 0.17, 1.07, 0.34, 0.13, '#d9b93a'); p.text('山　２２－０２', p.w / 2, 1.135, 0.062, '#26211d', { max: 0.3 });
  } else if (side === 'back') { pane(0.2, 0.1, p.w - 0.4, 0.34); p.panel(0.04, 0.03, p.w - 0.08, p.h - 0.08, 0.01); } else {
    pane(0.18, 0.1, p.w - 0.42, 0.46);
    p.panel(0.12, 0.05, p.w - 0.3, p.h - 0.14, 0.014);
    p.rect(0.24, 0.66, 0.13, 0.03, '#2a2d2c');
    p.cat(p.w * 0.42, 0.9, 0.055, 'rgba(38,44,42,0.85)'); p.text(COMPANY, p.w * 0.66, 0.9, 0.075, 'rgba(38,44,42,0.85)', { max: 0.38 });
  }
  p.wear(0, 0, p.w, p.h, 50, 'dark');
  p.grime(0.5);
};

/** ほこらの格子戸 */
const lattice: Draw = (p) => {
  p.rect(p.w * 0.2, p.h * 0.32, p.w * 0.6, p.h * 0.6, 'rgba(14,10,7,0.92)');
  for (let i = 0; i <= 12; i++) p.rect(p.w * (0.2 + i * 0.05) - 0.007, p.h * 0.32, 0.014, p.h * 0.6, '#8a6a4c');
  for (const y of [0.32, 0.5, 0.7, 0.9]) p.rect(p.w * 0.19, p.h * y, p.w * 0.62, 0.026, '#8a6a4c');
  p.rect(p.w / 2 - 0.02, p.h * 0.32, 0.04, p.h * 0.6, '#6f5139');
};

const RULES: Record<string, readonly Rule[]> = {
  forest: [
    { on: /^軽トラの運転台/, sides: 's', draw: cab('front') },
    { on: /^軽トラの運転台/, sides: 'n', draw: cab('back') },
    { on: /^軽トラの運転台/, sides: 'ew', draw: cab('door') },
    { on: /^軽トラの荷台/, sides: 't', draw: (p) => { for (let x = 0.05; x < p.w; x += 0.11) { p.line(x, 0, x, p.h, 'rgba(0,0,0,0.28)', 0.02); p.line(x + 0.02, 0, x + 0.02, p.h, 'rgba(255,255,255,0.35)', 0.01); } p.wear(0, 0, p.w, p.h, 120, 'dark'); } },
    { on: /^通行止めの柵/, sides: 's', draw: (p) => { p.text('通　行　止', p.w / 2, 0.24, 0.2, '#a8402f', { max: p.w * 0.7, weight: 800 }); for (const x of [0.1, p.w - 0.34]) p.hazard(x, 0.09, 0.24, 0.3); p.wear(0, 0.06, p.w, 0.36, 70, 'erase'); } },
    { on: /^ほこら$/, sides: 's', draw: lattice },
    { on: /^さい銭箱/, sides: 's', draw: (p) => { p.frame(0.015, 0.04, p.w - 0.03, p.h - 0.055, 'rgba(30,18,10,0.7)', 0.012); p.text('奉　納', p.w / 2, p.h * 0.56, 0.12, 'rgba(24,16,10,0.88)', { font: MINCHO, weight: 800 }); } },
    { on: /^小屋の中の木箱/, sides: 'nsew', draw: carton('mikan') },
    { on: /^小屋の中の木箱/, sides: 't', draw: cartonTop },
    { on: /^配電盤/, sides: 'n', draw: (p) => { p.panel(0.03, 0.03, p.w - 0.06, p.h - 0.12, 0.01); p.text('高電圧', p.w / 2, 0.36, 0.12, '#b3402e'); p.text('さわらないこと', p.w / 2, 0.5, 0.065, INK); p.rect(p.w - 0.13, 0.66, 0.03, 0.14, 'rgba(30,30,30,0.85)'); p.vents(0.2, 0.95, p.w - 0.4, 6); p.grime(0.5); } },
    { on: /^積んだ木材/, sides: 'ns', draw: (p) => { for (let y = 0; y < p.h; y += 0.1) { p.line(0, y, p.w, y, 'rgba(20,12,6,0.75)', 0.014); for (let x = 0; x < p.w; x += 0.45) p.line(x + (y * 7) % 0.4, y, x + (y * 7) % 0.4, y + 0.1, 'rgba(20,12,6,0.4)', 0.005); } } },
    { on: /^積んだ木材/, sides: 't', draw: (p) => glove(p, p.w * 0.36, p.h * 0.5, 0.17, 0.5) },
  ],
  factory: [
    { on: /木箱/, sides: 'nsew', draw: crate, kinds: 3 },
    { on: /木箱/, sides: 't', draw: crateTop },
    { on: /ロッカー/, sides: 'nsew', draw: locker },
    { on: /工具棚|書類棚/, sides: 'nsew', draw: cabinet },
    { on: /^(外の)?コンテナ/, sides: 'nsew', draw: container, scale: 0.6 },
    { on: /^工作機械/, sides: 'wn', draw: machine, kinds: 4, scale: 0.75 },
    { on: /^工作機械/, sides: 's', draw: cnc },
    { on: /^自動販売機/, sides: 'n', draw: vending, scale: 1.3 },
    { on: /^段ボールの山/, sides: 'nsew', draw: cartons, scale: 0.8 },
    { on: /^段ボールの山/, sides: 't', draw: cartonsTop, scale: 0.6 },
    { on: /^紙袋の山/, sides: 'nsew', draw: sacks, scale: 0.8 },
    { on: /^部品箱/, sides: 'nsew', draw: bins },
    { on: /^油のタンク/, sides: 'e', draw: (p) => { p.panel(0.04, 0.04, p.w - 0.08, p.h - 0.16, 0.012); p.bolts(0.1, 0.1, p.w - 0.2, p.h - 0.28, 0.014); p.text('潤　滑　油', p.w / 2, p.h * 0.34, 0.17, INK, { max: p.w * 0.7, weight: 800 }); p.text('火気厳禁', p.w / 2, p.h * 0.52, 0.1, '#b3402e', { weight: 800 }); p.rect(p.w - 0.3, 0.3, 0.05, 0.8, '#2a2d2c'); p.rect(p.w - 0.292, 0.66, 0.034, 0.43, '#c98a2a'); p.grime(0.6); } },
    { on: /^旋盤の主軸台/, sides: 's', draw: (p) => { p.panel(0.22, 0.05, p.w - 0.27, p.h - 0.12, 0.009); for (const x of [0.4, 0.62]) { p.dot(x, 0.2, 0.06, '#26292a'); p.line(x, 0.2, x + 0.05, 0.13, '#c9cdca', 0.014); } p.rect(0.76, 0.1, 0.16, 0.12, '#ece6d6'); p.dot(0.84, 0.36, 0.036, '#b3402e'); p.dot(0.7, 0.36, 0.036, '#5e8f54'); p.grime(0.4); } },
    { on: /^外の看板/, sides: 'ns', draw: (p) => { p.rect(0.05, 0.08, p.w - 0.1, 1.1, 'rgba(232,225,208,0.94)'); p.frame(0.05, 0.08, p.w - 0.1, 1.1, 'rgba(60,44,30,0.8)', 0.014); p.cat(p.w / 2, 0.4, 0.19, '#33383a'); p.text(COMPANY, p.w / 2, 0.76, 0.17, '#33383a', { max: p.w - 0.24, weight: 800 }); p.text('部品・試作　うけたまわります', p.w / 2, 0.97, 0.07, '#33383a', { max: p.w - 0.24 }); p.wear(0, 0, p.w, 1.2, 70, 'dark'); p.grime(0.5); } },
    { on: /^制御盤/, sides: 'e', draw: controlPanel },
    { on: /^室外機/, sides: 'nsew', draw: fan },
    { on: /^屋外の物置/, sides: 'nsew', draw: shed },
    { on: /^コピー機/, sides: 'nse', draw: copier },
    { on: /^(段ボール\d|台の上の段ボール|昼寝の段ボール)/, sides: 'nsew', draw: carton('company') },
    { on: /^(段ボール\d|台の上の段ボール)/, sides: 't', draw: cartonTop },
    { on: /^書類の山/, sides: 't', draw: papers, scale: 1.8 },
    { on: /^書類の山/, sides: 'nsew', draw: layers },
    { on: /^工具箱/, sides: 'nsew', draw: (p) => { p.line(0, p.h * 0.38, p.w, p.h * 0.38, 'rgba(10,6,4,0.7)', 0.01); p.rect(p.w / 2 - 0.05, p.h * 0.32, 0.1, 0.09, 'rgba(178,176,168,0.95)'); p.text('工具', p.w / 2, p.h * 0.72, 0.1, 'rgba(240,234,218,0.9)'); p.wear(0, 0, p.w, p.h, 40, 'dark'); } },
    { on: /^(打合せテーブル|会議机)/, sides: 'nsew', draw: legs(0.05) },
    { on: /^作業台/, sides: 't', draw: (p) => p.wear(0, 0, p.w, p.h, 160, 'dark') },
    { on: /^荷ほどき台/, sides: 't', draw: (p) => { p.wear(0, 0, p.w, p.h, 120, 'dark'); glove(p, 1.22, 0.52, 0.19, -0.4); p.x.save(); p.x.translate(1.6, 0.4); p.x.rotate(0.3); p.rect(0, 0, 0.42, 0.03, 'rgba(140,144,146,1)'); p.dot(0, 0.015, 0.045, 'rgba(140,144,146,1)'); p.dot(-0.012, 0.015, 0.02, 'rgba(60,44,30,1)'); p.x.restore(); p.x.strokeStyle = 'rgba(70,44,24,0.5)'; p.x.lineWidth = 0.007; p.x.beginPath(); p.x.arc(1.95, 0.66, 0.045, 0, 7); p.x.stroke(); } },
    { on: /^(作業台|荷ほどき台)/, sides: 'ns', draw: (p) => { p.rect(0, 0, p.w, 0.075, 'rgba(60,40,24,0.3)'); for (let i = 0; i < 4; i++) { p.panel(0.05 + i * 0.58, 0.11, 0.54, 0.2, 0.008); p.rect(0.26 + i * 0.58, 0.19, 0.12, 0.022, 'rgba(40,40,40,0.9)'); } p.rect(0.05, 0.36, p.w - 0.1, p.h - 0.4, 'rgba(16,10,6,0.62)'); p.grime(0.35); } },
  ],
  house: [
    { on: /^椅子（ダイニング/, sides: 'nsew', draw: legs(0.045), scale: 1.4 },
    { on: /^椅子（ダイニング/, sides: 't', draw: seat, scale: 1.4 },
    { on: /^冷蔵庫/, sides: 's', draw: fridge, scale: 1.7 },
    { on: /^キッチンのカウンター/, sides: 'ns', draw: kitchenFront },
    { on: /^キッチンのカウンター/, sides: 't', draw: kitchenTop },
    { on: /^吊戸棚/, sides: 's', draw: doors(0.5, '#c9b58a') },
    { on: /^靴箱/, sides: 'n', draw: doors(0.4, '#3a2c20') },
    { on: /^テレビ台/, sides: 'e', draw: tvStand },
    { on: /^タンス$/, sides: 's', draw: tansu(3) },
    { on: /^茶だんす/, sides: 's', draw: tansu(2) },
    { on: /^箱階段/, sides: 's', draw: (p) => tansu(Math.max(1, Math.round(p.h / 0.31)))(p, '') },
    { on: /^箱階段/, sides: 'w', draw: riser },
    { on: /^ふすま（/, sides: 'ns', draw: fusuma },
    { on: /^収納ボックス/, sides: 's', draw: boxLabel, scale: 1.4 },
    { on: /本棚/, sides: 'nsew', draw: books, scale: 1.3 },
    { on: /^(電話台|地球儀の台)/, sides: 'nsew', draw: doors(0.6, '#3a2c20') },
    { on: /^ミシン台/, sides: 'nsew', draw: legs(0.05) },
    { on: /^来客ぶとん/, sides: 'nsew', draw: layers },
    { on: /^玄関マット/, sides: 't', draw: (p) => { p.frame(0.04, 0.04, p.w - 0.08, p.h - 0.08, 'rgba(236,222,196,0.55)', 0.02); p.paw(p.w / 2, p.h / 2, 0.12, 'rgba(236,222,196,0.4)'); } },
    { on: /^サイドテーブル/, sides: 'nse', draw: doors(0.6, '#3a2c20') },
    { on: /^新聞の山/, sides: 't', draw: newspaper, scale: 1.8 },
    { on: /^(新聞|本)の山/, sides: 'nsew', draw: layers },
    { on: /座ぶとん/, sides: 't', draw: zabuton, scale: 1.4 },
    { on: /^ベッドの布団/, sides: 't', draw: futon },
    { on: /^ソファの(座面|背もたれ)/, sides: 'tns', draw: seams },
    { on: /^段ボール箱/, sides: 'nsew', draw: carton('mikan') },
    { on: /^段ボール箱/, sides: 't', draw: cartonTop },
    { on: /^ポスト/, sides: 'nsew', draw: mailbox },
    { on: /室外機/, sides: 'ns', draw: fan },
    { on: /^物置/, sides: 'nsew', draw: shed },
    { on: /^自転車/, sides: 'nsew', draw: cover },
    { on: /^キャットタワーの台（/, sides: 's', draw: tower, scale: 2 },
  ],
};

/** 軍手 */
function glove(p: Pen, x: number, y: number, size: number, turn: number): void {
  const c = p.x;
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  const k = size / 2;
  for (const [ox, oy, color] of [[0.012, 0.016, 'rgba(0,0,0,0.35)'], [0, 0, '#dcd7c8']] as const) {
    c.fillStyle = color;
    c.strokeStyle = color;
    c.lineCap = 'round';
    c.beginPath(); c.ellipse(ox, oy, k * 0.42, k * 0.5, 0, 0, 7); c.fill();
    c.lineWidth = k * 0.2;
    for (const [i, len] of [[-0.3, 0.86], [-0.1, 1], [0.1, 0.96], [0.29, 0.78]]) { c.beginPath(); c.moveTo(ox + i * k, oy - k * 0.3); c.lineTo(ox + i * k * 1.35, oy - k * len); c.stroke(); }
    c.beginPath(); c.moveTo(ox + k * 0.36, oy + k * 0.1); c.lineTo(ox + k * 0.74, oy - k * 0.24); c.stroke();
    c.fillRect(ox - k * 0.34, oy + k * 0.36, k * 0.68, k * 0.42);
  }
  c.fillStyle = '#c9a43a';
  c.fillRect(-k * 0.34, k * 0.7, k * 0.68, k * 0.08);
  for (let i = -5; i <= 5; i++) p.line(i * k * 0.07, k * 0.38, i * k * 0.07, k * 0.68, 'rgba(120,112,96,0.5)', 0.002);
  c.restore();
}

/** 円柱（ドラム缶など）の描き込み */
function paintCylinder(a: Atlas, s: Extract<SolidDef, { kind: 'cylinder' }>): void {
  if (/ドラム缶/.test(s.name)) {
    const h = s.top - s.bottom;
    const turn = (s.x * 7.3 + s.z * 3.1) % 6.283;
    a.wrap('ドラム缶', s, s.top, h, turn, Math.PI * 1.98, (p) => {
      for (const y of [0.02, p.h * 0.34, p.h * 0.67, p.h - 0.02]) {
        p.line(0, y - 0.014, p.w, y - 0.014, 'rgba(255,255,255,0.3)', 0.012);
        p.line(0, y + 0.012, p.w, y + 0.012, 'rgba(0,0,0,0.5)', 0.018);
      }
      p.sheet(p.w * 0.36, p.h * 0.4, 0.42, p.h * 0.22, '#d9d2bd', false);
      p.cat(p.w * 0.36 + 0.07, p.h * 0.51, 0.036, INK);
      p.text('切削油', p.w * 0.36 + 0.25, p.h * 0.475, 0.07, INK);
      p.text('火気厳禁', p.w * 0.36 + 0.25, p.h * 0.565, 0.048, '#b3402e');
      p.wear(0, 0, p.w, p.h, 90, 'dark');
      p.grime(0.55);
    });
  } else if (/^柱\(/.test(s.name)) {
    // 猫の目の高さまでの縞（工場の柱）
    a.wrap('柱の縞', s, s.bottom + 1.1, 1.1, 0, Math.PI * 2, (p) => p.hazard(0, 0, p.w, p.h), 0.6);
  }
}

/** ステージ全体の描き込みを作る */
export function paintDetails(a: Atlas, stage: StageDef): void {
  const rules = RULES[stage.id] ?? [];
  for (const b of stage.boxes) for (const [i, r] of rules.entries()) {
    if (!r.on.test(b.name)) continue;
    let hash = 0;
    for (let k = 0; k < b.name.length; k++) hash = (hash * 31 + b.name.charCodeAt(k)) >>> 0;
    const kind = r.kinds ? hash % r.kinds : 0;
    for (const side of r.sides as Iterable<string>) {
      if (covered(stage, b, side as Side)) continue;
      const f = faceOf(b, side as Side);
      a.put(`${i}/${kind}`, f, (p) => r.draw(p, r.kinds ? 'x'.repeat(kind + 3) : b.name), { x: 0, y: 0, w: f.w, h: f.h, ...(r.scale ? { scale: r.scale } : {}) });
    }
  }
  for (const s of stage.solids ?? []) if (s.kind === 'cylinder') paintCylinder(a, s);
  (stage.id === 'forest' ? forestWalls : stage.id === 'factory' ? factoryWalls : houseWalls)(a, stage);
}

/** その面がすっかり他の物に隠れているか（描いても見えない） */
function covered(stage: StageDef, b: BoxDef, side: Side): boolean {
  const f = faceOf(b, side);
  const at = f.corner.clone().addScaledVector(f.right, f.w / 2).addScaledVector(f.down, f.h / 2);
  at.addScaledVector(f.right.clone().cross(f.down).negate(), 0.03);
  return stage.boxes.some((o) => o !== b && Math.abs(at.x - o.x) < o.w / 2 && Math.abs(at.z - o.z) < o.d / 2 && at.y < o.top && at.y > o.top - o.h
    && o.h * Math.max(o.w, o.d) > f.w * f.h * 0.8);
}

function box(stage: StageDef, name: string): BoxDef {
  const b = stage.boxes.find((o) => o.name === name);
  if (!b) throw new Error(`描き込み先が無い：${name}`);
  return b;
}

/** 壁の下半分の塗り分け */
const wainscot = (color: string): Draw => (p) => {
  p.rect(0, 0, p.w, p.h, color);
  p.rect(0, 0, p.w, 0.03, 'rgba(40,40,34,0.5)');
  p.wear(0, 0, p.w, p.h, Math.round(p.w * p.h * 16), 'erase');
  p.grime(0.42);
};

const poster = (head: string, body: string, color: string, mark: 'cat' | 'cross'): Draw => (p) => {
  p.sheet(0.02, 0.02, p.w - 0.04, p.h - 0.04, '#ece6d4');
  p.rect(0.05, 0.05, p.w - 0.1, p.h * 0.2, color);
  p.text(head, p.w / 2, 0.05 + p.h * 0.1, p.h * 0.12, '#f3ecdb', { max: p.w - 0.16, weight: 800 });
  const [cx, cy, r] = [p.w / 2, p.h * 0.5, p.w * 0.2];
  if (mark === 'cross') { p.rect(cx - r * 0.35, cy - r, r * 0.7, r * 2, '#4f8a55'); p.rect(cx - r, cy - r * 0.35, r * 2, r * 0.7, '#4f8a55'); } else p.cat(cx, cy, r * 0.95, '#3a332d');
  p.text(body, p.w / 2, p.h * 0.83, p.h * 0.065, INK, { max: p.w - 0.14 });
};

const calendar = (month: string, marks: readonly number[]): Draw => (p) => {
  p.sheet(0, 0, p.w, p.h, '#f3eee0', false);
  p.rect(0, 0, p.w, 0.03, '#6b5a48');
  p.text(month, p.w / 2, p.h * 0.17, p.h * 0.15, '#26211d', { font: MINCHO });
  for (let d = 0; d < 30; d++) {
    const [x, y] = [p.w * (0.11 + ((d + 1) % 7) * 0.13), p.h * (0.36 + Math.floor((d + 1) / 7) * 0.125)];
    p.text(String(d + 1), x, y, p.h * 0.06, (d + 1) % 7 === 0 ? '#b3402e' : '#26211d', { weight: 500 });
    if (marks.includes(d + 1)) p.paw(x, y, p.h * 0.065, 'rgba(43,78,133,0.62)');
  }
};

/** 引き違いの窓。gold はあかりの付いた窓 */
const glass = (panes: number, lit: boolean): Draw => (p) => {
  const g = p.x.createLinearGradient(0, 0, p.w, p.h);
  if (lit) { g.addColorStop(0, '#ffe3ad'); g.addColorStop(0.5, '#ffd08a'); g.addColorStop(1, '#f0a95e'); } else { g.addColorStop(0, '#93a6ac'); g.addColorStop(0.45, '#4e5d63'); g.addColorStop(1, '#77888d'); }
  p.x.fillStyle = g;
  p.x.fillRect(0, 0, p.w, p.h);
  if (lit) {
    // カーテンと、窓辺の植木鉢の影
    for (const [x, w] of [[0, p.w * 0.17], [p.w * 0.83, p.w * 0.17]]) { p.rect(x, 0, w, p.h, 'rgba(196,140,84,0.72)'); for (let i = 0; i < 5; i++) p.rect(x + (w * i) / 5, 0, w * 0.06, p.h, 'rgba(110,66,30,0.4)'); }
    p.rect(p.w * 0.3, p.h * 0.84, p.w * 0.12, p.h * 0.16, 'rgba(80,46,24,0.85)');
    for (const [a, b] of [[-0.05, 0.66], [0.02, 0.58], [0.07, 0.68]]) { p.x.fillStyle = 'rgba(66,64,30,0.85)'; p.x.beginPath(); p.x.ellipse(p.w * (0.36 + a), p.h * (b + 0.08), p.w * 0.035, p.h * 0.13, a * 6, 0, 7); p.x.fill(); }
  } else p.line(p.w * 0.1, p.h, p.w * 0.45, 0, 'rgba(255,255,255,0.16)', p.w * 0.07);
  for (let i = 0; i <= panes; i++) { const x = (p.w * i) / panes; p.line(x, 0, x, p.h, '#4a4740', i === 0 || i === panes ? 0.09 : 0.05); }
  for (const y of [0, p.h]) p.line(0, y, p.w, y, '#4a4740', 0.09);
  p.frame(0.05, 0.05, p.w - 0.1, p.h - 0.1, 'rgba(255,255,255,0.18)', 0.006);
};

// ------------------------------------------------------------------ 壁と床

function forestWalls(a: Atlas, stage: StageDef): void {
  const wall = faceOf(box(stage, '工場の壁'), 'n');
  a.put('社名', wall, (p) => {
    p.cat(0.42, p.h * 0.52, 0.32, 'rgba(236,230,214,0.6)');
    p.text(COMPANY, p.w * 0.58, p.h / 2, 0.74, 'rgba(236,230,214,0.6)', { max: p.w * 0.72, weight: 800 });
    p.wear(0, 0, p.w, p.h, 420, 'erase');
  }, { x: 4.8, y: 0.9, w: 5.2, h: 1, scale: 0.7 });
  for (const x of [1.2, 11.6]) a.put('窓', wall, glass(3, false), { x, y: 2.4, w: 2.1, h: 1.1, scale: 0.6 });
  // 塀の貼り紙。猫には関係のない話
  const fence = faceOf(box(stage, '板塀'), 's');
  a.put('通り抜け', fence, (p) => {
    p.sheet(0.02, 0.02, p.w - 0.04, p.h - 0.04, '#e9e2cf');
    p.text('通りぬけ', p.w / 2, p.h * 0.36, p.h * 0.24, '#b3402e', { max: p.w * 0.82, font: MINCHO, weight: 800 });
    p.text('できません', p.w / 2, p.h * 0.66, p.h * 0.2, INK, { max: p.w * 0.82, font: MINCHO, weight: 800 });
    p.wear(0, 0, p.w, p.h, 30, 'dark');
  }, { x: 8.9, y: 0.85, w: 0.66, h: 0.48, scale: 1.2 });
  // 長ぐつの跡：社の段の脇から来て、段ボールの前でしゃがんで、帰っていった
  const top = faceOf(box(stage, '社の段'), 't');
  const boot = (p: Pen): void => {
    p.x.fillStyle = 'rgba(18,13,9,0.62)';
    p.x.beginPath(); p.x.ellipse(p.w / 2, p.h * 0.3, p.w * 0.42, p.h * 0.27, 0, 0, 7); p.x.fill();
    p.x.beginPath(); p.x.ellipse(p.w / 2, p.h * 0.78, p.w * 0.34, p.h * 0.17, 0, 0, 7); p.x.fill();
    for (let i = 0; i < 6; i++) p.line(p.w * 0.14, p.h * (0.12 + i * 0.075), p.w * 0.86, p.h * (0.12 + i * 0.075), 'rgba(120,98,70,0.4)', 0.006);
  };
  const steps: Array<[number, number]> = [];
  for (let i = 0; i < 15; i++) steps.push([6.6 - i * 0.37, -26.9 - Math.sin(i * 0.42) * 0.22]);
  for (let i = 0; i < 2; i++) steps.push([0.62, -26.95]);
  steps.forEach(([x, z], i) => {
    const [px, pz] = [x + (i % 2 ? 0.11 : -0.11) * (i < 15 ? 0.3 : 1), z + (i < 15 ? (i % 2 ? 0.11 : -0.11) : 0)];
    const f = { ...top };
    if (i < 15) {
      // 西へ歩く向きに寝かせる
      f.right = top.down.clone().negate();
      f.down = top.right.clone();
      f.corner = top.corner.clone().setX(px - 0.14).setZ(pz + 0.055);
    } else f.corner = top.corner.clone().setX(px - 0.055).setZ(pz - 0.14);
    a.put('長ぐつ', f, boot, { x: 0, y: 0, w: 0.11, h: 0.28 });
  });
}

function factoryWalls(a: Atlas, stage: StageDef): void {
  const green = wainscot('rgba(122,146,118,0.86)');
  for (const [name, side] of [['工場・西壁', 'e'], ['工場・東壁', 'w'], ['工場・北壁', 's'], ['工場・南壁（西）', 'n']] as const) {
    const f = faceOf(box(stage, name), side);
    for (let x = 0; x < f.w - 0.01; x += 4) {
      const w = Math.min(4, f.w - x);
      a.put('腰壁', f, green, { x, y: f.h - 1.5, w, h: 1.5, scale: 0.42 });
    }
  }
  // 高い所の窓。くもった金網入りガラス
  for (const [name, side, at] of [['工場・東壁', 'w', [3, 9, 15, 21]], ['工場・西壁', 'e', [4, 10, 16]]] as const) {
    const f = faceOf(box(stage, name), side);
    for (const x of at) a.put('高窓', f, (p) => {
      const g = p.x.createLinearGradient(0, 0, 0, p.h);
      g.addColorStop(0, '#e3ecea'); g.addColorStop(1, '#aebdba');
      p.x.fillStyle = g; p.x.fillRect(0, 0, p.w, p.h);
      for (let i = 0; i < 90; i++) { p.dot(p.rand() * p.w, p.rand() * p.h, 0.02 + p.rand() * 0.14, 'rgba(110,112,96,0.07)'); }
      for (let i = 0; i <= 5; i++) p.line((p.w * i) / 5, 0, (p.w * i) / 5, p.h, '#3e4442', 0.06);
      for (let j = 0; j <= 3; j++) p.line(0, (p.h * j) / 3, p.w, (p.h * j) / 3, '#3e4442', 0.06);
    }, { x, y: 1.4, w: 3.6, h: 1.8, scale: 0.45 });
  }
  // 表の大きな社名（シャッターの上）
  const front = faceOf(box(stage, '工場・シャッター'), 's');
  a.put('社名・表', front, (p) => {
    p.cat(0.8, p.h * 0.54, 0.62, 'rgba(58,66,64,0.85)');
    p.text(COMPANY, p.w * 0.6, p.h / 2, 1.25, 'rgba(58,66,64,0.85)', { max: p.w * 0.72, weight: 800 });
    p.wear(0, 0, p.w, p.h, 500, 'erase');
  }, { x: 1.1, y: 4.6, w: 8.2, h: 1.7, scale: 0.55 });
  a.put('駐車禁止', front, (p) => { p.text('シャッター前　駐車禁止', p.w / 2, p.h / 2, 0.3, 'rgba(166,58,40,0.86)', { max: p.w * 0.94, weight: 800 }); p.wear(0, 0, p.w, p.h, 160, 'erase'); }, { x: 3, y: 7.0, w: 4.6, h: 0.5, scale: 0.6 });
  // 貼り紙
  const south = faceOf(box(stage, '工場・南壁（西）'), 'n');
  a.put('安全第一', south, poster('安全第一', 'きょうも一日　ご安全に', '#4f8a55', 'cross'), { x: 3.2, y: 6.7, w: 0.9, h: 1.25 });
  a.put('整理整頓', south, poster('整理整頓', 'つかったら　もどす', '#a8472f', 'cat'), { x: 4.3, y: 6.7, w: 0.9, h: 1.25 });
  const east = faceOf(box(stage, '工場・東壁'), 'w');
  a.put('足もと', east, poster('足もと注意', 'ねこが　いることがあります', '#c08a1e', 'cat'), { x: 25.9, y: 6.9, w: 0.9, h: 1.2 });

  // 事務所の中
  const north = faceOf(box(stage, '事務所・北壁'), 's');
  const floorY = north.corner.y - 4.0; // 2階の床までの下がり
  a.put('事務所の窓', north, glass(4, false), { x: 6.4, y: floorY - 2.2, w: 2.6, h: 1.2, scale: 0.7 });
  a.put('暦・六月', north, calendar('六月', [3, 4, 8, 11, 12, 15, 17, 18, 19, 22, 24]), { x: 5.2, y: floorY - 1.75, w: 0.5, h: 0.66, scale: 2 });
  const whiteboard = faceOf(box(stage, '事務所・西壁'), 'e');
  a.put('白板', whiteboard, (p) => {
    p.rect(0, 0, p.w, p.h, '#eeeee8');
    p.frame(0.01, 0.01, p.w - 0.02, p.h - 0.02, '#9aa09e', 0.03);
    p.text('今週の予定', 0.36, 0.13, 0.1, '#33363a');
    ['月　部品　入庫', '火　点検　二号機', '水　雨　ねこ来ず', '木　納品', '金　ねこ　昼寝（倉庫の棚）'].forEach((s, i) => p.text(s, 0.12, 0.32 + i * 0.14, 0.075, i === 2 || i === 4 ? '#2b4e85' : '#33363a', { align: 'left', font: MINCHO, weight: 500 }));
    p.cat(p.w - 0.3, p.h - 0.32, 0.12, '#2b4e85');
  }, { x: 6.0, y: floorY - 1.75, w: 1.9, h: 1.15 });
  const door = faceOf(box(stage, '事務所・東壁'), 'w');
  // 本人は字を読めないけれど、物語の種明かしになる貼り紙
  a.put('ねこの貼り紙', door, (p) => {
    p.sheet(0.02, 0.02, p.w - 0.04, p.h - 0.04, '#f1ebdb');
    p.text('ねこが通ります。', p.w / 2, p.h * 0.24, p.h * 0.13, '#26211d', { font: MINCHO, weight: 700, max: p.w * 0.82 });
    p.text('シャッターも窓も、', p.w / 2, p.h * 0.46, p.h * 0.09, '#26211d', { font: MINCHO, max: p.w * 0.82 });
    p.text('すこし開けておくこと', p.w / 2, p.h * 0.6, p.h * 0.09, '#26211d', { font: MINCHO, max: p.w * 0.82 });
    p.paw(p.w * 0.5, p.h * 0.79, p.h * 0.075, '#2b4e85');
  }, { x: 0.4, y: 2.0, w: 0.56, h: 0.44, scale: 2 });

  // プレス機の上と下（間の作業口は models.ts が形で作る）
  const press = box(stage, 'プレス機');
  for (const [top, h] of [[press.top, 1.1], [1.0, 1.0]]) for (const side of ['n', 's', 'e', 'w'] as const) {
    const f = faceOf({ ...press, top, h }, side);
    a.put(`プレス${h}`, f, (p) => machine(p, 'x'.repeat(h > 1.05 ? 5 : 4)), { x: 0, y: 0, w: f.w, h: f.h, scale: 0.75 });
  }

  // 床：区画と油のしみ
  const floor = faceOf(box(stage, '地面'), 't');
  const tire: Draw = (p) => { for (const y of [0.12, p.h - 0.34]) for (let x = 0; x < p.w; x += 0.09) { const k = Math.sin((x / p.w) * Math.PI); p.rect(x, y, 0.06, 0.1, `rgba(24,22,20,${0.26 * k})`); p.rect(x + 0.03, y + 0.12, 0.06, 0.1, `rgba(24,22,20,${0.26 * k})`); } };
  for (const [x, y, w] of [[12.6, 38.4, 5], [17.2, 41.8, 5], [21.2, 45.4, 5]]) a.put('タイヤ跡', floor, tire, { x, y, w, h: 1.4, scale: 0.4 });
  const spill: Draw = (p) => {
    for (let i = 0; i < 16; i++) { const [x, y, r] = [p.w * (0.3 + p.rand() * 0.4), p.h * (0.3 + p.rand() * 0.4), p.w * (0.05 + p.rand() * 0.15)]; const g = p.x.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(20,18,16,0.4)'); g.addColorStop(0.75, 'rgba(20,18,16,0.3)'); g.addColorStop(1, 'rgba(20,18,16,0)'); p.x.fillStyle = g; p.x.fillRect(0, 0, p.w, p.h); }
  };
  for (const [x, y] of [[12.5, 36.2], [8.2, 32.4], [18, 26.2], [15.6, 39.4], [20, 34.5]]) a.put('しみ', floor, spill, { x, y, w: 1.5, h: 1.5, scale: 0.6 });
  // 床の「通路」の文字
  a.put('通路', floor, (p) => { p.text('通　路', p.w / 2, p.h / 2, 0.5, 'rgba(206,166,52,0.72)', { weight: 800 }); p.wear(0, 0, p.w, p.h, 220, 'erase'); }, { x: 15.2, y: 29.5, w: 2.0, h: 0.7, scale: 0.7 });
}

function houseWalls(a: Atlas, stage: StageDef): void {
  // 外：あかりの付いた窓・庭側の2階の窓は scenery が光らせる
  const wallS = box(stage, '家・南壁（東）');
  const south = faceOf(wallS, 's');
  /** 世界の x から、面の横の位置へ（外の面・中の面） */
  const [x0, x1] = [wallS.x - wallS.w / 2, wallS.x + wallS.w / 2];
  a.put('計器', south, (p) => {
    p.rect(0, 0, p.w, p.h, '#c9c6ba');
    p.panel(0.01, 0.01, p.w - 0.02, p.h - 0.02);
    p.dot(p.w / 2, p.h * 0.36, p.w * 0.34, 'rgba(30,34,36,0.9)');
    p.dot(p.w / 2, p.h * 0.36, p.w * 0.29, '#e9e6da');
    p.line(p.w / 2, p.h * 0.36, p.w * 0.66, p.h * 0.26, '#b3402e', 0.008);
    p.text('電気', p.w / 2, p.h * 0.78, 0.045, INK);
  }, { x: 7.4 - x0, y: wallS.top - 1.7, w: 0.26, h: 0.36, scale: 1.4 });
  // 玄関の引き戸（内と外）。すりガラスの桟
  const entrance = (lit: boolean): Draw => (p) => {
    p.rect(0, 0, p.w, p.h, '#5a3d28');
    for (let i = 0; i < 2; i++) {
      const [x, w] = [0.05 + (i * (p.w - 0.1)) / 2, (p.w - 0.1) / 2];
      const g = p.x.createLinearGradient(0, 0, 0, p.h);
      g.addColorStop(0, lit ? '#ffdf9f' : '#8d93a0'); g.addColorStop(1, lit ? '#d9985a' : '#77675e');
      p.x.fillStyle = g; p.x.fillRect(x + 0.05, 0.08, w - 0.1, p.h * 0.72);
      for (let k = 1; k < 7; k++) p.rect(x + 0.05 + ((w - 0.1) * k) / 7 - 0.008, 0.08, 0.016, p.h * 0.72, '#5a3d28');
      p.rect(x + 0.05, p.h * 0.42, w - 0.1, 0.03, '#5a3d28');
      p.panel(x + 0.03, 0.05, w - 0.06, p.h - 0.09, 0.012);
      p.rect(i ? x + 0.02 : x + w - 0.045, p.h * 0.5, 0.024, 0.13, '#1f1a16');
    }
  };
  a.put('玄関・外', south, entrance(true), { x: 3.2 - x0, y: wallS.top - 2.4, w: 1.6, h: 1.95 });
  a.put('表札', south, (p) => { p.rect(0, 0, p.w, p.h, '#c9a672'); p.panel(0.002, 0.002, p.w - 0.004, p.h - 0.004, 0.004); p.text('山田', p.w / 2, p.h * 0.32, 0.085, '#26211d', { font: MINCHO, weight: 800, upright: true }); }, { x: 4.92 - x0, y: wallS.top - 1.95, w: 0.12, h: 0.24, scale: 2 });
  a.put('玄関・中', faceOf(wallS, 'n'), entrance(false), { x: x1 - 4.8, y: wallS.top - 2.4, w: 1.6, h: 1.95 });

  // 中：暦・時計・タイル・額
  const north = box(stage, '家・北壁');
  const inner = faceOf(north, 's');
  const [nx, ny] = [north.x - north.w / 2, north.top];
  a.put('暦・六月', inner, calendar('六月', [22, 23, 24, 25, 26]), { x: -1.85 - nx, y: ny - 2.35, w: 0.46, h: 0.6, scale: 2 });
  a.put('時計', inner, (p) => {
    const r = p.w / 2 - 0.01;
    p.dot(p.w / 2 + 0.008, p.h / 2 + 0.012, r, 'rgba(0,0,0,0.3)');
    p.dot(p.w / 2, p.h / 2, r, '#6b4a2e');
    p.dot(p.w / 2, p.h / 2, r * 0.86, '#f3ecda');
    for (let i = 0; i < 12; i++) { const t = (i / 12) * 6.283; p.dot(p.w / 2 + Math.cos(t) * r * 0.7, p.h / 2 + Math.sin(t) * r * 0.7, i % 3 ? 0.006 : 0.012, '#26211d'); }
    p.line(p.w / 2, p.h / 2, p.w / 2 + 0.005, p.h / 2 + r * 0.44, '#26211d', 0.013);
    p.line(p.w / 2, p.h / 2, p.w / 2 - r * 0.32, p.h / 2 - r * 0.52, '#26211d', 0.009);
  }, { x: -5.5 - nx, y: ny - 2.7, w: 0.36, h: 0.36, scale: 1.6 });
  a.put('タイル', inner, (p) => {
    p.rect(0, 0, p.w, p.h, 'rgba(226,228,216,0.94)');
    for (let x = 0; x <= p.w; x += 0.1) p.line(x, 0, x, p.h, 'rgba(120,120,108,0.6)', 0.005);
    for (let y = 0; y <= p.h; y += 0.1) p.line(0, y, p.w, y, 'rgba(120,120,108,0.6)', 0.005);
    for (let i = 0; i < 40; i++) p.rect(Math.floor(p.rand() * p.w * 10) / 10 + 0.004, Math.floor(p.rand() * p.h * 10) / 10 + 0.004, 0.092, 0.092, 'rgba(150,170,140,0.3)');
  }, { x: -4.8 - nx, y: ny - 2.0, w: 2.8, h: 0.7, scale: 0.8 });
  const westBox = box(stage, '家・西壁');
  const west = faceOf(westBox, 'e');
  const wz = westBox.z + westBox.d / 2;
  // 額の中は、この家の人が撮った森と工場
  for (const [i, z] of [-2.7, -3.35].entries()) a.put(`額${i}`, west, i ? photo : (p) => { photo(p, ''); p.rect(p.w * 0.16, p.h * 0.18, p.w * 0.68, p.h * 0.64, '#b9c4c4'); p.rect(p.w * 0.22, p.h * 0.45, p.w * 0.56, p.h * 0.37, '#7b847f'); p.cat(p.w * 0.5, p.h * 0.6, p.w * 0.08, '#e9e2cf'); }, { x: wz - z, y: westBox.top - 4.9, w: 0.42, h: 0.34, scale: 2 });
  // 2階の本の山に立てかけた写真
  a.put('写真立て', faceOf(box(stage, '本の山（2階）'), 's'), photo, { x: 0.02, y: 0.01, w: 0.26, h: 0.22, scale: 3 });
}

/** 段ボールのゴールに描く */
export const mikan = carton('mikan');
