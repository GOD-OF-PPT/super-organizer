import { sanitizeNickname } from "./leaderboard.ts";
import type { InLevelSnapshot, PlayerProfile, SaveData } from "./types.ts";

const STORAGE_KEY = "super_organizer_h5_save_v2";
const LEGACY_STORAGE_KEY = "super_organizer_h5_save_v1";
const IDB_NAME = "super_organizer_save_db";
const IDB_STORE = "saves";
const IDB_KEY = "primary_v2";
const UID_COOKIE_NAME = "so_uid";
const COOKIE_MAX_AGE_SEC = 315360000; // 10 years
const PROGRESS_API = "/api/progress";
const CLOUD_TIMEOUT_MS = 2800;
const SYNC_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PLAYER_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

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

export type CloudSyncState = "idle" | "syncing" | "synced" | "offline";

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

export function deriveSyncCode(playerId: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < playerId.length; i++) {
    const c = playerId.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i * 31) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  let out = "";
  let v1 = h1;
  let v2 = h2;
  for (let i = 0; i < 6; i++) {
    const val = i < 3 ? v1 : v2;
    out += SYNC_CODE_ALPHABET[val % SYNC_CODE_ALPHABET.length];
    if (i < 3) {
      v1 = Math.floor(v1 / SYNC_CODE_ALPHABET.length);
    } else {
      v2 = Math.floor(v2 / SYNC_CODE_ALPHABET.length);
    }
  }
  return out;
}

function readUidCookie(): string {
  try {
    if (typeof document === "undefined" || typeof document.cookie !== "string") return "";
    const parts = document.cookie.split(";");
    for (const part of parts) {
      const eq = part.indexOf("=");
      if (eq === -1) continue;
      if (part.slice(0, eq).trim() !== UID_COOKIE_NAME) continue;
      const val = decodeURIComponent(part.slice(eq + 1).trim());
      if (PLAYER_ID_RE.test(val)) return val;
    }
  } catch {
    // Ignore restricted cookie access
  }
  return "";
}

function writeUidCookie(playerId: string): void {
  try {
    if (typeof document === "undefined" || !PLAYER_ID_RE.test(playerId)) return;
    const isHttps = typeof location !== "undefined" && location.protocol === "https:";
    const secure = isHttps ? "; Secure" : "";
    document.cookie = `${UID_COOKIE_NAME}=${encodeURIComponent(playerId)}; path=/; max-age=${COOKIE_MAX_AGE_SEC}; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie errors in sandboxed/private contexts
  }
}

function openSaveDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbMirror(): Promise<Partial<SaveData> | null> {
  const db = await openSaveDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => {
        const val = req.result;
        db.close();
        resolve(val && typeof val === "object" ? (val as Partial<SaveData>) : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeIdbMirror(data: SaveData): Promise<void> {
  const db = await openSaveDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(data, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function generatePlayerProfile(preferredId?: string): PlayerProfile {
  let playerId = preferredId && PLAYER_ID_RE.test(preferredId) ? preferredId : "";
  if (!playerId) {
    let rawId = "";
    try {
      if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        rawId = crypto.randomUUID().replace(/-/g, "");
      }
    } catch {
      // Fallback below
    }
    if (!rawId) {
      const rand = Math.floor(Math.random() * 0xffffffff)
        .toString(16)
        .padStart(8, "0");
      rawId = `p${Date.now().toString(36)}${rand}`;
    }
    playerId = `u_${rawId.slice(0, 24)}`;
  }
  const syncCode = deriveSyncCode(playerId);
  return {
    playerId,
    nickname: `整理师#${syncCode.slice(0, 4)}`,
    syncCode,
  };
}

export function createDefaultSaveData(preferredId?: string): SaveData {
  return {
    schemaVersion: 2,
    playerProfile: generatePlayerProfile(preferredId),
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
      bgmEnabled: true,
      bgmInitialized: true,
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
    updatedAtMs: 0,
    snapshotUpdatedAtMs: 0,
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

function isCustomNickname(nick: string | undefined): boolean {
  return typeof nick === "string" && nick.trim().length > 0 && !nick.startsWith("整理师#");
}

function normalizePartialSave(parsed: Partial<SaveData>, fallbackId?: string): SaveData {
  const def = createDefaultSaveData(fallbackId);
  const hasValidProfile =
    typeof parsed.playerProfile?.playerId === "string" &&
    PLAYER_ID_RE.test(parsed.playerProfile.playerId);
  const resolvedId = hasValidProfile ? parsed.playerProfile!.playerId : def.playerProfile.playerId;
  const syncCode = deriveSyncCode(resolvedId);
  const mergedProfile: PlayerProfile = {
    playerId: resolvedId,
    nickname: sanitizeNickname(
      parsed.playerProfile?.nickname ?? "",
      `整理师#${syncCode.slice(0, 4)}`
    ),
    syncCode,
  };

  const rawSettings: Partial<SaveData["settings"]> = parsed.settings ?? {};
  // One-time upgrade for pre-BGM saves where bgmEnabled was placeholder false before BGM existed
  const normalizedSettings: SaveData["settings"] = rawSettings.bgmInitialized
    ? { ...def.settings, ...rawSettings, bgmInitialized: true }
    : { ...def.settings, ...rawSettings, bgmEnabled: true, bgmInitialized: true };

  const merged: SaveData = {
    ...def,
    ...parsed,
    schemaVersion: 2,
    playerProfile: mergedProfile,
    dailyFreeQuota: { ...def.dailyFreeQuota, ...(parsed.dailyFreeQuota ?? {}) },
    propsInventory: { ...def.propsInventory, ...(parsed.propsInventory ?? {}) },
    settings: normalizedSettings,
    tutorialCompleted: { ...def.tutorialCompleted, ...(parsed.tutorialCompleted ?? {}) },
    levelRecords: { ...(parsed.levelRecords ?? {}) },
    activeSnapshot: parsed.activeSnapshot ?? null,
    updatedAtMs: Number(parsed.updatedAtMs ?? 0),
    snapshotUpdatedAtMs: Number(
      parsed.snapshotUpdatedAtMs ?? parsed.activeSnapshot?.savedAtMs ?? 0
    ),
  };
  refreshDailyQuotaIfNeeded(merged);
  return merged;
}

/**
 * Monotonic, non-destructive merge of two SaveData snapshots:
 * - Cleared levelRecords are ALWAYS unioned (best stars, fastest time, best combo) so progress can never regress.
 * - activeSnapshot selects the side with the strictly newer snapshotUpdatedAtMs (supporting intentional finish/discard).
 * - tutorialCompleted uses boolean OR.
 */
export function mergeSaveData(
  local: SaveData,
  remote: Partial<SaveData>,
  preferRemoteIdentity = false
): SaveData {
  const normRemote = normalizePartialSave(remote, local.playerProfile.playerId);
  const localUpdated = Number(local.updatedAtMs ?? 0);
  const remoteUpdated = Number(normRemote.updatedAtMs ?? 0);
  const newer = remoteUpdated > localUpdated ? normRemote : local;
  const older = remoteUpdated > localUpdated ? local : normRemote;

  const chosenId = preferRemoteIdentity
    ? normRemote.playerProfile.playerId
    : local.playerProfile.playerId;
  const syncCode = deriveSyncCode(chosenId);
  const fallbackNick = `整理师#${syncCode.slice(0, 4)}`;

  let nickname = fallbackNick;
  if (preferRemoteIdentity && isCustomNickname(normRemote.playerProfile.nickname)) {
    nickname = sanitizeNickname(normRemote.playerProfile.nickname, fallbackNick);
  } else if (isCustomNickname(newer.playerProfile.nickname)) {
    nickname = sanitizeNickname(newer.playerProfile.nickname, fallbackNick);
  } else if (isCustomNickname(older.playerProfile.nickname)) {
    nickname = sanitizeNickname(older.playerProfile.nickname, fallbackNick);
  } else {
    nickname = sanitizeNickname(
      preferRemoteIdentity ? normRemote.playerProfile.nickname : local.playerProfile.nickname,
      fallbackNick
    );
  }

  // Union levelRecords monotonically
  const levelRecords: SaveData["levelRecords"] = {};
  const allLevelIds = new Set([
    ...Object.keys(local.levelRecords ?? {}),
    ...Object.keys(normRemote.levelRecords ?? {}),
  ]);
  for (const lid of allLevelIds) {
    const a = local.levelRecords[lid];
    const b = normRemote.levelRecords[lid];
    if (a && b) {
      const bestTimeSec =
        a.bestTimeSec != null && b.bestTimeSec != null
          ? Math.min(a.bestTimeSec, b.bestTimeSec)
          : (a.bestTimeSec ?? b.bestTimeSec ?? null);
      levelRecords[lid] = {
        cleared: Boolean(a.cleared || b.cleared),
        bestStars: Math.max(a.bestStars, b.bestStars) as 0 | 1 | 2 | 3,
        bestTimeSec,
        bestCombo: Math.max(a.bestCombo ?? 1, b.bestCombo ?? 1),
      };
    } else if (a) {
      levelRecords[lid] = { ...a };
    } else if (b) {
      levelRecords[lid] = { ...b };
    }
  }

  const localSnapTs = Number(local.snapshotUpdatedAtMs ?? local.activeSnapshot?.savedAtMs ?? 0);
  const remoteSnapTs = Number(
    normRemote.snapshotUpdatedAtMs ?? normRemote.activeSnapshot?.savedAtMs ?? 0
  );
  let activeSnapshot: InLevelSnapshot | null;
  let snapshotUpdatedAtMs: number;
  if (remoteSnapTs > localSnapTs) {
    activeSnapshot = normRemote.activeSnapshot;
    snapshotUpdatedAtMs = remoteSnapTs;
  } else if (localSnapTs > remoteSnapTs) {
    activeSnapshot = local.activeSnapshot;
    snapshotUpdatedAtMs = localSnapTs;
  } else {
    activeSnapshot = local.activeSnapshot ?? normRemote.activeSnapshot;
    snapshotUpdatedAtMs = Math.max(localSnapTs, remoteSnapTs);
  }

  return {
    schemaVersion: 2,
    playerProfile: {
      playerId: chosenId,
      nickname,
      syncCode,
    },
    coins: Math.max(local.coins, normRemote.coins),
    dailyFreeQuota: { ...older.dailyFreeQuota, ...newer.dailyFreeQuota },
    propsInventory: { ...older.propsInventory, ...newer.propsInventory },
    settings: { ...older.settings, ...newer.settings },
    tutorialCompleted: {
      pickIntoBox: Boolean(
        local.tutorialCompleted.pickIntoBox || normRemote.tutorialCompleted.pickIntoBox
      ),
      multiVariant: Boolean(
        local.tutorialCompleted.multiVariant || normRemote.tutorialCompleted.multiVariant
      ),
      bufferTooltip: Boolean(
        local.tutorialCompleted.bufferTooltip || normRemote.tutorialCompleted.bufferTooltip
      ),
      blockedShake: Boolean(
        local.tutorialCompleted.blockedShake || normRemote.tutorialCompleted.blockedShake
      ),
      takeoutHint: Boolean(
        local.tutorialCompleted.takeoutHint || normRemote.tutorialCompleted.takeoutHint
      ),
    },
    levelRecords,
    activeSnapshot,
    updatedAtMs: Math.max(localUpdated, remoteUpdated),
    snapshotUpdatedAtMs,
  };
}

export function hasMeaningfulProgress(save: SaveData): boolean {
  const clearedAny = Object.values(save.levelRecords).some((r) => r.cleared);
  if (clearedAny) return true;
  if (save.activeSnapshot != null) return true;
  if (isCustomNickname(save.playerProfile.nickname)) return true;
  return false;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export class StorageManager {
  private data: SaveData;
  private cloudSyncTimer = 0;
  private cloudState: CloudSyncState = "idle";

  constructor() {
    this.data = this.load();
  }

  public getData(): SaveData {
    refreshDailyQuotaIfNeeded(this.data);
    return this.data;
  }

  public getCloudSyncState(): CloudSyncState {
    return this.cloudState;
  }

  public getSyncCode(): string {
    const code = this.data.playerProfile.syncCode || deriveSyncCode(this.data.playerProfile.playerId);
    this.data.playerProfile.syncCode = code;
    return code;
  }

  public load(): SaveData {
    const cookieUid = readUidCookie();
    try {
      if (typeof localStorage === "undefined") {
        return createDefaultSaveData(cookieUid || undefined);
      }
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) {
        const fresh = createDefaultSaveData(cookieUid || undefined);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
        } catch {
          // Ignore quota/privacy-mode errors gracefully
        }
        writeUidCookie(fresh.playerProfile.playerId);
        return fresh;
      }
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const merged = normalizePartialSave(parsed, cookieUid || undefined);
      const needsPersist =
        !parsed.playerProfile?.playerId ||
        !parsed.playerProfile?.syncCode ||
        !parsed.settings?.bgmInitialized ||
        parsed.schemaVersion !== 2;
      if (needsPersist) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // Ignore write failures in restricted storage modes
        }
      }
      writeUidCookie(merged.playerProfile.playerId);
      return merged;
    } catch {
      const fresh = createDefaultSaveData(cookieUid || undefined);
      writeUidCookie(fresh.playerProfile.playerId);
      return fresh;
    }
  }

  private persistLocalStores(): void {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      }
    } catch {
      // Ignore quota/privacy-mode errors gracefully
    }
    writeUidCookie(this.data.playerProfile.playerId);
    void writeIdbMirror(this.data);
  }

  private scheduleCloudSync(): void {
    if (typeof window === "undefined") return;
    if (this.cloudSyncTimer) {
      window.clearTimeout(this.cloudSyncTimer);
    }
    this.cloudSyncTimer = window.setTimeout(() => {
      this.cloudSyncTimer = 0;
      void this.syncToCloudNow(false);
    }, 2500);
  }

  public save(options?: { skipCloudSchedule?: boolean }): void {
    this.data.updatedAtMs = Date.now();
    this.persistLocalStores();
    if (!options?.skipCloudSchedule) {
      this.scheduleCloudSync();
    }
  }

  public saveActiveSnapshot(snapshot: InLevelSnapshot | null): void {
    this.data.activeSnapshot = snapshot;
    this.data.snapshotUpdatedAtMs = Date.now();
    this.save();
  }

  public setPlayerNickname(raw: string): string {
    const clean = sanitizeNickname(raw, this.data.playerProfile.nickname);
    this.data.playerProfile = {
      ...this.data.playerProfile,
      nickname: clean,
      syncCode: this.getSyncCode(),
    };
    this.save({ skipCloudSchedule: true });
    void this.syncToCloudNow(true);
    return clean;
  }

  public recordLevelClear(
    levelId: string,
    stars: 1 | 2 | 3,
    timeSec: number,
    maxCombo: number
  ): { coinsEarned: number; isFirstClear: boolean; isNewBestTime: boolean } {
    const prev = this.data.levelRecords[levelId];
    const isFirstClear = !prev || !prev.cleared;
    const prevStars = prev?.bestStars ?? 0;
    const prevBestTime = prev?.bestTimeSec ?? null;
    const isNewBestTime = prevBestTime == null || timeSec < prevBestTime;

    this.data.levelRecords[levelId] = {
      cleared: true,
      bestStars: Math.max(prevStars, stars) as 1 | 2 | 3,
      bestTimeSec: prevBestTime != null ? Math.min(prevBestTime, timeSec) : timeSec,
      bestCombo: Math.max(prev?.bestCombo ?? 1, Math.max(1, maxCombo)),
    };

    const baseCoins = isFirstClear ? 60 : 20;
    const starBonus = Math.max(0, stars - prevStars) * 25;
    const comboBonus = Math.min(30, maxCombo * 5);
    const coinsEarned = baseCoins + starBonus + comboBonus;
    this.data.coins += coinsEarned;
    this.data.activeSnapshot = null;
    this.data.snapshotUpdatedAtMs = Date.now();
    this.save({ skipCloudSchedule: true });
    void this.syncToCloudNow(true);
    return { coinsEarned, isFirstClear, isNewBestTime };
  }

  /**
   * Hydrates durable save from IndexedDB mirror and Cloudflare D1 cloud save on boot.
   * Non-destructive: monotonically merges cleared levels so progress is preserved across releases/cache clears.
   */
  public async hydrateAndSync(): Promise<{
    restored: boolean;
    source: "cloud" | "idb" | "local";
  }> {
    let restored = false;
    let source: "cloud" | "idb" | "local" = "local";
    const beforeCleared = Object.values(this.data.levelRecords).filter((r) => r.cleared).length;

    // 1. Hydrate from IndexedDB mirror first (instant offline recovery if localStorage was wiped)
    try {
      const idbData = await readIdbMirror();
      if (idbData && typeof idbData === "object") {
        const localHadProgress = hasMeaningfulProgress(this.data);
        const adoptIdbIdentity =
          !localHadProgress &&
          typeof idbData.playerProfile?.playerId === "string" &&
          PLAYER_ID_RE.test(idbData.playerProfile.playerId);
        this.data = mergeSaveData(this.data, idbData, adoptIdbIdentity);
        this.persistLocalStores();
        const afterIdbCleared = Object.values(this.data.levelRecords).filter(
          (r) => r.cleared
        ).length;
        if (afterIdbCleared > beforeCleared || (!localHadProgress && hasMeaningfulProgress(this.data))) {
          restored = true;
          source = "idb";
        }
      }
    } catch {
      // Ignore IDB errors
    }

    // 2. Hydrate & reconcile with Cloudflare D1 cloud save (/api/progress)
    if (typeof fetch !== "function") {
      this.cloudState = "offline";
      return { restored, source };
    }

    const localHadProgress = hasMeaningfulProgress(this.data);
    this.cloudState = "syncing";
    try {
      const qs = new URLSearchParams({
        playerId: this.data.playerProfile.playerId,
        hasLocal: localHadProgress ? "1" : "0",
      });
      const resp = await fetchWithTimeout(
        `${PROGRESS_API}?${qs.toString()}`,
        {
          method: "GET",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        },
        CLOUD_TIMEOUT_MS
      );
      if (!resp.ok) {
        this.cloudState = "offline";
        return { restored, source };
      }

      const json = (await resp.json()) as {
        ok?: boolean;
        found?: boolean;
        playerId?: string;
        syncCode?: string;
        saveData?: Partial<SaveData> | null;
      };

      if (json.ok && json.found && json.saveData) {
        const adoptCloudIdentity =
          !localHadProgress &&
          typeof json.playerId === "string" &&
          json.playerId !== this.data.playerProfile.playerId;
        const preMergeCleared = Object.values(this.data.levelRecords).filter(
          (r) => r.cleared
        ).length;
        this.data = mergeSaveData(this.data, json.saveData, adoptCloudIdentity);
        this.persistLocalStores();
        this.cloudState = "synced";

        const postMergeCleared = Object.values(this.data.levelRecords).filter(
          (r) => r.cleared
        ).length;
        const cloudCleared = Object.values(json.saveData.levelRecords ?? {}).filter(
          (r) => r?.cleared
        ).length;

        if (postMergeCleared > preMergeCleared || adoptCloudIdentity) {
          restored = true;
          source = "cloud";
        }
        // If local had additional progress not yet in cloud, push the merged union back up
        if (postMergeCleared > cloudCleared || (localHadProgress && !adoptCloudIdentity)) {
          void this.syncToCloudNow(false);
        }
        return { restored, source };
      }

      // No cloud save yet: if local has progress, back it up immediately to D1!
      if (localHadProgress) {
        await this.syncToCloudNow(false);
      } else {
        this.cloudState = "synced";
      }
      return { restored, source };
    } catch {
      this.cloudState = "offline";
      return { restored, source };
    }
  }

  public async syncToCloudNow(keepalive = false): Promise<boolean> {
    if (typeof window !== "undefined" && this.cloudSyncTimer) {
      window.clearTimeout(this.cloudSyncTimer);
      this.cloudSyncTimer = 0;
    }
    if (typeof fetch !== "function") {
      this.cloudState = "offline";
      return false;
    }

    const payload = JSON.stringify({
      playerId: this.data.playerProfile.playerId,
      saveData: this.data,
    });
    this.cloudState = "syncing";

    try {
      const resp = keepalive
        ? await fetch(PROGRESS_API, {
            method: "POST",
            credentials: "same-origin",
            keepalive: true,
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: payload,
          })
        : await fetchWithTimeout(
            PROGRESS_API,
            {
              method: "POST",
              credentials: "same-origin",
              headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
              },
              body: payload,
            },
            CLOUD_TIMEOUT_MS + 1200
          );

      if (!resp.ok) {
        this.cloudState = "offline";
        return false;
      }

      const json = (await resp.json()) as {
        ok?: boolean;
        saveData?: Partial<SaveData>;
      };
      if (json.ok && json.saveData) {
        this.data = mergeSaveData(this.data, json.saveData, false);
        this.persistLocalStores();
      }
      this.cloudState = "synced";
      return true;
    } catch {
      this.cloudState = "offline";
      return false;
    }
  }

  /**
   * Best-effort synchronous unload beacon so closing a tab or reloading on release never drops progress.
   */
  public flushToCloudUnload(): void {
    if (typeof window !== "undefined" && this.cloudSyncTimer) {
      window.clearTimeout(this.cloudSyncTimer);
      this.cloudSyncTimer = 0;
    }
    this.data.updatedAtMs = Date.now();
    this.persistLocalStores();

    if (!hasMeaningfulProgress(this.data)) return;

    const payload = JSON.stringify({
      playerId: this.data.playerProfile.playerId,
      saveData: this.data,
    });
    try {
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        const ok = navigator.sendBeacon(
          PROGRESS_API,
          new Blob([payload], { type: "application/json" })
        );
        if (ok) return;
      }
    } catch {
      // Fallback below
    }
    if (typeof fetch === "function") {
      void fetch(PROGRESS_API, {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: payload,
      }).catch(() => {
        // Ignore unload network error
      });
    }
  }

  /**
   * Restores cloud progress across PWA reinstalls / browser partitions / devices via sync code or nickname.
   */
  public async recoverFromCloud(rawQuery: string): Promise<{
    ok: boolean;
    message: string;
    clearedCount?: number;
  }> {
    const query = rawQuery.trim();
    if (!query) {
      return { ok: false, message: "请输入昵称或 6 位同步码" };
    }
    if (typeof fetch !== "function") {
      return { ok: false, message: "当前处于离线环境，无法连接云存档" };
    }

    try {
      const resp = await fetchWithTimeout(
        `${PROGRESS_API}/recover`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ query }),
        },
        CLOUD_TIMEOUT_MS + 1500
      );

      if (resp.status === 404) {
        return { ok: false, message: `未找到「${query}」对应的云端存档，请检查昵称或同步码` };
      }
      if (!resp.ok) {
        return { ok: false, message: "云存档服务暂不可用（本地静态预览不支持云同步）" };
      }

      const json = (await resp.json()) as {
        ok?: boolean;
        playerId?: string;
        syncCode?: string;
        saveData?: Partial<SaveData>;
      };
      if (!json.ok || !json.saveData) {
        return { ok: false, message: "未能读取到有效云端存档" };
      }

      // Adopt the recovered cloud identity while non-destructively merging any local cleared progress
      this.data = mergeSaveData(this.data, json.saveData, true);
      this.data.updatedAtMs = Date.now();
      this.persistLocalStores();
      this.cloudState = "synced";
      void this.syncToCloudNow(false);

      const clearedCount = Object.values(this.data.levelRecords).filter((r) => r.cleared).length;
      return {
        ok: true,
        clearedCount,
        message: `已找回「${this.data.playerProfile.nickname}」的云端存档（已整洁 ${clearedCount} 关）！`,
      };
    } catch {
      return { ok: false, message: "连接云端超时，请检查网络后重试" };
    }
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
