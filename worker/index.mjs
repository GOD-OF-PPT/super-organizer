/**
 * Super Organizer H5 — Cloudflare Worker API for Per-Level Global Leaderboard (D1)
 * Serves /api/leaderboard* via D1 binding (env.DB) and falls back to Static Assets (env.ASSETS).
 */

const LEVEL_ID_RE = /^level_(0[1-9]|[12][0-9]|3[0-6])$/;
const PLAYER_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const MAX_SCORE_BODY_BYTES = 4096;
const MAX_NICK_BODY_BYTES = 1024;

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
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
          event: "leaderboard_missing_db",
          path: pathname,
          status: 503,
          durationMs: Date.now() - startedAt,
        })
      );
      return jsonResponse({ ok: false, error: "database_unavailable" }, 503);
    }

    try {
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
        return jsonResponse({
          ok: true,
          source: "online",
          levelId,
          isNewRecord,
          ...snapshot,
        });
      }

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

        console.log(
          JSON.stringify({
            event: "leaderboard_nickname_update",
            status: 200,
            durationMs: Date.now() - startedAt,
          })
        );
        return jsonResponse({ ok: true, nickname });
      }

      return jsonResponse({ ok: false, error: "not_found" }, 404);
    } catch (err) {
      console.log(
        JSON.stringify({
          event: "leaderboard_error",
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
