export type SceneId =
  | "rooftop_balcony"
  | "poolside"
  | "school_canteen"
  | "cinema"
  | "office_zone"
  | "living_room";

export type StackTier = "L" | "M" | "S";

export interface AssetEntry {
  assetId: string;
  part: "ui" | "vfx" | "background" | "item";
  filename: string;
  frameName: string;
  atlas: string | null;
  width: number;
  height: number;
  description: string;
  // Background fields
  sceneId?: SceneId;
  sceneName?: string;
  bgVariant?: "base" | "clean";
  // Item fields
  sceneGroup?: string;
  categoryId?: string;
  categoryName?: string;
  stackTier?: StackTier;
  maxRotationDeg?: number;
  colliderType?: string;
  anchorMeta?: string;
}

export interface CategoryEntry {
  categoryId: string;
  displayName: string;
  assetIds: string[];
  frameNames: string[];
}

export interface AssetRegistryData {
  version: number;
  totalAssets: number;
  totalCategories: number;
  categories: Record<string, CategoryEntry>;
  assets: AssetEntry[];
}

export interface BitmaskEntry {
  assetId: string;
  solidBits: number;
  bitsB64: string;
}

export interface LevelOrderBoxSpec {
  categoryId: string;
  targetCount: 4 | 5 | 6 | 7;
}

export interface LevelItemPlacement {
  instanceId: string;
  assetId: string;
  frameName: string;
  categoryId: string;
  x: number;
  y: number;
  rotationDeg: number;
  scale: number;
  zIndex: number;
}

export type ChapterNumber = 1 | 2 | 3 | 4 | 5 | 6;

export interface LevelData {
  levelId: string;
  levelNumber: number;
  chapter: ChapterNumber;
  title: string;
  sceneId: SceneId;
  sceneName: string;
  threeStarTimeSec: number;
  activeBoxCount: number;
  initialBufferSlots?: number;
  boxQueue: LevelOrderBoxSpec[];
  items: LevelItemPlacement[];
  solverMeta: {
    solvable: boolean;
    minPeakSlots: number;
    maxDepth: number;
    totalItems: number;
  };
}

export interface ActiveBoxState {
  slotIndex: number;
  categoryId: string;
  displayName: string;
  targetCount: number;
  settledCount: number;
  inFlightCount: number;
  fillingFull: boolean;
}

export interface BufferItemState {
  instanceId: string;
  assetId: string;
  frameName: string;
  categoryId: string;
  displayName: string;
}

export interface InLevelSnapshot {
  levelId: string;
  sceneId: SceneId;
  elapsedSec: number;
  reviveUsedCount: number;
  extraBoxUnlocked: boolean;
  unlockedBufferSlots?: number;
  maxCombo: number;
  activeBoxes: Array<{
    slotIndex: number;
    categoryId: string;
    targetCount: number;
    settledCount: number;
  }>;
  remainingBoxQueue: LevelOrderBoxSpec[];
  bufferSlots: BufferItemState[];
  holdTrayItems: BufferItemState[];
  remainingSceneItemIds: string[];
  savedAtMs: number;
}

export interface PlayerProfile {
  playerId: string;
  nickname: string;
  syncCode?: string;
}

export interface SaveData {
  schemaVersion: 2;
  playerProfile: PlayerProfile;
  coins: number;
  dailyFreeQuota: {
    dateKey: string;
    takeoutRemaining: number;
    reviveRemaining: number;
  };
  propsInventory: {
    takeout: number;
    hint: number;
    extraBox: number;
    unlockSlot: number;
    fillBox: number;
  };
  settings: {
    sfxEnabled: boolean;
    bgmEnabled: boolean;
    bgmInitialized?: boolean;
    vibrateEnabled: boolean;
    fullSlotGraceMode: boolean;
  };
  tutorialCompleted: {
    pickIntoBox: boolean;
    multiVariant: boolean;
    bufferTooltip: boolean;
    blockedShake: boolean;
    takeoutHint: boolean;
  };
  levelRecords: Record<
    string,
    {
      cleared: boolean;
      bestStars: 0 | 1 | 2 | 3;
      bestTimeSec: number | null;
      bestCombo?: number;
    }
  >;
  activeSnapshot: InLevelSnapshot | null;
  updatedAtMs?: number;
  snapshotUpdatedAtMs?: number;
}
