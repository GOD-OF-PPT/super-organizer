import { OcclusionSystem, type DecodedBitmask, type OcclusionItemInput } from "./occlusion.ts";
import { INITIAL_BUFFER_CAPACITY } from "./session.ts";
import type { AssetRegistryData, LevelData, LevelOrderBoxSpec } from "./types.ts";

export interface SolverResult {
  solvable: boolean;
  minPeakSlots: number;
  maxDepth: number;
  totalSteps: number;
  expandedStates: number;
}

interface BoxSim {
  categoryId: string;
  target: number;
  count: number;
}

interface SearchNode {
  occ: OcclusionSystem;
  removedCount: number;
  activeBoxes: (BoxSim | null)[];
  nextQueueIdx: number;
  buffer: string[]; // categoryIds in buffer
  peakBuffer: number;
  steps: number;
  score: number;
}

/**
 * Fast deterministic Beam-Search solvability checker operating on exact 32x32 Alpha Bitmask
 * occlusion rules, 3 active boxes, and 7-slot buffer limit (strict no-prop verification).
 */
export function solveLevel(
  level: LevelData,
  registry: AssetRegistryData,
  masks: Map<string, DecodedBitmask>,
  beamWidth = 72
): SolverResult {
  const assetById = new Map(registry.assets.map((a) => [a.assetId, a]));
  const allInputs: OcclusionItemInput[] = level.items.map((it) => {
    const entry = assetById.get(it.assetId);
    return {
      ...it,
      width: entry?.width ?? 140,
      height: entry?.height ?? 140,
    };
  });

  // Compute initial max occlusion depth for reporting
  const initOcc = new OcclusionSystem(allInputs, masks);
  let initialMaxDepth = 0;
  for (const st of initOcc.getAllStates().values()) {
    if (st.depth > initialMaxDepth) initialMaxDepth = st.depth;
  }

  // Precompute static pairwise blocking graph (which upper items touch which lower item)
  // For exact accuracy we reuse OcclusionSystem on remaining items for each candidate state,
  // but fast-forward all zero-cost free surface box matches greedily!
  const bufferLimit = level.initialBufferSlots ?? INITIAL_BUFFER_CAPACITY;
  const itemById = new Map(allInputs.map((x) => [x.instanceId, x]));
  const queue: LevelOrderBoxSpec[] = level.boxQueue;

  const initBoxes: (BoxSim | null)[] = [];
  let qIdx = 0;
  for (let i = 0; i < level.activeBoxCount; i++) {
    if (qIdx < queue.length) {
      initBoxes.push({
        categoryId: queue[qIdx].categoryId,
        target: queue[qIdx].targetCount,
        count: 0,
      });
      qIdx++;
    } else {
      initBoxes.push(null);
    }
  }

  const startNode: SearchNode = {
    occ: initOcc.clone(),
    removedCount: 0,
    activeBoxes: initBoxes,
    nextQueueIdx: qIdx,
    buffer: [],
    peakBuffer: 0,
    steps: 0,
    score: 0,
  };

  const fastForward = (node: SearchNode): { occ: OcclusionSystem; won: boolean } => {
    const occ = node.occ;
    while (true) {
      // 1. Drain any buffer items matching an active box + pop cleared boxes
      let drained = true;
      while (drained) {
        drained = false;
        for (let s = 0; s < node.activeBoxes.length; s++) {
          const b = node.activeBoxes[s];
          if (!b) continue;
          for (let i = 0; i < node.buffer.length; ) {
            if (b.count >= b.target) break;
            if (node.buffer[i] === b.categoryId) {
              node.buffer.splice(i, 1);
              b.count += 1;
              drained = true;
            } else {
              i++;
            }
          }
          if (b.count >= b.target) {
            if (node.nextQueueIdx < queue.length) {
              const nxt = queue[node.nextQueueIdx++];
              node.activeBoxes[s] = {
                categoryId: nxt.categoryId,
                target: nxt.targetCount,
                count: 0,
              };
            } else {
              node.activeBoxes[s] = null;
            }
            drained = true;
          }
        }
      }

      const rem = occ.getRemainingItems();

      if (
        rem.length === 0 &&
        node.buffer.length === 0 &&
        node.nextQueueIdx >= queue.length &&
        node.activeBoxes.every((b) => b === null)
      ) {
        return { occ, won: true };
      }

      // 2. Greedily pick any unlocked surface item matching an active box (always optimal!)
      let pickedAny = false;
      for (const it of rem) {
        const st = occ.getState(it.instanceId);
        if (!st || st.locked) continue;
        // Find matching box with smallest remaining gap
        let bestSlot = -1;
        let bestGap = Infinity;
        for (let s = 0; s < node.activeBoxes.length; s++) {
          const b = node.activeBoxes[s];
          if (!b || b.categoryId !== it.categoryId) continue;
          const gap = b.target - b.count;
          if (gap > 0 && gap < bestGap) {
            bestGap = gap;
            bestSlot = s;
          }
        }
        if (bestSlot !== -1) {
          occ.removeItem(it.instanceId);
          node.removedCount += 1;
          node.activeBoxes[bestSlot]!.count += 1;
          node.steps += 1;
          pickedAny = true;
          break; // Re-evaluate boxes & newly unlocked items incrementally
        }
      }

      if (!pickedAny) {
        return { occ, won: false };
      }
    }
  };

  let frontier: SearchNode[] = [startNode];
  let bestSolved: SearchNode | null = null;
  let expandedStates = 0;

  while (frontier.length > 0) {
    const nextFrontier: SearchNode[] = [];
    const seenKeys = new Set<string>();

    for (const node of frontier) {
      expandedStates++;
      const { occ, won } = fastForward(node);
      if (won) {
        if (!bestSolved || node.peakBuffer < bestSolved.peakBuffer) {
          bestSolved = node;
        }
        // Early stop if we already found a super comfortable solution (<= 4 peak)
        if (bestSolved.peakBuffer <= 4) {
          return {
            solvable: true,
            minPeakSlots: bestSolved.peakBuffer,
            maxDepth: initialMaxDepth,
            totalSteps: bestSolved.steps,
            expandedStates,
          };
        }
        continue;
      }

      // If buffer already reached unlocked limit and no surface box matches existed, dead branch
      if (node.buffer.length >= bufferLimit) {
        continue;
      }

      // Determine which locked items are needed by active boxes (and next 2 upcoming boxes)
      const activeCats = new Set(
        node.activeBoxes.filter((b): b is BoxSim => b !== null).map((b) => b.categoryId)
      );
      const upcomingCats = new Set<string>();
      for (let k = node.nextQueueIdx; k < Math.min(queue.length, node.nextQueueIdx + 3); k++) {
        upcomingCats.add(queue[k].categoryId);
      }

      // Count how many needed locked targets each surface blocker directly blocks
      const blockerBenefit = new Map<string, number>();
      const rem = occ.getRemainingItems();
      for (const it of rem) {
        const st = occ.getState(it.instanceId);
        if (!st || !st.locked) continue;
        const weight = activeCats.has(it.categoryId)
          ? 12
          : upcomingCats.has(it.categoryId)
            ? 4
            : 1;
        for (const bId of st.directBlockers) {
          blockerBenefit.set(bId, (blockerBenefit.get(bId) ?? 0) + weight);
        }
      }

      // Collect unlocked surface candidates (prioritize blockers that uncover active targets)
      const surfaceCandidates: Array<{ id: string; priority: number }> = [];
      for (const it of rem) {
        const st = occ.getState(it.instanceId);
        if (!st || st.locked) continue;
        const benefit = blockerBenefit.get(it.instanceId) ?? 0;
        if (benefit === 0 && rem.length > 10) continue; // Don't waste buffer picking non-blocking unrelated items
        const upcomingBonus = upcomingCats.has(it.categoryId) ? 6 : 0;
        const groupBonus = node.buffer.includes(it.categoryId) ? 2 : 0;
        surfaceCandidates.push({
          id: it.instanceId,
          priority: benefit + upcomingBonus + groupBonus,
        });
      }

      surfaceCandidates.sort((a, b) => b.priority - a.priority);
      const topChoices = surfaceCandidates.slice(0, 6);

      for (const ch of topChoices) {
        const it = itemById.get(ch.id)!;
        const newBuf = [...node.buffer, it.categoryId];
        const newPeak = Math.max(node.peakBuffer, newBuf.length);
        if (bestSolved && newPeak >= bestSolved.peakBuffer) continue;

        const nextRemovedCount = node.removedCount + 1;
        // State dedup signature
        const sig = `${node.nextQueueIdx}|${newBuf.slice().sort().join(",")}|${nextRemovedCount}|${ch.id}`;
        if (seenKeys.has(sig)) continue;
        seenKeys.add(sig);

        const nextOcc = occ.clone();
        nextOcc.removeItem(ch.id);

        const boxesClone = node.activeBoxes.map((b) => (b ? { ...b } : null));
        const boxesDone =
          node.nextQueueIdx - boxesClone.filter((b) => b !== null).length;
        const score =
          nextRemovedCount * 10 +
          boxesDone * 18 -
          newBuf.length * 14 -
          newPeak * 22 +
          ch.priority;

        nextFrontier.push({
          occ: nextOcc,
          removedCount: nextRemovedCount,
          activeBoxes: boxesClone,
          nextQueueIdx: node.nextQueueIdx,
          buffer: newBuf,
          peakBuffer: newPeak,
          steps: node.steps + 1,
          score,
        });
      }
    }

    nextFrontier.sort((a, b) => b.score - a.score);
    frontier = nextFrontier.slice(0, beamWidth);

    // Safety cap on total search depth
    if (expandedStates > 3500) break;
  }

  if (bestSolved) {
    return {
      solvable: true,
      minPeakSlots: bestSolved.peakBuffer,
      maxDepth: initialMaxDepth,
      totalSteps: bestSolved.steps,
      expandedStates,
    };
  }

  return {
    solvable: false,
    minPeakSlots: bufferLimit,
    maxDepth: initialMaxDepth,
    totalSteps: 0,
    expandedStates,
  };
}
