import "./styles.css";
import { SoundManager } from "./audio/SoundManager.ts";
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

  private stage!: GameStage;
  private overlays!: UIOverlays;
  private editor!: LevelEditorOverlay;
  private currentSession: GameSession | null = null;
  private currentLevel: LevelData | null = null;
  private snapshotSaveTimer = 0;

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

    this.syncAudioSettings();

    this.overlays = new UIOverlays(uiMount, this.storage, ALL_LEVELS, {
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
    });

    this.overlays.showLoading("正在初始化 PixiJS 渲染引擎与核心图集...");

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

    await this.stage.init(canvasMount);
    await this.loader.loadCommon();

    this.editor = new LevelEditorOverlay(
      uiMount,
      this.stage,
      this.loader,
      REGISTRY,
      MASKS,
      ALL_LEVELS,
      () => this.overlays.showHome(1)
    );

    // Pause WebGL ticker & audio cleanly on mobile tab switch / screen lock
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.flushSnapshotNow();
        this.sound.suspend();
        this.stage.setStageActive(false);
      } else if (this.currentSession && this.currentSession.status === "playing") {
        this.stage.setStageActive(true);
      }
    });
    window.addEventListener("pagehide", () => {
      this.flushSnapshotNow();
      this.sound.suspend();
      this.stage.setStageActive(false);
    });

    // Expose clean debug/QA handle for automated testing & inspection
    (window as unknown as Record<string, unknown>).__SUPER_ORGANIZER__ = {
      getState: () => this.stage.getDebugState(),
      getPerfStats: () => this.stage.getPerfStats(),
      startLevel: (id: string) => this.startLevel(id, null),
      tapItem: (instanceId: string) => this.stage.tapItemById(instanceId),
      openEditor: (id?: string) => this.openEditor(id),
      getLevelsCount: () => ALL_LEVELS.length,
    };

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

    this.overlays.showHome(1);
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

  private syncAudioSettings(): void {
    const s = this.storage.getData().settings;
    this.sound.sfxEnabled = s.sfxEnabled;
    this.sound.vibrateEnabled = s.vibrateEnabled;
    if (this.currentSession) {
      this.currentSession.config.fullSlotGraceMode = s.fullSlotGraceMode;
    }
  }
}

const app = new SuperOrganizerApp();
void app.bootstrap();
