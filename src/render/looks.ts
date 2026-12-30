import type * as THREE from 'three';
import type { BoxColor } from '../stages/stageTypes';
import type { SurfaceKind } from './surfaces';
import { AI_BLUE } from './umbrella';

/**
 * 物の名前から、何でできているかを決める。
 * 配置データの色分け（BoxColor）は「木・鉄・布」くらいの粗さなので、
 * 冷蔵庫やロッカーまで同じ錆びた鉄に見えてしまう。見た目だけをここで分ける（形・当たり判定は変えない）。
 *
 * 色の決まり（SPEC 3.4）：藍（AI_BLUE）は「あの人」の物にだけ使う。
 */
export interface Look {
  kind: SurfaceKind;
  tint?: number;
  /** 一部の面だけ別の素材にする（外壁の内側など） */
  alt?: { kind: SurfaceKind; tint?: number; where: (n: THREE.Vector3) => boolean };
}

type Rule = readonly [RegExp, Look];

const DRUMS = [0x86a585, 0xc4694a, 0xc9b06a, 0x9aa3a6];

const RULES: Record<string, readonly Rule[]> = {
  forest: [
    [/^小屋の屋根/, { kind: 'roof' }],
    [/^小屋・/, { kind: 'boards', tint: 0xc2b3a2 }],
    [/^板塀/, { kind: 'boards', tint: 0xb9aa9b }],
    [/配電盤/, { kind: 'enamel', tint: 0xa9b09c }],
    [/じょうろ/, { kind: 'enamel', tint: 0x6f8f78 }],
    [/植木鉢/, { kind: 'enamel', tint: 0xa9603f }],
    // 土の段の側面は、町を支える古い石垣
    [/^(台地|社の段)$/, { kind: 'ground', alt: { kind: 'stones', where: (n) => n.y < 0.5 } }],
    [/^(石段|袖石|石の猫の台|ほこらの台)/, { kind: 'rock', tint: 0xd8d5ca }],
    [/^鳥居/, { kind: 'enamel', tint: 0xb5482f }],
    [/^軽トラの下回り/, { kind: 'enamel', tint: 0x3a3d3c }],
    [/^軽トラ/, { kind: 'enamel', tint: 0xe6e4da }],
    [/タイヤ/, { kind: 'enamel', tint: 0x232322 }],
    [/傘の柄/, { kind: 'enamel', tint: 0xb9bec4 }],
  ],
  factory: [
    [/^敷地の塀/, { kind: 'block' }],
    [/シャッター/, { kind: 'shutter' }],
    [/^事務所・2階の床/, { kind: 'concrete', alt: { kind: 'vinyl', where: (n) => n.y > 0.5 } }],
    [/^事務所・(西壁)/, { kind: 'concrete', alt: { kind: 'wall', where: (n) => n.x > 0.5 } }],
    [/^事務所・(東壁)/, { kind: 'concrete', alt: { kind: 'wall', where: (n) => n.x < -0.5 } }],
    [/^事務所・(北壁)/, { kind: 'concrete', alt: { kind: 'wall', where: (n) => n.z > 0.5 } }],
    [/^事務所・(南壁|窓の)/, { kind: 'concrete', alt: { kind: 'wall', where: (n) => n.z < -0.5 } }],
    [/^事務所・(間仕切り|ドアの上|小窓)/, { kind: 'wall' }],
    [/^棚(西|東)の柱|^中2階の脚/, { kind: 'enamel', tint: 0x6f8a7c }],
    [/^フォークリフトの(支柱|屋根)/, { kind: 'enamel', tint: 0x2e3231 }],
    [/^窓台|^庇(\d|（東）)/, { kind: 'concrete' }],
    [/ダクト|立て配管|換気フード/, { kind: 'duct' }],
    [/自動販売機/, { kind: 'enamel', tint: 0xe4e6e2 }],
    [/^部品箱/, { kind: 'enamel', tint: 0x7c8a84 }],
    [/^油のタンク/, { kind: 'enamel', tint: 0xb8a45c }],
    [/^会議机/, { kind: 'plank', tint: 0xe8dcc6 }],
    [/ロッカー/, { kind: 'enamel', tint: 0xa7b3ae }],
    [/^外のコンテナ/, { kind: 'metal', tint: 0xe08a5e }],
    [/^コンテナ/, { kind: 'metal', tint: 0x9cc0a6 }],
    [/^屋外の物置/, { kind: 'enamel', tint: 0xa8ab97 }],
    [/工具箱/, { kind: 'enamel', tint: 0xb1402f }],
    [/工具棚|書類棚/, { kind: 'enamel', tint: 0xb4b8b0 }],
    [/室外機/, { kind: 'enamel', tint: 0xd9d6ca }],
    [/制御盤/, { kind: 'enamel', tint: 0xb8bda9 }],
    [/コピー機/, { kind: 'enamel', tint: 0xdddcd4 }],
    [/作業台|荷ほどき台/, { kind: 'plank', tint: 0xb99a75 }],
    [/打合せテーブル|事務机/, { kind: 'plank', tint: 0xe8dcc6 }],
    [/椅子の(座面|背)/, { kind: 'fabric', tint: 0x5d6a66 }],
    [/椅子の脚|モニタの台|マウス/, { kind: 'enamel', tint: 0x33363a }],
    [/パーテーション/, { kind: 'fabric', tint: 0xa9a893 }],
    [/マグカップ/, { kind: 'enamel', tint: AI_BLUE }],
    [/植木鉢/, { kind: 'enamel', tint: 0xa9603f }],
    [/ゴミ箱/, { kind: 'enamel', tint: 0x8d948f }],
    [/^工作機械/, { kind: 'enamel', tint: 0xcfd6cc }],
    [/^制御盤/, { kind: 'enamel', tint: 0xb8bda9 }],
    [/雨水タンク/, { kind: 'enamel', tint: 0xb9c3a9 }],
  ],
  house: [
    [/^敷地の塀/, { kind: 'block' }],
    [/^家・西壁/, { kind: 'wall', alt: { kind: 'siding', where: (n) => n.x < -0.5 } }],
    [/^家・東壁/, { kind: 'wall', alt: { kind: 'siding', where: (n) => n.x > 0.5 } }],
    [/^家・北壁/, { kind: 'wall', alt: { kind: 'siding', where: (n) => n.z < -0.5 } }],
    [/^家・敷居の下|^基礎|^束石/, { kind: 'concrete' }],
    [/^2階の床|^渡り廊下/, { kind: 'wood', alt: { kind: 'ceiling', where: (n) => n.y < -0.5 } }],
    [/^間仕切り/, { kind: 'wall' }],
    [/^ふすま/, { kind: 'paper', tint: 0xf0e8d4 }],
    [/^(梁|束|柱の根もと|西の梁|中の梁|南の梁)/, { kind: 'plank', tint: 0x7d5534 }],
    [/^玄関の床/, { kind: 'wood' }],
    [/^敷居|^縁側の束|^床下収納のふた/, { kind: 'plank', tint: 0xb08a60 }],
    [/^(沓脱石|玄関の踏み石)/, { kind: 'rock', tint: 0xd8d5ca }],
    [/^(座卓|文机)/, { kind: 'plank', tint: 0x6f4527 }],
    [/^(箱階段|茶だんす)/, { kind: 'plank', tint: 0x8f5a38 }],
    [/^来客ぶとん/, { kind: 'fabric', tint: 0xe4dccb }],
    [/^玄関マット/, { kind: 'fabric', tint: 0x7a5f4a }],
    [/^掃除機/, { kind: 'enamel', tint: 0x9c4a3a }],
    [/^家・(南壁|掃き出し|高窓)/, { kind: 'wall', alt: { kind: 'siding', where: (n) => n.z > 0.5 } }],
    [/^家の屋根/, { kind: 'ceiling', alt: { kind: 'enamel', tint: 0x3c4146, where: (n) => n.y > 0.5 || Math.abs(n.y) < 0.5 } }],
    [/^物置/, { kind: 'enamel', tint: 0x9aa58f }],
    [/室外機/, { kind: 'enamel', tint: 0xe2dfd2 }],
    [/^自転車/, { kind: 'fabric', tint: 0x8f9a9c }],
    [/^ポスト/, { kind: 'enamel', tint: 0xa8342a }],
    [/ソファの(座|背|ひじ)/, { kind: 'fabric', tint: 0x9a8468 }],
    [/座ぶとん/, { kind: 'fabric', tint: AI_BLUE }],
    [/ベッドの布団/, { kind: 'fabric', tint: 0xe4dccb }],
    [/まくら/, { kind: 'fabric', tint: 0xf4efe4 }],
    [/キャットタワーの台/, { kind: 'fabric', tint: 0xd2bd98 }],
    [/冷蔵庫/, { kind: 'enamel', tint: 0xe9e8e0 }],
    [/キッチン|吊戸棚/, { kind: 'enamel', tint: 0xcfd6c4 }],
    [/収納ボックス/, { kind: 'rattan' }],
    [/洗濯かご/, { kind: 'rattan' }],
    [/の鉢/, { kind: 'enamel', tint: 0xa9603f }],
    [/ゴミ箱|傘立て/, { kind: 'enamel', tint: 0x74706a }],
    [/鍋/, { kind: 'enamel', tint: 0xb5522f }],
    [/テレビ台|靴箱/, { kind: 'plank', tint: 0xb98a5e }],
    [/^タンス/, { kind: 'plank', tint: 0x8f5a38 }],
    [/壁の棚|本棚|サイドテーブル|ダイニング|ミシン台|電話台|地球儀の台/, { kind: 'plank', tint: 0xb98a5e }],
    [/手すり/, { kind: 'plank', tint: 0xd9b98e }],
    [/ペンダント照明/, { kind: 'enamel', tint: 0xe9dcc0 }],
  ],
};

export function lookOf(stageId: string, name: string, color: BoxColor): Look {
  for (const [pattern, look] of RULES[stageId] ?? []) if (pattern.test(name)) return look;
  if (/ドラム缶/.test(name)) {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return { kind: 'metal', tint: DRUMS[h % DRUMS.length] };
  }
  return { kind: color };
}
