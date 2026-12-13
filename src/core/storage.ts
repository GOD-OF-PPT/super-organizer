import type { InLevelSnapshot, SaveData } from "./types.ts";

const STORAGE_KEY = "super_organizer_h5_save_v2";

export type RewardReason =
  | "unlock_slot"
  | "hint"
  | "takeout"
  | "extra_box"
  | "fill_box"
  | "revive";

export interface RewardGrantResult {
  granted: boolean;
  via: "inventory" | "daily_free" | "coins" | "denied";
  message?: string;
}

export const PROP_COIN_COSTS: Record<RewardReason, number> = {
  unlock_slot: 45,
  hint: 30,
  takeout: 40,
  extra_box: 60,
  fill_box: 80,
  revive: 50,
};

export function getTodayDateKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function createDefaultSaveData(): SaveData {
  return {
    schemaVersion: 2,
    coins: 200,
    dailyFreeQuota: {
      dateKey: getTodayDateKey(),
      takeoutRemaining: 3,
      reviveRemaining: 3,
    },
    propsInventory: {
      takeout: 2,
      hint: 3,
      extraBox: 1,
      unlockSlot: 2,
      fillBox: 1,
    },
    settings: {
      sfxEnabled: true,
      bgmEnabled: false,
      vibrateEnabled: true,
      fullSlotGraceMode: true,
    },
    tutorialCompleted: {
      pickIntoBox: false,
      multiVariant: false,
      bufferTooltip: false,
      blockedShake: false,
      takeoutHint: false,
    },
    levelRecords: {},
    activeSnapshot: null,
  };
}

export function refreshDailyQuotaIfNeeded(save: SaveData): void {
  const today = getTodayDateKey();
  if (save.dailyFreeQuota.dateKey !== today) {
    save.dailyFreeQuota = {
      dateKey: today,
      takeoutRemaining: 3,
      reviveRemaining: 3,
    };
  }
}

export class StorageManager {
  private data: SaveData;

  constructor() {
    this.data = this.load();
  }

  public getData(): SaveData {
    refreshDailyQuotaIfNeeded(this.data);
    return this.data;
  }

  public load(): SaveData {
    try {
      if (typeof localStorage === "undefined") {
        return createDefaultSaveData();
      }
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultSaveData();
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      if (parsed.schemaVersion !== 2) {
        return createDefaultSaveData();
      }
      const def = createDefaultSaveData();
      const merged: SaveData = {
        ...def,
        ...parsed,
        dailyFreeQuota: { ...def.dailyFreeQuota, ...(parsed.dailyFreeQuota ?? {}) },
        propsInventory: { ...def.propsInventory, ...(parsed.propsInventory ?? {}) },
        settings: { ...def.settings, ...(parsed.settings ?? {}) },
        tutorialCompleted: { ...def.tutorialCompleted, ...(parsed.tutorialCompleted ?? {}) },
        levelRecords: { ...(parsed.levelRecords ?? {}) },
        activeSnapshot: parsed.activeSnapshot ?? null,
      };
      refreshDailyQuotaIfNeeded(merged);
      return merged;
    } catch {
      return createDefaultSaveData();
    }
  }

  public save(): void {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      }
    } catch {
      // Ignore quota/privacy-mode errors gracefully
    }
  }

  public saveActiveSnapshot(snapshot: InLevelSnapshot | null): void {
    this.data.activeSnapshot = snapshot;
    this.save();
  }

  public recordLevelClear(
    levelId: string,
    stars: 1 | 2 | 3,
    timeSec: number,
    maxCombo: number
  ): { coinsEarned: number; isFirstClear: boolean } {
    const prev = this.data.levelRecords[levelId];
    const isFirstClear = !prev || !prev.cleared;
    const prevStars = prev?.bestStars ?? 0;

    this.data.levelRecords[levelId] = {
      cleared: true,
      bestStars: Math.max(prevStars, stars) as 1 | 2 | 3,
      bestTimeSec:
        prev?.bestTimeSec != null ? Math.min(prev.bestTimeSec, timeSec) : timeSec,
    };

    const baseCoins = isFirstClear ? 60 : 20;
    const starBonus = Math.max(0, stars - prevStars) * 25;
    const comboBonus = Math.min(30, maxCombo * 5);
    const coinsEarned = baseCoins + starBonus + comboBonus;
    this.data.coins += coinsEarned;
    this.data.activeSnapshot = null;
    this.save();
    return { coinsEarned, isFirstClear };
  }

  /**
   * Direct tap-to-unlock grant (ad/coin gating disabled for immediate free testing & play).
   */
  public requestPropGrant(_reason: RewardReason): RewardGrantResult {
    return { granted: true, via: "daily_free" };
  }

  public getPropFreeCount(_reason: RewardReason): number {
    return 99;
  }

  public getPropBadgeText(_reason: RewardReason): string {
    return "免费";
  }
}
