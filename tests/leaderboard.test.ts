import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LeaderboardService,
  compareLeaderboardEntries,
  formatClearTime,
  isBetterScore,
  sanitizeNickname,
} from "../src/core/leaderboard.ts";
import { buildBitmaskLookup } from "../src/core/occlusion.ts";
import { GameSession } from "../src/core/session.ts";
import {
  StorageManager,
  createDefaultSaveData,
  deriveSyncCode,
  mergeSaveData,
} from "../src/core/storage.ts";
import type { AssetRegistryData, BitmaskEntry } from "../src/core/types.ts";
import assetRegistryJson from "../src/data/asset-registry.json";
import itemBitmasksJson from "../src/data/item-bitmasks.json";
import { ALL_LEVELS } from "../src/data/levels/index.ts";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("Real-only per-level leaderboard, durable cloud merge & crash-safe snapshots", () => {
  const originalLocalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: originalLocalStorage,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "fetch", {
      value: originalFetch,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it("sanitizes nicknames safely and respects 12-char Unicode limit", () => {
    expect(sanitizeNickname("  <收纳>   小能手  ")).toBe("收纳 小能手");
    expect(sanitizeNickname("   ", "默认整理师")).toBe("默认整理师");
    expect(sanitizeNickname("一二三四五六七八九十甲乙丙丁")).toBe("一二三四五六七八九十甲乙");
  });

  it("formats clear times cleanly for sub-minute and multi-minute levels", () => {
    expect(formatClearTime(42)).toBe("42s");
    expect(formatClearTime(60)).toBe("1分00秒");
    expect(formatClearTime(185)).toBe("3分05秒");
  });

  it("ranks by stars DESC, timeSec ASC, maxCombo DESC, updatedAt ASC", () => {
    expect(isBetterScore({ stars: 3, timeSec: 95, maxCombo: 2 }, { stars: 2, timeSec: 60, maxCombo: 9 })).toBe(
      true
    );
    expect(isBetterScore({ stars: 3, timeSec: 70, maxCombo: 2 }, { stars: 3, timeSec: 80, maxCombo: 9 })).toBe(
      true
    );
    expect(isBetterScore({ stars: 3, timeSec: 80, maxCombo: 6 }, { stars: 3, timeSec: 80, maxCombo: 4 })).toBe(
      true
    );
    expect(isBetterScore({ stars: 2, timeSec: 50, maxCombo: 10 }, { stars: 3, timeSec: 95, maxCombo: 1 })).toBe(
      false
    );

    const rows = [
      { playerId: "b", nickname: "B", bestStars: 3 as const, bestTimeSec: 80, maxCombo: 3, updatedAt: 200 },
      { playerId: "a", nickname: "A", bestStars: 3 as const, bestTimeSec: 72, maxCombo: 2, updatedAt: 300 },
      { playerId: "c", nickname: "C", bestStars: 2 as const, bestTimeSec: 40, maxCombo: 8, updatedAt: 100 },
      { playerId: "d", nickname: "D", bestStars: 3 as const, bestTimeSec: 80, maxCombo: 5, updatedAt: 250 },
    ];
    rows.sort(compareLeaderboardEntries);
    expect(rows.map((r) => r.playerId)).toEqual(["a", "d", "b", "c"]);
  });

  it("persists stable playerProfile, deterministic syncCode, and bestCombo across reloads", () => {
    Object.defineProperty(globalThis, "fetch", {
      value: vi.fn().mockResolvedValue(new Response("Not Found", { status: 404 })),
      configurable: true,
      writable: true,
    });

    const sm1 = new StorageManager();
    const id1 = sm1.getData().playerProfile.playerId;
    const code1 = sm1.getSyncCode();
    expect(id1.length).toBeGreaterThanOrEqual(8);
    expect(code1).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(deriveSyncCode(id1)).toBe(code1);

    const nextNick = sm1.setPlayerNickname("微缩整理王");
    expect(nextNick).toBe("微缩整理王");
    const clearRes = sm1.recordLevelClear("level_01", 3, 68, 7);
    expect(clearRes.isFirstClear).toBe(true);
    expect(clearRes.isNewBestTime).toBe(true);

    const sm2 = new StorageManager();
    expect(sm2.getData().playerProfile.playerId).toBe(id1);
    expect(sm2.getSyncCode()).toBe(code1);
    expect(sm2.getData().playerProfile.nickname).toBe("微缩整理王");
    expect(sm2.getData().levelRecords["level_01"]?.bestCombo).toBe(7);
    expect(sm2.getData().levelRecords["level_01"]?.bestTimeSec).toBe(68);
  });

  it("contains ZERO fake NPC entries in local fallback leaderboard and filters any legacy npc_* rows", async () => {
    Object.defineProperty(globalThis, "fetch", {
      value: vi.fn().mockResolvedValue(new Response("Not Found", { status: 404 })),
      configurable: true,
      writable: true,
    });

    // Inject a legacy fake npc_01 row into localStorage to ensure it is filtered out
    localStorage.setItem(
      "super_organizer_local_lb_v1",
      JSON.stringify({
        level_01: [
          {
            playerId: "npc_01",
            nickname: "收纳小狸",
            bestTimeSec: 90,
            bestStars: 3,
            maxCombo: 5,
            updatedAt: 1000,
          },
        ],
      })
    );

    const level1 = ALL_LEVELS[0];
    const storage = new StorageManager();
    storage.setPlayerNickname("真实玩家");
    const lb = new LeaderboardService();

    // Unplayed level must have 0 fake entries
    const emptyBoard = await lb.fetchLeaderboard(level1, storage.getData());
    expect(emptyBoard.source).toBe("local");
    expect(emptyBoard.top).toEqual([]);
    expect(emptyBoard.totalPlayers).toBe(0);
    expect(emptyBoard.myEntry).toBeNull();

    // After real player clears, only 1 real player appears at #1
    const first = await lb.submitScore(level1, storage.getData(), {
      timeSec: 171,
      stars: 2,
      maxCombo: 5,
    });
    expect(first.isNewRecord).toBe(true);
    expect(first.totalPlayers).toBe(1);
    expect(first.myEntry?.rank).toBe(1);
    expect(first.myEntry?.nickname).toBe("真实玩家");

    // Worse run must NOT overwrite personal best
    const worse = await lb.submitScore(level1, storage.getData(), {
      timeSec: 220,
      stars: 1,
      maxCombo: 2,
    });
    expect(worse.isNewRecord).toBe(false);
    expect(worse.myEntry?.bestTimeSec).toBe(171);
    expect(worse.myEntry?.bestStars).toBe(2);
  });

  it("merges local and cloud saves monotonically without losing cleared levels or respecting intentional snapshot clear", () => {
    const local = createDefaultSaveData("u_test_player_001");
    local.playerProfile.nickname = "高登";
    local.levelRecords["level_01"] = {
      cleared: true,
      bestStars: 2,
      bestTimeSec: 171,
      bestCombo: 5,
    };
    local.snapshotUpdatedAtMs = 2000;
    local.activeSnapshot = null; // Player intentionally cleared/finished snapshot at t=2000

    const remote = createDefaultSaveData("u_test_player_001");
    remote.levelRecords["level_01"] = {
      cleared: true,
      bestStars: 3,
      bestTimeSec: 105,
      bestCombo: 4,
    };
    remote.levelRecords["level_02"] = {
      cleared: true,
      bestStars: 3,
      bestTimeSec: 120,
      bestCombo: 6,
    };
    remote.snapshotUpdatedAtMs = 1000; // Older stale snapshot
    remote.activeSnapshot = {
      levelId: "level_01",
      sceneId: "living_room",
      elapsedSec: 50,
      reviveUsedCount: 0,
      extraBoxUnlocked: false,
      maxCombo: 2,
      activeBoxes: [],
      remainingBoxQueue: [],
      bufferSlots: [],
      holdTrayItems: [],
      remainingSceneItemIds: ["lv01_item_001"],
      savedAtMs: 1000,
    };

    const merged = mergeSaveData(local, remote);
    expect(merged.playerProfile.nickname).toBe("高登");
    expect(merged.levelRecords["level_01"]).toEqual({
      cleared: true,
      bestStars: 3,
      bestTimeSec: 105,
      bestCombo: 5,
    });
    expect(merged.levelRecords["level_02"]?.cleared).toBe(true);
    // Newer intentional null snapshot (t=2000) beats older stale remote snapshot (t=1000)
    expect(merged.activeSnapshot).toBeNull();
  });

  it("folds in-flight picked items into exportSnapshot so mid-animation reloads never drop items", () => {
    const registry = assetRegistryJson as unknown as AssetRegistryData;
    const masks = buildBitmaskLookup(itemBitmasksJson as unknown as Record<string, BitmaskEntry>);
    const lv1 = ALL_LEVELS[0];
    const session = new GameSession(lv1, registry, masks);

    const unlockedIds = session.occlusion
      .getRemainingItems()
      .filter((it) => !session.occlusion.getState(it.instanceId)?.locked);
    const activeCats = new Set(
      session.activeBoxes.filter((b) => b !== null).map((b) => b!.categoryId)
    );
    const matching = unlockedIds.find((it) => activeCats.has(it.categoryId));
    const nonMatching = unlockedIds.find((it) => !activeCats.has(it.categoryId));
    expect(matching).toBeDefined();
    expect(nonMatching).toBeDefined();

    // Pick both WITHOUT settling animations yet
    const r1 = session.pickSceneItem(matching!.instanceId);
    const r2 = session.pickSceneItem(nonMatching!.instanceId);
    expect(r1.action).toBe("to_box");
    expect(r2.action).toBe("to_buffer");

    const snap = session.exportSnapshot();
    const boxSnap = snap.activeBoxes.find((b) => b.slotIndex === r1.targetBoxSlot);
    expect(boxSnap?.settledCount).toBe(1);
    expect(snap.bufferSlots.some((b) => b.instanceId === nonMatching!.instanceId)).toBe(true);

    // Restoring from mid-flight snapshot must remain 100% consistent (not discarded)
    const restored = new GameSession(lv1, registry, masks, { fullSlotGraceMode: true }, snap);
    expect(restored.bufferSlots.some((b) => b.instanceId === nonMatching!.instanceId)).toBe(true);
    expect(restored.activeBoxes[r1.targetBoxSlot!]?.settledCount).toBe(1);
  });
});
