import { describe, expect, it } from "vitest";
import {
  buildBitmaskLookup,
  DEPTH_TINT_LEVELS,
  OCCLUSION_LOCK_THRESHOLD,
  OcclusionSystem,
  type OcclusionItemInput,
} from "../src/core/occlusion.ts";
import type { BitmaskEntry } from "../src/core/types.ts";

function createSolidRectBitmask(): BitmaskEntry {
  const bytes = new Uint8Array(128);
  bytes.fill(0xff);
  return {
    assetId: "TEST_SOLID",
    solidBits: 1024,
    bitsB64: Buffer.from(bytes).toString("base64"),
  };
}

describe("32x32 Alpha Bitmask OcclusionSystem", () => {
  const masks = buildBitmaskLookup({
    solid_box: createSolidRectBitmask(),
  });

  const makeItem = (
    id: string,
    x: number,
    y: number,
    zIndex: number,
    rotationDeg = 0
  ): OcclusionItemInput => ({
    instanceId: id,
    assetId: "TEST_SOLID",
    frameName: "solid_box",
    categoryId: "test_cat",
    x,
    y,
    width: 100,
    height: 100,
    rotationDeg,
    scale: 1,
    zIndex,
  });

  it("locks lower items when coverage exceeds 12% and unlocks upon removal", () => {
    const bottom = makeItem("bot", 500, 500, 1);
    const top = makeItem("top", 540, 500, 2); // 60% overlap
    const occ = new OcclusionSystem([bottom, top], masks);

    expect(occ.getState("top")?.locked).toBe(false);
    expect(occ.getState("top")?.depth).toBe(0);

    const botSt = occ.getState("bot")!;
    expect(botSt.occlusionRatio).toBeGreaterThan(OCCLUSION_LOCK_THRESHOLD);
    expect(botSt.locked).toBe(true);
    expect(botSt.depth).toBe(1);
    expect(botSt.directBlockers).toEqual(["top"]);

    const newlyUnlocked = occ.removeItem("top");
    expect(newlyUnlocked).toContain("bot");
    expect(occ.getState("bot")?.locked).toBe(false);
    expect(occ.getState("bot")?.depth).toBe(0);
  });

  it("keeps lower items unlocked when edge grazing overlap is <= 12%", () => {
    const bottom = makeItem("bot", 500, 500, 1);
    const top = makeItem("top", 592, 500, 2); // 8% overlap
    const occ = new OcclusionSystem([bottom, top], masks);

    const botSt = occ.getState("bot")!;
    expect(botSt.occlusionRatio).toBeLessThanOrEqual(OCCLUSION_LOCK_THRESHOLD);
    expect(botSt.locked).toBe(false);
    expect(botSt.depth).toBe(0);
  });

  it("propagates multi-layer depth 0..3+ and distinct depth dimming tints", () => {
    const items = [
      makeItem("l0", 500, 500, 1),
      makeItem("l1", 505, 500, 2),
      makeItem("l2", 510, 500, 3),
      makeItem("l3", 515, 500, 4),
    ];
    const occ = new OcclusionSystem(items, masks);

    expect(occ.getState("l3")?.depth).toBe(0);
    expect(occ.getState("l2")?.depth).toBe(1);
    expect(occ.getState("l1")?.depth).toBe(2);
    expect(occ.getState("l0")?.depth).toBe(3);

    expect(occ.getTintForDepth(0)).toBe(DEPTH_TINT_LEVELS[0]);
    expect(occ.getTintForDepth(1)).toBe(DEPTH_TINT_LEVELS[1]);
    expect(occ.getTintForDepth(2)).toBe(DEPTH_TINT_LEVELS[2]);
    expect(occ.getTintForDepth(3)).toBe(DEPTH_TINT_LEVELS[3]);
  });

  it("handles rotated item occlusion and top-down pixel hit testing accurately", () => {
    const bottom = makeItem("bot", 500, 500, 1, 0);
    const top = makeItem("top", 500, 500, 2, 45);
    const occ = new OcclusionSystem([bottom, top], masks);
    expect(occ.getState("bot")?.locked).toBe(true);
    expect(occ.hitTest(500, 500)?.instanceId).toBe("top");
  });
});
