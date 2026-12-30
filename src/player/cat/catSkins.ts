/** 猫のスキン（毛色）。当たり判定や動きは変わらない */
export interface CatSkin {
  id: string;
  label: string;
  /** 模様の種類。0 単色／1 縞／2 三毛／3 白い腹と足先／4 顔・足・尾だけ濃い */
  style: 0 | 1 | 2 | 3 | 4;
  /** 地の色・模様の色・白い所（または3色目） */
  base: number;
  mark: number;
  light: number;
  eye: number;
  nose: number;
  /** 毛先の明るさ（黒猫は毛先だけ光を拾わせて、つぶれないようにする） */
  sheen: number;
}

export const CAT_SKINS: readonly CatSkin[] = [
  { id: 'black', label: '黒猫', style: 0, base: 0x17151a, mark: 0x17151a, light: 0x17151a, eye: 0xe0a92c, nose: 0x1c1618, sheen: 1.0 },
  { id: 'white', label: '白猫', style: 0, base: 0xeee9e0, mark: 0xeee9e0, light: 0xeee9e0, eye: 0x6fa8c9, nose: 0xd99a92, sheen: 0.1 },
  { id: 'kijitora', label: 'キジトラ', style: 1, base: 0x8a6d4c, mark: 0x231a13, light: 0xc3a781, eye: 0xa9a43a, nose: 0x9a5a4c, sheen: 0.25 },
  { id: 'chatora', label: '茶トラ', style: 1, base: 0xd0894a, mark: 0x9a4d1c, light: 0xf0d8b4, eye: 0xc98d2b, nose: 0xcf8276, sheen: 0.2 },
  { id: 'mike', label: '三毛', style: 2, base: 0xeee7da, mark: 0x211a18, light: 0xc87432, eye: 0x9fae49, nose: 0xd48c82, sheen: 0.15 },
  { id: 'hachiware', label: 'ハチワレ', style: 3, base: 0x1b191d, mark: 0x1b191d, light: 0xeeeae2, eye: 0xa9b84a, nose: 0xc9857e, sheen: 0.7 },
  { id: 'gray', label: 'グレー', style: 0, base: 0x7b838e, mark: 0x7b838e, light: 0x7b838e, eye: 0x5f9b57, nose: 0x3d3f47, sheen: 0.5 },
  { id: 'siamese', label: 'シャム', style: 4, base: 0xe2d1b5, mark: 0x33241d, light: 0xf0e6d4, eye: 0x4c8fd0, nose: 0x35241f, sheen: 0.1 },
];

const KEY = 'kuroneko.skin';

export function findSkin(id: string | null): CatSkin {
  return CAT_SKINS.find((s) => s.id === id) ?? CAT_SKINS[0];
}

/** 選んだ毛色（この端末に残る）。URL の ?skin=<id> は確認用で、保存しない */
export function loadSkin(): CatSkin {
  const q = new URLSearchParams(location.search).get('skin');
  if (q) return findSkin(q);
  try {
    return findSkin(localStorage.getItem(KEY));
  } catch {
    return CAT_SKINS[0];
  }
}

export function saveSkin(id: string): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // 保存できなくても遊びには影響しない
  }
}
