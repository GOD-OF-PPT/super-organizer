import type { LevelData } from "../../core/types.ts";
import level_01 from "./level_01.json";
import level_02 from "./level_02.json";
import level_03 from "./level_03.json";
import level_04 from "./level_04.json";
import level_05 from "./level_05.json";
import level_06 from "./level_06.json";
import level_07 from "./level_07.json";
import level_08 from "./level_08.json";
import level_09 from "./level_09.json";
import level_10 from "./level_10.json";
import level_11 from "./level_11.json";
import level_12 from "./level_12.json";
import level_13 from "./level_13.json";
import level_14 from "./level_14.json";
import level_15 from "./level_15.json";
import level_16 from "./level_16.json";
import level_17 from "./level_17.json";
import level_18 from "./level_18.json";
import level_19 from "./level_19.json";
import level_20 from "./level_20.json";
import level_21 from "./level_21.json";
import level_22 from "./level_22.json";
import level_23 from "./level_23.json";
import level_24 from "./level_24.json";
import level_25 from "./level_25.json";
import level_26 from "./level_26.json";
import level_27 from "./level_27.json";
import level_28 from "./level_28.json";
import level_29 from "./level_29.json";
import level_30 from "./level_30.json";
import level_31 from "./level_31.json";
import level_32 from "./level_32.json";
import level_33 from "./level_33.json";
import level_34 from "./level_34.json";
import level_35 from "./level_35.json";
import level_36 from "./level_36.json";

export const ALL_LEVELS: LevelData[] = [
  level_01 as unknown as LevelData,
  level_02 as unknown as LevelData,
  level_03 as unknown as LevelData,
  level_04 as unknown as LevelData,
  level_05 as unknown as LevelData,
  level_06 as unknown as LevelData,
  level_07 as unknown as LevelData,
  level_08 as unknown as LevelData,
  level_09 as unknown as LevelData,
  level_10 as unknown as LevelData,
  level_11 as unknown as LevelData,
  level_12 as unknown as LevelData,
  level_13 as unknown as LevelData,
  level_14 as unknown as LevelData,
  level_15 as unknown as LevelData,
  level_16 as unknown as LevelData,
  level_17 as unknown as LevelData,
  level_18 as unknown as LevelData,
  level_19 as unknown as LevelData,
  level_20 as unknown as LevelData,
  level_21 as unknown as LevelData,
  level_22 as unknown as LevelData,
  level_23 as unknown as LevelData,
  level_24 as unknown as LevelData,
  level_25 as unknown as LevelData,
  level_26 as unknown as LevelData,
  level_27 as unknown as LevelData,
  level_28 as unknown as LevelData,
  level_29 as unknown as LevelData,
  level_30 as unknown as LevelData,
  level_31 as unknown as LevelData,
  level_32 as unknown as LevelData,
  level_33 as unknown as LevelData,
  level_34 as unknown as LevelData,
  level_35 as unknown as LevelData,
  level_36 as unknown as LevelData,
];

export function getLevelById(levelId: string): LevelData | undefined {
  return ALL_LEVELS.find((l) => l.levelId === levelId);
}
