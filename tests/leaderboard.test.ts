import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LeaderboardService,
  buildLocalBenchmarkEntries,
  compareLeaderboardEntries,
  formatClearTime,
  isBetterScore,
  sanitizeNickname,
} from "../src/core/leaderboard.ts";
import { StorageManager } from "../src/core/storage.ts";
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

describe("Per-level leaderboard core helpers & fallback service", () => {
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

  it("persists stable playerProfile and bestCombo across StorageManager reloads", () => {
    const sm1 = new StorageManager();
    const id1 = sm1.getData().playerProfile.playerId;
    expect(id1.length).toBeGreaterThanOrEqual(8);

    const nextNick = sm1.setPlayerNickname("微缩整理王");
    expect(nextNick).toBe("微缩整理王");
    const clearRes = sm1.recordLevelClear("level_01", 3, 68, 7);
    expect(clearRes.isFirstClear).toBe(true);
    expect(clearRes.isNewBestTime).toBe(true);

    const sm2 = new StorageManager();
    expect(sm2.getData().playerProfile.playerId).toBe(id1);
    expect(sm2.getData().playerProfile.nickname).toBe("微缩整理王");
    expect(sm2.getData().levelRecords["level_01"]?.bestCombo).toBe(7);
    expect(sm2.getData().levelRecords["level_01"]?.bestTimeSec).toBe(68);
  });

  it("falls back gracefully to local per-level leaderboard and preserves personal best", async () => {
    // Simulate static preview / offline where /api/leaderboard returns 404
    Object.defineProperty(globalThis, "fetch", {
      value: vi.fn().mockResolvedValue(new Response("Not Found", { status: 404 })),
      configurable: true,
      writable: true,
    });

    const level1 = ALL_LEVELS[0];
    const benchmarks = buildLocalBenchmarkEntries(level1);
    expect(benchmarks.length).toBe(4);
    expect(benchmarks[0].rank).toBe(1);

    const storage = new StorageManager();
    storage.setPlayerNickname("测试冲榜王");
    const lb = new LeaderboardService();

    // Fast 3-star run should claim #1
    const first = await lb.submitScore(level1, storage.getData(), {
      timeSec: 45,
      stars: 3,
      maxCombo: 6,
    });
    expect(first.source).toBe("local");
    expect(first.isNewRecord).toBe(true);
    expect(first.myEntry?.rank).toBe(1);
    expect(first.myEntry?.nickname).toBe("测试冲榜王");
    expect(first.totalPlayers).toBe(5);

    // Slower subsequent run must NOT overwrite personal best
    const slower = await lb.submitScore(level1, storage.getData(), {
      timeSec: 120,
      stars: 2,
      maxCombo: 2,
    });
    expect(slower.isNewRecord).toBe(false);
    expect(slower.myEntry?.bestTimeSec).toBe(45);
    expect(slower.myEntry?.bestStars).toBe(3);

    // Nickname update propagates to stored leaderboard rows
    storage.setPlayerNickname("新名字大王");
    await lb.updateNickname(storage.getData(), "新名字大王");
    const refreshed = await lb.fetchLeaderboard(level1, storage.getData());
    expect(refreshed.myEntry?.nickname).toBe("新名字大王");
    expect(refreshed.top[0].nickname).toBe("新名字大王");
  });
});
