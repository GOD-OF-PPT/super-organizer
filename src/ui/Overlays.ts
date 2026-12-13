import type { StorageManager } from "../core/storage.ts";
import type { ChapterNumber, LevelData, SceneId } from "../core/types.ts";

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
}

const SCENE_CHAPTERS: Array<{ sceneId: SceneId; name: string }> = [
  { sceneId: "living_room", name: "温馨客厅" },
  { sceneId: "rooftop_balcony", name: "顶楼阳台" },
  { sceneId: "school_canteen", name: "学校食堂" },
  { sceneId: "office_zone", name: "办公区" },
  { sceneId: "cinema", name: "电影院" },
  { sceneId: "poolside", name: "泳池边" },
];

export class UIOverlays {
  private readonly root: HTMLElement;
  private readonly storage: StorageManager;
  private readonly levels: LevelData[];
  private readonly cb: OverlayCallbacks;

  private tutorialEl: HTMLElement | null = null;
  private toastEl: HTMLElement | null = null;
  private toastTimer = 0;

  constructor(
    mount: HTMLElement,
    storage: StorageManager,
    levels: LevelData[],
    callbacks: OverlayCallbacks
  ) {
    this.root = mount;
    this.storage = storage;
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
          <div class="loading-sub">${text}</div>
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
        const bgUrl = `./assets/backgrounds/bg_${lv.sceneId}_${cleared ? "clean" : "base"}.webp`;
        const starsHtml = [1, 2, 3]
          .map((n) => `<span class="star-dot ${n <= stars ? "lit" : ""}">★</span>`)
          .join("");
        return `
          <button class="chapter-card" data-level-id="${lv.levelId}">
            <div class="card-thumb" style="background-image:url('${bgUrl}')">
              <span class="card-badge">Lv.${lv.levelNumber}</span>
              ${cleared ? '<span class="card-cleared-pill">已整洁</span>' : ""}
            </div>
            <div class="card-meta">
              <div class="card-title">${lv.sceneName} · ${lv.title}</div>
              <div class="card-sub">${lv.items.length} 件物品 · ${lv.boxQueue.length} 个收纳箱</div>
              <div class="card-stars">${starsHtml}</div>
            </div>
          </button>
        `;
      })
      .join("");

    const resumeHtml =
      snap && snapLevel
        ? `
        <div class="resume-banner">
          <div class="resume-info">
            <div class="resume-title">上次未完成：Lv.${snapLevel.levelNumber} ${snapLevel.sceneName}</div>
            <div class="resume-sub">剩余 ${snap.remainingSceneItemIds.length} 件物品 · 已保存实时进度</div>
          </div>
          <div class="resume-actions">
            <button class="btn-primary btn-sm" id="btn-resume-snap">继续整理</button>
            <button class="btn-ghost btn-sm" id="btn-discard-snap">放弃</button>
          </div>
        </div>
      `
        : "";

    this.root.innerHTML = `
      <div class="overlay-screen home-bg">
        <div class="home-header">
          <div class="coin-pill">📦 已整洁 ${clearedCount} / ${this.levels.length}</div>
          <div class="star-pill">★ ${totalStars} / ${maxStars}</div>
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
              <button class="chapter-tab ${ch === activeChapterTab ? "active" : ""}" data-chapter="${ch}">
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

    this.root.querySelectorAll<HTMLButtonElement>(".chapter-card").forEach((card) => {
      card.addEventListener("click", () => {
        const lid = card.dataset.levelId;
        if (lid) this.cb.onSelectLevel(lid);
      });
    });

    this.root.querySelector("#btn-resume-snap")?.addEventListener("click", () => {
      this.cb.onResumeSnapshot();
    });
    this.root.querySelector("#btn-discard-snap")?.addEventListener("click", () => {
      this.cb.onDiscardSnapshot();
      this.showHome(activeChapterTab);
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
        <div class="modal-title">设置 · 第${level.levelNumber}关 ${level.sceneName}</div>
        ${remainLine}
        <label class="toggle-row">
          <span>音效反馈 (Web Audio)</span>
          <input type="checkbox" id="opt-sfx" ${s.sfxEnabled ? "checked" : ""} />
        </label>
        <label class="toggle-row">
          <span>触觉微震动</span>
          <input type="checkbox" id="opt-vib" ${s.vibrateEnabled ? "checked" : ""} />
        </label>
        <label class="toggle-row">
          <span>满槽宽容态（推荐）</span>
          <input type="checkbox" id="opt-grace" ${s.fullSlotGraceMode ? "checked" : ""} />
        </label>
        <div class="modal-tip">开启宽容态后，暂存栏占满时仍可继续点击场上匹配顶栏箱子的表层物品；关闭即为严格原版满槽立即判负。</div>
        <div class="modal-actions-col">
          <button class="btn-primary" id="btn-set-resume">继续整理</button>
          <button class="btn-secondary" id="btn-set-restart">重新开始本关</button>
          <button class="btn-ghost" id="btn-set-home">保存进度并返回手账</button>
        </div>
      </div>
    `;
    this.root.appendChild(modal);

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
    modal.querySelector("#btn-set-restart")?.addEventListener("click", () => {
      modal.remove();
      this.cb.onRestartLevel();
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
              ? `<button class="btn-primary" id="btn-fail-revive">取出前 3 格继续整理</button>`
              : `<div class="modal-tip">本局已达复活次数上限（2 次）</div>`
          }
          <button class="btn-secondary" id="btn-fail-restart">重新挑战本关</button>
          <button class="btn-ghost" id="btn-fail-home">返回手账选关</button>
        </div>
      </div>
    `;
    this.root.appendChild(modal);

    modal.querySelector("#btn-fail-revive")?.addEventListener("click", () => {
      modal.remove();
      this.cb.onRevive();
    });
    modal.querySelector("#btn-fail-restart")?.addEventListener("click", () => {
      modal.remove();
      this.cb.onRestartLevel();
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
        <div class="victory-scene-tag">Lv.${level.levelNumber} · ${level.sceneName} 焕然一新！</div>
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
        <div class="victory-stats">
          <div>耗时 <strong>${timeSec}s</strong></div>
          <div>最高连消 <strong>×${Math.max(1, maxCombo)}</strong></div>
          <div>星币 <strong>+${coinsEarned}</strong></div>
        </div>
        <div class="victory-actions">
          <button class="btn-ghost" id="btn-vic-home">返回手账</button>
          ${
            hasNextLevel
              ? `<button class="btn-primary" id="btn-vic-next">下一关 →</button>`
              : `<button class="btn-primary" id="btn-vic-next">全部通关！回手账</button>`
          }
        </div>
      </div>
    `;
    this.root.appendChild(wrap);

    const range = wrap.querySelector<HTMLInputElement>("#compare-range");
    range?.addEventListener("input", () => {
      const val = Number(range.value) / 100;
      this.cb.onCompareChange(val);
    });

    wrap.querySelector("#btn-vic-home")?.addEventListener("click", () => {
      wrap.remove();
      this.cb.onBackHome();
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
