import {
  OcclusionSystem,
  type DecodedBitmask,
  type ItemOcclusionState,
  type OcclusionItemInput,
} from "./occlusion.ts";
import type {
  ActiveBoxState,
  AssetRegistryData,
  BufferItemState,
  InLevelSnapshot,
  LevelData,
  LevelOrderBoxSpec,
} from "./types.ts";

export const INITIAL_BUFFER_CAPACITY = 5;
export const MAX_BUFFER_CAPACITY = 7;
export const BASE_BUFFER_CAPACITY = MAX_BUFFER_CAPACITY;
export const MAX_HOLD_TRAY_CAPACITY = 6;
export const MAX_REVIVES_PER_LEVEL = 2;

export interface FillBoxTransfer {
  source: "buffer" | "hold" | "scene";
  instanceId: string;
  frameName: string;
}

export interface BroomHintResult extends HintRecommendation {
  sweptToSurface: boolean;
}

export interface AutoCollectTransfer {
  source: "buffer" | "hold";
  item: BufferItemState;
  targetBoxSlot: number;
  delayMs: number;
}

export interface PickResult {
  action:
    | "to_box"
    | "to_buffer"
    | "blocked"
    | "rejected_full"
    | "ignored";
  instanceId: string;
  targetBoxSlot?: number;
  targetBufferIndex?: number;
  directBlockers?: string[];
  newlyUnlocked?: string[];
  displayName?: string;
}

export interface SettleResult {
  boxClearedSlot?: number;
  poppedNewBox?: ActiveBoxState | null;
  autoTransfers: AutoCollectTransfer[];
  comboCount: number;
  gameOver: boolean;
  victory: boolean;
  bufferFullWarning: boolean;
  tooltipSlotIndex?: number;
  tooltipDisplayName?: string;
}

export interface HintRecommendation {
  kind: "direct_target" | "unblock_target" | "none";
  targetInstanceId?: string;
  blockerInstanceId?: string;
  boxSlotIndex?: number;
  categoryName?: string;
}

export interface SessionConfig {
  fullSlotGraceMode: boolean;
}

export class GameSession {
  public readonly level: LevelData;
  public readonly registry: AssetRegistryData;
  public readonly occlusion: OcclusionSystem;

  public activeBoxes: (ActiveBoxState | null)[] = [];
  public remainingBoxQueue: LevelOrderBoxSpec[] = [];
  public bufferSlots: BufferItemState[] = [];
  public holdTrayItems: BufferItemState[] = [];

  public inFlightToBufferCount = 0;
  public unlockedBufferSlots = INITIAL_BUFFER_CAPACITY;
  public extraBoxUnlocked = false;
  public reviveUsedCount = 0;
  public currentCombo = 0;
  public maxCombo = 0;
  public elapsedSec = 0;
  public status: "playing" | "victory" | "failed" = "playing";

  public config: SessionConfig;

  private readonly itemMap = new Map<string, OcclusionItemInput>();
  private readonly pickedIds = new Set<string>();
  private readonly pendingBufferItems = new Map<string, BufferItemState>();

  constructor(
    level: LevelData,
    registry: AssetRegistryData,
    masks: Map<string, DecodedBitmask>,
    config: SessionConfig = { fullSlotGraceMode: true },
    snapshot?: InLevelSnapshot | null
  ) {
    this.level = level;
    this.registry = registry;
    this.config = { ...config };

    const assetById = new Map(registry.assets.map((a) => [a.assetId, a]));
    const allInputs: OcclusionItemInput[] = level.items.map((it) => {
      const entry = assetById.get(it.assetId);
      const input: OcclusionItemInput = {
        ...it,
        width: entry?.width ?? 140,
        height: entry?.height ?? 140,
      };
      this.itemMap.set(it.instanceId, input);
      return input;
    });

    let validRemainingInputs: OcclusionItemInput[] | null = null;
    let validRemainingSet: Set<string> | null = null;

    if (snapshot && snapshot.levelId === level.levelId) {
      const remainingSet = new Set(snapshot.remainingSceneItemIds);
      const remainingInputs: OcclusionItemInput[] = [];
      for (const inp of allInputs) {
        if (remainingSet.has(inp.instanceId)) {
          remainingInputs.push(inp);
        }
      }

      // Verify snapshot integrity against current level.json (protects against future level edits)
      const availByCategory = new Map<string, number>();
      for (const inp of remainingInputs) {
        availByCategory.set(inp.categoryId, (availByCategory.get(inp.categoryId) ?? 0) + 1);
      }
      for (const b of snapshot.bufferSlots ?? []) {
        availByCategory.set(b.categoryId, (availByCategory.get(b.categoryId) ?? 0) + 1);
      }
      for (const h of snapshot.holdTrayItems ?? []) {
        availByCategory.set(h.categoryId, (availByCategory.get(h.categoryId) ?? 0) + 1);
      }

      const neededByCategory = new Map<string, number>();
      for (const box of snapshot.activeBoxes ?? []) {
        const need = Math.max(0, box.targetCount - box.settledCount);
        if (need > 0) {
          neededByCategory.set(box.categoryId, (neededByCategory.get(box.categoryId) ?? 0) + need);
        }
      }
      for (const q of snapshot.remainingBoxQueue ?? []) {
        neededByCategory.set(q.categoryId, (neededByCategory.get(q.categoryId) ?? 0) + q.targetCount);
      }

      let snapshotConsistent = remainingInputs.length > 0 || neededByCategory.size === 0;
      for (const [cat, need] of neededByCategory.entries()) {
        if ((availByCategory.get(cat) ?? 0) < need) {
          snapshotConsistent = false;
          break;
        }
      }

      if (snapshotConsistent) {
        validRemainingInputs = remainingInputs;
        validRemainingSet = remainingSet;
      }
    }

    if (snapshot && validRemainingInputs && validRemainingSet) {
      for (const inp of allInputs) {
        if (!validRemainingSet.has(inp.instanceId)) {
          this.pickedIds.add(inp.instanceId);
        }
      }
      this.occlusion = new OcclusionSystem(validRemainingInputs, masks);
      this.elapsedSec = snapshot.elapsedSec;
      this.reviveUsedCount = snapshot.reviveUsedCount;
      this.extraBoxUnlocked = snapshot.extraBoxUnlocked;
      this.unlockedBufferSlots = Math.max(
        1,
        Math.min(
          MAX_BUFFER_CAPACITY,
          snapshot.unlockedBufferSlots ?? level.initialBufferSlots ?? INITIAL_BUFFER_CAPACITY
        )
      );
      this.maxCombo = snapshot.maxCombo;
      this.remainingBoxQueue = snapshot.remainingBoxQueue.map((b) => ({ ...b }));
      this.bufferSlots = snapshot.bufferSlots.map((b) => ({ ...b }));
      this.holdTrayItems = snapshot.holdTrayItems.map((b) => ({ ...b }));

      const slotCount = this.extraBoxUnlocked
        ? level.activeBoxCount + 1
        : level.activeBoxCount;
      this.activeBoxes = Array.from({ length: slotCount }, () => null);
      for (const b of snapshot.activeBoxes) {
        if (b.slotIndex >= 0 && b.slotIndex < this.activeBoxes.length) {
          this.activeBoxes[b.slotIndex] = {
            slotIndex: b.slotIndex,
            categoryId: b.categoryId,
            displayName: this.getCategoryName(b.categoryId),
            targetCount: b.targetCount,
            settledCount: b.settledCount,
            inFlightCount: 0,
            fillingFull: b.settledCount >= b.targetCount,
          };
        }
      }
    } else {
      this.occlusion = new OcclusionSystem(allInputs, masks);
      this.unlockedBufferSlots = Math.max(
        1,
        Math.min(MAX_BUFFER_CAPACITY, level.initialBufferSlots ?? INITIAL_BUFFER_CAPACITY)
      );
      this.remainingBoxQueue = level.boxQueue.map((b) => ({ ...b }));
      this.activeBoxes = Array.from({ length: level.activeBoxCount }, () => null);
      for (let i = 0; i < level.activeBoxCount; i++) {
        this.popNextBoxIntoSlot(i);
      }
    }
  }

  public getCategoryName(categoryId: string): string {
    return this.registry.categories[categoryId]?.displayName ?? categoryId;
  }

  public getRemainingSceneItemCount(): number {
    return this.occlusion.getRemainingIds().length;
  }

  public getTotalBoxCount(): number {
    return this.level.boxQueue.length;
  }

  public getCompletedBoxCount(): number {
    const activeAlive = this.activeBoxes.filter((b) => b !== null).length;
    return this.level.boxQueue.length - this.remainingBoxQueue.length - activeAlive;
  }

  public getOcclusionState(instanceId: string): ItemOcclusionState | undefined {
    return this.occlusion.getState(instanceId);
  }

  /**
   * Finds the best active box matching categoryId:
   * - Not FillingFull (settled + inFlight < targetCount)
   * - Prefers smallest remaining gap (targetCount - settled - inFlight)
   * - Tie-breaks left-to-right by slotIndex
   */
  public findMatchingActiveBoxSlot(categoryId: string): number {
    let bestSlot = -1;
    let bestGap = Infinity;
    for (let i = 0; i < this.activeBoxes.length; i++) {
      const box = this.activeBoxes[i];
      if (!box || box.categoryId !== categoryId || box.fillingFull) continue;
      const gap = box.targetCount - box.settledCount - box.inFlightCount;
      if (gap > 0 && gap < bestGap) {
        bestGap = gap;
        bestSlot = i;
      }
    }
    return bestSlot;
  }

  public hasAnySurfaceBoxMatch(): boolean {
    const remaining = this.occlusion.getRemainingItems();
    for (const item of remaining) {
      const st = this.occlusion.getState(item.instanceId);
      if (st && !st.locked) {
        if (this.findMatchingActiveBoxSlot(item.categoryId) !== -1) {
          return true;
        }
      }
    }
    return false;
  }

  public isBufferDanger(): boolean {
    return this.bufferSlots.length + this.inFlightToBufferCount >= this.unlockedBufferSlots - 1;
  }

  /**
   * Step 1 of player tapping a scene item: immediately validates occlusion, reserves
   * either a matching box slot (with FillingFull lock) or a buffer slot (In-Flight Reservation),
   * removes item from scene occlusion DAG, and returns animation instructions.
   */
  public pickSceneItem(instanceId: string): PickResult {
    if (this.status !== "playing") {
      return { action: "ignored", instanceId };
    }
    if (this.pickedIds.has(instanceId)) {
      return { action: "ignored", instanceId };
    }
    const item = this.itemMap.get(instanceId);
    if (!item) {
      return { action: "ignored", instanceId };
    }

    const occ = this.occlusion.getState(instanceId);
    if (occ && occ.locked) {
      return {
        action: "blocked",
        instanceId,
        directBlockers: [...occ.directBlockers],
      };
    }

    const displayName = this.getCategoryName(item.categoryId);
    const matchingSlot = this.findMatchingActiveBoxSlot(item.categoryId);

    if (matchingSlot !== -1) {
      const box = this.activeBoxes[matchingSlot]!;
      box.inFlightCount += 1;
      if (box.settledCount + box.inFlightCount >= box.targetCount) {
        box.fillingFull = true;
      }
      this.pickedIds.add(instanceId);
      const newlyUnlocked = this.occlusion.removeItem(instanceId);
      return {
        action: "to_box",
        instanceId,
        targetBoxSlot: matchingSlot,
        newlyUnlocked,
        displayName,
      };
    }

    // Non-matching item -> must reserve an unlocked slot in the buffer bar
    const projectedCount = this.bufferSlots.length + this.inFlightToBufferCount;
    if (projectedCount >= this.unlockedBufferSlots) {
      // Unlocked buffer already full and player clicked a non-matching item -> trigger fail!
      this.status = "failed";
      return {
        action: "rejected_full",
        instanceId,
        displayName,
      };
    }

    // Reset streak combo when dumping a non-matching blocker into buffer
    this.currentCombo = 0;

    this.inFlightToBufferCount += 1;
    this.pickedIds.add(instanceId);
    const newlyUnlocked = this.occlusion.removeItem(instanceId);
    const bufEntry: BufferItemState = {
      instanceId: item.instanceId,
      assetId: item.assetId,
      frameName: item.frameName,
      categoryId: item.categoryId,
      displayName,
    };
    this.pendingBufferItems.set(instanceId, bufEntry);

    const previewIndex = this.computeBufferInsertIndex(item.categoryId);
    return {
      action: "to_buffer",
      instanceId,
      targetBufferIndex: previewIndex,
      newlyUnlocked,
      displayName,
    };
  }

  /**
   * Step 2A: Called when an item finishes flying into its target storage box.
   */
  public settleIntoBox(slotIndex: number): SettleResult {
    const result: SettleResult = {
      autoTransfers: [],
      comboCount: this.currentCombo,
      gameOver: false,
      victory: false,
      bufferFullWarning: this.isBufferDanger(),
    };

    const box = this.activeBoxes[slotIndex];
    if (!box) return result;

    box.inFlightCount = Math.max(0, box.inFlightCount - 1);
    box.settledCount += 1;

    if (box.settledCount >= box.targetCount) {
      result.boxClearedSlot = slotIndex;
      this.currentCombo += 1;
      if (this.currentCombo > this.maxCombo) {
        this.maxCombo = this.currentCombo;
      }
      result.comboCount = this.currentCombo;

      // Pop next box from boxQueue into this slot
      const popped = this.popNextBoxIntoSlot(slotIndex);
      result.poppedNewBox = popped;

      if (popped) {
        result.autoTransfers = this.collectAutoTransfersForSlot(slotIndex);
      }
    }

    // Check victory (all boxes null and queue empty and no items in flight)
    if (this.checkVictoryCondition()) {
      this.status = "victory";
      result.victory = true;
    } else if (this.shouldTriggerFailAfterSettle()) {
      this.status = "failed";
      result.gameOver = true;
    }

    result.bufferFullWarning = this.isBufferDanger();
    return result;
  }

  /**
   * Step 2B: Called when an item finishes flying into the 7-slot buffer bar.
   */
  public settleIntoBuffer(instanceId: string): SettleResult {
    const result: SettleResult = {
      autoTransfers: [],
      comboCount: this.currentCombo,
      gameOver: false,
      victory: false,
      bufferFullWarning: this.isBufferDanger(),
    };

    const entry = this.pendingBufferItems.get(instanceId);
    this.pendingBufferItems.delete(instanceId);
    this.inFlightToBufferCount = Math.max(0, this.inFlightToBufferCount - 1);

    if (!entry) return result;

    // Edge case: while this item was mid-flight to buffer, a new box matching its category popped!
    const newlyOpenedSlot = this.findMatchingActiveBoxSlot(entry.categoryId);
    if (newlyOpenedSlot !== -1) {
      const box = this.activeBoxes[newlyOpenedSlot]!;
      box.inFlightCount += 1;
      if (box.settledCount + box.inFlightCount >= box.targetCount) {
        box.fillingFull = true;
      }
      result.autoTransfers.push({
        source: "buffer",
        item: entry,
        targetBoxSlot: newlyOpenedSlot,
        delayMs: 0,
      });
      result.bufferFullWarning = this.isBufferDanger();
      return result;
    }

    // Insert adjacent to same categoryId for tidy grouping
    const insertIdx = this.computeBufferInsertIndex(entry.categoryId);
    this.bufferSlots.splice(insertIdx, 0, entry);
    result.tooltipSlotIndex = insertIdx;
    result.tooltipDisplayName = entry.displayName;
    result.bufferFullWarning = this.isBufferDanger();

    if (this.shouldTriggerFailAfterSettle()) {
      this.status = "failed";
      result.gameOver = true;
    }

    return result;
  }

  /**
   * Prop 1: "取出" — moves up to 3 leftmost items from 7-slot buffer into floating hold tray (max 6).
   */
  public canUseTakeout(): boolean {
    return (
      this.status === "playing" &&
      this.bufferSlots.length > 0 &&
      this.holdTrayItems.length < MAX_HOLD_TRAY_CAPACITY
    );
  }

  public useTakeout(): BufferItemState[] {
    if (!this.canUseTakeout()) return [];
    const freeHold = MAX_HOLD_TRAY_CAPACITY - this.holdTrayItems.length;
    const count = Math.min(3, this.bufferSlots.length, freeHold);
    const moved = this.bufferSlots.splice(0, count);
    this.holdTrayItems.push(...moved);
    return moved;
  }

  /**
   * Prop 2: "提示" — locates leftmost active box target on surface, or shallowest target + its top blocker.
   */
  public getHintRecommendation(): HintRecommendation {
    const remaining = this.occlusion.getRemainingItems();
    for (let slot = 0; slot < this.activeBoxes.length; slot++) {
      const box = this.activeBoxes[slot];
      if (!box || box.fillingFull) continue;

      const candidates = remaining.filter((it) => it.categoryId === box.categoryId);
      if (candidates.length === 0) continue;

      // 1. Prefer surface unlocked item
      const unlocked = candidates.find((it) => {
        const st = this.occlusion.getState(it.instanceId);
        return st && !st.locked;
      });
      if (unlocked) {
        return {
          kind: "direct_target",
          targetInstanceId: unlocked.instanceId,
          boxSlotIndex: slot,
          categoryName: box.displayName,
        };
      }

      // 2. Otherwise pick shallowest locked target and walk up to a surface blocker above it
      let shallowest = candidates[0];
      let bestDepth = Infinity;
      for (const c of candidates) {
        const st = this.occlusion.getState(c.instanceId);
        const d = st?.depth ?? 99;
        if (d < bestDepth) {
          bestDepth = d;
          shallowest = c;
        }
      }

      const blockerId = this.findTopUnlockedBlocker(shallowest.instanceId);
      if (blockerId) {
        return {
          kind: "unblock_target",
          targetInstanceId: shallowest.instanceId,
          blockerInstanceId: blockerId,
          boxSlotIndex: slot,
          categoryName: box.displayName,
        };
      }
    }
    return { kind: "none" };
  }

  /**
   * Prop 1 (iOS leftmost): Unlock one locked buffer slot (5 -> 6 -> 7).
   */
  public canUnlockBufferSlot(): boolean {
    return this.status === "playing" && this.unlockedBufferSlots < MAX_BUFFER_CAPACITY;
  }

  public unlockBufferSlot(): number | null {
    if (!this.canUnlockBufferSlot()) return null;
    const newlyUnlockedIndex = this.unlockedBufferSlots;
    this.unlockedBufferSlots += 1;
    return newlyUnlockedIndex;
  }

  /**
   * Prop 2 (iOS Broom): Sweeps a buried target item to the top surface if needed, and
   * returns the surface target to illuminate with the golden silhouette glow.
   */
  public useBroomSweepAndHint(): BroomHintResult {
    const rec = this.getHintRecommendation();
    if (rec.kind === "unblock_target" && rec.targetInstanceId) {
      this.occlusion.liftItemToTop(rec.targetInstanceId);
      return {
        kind: "direct_target",
        targetInstanceId: rec.targetInstanceId,
        boxSlotIndex: rec.boxSlotIndex,
        categoryName: rec.categoryName,
        sweptToSurface: true,
      };
    }
    return { ...rec, sweptToSurface: false };
  }

  /**
   * Per-box orange "装满" quick-fill pill: gathers remaining needed items for slotIndex
   * from buffer -> hold tray -> scene items, reserving them into box.inFlightCount.
   */
  public canFillBoxInstantly(slotIndex: number): boolean {
    if (this.status !== "playing") return false;
    const box = this.activeBoxes[slotIndex];
    if (!box || box.fillingFull) return false;
    return box.settledCount + box.inFlightCount < box.targetCount;
  }

  public fillBoxInstantly(slotIndex: number): { transfers: FillBoxTransfer[] } {
    if (!this.canFillBoxInstantly(slotIndex)) return { transfers: [] };
    const box = this.activeBoxes[slotIndex]!;
    let needed = box.targetCount - box.settledCount - box.inFlightCount;
    const transfers: FillBoxTransfer[] = [];

    // 1. Drain matching items from buffer first
    for (let i = 0; i < this.bufferSlots.length && needed > 0; ) {
      if (this.bufferSlots[i].categoryId === box.categoryId) {
        const [item] = this.bufferSlots.splice(i, 1);
        transfers.push({
          source: "buffer",
          instanceId: item.instanceId,
          frameName: item.frameName,
        });
        needed -= 1;
      } else {
        i += 1;
      }
    }

    // 2. Drain matching items from hold tray second
    for (let i = 0; i < this.holdTrayItems.length && needed > 0; ) {
      if (this.holdTrayItems[i].categoryId === box.categoryId) {
        const [item] = this.holdTrayItems.splice(i, 1);
        transfers.push({
          source: "hold",
          instanceId: item.instanceId,
          frameName: item.frameName,
        });
        needed -= 1;
      } else {
        i += 1;
      }
    }

    // 3. Collect remaining matching items from scene (shallowest / highest zIndex first)
    if (needed > 0) {
      const sceneCandidates = this.occlusion
        .getRemainingItems()
        .filter((it) => it.categoryId === box.categoryId && !this.pickedIds.has(it.instanceId))
        .sort((a, b) => {
          const da = this.occlusion.getState(a.instanceId)?.depth ?? 0;
          const db = this.occlusion.getState(b.instanceId)?.depth ?? 0;
          if (da !== db) return da - db;
          return b.zIndex - a.zIndex;
        });

      for (const it of sceneCandidates) {
        if (needed <= 0) break;
        this.pickedIds.add(it.instanceId);
        this.occlusion.removeItem(it.instanceId);
        transfers.push({
          source: "scene",
          instanceId: it.instanceId,
          frameName: it.frameName,
        });
        needed -= 1;
      }
    }

    if (transfers.length > 0) {
      box.inFlightCount += transfers.length;
      if (box.settledCount + box.inFlightCount >= box.targetCount) {
        box.fillingFull = true;
      }
    }
    return { transfers };
  }

  /**
   * Prop 4: "+箱位" — unlocks an extra parallel storage box slot (e.g. 2 -> 3) and immediately auto-collects.
   */
  public canUnlockExtraBox(): boolean {
    return (
      this.status === "playing" &&
      !this.extraBoxUnlocked &&
      this.remainingBoxQueue.length > 0
    );
  }

  public unlockExtraBox(): {
    newBox: ActiveBoxState | null;
    autoTransfers: AutoCollectTransfer[];
  } {
    if (!this.canUnlockExtraBox()) {
      return { newBox: null, autoTransfers: [] };
    }
    this.extraBoxUnlocked = true;
    const newSlot = this.activeBoxes.length;
    this.activeBoxes.push(null);
    const newBox = this.popNextBoxIntoSlot(newSlot);
    const autoTransfers = newBox ? this.collectAutoTransfersForSlot(newSlot) : [];
    return { newBox, autoTransfers };
  }

  /**
   * Revive from failed full-buffer state: force-moves up to 3 leftmost buffer items to hold tray
   * (expanding hold capacity temporarily if needed so at least 3 slots open) and resumes play.
   */
  public canRevive(): boolean {
    return this.status === "failed" && this.reviveUsedCount < MAX_REVIVES_PER_LEVEL;
  }

  public useRevive(): BufferItemState[] {
    if (!this.canRevive()) return [];
    this.reviveUsedCount += 1;
    const count = Math.min(3, this.bufferSlots.length);
    const moved = this.bufferSlots.splice(0, count);
    this.holdTrayItems.push(...moved);
    this.status = "playing";
    return moved;
  }

  public exportSnapshot(): InLevelSnapshot {
    // Fold any in-flight items atomically into the exported snapshot so mid-flight reloads/unloads
    // can never drop a picked item or desync box counts.
    const queueCopy = this.remainingBoxQueue.map((q) => ({ ...q }));
    const activeBoxes: InLevelSnapshot["activeBoxes"] = [];
    for (const b of this.activeBoxes) {
      if (!b) continue;
      const effectiveSettled = b.settledCount + b.inFlightCount;
      if (effectiveSettled >= b.targetCount) {
        const nextSpec = queueCopy.shift();
        if (nextSpec) {
          activeBoxes.push({
            slotIndex: b.slotIndex,
            categoryId: nextSpec.categoryId,
            targetCount: nextSpec.targetCount,
            settledCount: 0,
          });
        }
      } else {
        activeBoxes.push({
          slotIndex: b.slotIndex,
          categoryId: b.categoryId,
          targetCount: b.targetCount,
          settledCount: effectiveSettled,
        });
      }
    }

    const bufferCopy = this.bufferSlots.map((b) => ({ ...b }));
    const existingIds = new Set(bufferCopy.map((b) => b.instanceId));
    for (const pending of this.pendingBufferItems.values()) {
      if (!existingIds.has(pending.instanceId)) {
        bufferCopy.push({ ...pending });
        existingIds.add(pending.instanceId);
      }
    }

    return {
      levelId: this.level.levelId,
      sceneId: this.level.sceneId,
      elapsedSec: Math.round(this.elapsedSec),
      reviveUsedCount: this.reviveUsedCount,
      extraBoxUnlocked: this.extraBoxUnlocked,
      unlockedBufferSlots: this.unlockedBufferSlots,
      maxCombo: this.maxCombo,
      activeBoxes,
      remainingBoxQueue: queueCopy,
      bufferSlots: bufferCopy,
      holdTrayItems: this.holdTrayItems.map((b) => ({ ...b })),
      remainingSceneItemIds: this.occlusion.getRemainingIds(),
      savedAtMs: Date.now(),
    };
  }

  public getProgressSummary(): {
    pickedItems: number;
    remainingItems: number;
    totalItems: number;
    elapsedSec: number;
  } {
    const totalItems = this.level.items.length;
    const remainingItems = this.occlusion.getRemainingIds().length;
    return {
      pickedItems: Math.max(0, totalItems - remainingItems),
      remainingItems,
      totalItems,
      elapsedSec: Math.round(this.elapsedSec),
    };
  }

  public computeStars(): 1 | 2 | 3 {
    let stars = 1;
    if (this.elapsedSec <= this.level.threeStarTimeSec) stars += 1;
    if (this.reviveUsedCount === 0) stars += 1;
    return stars as 1 | 2 | 3;
  }

  private popNextBoxIntoSlot(slotIndex: number): ActiveBoxState | null {
    const nextSpec = this.remainingBoxQueue.shift();
    if (!nextSpec) {
      this.activeBoxes[slotIndex] = null;
      return null;
    }
    const box: ActiveBoxState = {
      slotIndex,
      categoryId: nextSpec.categoryId,
      displayName: this.getCategoryName(nextSpec.categoryId),
      targetCount: nextSpec.targetCount,
      settledCount: 0,
      inFlightCount: 0,
      fillingFull: false,
    };
    this.activeBoxes[slotIndex] = box;
    return box;
  }

  private collectAutoTransfersForSlot(slotIndex: number): AutoCollectTransfer[] {
    const box = this.activeBoxes[slotIndex];
    if (!box || box.fillingFull) return [];

    const transfers: AutoCollectTransfer[] = [];
    let delay = 0;

    // 1. Scan 7-slot main buffer first to maximize main slot relief
    for (let i = 0; i < this.bufferSlots.length; ) {
      if (box.settledCount + box.inFlightCount >= box.targetCount) break;
      if (this.bufferSlots[i].categoryId === box.categoryId) {
        const [item] = this.bufferSlots.splice(i, 1);
        box.inFlightCount += 1;
        if (box.settledCount + box.inFlightCount >= box.targetCount) {
          box.fillingFull = true;
        }
        transfers.push({
          source: "buffer",
          item,
          targetBoxSlot: slotIndex,
          delayMs: delay,
        });
        delay += 70;
      } else {
        i += 1;
      }
    }

    // 2. Scan floating takeout hold tray second
    for (let i = 0; i < this.holdTrayItems.length; ) {
      if (box.settledCount + box.inFlightCount >= box.targetCount) break;
      if (this.holdTrayItems[i].categoryId === box.categoryId) {
        const [item] = this.holdTrayItems.splice(i, 1);
        box.inFlightCount += 1;
        if (box.settledCount + box.inFlightCount >= box.targetCount) {
          box.fillingFull = true;
        }
        transfers.push({
          source: "hold",
          item,
          targetBoxSlot: slotIndex,
          delayMs: delay,
        });
        delay += 70;
      } else {
        i += 1;
      }
    }

    return transfers;
  }

  private computeBufferInsertIndex(categoryId: string): number {
    let lastSame = -1;
    for (let i = 0; i < this.bufferSlots.length; i++) {
      if (this.bufferSlots[i].categoryId === categoryId) {
        lastSame = i;
      }
    }
    return lastSame === -1 ? this.bufferSlots.length : lastSame + 1;
  }

  private hasAnyInFlightAnimations(): boolean {
    if (this.inFlightToBufferCount > 0) return true;
    for (const box of this.activeBoxes) {
      if (box && box.inFlightCount > 0) return true;
    }
    return false;
  }

  private checkVictoryCondition(): boolean {
    if (this.hasAnyInFlightAnimations()) return false;
    if (this.remainingBoxQueue.length > 0) return false;
    for (const box of this.activeBoxes) {
      if (box !== null) return false;
    }
    return true;
  }

  private shouldTriggerFailAfterSettle(): boolean {
    if (this.status !== "playing") return false;
    // Wait until all in-flight animations have settled before declaring defeat
    if (this.hasAnyInFlightAnimations()) return false;
    if (this.bufferSlots.length < this.unlockedBufferSlots) return false;

    // Check if any item currently in buffer/hold matches an active box (should have been pulled)
    for (const b of this.bufferSlots) {
      if (this.findMatchingActiveBoxSlot(b.categoryId) !== -1) return false;
    }

    if (!this.config.fullSlotGraceMode) {
      // Strict iOS original mode: 7/7 full immediately fails
      return true;
    }

    // Grace mode: player can keep picking surface items matching top boxes;
    // fail only if NO unlocked surface item matches any active box
    return !this.hasAnySurfaceBoxMatch();
  }

  private findTopUnlockedBlocker(lockedId: string): string | null {
    const visited = new Set<string>();
    const queue = [lockedId];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (visited.has(curr)) continue;
      visited.add(curr);
      const st = this.occlusion.getState(curr);
      if (!st) continue;
      if (!st.locked && curr !== lockedId) {
        return curr;
      }
      for (const b of st.directBlockers) {
        if (!visited.has(b)) queue.push(b);
      }
    }
    return null;
  }
}
