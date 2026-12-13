import { Graphics, Sprite } from "pixi.js";
import type { DecodedBitmask } from "../core/occlusion.ts";
import { solveLevel } from "../core/solver.ts";
import type { AssetRegistryData, LevelData, LevelItemPlacement } from "../core/types.ts";
import { SCENE_HOTSPOTS } from "../data/scene-hotspots.ts";
import type { AssetLoader } from "../render/AssetLoader.ts";
import {
  DESIGN_WIDTH,
  SCENE_H,
  SCENE_W,
  type GameStage,
} from "../render/GameStage.ts";

export class LevelEditorOverlay {
  private readonly mount: HTMLElement;
  private readonly stage: GameStage;
  private readonly loader: AssetLoader;
  private readonly registry: AssetRegistryData;
  private readonly masks: Map<string, DecodedBitmask>;
  private readonly levels: LevelData[];
  private readonly onExit: () => void;

  private active = false;
  private currentLevel!: LevelData;
  private workingItems: LevelItemPlacement[] = [];
  private selectedId: string | null = null;
  private showHotspots = true;

  private readonly hotspotGfx = new Graphics();
  private readonly selectionGfx = new Graphics();
  private readonly spriteById = new Map<string, Sprite>();
  private draggingId: string | null = null;
  private dragOffsetX = 0;
  private dragOffsetY = 0;

  private panelEl: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;

  constructor(
    mount: HTMLElement,
    stage: GameStage,
    loader: AssetLoader,
    registry: AssetRegistryData,
    masks: Map<string, DecodedBitmask>,
    levels: LevelData[],
    onExit: () => void
  ) {
    this.mount = mount;
    this.stage = stage;
    this.loader = loader;
    this.registry = registry;
    this.masks = masks;
    this.levels = levels;
    this.onExit = onExit;
  }

  public async open(levelId?: string): Promise<void> {
    this.active = true;
    this.stage.setEditorMode(true);
    const target =
      this.levels.find((l) => l.levelId === levelId) ?? this.levels[0];
    await this.loadLevel(target);
    this.renderToolbar();
    this.bindCanvasDrag();
  }

  public close(): void {
    this.active = false;
    this.stage.setEditorMode(false);
    this.cleanupWorld();
    this.panelEl?.remove();
    this.panelEl = null;
    this.onExit();
  }

  private async loadLevel(level: LevelData): Promise<void> {
    this.currentLevel = level;
    this.workingItems = level.items.map((it) => ({ ...it }));
    this.selectedId = null;

    const bundle = await this.loader.loadScene(level.sceneId);
    this.cleanupWorld();

    const world = this.stage.getSceneWorldContainer();
    const stageH = this.stage.getStageHeight();
    // Fit entire 3200x2000 panoramic scene cleanly in editor viewport
    const fitScale = Math.min(DESIGN_WIDTH / SCENE_W, (stageH - 360) / SCENE_H);
    world.scale.set(fitScale);
    world.position.set(
      (DESIGN_WIDTH - SCENE_W * fitScale) / 2,
      200 + ((stageH - 360) - SCENE_H * fitScale) / 2
    );

    const bg = new Sprite(bundle.baseBg);
    bg.width = SCENE_W;
    bg.height = SCENE_H;
    world.addChild(bg);

    this.drawHotspots();
    world.addChild(this.hotspotGfx);

    const sorted = [...this.workingItems].sort((a, b) => a.zIndex - b.zIndex);
    for (const item of sorted) {
      const sp = new Sprite(this.loader.getFrameTexture(item.frameName));
      sp.anchor.set(0.5);
      sp.position.set(item.x, item.y);
      sp.rotation = (item.rotationDeg * Math.PI) / 180;
      sp.scale.set(item.scale);
      world.addChild(sp);
      this.spriteById.set(item.instanceId, sp);
    }

    world.addChild(this.selectionGfx);
    this.updateSelectionVisual();
    this.stage.requestRender(2);
    this.updateStatusText(
      `已加载 Lv.${level.levelNumber} ${level.sceneName}（${this.workingItems.length} 件物品，${level.boxQueue.length} 箱）`
    );
  }

  private drawHotspots(): void {
    this.hotspotGfx.clear();
    this.hotspotGfx.visible = this.showHotspots;
    const cfg = SCENE_HOTSPOTS[this.currentLevel.sceneId];
    const colors = [0x34c759, 0x007aff, 0xff9500, 0xaf52de];
    cfg.zones.forEach((z, idx) => {
      const col = colors[idx % colors.length];
      const flat = z.polygon.flatMap((p) => [p.x, p.y]);
      this.hotspotGfx
        .poly(flat, true)
        .fill({ color: col, alpha: 0.14 })
        .stroke({ color: col, width: 5, alpha: 0.8 });
    });
    this.stage.requestRender(2);
  }

  private updateSelectionVisual(): void {
    this.selectionGfx.clear();
    if (!this.selectedId) {
      this.stage.requestRender(2);
      return;
    }
    const sp = this.spriteById.get(this.selectedId);
    const it = this.workingItems.find((x) => x.instanceId === this.selectedId);
    if (!sp || !it) return;
    const b = sp.getLocalBounds();
    const w = b.width * it.scale;
    const h = b.height * it.scale;
    this.selectionGfx
      .rect(it.x - w / 2, it.y - h / 2, w, h)
      .stroke({ color: 0xff2d55, width: 8 });
    this.stage.requestRender(2);
  }

  private renderToolbar(): void {
    this.panelEl?.remove();
    const el = document.createElement("div");
    el.className = "editor-bar";
    const options = this.levels
      .map(
        (l) =>
          `<option value="${l.levelId}" ${l.levelId === this.currentLevel.levelId ? "selected" : ""}>Lv.${l.levelNumber} ${l.sceneName} · ${l.title}</option>`
      )
      .join("");

    el.innerHTML = `
      <div class="editor-top">
        <strong>🛠️ 关卡堆叠微调器 (/editor)</strong>
        <select id="ed-level-select">${options}</select>
        <button class="btn-ghost btn-xs" id="ed-exit">退出</button>
      </div>
      <div class="editor-status" id="ed-status">点击画布中任意物品拖拽微调坐标、旋转与 Z 层级</div>
      <div class="editor-controls">
        <label class="ed-inline">旋转 <input type="range" id="ed-rot" min="-180" max="180" value="0" /><span id="ed-rot-val">0°</span></label>
        <button class="btn-secondary btn-xs" id="ed-z-up">Z+1</button>
        <button class="btn-secondary btn-xs" id="ed-z-down">Z-1</button>
        <button class="btn-secondary btn-xs" id="ed-hotspots">热区开关</button>
        <button class="btn-primary btn-xs" id="ed-solve">🔍 防死局校验</button>
        <button class="btn-secondary btn-xs" id="ed-export">📋 导出 JSON</button>
      </div>
    `;
    this.mount.appendChild(el);
    this.panelEl = el;
    this.statusEl = el.querySelector("#ed-status");

    el.querySelector<HTMLSelectElement>("#ed-level-select")?.addEventListener("change", (e) => {
      const lid = (e.target as HTMLSelectElement).value;
      const lv = this.levels.find((x) => x.levelId === lid);
      if (lv) void this.loadLevel(lv);
    });

    el.querySelector("#ed-exit")?.addEventListener("click", () => this.close());

    el.querySelector("#ed-hotspots")?.addEventListener("click", () => {
      this.showHotspots = !this.showHotspots;
      this.drawHotspots();
    });

    const rotInput = el.querySelector<HTMLInputElement>("#ed-rot")!;
    const rotVal = el.querySelector<HTMLElement>("#ed-rot-val")!;
    rotInput.addEventListener("input", () => {
      if (!this.selectedId) return;
      const it = this.workingItems.find((x) => x.instanceId === this.selectedId);
      const sp = this.spriteById.get(this.selectedId);
      if (!it || !sp) return;
      const asset = this.registry.assets.find((a) => a.assetId === it.assetId);
      const maxR = asset?.maxRotationDeg ?? 180;
      const clamped = Math.max(-maxR, Math.min(maxR, Number(rotInput.value)));
      it.rotationDeg = clamped;
      sp.rotation = (clamped * Math.PI) / 180;
      rotVal.textContent = `${clamped}°`;
      this.stage.requestRender(2);
    });

    const shiftZ = (delta: number) => {
      if (!this.selectedId) return;
      const it = this.workingItems.find((x) => x.instanceId === this.selectedId);
      if (!it) return;
      it.zIndex = Math.max(1, it.zIndex + delta);
      this.reorderSpritesByZ();
      this.updateStatusText(`已调整 ${it.instanceId} 层级 -> zIndex=${it.zIndex}`);
    };
    el.querySelector("#ed-z-up")?.addEventListener("click", () => shiftZ(5));
    el.querySelector("#ed-z-down")?.addEventListener("click", () => shiftZ(-5));

    el.querySelector("#ed-solve")?.addEventListener("click", () => {
      const draft: LevelData = {
        ...this.currentLevel,
        items: this.workingItems.map((it) => ({ ...it })),
      };
      const t0 = performance.now();
      const res = solveLevel(draft, this.registry, this.masks, 72);
      const ms = Math.round(performance.now() - t0);
      this.updateStatusText(
        res.solvable
          ? `✅ 防死局校验通过！无道具最小峰值暂存格: ${res.minPeakSlots}/7 ｜ 最大叠压深度: ${res.maxDepth} 层（耗时 ${ms}ms）`
          : `❌ 存在卡死风险！建议调低顶层阻挡或移动压盖物（耗时 ${ms}ms）`
      );
    });

    el.querySelector("#ed-export")?.addEventListener("click", async () => {
      const draft: LevelData = {
        ...this.currentLevel,
        items: this.workingItems.map((it) => ({ ...it })),
      };
      const json = JSON.stringify(draft, null, 2);
      try {
        await navigator.clipboard.writeText(json);
        this.updateStatusText(`✅ 已复制 ${draft.levelId}.json 到剪贴板（${json.length} 字节）`);
      } catch {
        this.updateStatusText(`✅ 已生成 JSON（控制台可查看，共 ${draft.items.length} 件物品）`);
        console.log(json);
      }
    });
  }

  private reorderSpritesByZ(): void {
    const world = this.stage.getSceneWorldContainer();
    const sorted = [...this.workingItems].sort((a, b) => a.zIndex - b.zIndex);
    for (const it of sorted) {
      const sp = this.spriteById.get(it.instanceId);
      if (sp) world.addChild(sp);
    }
    world.addChild(this.selectionGfx);
    this.stage.requestRender(2);
  }

  private bindCanvasDrag(): void {
    const canvas = this.stage.app.canvas;
    const world = this.stage.getSceneWorldContainer();

    const toWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const dx = ((clientX - rect.left) / rect.width) * DESIGN_WIDTH;
      const dy = ((clientY - rect.top) / rect.height) * this.stage.getStageHeight();
      return {
        wx: (dx - world.position.x) / world.scale.x,
        wy: (dy - world.position.y) / world.scale.y,
      };
    };

    const onDown = (ev: PointerEvent) => {
      if (!this.active) return;
      const { wx, wy } = toWorld(ev.clientX, ev.clientY);
      const sortedHigh = [...this.workingItems].sort((a, b) => b.zIndex - a.zIndex);
      let found: LevelItemPlacement | null = null;
      for (const it of sortedHigh) {
        const asset = this.registry.assets.find((a) => a.assetId === it.assetId);
        const hw = ((asset?.width ?? 140) * it.scale) / 2;
        const hh = ((asset?.height ?? 140) * it.scale) / 2;
        if (Math.abs(wx - it.x) <= hw && Math.abs(wy - it.y) <= hh) {
          found = it;
          break;
        }
      }
      if (found) {
        this.selectedId = found.instanceId;
        this.draggingId = found.instanceId;
        this.dragOffsetX = found.x - wx;
        this.dragOffsetY = found.y - wy;
        const rotInput = this.panelEl?.querySelector<HTMLInputElement>("#ed-rot");
        const rotVal = this.panelEl?.querySelector<HTMLElement>("#ed-rot-val");
        if (rotInput && rotVal) {
          rotInput.value = String(found.rotationDeg);
          rotVal.textContent = `${found.rotationDeg}°`;
        }
        const catName =
          this.registry.categories[found.categoryId]?.displayName ?? found.categoryId;
        this.updateStatusText(
          `选中 ${found.instanceId} [${catName}] (${found.x}, ${found.y}) z=${found.zIndex}`
        );
        this.updateSelectionVisual();
      }
    };

    const onMove = (ev: PointerEvent) => {
      if (!this.active || !this.draggingId) return;
      const { wx, wy } = toWorld(ev.clientX, ev.clientY);
      const it = this.workingItems.find((x) => x.instanceId === this.draggingId);
      const sp = this.spriteById.get(this.draggingId);
      if (!it || !sp) return;
      it.x = Math.round(Math.max(80, Math.min(SCENE_W - 80, wx + this.dragOffsetX)));
      it.y = Math.round(Math.max(100, Math.min(SCENE_H - 100, wy + this.dragOffsetY)));
      sp.position.set(it.x, it.y);
      this.updateSelectionVisual();
    };

    const onUp = () => {
      this.draggingId = null;
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
  }

  private updateStatusText(text: string): void {
    if (this.statusEl) this.statusEl.textContent = text;
  }

  private cleanupWorld(): void {
    const world = this.stage.getSceneWorldContainer();
    world.removeChildren();
    this.spriteById.clear();
  }
}
