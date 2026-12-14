import {
  formatClearTime,
  type LeaderboardData,
  type LeaderboardService,
} from "../core/leaderboard.ts";
import type { StorageManager } from "../core/storage.ts";
import type { ChapterNumber, LevelData, SceneId } from "../core/types.ts";

export interface LevelProgressSummary {
  pickedItems: number;
  remainingItems: number;
  totalItems: number;
  elapsedSec: number;
}

export interface OverlayCallbacks {
  onSelectLevel: (levelId: string) => void;
  onResumeSnapshot: () => void;
  onDiscardSnapshot: () => void;
  onRestartLevel: () => void;
  onBackHome: () => void;
  onNextLevel: () => void;
  onRevive: () => void;
  onCompareChange: (ratio: number) => void;
  onSettingsChanged: () => void;
  onCloseSettings?: () => void;
  onOpenEditor: () => void;
  onSafeReload?: () => Promise<void>;
  getLevelProgress?: () => LevelProgressSummary | null;
}

const SCENE_CHAPTERS: Array<{ sceneId: SceneId; name: string }> = [
  { sceneId: "living_room", name: "温馨客厅" },
  { sceneId: "rooftop_balcony", name: "顶楼阳台" },
  { sceneId: "school_canteen", name: "学校食堂" },
  { sceneId: "office_zone", name: "办公区" },
  { sceneId: "cinema", name: "电影院" },
  { sceneId: "poolside", name: "泳池边" },
];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export class UIOverlays {
  private readonly root: HTMLElement;
  private readonly storage: StorageManager;
  private readonly leaderboard: LeaderboardService;
  private readonly levels: LevelData[];
  private readonly cb: OverlayCallbacks;

  private tutorialEl: HTMLElement | null = null;
  private toastEl: HTMLElement | null = null;
  private toastTimer = 0;

  constructor(
    mount: HTMLElement,
    storage: StorageManager,
    leaderboard: LeaderboardService,
    levels: LevelData[],
    callbacks: OverlayCallbacks
  ) {
    this.root = mount;
    this.storage = storage;
    this.leaderboard = leaderboard;
    this.levels = levels;
    this.cb = callbacks;
  }

  public clearModals(): void {
    this.root.innerHTML = "";
    this.tutorialEl = null;
  }

  public showLoading(text = "正在整理房间资源..."): void {
    this.root.innerHTML = `
      <div class="overlay-screen home-bg loading-screen">
        <div class="loading-card">
          <img class="logo-img" src="./assets/atlases/atlas_common_ui_vfx.webp" style="display:none" />
          <div class="loading-title">超级整理师</div>
          <div class="loading-sub">${escapeHtml(text)}</div>
          <div class="loading-bar"><div class="loading-bar-fill"></div></div>
        </div>
      </div>
    `;
  }

  public showHome(activeChapterTab: ChapterNumber = 1): void {
    const save = this.storage.getData();
    const totalStars = Object.values(save.levelRecords).reduce((s, r) => s + r.bestStars, 0);
    const clearedCount = Object.values(save.levelRecords).filter((r) => r.cleared).length;
    const maxStars = this.levels.length * 3;
    const snap = save.activeSnapshot;
    const snapLevel = snap ? this.levels.find((l) => l.levelId === snap.levelId) : null;
    const snapPicked =
      snap && snapLevel
        ? Math.max(0, snapLevel.items.length - snap.remainingSceneItemIds.length)
        : 0;

    const chapterLevels = this.levels.filter((l) => l.chapter === activeChapterTab);
    const chapterTitles: Record<ChapterNumber, string> = {
      1: "初识整理",
      2: "进阶混排",
      3: "大师挑战",
      4: "深度寻物",
      5: "极限收纳",
      6: "传奇宗师",
    };

    const cardsHtml = chapterLevels
      .map((lv) => {
        const rec = save.levelRecords[lv.levelId];
        const cleared = rec?.cleared ?? false;
        const stars = rec?.bestStars ?? 0;
        const bestTimeBadge =
          cleared && rec?.bestTimeSec != null
            ? `<span class="card-best-time">⏱ ${formatClearTime(rec.bestTimeSec)}</span>`
            : "";
        const bgUrl = `./assets/backgrounds/bg_${lv.sceneId}_${cleared ? "clean" : "base"}.webp`;
        const starsHtml = [1, 2, 3]
          .map((n) => `<span class="star-dot ${n <= stars ? "lit" : ""}">★</span>`)
          .join("");
        return `
          <div class="chapter-card" role="button" tabindex="0" data-level-id="${lv.levelId}">
            <div class="card-thumb" style="background-image:url('${bgUrl}')">
              <span class="card-badge">Lv.${lv.levelNumber}</span>
              ${cleared ? '<span class="card-cleared-pill">已整洁</span>' : ""}
            </div>
            <div class="card-meta">
              <div class="card-title">${escapeHtml(lv.sceneName)} · ${escapeHtml(lv.title)}</div>
              <div class="card-sub">${lv.items.length} 件物品 · ${lv.boxQueue.length} 个收纳箱</div>
              <div class="card-bottom-row">
                <div class="card-stars-group">
                  <div class="card-stars">${starsHtml}</div>
                  ${bestTimeBadge}
                </div>
                <button
                  type="button"
                  class="card-rank-btn"
                  data-rank-level-id="${lv.levelId}"
                  aria-label="查看第${lv.levelNumber}关排行榜"
                >🏆 榜单</button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    const resumeHtml =
      snap && snapLevel
        ? `
        <div class="resume-banner">
          <div class="resume-info">
            <div class="resume-title">上次未完成：Lv.${snapLevel.levelNumber} ${escapeHtml(snapLevel.sceneName)}</div>
            <div class="resume-sub">剩余 ${snap.remainingSceneItemIds.length} 件物品 · 已保存实时进度</div>
          </div>
          <div class="resume-actions">
            <button type="button" class="btn-primary btn-sm" id="btn-resume-snap">继续整理</button>
            <button type="button" class="btn-danger-outline btn-sm" id="btn-discard-snap">放弃</button>
          </div>
        </div>
      `
        : "";

    this.root.innerHTML = `
      <div class="overlay-screen home-bg">
        <div class="home-header">
          <div class="coin-pill">📦 ${clearedCount}/${this.levels.length}</div>
          <div class="star-pill">★ ${totalStars}/${maxStars}</div>
          <div class="home-header-actions">
            <button
              type="button"
              class="icon-pill-btn bgm-pill-btn ${save.settings.bgmEnabled ? "on" : "off"}"
              id="btn-home-bgm"
              aria-label="${save.settings.bgmEnabled ? "关闭背景音乐" : "开启背景音乐"}"
              title="${save.settings.bgmEnabled ? "背景音乐已开启" : "背景音乐已关闭"}"
            >${save.settings.bgmEnabled ? "🎵" : "🔇"}</button>
            <button type="button" class="icon-pill-btn cloud-pill-btn" id="btn-home-cloud">☁️ 云存档</button>
            <button type="button" class="icon-pill-btn" id="btn-home-leaderboard">🏆 榜单</button>
          </div>
        </div>

        <div class="home-hero">
          <div class="game-logo-text">超级整理师</div>
          <div class="game-logo-sub">2.5D 微缩房间 · 指尖收纳解压 H5</div>
        </div>

        ${resumeHtml}

        <div class="chapter-tabs">
          ${([1, 2, 3, 4, 5, 6] as const)
            .map(
              (ch) => `
              <button type="button" class="chapter-tab ${ch === activeChapterTab ? "active" : ""}" data-chapter="${ch}">
                第 ${ch} 章 · ${chapterTitles[ch]}
              </button>
            `
            )
            .join("")}
        </div>

        <div class="chapter-grid">${cardsHtml}</div>

        <div class="home-footer-note">
          💡 单指左右滑动探索全景房间 · 双指捏合缩放细节 ｜ ${SCENE_CHAPTERS.length} 大微缩场景全收录
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>(".chapter-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ch = Number(btn.dataset.chapter) as ChapterNumber;
        this.showHome(ch);
      });
    });

    const bgmBtn = this.root.querySelector<HTMLButtonElement>("#btn-home-bgm");
    bgmBtn?.addEventListener("click", () => {
      const s = this.storage.getData().settings;
      s.bgmEnabled = !s.bgmEnabled;
      s.bgmInitialized = true;
      this.storage.save();
      this.cb.onSettingsChanged();
      bgmBtn.textContent = s.bgmEnabled ? "🎵" : "🔇";
      bgmBtn.classList.toggle("on", s.bgmEnabled);
      bgmBtn.classList.toggle("off", !s.bgmEnabled);
      bgmBtn.setAttribute("aria-label", s.bgmEnabled ? "关闭背景音乐" : "开启背景音乐");
      this.showToast(s.bgmEnabled ? "🎵 背景音乐已开启" : "🔇 背景音乐已关闭");
    });

    this.root.querySelector("#btn-home-cloud")?.addEventListener("click", () => {
      this.showCloudSyncModal(activeChapterTab);
    });

    this.root.querySelector("#btn-home-leaderboard")?.addEventListener("click", () => {
      const targetLevel =
        (snapLevel && snapLevel.chapter === activeChapterTab ? snapLevel : null) ??
        chapterLevels.find((l) => save.levelRecords[l.levelId]?.cleared) ??
        chapterLevels[0] ??
        this.levels[0];
      if (targetLevel) {
        this.showLeaderboardModal(targetLevel, { allowStartChallenge: true });
      }
    });

    this.root.querySelectorAll<HTMLButtonElement>(".card-rank-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const lid = btn.dataset.rankLevelId;
        const lv = this.levels.find((l) => l.levelId === lid);
        if (lv) {
          this.showLeaderboardModal(lv, { allowStartChallenge: true });
        }
      });
    });

    const handleCardSelect = (lid: string) => {
      const targetLv = this.levels.find((l) => l.levelId === lid);
      if (!targetLv) return;

      // Protect any active mid-level progress from being silently overwritten by a home card tap
      if (snap && snapLevel && snapPicked > 0) {
        if (lid === snap.levelId) {
          this.showRestartConfirmModal({
            title: "检测到本关有未完成进度",
            progressText: `Lv.${snapLevel.levelNumber} ${snapLevel.sceneName} · 已整理 ${snapPicked} / ${snapLevel.items.length} 件物品（耗时 ${formatClearTime(snap.elapsedSec)}）`,
            warningText: "建议继续上次进度；如果选择重新开始，将清空已保存的本局进度。",
            cancelText: "继续上次整理进度",
            confirmText: "清空进度并重新开始",
            onCancel: () => this.cb.onResumeSnapshot(),
            onConfirm: () => this.cb.onSelectLevel(lid),
          });
          return;
        }

        this.showRestartConfirmModal({
          title: `开启 Lv.${targetLv.levelNumber} 将覆盖未完成进度`,
          progressText: `当前 Lv.${snapLevel.levelNumber} ${snapLevel.sceneName} 已整理 ${snapPicked} / ${snapLevel.items.length} 件物品（剩余 ${snap.remainingSceneItemIds.length} 件）`,
          warningText: "每台设备仅保留 1 份进行中存档，开启新关卡后旧进度将被清空。",
          cancelText: `保留 Lv.${snapLevel.levelNumber} 进度`,
          confirmText: `覆盖进度并进入 Lv.${targetLv.levelNumber}`,
          onConfirm: () => this.cb.onSelectLevel(lid),
        });
        return;
      }

      this.cb.onSelectLevel(lid);
    };

    this.root.querySelectorAll<HTMLElement>(".chapter-card").forEach((card) => {
      card.addEventListener("click", () => {
        const lid = card.dataset.levelId;
        if (lid) handleCardSelect(lid);
      });
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          const lid = card.dataset.levelId;
          if (lid) handleCardSelect(lid);
        }
      });
    });

    this.root.querySelector("#btn-resume-snap")?.addEventListener("click", () => {
      this.cb.onResumeSnapshot();
    });

    this.root.querySelector("#btn-discard-snap")?.addEventListener("click", () => {
      if (!snap || !snapLevel) return;
      this.showRestartConfirmModal({
        title: "确认放弃未完成进度？",
        progressText: `Lv.${snapLevel.levelNumber} ${snapLevel.sceneName} · 已整理 ${snapPicked} / ${snapLevel.items.length} 件物品（耗时 ${formatClearTime(snap.elapsedSec)}）`,
        warningText: "放弃后本局实时存档将被永久清空，无法恢复。",
        cancelText: "保留进度（取消）",
        confirmText: "确认放弃进度",
        onConfirm: () => {
          this.cb.onDiscardSnapshot();
          this.showHome(activeChapterTab);
        },
      });
    });
  }

  public showTutorialHint(text: string): void {
    if (!this.tutorialEl) {
      this.tutorialEl = document.createElement("div");
      this.tutorialEl.className = "tutorial-banner";
      this.root.appendChild(this.tutorialEl);
    }
    this.tutorialEl.textContent = text;
    this.tutorialEl.classList.add("show");
  }

  public hideTutorialHint(): void {
    if (this.tutorialEl) {
      this.tutorialEl.classList.remove("show");
    }
  }

  public showToast(msg: string): void {
    if (!this.toastEl) {
      this.toastEl = document.createElement("div");
      this.toastEl.className = "toast-pill";
      document.body.appendChild(this.toastEl);
    }
    this.toastEl.textContent = msg;
    this.toastEl.classList.add("visible");
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl?.classList.remove("visible");
    }, 2000);
  }

  public showLeaderboardModal(
    initialLevel: LevelData,
    opts?: { allowStartChallenge?: boolean }
  ): void {
    let currentIdx = Math.max(
      0,
      this.levels.findIndex((l) => l.levelId === initialLevel.levelId)
    );
    let requestSeq = 0;

    const modal = document.createElement("div");
    modal.className = "modal-backdrop lb-backdrop";
    modal.innerHTML = `
      <div class="modal-card lb-modal-card">
        <div class="lb-header-row">
          <button type="button" class="lb-nav-btn" id="btn-lb-prev" aria-label="上一关">◀</button>
          <div class="lb-title-box">
            <div class="lb-title" id="lb-title-text"></div>
            <div class="lb-subtitle" id="lb-subtitle-text"></div>
          </div>
          <button type="button" class="lb-nav-btn" id="btn-lb-next" aria-label="下一关">▶</button>
          <button type="button" class="lb-close-btn" id="btn-lb-close" aria-label="关闭排行榜">✕</button>
        </div>

        <div class="lb-profile-bar" id="lb-profile-bar"></div>

        <div class="lb-meta-row">
          <span class="lb-source-badge" id="lb-source-badge">同步中...</span>
          <span class="lb-count-text" id="lb-count-text"></span>
        </div>

        <div class="lb-list" id="lb-list">
          <div class="lb-loading">🏆 正在加载本关排行榜...</div>
        </div>

        <div class="lb-my-bar" id="lb-my-bar"></div>
      </div>
    `;
    this.root.appendChild(modal);

    const prevBtn = modal.querySelector<HTMLButtonElement>("#btn-lb-prev")!;
    const nextBtn = modal.querySelector<HTMLButtonElement>("#btn-lb-next")!;
    const closeBtn = modal.querySelector<HTMLButtonElement>("#btn-lb-close")!;
    const titleEl = modal.querySelector<HTMLElement>("#lb-title-text")!;
    const subEl = modal.querySelector<HTMLElement>("#lb-subtitle-text")!;
    const profileBarEl = modal.querySelector<HTMLElement>("#lb-profile-bar")!;
    const sourceBadgeEl = modal.querySelector<HTMLElement>("#lb-source-badge")!;
    const countTextEl = modal.querySelector<HTMLElement>("#lb-count-text")!;
    const listEl = modal.querySelector<HTMLElement>("#lb-list")!;
    const myBarEl = modal.querySelector<HTMLElement>("#lb-my-bar")!;

    let editingNick = false;
    let lastLoadedData: LeaderboardData | null = null;

    const closeModal = () => {
      requestSeq += 1;
      modal.remove();
    };

    const renderStarsInline = (stars: number): string =>
      [1, 2, 3]
        .map((n) => `<span class="lb-star ${n <= stars ? "lit" : ""}">★</span>`)
        .join("");

    const renderProfileBar = () => {
      const nick = this.storage.getData().playerProfile.nickname;
      const syncCode = this.storage.getSyncCode();
      if (!editingNick) {
        profileBarEl.innerHTML = `
          <div class="lb-nick-display">
            <span>昵称：<strong>${escapeHtml(nick)}</strong> <span class="lb-code-pill">码 ${escapeHtml(syncCode)}</span></span>
            <button type="button" class="btn-ghost btn-xs" id="btn-lb-edit-nick">✏️ 改名</button>
          </div>
        `;
        profileBarEl.querySelector("#btn-lb-edit-nick")?.addEventListener("click", () => {
          editingNick = true;
          renderProfileBar();
        });
      } else {
        profileBarEl.innerHTML = `
          <div class="lb-nick-editor">
            <input
              type="text"
              class="lb-nick-input"
              id="input-lb-nick"
              maxlength="12"
              placeholder="输入昵称（最多12字）"
              value="${escapeHtml(nick)}"
            />
            <button type="button" class="btn-primary btn-xs" id="btn-lb-save-nick">保存</button>
            <button type="button" class="btn-ghost btn-xs" id="btn-lb-cancel-nick">取消</button>
          </div>
        `;
        const input = profileBarEl.querySelector<HTMLInputElement>("#input-lb-nick")!;
        input.focus();
        input.select();

        const commitNickname = async () => {
          const nextNick = this.storage.setPlayerNickname(input.value);
          editingNick = false;
          renderProfileBar();
          await this.leaderboard.updateNickname(this.storage.getData(), nextNick);
          this.showToast(`昵称已更新为「${nextNick}」`);
          void loadCurrentLevel();
        };

        profileBarEl.querySelector("#btn-lb-save-nick")?.addEventListener("click", () => {
          void commitNickname();
        });
        profileBarEl.querySelector("#btn-lb-cancel-nick")?.addEventListener("click", () => {
          editingNick = false;
          renderProfileBar();
        });
        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void commitNickname();
          } else if (e.key === "Escape") {
            editingNick = false;
            renderProfileBar();
          }
        });
      }
    };

    const renderBoardData = (lv: LevelData, data: LeaderboardData) => {
      lastLoadedData = data;
      const myId = this.storage.getData().playerProfile.playerId;

      sourceBadgeEl.textContent =
        data.source === "online" ? "🌐 实时全服榜" : "📱 本地榜（离线）";
      sourceBadgeEl.className = `lb-source-badge ${data.source}`;
      countTextEl.textContent = `共 ${data.totalPlayers} 位整理师上榜`;

      if (data.top.length === 0) {
        listEl.innerHTML = `<div class="lb-empty">暂无玩家上榜，通关即可拿下本关首通第 1 名！</div>`;
      } else {
        listEl.innerHTML = data.top
          .map((row) => {
            const isMe = row.playerId === myId;
            const medal =
              row.rank === 1
                ? "🥇"
                : row.rank === 2
                  ? "🥈"
                  : row.rank === 3
                    ? "🥉"
                    : `#${row.rank}`;
            const rankCls = row.rank <= 3 ? `top-${row.rank}` : "";
            return `
              <div class="lb-row ${isMe ? "is-me" : ""} ${rankCls}">
                <div class="lb-rank-col">${medal}</div>
                <div class="lb-name-col">
                  <span class="lb-player-name">${escapeHtml(row.nickname)}</span>
                  ${isMe ? '<span class="lb-me-tag">我</span>' : ""}
                </div>
                <div class="lb-stars-col">${renderStarsInline(row.bestStars)}</div>
                <div class="lb-time-col">
                  <span class="lb-time-val">${formatClearTime(row.bestTimeSec)}</span>
                  <span class="lb-combo-val">×${Math.max(1, row.maxCombo)}</span>
                </div>
              </div>
            `;
          })
          .join("");
      }

      if (data.myEntry) {
        myBarEl.innerHTML = `
          <div class="lb-my-summary">
            <span class="lb-my-rank">我的最佳：第 <strong>${data.myEntry.rank}</strong> 名</span>
            <span class="lb-my-metrics">
              ${renderStarsInline(data.myEntry.bestStars)}
              <strong>${formatClearTime(data.myEntry.bestTimeSec)}</strong>
            </span>
          </div>
          ${
            opts?.allowStartChallenge
              ? `<button type="button" class="btn-primary btn-xs" id="btn-lb-challenge">刷新纪录</button>`
              : ""
          }
        `;
      } else {
        myBarEl.innerHTML = `
          <div class="lb-my-summary muted">暂未通关第 ${lv.levelNumber} 关，通关即可上榜！</div>
          ${
            opts?.allowStartChallenge
              ? `<button type="button" class="btn-primary btn-xs" id="btn-lb-challenge">立即挑战</button>`
              : ""
          }
        `;
      }

      myBarEl.querySelector("#btn-lb-challenge")?.addEventListener("click", () => {
        closeModal();
        this.cb.onSelectLevel(lv.levelId);
      });
    };

    const loadCurrentLevel = async () => {
      const lv = this.levels[currentIdx];
      if (!lv) return;
      const seq = ++requestSeq;

      prevBtn.disabled = currentIdx <= 0;
      nextBtn.disabled = currentIdx >= this.levels.length - 1;
      titleEl.textContent = `🏆 第 ${lv.levelNumber} 关排行榜`;
      subEl.textContent = `${lv.sceneName} · ${lv.title} ｜ 三星 ≤ ${formatClearTime(lv.threeStarTimeSec)}`;
      sourceBadgeEl.textContent = "同步中...";
      sourceBadgeEl.className = "lb-source-badge";
      countTextEl.textContent = "";
      listEl.innerHTML = `<div class="lb-loading">🏆 正在加载第 ${lv.levelNumber} 关榜单...</div>`;
      myBarEl.innerHTML = `<div class="lb-my-summary muted">正在查询你的最佳成绩...</div>`;

      const data = await this.leaderboard.fetchLeaderboard(lv, this.storage.getData(), 20);
      if (seq !== requestSeq || !modal.isConnected) return;
      renderBoardData(lv, data);
    };

    prevBtn.addEventListener("click", () => {
      if (currentIdx > 0) {
        currentIdx -= 1;
        void loadCurrentLevel();
      }
    });
    nextBtn.addEventListener("click", () => {
      if (currentIdx < this.levels.length - 1) {
        currentIdx += 1;
        void loadCurrentLevel();
      }
    });
    closeBtn.addEventListener("click", closeModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        closeModal();
      }
    });

    // Keep unused reference cleanly acknowledged
    void lastLoadedData;
    renderProfileBar();
    void loadCurrentLevel();
  }

  public showCloudSyncModal(activeChapterTab: ChapterNumber = 1): void {
    const save = this.storage.getData();
    const syncCode = this.storage.getSyncCode();
    const clearedCount = Object.values(save.levelRecords).filter((r) => r.cleared).length;
    const totalStars = Object.values(save.levelRecords).reduce((s, r) => s + r.bestStars, 0);
    const cloudState = this.storage.getCloudSyncState();
    const statusText =
      cloudState === "synced"
        ? "✅ 已开启实时云同步（发版 / 清缓存不丢档）"
        : cloudState === "syncing"
          ? "☁️ 正在同步云端存档..."
          : "📱 本地多重备份（IndexedDB + Cookie，联网自动同步）";

    const modal = document.createElement("div");
    modal.className = "modal-backdrop cloud-backdrop";
    modal.innerHTML = `
      <div class="modal-card cloud-modal-card">
        <div class="lb-header-row">
          <div class="lb-title-box" style="text-align:left">
            <div class="lb-title">☁️ 云存档与跨端找回</div>
            <div class="lb-subtitle">发版自动保留进度 · 换浏览器 / 重装 PWA 一键找回</div>
          </div>
          <button type="button" class="lb-close-btn" id="btn-cloud-close" aria-label="关闭">✕</button>
        </div>

        <div class="cloud-info-card">
          <div class="cloud-info-row">
            <span>当前昵称</span>
            <strong>${escapeHtml(save.playerProfile.nickname)}</strong>
          </div>
          <div class="cloud-info-row">
            <span>专属云同步码</span>
            <span class="cloud-code-group">
              <strong class="cloud-sync-code" id="cloud-sync-code-val">${escapeHtml(syncCode)}</strong>
              <button type="button" class="btn-ghost btn-xs" id="btn-copy-sync-code">复制</button>
            </span>
          </div>
          <div class="cloud-info-row">
            <span>当前进度</span>
            <strong>已整洁 ${clearedCount} / ${this.levels.length} 关 · ★ ${totalStars}</strong>
          </div>
          <div class="cloud-status-pill ${cloudState}">${statusText}</div>
        </div>

        <div class="cloud-recover-box">
          <div class="cloud-recover-title">🔍 找回历史进度（重装 PWA / 换设备）</div>
          <div class="cloud-recover-row">
            <input
              type="text"
              class="lb-nick-input"
              id="input-recover-query"
              maxlength="16"
              placeholder="输入昵称（如：高登）或 6 位同步码"
            />
            <button type="button" class="btn-primary btn-sm" id="btn-recover-submit">找回</button>
          </div>
          <div class="cloud-recover-hint" id="cloud-recover-feedback">
            支持通过曾设置的昵称或 6 位同步码拉取云端存档，并与本地进度安全合并。
          </div>
        </div>

        <div class="modal-actions-col">
          <button type="button" class="btn-secondary" id="btn-cloud-sync-now">☁️ 立即备份当前进度到云端</button>
          <button type="button" class="btn-ghost" id="btn-cloud-safe-reload">🔄 检查新版本（保留进度刷新）</button>
        </div>
      </div>
    `;
    this.root.appendChild(modal);

    const closeModal = () => modal.remove();
    modal.querySelector("#btn-cloud-close")?.addEventListener("click", closeModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });

    modal.querySelector("#btn-copy-sync-code")?.addEventListener("click", () => {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard
          .writeText(syncCode)
          .then(() => this.showToast(`同步码 ${syncCode} 已复制`))
          .catch(() => this.showToast(`你的同步码：${syncCode}`));
      } else {
        this.showToast(`你的同步码：${syncCode}`);
      }
    });

    const inputEl = modal.querySelector<HTMLInputElement>("#input-recover-query")!;
    const submitBtn = modal.querySelector<HTMLButtonElement>("#btn-recover-submit")!;
    const feedbackEl = modal.querySelector<HTMLElement>("#cloud-recover-feedback")!;

    const runRecover = async () => {
      const q = inputEl.value.trim();
      if (!q) {
        feedbackEl.textContent = "请先输入昵称或 6 位同步码";
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = "查询中...";
      const res = await this.storage.recoverFromCloud(q);
      submitBtn.disabled = false;
      submitBtn.textContent = "找回";
      feedbackEl.textContent = res.message;
      if (res.ok) {
        this.showToast(res.message);
        closeModal();
        this.showHome(activeChapterTab);
      }
    };

    submitBtn.addEventListener("click", () => void runRecover());
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        void runRecover();
      }
    });

    const syncNowBtn = modal.querySelector<HTMLButtonElement>("#btn-cloud-sync-now")!;
    syncNowBtn.addEventListener("click", async () => {
      syncNowBtn.disabled = true;
      syncNowBtn.textContent = "☁️ 正在备份...";
      const ok = await this.storage.syncToCloudNow(false);
      syncNowBtn.disabled = false;
      syncNowBtn.textContent = "☁️ 立即备份当前进度到云端";
      this.showToast(ok ? "☁️ 当前进度已安全备份到云端！" : "当前为离线状态，已保存在本地多重存档中");
    });

    const reloadBtn = modal.querySelector<HTMLButtonElement>("#btn-cloud-safe-reload")!;
    reloadBtn.addEventListener("click", async () => {
      reloadBtn.disabled = true;
      reloadBtn.textContent = "🔄 正在同步并检查更新...";
      if (this.cb.onSafeReload) {
        await this.cb.onSafeReload();
      } else {
        await this.storage.syncToCloudNow(true);
        window.location.reload();
      }
    });
  }

  private showRestartConfirmModal(opts: {
    title: string;
    progressText: string;
    warningText: string;
    cancelText: string;
    confirmText: string;
    lockMs?: number;
    onCancel?: () => void;
    onConfirm: () => void;
  }): void {
    const lockMs = opts.lockMs ?? 800;
    const modal = document.createElement("div");
    modal.className = "modal-backdrop confirm-backdrop";
    modal.innerHTML = `
      <div class="modal-card confirm-card" role="alertdialog" aria-modal="true">
        <div class="confirm-badge">⚠️ 防误触二次确认</div>
        <div class="modal-title confirm-title">${escapeHtml(opts.title)}</div>
        <div class="confirm-progress-box">${escapeHtml(opts.progressText)}</div>
        <div class="modal-desc confirm-warning">${escapeHtml(opts.warningText)}</div>
        <div class="modal-actions-col">
          <button type="button" class="btn-primary" id="btn-confirm-cancel">${escapeHtml(opts.cancelText)}</button>
          <button type="button" class="btn-danger-solid" id="btn-confirm-ok" disabled>
            ${escapeHtml(opts.confirmText)} (1s)
          </button>
        </div>
      </div>
    `;
    this.root.appendChild(modal);

    const cancelBtn = modal.querySelector<HTMLButtonElement>("#btn-confirm-cancel")!;
    const okBtn = modal.querySelector<HTMLButtonElement>("#btn-confirm-ok")!;

    let unlocked = false;
    const unlockTimer = window.setTimeout(() => {
      unlocked = true;
      okBtn.disabled = false;
      okBtn.classList.add("armed");
      okBtn.textContent = opts.confirmText;
    }, lockMs);

    const cleanupAndClose = () => {
      window.clearTimeout(unlockTimer);
      modal.remove();
    };

    cancelBtn.addEventListener("click", () => {
      cleanupAndClose();
      opts.onCancel?.();
    });

    okBtn.addEventListener("click", () => {
      if (!unlocked) return;
      cleanupAndClose();
      opts.onConfirm();
    });

    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        cleanupAndClose();
      }
    });
  }

  public showSettingsModal(level: LevelData, remainBoxes?: number): void {
    const s = this.storage.getData().settings;
    const modal = document.createElement("div");
    modal.className = "modal-backdrop";
    const remainLine =
      remainBoxes != null
        ? `<div class="modal-desc" style="margin-top:-6px;margin-bottom:10px;">剩余 <strong>${remainBoxes}</strong> 个收纳箱待整理</div>`
        : "";
    modal.innerHTML = `
      <div class="modal-card">
        <div class="modal-title">设置 · 第${level.levelNumber}关 ${escapeHtml(level.sceneName)}</div>
        ${remainLine}
        <label class="toggle-row">
          <span>🎵 背景音乐（治愈轻音）</span>
          <input type="checkbox" id="opt-bgm" ${s.bgmEnabled ? "checked" : ""} />
        </label>
        <label class="toggle-row">
          <span>🔊 整理音效（ASMR 反馈）</span>
          <input type="checkbox" id="opt-sfx" ${s.sfxEnabled ? "checked" : ""} />
        </label>
        <label class="toggle-row">
          <span>📳 触觉微震动</span>
          <input type="checkbox" id="opt-vib" ${s.vibrateEnabled ? "checked" : ""} />
        </label>
        <label class="toggle-row">
          <span>🛡️ 满槽宽容态（推荐）</span>
          <input type="checkbox" id="opt-grace" ${s.fullSlotGraceMode ? "checked" : ""} />
        </label>
        <div class="modal-tip">开启宽容态后，暂存栏占满时仍可继续点击场上匹配顶栏箱子的表层物品；关闭即为严格原版满槽立即判负。</div>
        <div class="modal-actions-col">
          <button type="button" class="btn-primary" id="btn-set-resume">继续整理</button>
          <button type="button" class="btn-secondary" id="btn-set-leaderboard">🏆 查看本关排行榜</button>
          <button type="button" class="btn-ghost" id="btn-set-home">保存进度并返回手账</button>
        </div>
        <div class="modal-danger-zone">
          <button type="button" class="btn-danger-outline" id="btn-set-restart">🔄 重新开始本关</button>
        </div>
      </div>
    `;
    this.root.appendChild(modal);

    modal.querySelector<HTMLInputElement>("#opt-bgm")?.addEventListener("change", (e) => {
      s.bgmEnabled = (e.target as HTMLInputElement).checked;
      s.bgmInitialized = true;
      this.storage.save();
      this.cb.onSettingsChanged();
    });
    modal.querySelector<HTMLInputElement>("#opt-sfx")?.addEventListener("change", (e) => {
      s.sfxEnabled = (e.target as HTMLInputElement).checked;
      this.storage.save();
      this.cb.onSettingsChanged();
    });
    modal.querySelector<HTMLInputElement>("#opt-vib")?.addEventListener("change", (e) => {
      s.vibrateEnabled = (e.target as HTMLInputElement).checked;
      this.storage.save();
      this.cb.onSettingsChanged();
    });
    modal.querySelector<HTMLInputElement>("#opt-grace")?.addEventListener("change", (e) => {
      s.fullSlotGraceMode = (e.target as HTMLInputElement).checked;
      this.storage.save();
      this.cb.onSettingsChanged();
    });

    modal.querySelector("#btn-set-resume")?.addEventListener("click", () => {
      modal.remove();
      this.cb.onCloseSettings?.();
    });
    modal.querySelector("#btn-set-leaderboard")?.addEventListener("click", () => {
      this.showLeaderboardModal(level, { allowStartChallenge: false });
    });
    modal.querySelector("#btn-set-restart")?.addEventListener("click", () => {
      const progress = this.cb.getLevelProgress?.();
      const progressText = progress
        ? `当前已整理 ${progress.pickedItems} / ${progress.totalItems} 件物品 · 已耗时 ${formatClearTime(progress.elapsedSec)}`
        : `第 ${level.levelNumber} 关 ${level.sceneName}（共 ${level.items.length} 件物品）`;
      this.showRestartConfirmModal({
        title: "确认重新开始本关？",
        progressText,
        warningText: "重新开始后本局整理进度与计时将被清空，无法恢复。",
        cancelText: "继续整理（不重开）",
        confirmText: "确认重新开始",
        onConfirm: () => {
          modal.remove();
          this.cb.onRestartLevel();
        },
      });
    });
    modal.querySelector("#btn-set-home")?.addEventListener("click", () => {
      modal.remove();
      this.cb.onBackHome();
    });
  }

  public showFailModal(canRevive: boolean, unlockedSlots = 5): void {
    const modal = document.createElement("div");
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal-card">
        <div class="modal-title danger-text">暂存栏已满啦！</div>
        <div class="fail-emoji-box">📦💦</div>
        <div class="modal-desc">所有 ${unlockedSlots} 个已解锁暂存格已被占满，无法继续收纳其他杂物。</div>
        <div class="modal-actions-col">
          ${
            canRevive
              ? `<button type="button" class="btn-primary" id="btn-fail-revive">取出前 3 格继续整理</button>`
              : `<div class="modal-tip">本局已达复活次数上限（2 次）</div>`
          }
          <button type="button" class="btn-ghost" id="btn-fail-home">返回手账选关</button>
        </div>
        <div class="modal-danger-zone">
          <button type="button" class="btn-danger-outline" id="btn-fail-restart">🔄 重新挑战本关</button>
        </div>
      </div>
    `;
    this.root.appendChild(modal);

    modal.querySelector("#btn-fail-revive")?.addEventListener("click", () => {
      modal.remove();
      this.cb.onRevive();
    });
    modal.querySelector("#btn-fail-restart")?.addEventListener("click", () => {
      const progress = this.cb.getLevelProgress?.();
      const progressText = progress
        ? `当前已整理 ${progress.pickedItems} / ${progress.totalItems} 件物品 · 已耗时 ${formatClearTime(progress.elapsedSec)}`
        : "重新挑战将清空本局所有收纳进度与计时。";
      this.showRestartConfirmModal({
        title: canRevive ? "确认放弃复活并重开？" : "确认重新挑战本关？",
        progressText,
        warningText: canRevive
          ? "你还可以免费取出前 3 格继续当前进度，重开会清空本局整理成果。"
          : "确认后将重置本关桌面物品与计时，重新开始挑战。",
        cancelText: canRevive ? "返回使用复活" : "再想想（取消）",
        confirmText: "确认重新挑战",
        onConfirm: () => {
          modal.remove();
          this.cb.onRestartLevel();
        },
      });
    });
    modal.querySelector("#btn-fail-home")?.addEventListener("click", () => {
      modal.remove();
      this.cb.onBackHome();
    });
  }

  public showVictoryOverlay(
    level: LevelData,
    stars: 1 | 2 | 3,
    timeSec: number,
    maxCombo: number,
    coinsEarned: number,
    hasNextLevel: boolean
  ): void {
    const starsHtml = [1, 2, 3]
      .map((n) => `<span class="v-star ${n <= stars ? "lit" : ""}">★</span>`)
      .join("");

    const wrap = document.createElement("div");
    wrap.className = "victory-overlay";
    wrap.innerHTML = `
      <div class="victory-top-stamp">
        <div class="stamp-badge">整理完成</div>
        <div class="victory-scene-tag">Lv.${level.levelNumber} · ${escapeHtml(level.sceneName)} 焕然一新！</div>
      </div>

      <div class="compare-slider-wrap">
        <div class="compare-labels">
          <span>✨ 整洁完成态</span>
          <span>↔ 拖动对比整理前后</span>
          <span>🧹 初始空场</span>
        </div>
        <input type="range" id="compare-range" min="0" max="100" value="100" />
      </div>

      <div class="victory-sheet">
        <div class="victory-stars">${starsHtml}</div>
        <div class="victory-rank-banner" id="vic-rank-banner">🏆 正在同步本关排行榜...</div>
        <div class="victory-stats">
          <div>耗时 <strong>${formatClearTime(timeSec)}</strong></div>
          <div>最高连消 <strong>×${Math.max(1, maxCombo)}</strong></div>
          <div>星币 <strong>+${coinsEarned}</strong></div>
        </div>
        <div class="victory-actions">
          <button type="button" class="btn-ghost" id="btn-vic-home">返回手账</button>
          <button type="button" class="btn-secondary" id="btn-vic-rank">🏆 榜单</button>
          ${
            hasNextLevel
              ? `<button type="button" class="btn-primary" id="btn-vic-next">下一关 →</button>`
              : `<button type="button" class="btn-primary" id="btn-vic-next">全部通关！</button>`
          }
        </div>
      </div>
    `;
    this.root.appendChild(wrap);

    const rankBanner = wrap.querySelector<HTMLElement>("#vic-rank-banner")!;
    void this.leaderboard
      .submitScore(level, this.storage.getData(), {
        timeSec: Math.max(3, Math.round(timeSec)),
        stars,
        maxCombo: Math.max(1, maxCombo),
      })
      .then((res) => {
        if (!wrap.isConnected) return;
        const rankNum = res.myEntry?.rank;
        const scopeLabel = res.source === "online" ? "全服排行" : "本地排行";
        const newTag = res.isNewRecord
          ? '<span class="vic-new-badge">✨ 新纪录</span>'
          : "";
        if (rankNum != null) {
          rankBanner.innerHTML = `🏆 本关${scopeLabel} <strong>第 ${rankNum} 名</strong>（共 ${res.totalPlayers} 人）${newTag}`;
        } else {
          rankBanner.textContent = `🏆 本关成绩已记录，点击「榜单」查看排名`;
        }
      })
      .catch(() => {
        if (wrap.isConnected) {
          rankBanner.textContent = "🏆 本关成绩已保存在本地，可随时查看榜单";
        }
      });

    const range = wrap.querySelector<HTMLInputElement>("#compare-range");
    range?.addEventListener("input", () => {
      const val = Number(range.value) / 100;
      this.cb.onCompareChange(val);
    });

    wrap.querySelector("#btn-vic-home")?.addEventListener("click", () => {
      wrap.remove();
      this.cb.onBackHome();
    });
    wrap.querySelector("#btn-vic-rank")?.addEventListener("click", () => {
      this.showLeaderboardModal(level, { allowStartChallenge: false });
    });
    wrap.querySelector("#btn-vic-next")?.addEventListener("click", () => {
      wrap.remove();
      if (hasNextLevel) {
        this.cb.onNextLevel();
      } else {
        this.cb.onBackHome();
      }
    });
  }
}
