import type { StageDef } from './stageTypes';
import { FOREST_STAGE } from './forest/forestData';
import { FACTORY_STAGE } from './factory/factoryData';
import { HOUSE_STAGE } from './house/houseData';
import { PROTO_STAGE } from '../greybox/protoStage';
import type { StageEntry } from '../ui/StageSelect';

/** 使えるステージ（URL の ?stage=<id> で直接開ける。検証用） */
const STAGES: Record<string, StageDef> = {
  forest: FOREST_STAGE,
  factory: FACTORY_STAGE,
  house: HOUSE_STAGE,
  proto: PROTO_STAGE,
};

/** 表紙に並べる物（プレイ順）。題や文は story/story.ts */
export const STAGE_ENTRIES: StageEntry[] = [
  { id: 'forest', stage: FOREST_STAGE },
  { id: 'factory', stage: FACTORY_STAGE },
  { id: 'house', stage: HOUSE_STAGE },
];

/** プレイ順で次のステージ（無ければ null） */
export function nextStage(id: string): StageEntry | null {
  const i = STAGE_ENTRIES.findIndex((e) => e.id === id);
  if (i < 0) return null;
  return STAGE_ENTRIES[i + 1] ?? null;
}

/** URL で直接指定されたステージ（?stage=<id>）。指定が無ければ null（選択画面を出す） */
export function getStageFromUrl(): StageDef | null {
  const id = new URLSearchParams(location.search).get('stage');
  if (!id) return null;
  return STAGES[id] ?? FOREST_STAGE;
}
