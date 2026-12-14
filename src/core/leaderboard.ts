import type { LevelData, SaveData } from "./types.ts";

const LOCAL_LB_STORAGE_KEY = "super_organizer_local_lb_v1";
const API_BASE = "/api/leaderboard";
const FETCH_TIMEOUT_MS = 4000;
const SUBMIT_TIMEOUT_MS = 4500;

export interface ScoreMetrics {
  stars: number;
  timeSec: number;
  maxCombo: number;
}

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  nickname: string;
  bestTimeSec: number;
  bestStars: 1 | 2 | 3;
  maxCombo: number;
  updatedAt: number;
}

export interface LeaderboardData {
  ok: boolean;
  source: "online" | "local";
  levelId: string;
  top: LeaderboardEntry[];
  myEntry: LeaderboardEntry | null;
  totalPlayers: number;
}

export interface LeaderboardSubmitData extends LeaderboardData {
  isNewRecord: boolean;
}

interface StoredLocalRow {
  playerId: string;
  nickname: string;
  bestTimeSec: number;
  bestStars: 1 | 2 | 3;
  maxCombo: number;
  updatedAt: number;
}

const BENCHMARK_NPCS: Array<{
  id: string;
  name: string;
  mult: number;
  stars: 1 | 2 | 3;
  combo: number;
}> = [
  { id: "npc_01", name: "收纳小狸", mult: 0.96, stars: 3, combo: 5 },
  { id: "npc_02", name: "阿橘整理师", mult: 1.12, stars: 2, combo: 4 },
  { id: "npc_03", name: "晴天微缩控", mult: 1.3, stars: 2, combo: 3 },
  { id: "npc_04", name: "周末断舍离", mult: 1.55, stars: 1, combo: 2 },
];

export function sanitizeNickname(raw: string, fallback = "整理达人"): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const sliced = Array.from(cleaned).slice(0, 12).join("").trim();
  return sliced.length > 0 ? sliced : fallback;
}

export function formatClearTime(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}分${String(rem).padStart(2, "0")}秒`;
}

export function isBetterScore(candidate: ScoreMetrics, incumbent: ScoreMetrics): boolean {
  if (candidate.stars !== incumbent.stars) {
    return candidate.stars > incumbent.stars;
  }
  if (candidate.timeSec !== incumbent.timeSec) {
    return candidate.timeSec < incumbent.timeSec;
  }
  return candidate.maxCombo > incumbent.maxCombo;
}

export function compareLeaderboardEntries(
  a: Omit<LeaderboardEntry, "rank">,
  b: Omit<LeaderboardEntry, "rank">
): number {
  if (a.bestStars !== b.bestStars) return b.bestStars - a.bestStars;
  if (a.bestTimeSec !== b.bestTimeSec) return a.bestTimeSec - b.bestTimeSec;
  if (a.maxCombo !== b.maxCombo) return b.maxCombo - a.maxCombo;
  return a.updatedAt - b.updatedAt;
}

export function buildLocalBenchmarkEntries(level: LevelData): LeaderboardEntry[] {
  const baseTs = 1765000000000 + Math.max(0, level.levelNumber - 1) * 10000;
  const raw = BENCHMARK_NPCS.map((npc, idx) => ({
    playerId: npc.id,
    nickname: npc.name,
    bestTimeSec: Math.max(25, Math.round(level.threeStarTimeSec * npc.mult)),
    bestStars: npc.stars,
    maxCombo: npc.combo,
    updatedAt: baseTs + idx * 1000,
  }));
  raw.sort(compareLeaderboardEntries);
  return raw.map((row, idx) => ({ rank: idx + 1, ...row }));
}

function readLocalStore(): Record<string, StoredLocalRow[]> {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(LOCAL_LB_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, StoredLocalRow[]>;
  } catch {
    return {};
  }
}

function writeLocalStore(store: Record<string, StoredLocalRow[]>): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LOCAL_LB_STORAGE_KEY, JSON.stringify(store));
    }
  } catch {
    // Ignore quota/privacy-mode errors gracefully
  }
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

function normalizeStars(n: number): 1 | 2 | 3 {
  if (n >= 3) return 3;
  if (n === 2) return 2;
  return 1;
}

export class LeaderboardService {
  private readonly backfilledLevels = new Set<string>();

  private buildLocalLeaderboard(
    level: LevelData,
    save: SaveData,
    limit = 20
  ): LeaderboardData {
    const map = new Map<string, StoredLocalRow>();

    for (const npc of buildLocalBenchmarkEntries(level)) {
      map.set(npc.playerId, {
        playerId: npc.playerId,
        nickname: npc.nickname,
        bestTimeSec: npc.bestTimeSec,
        bestStars: npc.bestStars,
        maxCombo: npc.maxCombo,
        updatedAt: npc.updatedAt,
      });
    }

    const store = readLocalStore();
    for (const row of store[level.levelId] ?? []) {
      map.set(row.playerId, { ...row });
    }

    const rec = save.levelRecords[level.levelId];
    const myId = save.playerProfile.playerId;
    const myNick = sanitizeNickname(save.playerProfile.nickname);
    if (rec?.cleared && rec.bestTimeSec != null && rec.bestStars >= 1) {
      const candidate: StoredLocalRow = {
        playerId: myId,
        nickname: myNick,
        bestTimeSec: Math.max(3, Math.round(rec.bestTimeSec)),
        bestStars: normalizeStars(rec.bestStars),
        maxCombo: Math.max(1, Math.round(rec.bestCombo ?? 1)),
        updatedAt: Date.now(),
      };
      const prev = map.get(myId);
      if (
        !prev ||
        isBetterScore(
          {
            stars: candidate.bestStars,
            timeSec: candidate.bestTimeSec,
            maxCombo: candidate.maxCombo,
          },
          {
            stars: prev.bestStars,
            timeSec: prev.bestTimeSec,
            maxCombo: prev.maxCombo,
          }
        )
      ) {
        map.set(myId, candidate);
      } else if (prev.nickname !== myNick) {
        map.set(myId, { ...prev, nickname: myNick });
      }
    }

    const sorted = Array.from(map.values()).sort(compareLeaderboardEntries);
    const ranked: LeaderboardEntry[] = sorted.map((row, idx) => ({
      rank: idx + 1,
      ...row,
    }));

    const myEntry = ranked.find((r) => r.playerId === myId) ?? null;
    return {
      ok: true,
      source: "local",
      levelId: level.levelId,
      top: ranked.slice(0, limit),
      myEntry,
      totalPlayers: ranked.length,
    };
  }

  private upsertLocalRow(
    levelId: string,
    playerId: string,
    nickname: string,
    metrics: { timeSec: number; stars: 1 | 2 | 3; maxCombo: number }
  ): boolean {
    const store = readLocalStore();
    const list = store[levelId] ? [...store[levelId]] : [];
    const safeNick = sanitizeNickname(nickname);
    const safeTime = Math.max(3, Math.round(metrics.timeSec));
    const safeStars = normalizeStars(metrics.stars);
    const safeCombo = Math.max(1, Math.round(metrics.maxCombo));
    const idx = list.findIndex((r) => r.playerId === playerId);

    let isNewRecord = false;
    if (idx === -1) {
      list.push({
        playerId,
        nickname: safeNick,
        bestTimeSec: safeTime,
        bestStars: safeStars,
        maxCombo: safeCombo,
        updatedAt: Date.now(),
      });
      isNewRecord = true;
    } else {
      const prev = list[idx];
      if (
        isBetterScore(
          { stars: safeStars, timeSec: safeTime, maxCombo: safeCombo },
          { stars: prev.bestStars, timeSec: prev.bestTimeSec, maxCombo: prev.maxCombo }
        )
      ) {
        list[idx] = {
          playerId,
          nickname: safeNick,
          bestTimeSec: safeTime,
          bestStars: safeStars,
          maxCombo: safeCombo,
          updatedAt: Date.now(),
        };
        isNewRecord = true;
      } else {
        list[idx] = { ...prev, nickname: safeNick };
      }
    }

    store[levelId] = list;
    writeLocalStore(store);
    return isNewRecord;
  }

  public async fetchLeaderboard(
    level: LevelData,
    save: SaveData,
    limit = 20
  ): Promise<LeaderboardData> {
    const playerId = save.playerProfile.playerId;
    if (typeof fetch === "function") {
      try {
        const qs = new URLSearchParams({
          levelId: level.levelId,
          playerId,
          limit: String(limit),
        });
        const resp = await fetchWithTimeout(
          `${API_BASE}?${qs.toString()}`,
          { method: "GET", headers: { Accept: "application/json" } },
          FETCH_TIMEOUT_MS
        );
        if (resp.ok) {
          const data = (await resp.json()) as LeaderboardData;
          if (data && data.ok && Array.isArray(data.top)) {
            // Backfill a player's historical pre-leaderboard clear record once if missing online
            const rec = save.levelRecords[level.levelId];
            if (
              !data.myEntry &&
              rec?.cleared &&
              rec.bestTimeSec != null &&
              rec.bestStars >= 1 &&
              !this.backfilledLevels.has(level.levelId)
            ) {
              this.backfilledLevels.add(level.levelId);
              const synced = await this.submitScore(level, save, {
                timeSec: Math.max(3, Math.round(rec.bestTimeSec)),
                stars: normalizeStars(rec.bestStars),
                maxCombo: Math.max(1, Math.round(rec.bestCombo ?? 1)),
              });
              if (synced.source === "online") {
                return synced;
              }
            }
            return data;
          }
        }
      } catch {
        // Transparent fallback to local leaderboard below
      }
    }

    return this.buildLocalLeaderboard(level, save, limit);
  }

  public async submitScore(
    level: LevelData,
    save: SaveData,
    metrics: { timeSec: number; stars: 1 | 2 | 3; maxCombo: number }
  ): Promise<LeaderboardSubmitData> {
    const playerId = save.playerProfile.playerId;
    const nickname = sanitizeNickname(save.playerProfile.nickname);
    const safeTime = Math.max(3, Math.round(metrics.timeSec));
    const safeStars = normalizeStars(metrics.stars);
    const safeCombo = Math.max(1, Math.round(metrics.maxCombo));

    const localIsNew = this.upsertLocalRow(level.levelId, playerId, nickname, {
      timeSec: safeTime,
      stars: safeStars,
      maxCombo: safeCombo,
    });

    if (typeof fetch === "function") {
      try {
        const resp = await fetchWithTimeout(
          API_BASE,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              levelId: level.levelId,
              playerId,
              nickname,
              timeSec: safeTime,
              stars: safeStars,
              maxCombo: safeCombo,
            }),
          },
          SUBMIT_TIMEOUT_MS
        );
        if (resp.ok) {
          const data = (await resp.json()) as LeaderboardSubmitData;
          if (data && data.ok && Array.isArray(data.top)) {
            return data;
          }
        }
      } catch {
        // Fall through to local leaderboard response
      }
    }

    const localBoard = this.buildLocalLeaderboard(level, save);
    return {
      ...localBoard,
      isNewRecord: localIsNew,
    };
  }

  public async updateNickname(save: SaveData, rawNickname: string): Promise<string> {
    const nickname = sanitizeNickname(rawNickname, save.playerProfile.nickname);
    const playerId = save.playerProfile.playerId;

    const store = readLocalStore();
    let changed = false;
    for (const rows of Object.values(store)) {
      for (const row of rows) {
        if (row.playerId === playerId) {
          row.nickname = nickname;
          changed = true;
        }
      }
    }
    if (changed) {
      writeLocalStore(store);
    }

    if (typeof fetch === "function") {
      try {
        await fetchWithTimeout(
          `${API_BASE}/nickname`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ playerId, nickname }),
          },
          FETCH_TIMEOUT_MS
        );
      } catch {
        // Ignore offline/static-preview errors gracefully
      }
    }

    return nickname;
  }
}
