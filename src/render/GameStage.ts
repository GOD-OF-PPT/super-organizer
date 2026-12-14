import {
  Application,
  Container,
  Graphics,
  NineSliceSprite,
  Sprite,
  Text,
  TextStyle,
  Ticker,
} from "pixi.js";
import type { SoundManager } from "../audio/SoundManager.ts";
import {
  GameSession,
  MAX_BUFFER_CAPACITY,
  type AutoCollectTransfer,
  type SettleResult,
} from "../core/session.ts";
import type { ActiveBoxState, BufferItemState, LevelData } from "../core/types.ts";
import type { AssetLoader, LoadedSceneBundle } from "./AssetLoader.ts";

export const DESIGN_WIDTH = 1080;
export const DESIGN_HEIGHT = 1920;

const TOP_BAR_H = 112;
const BOX_ROW_Y = 232;
const SLOT_BAR_Y = 424;
const SCENE_TOP_Y = TOP_BAR_H;
const BOTTOM_DOCK_H = 228;
const PAN_TRACK_W = 490;
const PAN_TRACK_LEFT = (DESIGN_WIDTH - PAN_TRACK_W) / 2;
const PROP_BTN_XS = [165, 415, 665, 915] as const;

export const SCENE_W = 3200;
export const SCENE_H = 2000;

interface SceneItemVisual {
  instanceId: string;
  frameName: string;
  categoryId: string;
  container: Container;
  aoShadow: Sprite;
  sprite: Sprite;
  baseX: number;
  baseY: number;
  baseRotRad: number;
  baseScale: number;
  zIndex: number;
  shakeRemaining: number;
  targetTint: number;
}

interface BoxVisual {
  slotIndex: number;
  backContainer: Container;
  frontContainer: Container;
  backSprite: Sprite;
  frontSprite: Sprite;
  packedSprite: Sprite;
  highlightSprite: Sprite;
  labelText: Text;
  pillBg: NineSliceSprite;
  countText: Text;
  fillPillContainer: Container;
  centerX: number;
  centerY: number;
  scaleFactor: number;
  bounceTimer: number;
  highlightTimer: number;
}

interface PropBtnVisual {
  container: Container;
  camBadge: Sprite;
  countBadgeBg: Graphics;
  countBadgeText: Text;
  baseScale: number;
}

interface TweenTask {
  elapsed: number;
  duration: number;
  onUpdate: (t: number) => void;
  onComplete?: () => void;
}

interface ParticleVisual {
  sprite: Sprite;
  vx: number;
  vy: number;
  vr: number;
  gravity: number;
  life: number;
  maxLife: number;
}

export type StagePropReason = "unlock_slot" | "hint" | "takeout" | "extra_box" | "fill_box";

export interface StageCallbacks {
  onOpenSettings: () => void;
  onToggleBgm?: () => boolean;
  isBgmEnabled?: () => boolean;
  onVictory: (stars: 1 | 2 | 3, timeSec: number, maxCombo: number) => void;
  onFailed: () => void;
  onStateChanged: () => void;
  onRequestProp: (reason: StagePropReason) => boolean;
  getPropBadge: (reason: StagePropReason) => string;
  getPropFreeCount: (reason: StagePropReason) => number;
  onTutorialEvent?: (
    event: "picked_to_box" | "picked_to_buffer" | "blocked" | "buffer_high"
  ) => void;
  onShowToast?: (msg: string) => void;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export class GameStage {
  public app!: Application;
  public readonly root = new Container();

  private readonly loader: AssetLoader;
  private readonly sound: SoundManager;
  private readonly callbacks: StageCallbacks;

  private session: GameSession | null = null;
  private bundle: LoadedSceneBundle | null = null;

  // Stage layers
  private stageHeight = DESIGN_HEIGHT;
  private resizeObserver: ResizeObserver | null = null;
  private readonly sceneViewport = new Container();
  private readonly sceneWorld = new Container();
  private readonly bgBaseSprite = new Sprite();
  private readonly bgCleanSprite = new Sprite();
  private readonly cleanMask = new Graphics();
  private readonly compareDividerGfx = new Graphics();
  private readonly itemLayer = new Container();
  private readonly sceneFxLayer = new Container();

  private readonly hudRoot = new Container();
  private readonly topBarContainer = new Container();
  private readonly boxBackLayer = new Container();
  private readonly flyingLayer = new Container();
  private readonly boxFrontLayer = new Container();
  private readonly slotBarContainer = new Container();
  private readonly holdTrayContainer = new Container();
  private readonly tooltipContainer = new Container();
  private readonly bottomDockContainer = new Container();
  private readonly panBarContainer = new Container();
  private readonly propsContainer = new Container();
  private readonly hudFxLayer = new Container();

  // HUD dynamic refs
  private sceneTitleText!: Text;
  private bgmToggleBg: Graphics | null = null;
  private bgmToggleText: Text | null = null;
  private slotBarFrame!: NineSliceSprite;
  private slotCells: Sprite[] = [];
  private slotDangerOverlay: Sprite[] = [];
  private slotItemSprites = new Container();
  private holdTrayBg!: NineSliceSprite;
  private holdItemSprites = new Container();
  private tooltipBg!: NineSliceSprite;
  private tooltipText!: Text;
  private tooltipTimer = 0;

  private panThumbSprite!: NineSliceSprite;
  private panLeftPill!: Container;
  private panLeftBg!: Graphics;
  private panLeftText!: Text;
  private panRightPill!: Container;
  private panRightBg!: Graphics;
  private panRightText!: Text;
  private isScrubbingPanBar = false;
  private lastWingScanCamX = -99999;
  private cachedLeftMatches = 0;
  private cachedRightMatches = 0;
  private lastLeftPillKey = "";
  private lastRightPillKey = "";

  private unlockSlotBtn!: PropBtnVisual;
  private broomBtn!: PropBtnVisual;
  private takeoutBtn!: PropBtnVisual;
  private unlockBoxBtn!: PropBtnVisual;

  private boxVisuals: BoxVisual[] = [];
  private lockedBoxContainer: Container | null = null;
  private readonly sceneVisuals = new Map<string, SceneItemVisual>();
  private hintGlowContainer: Container | null = null;
  private hintGlowHalo: Sprite | null = null;
  private hintGlowBaseScale = 1;
  private hintGlowPulseMs = 0;
  private hintTargetId: string | null = null;
  private isIdleHint = false;
  private idleElapsedMs = 0;

  // Camera state (in 1080 x stageHeight dynamic design coordinates over 3200x2000 panorama)
  private camZoom = 0.98;
  private minZoom = 0.904;
  private maxZoom = 2.1;
  private camX = SCENE_W / 2;
  private camY = SCENE_H * 0.56;
  private camVelX = 0;
  private camVelY = 0;
  private lastPanTime = 0;

  // Multi-touch gesture state machine
  private readonly activePointers = new Map<number, { x: number; y: number }>();
  private gestureState: "idle" | "down" | "pan" | "pinch" = "idle";
  private downScreenX = 0;
  private downScreenY = 0;
  private downTime = 0;
  private lastPanX = 0;
  private lastPanY = 0;
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private pinchReleaseCooldownMs = 0;
  private lastTapTime = 0;
  private lastTapX = 0;
  private lastTapY = 0;

  // Animation pools & on-demand 0-FPS power lifecycle
  private readonly tweens: TweenTask[] = [];
  private readonly particles: ParticleVisual[] = [];
  private dangerPulsePhase = 0;
  private dangerPulseMs = 0;
  private lastDangerState = false;
  private isVictoryCompareMode = false;
  private compareSplitRatio = 1.0;
  private editorModeActive = false;
  private stageActive = false;
  private isTickerRunning = false;
  private dirtyFrames = 0;
  private passiveClockId = 0;
  private lastClockTickMs = 0;

  constructor(loader: AssetLoader, sound: SoundManager, callbacks: StageCallbacks) {
    this.loader = loader;
    this.sound = sound;
    this.callbacks = callbacks;
  }

  public refreshAudioBadge(): void {
    if (!this.bgmToggleBg || !this.bgmToggleText) return;
    const on = this.callbacks.isBgmEnabled ? this.callbacks.isBgmEnabled() : this.sound.bgmEnabled;
    this.bgmToggleBg.clear();
    this.bgmToggleBg
      .circle(0, 3, 34)
      .fill({ color: 0x4a3525, alpha: 0.25 })
      .circle(0, 0, 34)
      .fill(on ? 0xfff8de : 0xe8dcc8)
      .stroke({ width: 5, color: 0x4a3525 });
    this.bgmToggleText.text = on ? "🎵" : "🔇";
    this.bgmToggleText.alpha = on ? 1 : 0.72;
    this.requestRender(2);
  }

  public getStageHeight(): number {
    return this.stageHeight;
  }

  private get bottomDockTop(): number {
    return this.stageHeight - BOTTOM_DOCK_H;
  }

  private get sceneViewH(): number {
    return Math.max(820, this.bottomDockTop - SCENE_TOP_Y);
  }

  private get panBarY(): number {
    return this.bottomDockTop + 36;
  }

  private get propDockY(): number {
    return this.bottomDockTop + 138;
  }

  private computeStageHeight(mountEl: HTMLElement): number {
    const rect = mountEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return DESIGN_HEIGHT;
    return Math.max(1520, Math.min(2440, Math.round(DESIGN_WIDTH * (rect.height / rect.width))));
  }

  /**
   * Computes a sharp native-Retina WebGL resolution relative to the 1080px logical canvas
   * (avoiding 10~12MP supersampling on 390px-wide phones!).
   */
  private computeOptimalResolution(mountEl: HTMLElement): number {
    const rect = mountEl.getBoundingClientRect();
    const cssW = rect.width > 0 ? rect.width : 390;
    const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2.25) : 1;
    const targetPhysicalW = cssW * dpr;
    return Math.max(0.72, Math.min(1.1, Number((targetPhysicalW / DESIGN_WIDTH).toFixed(2))));
  }

  private handleResize(mountEl: HTMLElement): void {
    const nextH = this.computeStageHeight(mountEl);
    const nextRes = this.computeOptimalResolution(mountEl);
    if (
      Math.abs(nextH - this.stageHeight) < 2 &&
      Math.abs(nextRes - this.app.renderer.resolution) < 0.04
    ) {
      return;
    }
    this.stageHeight = nextH;
    this.app.renderer.resize(DESIGN_WIDTH, this.stageHeight, nextRes);
    this.app.canvas.style.width = "100%";
    this.app.canvas.style.height = "100%";
    this.bottomDockContainer.position.set(0, this.bottomDockTop);
    this.panBarContainer.position.set(0, this.panBarY);
    this.propsContainer.position.set(0, this.propDockY);
    this.minZoom = Math.max(DESIGN_WIDTH / SCENE_W, this.sceneViewH / SCENE_H);
    this.camZoom = Math.max(this.minZoom, this.camZoom);
    this.applyCameraTransform(!this.isVictoryCompareMode);
    this.requestRender(2);
  }

  public requestRender(frames = 2): void {
    this.dirtyFrames = Math.max(this.dirtyFrames, frames);
    const hidden = typeof document !== "undefined" && document.hidden;
    if (!this.isTickerRunning && !hidden && (this.stageActive || this.editorModeActive)) {
      this.isTickerRunning = true;
      this.lastClockTickMs = performance.now();
      this.app.start();
    }
  }

  public setStageActive(active: boolean): void {
    this.stageActive = active;
    if (!active && !this.editorModeActive) {
      this.isTickerRunning = false;
      this.app.stop();
    } else {
      this.lastClockTickMs = performance.now();
      this.requestRender(2);
    }
  }

  public sleepAndClearForHome(): void {
    this.setStageActive(false);
    this.clearLevelVisuals();
    this.session = null;
    this.bundle = null;
    void this.loader.unloadAllScenesExcept(null);
  }

  public getPerfStats() {
    const canvas = this.app?.canvas;
    const vram = this.loader.getVRAMStats();
    return {
      tickerRunning: this.isTickerRunning && this.app?.ticker?.started === true,
      systemTickerStarted: Ticker.system.started,
      stageActive: this.stageActive,
      resolution: this.app?.renderer?.resolution ?? 1,
      framebufferWidth: canvas?.width ?? 0,
      framebufferHeight: canvas?.height ?? 0,
      sceneVisualCount: this.sceneVisuals.size,
      loadedAtlases: vram.loadedAtlases,
      loadedBgs: vram.loadedBgs,
    };
  }

  public async init(mountEl: HTMLElement): Promise<void> {
    this.stageHeight = this.computeStageHeight(mountEl);
    const optimalRes = this.computeOptimalResolution(mountEl);
    this.app = new Application();
    await this.app.init({
      width: DESIGN_WIDTH,
      height: this.stageHeight,
      backgroundColor: 0xf6eedf,
      antialias: false,
      powerPreference: "low-power",
      preference: "webgl",
      autoStart: false,
      resolution: optimalRes,
      autoDensity: true,
    });

    // Stop PixiJS internal background 120Hz rAF tickers (SchedulerSystem / EventsTicker)
    // so idle / home / hidden states truly run at 0.0 FPS and 0% GPU!
    Ticker.system.autoStart = false;
    Ticker.system.stop();
    Ticker.shared.autoStart = false;
    Ticker.shared.stop();
    this.app.ticker.autoStart = false;
    this.app.ticker.maxFPS = 60;
    this.app.stop();

    this.app.canvas.style.width = "100%";
    this.app.canvas.style.height = "100%";
    this.app.canvas.style.display = "block";
    this.app.canvas.style.touchAction = "none";
    mountEl.appendChild(this.app.canvas);

    this.app.stage.addChild(this.root);
    this.setupSceneGraph();
    this.bindInputEvents();

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.handleResize(mountEl));
      this.resizeObserver.observe(mountEl);
    }
    window.addEventListener("resize", () => this.handleResize(mountEl));

    this.app.ticker.add((ticker: Ticker) => this.update(ticker.deltaMS));
    this.lastClockTickMs = performance.now();
    this.passiveClockId = window.setInterval(() => this.advancePlayClock(), 1000);
  }

  public setEditorMode(enabled: boolean): void {
    this.editorModeActive = enabled;
    this.hudRoot.visible = !enabled;
    if (enabled) {
      this.requestRender(2);
    } else if (!this.stageActive) {
      this.isTickerRunning = false;
      this.app.stop();
    }
  }

  public async mountLevel(
    session: GameSession,
    bundle: LoadedSceneBundle
  ): Promise<void> {
    this.clearLevelVisuals();
    this.session = session;
    this.bundle = bundle;
    this.isVictoryCompareMode = false;
    this.compareSplitRatio = 0;
    this.lastWingScanCamX = -99999;
    this.lastLeftPillKey = "";
    this.lastRightPillKey = "";
    this.lastDangerState = false;
    this.dangerPulseMs = 0;

    // Build static HUD textures once common atlas is guaranteed loaded
    this.rebuildHudChrome(session.level);

    // Setup 3200x2000 base background (clean background loads lazily near level completion to save 25.6MB VRAM!)
    this.bgBaseSprite.texture = bundle.baseBg;
    this.bgBaseSprite.width = SCENE_W;
    this.bgBaseSprite.height = SCENE_H;
    this.bgBaseSprite.position.set(0, 0);

    this.bgCleanSprite.texture = bundle.cleanBg ?? bundle.baseBg;
    this.bgCleanSprite.width = SCENE_W;
    this.bgCleanSprite.height = SCENE_H;
    this.bgCleanSprite.position.set(0, 0);
    this.bgCleanSprite.visible = false;
    this.bgCleanSprite.mask = null;
    this.cleanMask.clear();
    this.cleanMask.visible = false;
    this.compareDividerGfx.clear();
    this.compareDividerGfx.visible = false;

    // Compute lush panoramic initial camera framing (3200x2000 -> ~2.8x mobile screen widths!)
    this.minZoom = Math.max(DESIGN_WIDTH / SCENE_W, this.sceneViewH / SCENE_H);
    this.maxZoom = 2.1;
    const preferredZoom = ["school_canteen", "cinema", "office_zone"].includes(
      session.level.sceneId
    )
      ? 1.08
      : 0.98;
    this.camZoom = Math.max(this.minZoom * 1.02, preferredZoom);
    this.camVelX = 0;
    this.camVelY = 0;
    this.isScrubbingPanBar = false;

    const remaining = session.occlusion.getRemainingItems();
    const targetCamX = SCENE_W * 0.5;
    this.camX = targetCamX - 110;
    this.camY = SCENE_H * 0.5 - 95 / this.camZoom;

    // Activate on-demand stage rendering before applying transforms & tweens
    this.stageActive = true;
    this.lastClockTickMs = performance.now();
    this.applyCameraTransform(true);

    // Spawn remaining scene item sprites (pure single-batch sprites!)
    const sortedLowToHigh = [...remaining].sort((a, b) => a.zIndex - b.zIndex);
    for (const item of sortedLowToHigh) {
      this.createSceneItemVisual(item);
    }
    this.refreshAllOcclusionTints();
    this.idleElapsedMs = 0;
    this.isIdleHint = false;

    // Build active boxes, buffer bar & panoramic scroll indicator
    this.rebuildBoxesVisual();
    this.refreshBufferVisual();
    this.refreshHoldTrayVisual();
    this.refreshPropsBadges();
    this.refreshPanoramicBar(true);

    // Gentle 420ms opening horizontal settle glide so players feel the wide panoramic room
    const startGlideX = this.camX;
    this.addTween(420, (t) => {
      if (this.gestureState !== "idle" || this.isScrubbingPanBar) return;
      this.camX = startGlideX + (targetCamX - startGlideX) * easeOutCubic(t);
      this.applyCameraTransform(true);
    });

    // Entrance box slide-in polish
    this.boxVisuals.forEach((bv, idx) => {
      const targetY = bv.centerY;
      bv.backContainer.y = targetY - 110;
      bv.frontContainer.y = targetY - 110;
      this.addTween(300 + idx * 60, (t) => {
        const y = targetY - 110 * (1 - easeOutBack(t));
        bv.backContainer.y = y;
        bv.frontContainer.y = y;
      });
    });
    if (this.lockedBoxContainer) {
      const lockedBox = this.lockedBoxContainer;
      const targetY = BOX_ROW_Y;
      lockedBox.y = targetY - 110;
      this.addTween(420, (t) => {
        lockedBox.y = targetY - 110 * (1 - easeOutBack(t));
      });
    }

    this.hudRoot.visible = !this.editorModeActive;
    this.hudRoot.alpha = 1;
    this.requestRender(3);
  }

  public setCompareSplitRatio(ratio: number): void {
    this.compareSplitRatio = Math.max(0, Math.min(1, ratio));
    if (!this.isVictoryCompareMode) return;
    const splitX = SCENE_W * this.compareSplitRatio;
    this.cleanMask.visible = true;
    this.cleanMask.clear();
    this.cleanMask.rect(0, 0, splitX, SCENE_H).fill(0xffffff);
    this.bgCleanSprite.mask = this.cleanMask;

    this.compareDividerGfx.clear();
    if (this.compareSplitRatio > 0.02 && this.compareSplitRatio < 0.98) {
      this.compareDividerGfx.visible = true;
      this.compareDividerGfx
        .rect(splitX - 8, 0, 16, SCENE_H)
        .fill({ color: 0xffe066, alpha: 0.72 })
        .rect(splitX - 3, 0, 6, SCENE_H)
        .fill({ color: 0xffffff, alpha: 0.98 });
    } else {
      this.compareDividerGfx.visible = false;
    }
    this.requestRender(2);
  }

  public triggerReviveVisual(movedItems: BufferItemState[]): void {
    this.sound.playRevive();
    this.refreshBufferVisual();
    this.refreshHoldTrayVisual();
    this.refreshPropsBadges();
    if (movedItems.length > 0) {
      this.spawnBurstParticles(DESIGN_WIDTH / 2, SLOT_BAR_Y + 60, 10);
    }
    this.requestRender(2);
  }

  public getSceneWorldContainer(): Container {
    return this.sceneWorld;
  }

  public getCameraState(): { x: number; y: number; zoom: number; minZoom: number; maxZoom: number } {
    return {
      x: this.camX,
      y: this.camY,
      zoom: this.camZoom,
      minZoom: this.minZoom,
      maxZoom: this.maxZoom,
    };
  }

  public screenToSceneWorld(designX: number, designY: number): { wx: number; wy: number } {
    const viewCx = DESIGN_WIDTH / 2;
    const viewCy = SCENE_TOP_Y + this.sceneViewH / 2;
    const wx = (designX - viewCx) / this.camZoom + this.camX;
    const wy = (designY - viewCy) / this.camZoom + this.camY;
    return { wx, wy };
  }

  public sceneWorldToDesign(wx: number, wy: number): { x: number; y: number } {
    const viewCx = DESIGN_WIDTH / 2;
    const viewCy = SCENE_TOP_Y + this.sceneViewH / 2;
    return {
      x: (wx - this.camX) * this.camZoom + viewCx,
      y: (wy - this.camY) * this.camZoom + viewCy,
    };
  }

  public getDebugState() {
    if (!this.session) return null;
    const unlockedItems = this.session.occlusion
      .getRemainingItems()
      .filter((it) => !this.session!.occlusion.getState(it.instanceId)?.locked)
      .map((it) => {
        const pt = this.sceneWorldToDesign(it.x, it.y);
        return {
          instanceId: it.instanceId,
          categoryId: it.categoryId,
          displayName: this.session!.getCategoryName(it.categoryId),
          worldX: it.x,
          worldY: it.y,
          designX: Math.round(pt.x),
          designY: Math.round(pt.y),
        };
      });

    return {
      levelId: this.session.level.levelId,
      status: this.session.status,
      remainingSceneItems: this.session.getRemainingSceneItemCount(),
      unlockedBufferSlots: this.session.unlockedBufferSlots,
      extraBoxUnlocked: this.session.extraBoxUnlocked,
      hintTargetId: this.hintTargetId,
      activeBoxes: this.session.activeBoxes.map((b) =>
        b
          ? {
              slotIndex: b.slotIndex,
              categoryId: b.categoryId,
              displayName: b.displayName,
              settledCount: b.settledCount,
              targetCount: b.targetCount,
            }
          : null
      ),
      bufferSlots: this.session.bufferSlots.map((b) => ({
        instanceId: b.instanceId,
        categoryId: b.categoryId,
        displayName: b.displayName,
      })),
      holdTrayCount: this.session.holdTrayItems.length,
      unlockedItems,
    };
  }

  /** Programmatic tap helper for automated QA / accessibility */
  public tapItemById(instanceId: string): boolean {
    if (!this.session) return false;
    const vis = this.sceneVisuals.get(instanceId);
    if (!vis) return false;
    this.handleSceneItemTap(instanceId);
    return true;
  }

  private setupSceneGraph(): void {
    // Full-bleed Scene Viewport without a full-screen stencil mask (opaque topBarContainer covers y: 0..TOP_BAR_H!)
    this.root.addChild(this.sceneViewport);

    this.itemLayer.sortableChildren = true;
    this.sceneWorld.addChild(this.bgBaseSprite);
    this.sceneWorld.addChild(this.bgCleanSprite);
    this.sceneWorld.addChild(this.cleanMask);
    this.sceneWorld.addChild(this.compareDividerGfx);
    this.sceneWorld.addChild(this.itemLayer);
    this.sceneWorld.addChild(this.sceneFxLayer);
    this.sceneViewport.addChild(this.sceneWorld);

    // Top HUD, Panoramic Scrollbar & Sandwich Flying Layer
    this.root.addChild(this.hudRoot);
    this.hudRoot.addChild(this.topBarContainer);
    this.hudRoot.addChild(this.boxBackLayer);
    this.hudRoot.addChild(this.flyingLayer);
    this.hudRoot.addChild(this.boxFrontLayer);
    this.hudRoot.addChild(this.slotBarContainer);
    this.hudRoot.addChild(this.holdTrayContainer);
    this.hudRoot.addChild(this.tooltipContainer);
    this.hudRoot.addChild(this.bottomDockContainer);
    this.hudRoot.addChild(this.panBarContainer);
    this.hudRoot.addChild(this.propsContainer);
    this.hudRoot.addChild(this.hudFxLayer);
  }

  private rebuildHudChrome(level: LevelData): void {
    this.topBarContainer.removeChildren();
    this.slotBarContainer.removeChildren();
    this.holdTrayContainer.removeChildren();
    this.tooltipContainer.removeChildren();
    this.bottomDockContainer.removeChildren();
    this.panBarContainer.removeChildren();
    this.propsContainer.removeChildren();

    // 1. Clean warm orange top header strip (NO opaque cream strip below -> 2.5D room shows full-bleed!)
    const headerBg = new NineSliceSprite({
      texture: this.loader.getFrameTexture("ui_topbar_header_bg"),
      leftWidth: 16,
      topHeight: 16,
      rightWidth: 16,
      bottomHeight: 16,
      width: DESIGN_WIDTH,
      height: TOP_BAR_H,
    });
    this.topBarContainer.addChild(headerBg);

    // Settings gear button (top-left)
    const gear = new Sprite(this.loader.getFrameTexture("ui_btn_settings_gear"));
    gear.anchor.set(0.5);
    gear.position.set(74, TOP_BAR_H / 2 - 2);
    gear.scale.set(0.88);
    gear.eventMode = "static";
    gear.cursor = "pointer";
    gear.on("pointertap", () => {
      this.sound.unlock();
      this.sound.playModalOpen();
      this.callbacks.onOpenSettings();
    });
    this.topBarContainer.addChild(gear);

    // Quick BGM toggle pill directly beside settings gear (1-tap mute/unmute mid-level)
    const bgmBtn = new Container();
    bgmBtn.position.set(166, TOP_BAR_H / 2 - 2);
    bgmBtn.eventMode = "static";
    bgmBtn.cursor = "pointer";
    const bgmBg = new Graphics();
    const bgmTxt = new Text({
      text: "🎵",
      style: new TextStyle({
        fontFamily: "'Apple Color Emoji', 'Segoe UI Emoji', 'PingFang SC', sans-serif",
        fontSize: 32,
      }),
    });
    bgmTxt.anchor.set(0.5);
    bgmTxt.position.set(0, 1);
    bgmBtn.addChild(bgmBg, bgmTxt);
    this.bgmToggleBg = bgmBg;
    this.bgmToggleText = bgmTxt;
    this.refreshAudioBadge();
    bgmBtn.on("pointertap", () => {
      this.sound.unlock();
      this.sound.playUiTap();
      this.callbacks.onToggleBgm?.();
      this.refreshAudioBadge();
    });
    this.topBarContainer.addChild(bgmBtn);

    // Clean Scene Name (top-right, generous inset so stroked text never clips at screen border)
    this.sceneTitleText = new Text({
      text: level.sceneName,
      style: new TextStyle({
        fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif",
        fontSize: 36,
        fontWeight: "900",
        fill: "#ffffff",
        stroke: { color: "#4A3525", width: 6.5, join: "round" },
      }),
    });
    this.sceneTitleText.anchor.set(1, 0.5);
    this.sceneTitleText.position.set(DESIGN_WIDTH - 52, TOP_BAR_H / 2 - 2);
    this.topBarContainer.addChild(this.sceneTitleText);

    // 2. Floating 7-Slot horizontal buffer bar (5 open cream + 2 dark locked slots) directly over scene
    const barW = 964;
    const barH = 148;
    const barShadow = new Graphics()
      .roundRect((DESIGN_WIDTH - barW) / 2, SLOT_BAR_Y - barH / 2 + 8, barW, barH, 24)
      .fill({ color: 0x261a10, alpha: 0.28 });
    this.slotBarContainer.addChild(barShadow);

    this.slotBarFrame = new NineSliceSprite({
      texture: this.loader.getFrameTexture("ui_slot_bar_frame"),
      leftWidth: 24,
      topHeight: 24,
      rightWidth: 24,
      bottomHeight: 24,
      width: barW,
      height: barH,
    });
    this.slotBarFrame.position.set((DESIGN_WIDTH - barW) / 2, SLOT_BAR_Y - barH / 2);
    this.slotBarContainer.addChild(this.slotBarFrame);

    this.slotCells = [];
    this.slotDangerOverlay = [];
    const cellSize = 116;
    const gap = 14;
    const totalInnerW = MAX_BUFFER_CAPACITY * cellSize + (MAX_BUFFER_CAPACITY - 1) * gap;
    const startX = (DESIGN_WIDTH - totalInnerW) / 2 + cellSize / 2;

    for (let i = 0; i < MAX_BUFFER_CAPACITY; i++) {
      const cx = startX + i * (cellSize + gap);
      const cell = new Sprite(this.loader.getFrameTexture("ui_slot_cell_normal"));
      cell.anchor.set(0.5);
      cell.width = cellSize;
      cell.height = cellSize;
      cell.position.set(cx, SLOT_BAR_Y);
      cell.eventMode = "static";
      cell.cursor = "pointer";
      const idx = i;
      cell.on("pointertap", () => {
        if (!this.session) return;
        this.sound.unlock();
        if (idx >= this.session.unlockedBufferSlots) {
          this.handleUnlockSlotProp();
          return;
        }
        const item = this.session.bufferSlots[idx];
        if (item) {
          this.sound.playBufferInspect();
          this.showCategoryTooltip(idx, item.displayName);
        }
      });
      this.slotBarContainer.addChild(cell);
      this.slotCells.push(cell);

      const danger = new Sprite(this.loader.getFrameTexture("ui_slot_cell_danger"));
      danger.anchor.set(0.5);
      danger.width = cellSize + 4;
      danger.height = cellSize + 4;
      danger.position.set(cx, SLOT_BAR_Y);
      danger.visible = false;
      this.slotBarContainer.addChild(danger);
      this.slotDangerOverlay.push(danger);
    }

    this.slotItemSprites = new Container();
    this.slotBarContainer.addChild(this.slotItemSprites);

    // 3. Collapsible Hold Tray ("取出搁置区") tucked directly under the 7-slot bar
    this.holdTrayBg = new NineSliceSprite({
      texture: this.loader.getFrameTexture("ui_hold_tray_bg"),
      leftWidth: 24,
      topHeight: 20,
      rightWidth: 24,
      bottomHeight: 20,
      width: 680,
      height: 102,
    });
    this.holdTrayBg.position.set((DESIGN_WIDTH - 680) / 2, SLOT_BAR_Y + 80);
    this.holdTrayContainer.addChild(this.holdTrayBg);
    this.holdItemSprites = new Container();
    this.holdTrayContainer.addChild(this.holdItemSprites);
    this.holdTrayContainer.visible = false;

    // 4. Pointed white category tooltip bubble under buffer slots
    this.tooltipBg = new NineSliceSprite({
      texture: this.loader.getFrameTexture("ui_slot_category_tip"),
      leftWidth: 24,
      topHeight: 24,
      rightWidth: 24,
      bottomHeight: 16,
      width: 170,
      height: 68,
    });
    this.tooltipBg.position.set(-85, 0);
    this.tooltipText = new Text({
      text: "",
      style: new TextStyle({
        fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif",
        fontSize: 30,
        fontWeight: "800",
        fill: "#4A3525",
      }),
    });
    this.tooltipText.anchor.set(0.5, 0.5);
    this.tooltipText.position.set(0, 39);
    this.tooltipContainer.addChild(this.tooltipBg);
    this.tooltipContainer.addChild(this.tooltipText);
    this.tooltipContainer.visible = false;

    // 5. Dedicated Opaque Cozy Bottom Control Dock (guarantees ZERO overlap between buttons and scene items!)
    this.bottomDockContainer.position.set(0, this.bottomDockTop);
    const dockBg = new Graphics()
      .rect(0, -10, DESIGN_WIDTH, 10)
      .fill({ color: 0x261a10, alpha: 0.12 })
      .rect(0, 0, DESIGN_WIDTH, BOTTOM_DOCK_H + 10)
      .fill(0xf5e8d0)
      .rect(0, 0, DESIGN_WIDTH, 5)
      .fill(0x4a3525)
      .rect(0, 5, DESIGN_WIDTH, 4)
      .fill({ color: 0xfffbf2, alpha: 0.78 });
    this.bottomDockContainer.addChild(dockBg);

    // 6. Interactive Panoramic Scrollbar + Left/Right Off-Screen Target Wing Pills
    this.panBarContainer.position.set(0, this.panBarY);
    const trackBg = new Graphics()
      .roundRect(PAN_TRACK_LEFT, -12, PAN_TRACK_W, 24, 12)
      .fill({ color: 0x2a1e15, alpha: 0.48 })
      .stroke({ color: 0xfff5dc, width: 2.5, alpha: 0.72 });
    this.panBarContainer.addChild(trackBg);

    this.panThumbSprite = new NineSliceSprite({
      texture: this.loader.getFrameTexture("ui_box_count_pill"),
      leftWidth: 14,
      topHeight: 8,
      rightWidth: 14,
      bottomHeight: 8,
      width: 120,
      height: 20,
    });
    this.panThumbSprite.tint = 0xffe694;
    this.panThumbSprite.position.set(PAN_TRACK_LEFT + 3, -10);
    this.panBarContainer.addChild(this.panThumbSprite);

    const trackHit = new Graphics()
      .rect(PAN_TRACK_LEFT - 12, -26, PAN_TRACK_W + 24, 52)
      .fill({ color: 0x000000, alpha: 0.001 });
    trackHit.eventMode = "static";
    trackHit.cursor = "pointer";
    const scrubToGlobalX = (designX: number) => {
      const ratio = Math.max(0, Math.min(1, (designX - PAN_TRACK_LEFT) / PAN_TRACK_W));
      const { minX, maxX } = this.getCameraXBounds();
      this.camVelX = 0;
      this.camVelY = 0;
      this.camX = minX + (maxX - minX) * ratio;
      this.applyCameraTransform(true);
    };
    trackHit.on("pointerdown", (ev) => {
      this.sound.unlock();
      this.idleElapsedMs = 0;
      this.isScrubbingPanBar = true;
      const localPt = this.root.toLocal(ev.global);
      scrubToGlobalX(localPt.x);
      this.requestRender(2);
    });
    trackHit.on("globalpointermove", (ev) => {
      if (!this.isScrubbingPanBar) return;
      const localPt = this.root.toLocal(ev.global);
      scrubToGlobalX(localPt.x);
    });
    const endScrub = () => {
      if (!this.isScrubbingPanBar) return;
      this.isScrubbingPanBar = false;
      this.refreshPanoramicBar(true);
      this.requestRender(2);
    };
    trackHit.on("pointerup", endScrub);
    trackHit.on("pointerupoutside", endScrub);
    this.panBarContainer.addChild(trackHit);

    // Left quick-scroll wing pill ("◀ 3" or "◀")
    this.panLeftPill = new Container();
    this.panLeftPill.position.set(184, 0);
    this.panLeftPill.eventMode = "static";
    this.panLeftPill.cursor = "pointer";
    this.panLeftBg = new Graphics();
    this.panLeftPill.addChild(this.panLeftBg);
    this.panLeftText = new Text({
      text: "◀",
      style: new TextStyle({
        fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif",
        fontSize: 24,
        fontWeight: "900",
        fill: "#4A3525",
      }),
    });
    this.panLeftText.anchor.set(0.5);
    this.panLeftPill.addChild(this.panLeftText);
    this.panLeftPill.on("pointertap", () => {
      this.sound.unlock();
      this.sound.playPick();
      this.idleElapsedMs = 0;
      this.glideCameraX(this.camX - 780);
    });
    this.panBarContainer.addChild(this.panLeftPill);

    // Right quick-scroll wing pill ("3 ▶" or "▶")
    this.panRightPill = new Container();
    this.panRightPill.position.set(DESIGN_WIDTH - 184, 0);
    this.panRightPill.eventMode = "static";
    this.panRightPill.cursor = "pointer";
    this.panRightBg = new Graphics();
    this.panRightPill.addChild(this.panRightBg);
    this.panRightText = new Text({
      text: "▶",
      style: new TextStyle({
        fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif",
        fontSize: 24,
        fontWeight: "900",
        fill: "#4A3525",
      }),
    });
    this.panRightText.anchor.set(0.5);
    this.panRightPill.addChild(this.panRightText);
    this.panRightPill.on("pointertap", () => {
      this.sound.unlock();
      this.sound.playPick();
      this.idleElapsedMs = 0;
      this.glideCameraX(this.camX + 780);
    });
    this.panBarContainer.addChild(this.panRightPill);

    // 7. Bottom 4 Symmetrical Circular Prop Buttons tucked cleanly inside Bottom Control Dock
    this.propsContainer.position.set(0, this.propDockY);
    this.unlockSlotBtn = this.buildPropButton(
      "ui_btn_prop_circle",
      "ui_icon_unlock_slot",
      PROP_BTN_XS[0],
      0,
      0.95,
      () => this.handleUnlockSlotProp()
    );
    this.propsContainer.addChild(this.unlockSlotBtn.container);

    this.broomBtn = this.buildPropButton(
      "ui_btn_prop_circle_silver",
      "ui_icon_broom",
      PROP_BTN_XS[1],
      0,
      0.95,
      () => this.handleBroomHintProp()
    );
    this.propsContainer.addChild(this.broomBtn.container);

    this.takeoutBtn = this.buildPropButton(
      "ui_btn_prop_circle",
      "ui_icon_takeout",
      PROP_BTN_XS[2],
      0,
      0.95,
      () => this.handleTakeoutProp()
    );
    this.propsContainer.addChild(this.takeoutBtn.container);

    this.unlockBoxBtn = this.buildPropButton(
      "ui_btn_prop_circle",
      "ui_icon_unlock_box",
      PROP_BTN_XS[3],
      0,
      0.95,
      () => this.handleExtraBoxProp()
    );
    this.propsContainer.addChild(this.unlockBoxBtn.container);
  }

  private buildPropButton(
    circleFrame: string,
    iconFrame: string,
    x: number,
    y: number,
    scale: number,
    onClick: () => void
  ): PropBtnVisual {
    const c = new Container();
    c.position.set(x, y);
    c.scale.set(scale);
    c.eventMode = "static";
    c.cursor = "pointer";

    const circle = new Sprite(this.loader.getFrameTexture(circleFrame));
    circle.anchor.set(0.5);
    c.addChild(circle);

    const icon = new Sprite(this.loader.getFrameTexture(iconFrame));
    icon.anchor.set(0.5);
    icon.position.set(0, -2);
    icon.scale.set(0.95);
    c.addChild(icon);

    // Top-right dark charcoal reward camera circle (1:1 iOS look when using reward/coins)
    const camBadge = new Sprite(this.loader.getFrameTexture("ui_badge_reward_cam"));
    camBadge.anchor.set(0.5);
    camBadge.position.set(46, -46);
    c.addChild(camBadge);

    // Matching dark charcoal count circle (shown when player has free inventory/quota > 0 or maxed ✓)
    const countBadgeBg = new Graphics()
      .circle(46, -46, 23)
      .fill(0x231d1b)
      .stroke({ color: 0xffe478, width: 3 });
    c.addChild(countBadgeBg);

    const countBadgeText = new Text({
      text: "1",
      style: new TextStyle({
        fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif",
        fontSize: 24,
        fontWeight: "900",
        fill: "#FFE875",
      }),
    });
    countBadgeText.anchor.set(0.5, 0.5);
    countBadgeText.position.set(46, -46);
    c.addChild(countBadgeText);

    c.on("pointerdown", () => {
      c.scale.set(scale * 0.92);
      this.requestRender(2);
    });
    c.on("pointerupoutside", () => {
      c.scale.set(scale);
      this.requestRender(2);
    });
    c.on("pointertap", () => {
      c.scale.set(scale);
      this.sound.unlock();
      this.idleElapsedMs = 0;
      this.requestRender(2);
      onClick();
    });

    return { container: c, camBadge, countBadgeBg, countBadgeText, baseScale: scale };
  }

  private rebuildBoxesVisual(): void {
    this.boxBackLayer.removeChildren();
    this.boxFrontLayer.removeChildren();
    this.boxVisuals = [];
    this.lockedBoxContainer = null;
    if (!this.session) return;

    const activeCount = this.session.activeBoxes.length;
    const showLockedSlot = !this.session.extraBoxUnlocked && this.session.canUnlockExtraBox();
    const displaySlots = Math.max(3, activeCount + (showLockedSlot ? 1 : 0));
    const scaleFactor = displaySlots >= 4 ? 0.77 : 0.96;
    const boxW = 310 * scaleFactor;
    const spacing = displaySlots >= 4 ? 18 : 28;
    const totalW = displaySlots * boxW + (displaySlots - 1) * spacing;
    const startX = (DESIGN_WIDTH - totalW) / 2 + boxW / 2;

    for (let i = 0; i < activeCount; i++) {
      const cx = startX + i * (boxW + spacing);
      const cy = BOX_ROW_Y;

      const backC = new Container();
      backC.position.set(cx, cy);
      backC.scale.set(scaleFactor);

      const frontC = new Container();
      frontC.position.set(cx, cy);
      frontC.scale.set(scaleFactor);

      // Soft drop shadow behind floating cream box
      const boxShadow = new Graphics()
        .roundRect(-146, -78, 292, 178, 18)
        .fill({ color: 0x261a10, alpha: 0.26 });
      backC.addChild(boxShadow);

      const highlight = new Sprite(this.loader.getFrameTexture("ui_box_highlight"));
      highlight.anchor.set(0.5);
      highlight.alpha = 0;
      backC.addChild(highlight);

      const backSp = new Sprite(this.loader.getFrameTexture("ui_box_open_back"));
      backSp.anchor.set(0.5);
      backC.addChild(backSp);

      const frontSp = new Sprite(this.loader.getFrameTexture("ui_box_open_front"));
      frontSp.anchor.set(0.5);
      frontC.addChild(frontSp);

      const packedSp = new Sprite(this.loader.getFrameTexture("ui_box_packed"));
      packedSp.anchor.set(0.5);
      packedSp.visible = false;
      frontC.addChild(packedSp);

      const labelText = new Text({
        text: "",
        style: new TextStyle({
          fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif",
          fontSize: 42,
          fontWeight: "900",
          fill: "#5A3921",
        }),
      });
      labelText.anchor.set(0.5, 0.5);
      labelText.position.set(0, 12);
      frontC.addChild(labelText);

      // Mint-aqua count pill straddling the bottom border of the box (1:1 iOS position)
      const pillBg = new NineSliceSprite({
        texture: this.loader.getFrameTexture("ui_box_count_pill"),
        leftWidth: 18,
        topHeight: 12,
        rightWidth: 18,
        bottomHeight: 12,
        width: 140,
        height: 50,
      });
      pillBg.position.set(-70, 64);
      frontC.addChild(pillBg);

      const countText = new Text({
        text: "0/5",
        style: new TextStyle({
          fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif",
          fontSize: 32,
          fontWeight: "900",
          fill: "#2A241E",
        }),
      });
      countText.anchor.set(0.5, 0.5);
      countText.position.set(0, 89);
      frontC.addChild(countText);

      // Coral-orange top-left "装满 [📹]" instant-fill pill overlapping box rim (1:1 iOS!)
      const fillPillContainer = new Container();
      fillPillContainer.position.set(-86, -58);
      fillPillContainer.eventMode = "static";
      fillPillContainer.cursor = "pointer";

      const fillPillSp = new Sprite(this.loader.getFrameTexture("ui_box_fill_pill"));
      fillPillSp.anchor.set(0.5);
      fillPillContainer.addChild(fillPillSp);

      const fillPillTxt = new Text({
        text: "装满",
        style: new TextStyle({
          fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif",
          fontSize: 25,
          fontWeight: "900",
          fill: "#FFFFFF",
        }),
      });
      fillPillTxt.anchor.set(0.5, 0.5);
      fillPillTxt.position.set(0, -1);
      fillPillContainer.addChild(fillPillTxt);

      const slotIdx = i;
      fillPillContainer.on("pointerdown", () => {
        fillPillContainer.scale.set(0.92);
        this.requestRender(2);
      });
      fillPillContainer.on("pointerupoutside", () => {
        fillPillContainer.scale.set(1);
        this.requestRender(2);
      });
      fillPillContainer.on("pointertap", () => {
        fillPillContainer.scale.set(1);
        this.sound.unlock();
        this.idleElapsedMs = 0;
        this.requestRender(2);
        this.handleFillBoxProp(slotIdx);
      });
      frontC.addChild(fillPillContainer);

      this.boxBackLayer.addChild(backC);
      this.boxFrontLayer.addChild(frontC);

      const bv: BoxVisual = {
        slotIndex: i,
        backContainer: backC,
        frontContainer: frontC,
        backSprite: backSp,
        frontSprite: frontSp,
        packedSprite: packedSp,
        highlightSprite: highlight,
        labelText,
        pillBg,
        countText,
        fillPillContainer,
        centerX: cx,
        centerY: cy,
        scaleFactor,
        bounceTimer: 0,
        highlightTimer: 0,
      };
      this.boxVisuals.push(bv);
      this.syncSingleBoxVisual(bv, this.session.activeBoxes[i]);
    }

    // Render dark charcoal locked 3rd box ("广告解锁" + cam icon) when locked!
    if (showLockedSlot) {
      const lockIdx = activeCount;
      const cx = startX + lockIdx * (boxW + spacing);
      const cy = BOX_ROW_Y;

      const lockC = new Container();
      lockC.position.set(cx, cy);
      lockC.scale.set(scaleFactor);
      lockC.eventMode = "static";
      lockC.cursor = "pointer";

      const lockShadow = new Graphics()
        .roundRect(-146, -78, 292, 178, 18)
        .fill({ color: 0x16100b, alpha: 0.34 });
      lockC.addChild(lockShadow);

      const lockSp = new Sprite(this.loader.getFrameTexture("ui_box_locked"));
      lockSp.anchor.set(0.5);
      lockC.addChild(lockSp);

      const lockTxt = new Text({
        text: "点击解锁",
        style: new TextStyle({
          fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif",
          fontSize: 30,
          fontWeight: "700",
          fill: "#E8E0D8",
        }),
      });
      lockTxt.anchor.set(0.5, 0.5);
      lockTxt.position.set(0, -4);
      lockC.addChild(lockTxt);

      lockC.on("pointerdown", () => {
        lockC.scale.set(scaleFactor * 0.94);
        this.requestRender(2);
      });
      lockC.on("pointerupoutside", () => {
        lockC.scale.set(scaleFactor);
        this.requestRender(2);
      });
      lockC.on("pointertap", () => {
        lockC.scale.set(scaleFactor);
        this.sound.unlock();
        this.idleElapsedMs = 0;
        this.requestRender(2);
        this.handleExtraBoxProp();
      });

      this.boxFrontLayer.addChild(lockC);
      this.lockedBoxContainer = lockC;
    }
    this.requestRender(2);
  }

  private syncSingleBoxVisual(bv: BoxVisual, box: ActiveBoxState | null): void {
    if (!box) {
      bv.backContainer.alpha = 0.25;
      bv.frontContainer.alpha = 0.25;
      bv.frontSprite.visible = true;
      bv.packedSprite.visible = false;
      bv.labelText.text = "已完成";
      bv.pillBg.visible = false;
      bv.countText.visible = false;
      bv.fillPillContainer.visible = false;
      return;
    }
    bv.backContainer.alpha = 1;
    bv.frontContainer.alpha = 1;
    bv.frontSprite.visible = true;
    bv.packedSprite.visible = false;
    bv.labelText.text = box.displayName;
    // Scale down font slightly for 4-character category names like "体育用品" / "电脑配件"
    bv.labelText.style.fontSize = box.displayName.length >= 4 ? 36 : 44;
    bv.pillBg.visible = true;
    bv.countText.visible = true;
    bv.countText.text = `${box.settledCount}/${box.targetCount}`;
    bv.fillPillContainer.visible = !box.fillingFull;
  }

  private createSceneItemVisual(item: {
    instanceId: string;
    frameName: string;
    categoryId: string;
    x: number;
    y: number;
    rotationDeg: number;
    scale: number;
    zIndex: number;
  }): void {
    const tex = this.loader.getFrameTexture(item.frameName);
    const rotRad = (item.rotationDeg * Math.PI) / 180;

    // Pure 2-sprite container sharing the same atlas texture so all 200+ scene items + contact shadows batch into 1 WebGL draw call!
    const container = new Container();
    container.position.set(item.x, item.y);
    container.zIndex = item.zIndex;

    const aoShadow = new Sprite(tex);
    aoShadow.anchor.set(0.5);
    aoShadow.position.set(3.5, 6.5);
    aoShadow.rotation = rotRad;
    aoShadow.scale.set(item.scale * 1.02, item.scale * 0.97);
    aoShadow.tint = 0x1a1008;
    aoShadow.alpha = 0.25;

    const sprite = new Sprite(tex);
    sprite.anchor.set(0.5);
    sprite.position.set(0, 0);
    sprite.rotation = rotRad;
    sprite.scale.set(item.scale);

    container.addChild(aoShadow, sprite);
    this.itemLayer.addChild(container);

    this.sceneVisuals.set(item.instanceId, {
      instanceId: item.instanceId,
      frameName: item.frameName,
      categoryId: item.categoryId,
      container,
      aoShadow,
      sprite,
      baseX: item.x,
      baseY: item.y,
      baseRotRad: rotRad,
      baseScale: item.scale,
      zIndex: item.zIndex,
      shakeRemaining: 0,
      targetTint: 0xffffff,
    });
  }

  private refreshAllOcclusionTints(): void {
    if (!this.session) return;
    for (const [id, vis] of this.sceneVisuals) {
      const st = this.session.getOcclusionState(id);
      const depth = st?.depth ?? 0;
      vis.targetTint = this.session.occlusion.getTintForDepth(depth);
      vis.sprite.tint = vis.targetTint;
    }
  }

  private handleSceneItemTap(instanceId: string): void {
    if (!this.session || this.editorModeActive || this.isVictoryCompareMode) return;
    const vis = this.sceneVisuals.get(instanceId);
    if (!vis) return;

    const pick = this.session.pickSceneItem(instanceId);
    if (pick.action === "ignored") return;

    if (pick.action === "blocked") {
      this.sound.playBlocked();
      vis.shakeRemaining = 200;
      for (const bId of pick.directBlockers ?? []) {
        this.flashBlockerHighlight(bId);
      }
      this.requestRender(2);
      this.callbacks.onTutorialEvent?.("blocked");
      return;
    }

    if (pick.action === "rejected_full") {
      this.sound.playFail();
      this.callbacks.onFailed();
      return;
    }

    // Clear active hint glow if player tapped the hinted item (or any item during idle hint)
    this.idleElapsedMs = 0;
    if (this.hintTargetId === instanceId || this.isIdleHint) {
      this.clearHintSpotlight();
    }

    this.sound.playPick();

    // Remove visual from scene stack
    const worldX = vis.baseX;
    const worldY = vis.baseY;
    const startDesign = this.sceneWorldToDesign(worldX, worldY);
    const frameName = vis.frameName;
    const startRot = vis.baseRotRad;
    const startScale = vis.baseScale * this.camZoom;

    this.itemLayer.removeChild(vis.container);
    vis.container.destroy({ children: true });
    this.sceneVisuals.delete(instanceId);

    // Immediately lighten newly unlocked lower items & update panoramic off-screen target indicators!
    this.refreshAllOcclusionTints();
    this.refreshPanoramicBar(true);
    this.requestRender(2);

    // Lazily pre-warm clean victory background only when approaching level end
    if (this.session.getRemainingSceneItemCount() <= 14) {
      void this.loader.loadCleanBg(this.session.level.sceneId);
    }

    // Spawn green check mark & pickup glow in scene
    if (pick.action === "to_box") {
      this.spawnPickupCheck(worldX, worldY);
      this.callbacks.onTutorialEvent?.("picked_to_box");
      this.flyItemToBox(
        frameName,
        startDesign.x,
        startDesign.y,
        startRot,
        startScale,
        pick.targetBoxSlot!
      );
    } else if (pick.action === "to_buffer") {
      this.callbacks.onTutorialEvent?.("picked_to_buffer");
      const targetIdx = Math.min(
        this.session.unlockedBufferSlots - 1,
        pick.targetBufferIndex ?? 0
      );
      this.flyItemToBuffer(
        instanceId,
        frameName,
        startDesign.x,
        startDesign.y,
        startRot,
        startScale,
        targetIdx
      );
    }
  }

  private flyItemToBox(
    frameName: string,
    startX: number,
    startY: number,
    startRot: number,
    startScale: number,
    slotIndex: number
  ): void {
    const bv = this.boxVisuals[slotIndex];
    if (!bv) return;
    const tex = this.loader.getFrameTexture(frameName);
    const fly = new Sprite(tex);
    fly.anchor.set(0.5);
    fly.position.set(startX, startY);
    fly.rotation = startRot;
    fly.scale.set(startScale);
    this.flyingLayer.addChild(fly);

    const endX = bv.centerX;
    const mouthY = bv.centerY - 72 * bv.scaleFactor;
    const sinkY = bv.centerY + 18 * bv.scaleFactor;
    const ctrlX = (startX + endX) * 0.5;
    const ctrlY = Math.min(startY, mouthY) - 130;
    const targetScale = (95 / Math.max(tex.width || 100, tex.height || 100)) * bv.scaleFactor;

    this.addTween(
      310,
      (rawT) => {
        if (rawT < 0.78) {
          const t = easeOutCubic(rawT / 0.78);
          const u = 1 - t;
          fly.x = u * u * startX + 2 * u * t * ctrlX + t * t * endX;
          fly.y = u * u * startY + 2 * u * t * ctrlY + t * t * mouthY;
          fly.rotation = startRot * (1 - t);
          fly.scale.set(startScale + (targetScale - startScale) * t);
        } else {
          // Vertical drop straight into the open box mouth behind ui_box_open_front!
          const t = (rawT - 0.78) / 0.22;
          fly.x = endX;
          fly.y = mouthY + (sinkY - mouthY) * t;
          fly.alpha = 1 - t * 0.4;
        }
      },
      () => {
        this.flyingLayer.removeChild(fly);
        fly.destroy();
        if (!this.session) return;

        const boxBefore = this.session.activeBoxes[slotIndex];
        const nextStep = (boxBefore?.settledCount ?? 0) + 1;
        this.sound.playBoxDeposit(nextStep, boxBefore?.targetCount ?? 6);

        bv.bounceTimer = 200;
        bv.highlightTimer = 260;
        this.spawnSparkles(bv.centerX, bv.centerY - 40, 4);

        const settle = this.session.settleIntoBox(slotIndex);
        this.handleSettleEffects(settle, slotIndex);
      }
    );
  }

  private flyItemToBuffer(
    instanceId: string,
    frameName: string,
    startX: number,
    startY: number,
    startRot: number,
    startScale: number,
    previewSlotIndex: number
  ): void {
    const cell = this.slotCells[previewSlotIndex] ?? this.slotCells[0];
    const endX = cell.x;
    const endY = cell.y;
    const tex = this.loader.getFrameTexture(frameName);
    const fly = new Sprite(tex);
    fly.anchor.set(0.5);
    fly.position.set(startX, startY);
    fly.rotation = startRot;
    fly.scale.set(startScale);
    this.hudFxLayer.addChild(fly);

    const ctrlX = (startX + endX) * 0.5;
    const ctrlY = Math.min(startY, endY) - 90;
    const targetScale = 88 / Math.max(tex.width || 100, tex.height || 100);

    this.addTween(
      260,
      (rawT) => {
        const t = easeOutCubic(rawT);
        const u = 1 - t;
        fly.x = u * u * startX + 2 * u * t * ctrlX + t * t * endX;
        fly.y = u * u * startY + 2 * u * t * ctrlY + t * t * endY;
        fly.rotation = startRot * (1 - t);
        fly.scale.set(startScale + (targetScale - startScale) * t);
      },
      () => {
        this.hudFxLayer.removeChild(fly);
        fly.destroy();
        if (!this.session) return;

        this.sound.playBufferDeposit();
        const settle = this.session.settleIntoBuffer(instanceId);
        this.refreshBufferVisual();
        if (settle.tooltipSlotIndex != null && settle.tooltipDisplayName) {
          this.showCategoryTooltip(settle.tooltipSlotIndex, settle.tooltipDisplayName);
        }
        if (this.session.bufferSlots.length >= Math.max(3, this.session.unlockedBufferSlots - 1)) {
          this.callbacks.onTutorialEvent?.("buffer_high");
        }
        if (settle.bufferFullWarning) {
          this.sound.playDangerTick();
        }
        this.handleSettleEffects(settle);
      }
    );
  }

  private handleSettleEffects(settle: SettleResult, touchedBoxSlot?: number): void {
    if (!this.session) return;

    if (settle.boxClearedSlot != null) {
      const slot = settle.boxClearedSlot;
      const bv = this.boxVisuals[slot];
      this.sound.playBoxClear(settle.comboCount);
      this.animateBoxClearAndPop(bv, settle.poppedNewBox ?? null, settle.comboCount);
    } else if (touchedBoxSlot != null) {
      const bv = this.boxVisuals[touchedBoxSlot];
      if (bv) {
        this.syncSingleBoxVisual(bv, this.session.activeBoxes[touchedBoxSlot]);
      }
    }

    if (settle.autoTransfers.length > 0) {
      this.refreshBufferVisual();
      this.refreshHoldTrayVisual();
      this.executeAutoTransfers(settle.autoTransfers);
    }

    if (this.lockedBoxContainer) {
      this.lockedBoxContainer.visible = this.session.canUnlockExtraBox();
    }
    this.refreshPropsBadges();
    this.refreshPanoramicBar(true);
    this.requestRender(2);
    this.callbacks.onStateChanged();

    if (settle.victory) {
      void this.playVictoryWipeSequence();
    } else if (settle.gameOver) {
      this.sound.playFail();
      this.callbacks.onFailed();
    }
  }

  private executeAutoTransfers(transfers: AutoCollectTransfer[]): void {
    transfers.forEach((tr, idx) => {
      const startX =
        tr.source === "buffer"
          ? DESIGN_WIDTH / 2 + (Math.random() - 0.5) * 320
          : DESIGN_WIDTH / 2 + (Math.random() - 0.5) * 240;
      const startY = tr.source === "buffer" ? SLOT_BAR_Y : SLOT_BAR_Y + 125;

      const launch = () => {
        this.sound.playAutoCollectFly(idx);
        const tex = this.loader.getFrameTexture(tr.item.frameName);
        const startScale = 88 / Math.max(tex.width || 100, tex.height || 100);
        this.flyItemToBox(tr.item.frameName, startX, startY, 0, startScale, tr.targetBoxSlot);
      };

      if (tr.delayMs <= 0) {
        launch();
      } else {
        this.addTween(tr.delayMs, () => {}, launch);
      }
    });
  }

  private animateBoxClearAndPop(
    bv: BoxVisual,
    newBox: ActiveBoxState | null,
    comboCount: number
  ): void {
    bv.frontSprite.visible = false;
    bv.packedSprite.visible = true;
    bv.labelText.visible = false;
    bv.pillBg.visible = false;
    bv.countText.visible = false;
    bv.fillPillContainer.visible = false;

    this.spawnBurstParticles(bv.centerX, bv.centerY - 20, 14);
    if (comboCount >= 2) {
      this.spawnComboFloatText(bv.centerX, bv.centerY - 10, `Combo ×${comboCount}!`);
    }

    const baseY = bv.centerY;
    this.addTween(
      260,
      (t) => {
        const e = easeOutCubic(t);
        bv.frontContainer.y = baseY - 60 * e;
        bv.backContainer.y = baseY - 60 * e;
        bv.frontContainer.alpha = 1 - e;
        bv.backContainer.alpha = 1 - e;
      },
      () => {
        bv.labelText.visible = true;
        this.syncSingleBoxVisual(bv, newBox);
        if (newBox) {
          this.sound.playNewBoxSpawn();
          bv.frontContainer.y = baseY - 100;
          bv.backContainer.y = baseY - 100;
          bv.frontContainer.alpha = 1;
          bv.backContainer.alpha = 1;
          this.addTween(220, (t) => {
            const y = baseY - 100 * (1 - easeOutBack(t));
            bv.frontContainer.y = y;
            bv.backContainer.y = y;
          });
        } else {
          bv.frontContainer.y = baseY;
          bv.backContainer.y = baseY;
        }
      }
    );
  }

  private refreshBufferVisual(): void {
    this.slotItemSprites.removeChildren();
    if (!this.session) return;

    const normalTex = this.loader.getFrameTexture("ui_slot_cell_normal");
    const lockedTex = this.loader.getFrameTexture("ui_slot_cell_locked");
    for (let i = 0; i < this.slotCells.length; i++) {
      const unlocked = i < this.session.unlockedBufferSlots;
      this.slotCells[i].texture = unlocked ? normalTex : lockedTex;
    }

    const items = this.session.bufferSlots;
    for (let i = 0; i < items.length && i < this.slotCells.length; i++) {
      const it = items[i];
      const cell = this.slotCells[i];
      const tex = this.loader.getFrameTexture(it.frameName);
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      const sc = 88 / Math.max(tex.width || 100, tex.height || 100);
      sp.scale.set(sc);
      sp.position.set(cell.x, cell.y);
      this.slotItemSprites.addChild(sp);
    }

    if (this.session.bufferSlots.length >= this.session.unlockedBufferSlots - 1) {
      this.dangerPulseMs = 2200;
    }
    this.requestRender(2);
  }

  private refreshHoldTrayVisual(): void {
    this.holdItemSprites.removeChildren();
    if (!this.session) return;

    const items = this.session.holdTrayItems;
    this.holdTrayContainer.visible = items.length > 0;
    if (items.length === 0) {
      this.requestRender(2);
      return;
    }

    const trayY = SLOT_BAR_Y + 129;
    const step = 98;
    const startX = DESIGN_WIDTH / 2 - ((items.length - 1) * step) / 2;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const tex = this.loader.getFrameTexture(it.frameName);
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      const sc = 76 / Math.max(tex.width || 100, tex.height || 100);
      sp.scale.set(sc);
      sp.position.set(startX + i * step, trayY);
      this.holdItemSprites.addChild(sp);
    }
    this.requestRender(2);
  }

  private showCategoryTooltip(slotIndex: number, displayName: string): void {
    const cell = this.slotCells[slotIndex];
    if (!cell) return;
    this.tooltipText.text = displayName;
    const w = Math.max(132, displayName.length * 34 + 46);
    this.tooltipBg.width = w;
    this.tooltipBg.x = -w / 2;
    this.tooltipContainer.position.set(
      Math.max(w / 2 + 20, Math.min(DESIGN_WIDTH - w / 2 - 20, cell.x)),
      SLOT_BAR_Y + 68
    );
    this.tooltipContainer.visible = true;
    this.tooltipContainer.alpha = 1;
    this.tooltipTimer = 1800;
    this.requestRender(2);
  }

  private syncPropButtonBadge(
    btn: PropBtnVisual,
    _reason: StagePropReason,
    enabled: boolean,
    maxedOut: boolean
  ): void {
    // Ad/coin gating disabled: hide video-camera & cost badges; only show "✓" once maxed out
    btn.camBadge.visible = false;
    if (maxedOut) {
      btn.countBadgeBg.visible = true;
      btn.countBadgeText.visible = true;
      btn.countBadgeText.text = "✓";
      btn.container.alpha = 0.48;
      return;
    }
    btn.countBadgeBg.visible = false;
    btn.countBadgeText.visible = false;
    btn.container.alpha = enabled ? 1 : 0.5;
  }

  private refreshPropsBadges(): void {
    if (!this.session) return;
    const canUnlockSlot = this.session.canUnlockBufferSlot();
    this.syncPropButtonBadge(
      this.unlockSlotBtn,
      "unlock_slot",
      canUnlockSlot,
      this.session.unlockedBufferSlots >= MAX_BUFFER_CAPACITY
    );
    this.syncPropButtonBadge(
      this.broomBtn,
      "hint",
      this.session.status === "playing",
      false
    );
    this.syncPropButtonBadge(
      this.takeoutBtn,
      "takeout",
      this.session.canUseTakeout(),
      false
    );
    const canUnlockBox = this.session.canUnlockExtraBox();
    this.syncPropButtonBadge(
      this.unlockBoxBtn,
      "extra_box",
      canUnlockBox,
      this.session.extraBoxUnlocked
    );
  }

  private handleUnlockSlotProp(): void {
    if (!this.session || !this.session.canUnlockBufferSlot()) {
      this.sound.playBlocked();
      this.callbacks.onShowToast?.("全部 7 个暂存槽位已解锁！");
      return;
    }
    if (!this.callbacks.onRequestProp("unlock_slot")) return;
    const unlockedIdx = this.session.unlockBufferSlot();
    if (unlockedIdx == null) return;

    this.sound.playUnlock();
    this.refreshBufferVisual();
    this.refreshPropsBadges();
    this.callbacks.onStateChanged();

    const cell = this.slotCells[unlockedIdx];
    if (cell) {
      const baseW = 116;
      this.addTween(260, (t) => {
        const sc = 0.72 + 0.28 * easeOutBack(t);
        cell.width = baseW * sc;
        cell.height = baseW * sc;
      });
      this.spawnSparkles(cell.x, cell.y, 8);
    }
    this.callbacks.onShowToast?.(`🔓 已解锁第 ${unlockedIdx + 1} 个暂存槽位！`);
  }

  private handleFillBoxProp(slotIndex: number): void {
    if (!this.session || !this.session.canFillBoxInstantly(slotIndex)) {
      this.sound.playBlocked();
      return;
    }
    if (!this.callbacks.onRequestProp("fill_box")) return;

    const bv = this.boxVisuals[slotIndex];
    const boxName = this.session.activeBoxes[slotIndex]?.displayName ?? "收纳箱";
    const { transfers } = this.session.fillBoxInstantly(slotIndex);
    if (transfers.length === 0) return;

    this.sound.playFillBox();
    if (bv) bv.fillPillContainer.visible = false;

    const launches: Array<{
      frameName: string;
      startX: number;
      startY: number;
      startRot: number;
      startScale: number;
    }> = [];

    for (const tr of transfers) {
      if (this.hintTargetId === tr.instanceId) {
        this.clearHintSpotlight();
      }
      if (tr.source === "scene") {
        const vis = this.sceneVisuals.get(tr.instanceId);
        if (vis) {
          const startDesign = this.sceneWorldToDesign(vis.baseX, vis.baseY);
          launches.push({
            frameName: tr.frameName,
            startX: startDesign.x,
            startY: startDesign.y,
            startRot: vis.baseRotRad,
            startScale: vis.baseScale * this.camZoom,
          });
          this.spawnPickupCheck(vis.baseX, vis.baseY);
          this.itemLayer.removeChild(vis.container);
          vis.container.destroy({ children: true });
          this.sceneVisuals.delete(tr.instanceId);
          continue;
        }
      }
      const tex = this.loader.getFrameTexture(tr.frameName);
      launches.push({
        frameName: tr.frameName,
        startX: DESIGN_WIDTH / 2 + (Math.random() - 0.5) * 320,
        startY: tr.source === "hold" ? SLOT_BAR_Y + 125 : SLOT_BAR_Y,
        startRot: 0,
        startScale: 88 / Math.max(tex.width || 100, tex.height || 100),
      });
    }

    this.refreshAllOcclusionTints();
    this.refreshBufferVisual();
    this.refreshHoldTrayVisual();
    this.refreshPropsBadges();
    this.refreshPanoramicBar(true);
    if (this.session.getRemainingSceneItemCount() <= 14) {
      void this.loader.loadCleanBg(this.session.level.sceneId);
    }
    this.requestRender(2);
    this.callbacks.onShowToast?.(`✨ 一键装满「${boxName}」！`);

    launches.forEach((entry, idx) => {
      const delayMs = idx * 55;
      const fire = () => {
        this.flyItemToBox(
          entry.frameName,
          entry.startX,
          entry.startY,
          entry.startRot,
          entry.startScale,
          slotIndex
        );
      };
      if (delayMs === 0) fire();
      else this.addTween(delayMs, () => {}, fire);
    });
  }

  private handleTakeoutProp(): void {
    if (!this.session || !this.session.canUseTakeout()) {
      this.sound.playBlocked();
      this.callbacks.onShowToast?.("暂存栏为空，无需取出");
      return;
    }
    if (!this.callbacks.onRequestProp("takeout")) return;
    const moved = this.session.useTakeout();
    if (moved.length > 0) {
      this.sound.playTakeout();
      this.refreshBufferVisual();
      this.refreshHoldTrayVisual();
      this.refreshPropsBadges();
      this.callbacks.onStateChanged();
      this.spawnSparkles(DESIGN_WIDTH / 2, SLOT_BAR_Y + 110, 8);
    }
  }

  private handleBroomHintProp(): void {
    if (!this.session || this.session.status !== "playing") return;
    if (this.hintTargetId && !this.isIdleHint) return; // Already showing active paid hint
    const preview = this.session.getHintRecommendation();
    if (preview.kind === "none") {
      this.sound.playBlocked();
      return;
    }
    if (!this.callbacks.onRequestProp("hint")) return;

    const rec = this.session.useBroomSweepAndHint();
    const focusId = rec.targetInstanceId ?? rec.blockerInstanceId;
    if (!focusId) return;
    const vis = this.sceneVisuals.get(focusId);
    if (!vis) return;

    this.sound.playBroomSweep();

    // If Broom swept a buried item onto the top surface, raise its interleaved container zIndex to top!
    if (rec.sweptToSurface) {
      let maxZ = 1;
      for (const v of this.sceneVisuals.values()) {
        if (v.zIndex > maxZ) maxZ = v.zIndex;
      }
      vis.zIndex = maxZ + 1;
      vis.container.zIndex = vis.zIndex;
      this.itemLayer.sortChildren();
      this.refreshAllOcclusionTints();
      const baseS = vis.baseScale;
      this.addTween(300, (t) => {
        vis.sprite.scale.set(baseS * (1 + Math.sin(t * Math.PI) * 0.24));
      });
    }

    this.applyGoldenSilhouetteGlow(focusId, false);
    this.callbacks.onShowToast?.(
      rec.sweptToSurface
        ? `🧹 已将「${rec.categoryName}」清扫至表层并高亮！`
        : `✨ 已为您点亮目标「${rec.categoryName}」`
    );

    // Smoothly pan camera to frame the glowing object comfortably
    const startX = this.camX;
    const startY = this.camY;
    const startZoom = this.camZoom;
    const goalZoom = Math.min(this.maxZoom, Math.max(this.camZoom, 1.02));
    this.camVelX = 0;
    this.camVelY = 0;

    this.addTween(340, (rawT) => {
      const t = easeOutCubic(rawT);
      this.camX = startX + (vis.baseX - startX) * t;
      this.camY = startY + (vis.baseY - startY) * t;
      this.camZoom = startZoom + (goalZoom - startZoom) * t;
      this.applyCameraTransform(true);
    });

    this.refreshPropsBadges();
  }

  private handleExtraBoxProp(): void {
    if (!this.session || !this.session.canUnlockExtraBox()) {
      this.sound.playBlocked();
      if (this.session?.extraBoxUnlocked) {
        this.callbacks.onShowToast?.("第 3 个收纳箱位已解锁！");
      }
      return;
    }
    if (!this.callbacks.onRequestProp("extra_box")) return;
    this.sound.playUnlock();
    const { newBox, autoTransfers } = this.session.unlockExtraBox();
    this.rebuildBoxesVisual();
    this.refreshPropsBadges();
    this.refreshPanoramicBar(true);
    const unlockedBv = this.boxVisuals[this.boxVisuals.length - 1];
    if (unlockedBv) {
      unlockedBv.bounceTimer = 260;
      unlockedBv.highlightTimer = 360;
      this.spawnSparkles(unlockedBv.centerX, unlockedBv.centerY, 10);
    }
    if (newBox) {
      this.callbacks.onShowToast?.(`📦 已解锁第 ${this.boxVisuals.length} 个收纳箱「${newBox.displayName}」！`);
    }
    if (autoTransfers.length > 0) {
      this.refreshBufferVisual();
      this.refreshHoldTrayVisual();
      this.executeAutoTransfers(autoTransfers);
    }
    this.callbacks.onStateChanged();
  }

  /**
   * Renders a lightweight single-sprite warm golden contour glow hugging the item silhouette.
   * Pulses gently for 2.4s then holds steady at 0 FPS GPU cost so mobile devices stay cool!
   */
  private applyGoldenSilhouetteGlow(instanceId: string, isIdle: boolean): void {
    this.clearHintSpotlight();
    const vis = this.sceneVisuals.get(instanceId);
    if (!vis || !vis.container.parent) return;

    const glowC = new Container();
    glowC.position.set(0, 0);

    const halo = new Sprite(vis.sprite.texture);
    halo.anchor.set(0.5);
    halo.rotation = vis.baseRotRad;
    halo.scale.set(vis.baseScale * 1.13);
    halo.tint = 0xffe45c;
    halo.alpha = 0.78;
    glowC.addChild(halo);

    const spriteIdx = vis.container.getChildIndex(vis.sprite);
    vis.container.addChildAt(glowC, Math.max(0, spriteIdx));

    this.hintGlowContainer = glowC;
    this.hintGlowHalo = halo;
    this.hintGlowBaseScale = vis.baseScale;
    this.hintGlowPulseMs = 2400;
    this.hintTargetId = instanceId;
    this.isIdleHint = isIdle;
    this.requestRender(2);
  }

  private clearHintSpotlight(): void {
    if (this.hintGlowContainer) {
      this.hintGlowContainer.parent?.removeChild(this.hintGlowContainer);
      this.hintGlowContainer.destroy({ children: true });
      this.hintGlowContainer = null;
      this.requestRender(2);
    }
    this.hintGlowHalo = null;
    this.hintGlowPulseMs = 0;
    this.hintTargetId = null;
    this.isIdleHint = false;
  }

  private async playVictoryWipeSequence(): Promise<void> {
    if (!this.session) return;
    const activeLevelId = this.session.level.levelId;
    const sceneId = this.session.level.sceneId;

    // Lazily ensure clean room background is loaded before sweeping the wipe beam
    try {
      const cleanTex = await this.loader.loadCleanBg(sceneId);
      if (!this.session || this.session.level.levelId !== activeLevelId) return;
      this.bgCleanSprite.texture = cleanTex;
    } catch {
      if (!this.session || this.session.level.levelId !== activeLevelId) return;
      this.bgCleanSprite.texture = this.bgBaseSprite.texture;
    }

    this.sound.playVictory(this.session.computeStars());
    this.clearHintSpotlight();
    this.requestRender(3);

    // Smoothly fade HUD & reset camera to full room showcase
    const startZoom = this.camZoom;
    const startX = this.camX;
    const startY = this.camY;
    const goalZoom = Math.max(this.minZoom, this.stageHeight / SCENE_H);

    this.bgCleanSprite.visible = true;
    this.cleanMask.visible = true;
    this.cleanMask.clear();
    this.bgCleanSprite.mask = this.cleanMask;

    const beam = new Sprite(this.loader.getFrameTexture("fx_clean_wipe_beam"));
    beam.anchor.set(0.5);
    beam.height = SCENE_H * 1.4;
    beam.width = 360;
    beam.rotation = 0.22;
    beam.position.set(-200, SCENE_H / 2);
    this.sceneFxLayer.addChild(beam);

    this.addTween(400, (t) => {
      const e = easeOutCubic(t);
      this.hudRoot.alpha = 1 - e;
      this.camZoom = startZoom + (goalZoom - startZoom) * e;
      this.camX = startX + (SCENE_W * 0.5 - startX) * e;
      this.camY = startY + (SCENE_H * 0.5 - startY) * e;
      this.applyCameraTransform(false);
    });

    this.addTween(
      880,
      (rawT) => {
        const e = easeOutCubic(rawT);
        const sweepX = -200 + (SCENE_W + 400) * e;
        beam.x = sweepX;
        this.cleanMask.clear();
        this.cleanMask.rect(0, 0, Math.max(0, sweepX), SCENE_H).fill(0xffffff);
      },
      () => {
        this.sceneFxLayer.removeChild(beam);
        beam.destroy();
        this.isVictoryCompareMode = true;
        this.setCompareSplitRatio(1.0);
        this.hudRoot.visible = false;
        if (this.session) {
          this.callbacks.onVictory(
            this.session.computeStars(),
            Math.round(this.session.elapsedSec),
            this.session.maxCombo
          );
        }
      }
    );
  }

  private spawnPickupCheck(wx: number, wy: number): void {
    const check = new Sprite(this.loader.getFrameTexture("fx_pick_check_green"));
    check.anchor.set(0.5);
    check.position.set(wx, wy);
    check.scale.set(0.6);
    this.sceneFxLayer.addChild(check);

    const glow = new Sprite(this.loader.getFrameTexture("fx_pick_glow_ring"));
    glow.anchor.set(0.5);
    glow.position.set(wx, wy);
    glow.scale.set(0.5);
    this.sceneFxLayer.addChild(glow);

    this.addTween(
      260,
      (t) => {
        check.scale.set(0.6 + 0.55 * easeOutBack(t));
        check.alpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
        glow.scale.set(0.5 + 1.1 * easeOutCubic(t));
        glow.alpha = 1 - t;
      },
      () => {
        this.sceneFxLayer.removeChild(check);
        this.sceneFxLayer.removeChild(glow);
        check.destroy();
        glow.destroy();
      }
    );
  }

  private flashBlockerHighlight(blockerId: string): void {
    const bVis = this.sceneVisuals.get(blockerId);
    if (!bVis) return;
    const pulse = new Sprite(this.loader.getFrameTexture("fx_blocker_outline_pulse"));
    pulse.anchor.set(0.5);
    pulse.position.set(bVis.baseX, bVis.baseY);
    const sz = Math.max(bVis.sprite.width, bVis.sprite.height) * 1.1;
    pulse.width = sz;
    pulse.height = sz;
    this.sceneFxLayer.addChild(pulse);

    this.addTween(
      340,
      (t) => {
        pulse.alpha = Math.sin(t * Math.PI) * 0.88;
      },
      () => {
        this.sceneFxLayer.removeChild(pulse);
        pulse.destroy();
      }
    );
  }

  private spawnSparkles(x: number, y: number, count: number): void {
    const tex = this.loader.getFrameTexture("fx_star_sparkle");
    for (let i = 0; i < count; i++) {
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      sp.position.set(x, y);
      sp.scale.set(0.35 + Math.random() * 0.35);
      this.hudFxLayer.addChild(sp);
      const ang = Math.random() * Math.PI * 2;
      const spd = 120 + Math.random() * 200;
      this.particles.push({
        sprite: sp,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        vr: (Math.random() - 0.5) * 6,
        gravity: 340,
        life: 0,
        maxLife: 420 + Math.random() * 180,
      });
    }
  }

  private spawnBurstParticles(x: number, y: number, count: number): void {
    const frames = [
      "fx_confetti_pink",
      "fx_confetti_yellow",
      "fx_confetti_cyan",
      "fx_confetti_green",
    ];
    for (let i = 0; i < count; i++) {
      const tex = this.loader.getFrameTexture(frames[i % frames.length]);
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      sp.position.set(x + (Math.random() - 0.5) * 80, y);
      sp.scale.set(0.85 + Math.random() * 0.4);
      this.hudFxLayer.addChild(sp);
      const ang = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
      const spd = 180 + Math.random() * 280;
      this.particles.push({
        sprite: sp,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vr: (Math.random() - 0.5) * 10,
        gravity: 560,
        life: 0,
        maxLife: 560 + Math.random() * 240,
      });
    }
    const puff = new Sprite(this.loader.getFrameTexture("fx_pack_puff"));
    puff.anchor.set(0.5);
    puff.position.set(x, y);
    puff.scale.set(0.8);
    this.hudFxLayer.addChild(puff);
    this.addTween(
      300,
      (t) => {
        puff.scale.set(0.8 + 1.0 * easeOutCubic(t));
        puff.alpha = (1 - t) * 0.85;
      },
      () => {
        this.hudFxLayer.removeChild(puff);
        puff.destroy();
      }
    );
  }

  private spawnComboFloatText(x: number, y: number, label: string): void {
    const txt = new Text({
      text: label,
      style: new TextStyle({
        fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif",
        fontSize: 48,
        fontWeight: "900",
        fill: "#FFE766",
        stroke: { color: "#4A3525", width: 8, join: "round" },
      }),
    });
    txt.anchor.set(0.5);
    txt.position.set(x, y);
    this.hudFxLayer.addChild(txt);
    this.addTween(
      760,
      (t) => {
        txt.y = y - 95 * easeOutCubic(t);
        txt.scale.set(t < 0.25 ? 0.6 + 0.55 * easeOutBack(t / 0.25) : 1.15);
        txt.alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
      },
      () => {
        this.hudFxLayer.removeChild(txt);
        txt.destroy();
      }
    );
  }

  private bindInputEvents(): void {
    const canvas = this.app.canvas;

    // Suppress mobile WebKit/Blink long-press text loupe, callout bar & context menu on canvas
    // (PointerEvent pointerdown/pointermove/pointerup still fire normally!)
    canvas.addEventListener(
      "touchstart",
      (ev) => {
        if (!this.editorModeActive) ev.preventDefault();
      },
      { passive: false }
    );
    canvas.addEventListener(
      "touchmove",
      (ev) => {
        if (!this.editorModeActive) ev.preventDefault();
      },
      { passive: false }
    );
    canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());

    const toDesign = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * DESIGN_WIDTH,
        y: ((clientY - rect.top) / rect.height) * this.stageHeight,
      };
    };

    const isInsideSceneZone = (dx: number, dy: number): boolean => {
      if (this.editorModeActive) return true;
      // Top orange bar + 3 floating boxes + 7-slot buffer bar interactive HUD zone
      if (dy <= SLOT_BAR_Y + 76) return false;
      // Floating hold tray when visible
      if (
        this.holdTrayContainer.visible &&
        dy <= SLOT_BAR_Y + 188 &&
        dx >= 190 &&
        dx <= 890
      ) {
        return false;
      }
      // Dedicated opaque bottom control dock (panoramic bar + 4 prop buttons)
      if (dy >= this.bottomDockTop) return false;
      return true;
    };

    canvas.addEventListener("pointerdown", (ev) => {
      this.sound.unlock();
      this.idleElapsedMs = 0;
      this.camVelX = 0;
      this.camVelY = 0;
      if (this.editorModeActive || this.isVictoryCompareMode) return;
      const pt = toDesign(ev.clientX, ev.clientY);
      if (!isInsideSceneZone(pt.x, pt.y) && this.activePointers.size === 0) return;

      this.activePointers.set(ev.pointerId, pt);
      if (this.activePointers.size === 1) {
        this.gestureState = "down";
        this.downScreenX = pt.x;
        this.downScreenY = pt.y;
        this.lastPanX = pt.x;
        this.lastPanY = pt.y;
        this.downTime = performance.now();
        this.lastPanTime = this.downTime;
      } else if (this.activePointers.size === 2) {
        this.gestureState = "pinch";
        const [p1, p2] = Array.from(this.activePointers.values());
        this.pinchStartDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        this.pinchStartZoom = this.camZoom;
      }
    });

    canvas.addEventListener("pointermove", (ev) => {
      if (!this.activePointers.has(ev.pointerId)) return;
      const pt = toDesign(ev.clientX, ev.clientY);
      this.activePointers.set(ev.pointerId, pt);

      if (this.activePointers.size === 2) {
        this.gestureState = "pinch";
        const [p1, p2] = Array.from(this.activePointers.values());
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (this.pinchStartDist > 10) {
          const factor = dist / this.pinchStartDist;
          this.camZoom = Math.max(
            this.minZoom,
            Math.min(this.maxZoom, this.pinchStartZoom * factor)
          );
          this.applyCameraTransform(true);
        }
        return;
      }

      if (this.gestureState === "down" || this.gestureState === "pan") {
        const totalDist = Math.hypot(pt.x - this.downScreenX, pt.y - this.downScreenY);
        if (this.gestureState === "down" && totalDist >= 22) {
          // 22 design px (~7.5 CSS px) gives comfortable finger-jitter tolerance before panning
          this.gestureState = "pan";
        }
        if (this.gestureState === "pan") {
          const now = performance.now();
          const dtPan = Math.max(4, now - this.lastPanTime);
          const dx = pt.x - this.lastPanX;
          const dy = pt.y - this.lastPanY;
          const worldDx = -dx / this.camZoom;
          const worldDy = -dy / this.camZoom;
          this.camX += worldDx;
          this.camY += worldDy;
          this.camVelX = this.camVelX * 0.42 + (worldDx / dtPan) * 0.58;
          this.camVelY = this.camVelY * 0.42 + (worldDy / dtPan) * 0.58;
          this.lastPanTime = now;
          this.applyCameraTransform(true);
        }
        this.lastPanX = pt.x;
        this.lastPanY = pt.y;
      }
    });

    const handlePointerEnd = (ev: PointerEvent) => {
      if (!this.activePointers.has(ev.pointerId)) return;
      const endPt = toDesign(ev.clientX, ev.clientY);
      this.activePointers.delete(ev.pointerId);

      if (this.gestureState === "pinch") {
        this.pinchReleaseCooldownMs = 110;
        if (this.activePointers.size === 0) {
          this.gestureState = "idle";
        }
        return;
      }

      if (
        this.gestureState === "down" &&
        this.pinchReleaseCooldownMs <= 0 &&
        performance.now() - this.downTime < 420
      ) {
        const world = this.screenToSceneWorld(endPt.x, endPt.y);
        const hit = this.session?.occlusion.hitTest(world.wx, world.wy, 26) ?? null;
        if (hit) {
          this.handleSceneItemTap(hit.instanceId);
        } else {
          // Double-tap empty space toggles 1.0x <-> 1.65x zoom
          const now = performance.now();
          if (
            now - this.lastTapTime < 260 &&
            Math.hypot(endPt.x - this.lastTapX, endPt.y - this.lastTapY) < 60
          ) {
            const targetZoom =
              this.camZoom > this.minZoom * 1.25 ? this.minZoom : this.minZoom * 1.65;
            const sZoom = this.camZoom;
            this.addTween(220, (t) => {
              this.camZoom = sZoom + (targetZoom - sZoom) * easeOutCubic(t);
              this.applyCameraTransform(true);
            });
            this.lastTapTime = 0;
          } else {
            this.lastTapTime = now;
            this.lastTapX = endPt.x;
            this.lastTapY = endPt.y;
          }
        }
      }

      if (this.activePointers.size === 0) {
        this.gestureState = "idle";
        this.refreshPanoramicBar(true);
        this.requestRender(2);
      }
    };

    canvas.addEventListener("pointerup", handlePointerEnd);
    canvas.addEventListener("pointercancel", handlePointerEnd);

    // Desktop trackpad two-finger horizontal pan + mouse wheel zoom
    canvas.addEventListener(
      "wheel",
      (ev) => {
        if (this.editorModeActive || this.isVictoryCompareMode) return;
        ev.preventDefault();
        this.idleElapsedMs = 0;
        this.camVelX = 0;
        this.camVelY = 0;
        if (!ev.ctrlKey && Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) {
          this.camX += (ev.deltaX * 1.45) / this.camZoom;
          this.applyCameraTransform(true);
        } else {
          const factor = ev.deltaY < 0 ? 1.1 : 0.91;
          this.camZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.camZoom * factor));
          this.applyCameraTransform(true);
        }
      },
      { passive: false }
    );
  }

  private getCameraXBounds(): { minX: number; maxX: number } {
    const halfVisW = DESIGN_WIDTH / (2 * this.camZoom);
    return {
      minX: Math.min(SCENE_W / 2, halfVisW),
      maxX: Math.max(SCENE_W / 2, SCENE_W - halfVisW),
    };
  }

  private glideCameraX(targetX: number): void {
    const { minX, maxX } = this.getCameraXBounds();
    const clampedTarget = Math.max(minX, Math.min(maxX, targetX));
    const startX = this.camX;
    this.camVelX = 0;
    this.camVelY = 0;
    this.addTween(280, (t) => {
      this.camX = startX + (clampedTarget - startX) * easeOutCubic(t);
      this.applyCameraTransform(true);
    });
  }

  private refreshPanoramicBar(forceCount = false): void {
    if (!this.panThumbSprite || !this.session) return;
    const { minX, maxX } = this.getCameraXBounds();
    const spanX = Math.max(1, maxX - minX);
    const scrollRatio = Math.max(0, Math.min(1, (this.camX - minX) / spanX));
    const visFrac = Math.min(1, DESIGN_WIDTH / (SCENE_W * this.camZoom));
    const thumbW = Math.max(66, PAN_TRACK_W * visFrac);
    const thumbX = PAN_TRACK_LEFT + (PAN_TRACK_W - thumbW) * scrollRatio;

    // O(1) NineSliceSprite update: zero Graphics.clear() triangulation per scroll frame!
    this.panThumbSprite.x = thumbX + 3;
    this.panThumbSprite.width = Math.max(44, thumbW - 6);

    // Throttle zero-allocation off-screen target scan during continuous panning
    if (forceCount || Math.abs(this.camX - this.lastWingScanCamX) >= 64) {
      let leftMatches = 0;
      let rightMatches = 0;
      const prepared = this.session.occlusion.getPreparedItemsReadonly();
      const viewCx = DESIGN_WIDTH / 2;
      for (let i = 0; i < prepared.length; i++) {
        const it = prepared[i].item;
        const st = this.session.getOcclusionState(it.instanceId);
        if (!st || st.locked) continue;
        if (this.session.findMatchingActiveBoxSlot(it.categoryId) === -1) continue;
        const sx = (it.x - this.camX) * this.camZoom + viewCx;
        if (sx < 24) leftMatches += 1;
        else if (sx > DESIGN_WIDTH - 24) rightMatches += 1;
      }
      this.cachedLeftMatches = leftMatches;
      this.cachedRightMatches = rightMatches;
      this.lastWingScanCamX = this.camX;
    }

    const leftMatches = this.cachedLeftMatches;
    const rightMatches = this.cachedRightMatches;
    const canGoLeft = this.camX > minX + 24;
    const canGoRight = this.camX < maxX - 24;

    // Only redraw pill Graphics & rasterize Text when integer counts or visibility actually change!
    const leftKey = `${leftMatches}:${canGoLeft ? 1 : 0}`;
    if (leftKey !== this.lastLeftPillKey) {
      this.lastLeftPillKey = leftKey;
      this.panLeftPill.visible = canGoLeft || leftMatches > 0;
      this.panLeftBg.clear();
      if (leftMatches > 0) {
        this.panLeftBg
          .roundRect(-62, -21, 124, 42, 21)
          .fill(0xffe27a)
          .stroke({ color: 0x4a3525, width: 3.5 });
        this.panLeftText.style.fill = "#4A3525";
        this.panLeftText.text = `◀ ${leftMatches}`;
      } else {
        this.panLeftBg
          .roundRect(-42, -21, 84, 42, 21)
          .fill({ color: 0x2a1e15, alpha: 0.52 })
          .stroke({ color: 0xfff5dc, width: 2.5, alpha: 0.8 });
        this.panLeftText.style.fill = "#FFF7E4";
        this.panLeftText.text = "◀";
      }
    }

    const rightKey = `${rightMatches}:${canGoRight ? 1 : 0}`;
    if (rightKey !== this.lastRightPillKey) {
      this.lastRightPillKey = rightKey;
      this.panRightPill.visible = canGoRight || rightMatches > 0;
      this.panRightBg.clear();
      if (rightMatches > 0) {
        this.panRightBg
          .roundRect(-62, -21, 124, 42, 21)
          .fill(0xffe27a)
          .stroke({ color: 0x4a3525, width: 3.5 });
        this.panRightText.style.fill = "#4A3525";
        this.panRightText.text = `${rightMatches} ▶`;
      } else {
        this.panRightBg
          .roundRect(-42, -21, 84, 42, 21)
          .fill({ color: 0x2a1e15, alpha: 0.52 })
          .stroke({ color: 0xfff5dc, width: 2.5, alpha: 0.8 });
        this.panRightText.style.fill = "#FFF7E4";
        this.panRightText.text = "▶";
      }
    }
  }

  private applyCameraTransform(clamp: boolean): void {
    const viewCx = DESIGN_WIDTH / 2;
    const viewCy = this.isVictoryCompareMode
      ? this.stageHeight / 2
      : SCENE_TOP_Y + this.sceneViewH / 2;
    const viewH = this.isVictoryCompareMode ? this.stageHeight : this.sceneViewH;

    if (clamp) {
      const halfVisW = DESIGN_WIDTH / (2 * this.camZoom);
      const halfVisH = viewH / (2 * this.camZoom);
      const minX = Math.min(SCENE_W / 2, halfVisW);
      const maxX = Math.max(SCENE_W / 2, SCENE_W - halfVisW);

      // Generous top HUD clearance + bottom dock margin so top & bottom items always scroll completely clear of HUD!
      const topHudOverhangWorld = (this.holdTrayContainer.visible ? 496 : 388) / this.camZoom;
      const bottomMarginWorld = 76 / this.camZoom;
      const rawMinY = halfVisH - topHudOverhangWorld;
      const rawMaxY = SCENE_H - halfVisH + bottomMarginWorld;
      const midY = (rawMinY + rawMaxY) * 0.5;
      const minY = Math.min(midY - 80, rawMinY);
      const maxY = Math.max(midY + 80, rawMaxY);

      const clampedX = Math.max(minX, Math.min(maxX, this.camX));
      const clampedY = Math.max(minY, Math.min(maxY, this.camY));
      if (clampedX !== this.camX) this.camVelX = 0;
      if (clampedY !== this.camY) this.camVelY = 0;
      this.camX = clampedX;
      this.camY = clampedY;
    }

    this.sceneWorld.scale.set(this.camZoom);
    this.sceneWorld.position.set(viewCx - this.camX * this.camZoom, viewCy - this.camY * this.camZoom);
    this.refreshPanoramicBar(false);
    this.requestRender(2);
  }

  private addTween(duration: number, onUpdate: (t: number) => void, onComplete?: () => void): void {
    this.tweens.push({ elapsed: 0, duration: Math.max(1, duration), onUpdate, onComplete });
    this.requestRender(2);
  }

  private advancePlayClock(): void {
    const now = performance.now();
    const dtMs = Math.min(1500, Math.max(0, now - this.lastClockTickMs));
    this.lastClockTickMs = now;
    if (dtMs <= 0) return;

    const hidden = typeof document !== "undefined" && document.hidden;
    if (
      !this.stageActive ||
      hidden ||
      !this.session ||
      this.session.status !== "playing" ||
      this.editorModeActive ||
      this.isVictoryCompareMode
    ) {
      return;
    }

    this.session.elapsedSec += dtMs / 1000;
    this.idleElapsedMs += dtMs;

    // Gentle non-intrusive golden silhouette glow on a matching surface item after 7.5s idle
    if (this.idleElapsedMs >= 7500 && !this.hintTargetId) {
      const rec = this.session.getHintRecommendation();
      if (rec.kind === "direct_target" && rec.targetInstanceId) {
        this.applyGoldenSilhouetteGlow(rec.targetInstanceId, true);
      }
      this.idleElapsedMs = 0;
    }
  }

  private update(deltaMs: number): void {
    const dt = Math.min(50, deltaMs);

    if (this.pinchReleaseCooldownMs > 0) {
      this.pinchReleaseCooldownMs = Math.max(0, this.pinchReleaseCooldownMs - dt);
    }

    this.advancePlayClock();

    // Update active tweens
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.elapsed += dt;
      const t = Math.min(1, tw.elapsed / tw.duration);
      tw.onUpdate(t);
      if (t >= 1) {
        this.tweens.splice(i, 1);
        tw.onComplete?.();
      }
    }

    // Update particles
    const dtSec = dt / 1000;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.vy += p.gravity * dtSec;
      p.sprite.x += p.vx * dtSec;
      p.sprite.y += p.vy * dtSec;
      p.sprite.rotation += p.vr * dtSec;
      p.sprite.alpha = Math.max(0, 1 - p.life / p.maxLife);
      if (p.life >= p.maxLife) {
        p.sprite.parent?.removeChild(p.sprite);
        p.sprite.destroy();
        this.particles.splice(i, 1);
      }
    }

    // Smooth inertial camera coasting after finger flick
    let isCoasting = false;
    if (
      this.gestureState === "idle" &&
      !this.isScrubbingPanBar &&
      !this.editorModeActive &&
      !this.isVictoryCompareMode &&
      (Math.abs(this.camVelX) > 0.015 || Math.abs(this.camVelY) > 0.015)
    ) {
      isCoasting = true;
      this.camX += this.camVelX * dt;
      this.camY += this.camVelY * dt;
      const decay = Math.exp(-dt / 190);
      this.camVelX *= decay;
      this.camVelY *= decay;
      if (Math.abs(this.camVelX) < 0.015) this.camVelX = 0;
      if (Math.abs(this.camVelY) < 0.015) this.camVelY = 0;
      this.applyCameraTransform(true);
      if (this.camVelX === 0 && this.camVelY === 0) {
        this.refreshPanoramicBar(true);
      }
    }

    // Update blocked item shakes
    let anyShake = false;
    for (const vis of this.sceneVisuals.values()) {
      if (vis.shakeRemaining > 0) {
        anyShake = true;
        vis.shakeRemaining = Math.max(0, vis.shakeRemaining - dt);
        const offset =
          vis.shakeRemaining > 0 ? Math.sin(vis.shakeRemaining * 0.09) * 10 : 0;
        vis.container.x = vis.baseX + offset;
      }
    }

    // Update box bounce & highlight
    let anyBoxAnim = false;
    for (const bv of this.boxVisuals) {
      if (bv.bounceTimer > 0) {
        anyBoxAnim = true;
        bv.bounceTimer = Math.max(0, bv.bounceTimer - dt);
        const p = bv.bounceTimer / 200;
        const sc = bv.scaleFactor * (1 + Math.sin(p * Math.PI) * 0.08);
        bv.frontContainer.scale.set(sc);
        bv.backContainer.scale.set(sc);
      }
      if (bv.highlightTimer > 0) {
        anyBoxAnim = true;
        bv.highlightTimer = Math.max(0, bv.highlightTimer - dt);
        bv.highlightSprite.alpha = (bv.highlightTimer / 260) * 0.9;
      }
    }

    // Update single-sprite golden silhouette glow pulse (finite 2.4s breath, then steady 0-FPS glow!)
    if (this.hintGlowHalo && this.hintGlowPulseMs > 0) {
      this.hintGlowPulseMs = Math.max(0, this.hintGlowPulseMs - dt);
      if (this.hintGlowPulseMs > 0) {
        const wave = Math.sin((this.hintGlowPulseMs / 1000) * Math.PI * 2.5);
        this.hintGlowHalo.scale.set(this.hintGlowBaseScale * (1.13 + wave * 0.035));
        this.hintGlowHalo.alpha = 0.72 + wave * 0.16;
      } else {
        this.hintGlowHalo.scale.set(this.hintGlowBaseScale * 1.13);
        this.hintGlowHalo.alpha = 0.78;
      }
    }

    // Update category tooltip auto-fade
    if (this.tooltipTimer > 0) {
      this.tooltipTimer -= dt;
      if (this.tooltipTimer <= 250) {
        this.tooltipContainer.alpha = Math.max(0, this.tooltipTimer / 250);
      }
      if (this.tooltipTimer <= 0) {
        this.tooltipContainer.visible = false;
      }
    }

    // Update near-full & full danger red slot pulse (finite 2.2s pulse, then steady crisp warning border at 0 FPS!)
    if (this.session && this.slotDangerOverlay.length === MAX_BUFFER_CAPACITY) {
      const unlocked = this.session.unlockedBufferSlots;
      const filled = this.session.bufferSlots.length;
      const isDanger = filled >= unlocked - 1;
      if (isDanger && !this.lastDangerState) {
        this.dangerPulseMs = 2200;
      }
      this.lastDangerState = isDanger;

      if (isDanger) {
        let a = 0.85;
        if (this.dangerPulseMs > 0) {
          this.dangerPulseMs = Math.max(0, this.dangerPulseMs - dt);
          this.dangerPulsePhase += dtSec * (filled >= unlocked ? 7.5 : 4.5);
          a = this.dangerPulseMs > 0 ? 0.48 + Math.sin(this.dangerPulsePhase) * 0.42 : 0.85;
        }
        for (let i = 0; i < this.slotDangerOverlay.length; i++) {
          const show =
            i < unlocked && (filled >= unlocked ? true : i === unlocked - 1);
          this.slotDangerOverlay[i].visible = show;
          this.slotDangerOverlay[i].alpha = a;
        }
      } else {
        this.dangerPulseMs = 0;
        for (const ov of this.slotDangerOverlay) ov.visible = false;
      }
    }

    // True 0-FPS power-saving sleep: stop WebGL ticker immediately once all motion & dirty frames finish!
    const hasActiveMotion =
      this.tweens.length > 0 ||
      this.particles.length > 0 ||
      this.gestureState === "pan" ||
      this.gestureState === "pinch" ||
      this.isScrubbingPanBar ||
      isCoasting ||
      anyShake ||
      anyBoxAnim ||
      this.tooltipTimer > 0 ||
      this.hintGlowPulseMs > 0 ||
      this.dangerPulseMs > 0;

    if (hasActiveMotion) {
      this.dirtyFrames = 1;
    } else {
      this.dirtyFrames -= 1;
      if (this.dirtyFrames <= 0) {
        this.isTickerRunning = false;
        this.app.stop();
      }
    }
  }

  private clearLevelVisuals(): void {
    this.tweens.length = 0;
    for (const p of this.particles) {
      p.sprite.parent?.removeChild(p.sprite);
      p.sprite.destroy();
    }
    this.particles.length = 0;
    this.clearHintSpotlight();

    for (const vis of this.sceneVisuals.values()) {
      vis.container.destroy({ children: true });
    }
    this.sceneVisuals.clear();
    this.itemLayer.removeChildren();
    this.sceneFxLayer.removeChildren();
    this.flyingLayer.removeChildren();
    this.hudFxLayer.removeChildren();
    this.tooltipContainer.visible = false;
    this.cleanMask.clear();
    this.cleanMask.visible = false;
    this.compareDividerGfx.clear();
    this.compareDividerGfx.visible = false;
    this.bgCleanSprite.mask = null;
    this.bgCleanSprite.visible = false;
  }
}
