import { Assets, Texture, type Spritesheet } from "pixi.js";
import type { SceneId } from "../core/types.ts";

export interface LoadedSceneBundle {
  sceneId: SceneId;
  baseBg: Texture;
  cleanBg: Texture | null;
  sceneAtlasName: string;
}

const ATLAS_BASE = "./assets/atlases/";
const BG_BASE = "./assets/backgrounds/";
const COMMON_ATLASES = new Set(["atlas_common_ui_vfx", "atlas_common_items"]);

/**
 * Manages lazy loading of WebP atlases & 3200x2000 scene backgrounds with strict
 * single-scene VRAM budgeting: clean victory backgrounds load on demand near level end,
 * and non-active scene textures are deterministically evicted via Assets.unload().
 */
export class AssetLoader {
  private commonLoaded = false;
  private readonly loadedAtlases = new Map<string, Spritesheet>();
  private readonly loadedBgs = new Map<string, Texture>();
  private activeSceneId: SceneId | null = null;

  public async loadCommon(): Promise<void> {
    if (this.commonLoaded) return;
    await Promise.all([
      this.loadAtlas("atlas_common_ui_vfx"),
      this.loadAtlas("atlas_common_items"),
    ]);
    this.commonLoaded = true;
  }

  public async loadScene(sceneId: SceneId): Promise<LoadedSceneBundle> {
    await this.loadCommon();

    const atlasName = `atlas_scene_${sceneId}`;
    const baseKey = `bg_${sceneId}_base.webp`;

    // Evict any other scene's textures BEFORE loading the new 3200x2000 background (~25.6MB RGBA VRAM)
    await this.unloadAllScenesExcept(sceneId);

    const [, baseBg] = await Promise.all([
      this.loadAtlas(atlasName),
      this.loadBg(baseKey),
    ]);

    this.activeSceneId = sceneId;

    const cleanKey = `bg_${sceneId}_clean.webp`;
    const cachedClean = this.loadedBgs.get(cleanKey) ?? null;

    return {
      sceneId,
      baseBg,
      cleanBg: cachedClean,
      sceneAtlasName: atlasName,
    };
  }

  /** Lazily load the 3200x2000 clean victory background only when needed near/at level completion. */
  public async loadCleanBg(sceneId: SceneId): Promise<Texture> {
    return this.loadBg(`bg_${sceneId}_clean.webp`);
  }

  /** Deterministically evict all scene atlases & backgrounds except keepSceneId (or all if null). */
  public async unloadAllScenesExcept(keepSceneId: SceneId | null): Promise<void> {
    const keepAtlas = keepSceneId ? `atlas_scene_${keepSceneId}` : null;
    const keepPrefix = keepSceneId ? `bg_${keepSceneId}_` : null;

    const unloadPromises: Promise<unknown>[] = [];

    for (const atlasName of Array.from(this.loadedAtlases.keys())) {
      if (COMMON_ATLASES.has(atlasName) || atlasName === keepAtlas) continue;
      this.loadedAtlases.delete(atlasName);
      unloadPromises.push(
        Assets.unload(`${ATLAS_BASE}${atlasName}.json`).catch(() => {
          // Ignore if already released
        })
      );
    }

    for (const bgKey of Array.from(this.loadedBgs.keys())) {
      if (keepPrefix && bgKey.startsWith(keepPrefix)) continue;
      this.loadedBgs.delete(bgKey);
      unloadPromises.push(
        Assets.unload(`${BG_BASE}${bgKey}`).catch(() => {
          // Ignore if already released
        })
      );
    }

    if (keepSceneId === null) {
      this.activeSceneId = null;
    }

    if (unloadPromises.length > 0) {
      await Promise.all(unloadPromises);
    }
  }

  public getVRAMStats(): { loadedAtlases: number; loadedBgs: number } {
    return {
      loadedAtlases: this.loadedAtlases.size,
      loadedBgs: this.loadedBgs.size,
    };
  }

  public getFrameTexture(frameName: string): Texture {
    for (const sheet of this.loadedAtlases.values()) {
      const tex = sheet.textures[frameName];
      if (tex) return tex;
    }
    const cached = Assets.get<Texture>(frameName);
    if (cached) return cached;
    return Texture.WHITE;
  }

  public getBgUrl(sceneId: SceneId, variant: "base" | "clean"): string {
    return `${BG_BASE}bg_${sceneId}_${variant}.webp`;
  }

  private async loadAtlas(atlasName: string): Promise<Spritesheet> {
    const existing = this.loadedAtlases.get(atlasName);
    if (existing) return existing;
    const url = `${ATLAS_BASE}${atlasName}.json`;
    const sheet = await Assets.load<Spritesheet>(url);
    this.loadedAtlases.set(atlasName, sheet);
    return sheet;
  }

  private async loadBg(filename: string): Promise<Texture> {
    const existing = this.loadedBgs.get(filename);
    if (existing) return existing;
    const url = `${BG_BASE}${filename}`;
    const tex = await Assets.load<Texture>(url);
    this.loadedBgs.set(filename, tex);
    return tex;
  }
}
