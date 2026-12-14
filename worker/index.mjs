/**
 * Super Organizer H5 — Cloudflare Worker API
 * - Per-Level Global Leaderboard (/api/leaderboard*) backed by D1 `level_scores` (real players only)
 * - Persistent Cloud Save & Recovery (/api/progress*) backed by D1 `player_saves` + 1st-party cookie
 * - Static Assets fallback (env.ASSETS)
 */

const LEVEL_ID_RE = /^level_(0[1-9]|[12][0-9]|3[0-6])$/;
const PLAYER_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const SYNC_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_SCORE_BODY_BYTES = 4096;
const MAX_NICK_BODY_BYTES = 1024;
const MAX_PROGRESS_BODY_BYTES = 131072;
const COOKIE_MAX_AGE_SEC = 315360000; // 10 years

function deriveSyncCode(playerId) {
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

function parseCookieUid(request) {
  const cookieHeader = request.headers.get("cookie") || "";
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key !== "so_uid") continue;
    const val = decodeURIComponent(part.slice(eq + 1).trim());
    if (PLAYER_ID_RE.test(val)) return val;
  }
  return "";
}

function buildSetCookieHeader(request, playerId) {
  const isHttps = new URL(request.url).protocol === "https:";
  const secure = isHttps ? "; Secure" : "";
  return `so_uid=${encodeURIComponent(playerId)}; Path=/; Max-Age=${COOKIE_MAX_AGE_SEC}; SameSite=Lax${secure}`;
}

function jsonResponse(payload, status = 200, extraHeaders = null) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate",
  });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (v) headers.append(k, v);
    }
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

function sanitizeNickname(raw, fallback = "整理达人") {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const sliced = Array.from(cleaned).slice(0, 12).join("").trim();
  return sliced.length > 0 ? sliced : fallback;
}

function isBetterScore(candidate, existing) {
  if (candidate.stars !== existing.best_stars) {
    return candidate.stars > existing.best_stars;
  }
  if (candidate.timeSec !== existing.best_time_sec) {
    return candidate.timeSec < existing.best_time_sec;
  }
  return candidate.maxCombo > existing.max_combo;
}

async function readBoundedJson(request, maxBytes) {
  const cl = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(cl) && cl > maxBytes) {
    return { error: "payload_too_large" };
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    return { error: "payload_too_large" };
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { error: "invalid_json" };
    }
    return { data: parsed };
  } catch {
    return { error: "invalid_json" };
  }
}

function createSkeletonSave(playerId, nickname) {
  const syncCode = deriveSyncCode(playerId);
  const safeNick = sanitizeNickname(nickname, `整理师#${syncCode.slice(0, 4)}`);
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return {
    schemaVersion: 2,
    playerProfile: {
      playerId,
      nickname: safeNick,
      syncCode,
    },
    coins: 200,
    dailyFreeQuota: {
      dateKey: today,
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

function isCustomNickname(nick) {
  return typeof nick === "string" && nick.trim().length > 0 && !nick.startsWith("整理师#");
}

function sanitizeLevelRecords(rawRecords) {
  const clean = {};
  if (!rawRecords || typeof rawRecords !== "object") return clean;
  for (const [levelId, rec] of Object.entries(rawRecords)) {
    if (!LEVEL_ID_RE.test(levelId) || !rec || typeof rec !== "object") continue;
    const cleared = Boolean(rec.cleared);
    const bestStars = Math.max(0, Math.min(3, Math.round(Number(rec.bestStars || 0))));
    const rawTime = rec.bestTimeSec;
    const bestTimeSec =
      rawTime != null && Number.isFinite(Number(rawTime)) && Number(rawTime) >= 1
        ? Math.round(Number(rawTime))
        : null;
    const bestCombo = Math.max(1, Math.min(999, Math.round(Number(rec.bestCombo ?? 1))));
    if (cleared || bestStars > 0 || bestTimeSec != null) {
      clean[levelId] = {
        cleared: cleared || bestStars > 0,
        bestStars: Math.max(cleared ? 1 : 0, bestStars),
        bestTimeSec,
        bestCombo,
      };
    }
  }
  return clean;
}

function mergeTwoRecords(a, b) {
  if (!a) return { ...b };
  if (!b) return { ...a };
  const cleared = Boolean(a.cleared || b.cleared);
  const bestStars = Math.max(a.bestStars || 0, b.bestStars || 0);
  let bestTimeSec = null;
  if (a.bestTimeSec != null && b.bestTimeSec != null) {
    bestTimeSec = Math.min(a.bestTimeSec, b.bestTimeSec);
  } else {
    bestTimeSec = a.bestTimeSec ?? b.bestTimeSec ?? null;
  }
  const bestCombo = Math.max(a.bestCombo ?? 1, b.bestCombo ?? 1);
  return { cleared, bestStars, bestTimeSec, bestCombo };
}

function mergeSaveDataOnServer(existingRaw, incomingRaw, scoreRows, playerId) {
  const syncCode = deriveSyncCode(playerId);
  const fallbackNick = `整理师#${syncCode.slice(0, 4)}`;
  const a = existingRaw && typeof existingRaw === "object" ? existingRaw : null;
  const b = incomingRaw && typeof incomingRaw === "object" ? incomingRaw : null;

  const aUpdated = Number(a?.updatedAtMs || 0);
  const bUpdated = Number(b?.updatedAtMs || 0);
  const newer = bUpdated >= aUpdated ? b : a;
  const older = bUpdated >= aUpdated ? a : b;

  // Choose nickname: prefer custom nickname from newer side, else older custom, else scoreRows, else fallback
  const scoreNick = scoreRows?.[0]?.nickname;
  let nickname = fallbackNick;
  if (isCustomNickname(newer?.playerProfile?.nickname)) {
    nickname = sanitizeNickname(newer.playerProfile.nickname, fallbackNick);
  } else if (isCustomNickname(older?.playerProfile?.nickname)) {
    nickname = sanitizeNickname(older.playerProfile.nickname, fallbackNick);
  } else if (isCustomNickname(scoreNick)) {
    nickname = sanitizeNickname(scoreNick, fallbackNick);
  } else {
    nickname = sanitizeNickname(
      newer?.playerProfile?.nickname || older?.playerProfile?.nickname || scoreNick,
      fallbackNick
    );
  }

  const base = createSkeletonSave(playerId, nickname);

  // 1. Monotonic union of levelRecords (existing + incoming + live D1 level_scores)
  const mergedRecords = {};
  for (const src of [sanitizeLevelRecords(a?.levelRecords), sanitizeLevelRecords(b?.levelRecords)]) {
    for (const [lid, rec] of Object.entries(src)) {
      mergedRecords[lid] = mergeTwoRecords(mergedRecords[lid], rec);
    }
  }
  for (const row of scoreRows || []) {
    if (!LEVEL_ID_RE.test(row.level_id)) continue;
    mergedRecords[row.level_id] = mergeTwoRecords(mergedRecords[row.level_id], {
      cleared: true,
      bestStars: Math.max(1, Math.min(3, Number(row.best_stars || 1))),
      bestTimeSec: Math.max(1, Number(row.best_time_sec || 1)),
      bestCombo: Math.max(1, Number(row.max_combo || 1)),
    });
  }

  // 2. Snapshot selection by snapshotUpdatedAtMs (falls back to activeSnapshot.savedAtMs)
  const aSnapTs = Number(a?.snapshotUpdatedAtMs || a?.activeSnapshot?.savedAtMs || 0);
  const bSnapTs = Number(b?.snapshotUpdatedAtMs || b?.activeSnapshot?.savedAtMs || 0);
  let activeSnapshot = null;
  let snapshotUpdatedAtMs = 0;
  if (bSnapTs > aSnapTs) {
    activeSnapshot = b?.activeSnapshot ?? null;
    snapshotUpdatedAtMs = bSnapTs;
  } else if (aSnapTs > bSnapTs) {
    activeSnapshot = a?.activeSnapshot ?? null;
    snapshotUpdatedAtMs = aSnapTs;
  } else {
    activeSnapshot = b?.activeSnapshot ?? a?.activeSnapshot ?? null;
    snapshotUpdatedAtMs = Math.max(aSnapTs, bSnapTs);
  }

  // 3. Monotonic tutorialCompleted (boolean OR)
  const tutA = a?.tutorialCompleted || {};
  const tutB = b?.tutorialCompleted || {};
  const tutorialCompleted = {
    pickIntoBox: Boolean(tutA.pickIntoBox || tutB.pickIntoBox),
    multiVariant: Boolean(tutA.multiVariant || tutB.multiVariant),
    bufferTooltip: Boolean(tutA.bufferTooltip || tutB.bufferTooltip),
    blockedShake: Boolean(tutA.blockedShake || tutB.blockedShake),
    takeoutHint: Boolean(tutA.takeoutHint || tutB.takeoutHint),
  };

  const mergedSettingsRaw = {
    ...base.settings,
    ...(older?.settings || {}),
    ...(newer?.settings || {}),
  };
  const hasBgmInit = Boolean(older?.settings?.bgmInitialized || newer?.settings?.bgmInitialized);
  const mergedSettings = hasBgmInit
    ? { ...mergedSettingsRaw, bgmInitialized: true }
    : { ...mergedSettingsRaw, bgmEnabled: true, bgmInitialized: true };

  const merged = {
    ...base,
    playerProfile: {
      playerId,
      nickname,
      syncCode,
    },
    coins: Math.max(200, Number(a?.coins || 0), Number(b?.coins || 0)),
    dailyFreeQuota: {
      ...base.dailyFreeQuota,
      ...(older?.dailyFreeQuota || {}),
      ...(newer?.dailyFreeQuota || {}),
    },
    propsInventory: {
      ...base.propsInventory,
      ...(older?.propsInventory || {}),
      ...(newer?.propsInventory || {}),
    },
    settings: mergedSettings,
    tutorialCompleted,
    levelRecords: mergedRecords,
    activeSnapshot,
    updatedAtMs: Math.max(aUpdated, bUpdated, Date.now()),
    snapshotUpdatedAtMs,
  };

  let clearedCount = 0;
  let totalStars = 0;
  for (const rec of Object.values(mergedRecords)) {
    if (rec.cleared) clearedCount += 1;
    totalStars += Number(rec.bestStars || 0);
  }

  return { merged, clearedCount, totalStars, syncCode, nickname };
}

async function loadPlayerFromD1(db, playerId) {
  const saveRow = await db
    .prepare(
      `SELECT player_id, nickname, sync_code, save_json, cleared_count, total_stars, updated_at
       FROM player_saves
       WHERE player_id = ?`
    )
    .bind(playerId)
    .first();

  const scoresRes = await db
    .prepare(
      `SELECT level_id, nickname, best_time_sec, best_stars, max_combo, updated_at
       FROM level_scores
       WHERE player_id = ?
       ORDER BY updated_at DESC`
    )
    .bind(playerId)
    .all();

  const scoreRows = scoresRes.results || [];
  let parsedSave = null;
  if (saveRow?.save_json) {
    try {
      parsedSave = JSON.parse(saveRow.save_json);
    } catch {
      parsedSave = null;
    }
  }

  return {
    found: Boolean(saveRow || scoreRows.length > 0),
    saveRow,
    parsedSave,
    scoreRows,
  };
}

async function upsertPlayerSave(db, playerId, mergedPack) {
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO player_saves
        (player_id, nickname, sync_code, save_json, cleared_count, total_stars, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(player_id) DO UPDATE SET
        nickname = excluded.nickname,
        sync_code = excluded.sync_code,
        save_json = excluded.save_json,
        cleared_count = excluded.cleared_count,
        total_stars = excluded.total_stars,
        updated_at = excluded.updated_at`
    )
    .bind(
      playerId,
      mergedPack.nickname,
      mergedPack.syncCode,
      JSON.stringify(mergedPack.merged),
      mergedPack.clearedCount,
      mergedPack.totalStars,
      now
    )
    .run();
}

async function queryLeaderboardSnapshot(db, levelId, playerId, limit) {
  const topRes = await db
    .prepare(
      `SELECT player_id, nickname, best_time_sec, best_stars, max_combo, updated_at
       FROM level_scores
       WHERE level_id = ?
       ORDER BY best_stars DESC, best_time_sec ASC, max_combo DESC, updated_at ASC
       LIMIT ?`
    )
    .bind(levelId, limit)
    .all();

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM level_scores WHERE level_id = ?`)
    .bind(levelId)
    .first();

  const top = (topRes.results || []).map((row, idx) => ({
    rank: idx + 1,
    playerId: row.player_id,
    nickname: row.nickname,
    bestTimeSec: Number(row.best_time_sec),
    bestStars: Number(row.best_stars),
    maxCombo: Number(row.max_combo),
    updatedAt: Number(row.updated_at),
  }));

  let myEntry = null;
  if (playerId && PLAYER_ID_RE.test(playerId)) {
    const myRow = await db
      .prepare(
        `SELECT player_id, nickname, best_time_sec, best_stars, max_combo, updated_at
         FROM level_scores
         WHERE level_id = ? AND player_id = ?`
      )
      .bind(levelId, playerId)
      .first();

    if (myRow) {
      const rankRow = await db
        .prepare(
          `SELECT COUNT(*) + 1 AS rk
           FROM level_scores
           WHERE level_id = ?
             AND (
               best_stars > ?
               OR (best_stars = ? AND best_time_sec < ?)
               OR (best_stars = ? AND best_time_sec = ? AND max_combo > ?)
               OR (best_stars = ? AND best_time_sec = ? AND max_combo = ? AND updated_at < ?)
             )`
        )
        .bind(
          levelId,
          myRow.best_stars,
          myRow.best_stars,
          myRow.best_time_sec,
          myRow.best_stars,
          myRow.best_time_sec,
          myRow.max_combo,
          myRow.best_stars,
          myRow.best_time_sec,
          myRow.max_combo,
          myRow.updated_at
        )
        .first();

      myEntry = {
        rank: Number(rankRow?.rk ?? 1),
        playerId: myRow.player_id,
        nickname: myRow.nickname,
        bestTimeSec: Number(myRow.best_time_sec),
        bestStars: Number(myRow.best_stars),
        maxCombo: Number(myRow.max_combo),
        updatedAt: Number(myRow.updated_at),
      };
    }
  }

  return {
    top,
    myEntry,
    totalPlayers: Number(countRow?.cnt ?? top.length),
  };
}

export default {
  async fetch(request, env) {
    const startedAt = Date.now();
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith("/api/")) {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return new Response("Not Found", { status: 404 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204 });
    }

    if (!env.DB) {
      console.log(
        JSON.stringify({
          event: "api_missing_db",
          path: pathname,
          status: 503,
          durationMs: Date.now() - startedAt,
        })
      );
      return jsonResponse({ ok: false, error: "database_unavailable" }, 503);
    }

    try {
      // === Cloud Progress GET ===
      if (pathname === "/api/progress" && request.method === "GET") {
        const queryPid = url.searchParams.get("playerId") || "";
        const hasLocal = url.searchParams.get("hasLocal") === "1";
        const cookieUid = parseCookieUid(request);

        let targetPid = PLAYER_ID_RE.test(queryPid) ? queryPid : "";
        let loaded = targetPid ? await loadPlayerFromD1(env.DB, targetPid) : { found: false, parsedSave: null, scoreRows: [] };

        // If localStorage was wiped (hasLocal=0 & new random playerId not in D1), auto-recover via 1st-party cookie!
        if (!loaded.found && !hasLocal && cookieUid && cookieUid !== targetPid) {
          const cookieLoaded = await loadPlayerFromD1(env.DB, cookieUid);
          if (cookieLoaded.found) {
            targetPid = cookieUid;
            loaded = cookieLoaded;
          }
        } else if (!targetPid && cookieUid) {
          targetPid = cookieUid;
          loaded = await loadPlayerFromD1(env.DB, cookieUid);
        }

        if (!targetPid) {
          return jsonResponse({ ok: false, error: "invalid_player_id" }, 400);
        }

        if (!loaded.found) {
          return jsonResponse(
            {
              ok: true,
              found: false,
              playerId: targetPid,
              syncCode: deriveSyncCode(targetPid),
              saveData: null,
            },
            200,
            { "Set-Cookie": buildSetCookieHeader(request, targetPid) }
          );
        }

        const mergedPack = mergeSaveDataOnServer(loaded.parsedSave, null, loaded.scoreRows, targetPid);
        if (!loaded.saveRow && loaded.scoreRows.length > 0) {
          await upsertPlayerSave(env.DB, targetPid, mergedPack);
        }

        console.log(
          JSON.stringify({
            event: "progress_get",
            recoveredByCookie: targetPid === cookieUid && targetPid !== queryPid,
            clearedCount: mergedPack.clearedCount,
            status: 200,
            durationMs: Date.now() - startedAt,
          })
        );

        return jsonResponse(
          {
            ok: true,
            found: true,
            playerId: targetPid,
            syncCode: mergedPack.syncCode,
            saveData: mergedPack.merged,
          },
          200,
          { "Set-Cookie": buildSetCookieHeader(request, targetPid) }
        );
      }

      // === Cloud Progress POST (Monotonic Save & Sync) ===
      if (pathname === "/api/progress" && request.method === "POST") {
        const parsed = await readBoundedJson(request, MAX_PROGRESS_BODY_BYTES);
        if (parsed.error) {
          return jsonResponse({ ok: false, error: parsed.error }, 400);
        }
        const body = parsed.data;
        const playerId =
          typeof body.playerId === "string"
            ? body.playerId
            : typeof body.saveData?.playerProfile?.playerId === "string"
              ? body.saveData.playerProfile.playerId
              : "";
        if (!PLAYER_ID_RE.test(playerId)) {
          return jsonResponse({ ok: false, error: "invalid_player_id" }, 400);
        }
        const incomingSave = body.saveData && typeof body.saveData === "object" ? body.saveData : null;
        if (!incomingSave) {
          return jsonResponse({ ok: false, error: "invalid_save_data" }, 400);
        }

        const loaded = await loadPlayerFromD1(env.DB, playerId);
        const mergedPack = mergeSaveDataOnServer(
          loaded.parsedSave,
          incomingSave,
          loaded.scoreRows,
          playerId
        );
        await upsertPlayerSave(env.DB, playerId, mergedPack);

        if (mergedPack.nickname && loaded.scoreRows.length > 0) {
          const prevNick = loaded.scoreRows[0]?.nickname;
          if (prevNick && prevNick !== mergedPack.nickname) {
            await env.DB
              .prepare(`UPDATE level_scores SET nickname = ? WHERE player_id = ?`)
              .bind(mergedPack.nickname, playerId)
              .run();
          }
        }

        console.log(
          JSON.stringify({
            event: "progress_post",
            clearedCount: mergedPack.clearedCount,
            totalStars: mergedPack.totalStars,
            hasSnapshot: Boolean(mergedPack.merged.activeSnapshot),
            status: 200,
            durationMs: Date.now() - startedAt,
          })
        );

        return jsonResponse(
          {
            ok: true,
            playerId,
            syncCode: mergedPack.syncCode,
            saveData: mergedPack.merged,
          },
          200,
          { "Set-Cookie": buildSetCookieHeader(request, playerId) }
        );
      }

      // === Cloud Progress Recovery by Sync Code or Nickname ===
      if (pathname === "/api/progress/recover" && request.method === "POST") {
        const parsed = await readBoundedJson(request, MAX_NICK_BODY_BYTES);
        if (parsed.error) {
          return jsonResponse({ ok: false, error: parsed.error }, 400);
        }
        const rawQuery = typeof parsed.data.query === "string" ? parsed.data.query.trim() : "";
        if (!rawQuery || rawQuery.length > 32) {
          return jsonResponse({ ok: false, error: "invalid_query" }, 400);
        }

        const upperCode = rawQuery.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
        const cleanNick = sanitizeNickname(rawQuery, "");

        let matchedPid = "";
        if (upperCode.length === 6) {
          const byCode = await env.DB
            .prepare(`SELECT player_id FROM player_saves WHERE sync_code = ? LIMIT 1`)
            .bind(upperCode)
            .first();
          if (byCode?.player_id) matchedPid = byCode.player_id;
        }

        if (!matchedPid && cleanNick) {
          const bySaveNick = await env.DB
            .prepare(
              `SELECT player_id
               FROM player_saves
               WHERE nickname = ?
               ORDER BY cleared_count DESC, total_stars DESC, updated_at DESC
               LIMIT 1`
            )
            .bind(cleanNick)
            .first();
          if (bySaveNick?.player_id) matchedPid = bySaveNick.player_id;
        }

        if (!matchedPid && cleanNick) {
          const byScoreNick = await env.DB
            .prepare(
              `SELECT player_id, COUNT(*) AS cnt, MAX(updated_at) AS last_at
               FROM level_scores
               WHERE nickname = ?
               GROUP BY player_id
               ORDER BY cnt DESC, last_at DESC
               LIMIT 1`
            )
            .bind(cleanNick)
            .first();
          if (byScoreNick?.player_id) matchedPid = byScoreNick.player_id;
        }

        if (!matchedPid) {
          return jsonResponse({ ok: false, error: "not_found" }, 404);
        }

        const loaded = await loadPlayerFromD1(env.DB, matchedPid);
        const mergedPack = mergeSaveDataOnServer(
          loaded.parsedSave,
          null,
          loaded.scoreRows,
          matchedPid
        );
        await upsertPlayerSave(env.DB, matchedPid, mergedPack);

        console.log(
          JSON.stringify({
            event: "progress_recover",
            clearedCount: mergedPack.clearedCount,
            status: 200,
            durationMs: Date.now() - startedAt,
          })
        );

        return jsonResponse(
          {
            ok: true,
            playerId: matchedPid,
            syncCode: mergedPack.syncCode,
            saveData: mergedPack.merged,
          },
          200,
          { "Set-Cookie": buildSetCookieHeader(request, matchedPid) }
        );
      }

      // === Per-Level Leaderboard GET ===
      if (pathname === "/api/leaderboard" && request.method === "GET") {
        const levelId = url.searchParams.get("levelId") || "";
        if (!LEVEL_ID_RE.test(levelId)) {
          return jsonResponse({ ok: false, error: "invalid_level_id" }, 400);
        }
        const playerId = url.searchParams.get("playerId") || "";
        const rawLimit = Number(url.searchParams.get("limit") || "20");
        const limit = Number.isFinite(rawLimit)
          ? Math.max(1, Math.min(50, Math.floor(rawLimit)))
          : 20;

        const snapshot = await queryLeaderboardSnapshot(env.DB, levelId, playerId, limit);
        console.log(
          JSON.stringify({
            event: "leaderboard_get",
            levelId,
            totalPlayers: snapshot.totalPlayers,
            status: 200,
            durationMs: Date.now() - startedAt,
          })
        );
        return jsonResponse({
          ok: true,
          source: "online",
          levelId,
          ...snapshot,
        });
      }

      // === Per-Level Leaderboard POST ===
      if (pathname === "/api/leaderboard" && request.method === "POST") {
        const parsed = await readBoundedJson(request, MAX_SCORE_BODY_BYTES);
        if (parsed.error) {
          return jsonResponse({ ok: false, error: parsed.error }, 400);
        }
        const body = parsed.data;
        const levelId = typeof body.levelId === "string" ? body.levelId : "";
        const playerId = typeof body.playerId === "string" ? body.playerId : "";
        const nickname = sanitizeNickname(body.nickname);
        const timeSec = Math.round(Number(body.timeSec));
        const stars = Math.round(Number(body.stars));
        const maxCombo = Math.round(Number(body.maxCombo ?? 1));

        if (!LEVEL_ID_RE.test(levelId)) {
          return jsonResponse({ ok: false, error: "invalid_level_id" }, 400);
        }
        if (!PLAYER_ID_RE.test(playerId)) {
          return jsonResponse({ ok: false, error: "invalid_player_id" }, 400);
        }
        if (!Number.isFinite(timeSec) || timeSec < 3 || timeSec > 86400) {
          return jsonResponse({ ok: false, error: "invalid_time_sec" }, 400);
        }
        if (stars !== 1 && stars !== 2 && stars !== 3) {
          return jsonResponse({ ok: false, error: "invalid_stars" }, 400);
        }
        if (!Number.isFinite(maxCombo) || maxCombo < 1 || maxCombo > 999) {
          return jsonResponse({ ok: false, error: "invalid_max_combo" }, 400);
        }

        const now = Date.now();
        const existing = await env.DB
          .prepare(
            `SELECT nickname, best_time_sec, best_stars, max_combo
             FROM level_scores
             WHERE level_id = ? AND player_id = ?`
          )
          .bind(levelId, playerId)
          .first();

        let isNewRecord = false;
        if (!existing) {
          await env.DB
            .prepare(
              `INSERT INTO level_scores
                (level_id, player_id, nickname, best_time_sec, best_stars, max_combo, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(levelId, playerId, nickname, timeSec, stars, maxCombo, now)
            .run();
          isNewRecord = true;
        } else if (isBetterScore({ stars, timeSec, maxCombo }, existing)) {
          await env.DB
            .prepare(
              `UPDATE level_scores
               SET nickname = ?, best_time_sec = ?, best_stars = ?, max_combo = ?, updated_at = ?
               WHERE level_id = ? AND player_id = ?`
            )
            .bind(nickname, timeSec, stars, maxCombo, now, levelId, playerId)
            .run();
          isNewRecord = true;
        } else if (existing.nickname !== nickname) {
          await env.DB
            .prepare(`UPDATE level_scores SET nickname = ? WHERE player_id = ?`)
            .bind(nickname, playerId)
            .run();
        }

        const snapshot = await queryLeaderboardSnapshot(env.DB, levelId, playerId, 20);
        console.log(
          JSON.stringify({
            event: "leaderboard_post",
            levelId,
            stars,
            timeSec,
            isNewRecord,
            myRank: snapshot.myEntry?.rank ?? null,
            status: 200,
            durationMs: Date.now() - startedAt,
          })
        );
        return jsonResponse(
          {
            ok: true,
            source: "online",
            levelId,
            isNewRecord,
            ...snapshot,
          },
          200,
          { "Set-Cookie": buildSetCookieHeader(request, playerId) }
        );
      }

      // === Nickname Update ===
      if (pathname === "/api/leaderboard/nickname" && request.method === "POST") {
        const parsed = await readBoundedJson(request, MAX_NICK_BODY_BYTES);
        if (parsed.error) {
          return jsonResponse({ ok: false, error: parsed.error }, 400);
        }
        const body = parsed.data;
        const playerId = typeof body.playerId === "string" ? body.playerId : "";
        if (!PLAYER_ID_RE.test(playerId)) {
          return jsonResponse({ ok: false, error: "invalid_player_id" }, 400);
        }
        const nickname = sanitizeNickname(body.nickname);
        await env.DB
          .prepare(`UPDATE level_scores SET nickname = ? WHERE player_id = ?`)
          .bind(nickname, playerId)
          .run();
        await env.DB
          .prepare(`UPDATE player_saves SET nickname = ? WHERE player_id = ?`)
          .bind(nickname, playerId)
          .run();

        console.log(
          JSON.stringify({
            event: "leaderboard_nickname_update",
            status: 200,
            durationMs: Date.now() - startedAt,
          })
        );
        return jsonResponse(
          { ok: true, nickname },
          200,
          { "Set-Cookie": buildSetCookieHeader(request, playerId) }
        );
      }

      return jsonResponse({ ok: false, error: "not_found" }, 404);
    } catch (err) {
      console.log(
        JSON.stringify({
          event: "api_error",
          path: pathname,
          message: err instanceof Error ? err.message : String(err),
          status: 500,
          durationMs: Date.now() - startedAt,
        })
      );
      return jsonResponse({ ok: false, error: "internal_error" }, 500);
    }
  },
};
