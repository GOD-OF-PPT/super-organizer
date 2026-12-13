import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildBitmaskLookup } from "../../src/core/occlusion.ts";
import { solveLevel } from "../../src/core/solver.ts";
import type {
  AssetEntry,
  AssetRegistryData,
  BitmaskEntry,
  ChapterNumber,
  LevelData,
  LevelItemPlacement,
  LevelOrderBoxSpec,
  SceneId,
} from "../../src/core/types.ts";
import {
  pointInPolygon,
  SCENE_HOTSPOTS,
  type HotspotZone,
} from "../../src/data/scene-hotspots.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

const REGISTRY: AssetRegistryData = JSON.parse(
  fs.readFileSync(path.join(ROOT, "src/data/asset-registry.json"), "utf-8")
);
const BITMASKS_RAW: Record<string, BitmaskEntry> = JSON.parse(
  fs.readFileSync(path.join(ROOT, "src/data/item-bitmasks.json"), "utf-8")
);
const MASKS = buildBitmaskLookup(BITMASKS_RAW);

interface LevelBlueprint {
  levelNumber: number;
  chapter: ChapterNumber;
  title: string;
  sceneId: SceneId;
  threeStarTimeSec: number;
  minRequiredPeakSlots?: number;
  maxAllowedPeakSlots: number;
  moundsPerZone: number;
  moundRadiusScale: number;
  itemScale: number;
  boxQueue: LevelOrderBoxSpec[];
}

/**
 * Scene-authentic category pools (exclusives + scene-appropriate commons) used for
 * Chapters 4~6 interleaved split-box progression (never cross-contaminating scene atlases
 * or placing beer bottles / slippers in school canteen / office).
 */
const SCENE_AUTH_POOLS: Record<SceneId, string[]> = {
  living_room: [
    "cushion",
    "media_gear",
    "houseplant",
    "home_decor",
    "board_game",
    "living_snack",
    "cup",
    "magazine",
    "slippers",
    "chips",
    "soda_can",
    "fruit",
    "paper_wad",
    "phone",
    "glasses",
    "towel",
    "keys",
    "bag",
    "socks",
    "hat",
    "tissue",
    "fruit_peel",
  ],
  rooftop_balcony: [
    "hanger",
    "gloves",
    "shoes",
    "plush_toy",
    "sports_ball",
    "racket",
    "fitness",
    "beer_bottle",
    "slippers",
    "socks",
    "hat",
    "towel",
    "soda_can",
    "chips",
    "bag",
    "cup",
    "fruit_peel",
    "paper_wad",
    "magazine",
    "keys",
    "glasses",
    "phone",
    "fruit",
  ],
  school_canteen: [
    "tableware",
    "vegetable",
    "uniform",
    "condiment",
    "big_fruit",
    "fruit_peel",
    "soda_can",
    "chips",
    "tissue",
    "towel",
    "paper_wad",
    "cup",
    "fruit",
    "bag",
    "keys",
    "phone",
    "glasses",
    "hat",
    "magazine",
  ],
  office_zone: [
    "pc_parts",
    "cardboard_box",
    "office_device",
    "briefcase",
    "xmas_tree",
    "desk_stationery",
    "cup",
    "paper_wad",
    "magazine",
    "soda_can",
    "tissue",
    "glasses",
    "phone",
    "keys",
    "chips",
    "bag",
    "towel",
    "fruit_peel",
    "hat",
    "fruit",
  ],
  cinema: [
    "popcorn",
    "glasses_3d",
    "movie_poster",
    "movie_ticket",
    "umbrella",
    "cinema_snack",
    "chips",
    "soda_can",
    "cup",
    "paper_wad",
    "towel",
    "hat",
    "phone",
    "tissue",
    "bag",
    "fruit_peel",
    "keys",
    "glasses",
    "magazine",
    "beer_bottle",
    "fruit",
  ],
  poolside: [
    "swim_ring",
    "swim_skirt",
    "swim_trunks",
    "hair_clip",
    "water_gun",
    "beach_ball",
    "swim_goggles",
    "fruit",
    "chips",
    "soda_can",
    "beer_bottle",
    "slippers",
    "towel",
    "hat",
    "fruit_peel",
    "tissue",
    "glasses",
    "phone",
    "bag",
    "cup",
    "paper_wad",
    "keys",
    "magazine",
  ],
};

function buildInterleavedBoxes(
  sceneId: SceneId,
  boxCount: number,
  targetItems: number,
  minPerBox: 5 | 6,
  maxPerBox: 6 | 7,
  seedOffset: number
): LevelOrderBoxSpec[] {
  const pool = SCENE_AUTH_POOLS[sceneId];
  const boxes: LevelOrderBoxSpec[] = [];
  // Stride across pool so identical categories are always separated by many intervening boxes
  let cursor = seedOffset % pool.length;
  const stride = pool.length % 3 === 0 ? 5 : 3;
  for (let i = 0; i < boxCount; i++) {
    let cat = pool[cursor % pool.length];
    if (boxes.length > 0 && boxes[boxes.length - 1].categoryId === cat) {
      cursor += 1;
      cat = pool[cursor % pool.length];
    }
    boxes.push({ categoryId: cat, targetCount: minPerBox });
    cursor += i < 6 ? 1 : stride;
  }

  let currentTotal = boxCount * minPerBox;
  let idx = 0;
  let safety = 0;
  while (currentTotal < targetItems && safety < boxCount * 4) {
    const b = boxes[idx % boxCount];
    if (b.targetCount < maxPerBox) {
      b.targetCount = (b.targetCount + 1) as 4 | 5 | 6 | 7;
      currentTotal += 1;
    }
    idx += 3;
    safety += 1;
  }
  return boxes;
}

/**
 * 18 panoramic 3200x2000 progression blueprints spanning all 6 full-bleed 2.5D scenes x 3 chapters:
 * - Chapter 1 (Lv.1~6): 44 -> 110 items across Left/Center/Right zones (multi-layer mounds!)
 * - Chapter 2 (Lv.7~12): 124 -> 175 items with deeper L->M->S interlocking piles
 * - Chapter 3 (Lv.13~18): 185 -> 228 items grand panoramic organizer challenges
 * Every single level is Beam-Search verified strictly solvable with 2 active boxes + 5 buffer slots!
 */
const BLUEPRINTS: LevelBlueprint[] = [
  // === CHAPTER 1: 初识全景篇 ===
  {
    levelNumber: 1,
    chapter: 1,
    title: "初次收拾",
    sceneId: "living_room",
    threeStarTimeSec: 110,
    maxAllowedPeakSlots: 3,
    moundsPerZone: 2,
    moundRadiusScale: 1.05,
    itemScale: 1.18,
    boxQueue: [
      { categoryId: "cushion", targetCount: 6 },
      { categoryId: "media_gear", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "living_snack", targetCount: 5 },
      { categoryId: "houseplant", targetCount: 5 },
      { categoryId: "board_game", targetCount: 6 },
      { categoryId: "home_decor", targetCount: 5 },
      { categoryId: "slippers", targetCount: 5 },
      { categoryId: "magazine", targetCount: 5 },
      { categoryId: "fruit", targetCount: 5 },
      { categoryId: "chips", targetCount: 5 },
      { categoryId: "soda_can", targetCount: 5 },
    ], // 64 items
  },
  {
    levelNumber: 2,
    chapter: 1,
    title: "阳光露台",
    sceneId: "rooftop_balcony",
    threeStarTimeSec: 135,
    maxAllowedPeakSlots: 4,
    moundsPerZone: 2,
    moundRadiusScale: 1.04,
    itemScale: 1.15,
    boxQueue: [
      { categoryId: "beer_bottle", targetCount: 6 },
      { categoryId: "gloves", targetCount: 6 },
      { categoryId: "hanger", targetCount: 6 },
      { categoryId: "sports_ball", targetCount: 6 },
      { categoryId: "plush_toy", targetCount: 6 },
      { categoryId: "slippers", targetCount: 6 },
      { categoryId: "hat", targetCount: 6 },
      { categoryId: "racket", targetCount: 5 },
      { categoryId: "shoes", targetCount: 6 },
      { categoryId: "fitness", targetCount: 5 },
      { categoryId: "towel", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "bag", targetCount: 5 },
      { categoryId: "chips", targetCount: 5 },
      { categoryId: "cup", targetCount: 4 },
    ], // 84 items
  },
  {
    levelNumber: 3,
    chapter: 1,
    title: "午后餐厅",
    sceneId: "school_canteen",
    threeStarTimeSec: 155,
    maxAllowedPeakSlots: 4,
    moundsPerZone: 2,
    moundRadiusScale: 1.03,
    itemScale: 1.12,
    boxQueue: [
      { categoryId: "tableware", targetCount: 7 },
      { categoryId: "fruit_peel", targetCount: 6 },
      { categoryId: "vegetable", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "condiment", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "uniform", targetCount: 5 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "big_fruit", targetCount: 5 },
      { categoryId: "towel", targetCount: 6 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "bag", targetCount: 5 },
      { categoryId: "fruit", targetCount: 5 },
      { categoryId: "tableware", targetCount: 6 },
      { categoryId: "condiment", targetCount: 6 },
      { categoryId: "hat", targetCount: 5 },
    ], // 97 items
  },
  {
    levelNumber: 4,
    chapter: 1,
    title: "周一工位",
    sceneId: "office_zone",
    threeStarTimeSec: 165,
    maxAllowedPeakSlots: 4,
    moundsPerZone: 2,
    moundRadiusScale: 0.92,
    itemScale: 1.1,
    boxQueue: [
      { categoryId: "pc_parts", targetCount: 7 },
      { categoryId: "xmas_tree", targetCount: 5 },
      { categoryId: "cardboard_box", targetCount: 5 },
      { categoryId: "cup", targetCount: 5 },
      { categoryId: "paper_wad", targetCount: 5 },
      { categoryId: "office_device", targetCount: 5 },
      { categoryId: "briefcase", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "keys", targetCount: 4 },
      { categoryId: "desk_stationery", targetCount: 5 },
      { categoryId: "soda_can", targetCount: 5 },
      { categoryId: "tissue", targetCount: 4 },
      { categoryId: "magazine", targetCount: 5 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "chips", targetCount: 5 },
      { categoryId: "bag", targetCount: 5 },
      { categoryId: "hat", targetCount: 4 },
      { categoryId: "towel", targetCount: 4 },
    ], // 88 items
  },
  {
    levelNumber: 5,
    chapter: 1,
    title: "午夜散场",
    sceneId: "cinema",
    threeStarTimeSec: 185,
    maxAllowedPeakSlots: 4,
    moundsPerZone: 3,
    moundRadiusScale: 0.92,
    itemScale: 1.08,
    boxQueue: [
      { categoryId: "popcorn", targetCount: 6 },
      { categoryId: "chips", targetCount: 5 },
      { categoryId: "glasses_3d", targetCount: 5 },
      { categoryId: "movie_ticket", targetCount: 5 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "cinema_snack", targetCount: 6 },
      { categoryId: "umbrella", targetCount: 5 },
      { categoryId: "movie_poster", targetCount: 5 },
      { categoryId: "paper_wad", targetCount: 5 },
      { categoryId: "cup", targetCount: 5 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "towel", targetCount: 5 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "fruit_peel", targetCount: 5 },
      { categoryId: "bag", targetCount: 5 },
      { categoryId: "keys", targetCount: 4 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "popcorn", targetCount: 6 },
      { categoryId: "chips", targetCount: 5 },
    ], // 98 items
  },
  {
    levelNumber: 6,
    chapter: 1,
    title: "清凉午后",
    sceneId: "poolside",
    threeStarTimeSec: 200,
    maxAllowedPeakSlots: 4,
    moundsPerZone: 3,
    moundRadiusScale: 0.91,
    itemScale: 1.06,
    boxQueue: [
      { categoryId: "swim_ring", targetCount: 6 },
      { categoryId: "swim_skirt", targetCount: 5 },
      { categoryId: "hair_clip", targetCount: 6 },
      { categoryId: "water_gun", targetCount: 5 },
      { categoryId: "beach_ball", targetCount: 6 },
      { categoryId: "swim_goggles", targetCount: 5 },
      { categoryId: "fruit", targetCount: 5 },
      { categoryId: "chips", targetCount: 5 },
      { categoryId: "swim_trunks", targetCount: 5 },
      { categoryId: "slippers", targetCount: 5 },
      { categoryId: "towel", targetCount: 5 },
      { categoryId: "soda_can", targetCount: 5 },
      { categoryId: "beer_bottle", targetCount: 5 },
      { categoryId: "fruit_peel", targetCount: 5 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "bag", targetCount: 5 },
      { categoryId: "swim_ring", targetCount: 6 },
      { categoryId: "water_gun", targetCount: 6 },
      { categoryId: "cup", targetCount: 5 },
    ], // 110 items
  },

  // === CHAPTER 2: 进阶混排篇 ===
  {
    levelNumber: 7,
    chapter: 2,
    title: "周末聚会客厅",
    sceneId: "living_room",
    threeStarTimeSec: 220,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 3,
    moundRadiusScale: 0.9,
    itemScale: 1.05,
    boxQueue: [
      { categoryId: "board_game", targetCount: 6 },
      { categoryId: "cushion", targetCount: 6 },
      { categoryId: "living_snack", targetCount: 5 },
      { categoryId: "media_gear", targetCount: 5 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "cup", targetCount: 5 },
      { categoryId: "home_decor", targetCount: 5 },
      { categoryId: "houseplant", targetCount: 5 },
      { categoryId: "magazine", targetCount: 5 },
      { categoryId: "soda_can", targetCount: 5 },
      { categoryId: "fruit", targetCount: 5 },
      { categoryId: "paper_wad", targetCount: 5 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "slippers", targetCount: 5 },
      { categoryId: "towel", targetCount: 5 },
      { categoryId: "keys", targetCount: 5 },
      { categoryId: "bag", targetCount: 5 },
      { categoryId: "socks", targetCount: 5 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "board_game", targetCount: 6 },
      { categoryId: "cushion", targetCount: 5 },
      { categoryId: "living_snack", targetCount: 5 },
      { categoryId: "cup", targetCount: 5 },
    ], // 124 items
  },
  {
    levelNumber: 8,
    chapter: 2,
    title: "晾晒大作战",
    sceneId: "rooftop_balcony",
    threeStarTimeSec: 235,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 3,
    moundRadiusScale: 0.9,
    itemScale: 1.04,
    boxQueue: [
      { categoryId: "hanger", targetCount: 6 },
      { categoryId: "gloves", targetCount: 6 },
      { categoryId: "shoes", targetCount: 6 },
      { categoryId: "plush_toy", targetCount: 6 },
      { categoryId: "beer_bottle", targetCount: 6 },
      { categoryId: "racket", targetCount: 5 },
      { categoryId: "sports_ball", targetCount: 6 },
      { categoryId: "fitness", targetCount: 5 },
      { categoryId: "socks", targetCount: 5 },
      { categoryId: "slippers", targetCount: 5 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "towel", targetCount: 5 },
      { categoryId: "fruit_peel", targetCount: 5 },
      { categoryId: "paper_wad", targetCount: 5 },
      { categoryId: "soda_can", targetCount: 5 },
      { categoryId: "chips", targetCount: 5 },
      { categoryId: "bag", targetCount: 5 },
      { categoryId: "magazine", targetCount: 5 },
      { categoryId: "keys", targetCount: 4 },
      { categoryId: "cup", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "gloves", targetCount: 6 },
      { categoryId: "hanger", targetCount: 6 },
      { categoryId: "plush_toy", targetCount: 6 },
      { categoryId: "shoes", targetCount: 6 },
    ], // 134 items
  },
  {
    levelNumber: 9,
    chapter: 2,
    title: "高峰期食堂",
    sceneId: "school_canteen",
    threeStarTimeSec: 250,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 3,
    moundRadiusScale: 0.89,
    itemScale: 1.03,
    boxQueue: [
      { categoryId: "tableware", targetCount: 7 },
      { categoryId: "vegetable", targetCount: 6 },
      { categoryId: "fruit_peel", targetCount: 6 },
      { categoryId: "condiment", targetCount: 6 },
      { categoryId: "uniform", targetCount: 5 },
      { categoryId: "big_fruit", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "fruit", targetCount: 5 },
      { categoryId: "chips", targetCount: 5 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "towel", targetCount: 5 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "cup", targetCount: 5 },
      { categoryId: "fruit", targetCount: 5 },
      { categoryId: "bag", targetCount: 5 },
      { categoryId: "keys", targetCount: 5 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "magazine", targetCount: 5 },
      { categoryId: "tableware", targetCount: 7 },
      { categoryId: "vegetable", targetCount: 6 },
      { categoryId: "condiment", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "fruit_peel", targetCount: 6 },
      { categoryId: "big_fruit", targetCount: 6 },
    ], // 145 items
  },
  {
    levelNumber: 10,
    chapter: 2,
    title: "加班赶工夜",
    sceneId: "office_zone",
    threeStarTimeSec: 265,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 3,
    moundRadiusScale: 0.89,
    itemScale: 1.02,
    boxQueue: [
      { categoryId: "pc_parts", targetCount: 7 },
      { categoryId: "cardboard_box", targetCount: 6 },
      { categoryId: "office_device", targetCount: 6 },
      { categoryId: "briefcase", targetCount: 6 },
      { categoryId: "xmas_tree", targetCount: 5 },
      { categoryId: "desk_stationery", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "magazine", targetCount: 5 },
      { categoryId: "soda_can", targetCount: 5 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "keys", targetCount: 5 },
      { categoryId: "chips", targetCount: 5 },
      { categoryId: "bag", targetCount: 5 },
      { categoryId: "towel", targetCount: 5 },
      { categoryId: "fruit_peel", targetCount: 5 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "fruit", targetCount: 5 },
      { categoryId: "pc_parts", targetCount: 7 },
      { categoryId: "cardboard_box", targetCount: 6 },
      { categoryId: "office_device", targetCount: 6 },
      { categoryId: "desk_stationery", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "briefcase", targetCount: 5 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 5 },
    ], // 155 items
  },
  {
    levelNumber: 11,
    chapter: 2,
    title: "首映礼热场",
    sceneId: "cinema",
    threeStarTimeSec: 280,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 3,
    moundRadiusScale: 0.88,
    itemScale: 1.01,
    boxQueue: [
      { categoryId: "popcorn", targetCount: 7 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "cinema_snack", targetCount: 6 },
      { categoryId: "glasses_3d", targetCount: 6 },
      { categoryId: "movie_poster", targetCount: 6 },
      { categoryId: "movie_ticket", targetCount: 6 },
      { categoryId: "umbrella", targetCount: 5 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "towel", targetCount: 5 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "bag", targetCount: 5 },
      { categoryId: "fruit_peel", targetCount: 5 },
      { categoryId: "keys", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "magazine", targetCount: 5 },
      { categoryId: "beer_bottle", targetCount: 5 },
      { categoryId: "popcorn", targetCount: 7 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "cinema_snack", targetCount: 6 },
      { categoryId: "movie_ticket", targetCount: 6 },
      { categoryId: "umbrella", targetCount: 5 },
      { categoryId: "glasses_3d", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "movie_poster", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
    ], // 165 items
  },
  {
    levelNumber: 12,
    chapter: 2,
    title: "浪花派对日",
    sceneId: "poolside",
    threeStarTimeSec: 295,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 3,
    moundRadiusScale: 0.88,
    itemScale: 1.0,
    boxQueue: [
      { categoryId: "swim_ring", targetCount: 7 },
      { categoryId: "hair_clip", targetCount: 7 },
      { categoryId: "water_gun", targetCount: 6 },
      { categoryId: "swim_skirt", targetCount: 6 },
      { categoryId: "swim_trunks", targetCount: 6 },
      { categoryId: "beach_ball", targetCount: 6 },
      { categoryId: "swim_goggles", targetCount: 5 },
      { categoryId: "fruit", targetCount: 6 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "beer_bottle", targetCount: 6 },
      { categoryId: "slippers", targetCount: 6 },
      { categoryId: "towel", targetCount: 6 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "fruit_peel", targetCount: 5 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "bag", targetCount: 5 },
      { categoryId: "keys", targetCount: 5 },
      { categoryId: "cup", targetCount: 5 },
      { categoryId: "paper_wad", targetCount: 5 },
      { categoryId: "swim_ring", targetCount: 6 },
      { categoryId: "hair_clip", targetCount: 6 },
      { categoryId: "water_gun", targetCount: 6 },
      { categoryId: "beach_ball", targetCount: 6 },
      { categoryId: "swim_skirt", targetCount: 5 },
      { categoryId: "slippers", targetCount: 6 },
      { categoryId: "towel", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "fruit", targetCount: 5 },
    ], // 175 items
  },

  // === CHAPTER 3: 全景大师终极篇 ===
  {
    levelNumber: 13,
    chapter: 3,
    title: "客厅大翻新",
    sceneId: "living_room",
    threeStarTimeSec: 320,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.98,
    itemScale: 0.98,
    boxQueue: [
      { categoryId: "cushion", targetCount: 6 },
      { categoryId: "media_gear", targetCount: 6 },
      { categoryId: "board_game", targetCount: 6 },
      { categoryId: "home_decor", targetCount: 6 },
      { categoryId: "houseplant", targetCount: 6 },
      { categoryId: "living_snack", targetCount: 6 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "magazine", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "fruit", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "towel", targetCount: 5 },
      { categoryId: "slippers", targetCount: 6 },
      { categoryId: "socks", targetCount: 5 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "keys", targetCount: 5 },
      { categoryId: "bag", targetCount: 6 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "fruit_peel", targetCount: 5 },
      { categoryId: "beer_bottle", targetCount: 5 },
      { categoryId: "cushion", targetCount: 6 },
      { categoryId: "board_game", targetCount: 6 },
      { categoryId: "media_gear", targetCount: 6 },
      { categoryId: "living_snack", targetCount: 6 },
      { categoryId: "home_decor", targetCount: 6 },
      { categoryId: "houseplant", targetCount: 5 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "slippers", targetCount: 5 },
      { categoryId: "magazine", targetCount: 5 },
    ], // 185 items
  },
  {
    levelNumber: 14,
    chapter: 3,
    title: "露台杂物山",
    sceneId: "rooftop_balcony",
    threeStarTimeSec: 340,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.98,
    itemScale: 0.97,
    boxQueue: [
      { categoryId: "gloves", targetCount: 6 },
      { categoryId: "hanger", targetCount: 6 },
      { categoryId: "beer_bottle", targetCount: 7 },
      { categoryId: "shoes", targetCount: 6 },
      { categoryId: "plush_toy", targetCount: 6 },
      { categoryId: "sports_ball", targetCount: 6 },
      { categoryId: "racket", targetCount: 6 },
      { categoryId: "fitness", targetCount: 6 },
      { categoryId: "slippers", targetCount: 6 },
      { categoryId: "socks", targetCount: 5 },
      { categoryId: "hat", targetCount: 6 },
      { categoryId: "towel", targetCount: 6 },
      { categoryId: "fruit_peel", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "bag", targetCount: 6 },
      { categoryId: "magazine", targetCount: 5 },
      { categoryId: "cup", targetCount: 5 },
      { categoryId: "keys", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "fruit", targetCount: 5 },
      { categoryId: "gloves", targetCount: 6 },
      { categoryId: "hanger", targetCount: 6 },
      { categoryId: "plush_toy", targetCount: 6 },
      { categoryId: "shoes", targetCount: 6 },
      { categoryId: "sports_ball", targetCount: 6 },
      { categoryId: "beer_bottle", targetCount: 6 },
      { categoryId: "racket", targetCount: 5 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "slippers", targetCount: 6 },
      { categoryId: "towel", targetCount: 5 },
    ], // 194 items
  },
  {
    levelNumber: 15,
    chapter: 3,
    title: "满汉食堂风暴",
    sceneId: "school_canteen",
    threeStarTimeSec: 360,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.98,
    itemScale: 0.96,
    boxQueue: [
      { categoryId: "tableware", targetCount: 7 },
      { categoryId: "vegetable", targetCount: 7 },
      { categoryId: "fruit_peel", targetCount: 6 },
      { categoryId: "condiment", targetCount: 6 },
      { categoryId: "uniform", targetCount: 6 },
      { categoryId: "big_fruit", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "vegetable", targetCount: 6 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "tissue", targetCount: 6 },
      { categoryId: "towel", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "fruit", targetCount: 6 },
      { categoryId: "bag", targetCount: 6 },
      { categoryId: "keys", targetCount: 5 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "magazine", targetCount: 5 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "tableware", targetCount: 7 },
      { categoryId: "vegetable", targetCount: 6 },
      { categoryId: "fruit_peel", targetCount: 6 },
      { categoryId: "condiment", targetCount: 6 },
      { categoryId: "uniform", targetCount: 6 },
      { categoryId: "big_fruit", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "towel", targetCount: 5 },
      { categoryId: "fruit", targetCount: 6 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "bag", targetCount: 5 },
    ], // 204 items
  },
  {
    levelNumber: 16,
    chapter: 3,
    title: "年终爆肝职场",
    sceneId: "office_zone",
    threeStarTimeSec: 380,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.98,
    itemScale: 0.95,
    boxQueue: [
      { categoryId: "pc_parts", targetCount: 7 },
      { categoryId: "cardboard_box", targetCount: 6 },
      { categoryId: "office_device", targetCount: 6 },
      { categoryId: "briefcase", targetCount: 6 },
      { categoryId: "xmas_tree", targetCount: 6 },
      { categoryId: "desk_stationery", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 7 },
      { categoryId: "magazine", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "tissue", targetCount: 6 },
      { categoryId: "glasses", targetCount: 6 },
      { categoryId: "phone", targetCount: 6 },
      { categoryId: "keys", targetCount: 5 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "bag", targetCount: 6 },
      { categoryId: "towel", targetCount: 5 },
      { categoryId: "fruit_peel", targetCount: 5 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "fruit", targetCount: 5 },
      { categoryId: "desk_stationery", targetCount: 5 },
      { categoryId: "pc_parts", targetCount: 7 },
      { categoryId: "cardboard_box", targetCount: 6 },
      { categoryId: "office_device", targetCount: 6 },
      { categoryId: "briefcase", targetCount: 6 },
      { categoryId: "desk_stationery", targetCount: 6 },
      { categoryId: "xmas_tree", targetCount: 5 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "magazine", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "tissue", targetCount: 6 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "bag", targetCount: 6 },
    ], // 212 items
  },
  {
    levelNumber: 17,
    chapter: 3,
    title: "通宵连映狂欢",
    sceneId: "cinema",
    threeStarTimeSec: 400,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.98,
    itemScale: 0.95,
    boxQueue: [
      { categoryId: "popcorn", targetCount: 7 },
      { categoryId: "chips", targetCount: 7 },
      { categoryId: "cinema_snack", targetCount: 7 },
      { categoryId: "glasses_3d", targetCount: 6 },
      { categoryId: "movie_poster", targetCount: 6 },
      { categoryId: "movie_ticket", targetCount: 6 },
      { categoryId: "umbrella", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "towel", targetCount: 6 },
      { categoryId: "hat", targetCount: 6 },
      { categoryId: "phone", targetCount: 6 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "bag", targetCount: 6 },
      { categoryId: "fruit_peel", targetCount: 5 },
      { categoryId: "keys", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "magazine", targetCount: 5 },
      { categoryId: "beer_bottle", targetCount: 6 },
      { categoryId: "fruit", targetCount: 5 },
      { categoryId: "popcorn", targetCount: 7 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "cinema_snack", targetCount: 6 },
      { categoryId: "glasses_3d", targetCount: 6 },
      { categoryId: "movie_ticket", targetCount: 6 },
      { categoryId: "umbrella", targetCount: 6 },
      { categoryId: "movie_poster", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "hat", targetCount: 6 },
      { categoryId: "towel", targetCount: 5 },
      { categoryId: "bag", targetCount: 6 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "popcorn", targetCount: 6 },
      { categoryId: "chips", targetCount: 6 },
    ], // 220 items
  },
  {
    levelNumber: 18,
    chapter: 3,
    title: "盛夏泳池终极挑战",
    sceneId: "poolside",
    threeStarTimeSec: 420,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.98,
    itemScale: 0.94,
    boxQueue: [
      { categoryId: "swim_ring", targetCount: 7 },
      { categoryId: "hair_clip", targetCount: 7 },
      { categoryId: "water_gun", targetCount: 6 },
      { categoryId: "swim_skirt", targetCount: 6 },
      { categoryId: "swim_trunks", targetCount: 6 },
      { categoryId: "beach_ball", targetCount: 6 },
      { categoryId: "swim_goggles", targetCount: 6 },
      { categoryId: "fruit", targetCount: 6 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "beer_bottle", targetCount: 6 },
      { categoryId: "slippers", targetCount: 6 },
      { categoryId: "towel", targetCount: 6 },
      { categoryId: "hat", targetCount: 6 },
      { categoryId: "fruit_peel", targetCount: 6 },
      { categoryId: "tissue", targetCount: 5 },
      { categoryId: "glasses", targetCount: 5 },
      { categoryId: "phone", targetCount: 5 },
      { categoryId: "bag", targetCount: 6 },
      { categoryId: "cup", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "keys", targetCount: 5 },
      { categoryId: "magazine", targetCount: 5 },
      { categoryId: "swim_ring", targetCount: 6 },
      { categoryId: "hair_clip", targetCount: 6 },
      { categoryId: "water_gun", targetCount: 6 },
      { categoryId: "swim_skirt", targetCount: 6 },
      { categoryId: "swim_trunks", targetCount: 5 },
      { categoryId: "beach_ball", targetCount: 6 },
      { categoryId: "swim_goggles", targetCount: 5 },
      { categoryId: "fruit", targetCount: 6 },
      { categoryId: "chips", targetCount: 6 },
      { categoryId: "soda_can", targetCount: 6 },
      { categoryId: "towel", targetCount: 6 },
      { categoryId: "slippers", targetCount: 6 },
      { categoryId: "hat", targetCount: 5 },
      { categoryId: "beer_bottle", targetCount: 6 },
      { categoryId: "paper_wad", targetCount: 6 },
      { categoryId: "bag", targetCount: 5 },
    ], // 228 items
  },

  // === CHAPTER 4: 深度寻物篇 (Lv.19 ~ Lv.24) ===
  {
    levelNumber: 19,
    chapter: 4,
    title: "假日大扫除",
    sceneId: "living_room",
    threeStarTimeSec: 390,
    minRequiredPeakSlots: 2,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.96,
    itemScale: 0.92,
    boxQueue: buildInterleavedBoxes("living_room", 40, 236, 5, 7, 1),
  },
  {
    levelNumber: 20,
    chapter: 4,
    title: "季末收纳日",
    sceneId: "rooftop_balcony",
    threeStarTimeSec: 400,
    minRequiredPeakSlots: 2,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.96,
    itemScale: 0.91,
    boxQueue: buildInterleavedBoxes("rooftop_balcony", 41, 242, 5, 7, 3),
  },
  {
    levelNumber: 21,
    chapter: 4,
    title: "校庆美食节",
    sceneId: "school_canteen",
    threeStarTimeSec: 410,
    minRequiredPeakSlots: 2,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.96,
    itemScale: 0.91,
    boxQueue: buildInterleavedBoxes("school_canteen", 41, 246, 5, 7, 2),
  },
  {
    levelNumber: 22,
    chapter: 4,
    title: "季度盘点周",
    sceneId: "office_zone",
    threeStarTimeSec: 415,
    minRequiredPeakSlots: 2,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.96,
    itemScale: 0.9,
    boxQueue: buildInterleavedBoxes("office_zone", 42, 250, 5, 7, 4),
  },
  {
    levelNumber: 23,
    chapter: 4,
    title: "黄金周影城",
    sceneId: "cinema",
    threeStarTimeSec: 425,
    minRequiredPeakSlots: 2,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.95,
    itemScale: 0.9,
    boxQueue: buildInterleavedBoxes("cinema", 43, 255, 5, 7, 5),
  },
  {
    levelNumber: 24,
    chapter: 4,
    title: "热带狂欢夜",
    sceneId: "poolside",
    threeStarTimeSec: 435,
    minRequiredPeakSlots: 2,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.95,
    itemScale: 0.89,
    boxQueue: buildInterleavedBoxes("poolside", 44, 260, 5, 7, 2),
  },

  // === CHAPTER 5: 极限收纳篇 (Lv.25 ~ Lv.30) ===
  {
    levelNumber: 25,
    chapter: 5,
    title: "搬家前夜",
    sceneId: "living_room",
    threeStarTimeSec: 440,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.95,
    itemScale: 0.88,
    boxQueue: buildInterleavedBoxes("living_room", 45, 268, 5, 7, 6),
  },
  {
    levelNumber: 26,
    chapter: 5,
    title: "天台市集散场",
    sceneId: "rooftop_balcony",
    threeStarTimeSec: 450,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.95,
    itemScale: 0.88,
    boxQueue: buildInterleavedBoxes("rooftop_balcony", 46, 274, 5, 7, 7),
  },
  {
    levelNumber: 27,
    chapter: 5,
    title: "百团迎新宴",
    sceneId: "school_canteen",
    threeStarTimeSec: 455,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.94,
    itemScale: 0.87,
    boxQueue: buildInterleavedBoxes("school_canteen", 46, 278, 5, 7, 5),
  },
  {
    levelNumber: 28,
    chapter: 5,
    title: "创业冲刺营",
    sceneId: "office_zone",
    threeStarTimeSec: 465,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.94,
    itemScale: 0.87,
    boxQueue: buildInterleavedBoxes("office_zone", 47, 284, 5, 7, 8),
  },
  {
    levelNumber: 29,
    chapter: 5,
    title: "跨年马拉松场",
    sceneId: "cinema",
    threeStarTimeSec: 470,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.94,
    itemScale: 0.86,
    boxQueue: buildInterleavedBoxes("cinema", 48, 288, 5, 7, 9),
  },
  {
    levelNumber: 30,
    chapter: 5,
    title: "海岛嘉年华",
    sceneId: "poolside",
    threeStarTimeSec: 480,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.94,
    itemScale: 0.85,
    boxQueue: buildInterleavedBoxes("poolside", 49, 294, 5, 7, 7),
  },

  // === CHAPTER 6: 传奇宗师篇 (Lv.31 ~ Lv.36) ===
  {
    levelNumber: 31,
    chapter: 6,
    title: "宗师级客厅终章",
    sceneId: "living_room",
    threeStarTimeSec: 485,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.93,
    itemScale: 0.85,
    boxQueue: buildInterleavedBoxes("living_room", 50, 302, 6, 7, 10),
  },
  {
    levelNumber: 32,
    chapter: 6,
    title: "云端花园终章",
    sceneId: "rooftop_balcony",
    threeStarTimeSec: 495,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.93,
    itemScale: 0.84,
    boxQueue: buildInterleavedBoxes("rooftop_balcony", 51, 308, 6, 7, 11),
  },
  {
    levelNumber: 33,
    chapter: 6,
    title: "超级食堂终章",
    sceneId: "school_canteen",
    threeStarTimeSec: 505,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.93,
    itemScale: 0.84,
    boxQueue: buildInterleavedBoxes("school_canteen", 52, 314, 6, 7, 9),
  },
  {
    levelNumber: 34,
    chapter: 6,
    title: "总部大厦终章",
    sceneId: "office_zone",
    threeStarTimeSec: 515,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.92,
    itemScale: 0.83,
    boxQueue: buildInterleavedBoxes("office_zone", 53, 320, 6, 7, 12),
  },
  {
    levelNumber: 35,
    chapter: 6,
    title: "巨幕殿堂终章",
    sceneId: "cinema",
    threeStarTimeSec: 525,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.92,
    itemScale: 0.83,
    boxQueue: buildInterleavedBoxes("cinema", 54, 326, 6, 7, 13),
  },
  {
    levelNumber: 36,
    chapter: 6,
    title: "传奇整理师桂冠",
    sceneId: "poolside",
    threeStarTimeSec: 540,
    minRequiredPeakSlots: 3,
    maxAllowedPeakSlots: 5,
    moundsPerZone: 4,
    moundRadiusScale: 0.92,
    itemScale: 0.82,
    boxQueue: buildInterleavedBoxes("poolside", 55, 332, 6, 7, 11),
  },
];

const SCENE_SCALE_FACTOR: Record<SceneId, number> = {
  living_room: 0.88,
  rooftop_balcony: 0.86,
  poolside: 0.8,
  office_zone: 0.76,
  school_canteen: 0.74,
  cinema: 0.74,
};

const TIER_SCALE_FACTOR: Record<"L" | "M" | "S", number> = {
  L: 0.96,
  M: 0.85,
  S: 0.75,
};

const PLANAR_CATEGORIES = new Set([
  "paper_wad",
  "movie_ticket",
  "fruit_peel",
  "hair_clip",
  "keys",
  "hanger",
  "racket",
  "towel",
  "desk_stationery",
  "magazine",
  "gloves",
  "socks",
  "glasses",
  "glasses_3d",
  "phone",
]);

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function polygonArea(poly: Array<{ x: number; y: number }>): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function polygonCentroid(poly: Array<{ x: number; y: number }>): { x: number; y: number } {
  let sx = 0;
  let sy = 0;
  for (const p of poly) {
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / poly.length, y: sy / poly.length };
}

function samplePointInZone(
  zone: HotspotZone,
  rng: () => number,
  centroid: { x: number; y: number }
): { x: number; y: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of zone.polygon) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  for (let tries = 0; tries < 60; tries++) {
    const rawX = minX + rng() * (maxX - minX);
    const rawY = minY + rng() * (maxY - minY);
    if (pointInPolygon(rawX, rawY, zone.polygon)) {
      // Gently inset toward polygon centroid so items sit cleanly on surfaces instead of dangling over edges
      const ix = rawX * 0.92 + centroid.x * 0.08;
      const iy = rawY * 0.92 + centroid.y * 0.08;
      if (pointInPolygon(ix, iy, zone.polygon)) {
        return { x: Math.round(ix), y: Math.round(iy) };
      }
      return { x: Math.round(rawX), y: Math.round(rawY) };
    }
  }
  return { x: Math.round(centroid.x), y: Math.round(centroid.y) };
}

function generateCandidateLevel(bp: LevelBlueprint, attemptSeed: number): LevelData {
  const rng = createSeededRng(bp.levelNumber * 10007 + attemptSeed * 7919);
  const hotspotCfg = SCENE_HOTSPOTS[bp.sceneId];
  const assetById = new Map<string, AssetEntry>(REGISTRY.assets.map((a) => [a.assetId, a]));

  interface PendingInstance {
    boxOrderIdx: number;
    categoryId: string;
    asset: AssetEntry;
  }

  const pending: PendingInstance[] = [];
  bp.boxQueue.forEach((box, boxIdx) => {
    const cat = REGISTRY.categories[box.categoryId];
    if (!cat || cat.assetIds.length === 0) {
      throw new Error(`Unknown categoryId "${box.categoryId}" in Lv.${bp.levelNumber}`);
    }
    for (let k = 0; k < box.targetCount; k++) {
      const variantId = cat.assetIds[(k + boxIdx) % cat.assetIds.length];
      const asset = assetById.get(variantId)!;
      pending.push({
        boxOrderIdx: boxIdx,
        categoryId: box.categoryId,
        asset,
      });
    }
  });

  // Layer priority combines box arrival order with subtle L -> M -> S physical hierarchy
  // Progressive noise across Chapters 1~6 adds strategic digging challenge while staying solvable in 5 slots!
  const totalBoxes = bp.boxQueue.length;
  const noiseByChapter: Record<ChapterNumber, number> = {
    1: 0.14,
    2: 0.16,
    3: 0.15,
    4: 0.19,
    5: 0.22,
    6: 0.24,
  };
  const noiseRange = noiseByChapter[bp.chapter];

  const scored = pending.map((p) => {
    const normalizedBox = p.boxOrderIdx / Math.max(1, totalBoxes - 1);
    const tierWeight = bp.chapter >= 3 ? 0.06 : 0.1;
    const tierBias =
      p.asset.stackTier === "L" ? -tierWeight : p.asset.stackTier === "S" ? tierWeight * 0.8 : 0;
    const priorityTop = 1 - normalizedBox + (rng() - 0.5) * noiseRange + tierBias;
    return { ...p, priorityTop };
  });

  // Sorted from bottom-most (layer 0) to top-most (layer 2 or 3)
  scored.sort((a, b) => a.priorityTop - b.priorityTop);

  // Precompute polygon areas, centroids, and balanced effective weights per zone
  const areas = hotspotCfg.zones.map((z) => polygonArea(z.polygon));
  const totalArea = areas.reduce((s, a) => s + a, 0) || 1;
  const zoneMeta = hotspotCfg.zones.map((zone, idx) => ({
    zone,
    centroid: polygonCentroid(zone.polygon),
    effectiveWeight: zone.weight * 0.55 + (areas[idx] / totalArea) * 0.45,
  }));

  const wings: Array<"left" | "center" | "right"> = ["left", "center", "right"];
  const zonesByWing = new Map<"left" | "center" | "right", typeof zoneMeta>();
  for (const w of wings) {
    const list = zoneMeta.filter((zm) => zm.zone.wing === w);
    zonesByWing.set(w, list.length > 0 ? list : zoneMeta);
  }

  const pickWeightedZone = (wing: "left" | "center" | "right") => {
    const list = zonesByWing.get(wing) ?? zoneMeta;
    const sum = list.reduce((s, zm) => s + zm.effectiveWeight, 0) || 1;
    let r = rng() * sum;
    for (const zm of list) {
      r -= zm.effectiveWeight;
      if (r <= 0) return zm;
    }
    return list[list.length - 1];
  };

  interface PlacedDraft {
    entry: (typeof scored)[number];
    x: number;
    y: number;
    zoneIndex: number;
    stackLayer: 0 | 1 | 2 | 3;
    stackCount: number;
    orderIdx: number;
  }

  const totalCount = scored.length;
  const layerSplitByChapter: Record<ChapterNumber, [number, number, number]> = {
    1: [0.68, 0.22, 0.1],
    2: [0.68, 0.22, 0.1],
    3: [0.62, 0.25, 0.13],
    4: [0.54, 0.26, 0.14],
    5: [0.48, 0.27, 0.16],
    6: [0.45, 0.27, 0.17],
  };
  const [l0Frac, l1Frac, l2Frac] = layerSplitByChapter[bp.chapter];
  const layer0Count = Math.round(totalCount * l0Frac);
  const layer1Count = Math.round(totalCount * l1Frac);
  const layer2Count =
    bp.chapter >= 4
      ? Math.round(totalCount * l2Frac)
      : totalCount - layer0Count - layer1Count;

  const layer0Placed: PlacedDraft[] = [];
  const allPlaced: PlacedDraft[] = [];
  const zoneIndexById = new Map(hotspotCfg.zones.map((z, idx) => [z.id, idx]));

  // PASS 1 (Layer 0 — 62%~68%): Best-Candidate Blue-Noise across all isometric furniture & floor polygons
  // Ensures every table, sofa, rug, desk, and walkway is evenly populated with zero bare gaps!
  for (let i = 0; i < layer0Count; i++) {
    const entry = scored[i];
    const wing = wings[(i + Math.floor(attemptSeed)) % wings.length];
    const zm = pickWeightedZone(wing);
    const zIdx = zoneIndexById.get(zm.zone.id) ?? 0;

    let bestPt = samplePointInZone(zm.zone, rng, zm.centroid);
    let bestScore = -Infinity;
    const candidates = 22;

    for (let c = 0; c < candidates; c++) {
      const pt = samplePointInZone(zm.zone, rng, zm.centroid);
      let minDist = 9999;
      let northConflictPenalty = 0;
      for (const prev of layer0Placed) {
        const d = Math.hypot(pt.x - prev.x, pt.y - prev.y);
        if (d < minDist) minDist = d;
        // Because Layer 0 uses true isometric y-painter's order, avoid tucking an earlier-box item
        // directly north (lower y) of an already-placed later-box item within touching radius.
        if (d < 115 && pt.y < prev.y) {
          northConflictPenalty += (115 - d) * 0.45;
        }
      }
      // Cap target spacing at ~115px so blue-noise spreads evenly without pushing everything to corners
      const score = Math.min(115, minDist) - northConflictPenalty + rng() * 14;
      if (score > bestScore) {
        bestScore = score;
        bestPt = pt;
      }
    }

    const draft: PlacedDraft = {
      entry,
      x: bestPt.x,
      y: bestPt.y,
      zoneIndex: zIdx,
      stackLayer: 0,
      stackCount: 0,
      orderIdx: i,
    };
    layer0Placed.push(draft);
    allPlaced.push(draft);
  }

  // Track where Layer-1/2 micro-overlaps are placed so clusters never snowball into meatballs
  const overlapCenters: Array<{ x: number; y: number }> = [];

  const placeOnAnchor = (
    anchor: PlacedDraft,
    minOffset: number,
    maxOffset: number
  ): { x: number; y: number } => {
    const zm = zoneMeta[anchor.zoneIndex];
    for (let tries = 0; tries < 24; tries++) {
      const ang = rng() * Math.PI * 2;
      const dist = minOffset + rng() * (maxOffset - minOffset);
      const dx = Math.max(-48, Math.min(48, Math.cos(ang) * dist));
      const dy = Math.max(-28, Math.min(32, Math.sin(ang) * dist * 0.72));
      const cx = Math.round(anchor.x + dx);
      const cy = Math.round(anchor.y + dy);
      if (pointInPolygon(cx, cy, zm.zone.polygon)) {
        return { x: cx, y: cy };
      }
    }
    return {
      x: Math.round(anchor.x + (rng() - 0.5) * 26),
      y: Math.round(anchor.y + (rng() - 0.5) * 18),
    };
  };

  // PASS 2 (Layer 1 — 22%): Cozy 2nd-layer local micro-overlaps spaced >= 95px apart
  for (let i = layer0Count; i < layer0Count + layer1Count; i++) {
    const entry = scored[i];
    const eligible = layer0Placed.filter((a) => a.stackCount === 0);
    const wellSpaced = eligible.filter((a) =>
      overlapCenters.every((oc) => Math.hypot(a.x - oc.x, a.y - oc.y) >= 95)
    );
    const pool = wellSpaced.length > 0 ? wellSpaced : eligible.length > 0 ? eligible : layer0Placed;
    const anchor = pool[Math.floor(rng() * pool.length)];
    const pt = placeOnAnchor(anchor, 28, 56);
    anchor.stackCount += 1;
    overlapCenters.push({ x: anchor.x, y: anchor.y });

    allPlaced.push({
      entry,
      x: pt.x,
      y: pt.y,
      zoneIndex: anchor.zoneIndex,
      stackLayer: 1,
      stackCount: 0,
      orderIdx: i,
    });
  }

  // PASS 3 (Layer 2): Cozy 3rd-layer accents capped at max 3~4 overlapping items per spot
  const layer2End = Math.min(totalCount, layer0Count + layer1Count + layer2Count);
  for (let i = layer0Count + layer1Count; i < layer2End; i++) {
    const entry = scored[i];
    const eligible = layer0Placed.filter((a) => a.stackCount === 1);
    const fallback = layer0Placed.filter((a) => a.stackCount < 2);
    const pool = eligible.length > 0 ? eligible : fallback.length > 0 ? fallback : layer0Placed;
    const anchor = pool[Math.floor(rng() * pool.length)];
    const pt = placeOnAnchor(anchor, 24, 48);
    anchor.stackCount += 1;

    allPlaced.push({
      entry,
      x: pt.x,
      y: pt.y,
      zoneIndex: anchor.zoneIndex,
      stackLayer: 2,
      stackCount: 0,
      orderIdx: i,
    });
  }

  // PASS 4 (Layer 3 — Chapters 4~6 only): Top micro-puzzle accents capped strictly at max 4 items per spot
  for (let i = layer2End; i < totalCount; i++) {
    const entry = scored[i];
    const eligible = layer0Placed.filter((a) => a.stackCount === 2);
    const fallback = layer0Placed.filter((a) => a.stackCount < 3);
    const pool = eligible.length > 0 ? eligible : fallback.length > 0 ? fallback : layer0Placed;
    const anchor = pool[Math.floor(rng() * pool.length)];
    const pt = placeOnAnchor(anchor, 20, 42);
    anchor.stackCount += 1;

    allPlaced.push({
      entry,
      x: pt.x,
      y: pt.y,
      zoneIndex: anchor.zoneIndex,
      stackLayer: 3,
      stackCount: 0,
      orderIdx: i,
    });
  }

  // Isometric back-to-front painter's zIndex within each stack layer:
  // Upper stack layers always render above lower layers, and items on the same layer sort by y ascending!
  allPlaced.sort((a, b) => {
    const keyA = a.stackLayer * 100000 + Math.round(a.y) * 16 + a.orderIdx * 0.001;
    const keyB = b.stackLayer * 100000 + Math.round(b.y) * 16 + b.orderIdx * 0.001;
    return keyA - keyB;
  });

  const sceneScale = SCENE_SCALE_FACTOR[bp.sceneId];
  const items: LevelItemPlacement[] = allPlaced.map((draft, idx) => {
    const { entry } = draft;
    const tierScale = TIER_SCALE_FACTOR[entry.asset.stackTier ?? "M"];
    const jitterScale = Number(
      (bp.itemScale * sceneScale * tierScale * (0.95 + rng() * 0.1)).toFixed(3)
    );

    const categoryRotCap = PLANAR_CATEGORIES.has(entry.categoryId) ? 26 : 10;
    const maxRot = Math.min(entry.asset.maxRotationDeg ?? 18, categoryRotCap);
    const rotDeg = Math.round((rng() * 2 - 1) * maxRot);

    return {
      instanceId: `lv${String(bp.levelNumber).padStart(2, "0")}_it_${String(idx + 1).padStart(3, "0")}`,
      assetId: entry.asset.assetId,
      frameName: entry.asset.frameName,
      categoryId: entry.categoryId,
      x: Math.max(140, Math.min(3060, draft.x)),
      y: Math.max(160, Math.min(1880, draft.y)),
      rotationDeg: rotDeg,
      scale: jitterScale,
      zIndex: idx + 1,
    };
  });

  return {
    levelId: `level_${String(bp.levelNumber).padStart(2, "0")}`,
    levelNumber: bp.levelNumber,
    chapter: bp.chapter,
    title: bp.title,
    sceneId: bp.sceneId,
    sceneName: hotspotCfg.sceneName,
    threeStarTimeSec: bp.threeStarTimeSec,
    activeBoxCount: 2,
    initialBufferSlots: 5,
    boxQueue: bp.boxQueue,
    items,
    solverMeta: {
      solvable: false,
      minPeakSlots: 5,
      maxDepth: 0,
      totalItems: items.length,
    },
  };
}

function main(): void {
  const outDir = path.join(ROOT, "src/data/levels");
  fs.mkdirSync(outDir, { recursive: true });

  const generated: LevelData[] = [];

  for (const bp of BLUEPRINTS) {
    let bestLevel: LevelData | null = null;
    const minReq = bp.minRequiredPeakSlots ?? 0;

    for (let attempt = 1; attempt <= 48; attempt++) {
      const cand = generateCandidateLevel(bp, attempt);
      const res = solveLevel(cand, REGISTRY, MASKS, 64);
      cand.solverMeta = {
        solvable: res.solvable,
        minPeakSlots: res.minPeakSlots,
        maxDepth: res.maxDepth,
        totalItems: cand.items.length,
      };

      if (res.solvable && res.minPeakSlots <= bp.maxAllowedPeakSlots && res.minPeakSlots >= minReq) {
        bestLevel = cand;
        break;
      }
      if (res.solvable && res.minPeakSlots <= bp.maxAllowedPeakSlots) {
        if (
          !bestLevel ||
          Math.abs(res.minPeakSlots - minReq) <
            Math.abs(bestLevel.solverMeta.minPeakSlots - minReq)
        ) {
          bestLevel = cand;
        }
      }
    }

    if (!bestLevel || !bestLevel.solverMeta.solvable) {
      throw new Error(`Failed to generate solvable level ${bp.levelNumber} (${bp.title})`);
    }

    const filePath = path.join(outDir, `${bestLevel.levelId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(bestLevel, null, 2) + "\n", "utf-8");
    generated.push(bestLevel);
    console.log(
      `Generated ${bestLevel.levelId} (Ch.${bestLevel.chapter} · ${bestLevel.sceneName} · ${bestLevel.title}): ` +
        `${bestLevel.items.length} items, ${bestLevel.boxQueue.length} boxes, ` +
        `peakSlots=${bestLevel.solverMeta.minPeakSlots}/5, maxDepth=${bestLevel.solverMeta.maxDepth}`
    );
  }

  const imports = generated
    .map((lv) => `import ${lv.levelId} from "./${lv.levelId}.json";`)
    .join("\n");
  const arr = generated.map((lv) => `  ${lv.levelId} as unknown as LevelData,`).join("\n");
  const indexTs = `import type { LevelData } from "../../core/types.ts";\n${imports}\n\nexport const ALL_LEVELS: LevelData[] = [\n${arr}\n];\n\nexport function getLevelById(levelId: string): LevelData | undefined {\n  return ALL_LEVELS.find((l) => l.levelId === levelId);\n}\n`;
  fs.writeFileSync(path.join(outDir, "index.ts"), indexTs, "utf-8");

  const rows = generated
    .map((lv) => {
      const boxesSummary = lv.boxQueue
        .slice(0, 6)
        .map((b) => `${REGISTRY.categories[b.categoryId].displayName}×${b.targetCount}`)
        .join("、");
      const more = lv.boxQueue.length > 6 ? ` 等共 ${lv.boxQueue.length} 箱` : "";
      return `| Lv.${lv.levelNumber} | 第 ${lv.chapter} 章 | ${lv.sceneName} · ${lv.title} | ${lv.items.length} 件 | ${lv.boxQueue.length} 箱 | ${lv.solverMeta.maxDepth} 层 | ${lv.solverMeta.minPeakSlots} / 5 | ${lv.threeStarTimeSec}s | ${boxesSummary}${more} |`;
    })
    .join("\n");

  const detailBlocks = generated
    .map((lv) => {
      const seq = lv.boxQueue
        .map(
          (b, idx) =>
            `${idx + 1}. ${REGISTRY.categories[b.categoryId].displayName}(\`${b.categoryId}\`) × ${b.targetCount}`
        )
        .join(" → ");
      return `### Lv.${lv.levelNumber}：${lv.sceneName} · ${lv.title}（\`${lv.levelId}\`）\n- **核心指标**：全景画布 \`3200×2000\` ｜ 物品总量 \`${lv.items.length}\` 件 ｜ 收纳箱栈 \`${lv.boxQueue.length}\` 箱（默认 2 开 + 1 锁）｜ 初始最大叠压深度 \`${lv.solverMeta.maxDepth}\` 层 ｜ Beam-Search 无道具最小峰值槽深 \`${lv.solverMeta.minPeakSlots}/5\` ｜ 三星时限 \`${lv.threeStarTimeSec}s\`\n- **完整出栈箱队列**：${seq}\n`;
    })
    .join("\n");

  const docMd = `# 《超级整理师》H5 复刻版 — 6 章 36 关全景堆叠配置与求解器校验报告\n\n> 本文档由 \`tools/level-gen/generate_levels.ts\` 基于 \`3200×2000\` 超宽全景精准等轴家具多边形、双阶段蓝噪铺面与 3~4 层轻量微叠算法、\`32×32\` Alpha Bitmask 真实遮挡判定与 Beam-Search 防死局求解器自动生成并验证，100% 满足数量绝对守恒（零孤儿物品）、图集安全与默认 2 箱 5 槽无道具可解性。\n\n## 1. 36 关（第 1~6 章）全局难度梯度总览\n\n| 关卡 | 章节 | 场景与关卡名 | 物品总数 | 出栈箱总数 | 初始最大层深 | 无道具最小峰值槽深 | 三星时限 | 首批出栈品类预览 |\n| :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |\n${rows}\n\n---\n\n## 2. 逐关完整出栈箱队列明细\n\n${detailBlocks}`;
  fs.writeFileSync(path.join(ROOT, "docs/level-design.md"), docMd, "utf-8");
  console.log("Successfully wrote src/data/levels/index.ts & docs/level-design.md!");
}

main();
