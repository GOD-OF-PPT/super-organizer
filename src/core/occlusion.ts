import type { BitmaskEntry, LevelItemPlacement } from "./types.ts";

export interface DecodedBitmask {
  /** Length 1024 binary array (row-major 32x32, 1 = opaque, 0 = transparent) */
  grid: Uint8Array;
  /** Evenly subsampled normalized solid coordinates in [-0.5, 0.5] x [-0.5, 0.5] */
  samplesX: Float32Array;
  samplesY: Float32Array;
  sampleCount: number;
}

export interface OcclusionItemInput extends LevelItemPlacement {
  width: number;
  height: number;
}

export interface ItemOcclusionState {
  instanceId: string;
  occlusionRatio: number;
  locked: boolean;
  /** 0 = surface unlocked, 1 = 1 layer above, 2 = 2 layers above, 3 = 3+ layers above */
  depth: number;
  /** Direct upper item instanceIds that overlap opaque pixels of this item */
  directBlockers: string[];
}

export const OCCLUSION_LOCK_THRESHOLD = 0.12;
export const DEPTH_TINT_LEVELS = [0xffffff, 0xe3d8cd, 0xc6b7a8, 0xaa9988] as const;

const DEG_TO_RAD = Math.PI / 180;

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function decodeBitmask(entry: BitmaskEntry, maxSamples = 256): DecodedBitmask {
  const bytes = base64ToBytes(entry.bitsB64);
  const grid = new Uint8Array(1024);
  const solidXs: number[] = [];
  const solidYs: number[] = [];

  for (let i = 0; i < 1024; i++) {
    const bit = (bytes[i >> 3] >> (i & 7)) & 1;
    grid[i] = bit;
    if (bit === 1) {
      const gx = i & 31;
      const gy = i >> 5;
      solidXs.push((gx + 0.5) / 32 - 0.5);
      solidYs.push((gy + 0.5) / 32 - 0.5);
    }
  }

  const total = solidXs.length;
  if (total <= maxSamples) {
    return {
      grid,
      samplesX: Float32Array.from(solidXs),
      samplesY: Float32Array.from(solidYs),
      sampleCount: total,
    };
  }

  const samplesX = new Float32Array(maxSamples);
  const samplesY = new Float32Array(maxSamples);
  const step = total / maxSamples;
  for (let k = 0; k < maxSamples; k++) {
    const idx = Math.floor(k * step);
    samplesX[k] = solidXs[idx];
    samplesY[k] = solidYs[idx];
  }
  return { grid, samplesX, samplesY, sampleCount: maxSamples };
}

export function buildBitmaskLookup(
  raw: Record<string, BitmaskEntry>
): Map<string, DecodedBitmask> {
  const map = new Map<string, DecodedBitmask>();
  for (const [frameName, entry] of Object.entries(raw)) {
    map.set(frameName, decodeBitmask(entry));
  }
  return map;
}

/** Fallback circular mask if a test supplies a synthetic frameName */
const FALLBACK_MASK: DecodedBitmask = (() => {
  const grid = new Uint8Array(1024);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const nx = (x + 0.5) / 32 - 0.5;
      const ny = (y + 0.5) / 32 - 0.5;
      if (nx * nx + ny * ny <= 0.22) {
        grid[y * 32 + x] = 1;
        xs.push(nx);
        ys.push(ny);
      }
    }
  }
  return {
    grid,
    samplesX: Float32Array.from(xs),
    samplesY: Float32Array.from(ys),
    sampleCount: xs.length,
  };
})();

interface PreparedItem {
  item: OcclusionItemInput;
  mask: DecodedBitmask;
  halfW: number;
  halfH: number;
  invW: number;
  invH: number;
  cosPos: number;
  sinPos: number;
  cosNeg: number;
  sinNeg: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function prepareItem(item: OcclusionItemInput, masks: Map<string, DecodedBitmask>): PreparedItem {
  const mask = masks.get(item.frameName) ?? FALLBACK_MASK;
  const sw = item.width * item.scale;
  const sh = item.height * item.scale;
  const halfW = sw * 0.5;
  const halfH = sh * 0.5;
  const rad = item.rotationDeg * DEG_TO_RAD;
  const cosPos = Math.cos(rad);
  const sinPos = Math.sin(rad);
  const absCos = Math.abs(cosPos);
  const absSin = Math.abs(sinPos);
  const extX = halfW * absCos + halfH * absSin;
  const extY = halfW * absSin + halfH * absCos;

  return {
    item,
    mask,
    halfW,
    halfH,
    invW: sw > 0 ? 1 / sw : 0,
    invH: sh > 0 ? 1 / sh : 0,
    cosPos,
    sinPos,
    cosNeg: cosPos,
    sinNeg: -sinPos,
    minX: item.x - extX,
    maxX: item.x + extX,
    minY: item.y - extY,
    maxY: item.y + extY,
  };
}

function aabbIntersects(a: PreparedItem, b: PreparedItem): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

export function hitTestPreparedPoint(p: PreparedItem, wx: number, wy: number): boolean {
  if (wx < p.minX || wx > p.maxX || wy < p.minY || wy > p.maxY) return false;
  const dx = wx - p.item.x;
  const dy = wy - p.item.y;
  const lx = dx * p.cosNeg - dy * p.sinNeg;
  const ly = dx * p.sinNeg + dy * p.cosNeg;
  const nx = lx * p.invW + 0.5;
  const ny = ly * p.invH + 0.5;
  if (nx < 0 || nx >= 1 || ny < 0 || ny >= 1) return false;
  const gx = Math.floor(nx * 32);
  const gy = Math.floor(ny * 32);
  return p.mask.grid[(gy << 5) | gx] === 1;
}

/**
 * Computes exact bitmask occlusion ratios, lock states, direct blockers, and chain depths
 * for all remaining scene items.
 */
export class OcclusionSystem {
  private readonly masks: Map<string, DecodedBitmask>;
  private readonly prepared = new Map<string, PreparedItem>();
  private readonly states = new Map<string, ItemOcclusionState>();
  private sortedHighToLow: PreparedItem[] = [];

  constructor(
    items: OcclusionItemInput[],
    masks: Map<string, DecodedBitmask>,
    skipInit = false
  ) {
    this.masks = masks;
    if (!skipInit) {
      this.rebuildAll(items);
    }
  }

  /** Fast O(N) shallow-structural clone for incremental beam-search solver without re-projecting bitmasks */
  public clone(): OcclusionSystem {
    const copy = new OcclusionSystem([], this.masks, true);
    for (const [k, v] of this.prepared.entries()) {
      copy.prepared.set(k, v);
    }
    for (const [k, st] of this.states.entries()) {
      copy.states.set(k, {
        ...st,
        directBlockers: [...st.directBlockers],
      });
    }
    copy.sortedHighToLow = [...this.sortedHighToLow];
    return copy;
  }

  public rebuildAll(items: OcclusionItemInput[]): void {
    this.prepared.clear();
    this.states.clear();
    for (const item of items) {
      this.prepared.set(item.instanceId, prepareItem(item, this.masks));
    }
    this.sortedHighToLow = Array.from(this.prepared.values()).sort(
      (a, b) => b.item.zIndex - a.item.zIndex
    );
    this.recomputeStates(this.sortedHighToLow);
  }

  public removeItem(instanceId: string): string[] {
    const removed = this.prepared.get(instanceId);
    if (!removed) return [];
    this.prepared.delete(instanceId);
    this.states.delete(instanceId);
    this.sortedHighToLow = this.sortedHighToLow.filter((p) => p.item.instanceId !== instanceId);

    // Incrementally recompute items beneath or overlapping the removed item's AABB
    const affected: PreparedItem[] = [];
    for (const p of this.sortedHighToLow) {
      if (p.item.zIndex < removed.item.zIndex && aabbIntersects(p, removed)) {
        affected.push(p);
      }
    }
    // Also any items beneath affected items whose chain depth could decrease
    const prevUnlocked = new Set<string>();
    for (const p of this.sortedHighToLow) {
      const st = this.states.get(p.item.instanceId);
      if (st && !st.locked) prevUnlocked.add(p.item.instanceId);
    }

    // Recompute affected occlusion ratios, then propagate chain depths top-down (fast O(N))
    this.recomputeRatios(affected);
    this.recomputeDepthsTopDown();

    const newlyUnlocked: string[] = [];
    for (const p of affected) {
      const st = this.states.get(p.item.instanceId);
      if (st && !st.locked && !prevUnlocked.has(p.item.instanceId)) {
        newlyUnlocked.push(p.item.instanceId);
      }
    }
    return newlyUnlocked;
  }

  /**
   * Lifts a buried item directly above all other remaining scene items (used by Broom sweep)
   * and recomputes occlusion states so it becomes unlocked on the surface.
   */
  public liftItemToTop(instanceId: string): number {
    const target = this.prepared.get(instanceId);
    if (!target) return 0;
    const maxZ = this.sortedHighToLow.length > 0 ? this.sortedHighToLow[0].item.zIndex : 1;
    const nextZ = maxZ + 1;
    target.item.zIndex = nextZ;
    this.sortedHighToLow.sort((a, b) => b.item.zIndex - a.item.zIndex);
    this.recomputeStates(this.sortedHighToLow);
    return nextZ;
  }

  public getState(instanceId: string): ItemOcclusionState | undefined {
    return this.states.get(instanceId);
  }

  public getAllStates(): Map<string, ItemOcclusionState> {
    return this.states;
  }

  public getRemainingIds(): string[] {
    return this.sortedHighToLow.map((p) => p.item.instanceId);
  }

  public getRemainingItems(): OcclusionItemInput[] {
    return this.sortedHighToLow.map((p) => p.item);
  }

  /** Zero-allocation readonly view for hot camera/HUD scanning loops */
  public getPreparedItemsReadonly(): ReadonlyArray<{ readonly item: OcclusionItemInput }> {
    return this.sortedHighToLow;
  }

  /**
   * Pixel-accurate hit test from highest zIndex to lowest.
   * Includes a soft fallback radius (for tiny mobile items) if exact opaque pixel misses.
   */
  public hitTest(wx: number, wy: number, softPadPx = 14): OcclusionItemInput | null {
    // Pass 1: exact opaque pixel hit
    for (const p of this.sortedHighToLow) {
      if (hitTestPreparedPoint(p, wx, wy)) {
        return p.item;
      }
    }
    // Pass 2: expanded forgiving touch pad for narrow/small items
    if (softPadPx > 0) {
      for (const p of this.sortedHighToLow) {
        if (
          wx >= p.minX - softPadPx &&
          wx <= p.maxX + softPadPx &&
          wy >= p.minY - softPadPx &&
          wy <= p.maxY + softPadPx
        ) {
          const dx = wx - p.item.x;
          const dy = wy - p.item.y;
          const lx = dx * p.cosNeg - dy * p.sinNeg;
          const ly = dx * p.sinNeg + dy * p.cosNeg;
          if (Math.abs(lx) <= p.halfW + softPadPx && Math.abs(ly) <= p.halfH + softPadPx) {
            return p.item;
          }
        }
      }
    }
    return null;
  }

  public getTintForDepth(depth: number): number {
    const clamped = Math.max(0, Math.min(DEPTH_TINT_LEVELS.length - 1, depth));
    return DEPTH_TINT_LEVELS[clamped];
  }

  private recomputeStates(targets: PreparedItem[]): void {
    this.recomputeRatios(targets);
    this.recomputeDepthsTopDown();
  }

  private recomputeRatios(targets: PreparedItem[]): void {
    for (const target of targets) {
      const uppers: PreparedItem[] = [];
      for (const cand of this.sortedHighToLow) {
        if (cand.item.zIndex <= target.item.zIndex) break;
        if (aabbIntersects(target, cand)) {
          uppers.push(cand);
        }
      }

      if (uppers.length === 0 || target.mask.sampleCount === 0) {
        this.states.set(target.item.instanceId, {
          instanceId: target.item.instanceId,
          occlusionRatio: 0,
          locked: false,
          depth: 0,
          directBlockers: [],
        });
        continue;
      }

      const sx = target.mask.samplesX;
      const sy = target.mask.samplesY;
      const count = target.mask.sampleCount;
      const sw = target.halfW * 2;
      const sh = target.halfH * 2;
      let covered = 0;
      const blockerSet = new Set<string>();

      for (let i = 0; i < count; i++) {
        const lx = sx[i] * sw;
        const ly = sy[i] * sh;
        const wx = target.item.x + lx * target.cosPos - ly * target.sinPos;
        const wy = target.item.y + lx * target.sinPos + ly * target.cosPos;

        let hitAny = false;
        for (let u = 0; u < uppers.length; u++) {
          const upper = uppers[u];
          if (hitTestPreparedPoint(upper, wx, wy)) {
            hitAny = true;
            blockerSet.add(upper.item.instanceId);
          }
        }
        if (hitAny) covered++;
      }

      const ratio = covered / count;
      const locked = ratio > OCCLUSION_LOCK_THRESHOLD;
      this.states.set(target.item.instanceId, {
        instanceId: target.item.instanceId,
        occlusionRatio: ratio,
        locked,
        depth: locked ? 1 : 0,
        directBlockers: locked ? Array.from(blockerSet) : [],
      });
    }
  }

  private recomputeDepthsTopDown(): void {
    // sortedHighToLow ensures all directBlockers are already evaluated before items beneath them
    for (const p of this.sortedHighToLow) {
      const st = this.states.get(p.item.instanceId);
      if (!st) continue;
      if (!st.locked || st.directBlockers.length === 0) {
        st.depth = 0;
        continue;
      }
      let maxBlockerDepth = 0;
      for (const bId of st.directBlockers) {
        const bSt = this.states.get(bId);
        if (bSt && bSt.depth > maxBlockerDepth) {
          maxBlockerDepth = bSt.depth;
        }
      }
      st.depth = Math.min(3, maxBlockerDepth + 1);
    }
  }
}
