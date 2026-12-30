/**
 * クリアしたステージと、見つけた「においの記憶」の記録（この端末のブラウザにだけ残る）。
 * 遊びの途中経過は残さない。
 * 保存できない環境（プライベートウィンドウなど）でも遊べるよう、失敗しても黙って無視する。
 */
const CLEARED = 'kuroneko.cleared';
const MEMORIES = 'kuroneko.memories';

function load(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const list: unknown = JSON.parse(raw);
    return new Set(Array.isArray(list) ? list.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

function add(key: string, value: string): void {
  try {
    const set = load(key);
    set.add(value);
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {
    // 保存できなくても遊びには影響しない
  }
}

/** そのステージをクリア済みか */
export function isCleared(stageId: string): boolean {
  return load(CLEARED).has(stageId);
}

/** クリアを記録する */
export function markCleared(stageId: string): void {
  add(CLEARED, stageId);
}

export function hasMemory(stageId: string, id: string): boolean {
  return load(MEMORIES).has(`${stageId}/${id}`);
}

export function markMemory(stageId: string, id: string): void {
  add(MEMORIES, `${stageId}/${id}`);
}
