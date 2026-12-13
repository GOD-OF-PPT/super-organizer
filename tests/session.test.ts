import { describe, expect, it } from "vitest";
import { buildBitmaskLookup } from "../src/core/occlusion.ts";
import { GameSession } from "../src/core/session.ts";
import type { AssetRegistryData, BitmaskEntry, LevelData } from "../src/core/types.ts";
import registryJson from "../src/data/asset-registry.json";
import bitmasksJson from "../src/data/item-bitmasks.json";

const registry = registryJson as unknown as AssetRegistryData;
const masks = buildBitmaskLookup(bitmasksJson as unknown as Record<string, BitmaskEntry>);

function buildSyntheticLevel(): LevelData {
  // 4 boxes: gloves(4), hanger(4), cup(4), hat(4) = 16 items spaced cleanly apart
  const items = [
    // 4 gloves (mixed variants!)
    { id: "g1", assetId: "ITEM_RB_01", frameName: "item_rb_glove_orange", cat: "gloves", x: 200, y: 900, z: 10 },
    { id: "g2", assetId: "ITEM_RB_02", frameName: "item_rb_glove_blue", cat: "gloves", x: 400, y: 900, z: 11 },
    { id: "g3", assetId: "ITEM_RB_03", frameName: "item_rb_glove_yellow", cat: "gloves", x: 600, y: 900, z: 12 },
    { id: "g4", assetId: "ITEM_RB_01", frameName: "item_rb_glove_orange", cat: "gloves", x: 800, y: 900, z: 13 },
    // 4 hangers
    { id: "h1", assetId: "ITEM_RB_04", frameName: "item_rb_hanger_wood", cat: "hanger", x: 200, y: 1200, z: 14 },
    { id: "h2", assetId: "ITEM_RB_05", frameName: "item_rb_hanger_black", cat: "hanger", x: 400, y: 1200, z: 15 },
    { id: "h3", assetId: "ITEM_RB_06", frameName: "item_rb_hanger_clip", cat: "hanger", x: 600, y: 1200, z: 16 },
    { id: "h4", assetId: "ITEM_RB_04", frameName: "item_rb_hanger_wood", cat: "hanger", x: 800, y: 1200, z: 17 },
    // 4 cups
    { id: "c1", assetId: "ITEM_CMN_37", frameName: "item_cmn_cup_grid_mug", cat: "cup", x: 200, y: 1500, z: 18 },
    { id: "c2", assetId: "ITEM_CMN_38", frameName: "item_cmn_cup_red_flower", cat: "cup", x: 400, y: 1500, z: 19 },
    { id: "c3", assetId: "ITEM_CMN_39", frameName: "item_cmn_cup_paper_star", cat: "cup", x: 600, y: 1500, z: 20 },
    { id: "c4", assetId: "ITEM_CMN_40", frameName: "item_cmn_cup_penguin", cat: "cup", x: 800, y: 1500, z: 21 },
    // 4 hats (4th box in queue - not active initially!)
    { id: "t1", assetId: "ITEM_CMN_26", frameName: "item_cmn_hat_cap_green", cat: "hat", x: 200, y: 1800, z: 22 },
    { id: "t2", assetId: "ITEM_CMN_27", frameName: "item_cmn_hat_cap_orange", cat: "hat", x: 400, y: 1800, z: 23 },
    { id: "t3", assetId: "ITEM_CMN_28", frameName: "item_cmn_hat_beanie_blue", cat: "hat", x: 600, y: 1800, z: 24 },
    { id: "t4", assetId: "ITEM_CMN_29", frameName: "item_cmn_hat_straw", cat: "hat", x: 800, y: 1800, z: 25 },
  ];

  return {
    levelId: "test_synth",
    levelNumber: 1,
    chapter: 1,
    title: "测试关卡",
    sceneId: "rooftop_balcony",
    sceneName: "顶楼阳台",
    threeStarTimeSec: 60,
    activeBoxCount: 3,
    initialBufferSlots: 7,
    boxQueue: [
      { categoryId: "gloves", targetCount: 4 },
      { categoryId: "hanger", targetCount: 4 },
      { categoryId: "cup", targetCount: 4 },
      { categoryId: "hat", targetCount: 4 },
    ],
    items: items.map((it) => ({
      instanceId: it.id,
      assetId: it.assetId,
      frameName: it.frameName,
      categoryId: it.cat,
      x: it.x,
      y: it.y,
      rotationDeg: 0,
      scale: 0.9,
      zIndex: it.z,
    })),
    solverMeta: { solvable: true, minPeakSlots: 0, maxDepth: 0, totalItems: 16 },
  };
}

describe("GameSession Core State Machine & Concurrency Locks", () => {
  it("matches multi-variant items by categoryId, enforces FillingFull lock, and auto-collects Combo from buffer & hold tray", () => {
    const level = buildSyntheticLevel();
    const session = new GameSession(level, registry, masks, { fullSlotGraceMode: true });

    // Pre-dump all 4 hats into buffer (non-active category), then takeout 3 into hold tray!
    for (const hid of ["t1", "t2", "t3", "t4"]) {
      const p = session.pickSceneItem(hid);
      expect(p.action).toBe("to_buffer");
      const s = session.settleIntoBuffer(hid);
      expect(s.tooltipDisplayName).toBe("帽子");
    }
    expect(session.bufferSlots.length).toBe(4);
    const moved = session.useTakeout();
    expect(moved.length).toBe(3);
    expect(session.bufferSlots.length).toBe(1);
    expect(session.holdTrayItems.length).toBe(3);

    // Rapidly pick all 4 gloves (orange, blue, yellow, orange) BEFORE any settle -> FillingFull activates on 4th
    for (const gid of ["g1", "g2", "g3", "g4"]) {
      const p = session.pickSceneItem(gid);
      expect(p.action).toBe("to_box");
      expect(p.targetBoxSlot).toBe(0);
    }
    expect(session.activeBoxes[0]?.fillingFull).toBe(true);

    // Settle 1..3
    expect(session.settleIntoBox(0).boxClearedSlot).toBeUndefined();
    expect(session.settleIntoBox(0).boxClearedSlot).toBeUndefined();
    expect(session.settleIntoBox(0).boxClearedSlot).toBeUndefined();

    // Settle 4th glove -> clears gloves box, pops "hat" box, and auto-transfers 1 from buffer + 3 from hold tray!
    const clearRes = session.settleIntoBox(0);
    expect(clearRes.boxClearedSlot).toBe(0);
    expect(clearRes.poppedNewBox?.categoryId).toBe("hat");
    expect(clearRes.autoTransfers.length).toBe(4);
    expect(clearRes.autoTransfers[0].source).toBe("buffer"); // Buffer drained first!
    expect(clearRes.autoTransfers[1].source).toBe("hold");
    expect(session.bufferSlots.length).toBe(0);
    expect(session.holdTrayItems.length).toBe(0);

    // Settle those 4 auto-transferred hats -> triggers Combo x2!
    session.settleIntoBox(0);
    session.settleIntoBox(0);
    session.settleIntoBox(0);
    const comboRes = session.settleIntoBox(0);
    expect(comboRes.boxClearedSlot).toBe(0);
    expect(comboRes.comboCount).toBe(2);
    expect(session.maxCombo).toBe(2);
  });

  it("respects fullSlotGraceMode vs strict 7/7 fail mode and supports In-Flight reservation lock", () => {
    const level = buildSyntheticLevel();
    // Add 4 extra non-matching hats/keys so we can fill all 7 slots
    for (let i = 0; i < 4; i++) {
      level.items.push({
        instanceId: `extra_${i}`,
        assetId: "ITEM_CMN_30",
        frameName: "item_cmn_key_bunch",
        categoryId: "keys",
        x: 1100 + i * 160,
        y: 1800,
        rotationDeg: 0,
        scale: 0.9,
        zIndex: 30 + i,
      });
    }

    // Mode A: Grace Mode = true -> filling 7th slot does NOT fail while surface matches remain!
    const graceSession = new GameSession(level, registry, masks, { fullSlotGraceMode: true });
    const sevenNonMatch = ["t1", "t2", "t3", "t4", "extra_0", "extra_1", "extra_2"];
    for (const id of sevenNonMatch) {
      expect(graceSession.pickSceneItem(id).action).toBe("to_buffer");
      const res = graceSession.settleIntoBuffer(id);
      expect(res.gameOver).toBe(false);
    }
    expect(graceSession.bufferSlots.length).toBe(7);
    expect(graceSession.status).toBe("playing");

    // Still allowed to pick a matching glove into box 0!
    expect(graceSession.pickSceneItem("g1").action).toBe("to_box");
    // Attempting to pick an 8th non-matching item triggers rejected_full -> failed!
    expect(graceSession.pickSceneItem("extra_3").action).toBe("rejected_full");
    expect(graceSession.status).toBe("failed");

    // Revive moves 3 items out and resumes playing
    expect(graceSession.canRevive()).toBe(true);
    expect(graceSession.useRevive().length).toBe(3);
    expect(graceSession.status).toBe("playing");
    expect(graceSession.bufferSlots.length).toBe(4);

    // Mode B: Strict Mode = false -> settling 7th slot immediately fails
    const strictSession = new GameSession(level, registry, masks, { fullSlotGraceMode: false });
    let triggeredFail = false;
    for (const id of sevenNonMatch) {
      strictSession.pickSceneItem(id);
      const res = strictSession.settleIntoBuffer(id);
      if (res.gameOver) triggeredFail = true;
    }
    expect(triggeredFail).toBe(true);
    expect(strictSession.status).toBe("failed");
  });

  it("round-trips InLevelSnapshot losslessly without losing boxes, buffer, hold tray or remaining items", () => {
    const level = buildSyntheticLevel();
    const s1 = new GameSession(level, registry, masks, { fullSlotGraceMode: true });
    s1.pickSceneItem("g1");
    s1.settleIntoBox(0);
    s1.pickSceneItem("t1");
    s1.settleIntoBuffer("t1");
    s1.pickSceneItem("t2");
    s1.settleIntoBuffer("t2");
    s1.useTakeout();
    s1.elapsedSec = 42;

    const snap = s1.exportSnapshot();
    const s2 = new GameSession(level, registry, masks, { fullSlotGraceMode: true }, snap);

    expect(s2.elapsedSec).toBe(42);
    expect(s2.activeBoxes[0]?.settledCount).toBe(1);
    expect(s2.holdTrayItems.length).toBe(2);
    expect(s2.getRemainingSceneItemCount()).toBe(13);
  });

  it("supports iOS 5+2 unlockable buffer slots, 2+1 unlockable 3rd box, per-box 装满 instant fill, and Broom sweep", () => {
    const level = buildSyntheticLevel();
    level.activeBoxCount = 2;
    level.initialBufferSlots = 5;
    // Place cup c1 buried directly beneath glove g1 so Broom sweep must lift c1 or unlock it
    const c1 = level.items.find((x) => x.instanceId === "c1")!;
    const g1 = level.items.find((x) => x.instanceId === "g1")!;
    // Stack extra blocker directly on top of g1 to test Broom sweeping buried target g1 to surface
    level.items.push({
      instanceId: "blocker_top",
      assetId: "ITEM_CMN_54",
      frameName: "item_cmn_bag_backpack",
      categoryId: "bag",
      x: g1.x,
      y: g1.y,
      rotationDeg: 0,
      scale: 1.3,
      zIndex: 99,
    });
    // Also place blockers over g2, g3, g4 so every glove is buried initially
    for (const gid of ["g2", "g3", "g4"]) {
      const g = level.items.find((x) => x.instanceId === gid)!;
      level.items.push({
        instanceId: `blk_${gid}`,
        assetId: "ITEM_CMN_54",
        frameName: "item_cmn_bag_backpack",
        categoryId: "bag",
        x: g.x,
        y: g.y,
        rotationDeg: 0,
        scale: 1.3,
        zIndex: 100,
      });
    }
    expect(c1).toBeDefined();

    const session = new GameSession(level, registry, masks, { fullSlotGraceMode: true });
    expect(session.activeBoxes.length).toBe(2);
    expect(session.unlockedBufferSlots).toBe(5);
    expect(session.canUnlockBufferSlot()).toBe(true);
    expect(session.canUnlockExtraBox()).toBe(true);

    // 1. Unlock buffer slots 5 -> 6 -> 7, then capped
    expect(session.unlockBufferSlot()).toBe(5);
    expect(session.unlockedBufferSlots).toBe(6);
    expect(session.unlockBufferSlot()).toBe(6);
    expect(session.unlockedBufferSlots).toBe(7);
    expect(session.canUnlockBufferSlot()).toBe(false);

    // 2. Unlock 3rd box (2 -> 3) -> pops "cup" box into slot 2
    const unlockBoxRes = session.unlockExtraBox();
    expect(session.activeBoxes.length).toBe(3);
    expect(unlockBoxRes.newBox?.categoryId).toBe("cup");
    expect(session.canUnlockExtraBox()).toBe(false);

    // 3. Broom sweep lifts a buried glove straight to surface depth=0
    expect(session.getOcclusionState("g1")?.locked).toBe(true);
    const broom = session.useBroomSweepAndHint();
    expect(broom.kind).toBe("direct_target");
    expect(broom.sweptToSurface).toBe(true);
    expect(session.getOcclusionState(broom.targetInstanceId!)?.locked).toBe(false);

    // 4. Per-box "装满" (fillBoxInstantly) collects all 4 gloves (slot 0) and clears box on settle!
    expect(session.canFillBoxInstantly(0)).toBe(true);
    const fillRes = session.fillBoxInstantly(0);
    expect(fillRes.transfers.length).toBe(4);
    expect(session.activeBoxes[0]?.fillingFull).toBe(true);
    let cleared = false;
    for (let k = 0; k < fillRes.transfers.length; k++) {
      const s = session.settleIntoBox(0);
      if (s.boxClearedSlot === 0) cleared = true;
    }
    expect(cleared).toBe(true);
    expect(session.activeBoxes[0]?.categoryId).toBe("hat");

    // 5. Snapshot preserves unlockedBufferSlots=7 and extraBoxUnlocked=true (3 boxes)
    const snap = session.exportSnapshot();
    expect(snap.unlockedBufferSlots).toBe(7);
    const restored = new GameSession(level, registry, masks, { fullSlotGraceMode: true }, snap);
    expect(restored.unlockedBufferSlots).toBe(7);
    expect(restored.activeBoxes.length).toBe(3);
  });
});
