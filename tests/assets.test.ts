import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AssetRegistryData, BitmaskEntry } from "../src/core/types.ts";
import registryJson from "../src/data/asset-registry.json";
import bitmasksJson from "../src/data/item-bitmasks.json";

const ROOT = path.resolve(__dirname, "..");
const registry = registryJson as unknown as AssetRegistryData;
const bitmasks = bitmasksJson as unknown as Record<string, BitmaskEntry>;

describe("236-Asset Registry, WebP Atlases & Bitmasks Integrity", () => {
  it("contains exactly 236 unique assets and 54 semantic item categories", () => {
    expect(registry.totalAssets).toBe(236);
    expect(registry.assets.length).toBe(236);
    expect(Object.keys(registry.categories).length).toBe(54);

    const uniqueIds = new Set(registry.assets.map((a) => a.assetId));
    expect(uniqueIds.size).toBe(236);
  });

  it("has all 12 WebP 3200x2000 panoramic scene backgrounds on disk", () => {
    const bgs = registry.assets.filter((a) => a.part === "background");
    expect(bgs.length).toBe(12);
    for (const bg of bgs) {
      expect(bg.width).toBe(3200);
      expect(bg.height).toBe(2000);
      const p = path.join(ROOT, "public/assets/backgrounds", bg.filename);
      expect(fs.existsSync(p), `Missing background ${p}`).toBe(true);
      expect(fs.statSync(p).size).toBeGreaterThan(15_000);
    }
  });

  it("has all 8 WebP atlases and PixiJS JSONs with 100% frame coverage", () => {
    const atlasMap = new Map<string, string[]>();
    for (const a of registry.assets) {
      if (a.atlas) {
        const list = atlasMap.get(a.atlas) ?? [];
        list.push(a.frameName);
        atlasMap.set(a.atlas, list);
      }
    }
    expect(atlasMap.size).toBe(8);

    for (const [atlasName, expectedFrames] of atlasMap.entries()) {
      const jsonPath = path.join(ROOT, "public/assets/atlases", `${atlasName}.json`);
      const webpPath = path.join(ROOT, "public/assets/atlases", `${atlasName}.webp`);
      expect(fs.existsSync(jsonPath), `Missing ${jsonPath}`).toBe(true);
      expect(fs.existsSync(webpPath), `Missing ${webpPath}`).toBe(true);

      const meta = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
      expect(meta.meta.size.w).toBeLessThanOrEqual(2048);
      expect(meta.meta.size.h).toBeLessThanOrEqual(2048);
      for (const frame of expectedFrames) {
        expect(meta.frames[frame], `Missing frame ${frame} in ${atlasName}`).toBeDefined();
      }
    }
  });

  it("has non-empty 32x32 Alpha Bitmasks for all 180 pickable items", () => {
    const items = registry.assets.filter((a) => a.part === "item");
    expect(items.length).toBe(180);
    for (const it of items) {
      const mask = bitmasks[it.frameName];
      expect(mask, `Missing bitmask for ${it.frameName}`).toBeDefined();
      expect(mask.solidBits).toBeGreaterThan(20);
      expect(mask.bitsB64.length).toBeGreaterThan(100);
    }
  });

  it("keeps first-screen static asset bundle <= 2.0 MB", () => {
    const firstScreen = [
      "public/assets/atlases/atlas_common_ui_vfx.webp",
      "public/assets/atlases/atlas_common_items.webp",
      "public/assets/atlases/atlas_scene_living_room.webp",
      "public/assets/backgrounds/bg_living_room_base.webp",
    ];
    const totalBytes = firstScreen.reduce(
      (sum, rel) => sum + fs.statSync(path.join(ROOT, rel)).size,
      0
    );
    expect(totalBytes).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it("includes complete favicon, multi-size PWA icons (any + maskable), manifest.webmanifest & sw.js", () => {
    const requiredFiles = [
      "public/favicon.svg",
      "public/favicon.ico",
      "public/manifest.webmanifest",
      "public/sw.js",
      "public/icons/icon-192.png",
      "public/icons/icon-512.png",
      "public/icons/icon-maskable-192.png",
      "public/icons/icon-maskable-512.png",
      "public/icons/apple-touch-icon.png",
      "public/icons/favicon-32x32.png",
      "public/icons/favicon-16x16.png",
    ];
    for (const rel of requiredFiles) {
      const abs = path.join(ROOT, rel);
      expect(fs.existsSync(abs), `Missing PWA file ${rel}`).toBe(true);
      expect(fs.statSync(abs).size).toBeGreaterThan(200);
    }

    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT, "public/manifest.webmanifest"), "utf-8")
    ) as {
      id: string;
      display: string;
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
    };
    expect(manifest.id).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "any" && i.src.includes("?v="))).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable" && i.src.includes("?v="))).toBe(true);
  });
});
