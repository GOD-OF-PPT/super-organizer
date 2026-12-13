import { describe, expect, it } from "vitest";
import { buildBitmaskLookup } from "../src/core/occlusion.ts";
import { solveLevel } from "../src/core/solver.ts";
import type { AssetRegistryData, BitmaskEntry } from "../src/core/types.ts";
import registryJson from "../src/data/asset-registry.json";
import bitmasksJson from "../src/data/item-bitmasks.json";
import { ALL_LEVELS } from "../src/data/levels/index.ts";

const registry = registryJson as unknown as AssetRegistryData;
const masks = buildBitmaskLookup(bitmasksJson as unknown as Record<string, BitmaskEntry>);
const assetById = new Map(registry.assets.map((a) => [a.assetId, a]));

describe("All 36 Generated Levels (Chapters 1~6): Conservation, Atlas Safety, Rotation Limits & No-Prop Solvability", () => {
  it("exports exactly 36 levels spanning all 6 chapters and all 6 classic iOS scenes", () => {
    expect(ALL_LEVELS.length).toBe(36);
    const scenes = new Set(ALL_LEVELS.map((l) => l.sceneId));
    expect(scenes.size).toBe(6);
    const chapters = new Set(ALL_LEVELS.map((l) => l.chapter));
    expect(chapters.size).toBe(6);
    for (let ch = 1; ch <= 6; ch++) {
      expect(ALL_LEVELS.filter((l) => l.chapter === ch).length).toBe(6);
    }
  });

  for (const level of ALL_LEVELS) {
    it(
      `${level.levelId} (Ch.${level.chapter} · ${level.sceneName} · ${level.title}) preserves counts, scene atlas compatibility, rotation bounds & passes Beam-Search Solver`,
      { timeout: 20000 },
      () => {
        // 1. Exact category conservation (zero orphan items, zero missing items)
        const boxTotals = new Map<string, number>();
        for (const b of level.boxQueue) {
          expect(b.targetCount).toBeGreaterThanOrEqual(4);
          expect(b.targetCount).toBeLessThanOrEqual(7);
          boxTotals.set(b.categoryId, (boxTotals.get(b.categoryId) ?? 0) + b.targetCount);
        }

        const itemTotals = new Map<string, number>();
        for (const it of level.items) {
          const asset = assetById.get(it.assetId);
          expect(asset, `Unknown assetId ${it.assetId}`).toBeDefined();
          expect(asset!.categoryId).toBe(it.categoryId);
          expect(
            asset!.sceneGroup === "common" || asset!.sceneGroup === level.sceneId,
            `Asset ${it.assetId} (group=${asset!.sceneGroup}) is not loaded in scene ${level.sceneId}`
          ).toBe(true);
          expect(Math.abs(it.rotationDeg)).toBeLessThanOrEqual(asset!.maxRotationDeg ?? 180);
          itemTotals.set(it.categoryId, (itemTotals.get(it.categoryId) ?? 0) + 1);
        }

        expect(itemTotals.size).toBe(boxTotals.size);
        for (const [cat, expected] of boxTotals.entries()) {
          expect(itemTotals.get(cat), `Mismatch for category ${cat}`).toBe(expected);
        }

        expect(level.activeBoxCount).toBe(2);
        expect(level.initialBufferSlots).toBe(5);

        // 2. Verify no-prop solvability with Beam-Search solver under 2 boxes + 5 unlocked slots
        const res = solveLevel(level, registry, masks, 84);
        expect(res.solvable, `${level.levelId} must be solvable without props!`).toBe(true);
        expect(res.minPeakSlots).toBeLessThanOrEqual(5);
      }
    );
  }
});
