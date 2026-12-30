import type * as THREE from 'three';
import type { Memory } from './story';
import { hasMemory, markMemory } from '../core/progress';

/**
 * においの記憶：物に近づくと、猫が思ったことがひとこと出る（SPEC 8.0）。
 * 目印も数も画面には出さない。近づいて初めて分かる、という作りは爪と同じ。
 */
export class MemorySystem {
  private readonly left: Memory[];
  private wait = 0;

  constructor(private readonly stageId: string, memories: readonly Memory[], private readonly say: (text: string) => void) {
    this.left = [...memories];
  }

  update(dt: number, foot: THREE.Vector3): void {
    // 続けて2つ出ると読めないので、間をあける
    this.wait = Math.max(0, this.wait - dt);
    if (this.wait > 0) return;
    for (let i = 0; i < this.left.length; i++) {
      const m = this.left[i];
      const [x, y, z] = m.at;
      // 床をへだてた上下の階では反応しない
      if (Math.abs(foot.y - y) > Math.min(1.4, m.reach + 0.3)) continue;
      if (Math.hypot(foot.x - x, foot.z - z) > m.reach) continue;
      this.left.splice(i, 1);
      this.wait = 4.5;
      if (!hasMemory(this.stageId, m.id)) markMemory(this.stageId, m.id);
      this.say(m.text);
      return;
    }
  }
}
