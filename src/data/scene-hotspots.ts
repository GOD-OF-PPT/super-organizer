import type { SceneId } from "../core/types.ts";

export interface Point2D {
  x: number;
  y: number;
}

export interface HotspotZone {
  id: string;
  label: string;
  kind: "tabletop" | "seating" | "floor_aisle" | "canopy";
  wing: "left" | "center" | "right";
  weight: number;
  /** Polygon vertices in 3200x2000 panoramic scene coordinate space */
  polygon: Point2D[];
}

export interface SceneHotspotConfig {
  sceneId: SceneId;
  sceneName: string;
  canvasWidth: number;
  canvasHeight: number;
  zones: HotspotZone[];
}

/**
 * True diagonal isometric bearing-surface polygons traced directly from each 3200x2000
 * panoramic room background (bg_*_base.webp). Strictly excludes vertical walls, windows,
 * cafeteria partition/serving counter, deep pool water, and umbrella canopies so items
 * rest naturally across horizontal tables, seating, rugs, decks, and floor walkways.
 */
export const SCENE_HOTSPOTS: Record<SceneId, SceneHotspotConfig> = {
  rooftop_balcony: {
    sceneId: "rooftop_balcony",
    sceneName: "顶楼阳台",
    canvasWidth: 3200,
    canvasHeight: 2000,
    zones: [
      {
        id: "rb_left_sofa",
        label: "左翼户外米白沙发",
        kind: "seating",
        wing: "left",
        weight: 0.17,
        polygon: [
          { x: 160, y: 940 },
          { x: 680, y: 690 },
          { x: 900, y: 880 },
          { x: 340, y: 1180 },
        ],
      },
      {
        id: "rb_left_rug",
        label: "左翼黄麻编织地毯",
        kind: "floor_aisle",
        wing: "left",
        weight: 0.17,
        polygon: [
          { x: 280, y: 1260 },
          { x: 980, y: 960 },
          { x: 1520, y: 1290 },
          { x: 820, y: 1740 },
        ],
      },
      {
        id: "rb_center_picnic_table",
        label: "中央实木野餐桌与长凳",
        kind: "tabletop",
        wing: "center",
        weight: 0.22,
        polygon: [
          { x: 1140, y: 650 },
          { x: 1840, y: 300 },
          { x: 2280, y: 640 },
          { x: 1640, y: 1040 },
        ],
      },
      {
        id: "rb_center_patio",
        label: "中央阳光赤陶拼砖地",
        kind: "floor_aisle",
        wing: "center",
        weight: 0.16,
        polygon: [
          { x: 1180, y: 1080 },
          { x: 2220, y: 880 },
          { x: 2360, y: 1710 },
          { x: 1040, y: 1740 },
        ],
      },
      {
        id: "rb_right_bar_bench",
        label: "右翼木质吧台与条凳",
        kind: "tabletop",
        wing: "right",
        weight: 0.15,
        polygon: [
          { x: 2340, y: 980 },
          { x: 2860, y: 500 },
          { x: 3020, y: 720 },
          { x: 2980, y: 1360 },
          { x: 2340, y: 1180 },
        ],
      },
      {
        id: "rb_right_tiles",
        label: "右翼前景露台地砖",
        kind: "floor_aisle",
        wing: "right",
        weight: 0.13,
        polygon: [
          { x: 2140, y: 1280 },
          { x: 2960, y: 1400 },
          { x: 2960, y: 1740 },
          { x: 1860, y: 1740 },
        ],
      },
    ],
  },
  poolside: {
    sceneId: "poolside",
    sceneName: "泳池边",
    canvasWidth: 3200,
    canvasHeight: 2000,
    zones: [
      {
        id: "pl_left_lounger_deck",
        label: "左翼柚木甲板与躺椅",
        kind: "seating",
        wing: "left",
        weight: 0.2,
        polygon: [
          { x: 240, y: 660 },
          { x: 860, y: 220 },
          { x: 1200, y: 480 },
          { x: 640, y: 920 },
        ],
      },
      {
        id: "pl_left_upper_stone",
        label: "左上浅色砂岩台阶平台",
        kind: "floor_aisle",
        wing: "left",
        weight: 0.1,
        polygon: [
          { x: 180, y: 240 },
          { x: 740, y: 160 },
          { x: 440, y: 540 },
          { x: 180, y: 460 },
        ],
      },
      {
        id: "pl_center_lounger_deck",
        label: "中央柚木甲板边桌与躺椅",
        kind: "seating",
        wing: "center",
        weight: 0.24,
        polygon: [
          { x: 740, y: 900 },
          { x: 1440, y: 380 },
          { x: 2040, y: 680 },
          { x: 1240, y: 1140 },
        ],
      },
      {
        id: "pl_center_upper_steps",
        label: "中央上侧石阶露台",
        kind: "floor_aisle",
        wing: "center",
        weight: 0.12,
        polygon: [
          { x: 1620, y: 180 },
          { x: 2180, y: 180 },
          { x: 2040, y: 480 },
          { x: 1560, y: 340 },
        ],
      },
      {
        id: "pl_right_lounger_patio",
        label: "右翼珊瑚石露台与躺椅",
        kind: "seating",
        wing: "right",
        weight: 0.18,
        polygon: [
          { x: 1480, y: 1160 },
          { x: 2160, y: 760 },
          { x: 2600, y: 1040 },
          { x: 2020, y: 1480 },
        ],
      },
      {
        id: "pl_right_bench_terrace",
        label: "右翼花园木凳与前景露台",
        kind: "seating",
        wing: "right",
        weight: 0.16,
        polygon: [
          { x: 2040, y: 1480 },
          { x: 2720, y: 1040 },
          { x: 3020, y: 1260 },
          { x: 3010, y: 1750 },
          { x: 2480, y: 1740 },
        ],
      },
    ],
  },
  school_canteen: {
    sceneId: "school_canteen",
    sceneName: "学校食堂",
    canvasWidth: 3200,
    canvasHeight: 2000,
    zones: [
      {
        id: "ct_left_tables",
        label: "左翼蓝色双人长桌与橙椅",
        kind: "tabletop",
        wing: "left",
        weight: 0.18,
        polygon: [
          { x: 260, y: 1380 },
          { x: 960, y: 1010 },
          { x: 1150, y: 1220 },
          { x: 460, y: 1620 },
        ],
      },
      {
        id: "ct_left_front_aisle",
        label: "左下前排餐桌与水磨石地",
        kind: "floor_aisle",
        wing: "left",
        weight: 0.14,
        polygon: [
          { x: 180, y: 1500 },
          { x: 1080, y: 1260 },
          { x: 1240, y: 1740 },
          { x: 200, y: 1740 },
        ],
      },
      {
        id: "ct_center_upper_tables",
        label: "中央上排天蓝餐桌与通道",
        kind: "tabletop",
        wing: "center",
        weight: 0.2,
        polygon: [
          { x: 1180, y: 960 },
          { x: 2020, y: 470 },
          { x: 2280, y: 720 },
          { x: 1440, y: 1210 },
        ],
      },
      {
        id: "ct_center_mid_tables",
        label: "中央下排餐桌与阳光过道",
        kind: "tabletop",
        wing: "center",
        weight: 0.18,
        polygon: [
          { x: 1080, y: 1360 },
          { x: 1980, y: 880 },
          { x: 2260, y: 1180 },
          { x: 1380, y: 1700 },
        ],
      },
      {
        id: "ct_right_upper_tables",
        label: "右翼靠窗上排食堂餐桌",
        kind: "tabletop",
        wing: "right",
        weight: 0.15,
        polygon: [
          { x: 2140, y: 760 },
          { x: 2760, y: 440 },
          { x: 2960, y: 720 },
          { x: 2340, y: 1060 },
        ],
      },
      {
        id: "ct_right_lower_tables",
        label: "右翼下排餐桌与前景地面",
        kind: "tabletop",
        wing: "right",
        weight: 0.15,
        polygon: [
          { x: 1660, y: 1580 },
          { x: 2780, y: 1020 },
          { x: 3010, y: 1340 },
          { x: 2760, y: 1740 },
          { x: 1760, y: 1740 },
        ],
      },
    ],
  },
  cinema: {
    sceneId: "cinema",
    sceneName: "电影院",
    canvasWidth: 3200,
    canvasHeight: 2000,
    zones: [
      {
        id: "cn_left_seats_upper",
        label: "左翼中排红椅与阶梯灯道",
        kind: "seating",
        wing: "left",
        weight: 0.16,
        polygon: [
          { x: 180, y: 860 },
          { x: 820, y: 620 },
          { x: 1020, y: 1140 },
          { x: 280, y: 1440 },
        ],
      },
      {
        id: "cn_left_seats_lower",
        label: "左翼前排丝绒座椅与阶梯",
        kind: "seating",
        wing: "left",
        weight: 0.16,
        polygon: [
          { x: 200, y: 1460 },
          { x: 1020, y: 1160 },
          { x: 1180, y: 1600 },
          { x: 440, y: 1740 },
          { x: 180, y: 1700 },
        ],
      },
      {
        id: "cn_center_seats_back",
        label: "中央后排巨幕丝绒连座",
        kind: "seating",
        wing: "center",
        weight: 0.18,
        polygon: [
          { x: 860, y: 580 },
          { x: 1680, y: 290 },
          { x: 1960, y: 760 },
          { x: 1120, y: 1080 },
        ],
      },
      {
        id: "cn_center_seats_front",
        label: "中央前排红椅与星纹地毯",
        kind: "seating",
        wing: "center",
        weight: 0.2,
        polygon: [
          { x: 1100, y: 1100 },
          { x: 1980, y: 780 },
          { x: 2340, y: 1240 },
          { x: 1460, y: 1680 },
        ],
      },
      {
        id: "cn_right_seats",
        label: "右翼阶梯红椅观影区",
        kind: "seating",
        wing: "right",
        weight: 0.15,
        polygon: [
          { x: 1880, y: 340 },
          { x: 2320, y: 200 },
          { x: 3000, y: 680 },
          { x: 2520, y: 1060 },
        ],
      },
      {
        id: "cn_right_walkway",
        label: "右下红毯与胡桃木走道",
        kind: "floor_aisle",
        wing: "right",
        weight: 0.15,
        polygon: [
          { x: 1660, y: 1710 },
          { x: 2880, y: 1180 },
          { x: 3020, y: 1360 },
          { x: 3010, y: 1750 },
        ],
      },
    ],
  },
  office_zone: {
    sceneId: "office_zone",
    sceneName: "办公区",
    canvasWidth: 3200,
    canvasHeight: 2000,
    zones: [
      {
        id: "of_left_desks",
        label: "左翼原木工位岛与矮柜",
        kind: "tabletop",
        wing: "left",
        weight: 0.18,
        polygon: [
          { x: 180, y: 820 },
          { x: 880, y: 620 },
          { x: 1120, y: 880 },
          { x: 380, y: 1320 },
        ],
      },
      {
        id: "of_left_aisle",
        label: "左翼橡木走廊与蓝灰地毯",
        kind: "floor_aisle",
        wing: "left",
        weight: 0.14,
        polygon: [
          { x: 200, y: 1360 },
          { x: 960, y: 1060 },
          { x: 1120, y: 1730 },
          { x: 220, y: 1740 },
        ],
      },
      {
        id: "of_center_upper_desks",
        label: "中上靠窗原木工位岛",
        kind: "tabletop",
        wing: "center",
        weight: 0.16,
        polygon: [
          { x: 1020, y: 480 },
          { x: 1560, y: 280 },
          { x: 1800, y: 500 },
          { x: 1240, y: 740 },
        ],
      },
      {
        id: "of_center_main_desks",
        label: "中央主力工位岛与走廊",
        kind: "tabletop",
        wing: "center",
        weight: 0.2,
        polygon: [
          { x: 960, y: 1360 },
          { x: 1740, y: 880 },
          { x: 2120, y: 1140 },
          { x: 1360, y: 1720 },
        ],
      },
      {
        id: "of_right_upper_desks",
        label: "右上阳光工位岛与木道",
        kind: "tabletop",
        wing: "right",
        weight: 0.16,
        polygon: [
          { x: 1820, y: 660 },
          { x: 2400, y: 390 },
          { x: 2740, y: 640 },
          { x: 2140, y: 960 },
        ],
      },
      {
        id: "of_right_lower_desks",
        label: "右下工位岛与茶歇区地板",
        kind: "tabletop",
        wing: "right",
        weight: 0.16,
        polygon: [
          { x: 2060, y: 1260 },
          { x: 2880, y: 820 },
          { x: 3010, y: 1320 },
          { x: 2760, y: 1740 },
          { x: 1760, y: 1740 },
        ],
      },
    ],
  },
  living_room: {
    sceneId: "living_room",
    sceneName: "温馨客厅",
    canvasWidth: 3200,
    canvasHeight: 2000,
    zones: [
      {
        id: "lr_left_sofa_back",
        label: "左翼焦糖 L 沙发后排座垫",
        kind: "seating",
        wing: "left",
        weight: 0.18,
        polygon: [
          { x: 220, y: 980 },
          { x: 880, y: 680 },
          { x: 1080, y: 880 },
          { x: 440, y: 1210 },
        ],
      },
      {
        id: "lr_left_sofa_front",
        label: "左翼 L 沙发前排与侧地板",
        kind: "seating",
        wing: "left",
        weight: 0.15,
        polygon: [
          { x: 300, y: 1240 },
          { x: 620, y: 1120 },
          { x: 1160, y: 1520 },
          { x: 880, y: 1740 },
          { x: 240, y: 1660 },
        ],
      },
      {
        id: "lr_center_console",
        label: "胡桃木视听矮柜与走廊",
        kind: "tabletop",
        wing: "center",
        weight: 0.14,
        polygon: [
          { x: 1100, y: 660 },
          { x: 1540, y: 450 },
          { x: 1760, y: 620 },
          { x: 1300, y: 860 },
        ],
      },
      {
        id: "lr_center_coffee_table",
        label: "中央原木茶几台面",
        kind: "tabletop",
        wing: "center",
        weight: 0.2,
        polygon: [
          { x: 1200, y: 1200 },
          { x: 1660, y: 970 },
          { x: 1950, y: 1150 },
          { x: 1480, y: 1410 },
        ],
      },
      {
        id: "lr_center_green_rug",
        label: "中央森绿编织地毯区",
        kind: "floor_aisle",
        wing: "center",
        weight: 0.17,
        polygon: [
          { x: 960, y: 1160 },
          { x: 1660, y: 860 },
          { x: 2380, y: 1280 },
          { x: 1440, y: 1740 },
        ],
      },
      {
        id: "lr_right_bay_and_floor",
        label: "右翼飘窗长凳餐边柜与地板",
        kind: "seating",
        wing: "right",
        weight: 0.16,
        polygon: [
          { x: 1880, y: 680 },
          { x: 2200, y: 560 },
          { x: 2960, y: 980 },
          { x: 2960, y: 1740 },
          { x: 1880, y: 1740 },
          { x: 2240, y: 1220 },
        ],
      },
    ],
  },
};

export function pointInPolygon(x: number, y: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
