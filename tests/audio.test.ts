import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SoundManager } from "../src/audio/SoundManager.ts";
import { buildBgmScore, midiToHz, type BgmTrackId } from "../src/audio/bgmComposer.ts";
import { StorageManager, createDefaultSaveData, mergeSaveData } from "../src/core/storage.ts";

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

describe("Cozy BGM composer, SoundManager safety & BGM setting migration", () => {
  const originalLocalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "fetch", {
      value: vi.fn().mockResolvedValue(new Response("Not Found", { status: 404 })),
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

  it("composes 3 valid multi-instrument cozy healing BGM tracks with clean loop durations", () => {
    expect(Math.round(midiToHz(69))).toBe(440);

    const tracks: BgmTrackId[] = ["home", "cozy_sunlit", "playful_breeze"];
    for (const id of tracks) {
      const score = buildBgmScore(id);
      expect(score.trackId).toBe(id);
      expect(score.loopDurationSec).toBeGreaterThanOrEqual(40);
      expect(score.loopDurationSec).toBeLessThanOrEqual(62);
      expect(score.notes.length).toBeGreaterThan(180);

      const instruments = new Set(score.notes.map((n) => n.instrument));
      expect(instruments.size).toBeGreaterThanOrEqual(3);

      for (const n of score.notes) {
        expect(Number.isFinite(n.freqHz) && n.freqHz > 50 && n.freqHz < 8000).toBe(true);
        expect(n.timeSec).toBeGreaterThanOrEqual(0);
        expect(n.timeSec).toBeLessThan(score.loopDurationSec);
        expect(n.durationSec).toBeGreaterThan(0);
        expect(n.gain).toBeGreaterThan(0);
        expect(n.gain).toBeLessThanOrEqual(0.25);
      }
    }
  });

  it("executes all SoundManager BGM & ASMR SFX hooks safely without throwing in headless Node", () => {
    const sm = new SoundManager();
    expect(sm.bgmEnabled).toBe(true);
    expect(sm.sfxEnabled).toBe(true);

    sm.setBgmTrack("home");
    expect(sm.getDesiredBgmTrack()).toBe("home");

    sm.setBgmTrack("cozy_sunlit");
    expect(sm.getDesiredBgmTrack()).toBe("cozy_sunlit");

    sm.setBgmEnabled(false);
    expect(sm.bgmEnabled).toBe(false);
    sm.setBgmEnabled(true);
    expect(sm.bgmEnabled).toBe(true);

    expect(() => {
      sm.unlock();
      sm.playUiTap();
      sm.playModalOpen();
      sm.playPick();
      sm.playBlocked();
      sm.playBufferInspect();
      sm.playBoxDeposit(1, 6);
      sm.playBoxDeposit(6, 6);
      sm.playBufferDeposit();
      sm.playAutoCollectFly(2);
      sm.playBoxClear(3);
      sm.playNewBoxSpawn();
      sm.playUnlock();
      sm.playBroomSweep();
      sm.playTakeout();
      sm.playFillBox();
      sm.playDangerTick();
      sm.playRevive();
      sm.playVictory(3);
      sm.playFail();
      sm.suspend();
      sm.resumeFromBackground();
    }).not.toThrow();
  });

  it("migrates legacy pre-BGM saves once to bgmEnabled=true while preserving subsequent user mutes", () => {
    // Simulate a legacy v2 save written before BGM existed (bgmEnabled: false, no bgmInitialized)
    localStorage.setItem(
      "super_organizer_h5_save_v2",
      JSON.stringify({
        schemaVersion: 2,
        playerProfile: { playerId: "u_legacy_player_01", nickname: "高登" },
        coins: 260,
        settings: {
          sfxEnabled: true,
          bgmEnabled: false,
          vibrateEnabled: true,
          fullSlotGraceMode: true,
        },
        levelRecords: {
          level_01: { cleared: true, bestStars: 2, bestTimeSec: 171, bestCombo: 5 },
        },
      })
    );

    const sm1 = new StorageManager();
    expect(sm1.getData().settings.bgmEnabled).toBe(true);
    expect(sm1.getData().settings.bgmInitialized).toBe(true);
    expect(sm1.getData().levelRecords["level_01"]?.cleared).toBe(true);

    // User manually mutes BGM -> must persist across reloads and cloud merges
    sm1.getData().settings.bgmEnabled = false;
    sm1.save({ skipCloudSchedule: true });

    const sm2 = new StorageManager();
    expect(sm2.getData().settings.bgmEnabled).toBe(false);
    expect(sm2.getData().settings.bgmInitialized).toBe(true);

    // Merging with an older remote save must keep the newer user's mute preference
    const olderRemote = createDefaultSaveData("u_legacy_player_01");
    olderRemote.updatedAtMs = 1;
    const merged = mergeSaveData(sm2.getData(), olderRemote);
    expect(merged.settings.bgmEnabled).toBe(false);
  });
});
