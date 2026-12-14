import "./styles.css";
import { SoundManager } from "./audio/SoundManager.ts";
import type { BgmTrackId } from "./audio/bgmComposer.ts";
import { LeaderboardService } from "./core/leaderboard.ts";
import { buildBitmaskLookup } from "./core/occlusion.ts";
import { GameSession } from "./core/session.ts";
import { StorageManager } from "./core/storage.ts";
import type {
  AssetRegistryData,
  BitmaskEntry,
  InLevelSnapshot,
  LevelData,
} from "./core/types.ts";
import assetRegistryJson from "./data/asset-registry.json";
import itemBitmasksJson from "./data/item-bitmasks.json";
import { ALL_LEVELS, getLevelById } from "./data/levels/index.ts";
import { LevelEditorOverlay } from "./editor/LevelEditorOverlay.ts";
import { AssetLoader } from "./render/AssetLoader.ts";
import { GameStage } from "./render/GameStage.ts";
import { UIOverlays } from "./ui/Overlays.ts";

const REGISTRY = assetRegistryJson as unknown as AssetRegistryData;
const MASKS = buildBitmaskLookup(itemBitmasksJson as unknown as Record<string, BitmaskEntry>);

class SuperOrganizerApp {
  private readonly loader = new AssetLoader();
  private readonly sound = new SoundManager();
  private readonly storage = new StorageManager();
  private readonly leaderboard = new LeaderboardService();

  private stage!: GameStage;
  private overlays!: UIOverlays;
  private editor!: LevelEditorOverlay;
  private currentSession: GameSession | null = null;
  private currentLevel: LevelData | null = null;
  private snapshotSaveTimer = 0;
  private pendingReleaseBuild: string | null = null;

  public async bootstrap(): Promise<void> {
    const canvasMount = document.getElementById("canvas-mount")!;
    const uiMount = document.getElementById("ui-overlay")!;

    // Suppress mobile browser long-press text selection, drag & contextmenu callout
    const isFormControl = (t: EventTarget | null): boolean =>
      t instanceof HTMLInputElement ||
      t instanceof HTMLTextAreaElement ||
      t instanceof HTMLSelectElement;
    document.addEventListener("selectstart", (e) => {
      if (!isFormControl(e.target)) e.preventDefault();
    });
    document.addEventListener("contextmenu", (e) => {
      if (!isFormControl(e.target)) e.preventDefault();
    });
    document.addEventListener("dragstart", (e) => {
      if (!isFormControl(e.target)) e.preventDefault();
    });

    // Unlock Web Audio reliably on the very first user gesture across iOS Safari / PWA / Android
    const unlockOnGesture = () => {
      if (!document.hidden) {
        this.sound.unlock();
      }
    };
    document.addEventListener("pointerdown", unlockOnGesture, { capture: true, passive: true });
    document.addEventListener("touchend", unlockOnGesture, { capture: true, passive: true });
    document.addEventListener("keydown", unlockOnGesture, { capture: true, passive: true });

    // Delegated cozy UI click SFX for all DOM buttons, chapter cards, and setting checkboxes
    uiMount.addEventListener("click", (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(
        'button:not(:disabled), .chapter-card, input[type="checkbox"]'
      );
      if (!interactive) return;
      this.sound.unlock();
      if (
        interactive.id === "btn-home-leaderboard" ||
        interactive.id === "btn-home-cloud" ||
        interactive.id === "btn-set-leaderboard" ||
        interactive.id === "btn-vic-rank" ||
        interactive.classList.contains("card-rank-btn")
      ) {
        this.sound.playModalOpen();
      } else {
        this.sound.playUiTap();
      }
    });

    this.syncAudioSettings();

    this.overlays = new UIOverlays(uiMount, this.storage, this.leaderboard, ALL_LEVELS, {
      onSelectLevel: (levelId) => void this.startLevel(levelId, null),
      onResumeSnapshot: () => {
        const snap = this.storage.getData().activeSnapshot;
        if (snap) void this.startLevel(snap.levelId, snap);
      },
      onDiscardSnapshot: () => {
        this.storage.saveActiveSnapshot(null);
      },
      onRestartLevel: () => {
        if (this.currentLevel) {
          this.storage.saveActiveSnapshot(null);
          void this.startLevel(this.currentLevel.levelId, null);
        }
      },
      onBackHome: () => {
        this.flushSnapshotNow();
        this.currentSession = null;
        this.stage.sleepAndClearForHome();
        if (this.pendingReleaseBuild) {
          void this.applyPendingReleaseReload(this.pendingReleaseBuild);
          return;
        }
        this.sound.setBgmTrack("home");
        this.overlays.showHome(this.currentLevel?.chapter ?? 1);
      },
      onNextLevel: () => {
        if (!this.currentLevel) return;
        const idx = ALL_LEVELS.findIndex((l) => l.levelId === this.currentLevel!.levelId);
        const next = ALL_LEVELS[idx + 1];
        if (next) {
          void this.startLevel(next.levelId, null);
        } else {
          this.currentSession = null;
          this.stage.sleepAndClearForHome();
          this.sound.setBgmTrack("home");
          this.overlays.showHome(6);
        }
      },
      onRevive: () => this.handleRevive(),
      onCompareChange: (ratio) => this.stage.setCompareSplitRatio(ratio),
      onSettingsChanged: () => this.syncAudioSettings(),
      onCloseSettings: () => {
        if (this.currentSession && this.currentSession.status === "playing") {
          this.stage.setStageActive(true);
        }
      },
      onOpenEditor: () => void this.openEditor(),
      onSafeReload: () => this.performSafeReload(),
      getLevelProgress: () => this.currentSession?.getProgressSummary() ?? null,
    });

    this.overlays.showLoading("正在初始化渲染引擎并同步云端存档...");

    this.stage = new GameStage(this.loader, this.sound, {
      onOpenSettings: () => {
        if (this.currentLevel && this.currentSession) {
          this.flushSnapshotNow();
          this.stage.setStageActive(false);
          const remainBoxes =
            this.currentSession.remainingBoxQueue.length +
            this.currentSession.activeBoxes.filter((b) => b !== null).length;
          this.overlays.showSettingsModal(this.currentLevel, remainBoxes);
        }
      },
      onToggleBgm: () => {
        const s = this.storage.getData().settings;
        s.bgmEnabled = !s.bgmEnabled;
        s.bgmInitialized = true;
        this.storage.save();
        this.syncAudioSettings();
        this.overlays.showToast(s.bgmEnabled ? "🎵 背景音乐已开启" : "🔇 背景音乐已关闭");
        return s.bgmEnabled;
      },
      isBgmEnabled: () => this.storage.getData().settings.bgmEnabled,
      onVictory: (stars, timeSec, maxCombo) => {
        if (!this.currentLevel) return;
        const { coinsEarned } = this.storage.recordLevelClear(
          this.currentLevel.levelId,
          stars,
          timeSec,
          maxCombo
        );
        const idx = ALL_LEVELS.findIndex((l) => l.levelId === this.currentLevel!.levelId);
        const hasNext = idx >= 0 && idx < ALL_LEVELS.length - 1;
        this.overlays.hideTutorialHint();
        this.overlays.showVictoryOverlay(
          this.currentLevel,
          stars,
          timeSec,
          maxCombo,
          coinsEarned,
          hasNext
        );
      },
      onFailed: () => {
        if (!this.currentSession) return;
        this.flushSnapshotNow();
        this.stage.setStageActive(false);
        this.overlays.showFailModal(
          this.currentSession.canRevive(),
          this.currentSession.unlockedBufferSlots
        );
      },
      onStateChanged: () => {
        this.scheduleSnapshotSave();
      },
      onRequestProp: (reason) => {
        const res = this.storage.requestPropGrant(reason);
        if (!res.granted) {
          this.overlays.showToast(res.message ?? "道具次数不足");
          return false;
        }
        if (res.message) this.overlays.showToast(res.message);
        return true;
      },
      getPropBadge: (reason) => this.storage.getPropBadgeText(reason),
      getPropFreeCount: (reason) => this.storage.getPropFreeCount(reason),
      onTutorialEvent: (evt) => this.handleTutorialEvent(evt),
      onShowToast: (msg) => this.overlays.showToast(msg),
    });

    const [, , hydrateRes] = await Promise.all([
      this.stage.init(canvasMount),
      this.loader.loadCommon(),
      this.storage.hydrateAndSync(),
    ]);
    this.syncAudioSettings();

    this.editor = new LevelEditorOverlay(
      uiMount,
      this.stage,
      this.loader,
      REGISTRY,
      MASKS,
      ALL_LEVELS,
      () => this.overlays.showHome(1)
    );

    // Pause WebGL ticker & flush local + cloud save cleanly on mobile tab switch / screen lock / unload
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.flushSnapshotNow();
        this.storage.flushToCloudUnload();
        this.sound.suspend();
        this.stage.setStageActive(false);
      } else {
        if (this.currentSession && this.currentSession.status === "playing") {
          this.stage.setStageActive(true);
        }
        this.sound.resumeFromBackground();
        void this.checkAppReleaseUpdate();
      }
    });
    window.addEventListener("pagehide", () => {
      this.flushSnapshotNow();
      this.storage.flushToCloudUnload();
      this.sound.suspend();
      this.stage.setStageActive(false);
    });
    window.addEventListener("beforeunload", () => {
      this.flushSnapshotNow();
      this.storage.flushToCloudUnload();
    });

    // Expose clean debug/QA handle for automated testing & inspection
    (window as unknown as Record<string, unknown>).__SUPER_ORGANIZER__ = {
      getState: () => this.stage.getDebugState(),
      getPerfStats: () => this.stage.getPerfStats(),
      startLevel: (id: string) => this.startLevel(id, null),
      tapItem: (instanceId: string) => this.stage.tapItemById(instanceId),
      openEditor: (id?: string) => this.openEditor(id),
      openLeaderboard: (id = "level_01") => {
        const lv = getLevelById(id);
        if (lv) this.overlays.showLeaderboardModal(lv, { allowStartChallenge: false });
      },
      getLevelsCount: () => ALL_LEVELS.length,
    };

    this.initPwaAutoUpdate();
    void this.checkAppReleaseUpdate();

    const params = new URLSearchParams(window.location.search);
    if (params.get("editor") === "1") {
      await this.openEditor(params.get("level") ?? "level_01");
      return;
    }

    const startLevelParam = params.get("level");
    if (startLevelParam && getLevelById(startLevelParam)) {
      await this.startLevel(startLevelParam, null);
      return;
    }

    this.sound.setBgmTrack("home");
    this.overlays.showHome(1);
    if (hydrateRes.restored) {
      this.overlays.showToast(
        hydrateRes.source === "cloud"
          ? "☁️ 已自动从云端同步你的历史进度！"
          : "💾 已自动从本地备份恢复你的进度！"
      );
    }
  }

  private async openEditor(levelId?: string): Promise<void> {
    this.overlays.clearModals();
    await this.editor.open(levelId);
  }

  private async startLevel(
    levelId: string,
    snapshot: InLevelSnapshot | null
  ): Promise<void> {
    const level = getLevelById(levelId);
    if (!level) return;

    this.currentLevel = level;
    this.sound.setBgmTrack(this.resolveBgmTrackForScene(level.sceneId));
    this.overlays.showLoading(`正在布置「${level.sceneName}」...`);

    const bundle = await this.loader.loadScene(level.sceneId);
    const settings = this.storage.getData().settings;

    this.currentSession = new GameSession(
      level,
      REGISTRY,
      MASKS,
      { fullSlotGraceMode: settings.fullSlotGraceMode },
      snapshot
    );

    this.overlays.clearModals();
    await this.stage.mountLevel(this.currentSession, bundle);
    this.flushSnapshotNow();

    // Lv.1 opening gentle non-blocking onboarding hint
    const tut = this.storage.getData().tutorialCompleted;
    if (level.levelNumber === 1 && !tut.pickIntoBox) {
      this.overlays.showTutorialHint(
        "👆 左右滑动探索超宽全景房间，点选匹配顶部收纳箱的物品即可装箱！"
      );
    }
  }

  private handleRevive(): void {
    if (!this.currentSession || !this.currentSession.canRevive()) return;
    const grant = this.storage.requestPropGrant("revive");
    if (!grant.granted) {
      this.overlays.showToast(grant.message ?? "复活次数不足");
      this.overlays.showFailModal(this.currentSession.canRevive());
      return;
    }
    const moved = this.currentSession.useRevive();
    this.stage.setStageActive(true);
    this.stage.triggerReviveVisual(moved);
    this.flushSnapshotNow();
    this.overlays.showToast("已取出前 3 格腾出空间，继续整理吧！");
  }

  private handleTutorialEvent(
    event: "picked_to_box" | "picked_to_buffer" | "blocked" | "buffer_high"
  ): void {
    const save = this.storage.getData();
    const tut = save.tutorialCompleted;

    if (event === "picked_to_box" && !tut.pickIntoBox) {
      tut.pickIntoBox = true;
      this.storage.save();
      this.overlays.showTutorialHint(
        "✨ 太棒了！同一品类下的不同颜色/造型变体，都可以收进同一个收纳箱！"
      );
      setTimeout(() => this.overlays.hideTutorialHint(), 4200);
    } else if (event === "picked_to_buffer" && !tut.bufferTooltip) {
      tut.bufferTooltip = true;
      this.storage.save();
      this.overlays.showTutorialHint(
        "💡 非当前箱子的物品会先放在上方 7 格暂存栏，点击可查看品类，新箱出现会自动飞进去！"
      );
      setTimeout(() => this.overlays.hideTutorialHint(), 4800);
    } else if (event === "blocked" && !tut.blockedShake) {
      tut.blockedShake = true;
      this.storage.save();
      this.overlays.showTutorialHint(
        "🔍 变暗的物品被上层压住啦！先点走亮色压盖物；双指捏合可放大查看细节。"
      );
      setTimeout(() => this.overlays.hideTutorialHint(), 4500);
    } else if (event === "buffer_high" && !tut.takeoutHint) {
      tut.takeoutHint = true;
      this.storage.save();
      this.overlays.showTutorialHint(
        "🛟 暂存栏快满啦！可点击右侧暗格解锁更多槽位，或点击底部「取出」腾出空位！"
      );
      setTimeout(() => this.overlays.hideTutorialHint(), 4800);
    }
  }

  private scheduleSnapshotSave(): void {
    if (this.snapshotSaveTimer) {
      window.clearTimeout(this.snapshotSaveTimer);
    }
    this.snapshotSaveTimer = window.setTimeout(() => {
      this.snapshotSaveTimer = 0;
      this.flushSnapshotNow();
    }, 600);
  }

  private flushSnapshotNow(): void {
    if (this.snapshotSaveTimer) {
      window.clearTimeout(this.snapshotSaveTimer);
      this.snapshotSaveTimer = 0;
    }
    if (!this.currentSession) return;
    if (this.currentSession.status === "playing") {
      this.storage.saveActiveSnapshot(this.currentSession.exportSnapshot());
    } else if (this.currentSession.status === "victory") {
      this.storage.saveActiveSnapshot(null);
    }
  }

  private initPwaAutoUpdate(): void {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const isSecureOrigin =
      window.location.protocol === "https:" ||
      window.location.hostname === "127.0.0.1" ||
      window.location.hostname === "localhost";
    if (!isSecureOrigin) return;

    const versionMeta = document.querySelector<HTMLMetaElement>('meta[name="pwa-icon-version"]');
    let activeVersion = versionMeta?.content ?? "";

    const applyLiveIconVersion = (nextVer: string) => {
      if (!nextVer || nextVer === "__ICON_HASH__" || nextVer === activeVersion) return;
      activeVersion = nextVer;
      if (versionMeta) versionMeta.content = nextVer;
      const linkIds = [
        "pwa-icon-svg",
        "pwa-icon-32",
        "pwa-icon-16",
        "pwa-icon-ico",
        "pwa-icon-apple",
        "pwa-manifest-link",
      ];
      for (const id of linkIds) {
        const el = document.getElementById(id) as HTMLLinkElement | null;
        if (!el) continue;
        const baseHref = el.getAttribute("href")?.split("?")[0];
        if (baseHref) {
          el.setAttribute("href", `${baseHref}?v=${encodeURIComponent(nextVer)}`);
        }
      }
    };

    const swUrl = activeVersion && activeVersion !== "__ICON_HASH__"
      ? `./sw.js?v=${encodeURIComponent(activeVersion)}`
      : "./sw.js";

    let lastUpdateCheckMs = Date.now();
    void navigator.serviceWorker
      .register(swUrl, { updateViaCache: "none" })
      .then((reg) => {
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState !== "visible") return;
          const now = Date.now();
          if (now - lastUpdateCheckMs < 60_000) return;
          lastUpdateCheckMs = now;
          void reg.update();
        });
      })
      .catch(() => {
        // Ignore registration errors in restricted WebViews
      });

    navigator.serviceWorker.addEventListener("message", (ev) => {
      const data = ev.data as { type?: string; version?: string; buildVersion?: string } | null;
      if (data?.type === "PWA_ICON_VERSION" && typeof data.version === "string") {
        applyLiveIconVersion(data.version);
        if (typeof data.buildVersion === "string") {
          void this.handleDiscoveredBuildVersion(data.buildVersion);
        }
      }
    });

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      // Fallback: inspect fresh manifest.webmanifest if an open tab takes a newer SW controller
      void fetch("./manifest.webmanifest", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((m: { icons?: Array<{ src?: string }> } | null) => {
          const firstSrc = m?.icons?.[0]?.src ?? "";
          const match = /[?&]v=([0-9a-zA-Z_-]+)/.exec(firstSrc);
          if (match?.[1]) applyLiveIconVersion(match[1]);
        })
        .catch(() => {
          // Ignore offline fetch failure
        });
    });
  }

  private async handleDiscoveredBuildVersion(remoteBuild: string): Promise<void> {
    const buildMeta = document.querySelector<HTMLMetaElement>('meta[name="app-build-version"]');
    const currentBuild = buildMeta?.content ?? "";
    if (
      !remoteBuild ||
      remoteBuild === "dev" ||
      remoteBuild === "__BUILD_HASH__" ||
      !currentBuild ||
      currentBuild === "dev" ||
      currentBuild === "__BUILD_HASH__" ||
      remoteBuild === currentBuild
    ) {
      return;
    }

    if (this.currentSession && this.currentSession.status === "playing") {
      this.pendingReleaseBuild = remoteBuild;
      this.overlays.showToast("✨ 发现新版本，返回手账后将自动保留进度更新");
      return;
    }

    await this.applyPendingReleaseReload(remoteBuild);
  }

  private async applyPendingReleaseReload(remoteBuild: string): Promise<void> {
    try {
      if (sessionStorage.getItem("so_updated_build") === remoteBuild) {
        return;
      }
      sessionStorage.setItem("so_updated_build", remoteBuild);
    } catch {
      // Ignore restricted sessionStorage
    }
    this.pendingReleaseBuild = null;
    this.flushSnapshotNow();
    await this.storage.syncToCloudNow(true);
    window.location.reload();
  }

  private async checkAppReleaseUpdate(): Promise<void> {
    const buildMeta = document.querySelector<HTMLMetaElement>('meta[name="app-build-version"]');
    const currentBuild = buildMeta?.content ?? "";
    if (!currentBuild || currentBuild === "dev" || currentBuild === "__BUILD_HASH__") {
      return;
    }
    try {
      const resp = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
      if (!resp.ok) return;
      const info = (await resp.json()) as { buildVersion?: string };
      if (typeof info.buildVersion === "string") {
        await this.handleDiscoveredBuildVersion(info.buildVersion);
      }
    } catch {
      // Ignore offline version checks
    }
  }

  private async performSafeReload(): Promise<void> {
    this.flushSnapshotNow();
    await this.storage.syncToCloudNow(true);
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      }
    } catch {
      // Ignore SW update failure
    }
    window.location.reload();
  }

  private resolveBgmTrackForScene(sceneId: LevelData["sceneId"]): BgmTrackId {
    if (sceneId === "living_room" || sceneId === "rooftop_balcony" || sceneId === "poolside") {
      return "cozy_sunlit";
    }
    return "playful_breeze";
  }

  private syncAudioSettings(): void {
    const s = this.storage.getData().settings;
    this.sound.sfxEnabled = s.sfxEnabled;
    this.sound.setBgmEnabled(s.bgmEnabled);
    this.sound.vibrateEnabled = s.vibrateEnabled;
    this.stage?.refreshAudioBadge();
    if (this.currentSession) {
      this.currentSession.config.fullSlotGraceMode = s.fullSlotGraceMode;
    }
  }
}

const app = new SuperOrganizerApp();
void app.bootstrap();
