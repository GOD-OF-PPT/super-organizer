# 《超级整理师》H5 复刻版 — 全量贴图枚举总表（Asset Manifest）

> **文档版本**：v2.0（100% 全量逐行枚举，零省略占位）  
> **配套文档**：[完整玩法与交互策划方案](./gameplay-design.md) ｜ [2.5D 微缩堆叠与移动端美术规范](./art-requirements.md)

## 资产总览统计

| 模块分部 | 资产编号范围 | 所属图集 / 分包 | 精确贴图数 | 说明 |
| :--- | :--- | :--- | :---: | :--- |
| **Part 1：公共 UI 与敞口品类收纳箱 / 7 格暂存栏** | `UI_01` ~ `UI_32` | `atlas_common_ui_vfx` | **32** | 含顶部 3 敞口/暗锁箱分层切图、装满胶囊、5+2 暂存栏、品类名气泡、底部 4 枚圆形道具与通用界面 |
| **Part 2：VFX 粒子与新手引导手势** | `VFX_01` ~ `VFX_12` | `atlas_common_ui_vfx` | **12** | 含拾取绿色对勾、礼花烟尘、阻挡物脉冲、提示光环、扫光与手势 |
| **Part 3：6 大 iOS 原版经典场景 2.5D 轴测底图** | `BG_01` ~ `BG_12` | 独立 WebP 按关懒加载 | **12** | 6 大场景 × `[杂乱前纯净家具基底 base, 通关整洁展示图 clean]` |
| **Part 4：跨场景高频通用杂物品类贴图库** | `ITEM_CMN_01` ~ `ITEM_CMN_60` | `atlas_common_items` | **60** | 17 个高频通用收纳品类 × 多色/多姿态变体，全部场景 0 延迟复用 |
| **Part 5：6 大场景专属特色品类贴图库** | `ITEM_RB/PL/CT/CN/OF/LR_01~20` | 6 套 `atlas_scene_*` | **120** | 6 大场景 × 每场景精确 20 张多变体专属物品贴图 |
| **全项目合计** | — | 8 套图集 + 12 张独立底图 | **236** | **100% 逐行定义，全部物品统一绑定中文收纳箱 `categoryId`** |

---

## Part 1：公共 UI、敞口品类收纳箱与 7 格暂存栏贴图（32 张）

| 资产 ID | 文件名 | 所属图集 | 尺寸 (W×H) | 锚点 / 9-Slice | 用途与状态说明 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `UI_01` | `ui_main_logo.png` | `atlas_common_ui_vfx` | `720×260` | `(0.5, 0.5)` | 游戏主视觉手绘中文 Logo《超级整理师》，带暖黄描边与星点装饰 |
| `UI_02` | `ui_home_paper_bg.png` | `atlas_common_ui_vfx` | `512×512` | 平铺底纹 | 主页与手账选关页浅奶油格纹手账底纹 |
| `UI_03` | `ui_chapter_card_frame.png` | `atlas_common_ui_vfx` | `320×220` | 9-Slice `(28,28,28,28)` | 手账选关章节场景卡圆角相纸边框 |
| `UI_04` | `ui_chapter_lock_icon.png` | `atlas_common_ui_vfx` | `96×112` | `(0.5, 0.5)` | 未解锁章节卡中央深棕卡通小锁图标 |
| `UI_05` | `ui_star_lit.png` | `atlas_common_ui_vfx` | `64×64` | `(0.5, 0.5)` | 选关与结算通用金色点亮星级徽章 |
| `UI_06` | `ui_star_empty.png` | `atlas_common_ui_vfx` | `64×64` | `(0.5, 0.5)` | 选关与结算通用暖灰未达成星级槽位 |
| `UI_07` | `ui_topbar_header_bg.png` | `atlas_common_ui_vfx` | `128×96` | 9-Slice `(16,16,16,16)` | 局内最顶部橙黄色状态栏底条（带下方深棕底边线） |
| `UI_08` | `ui_btn_settings_gear.png` | `atlas_common_ui_vfx` | `88×88` | `(0.5, 0.5)` | 局内左上角白色深棕粗描边圆形设置齿轮按钮 |
| `UI_09` | `ui_box_open_back.png` | `atlas_common_ui_vfx` | `310×196` | `(0.5, 0.5)` | 顶部敞口收纳箱后内壁与灰米色阴影开口层（位于飞入物品后方） |
| `UI_10` | `ui_box_open_front.png` | `atlas_common_ui_vfx` | `310×196` | `(0.5, 0.5)` | 顶部敞口收纳箱奶白色正面箱壁层（遮挡沉入箱内的物品，中央承载动态中文品类名） |
| `UI_11` | `ui_box_packed.png` | `atlas_common_ui_vfx` | `310×204` | `(0.5, 0.5)` | 收纳箱集满 `N/N` 时的合盖封箱打包清空态切图 |
| `UI_12` | `ui_box_locked.png` | `atlas_common_ui_vfx` | `310×196` | `(0.5, 0.5)` | 顶栏第 3 个待解锁深炭棕合盖收纳箱切图（暗灰箱盖 + 中央摄像机解锁角标，承载「广告解锁」文案） |
| `UI_13` | `ui_box_count_pill.png` | `atlas_common_ui_vfx` | `136×52` | 9-Slice `(18,12,18,12)` | 收纳箱底边跨界薄荷青圆角计数胶囊底牌（`#9FE3CD`，动态渲染 `0/6`、`0/7` 进度文字） |
| `UI_14` | `ui_box_stack_badge.png` | `atlas_common_ui_vfx` | `72×72` | `(0.5, 0.5)` | 剩余待出栈收纳箱堆叠余量小纸箱角标 |
| `UI_15` | `ui_box_highlight.png` | `atlas_common_ui_vfx` | `326×212` | `(0.5, 0.5)` | 物品飞入或命中匹配时收纳箱外沿金色微光脉冲高亮框 |
| `UI_16` | `ui_slot_bar_frame.png` | `atlas_common_ui_vfx` | `320×148` | 9-Slice `(24,24,24,24)` | 顶部 7 格暂存栏整体暖灰圆角外托盘底框 |
| `UI_17` | `ui_slot_cell_normal.png` | `atlas_common_ui_vfx` | `120×120` | `(0.5, 0.5)` | 暂存栏单个米白色圆角方格常规底框（带细深棕描边） |
| `UI_18` | `ui_slot_cell_danger.png` | `atlas_common_ui_vfx` | `120×120` | `(0.5, 0.5)` | 暂存栏 `6/7` 与 `7/7` 满槽警告时的红色脉冲警示单格框 |
| `UI_19` | `ui_slot_category_tip.png` | `atlas_common_ui_vfx` | `160×68` | 9-Slice `(20,24,20,16)` | 暂存栏物品下方弹出的带顶部居中尖角白色圆角气泡框（承载 `[品类名]` 文本） |
| `UI_20` | `ui_hold_tray_bg.png` | `atlas_common_ui_vfx` | `280×112` | 9-Slice `(24,20,24,20)` | 使用「取出」或复活后在暂存栏下沿展开的半透明奶油色悬浮搁置条底板 |
| `UI_21` | `ui_btn_prop_circle.png` | `atlas_common_ui_vfx` | `138×138` | `(0.5, 0.5)` | 左下角悬浮道具通用天蓝色高光圆形底座（含深棕粗外描边） |
| `UI_22` | `ui_icon_takeout.png` | `atlas_common_ui_vfx` | `96×96` | `(0.5, 0.5)` | 底部第 3 枚道具「取出」图标（白色敞口立体纸箱 + 橙黄色左上方跃出弧形粗箭头） |
| `UI_23` | `ui_icon_hint.png` | `atlas_common_ui_vfx` | `96×96` | `(0.5, 0.5)` | 辅助道具「提示」图标（金框高光放大镜） |
| `UI_24` | `ui_badge_reward_cam.png` | `atlas_common_ui_vfx` | `52×52` | `(0.5, 0.5)` | 底部圆形道具右上角深炭黑激励视频小圆章（`#231D1B` 实心圆 + 浅米白摄像机） |
| `UI_25` | `ui_stamp_clear.png` | `atlas_common_ui_vfx` | `280×280` | `(0.5, 0.5)` | 通关结算页斜盖红色手绘「超级整理师 · 整理完成」圆形印章 |
| `UI_26` | `ui_illust_fail_box.png` | `atlas_common_ui_vfx` | `260×220` | `(0.5, 0.5)` | 满槽失败与复活挽留弹窗内“塞满杂物打不开的委屈纸箱”Q 版插画 |
| `UI_27` | `ui_box_fill_pill.png` | `atlas_common_ui_vfx` | `124×46` | `(0.5, 0.5)` | 敞口收纳箱左上角珊瑚橙「装满」快捷胶囊底牌（右侧含白色小摄像机图标） |
| `UI_28` | `ui_slot_cell_locked.png` | `atlas_common_ui_vfx` | `120×120` | `(0.5, 0.5)` | 7 格暂存栏右侧深炭棕待解锁槽位底框（中央含浅米灰摄像机图标） |
| `UI_29` | `ui_btn_prop_circle_silver.png` | `atlas_common_ui_vfx` | `138×138` | `(0.5, 0.5)` | 底部第 2 枚清扫道具银灰蓝高光圆形底座（含 `#4A3525` 粗描边） |
| `UI_30` | `ui_icon_unlock_slot.png` | `atlas_common_ui_vfx` | `96×96` | `(0.5, 0.5)` | 底部第 1 枚道具「解锁暂存格」图标（微倾暖黄方框 + 橙色挂锁） |
| `UI_31` | `ui_icon_broom.png` | `atlas_common_ui_vfx` | `96×96` | `(0.5, 0.5)` | 底部第 2 枚道具「清扫定位」图标（斜置卡通扫把与蓬松刷毛） |
| `UI_32` | `ui_icon_unlock_box.png` | `atlas_common_ui_vfx` | `96×96` | `(0.5, 0.5)` | 底部第 4 枚道具「解锁箱位」图标（白色敞口立体纸箱 + 橙黄色挂锁） |

---

## Part 2：VFX 粒子与新手引导手势贴图（12 张）

| 资产 ID | 文件名 | 所属图集 | 尺寸 (W×H) | 锚点 / 混合模式 | 用途与动画表现说明 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `VFX_01` | `fx_pick_check_green.png` | `atlas_common_ui_vfx` | `96×96` | `(0.5, 0.5)` / Normal | 点中表层匹配目标物品瞬间原地弹出的半透明翠绿色对勾 `✓` |
| `VFX_02` | `fx_pick_glow_ring.png` | `atlas_common_ui_vfx` | `128×128` | `(0.5, 0.5)` / Add | 点击拾取起飞瞬间的柔和白金扩散微光圈 |
| `VFX_03` | `fx_star_sparkle.png` | `atlas_common_ui_vfx` | `64×64` | `(0.5, 0.5)` / Add | 物品飞行拖尾及落入收纳箱瞬间的暖白四角星芒粒子 |
| `VFX_04` | `fx_confetti_pink.png` | `atlas_common_ui_vfx` | `32×32` | `(0.5, 0.5)` / Normal | 满箱清空爆点礼花纸屑（樱粉色） |
| `VFX_05` | `fx_confetti_yellow.png` | `atlas_common_ui_vfx` | `32×32` | `(0.5, 0.5)` / Normal | 满箱清空爆点礼花纸屑（明黄色） |
| `VFX_06` | `fx_confetti_cyan.png` | `atlas_common_ui_vfx` | `32×32` | `(0.5, 0.5)` / Normal | 满箱清空爆点礼花纸屑（青蓝色） |
| `VFX_07` | `fx_confetti_green.png` | `atlas_common_ui_vfx` | `32×32` | `(0.5, 0.5)` / Normal | 满箱清空爆点礼花纸屑（薄荷绿） |
| `VFX_08` | `fx_pack_puff.png` | `atlas_common_ui_vfx` | `96×96` | `(0.5, 0.5)` / Normal | 收纳箱合盖瞬间从箱口四角弹出的 Q 版小团白烟尘 |
| `VFX_09` | `fx_blocker_outline_pulse.png` | `atlas_common_ui_vfx` | `128×128` | `(0.5, 0.5)` / Add | 点击被压锁定物品时叠加在顶层阻挡物上的呼吸高亮柔光斑 |
| `VFX_10` | `fx_hint_spotlight.png` | `atlas_common_ui_vfx` | `256×256` | `(0.5, 0.5)` / Add | 使用「提示」道具聚焦目标物品时旋转呼吸的金色聚光圆环 |
| `VFX_11` | `fx_clean_wipe_beam.png` | `atlas_common_ui_vfx` | `256×1024` | `(0.5, 0.5)` / Add | 通关后由左上向右下扫过画面的斜向白金柔光擦除光带 |
| `VFX_12` | `fx_guide_hand.png` | `atlas_common_ui_vfx` | `128×128` | `(0.25, 0.15)` / Normal | 新手引导点击与双指缩放演示用圆润卡通小白手图标 |

---

## Part 3：6 大 iOS 原版经典场景 2.5D 斜 45° 轴测微缩底图（12 张）

> 全部场景底图统一采用斜 45° 等距轴测视角、低饱和暖色环境基调、独立 WebP 文件按关懒加载；`*_base` 严禁画死不可点击的散落小杂物。

| 资产 ID | 场景中文名 | 文件名 | 尺寸 (W×H) | 构图承载面与视觉说明 |
| :--- | :--- | :--- | :--- | :--- |
| `BG_01` | 顶楼阳台 | `bg_rooftop_balcony_base.webp` | `3200×2000` | 全幅无留白超宽全景 2.5D 轴测露台花园：赤陶与砂岩拼花地砖、锻铁护栏与绿植花箱、左侧奶油藤编地毯户外沙发、中央实木野餐桌椅、右侧木质吧台与龟背竹（台面净空） |
| `BG_02` | 顶楼阳台 | `bg_rooftop_balcony_clean.webp` | `3200×2000` | 通关整洁态：金色暖阳洒满锃亮拼花露台地砖，花箱盛开鲜花，野餐桌与藤编沙发焕然一新 |
| `BG_03` | 泳池边 | `bg_poolside_base.webp` | `3200×2000` | 全幅无留白超宽全景 2.5D 轴测度假泳池：左下澄澈绿松石水波泳池与白色池缘、中央暖柚木甲板木条与右侧珊瑚石砖、蓝白条纹躺椅、柚木边桌与条纹遮阳伞（净空） |
| `BG_04` | 泳池边 | `bg_poolside_clean.webp` | `3200×2000` | 通关整洁态：波光粼粼的澄澈池水与干爽发亮的柚木甲板，躺椅与遮阳伞整齐排列 |
| `BG_05` | 学校食堂 | `bg_school_canteen_base.webp` | `3200×2000` | 全幅无留白超宽全景 2.5D 轴测活力校园餐厅：暖色水磨石格纹地板、左右三排斜向天蓝色长餐桌配珊瑚橙连体座椅、中左靛蓝木质餐盘台隔板、斜射日光投影（净空） |
| `BG_06` | 学校食堂 | `bg_school_canteen_clean.webp` | `3200×2000` | 通关整洁态：天蓝桌面光洁反光、水磨石过道锃亮，暖阳斜照整洁餐厅 |
| `BG_07` | 电影院 | `bg_cinema_base.webp` | `3200×2000` | 全幅无留白超宽全景 2.5D 轴测复古巨幕影厅：深宝蓝星纹地毯、左右双侧暖琥珀阶梯地灯过道、成排酒红丝绒连排影院座椅与深木扶手、前景胡桃木阶台（净空） |
| `BG_08` | 电影院 | `bg_cinema_clean.webp` | `3200×2000` | 通关整洁态：酒红丝绒座椅崭新整齐，金色阶梯地灯柔和明亮，宝蓝地毯一尘不染 |
| `BG_09` | 办公区 | `bg_office_zone_base.webp` | `3200×2000` | 全幅无留白超宽全景 2.5D 轴测阳光创意工坊：石板蓝纹理地毯块配暖橡木通道、左右三组宽敞原木办公岛台与鼠尾草绿静音隔断、青灰滚轮转椅、矮柜与右侧茶歇木吧台（净空） |
| `BG_10` | 办公区 | `bg_office_zone_clean.webp` | `3200×2000` | 通关整洁态：阳光洒满原木办公岛台与整齐归位的转椅，清透治愈的整洁工作室 |
| `BG_11` | 温馨客厅 | `bg_living_room_base.webp` | `3200×2000` | 全幅无留白超宽全景 2.5D 轴测家庭客厅：深暖胡桃木人字拼木纹地板、中央森绿几何编织大地毯、左焦糖姜黄灯芯绒 L 沙发、中原木茶几与胡桃木电视柜、右飘窗长凳与鼠尾草绿餐边柜（净空） |
| `BG_12` | 温馨客厅 | `bg_living_room_clean.webp` | `3200×2000` | 通关整洁态：暖金色阳光光束斜照锃亮胡桃木地板、森绿地毯与原木茶几，尽显居家治愈质感 |

---

## Part 4：跨场景高频通用杂物品类贴图库（60 张，17 个通用收纳品类）

> 全部打包于常驻显存图集 `atlas_common_items`（`2048×2048` WebP），统一 `2.5~3px` `#4A3525` 深棕封闭外描边、**零自带外部阴影**、视觉重心居中。

| 资产 ID | 收纳箱中文品类 (`categoryId`) | 文件名 | 尺寸 (W×H) | 堆叠分级 | 安全旋转角 | 碰撞轮廓 | 视觉造型与多变体绘制说明 |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `ITEM_CMN_01` | 果皮 (`fruit_peel`) | `item_cmn_peel_banana.png` | `132×118` | `S` | `±180°` | 多边形 | 三瓣翻开的明黄色带褐色斑点香蕉皮 |
| `ITEM_CMN_02` | 果皮 (`fruit_peel`) | `item_cmn_peel_orange.png` | `116×108` | `S` | `±180°` | 圆形 | 瓣状卷曲的亮橙色带白色内瓤橘子皮 |
| `ITEM_CMN_03` | 果皮 (`fruit_peel`) | `item_cmn_peel_pineapple.png` | `138×134` | `S` | `±180°` | 多边形 | 切下来的鲜绿色放射叶簇带金黄底茬菠萝头 |
| `ITEM_CMN_04` | 废纸团 (`paper_wad`) | `item_cmn_wad_white.png` | `108×104` | `S` | `±180°` | 圆形 | 揉皱棱角分明的米白色废纸团 |
| `ITEM_CMN_05` | 废纸团 (`paper_wad`) | `item_cmn_wad_kraft.png` | `114×108` | `S` | `±180°` | 圆形 | 浅牛皮棕色揉皱快递填充废纸团 |
| `ITEM_CMN_06` | 废纸团 (`paper_wad`) | `item_cmn_wad_pink.png` | `104×102` | `S` | `±180°` | 圆形 | 淡粉色揉皱便签小纸团 |
| `ITEM_CMN_07` | 易拉罐 (`soda_can`) | `item_cmn_can_blue.png` | `124×162` | `M` | `±25°` | 胶囊 | 冰蓝色带柠檬切片图案立放易拉罐 |
| `ITEM_CMN_08` | 易拉罐 (`soda_can`) | `item_cmn_can_red.png` | `122×162` | `M` | `±25°` | 胶囊 | 经典正红带白色 COLA 字样立放可乐易拉罐 |
| `ITEM_CMN_09` | 易拉罐 (`soda_can`) | `item_cmn_can_purple.png` | `124×160` | `M` | `±25°` | 胶囊 | 香芋紫带葡萄印花立放气泡水易拉罐 |
| `ITEM_CMN_10` | 易拉罐 (`soda_can`) | `item_cmn_can_green_flat.png` | `164×112` | `M` | `±180°` | 胶囊 | 薄荷绿横卧滚落姿态苏打水易拉罐（露拉环底面） |
| `ITEM_CMN_11` | 啤酒瓶 (`beer_bottle`) | `item_cmn_beer_green_up.png` | `116×224` | `M` | `±20°` | 胶囊 | 半透明青绿色细颈立放空玻璃啤酒瓶 |
| `ITEM_CMN_12` | 啤酒瓶 (`beer_bottle`) | `item_cmn_beer_green_flat.png` | `228×116` | `M` | `±180°` | 胶囊 | 浅草绿横卧翻倒姿态空玻璃啤酒瓶 |
| `ITEM_CMN_13` | 啤酒瓶 (`beer_bottle`) | `item_cmn_beer_brown.png` | `118×224` | `M` | `±20°` | 胶囊 | 琥珀深棕色带米白标贴玻璃啤酒瓶 |
| `ITEM_CMN_14` | 薯片 (`chips`) | `item_cmn_chips_can_red.png` | `126×196` | `M` | `±20°` | 胶囊 | 大红色印有 CHIPS 与薯片图案的立放圆筒薯片 |
| `ITEM_CMN_15` | 薯片 (`chips`) | `item_cmn_chips_can_blue_spill.png` | `214×132` | `M` | `±180°` | 胶囊 | 亮蓝色侧倒筒装薯片，筒口滑出 3 片金黄薯片 |
| `ITEM_CMN_16` | 薯片 (`chips`) | `item_cmn_chips_can_green.png` | `126×192` | `M` | `±20°` | 胶囊 | 青柠绿色立放圆筒装青瓜味薯片 |
| `ITEM_CMN_17` | 薯片 (`chips`) | `item_cmn_chips_can_pink_spill.png` | `210×132` | `M` | `±180°` | 胶囊 | 玫粉色侧倒筒装薯片，筒口掉出塑料盖与 2 片薯片 |
| `ITEM_CMN_18` | 薯片 (`chips`) | `item_cmn_chips_bag_orange.png` | `186×198` | `M` | `±180°` | 矩形 | 鼓胀橘黄色印有 POTATO CHIPS 的铝箔袋装薯片 |
| `ITEM_CMN_19` | 薯片 (`chips`) | `item_cmn_chips_bag_yellow.png` | `182×194` | `M` | `±180°` | 矩形 | 鹅黄色印有玉米片图案的膨化零食袋 |
| `ITEM_CMN_20` | 纸巾 (`tissue`) | `item_cmn_tissue_blue.png` | `176×148` | `M` | `±25°` | 矩形 | 天蓝印花长方硬盒抽纸，顶部抽出一角白纸巾 |
| `ITEM_CMN_21` | 纸巾 (`tissue`) | `item_cmn_tissue_green.png` | `176×144` | `M` | `±25°` | 矩形 | 嫩绿色简约条纹盒装抽纸，顶部露白纸巾 |
| `ITEM_CMN_22` | 纸巾 (`tissue`) | `item_cmn_tissue_roll.png` | `164×138` | `M` | `±180°` | 胶囊 | 侧放散开一段纸尾的白色家用卷纸筒 |
| `ITEM_CMN_23` | 毛巾 (`towel`) | `item_cmn_towel_beige.png` | `196×178` | `M` | `±180°` | 多边形 | 暖米色带小花刺绣的折角揉皱小方巾 |
| `ITEM_CMN_24` | 毛巾 (`towel`) | `item_cmn_towel_pink.png` | `264×212` | `L` | `±180°` | 多边形 | 藕粉色摊开带褶皱的软质大块擦桌布/毛巾 |
| `ITEM_CMN_25` | 毛巾 (`towel`) | `item_cmn_towel_stripe.png` | `238×172` | `M` | `±180°` | 矩形 | 蓝白相间格纹半折叠洗脸长毛巾 |
| `ITEM_CMN_26` | 帽子 (`hat`) | `item_cmn_hat_cap_green.png` | `204×156` | `M` | `±180°` | 椭圆 | 豆绿色带白色小叶徽章的弯檐棒球帽 |
| `ITEM_CMN_27` | 帽子 (`hat`) | `item_cmn_hat_cap_orange.png` | `198×154` | `M` | `±180°` | 椭圆 | 浅杏橙色带小太阳图案的休闲鸭舌帽 |
| `ITEM_CMN_28` | 帽子 (`hat`) | `item_cmn_hat_beanie_blue.png` | `186×148` | `M` | `±180°` | 多边形 | 雾霾蓝色软塌褶皱布艺渔夫帽 |
| `ITEM_CMN_29` | 帽子 (`hat`) | `item_cmn_hat_straw.png` | `236×196` | `M` | `±180°` | 椭圆 | 暖驼色配橙色丝带的宽檐编织草帽 |
| `ITEM_CMN_30` | 钥匙 (`keys`) | `item_cmn_key_bunch.png` | `124×112` | `S` | `±180°` | 圆形 | 银圈串联两把黄铜钥匙加红色铭牌的钥匙串 |
| `ITEM_CMN_31` | 钥匙 (`keys`) | `item_cmn_key_car.png` | `134×98` | `S` | `±180°` | 胶囊 | 黑银配色带三个按钮的折叠汽车遥控钥匙 |
| `ITEM_CMN_32` | 钥匙 (`keys`) | `item_cmn_key_single.png` | `128×96` | `S` | `±180°` | 胶囊 | 复古扁头造型单独一把银灰色门钥匙 |
| `ITEM_CMN_33` | 拖鞋 (`slippers`) | `item_cmn_slipper_green.png` | `218×148` | `M` | `±180°` | 胶囊 | 豆绿厚底一字扣居家踩屎感凉拖（成双微错位） |
| `ITEM_CMN_34` | 拖鞋 (`slippers`) | `item_cmn_slipper_flipflop.png` | `212×154` | `M` | `±180°` | 胶囊 | 米白底浅棕带经典沙滩人字拖（成双） |
| `ITEM_CMN_35` | 拖鞋 (`slippers`) | `item_cmn_slipper_pink.png` | `208×144` | `M` | `±180°` | 胶囊 | 樱花粉防滑浴室软底拖鞋（成双） |
| `ITEM_CMN_36` | 拖鞋 (`slippers`) | `item_cmn_slipper_crocs.png` | `210×146` | `M` | `±180°` | 胶囊 | 鹅黄色带圆孔鞋面的包头洞洞拖鞋 |
| `ITEM_CMN_37` | 杯子 (`cup`) | `item_cmn_cup_grid_mug.png` | `146×142` | `M` | `±20°` | 圆形 | 浅蓝手绘格纹陶瓷带柄马克杯 |
| `ITEM_CMN_38` | 杯子 (`cup`) | `item_cmn_cup_red_flower.png` | `144×138` | `M` | `±20°` | 圆形 | 枣红色印小白花的复古圆肚搪瓷杯 |
| `ITEM_CMN_39` | 杯子 (`cup`) | `item_cmn_cup_paper_star.png` | `124×148` | `S` | `±20°` | 胶囊 | 黑底印金色五角星的一次性外带纸杯 |
| `ITEM_CMN_40` | 杯子 (`cup`) | `item_cmn_cup_penguin.png` | `126×146` | `S` | `±20°` | 胶囊 | 冰蓝色印小企鹅图案的可爱纸杯 |
| `ITEM_CMN_41` | 手机 (`phone`) | `item_cmn_phone_black.png` | `142×124` | `S` | `±180°` | 矩形 | 斜角平放的深灰息屏窄边框智能手机 |
| `ITEM_CMN_42` | 手机 (`phone`) | `item_cmn_phone_pink.png` | `144×126` | `S` | `±180°` | 矩形 | 背面朝上露双摄镜头的樱花粉硅胶壳手机 |
| `ITEM_CMN_43` | 手机 (`phone`) | `item_cmn_phone_lit.png` | `142×124` | `S` | `±180°` | 矩形 | 亮起浅蓝气泡消息界面的全面屏手机 |
| `ITEM_CMN_44` | 眼镜 (`glasses`) | `item_cmn_glasses_black.png` | `164×108` | `S` | `±180°` | 胶囊 | 展开镜腿的黑色圆润方框日常近视眼镜 |
| `ITEM_CMN_45` | 眼镜 (`glasses`) | `item_cmn_glasses_gold.png` | `162×106` | `S` | `±180°` | 胶囊 | 细金丝正圆镜框配淡蓝镜片复古眼镜 |
| `ITEM_CMN_46` | 眼镜 (`glasses`) | `item_cmn_glasses_blue_sun.png` | `168×110` | `S` | `±180°` | 胶囊 | 天蓝粗镜框茶色镜片日常休闲太阳镜 |
| `ITEM_CMN_47` | 书籍杂志 (`magazine`) | `item_cmn_book_open_plant.png` | `328×248` | `L` | `±180°` | 矩形 | 双页摊开印有盆栽插图与英文排版的大型植物图鉴 |
| `ITEM_CMN_48` | 书籍杂志 (`magazine`) | `item_cmn_mag_travel.png` | `278×234` | `L` | `±180°` | 矩形 | 深蓝封底印有菠萝与 Travel 大字的彩色旅行杂志 |
| `ITEM_CMN_49` | 书籍杂志 (`magazine`) | `item_cmn_book_green.png` | `216×178` | `M` | `±180°` | 矩形 | 橄榄绿合拢状态的厚实硬壳精装书 |
| `ITEM_CMN_50` | 书籍杂志 (`magazine`) | `item_cmn_notebook_spiral.png` | `196×172` | `M` | `±180°` | 矩形 | 米黄封面带白色线圈与便签条的随身笔记本 |
| `ITEM_CMN_51` | 水果 (`fruit`) | `item_cmn_fruit_apple_red.png` | `118×122` | `S` | `±25°` | 圆形 | 红润带一片小绿叶的红富士苹果 |
| `ITEM_CMN_52` | 水果 (`fruit`) | `item_cmn_fruit_apple_green.png` | `116×120` | `S` | `±25°` | 圆形 | 翠绿脆嫩带短果蒂的青苹果 |
| `ITEM_CMN_53` | 水果 (`fruit`) | `item_cmn_fruit_orange.png` | `116×116` | `S` | `±180°` | 圆形 | 饱满圆润亮橙色甜橙 |
| `ITEM_CMN_54` | 水果 (`fruit`) | `item_cmn_fruit_pitaya.png` | `146×158` | `M` | `±180°` | 椭圆 | 玫红表皮带翠绿尖鳞片的火龙果 |
| `ITEM_CMN_55` | 包袋 (`bag`) | `item_cmn_bag_tote_dark.png` | `258×242` | `L` | `±20°` | 矩形 | 墨绿色挺括方型皮质女士双提手包 |
| `ITEM_CMN_56` | 包袋 (`bag`) | `item_cmn_bag_backpack.png` | `276×262` | `L` | `±25°` | 矩形 | 藏青色带前拉链袋的休闲帆布双肩包 |
| `ITEM_CMN_57` | 包袋 (`bag`) | `item_cmn_bag_canvas_cherry.png` | `254×248` | `L` | `±20°` | 矩形 | 奶油黄印红色樱桃图案的日系帆布托特包 |
| `ITEM_CMN_58` | 包袋 (`bag`) | `item_cmn_bag_paper_kraft.png` | `222×218` | `M` | `±25°` | 矩形 | 皱褶口折起的牛皮纸外卖手拎袋 |
| `ITEM_CMN_59` | 袜子 (`socks`) | `item_cmn_sock_green_stripe.png` | `172×148` | `M` | `±180°` | 多边形 | 奶白配豆绿双条纹的宽松运动中筒袜 |
| `ITEM_CMN_60` | 袜子 (`socks`) | `item_cmn_sock_blue_dot.png` | `164×142` | `M` | `±180°` | 多边形 | 天蓝色印小白波点的居家棉质短袜 |

---

## Part 5：6 大场景专属特色品类贴图库（120 张，每场景精确 20 张）

### 5.1 顶楼阳台专属（`atlas_scene_rooftop_balcony`，20 张）

| 资产 ID | 收纳箱中文品类 (`categoryId`) | 文件名 | 尺寸 (W×H) | 堆叠分级 | 安全旋转角 | 碰撞轮廓 | 视觉造型与多变体绘制说明 |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `ITEM_RB_01` | 手套 (`gloves`) | `item_rb_glove_orange.png` | `216×168` | `M` | `±180°` | 多边形 | 暖橙色成双微叠的家务防滑橡胶手套 |
| `ITEM_RB_02` | 手套 (`gloves`) | `item_rb_glove_blue.png` | `212×164` | `M` | `±180°` | 多边形 | 雾霾灰蓝成双园艺棉质劳保手套 |
| `ITEM_RB_03` | 手套 (`gloves`) | `item_rb_glove_yellow.png` | `210×162` | `M` | `±180°` | 多边形 | 柠檬明黄色带袖口波浪边的清洁手套 |
| `ITEM_RB_04` | 衣架 (`hanger`) | `item_rb_hanger_wood.png` | `248×148` | `M` | `±180°` | 多边形 | 焦糖棕色带金属弯钩的实木三角衣架 |
| `ITEM_RB_05` | 衣架 (`hanger`) | `item_rb_hanger_black.png` | `238×142` | `M` | `±180°` | 多边形 | 炭黑色细轮廓浸塑防滑晾衣架 |
| `ITEM_RB_06` | 衣架 (`hanger`) | `item_rb_hanger_clip.png` | `242×152` | `M` | `±180°` | 多边形 | 棕木横杆下挂两枚金属夹子的裤架 |
| `ITEM_RB_07` | 球类 (`sports_ball`) | `item_rb_ball_soccer.png` | `188×188` | `M` | `±180°` | 圆形 | 经典黑白五边形拼接充气足球 |
| `ITEM_RB_08` | 球类 (`sports_ball`) | `item_rb_ball_basketball.png` | `196×196` | `M` | `±180°` | 圆形 | 亮橙色带黑色弧线纹路的标准篮球 |
| `ITEM_RB_09` | 球类 (`sports_ball`) | `item_rb_ball_volleyball.png` | `184×184` | `M` | `±180°` | 圆形 | 蓝黄白三色曲线拼接室内排球 |
| `ITEM_RB_10` | 球拍 (`racket`) | `item_rb_racket_tennis.png` | `312×164` | `L` | `±180°` | 胶囊 | 蓝灰拍框配细网纹与缠手胶长柄网球拍 |
| `ITEM_RB_11` | 球拍 (`racket`) | `item_rb_racket_badminton.png` | `308×148` | `L` | `±180°` | 胶囊 | 鹅黄细杆椭圆拍面轻量羽毛球拍 |
| `ITEM_RB_12` | 球拍 (`racket`) | `item_rb_racket_pingpong.png` | `188×146` | `M` | `±180°` | 椭圆 | 红胶面原木短手柄乒乓球拍 |
| `ITEM_RB_13` | 毛绒玩偶 (`plush_toy`) | `item_rb_plush_rabbit_sit.png` | `218×196` | `M` | `±180°` | 多边形 | 纯白圆眼长耳朵坐姿毛绒小白兔 |
| `ITEM_RB_14` | 毛绒玩偶 (`plush_toy`) | `item_rb_plush_rabbit_lie.png` | `232×182` | `M` | `±180°` | 多边形 | 四肢舒展趴姿粉耳毛绒兔子玩偶 |
| `ITEM_RB_15` | 毛绒玩偶 (`plush_toy`) | `item_rb_plush_bear.png` | `224×204` | `M` | `±180°` | 多边形 | 暖焦糖色微笑圆耳毛绒泰迪小熊 |
| `ITEM_RB_16` | 鞋子 (`shoes`) | `item_rb_shoe_heel_black.png` | `228×172` | `M` | `±180°` | 多边形 | 炭黑色尖头细跟高跟鞋（成双交错） |
| `ITEM_RB_17` | 鞋子 (`shoes`) | `item_rb_shoe_flat_green.png` | `224×168` | `M` | `±180°` | 多边形 | 豆绿色蝴蝶结浅口平底单鞋（成双） |
| `ITEM_RB_18` | 鞋子 (`shoes`) | `item_rb_shoe_loafer.png` | `234×178` | `M` | `±180°` | 多边形 | 深灰蓝厚底复古英伦乐福皮鞋（成双） |
| `ITEM_RB_19` | 健身器材 (`fitness`) | `item_rb_dumbbell.png` | `264×168` | `L` | `±180°` | 胶囊 | 炭黑六角包胶双片负重健身哑铃 |
| `ITEM_RB_20` | 健身器材 (`fitness`) | `item_rb_handgrip.png` | `144×132` | `S` | `±180°` | 多边形 | 蓝黑配色 A 字弹簧腕力握力器 |

### 5.2 泳池边专属（`atlas_scene_poolside`，20 张）

| 资产 ID | 收纳箱中文品类 (`categoryId`) | 文件名 | 尺寸 (W×H) | 堆叠分级 | 安全旋转角 | 碰撞轮廓 | 视觉造型与多变体绘制说明 |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `ITEM_PL_01` | 泳圈 (`swim_ring`) | `item_pl_ring_green.png` | `286×248` | `L` | `±180°` | 椭圆 | 翠绿与米白宽条纹充气大泳圈 |
| `ITEM_PL_02` | 泳圈 (`swim_ring`) | `item_pl_ring_red.png` | `284×246` | `L` | `±180°` | 椭圆 | 经典珊瑚红与奶白救生圈条纹泳圈 |
| `ITEM_PL_03` | 泳圈 (`swim_ring`) | `item_pl_ring_watermelon.png` | `292×256` | `L` | `±180°` | 椭圆 | 绿皮红瓤点缀黑籽的夏季西瓜造型大泳圈 |
| `ITEM_PL_04` | 泳圈 (`swim_ring`) | `item_pl_ring_flower.png` | `298×262` | `L` | `±180°` | 圆形 | 樱花粉六瓣太阳花瓣造型充气泳圈 |
| `ITEM_PL_05` | 泳裙 (`swim_skirt`) | `item_pl_skirt_purple.png` | `258×208` | `L` | `±180°` | 多边形 | 香芋紫双层荷叶边配细蝴蝶结腰带泳裙 |
| `ITEM_PL_06` | 泳裙 (`swim_skirt`) | `item_pl_skirt_pink.png` | `244×198` | `M` | `±180°` | 多边形 | 蜜桃粉百褶裙摆泳裙（平铺微皱） |
| `ITEM_PL_07` | 泳裙 (`swim_skirt`) | `item_pl_skirt_yellow.png` | `262×228` | `L` | `±180°` | 多边形 | 鹅黄小白花碎花连体短裙泳衣 |
| `ITEM_PL_08` | 泳裤 (`swim_trunks`) | `item_pl_trunks_blue.png` | `228×188` | `M` | `±180°` | 多边形 | 天蓝色印白云浪花与白抽绳的男士沙滩泳裤 |
| `ITEM_PL_09` | 泳裤 (`swim_trunks`) | `item_pl_trunks_orange.png` | `224×184` | `M` | `±180°` | 多边形 | 活力橘白双条纹平角冲浪泳裤 |
| `ITEM_PL_10` | 发夹 (`hair_clip`) | `item_pl_clip_claw_blue.png` | `146×128` | `S` | `±180°` | 多边形 | 冰透天蓝色半圆齿状亚克力鲨鱼抓夹 |
| `ITEM_PL_11` | 发夹 (`hair_clip`) | `item_pl_clip_bow_pink.png` | `148×118` | `S` | `±180°` | 胶囊 | 樱花粉大蝴蝶结配细发箍头饰 |
| `ITEM_PL_12` | 发夹 (`hair_clip`) | `item_pl_clip_bow_purple.png` | `152×122` | `S` | `±180°` | 胶囊 | 丁香紫立体丝带蝴蝶结宽边发夹 |
| `ITEM_PL_13` | 发夹 (`hair_clip`) | `item_pl_clip_ribbon_blue.png` | `142×112` | `S` | `±180°` | 胶囊 | 浅水蓝双层飘带甜美侧边发夹 |
| `ITEM_PL_14` | 水枪 (`water_gun`) | `item_pl_gun_blue_large.png` | `288×182` | `L` | `±180°` | 多边形 | 蓝白撞色配橙色扳机储水箱的大型电动水枪 |
| `ITEM_PL_15` | 水枪 (`water_gun`) | `item_pl_gun_green.png` | `218×152` | `M` | `±180°` | 多边形 | 草绿配亮橙枪口的紧凑泵压水枪 |
| `ITEM_PL_16` | 水枪 (`water_gun`) | `item_pl_gun_mini_pink.png` | `156×124` | `S` | `±180°` | 多边形 | 粉蓝双拼便携口袋迷你滋水枪 |
| `ITEM_PL_17` | 沙滩球 (`beach_ball`) | `item_pl_ball_star.png` | `208×208` | `M` | `±180°` | 圆形 | 乳白半透印五彩小星星的充气沙滩球 |
| `ITEM_PL_18` | 沙滩球 (`beach_ball`) | `item_pl_ball_rainbow.png` | `196×196` | `M` | `±180°` | 圆形 | 红黄蓝绿经典六瓣拼色充气沙滩球 |
| `ITEM_PL_19` | 泳镜 (`swim_goggles`) | `item_pl_goggles_black.png` | `168×116` | `S` | `±180°` | 胶囊 | 黑框深蓝镜片流线型成人竞速泳镜 |
| `ITEM_PL_20` | 泳镜 (`swim_goggles`) | `item_pl_goggles_purple.png` | `164×122` | `S` | `±180°` | 胶囊 | 薰衣草紫带小花与兔耳装饰的可爱泳镜 |

### 5.3 学校食堂专属（`atlas_scene_school_canteen`，20 张）

| 资产 ID | 收纳箱中文品类 (`categoryId`) | 文件名 | 尺寸 (W×H) | 堆叠分级 | 安全旋转角 | 碰撞轮廓 | 视觉造型与多变体绘制说明 |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `ITEM_CT_01` | 餐具 (`tableware`) | `item_ct_tray_steel.png` | `304×218` | `L` | `±180°` | 矩形 | 银灰色拉丝质感食堂不锈钢四格快餐盘 |
| `ITEM_CT_02` | 餐具 (`tableware`) | `item_ct_tray_beige.png` | `298×214` | `L` | `±180°` | 矩形 | 暖米色小麦秸秆材质五格分餐托盘 |
| `ITEM_CT_03` | 餐具 (`tableware`) | `item_ct_bowl_blue.png` | `176×146` | `M` | `±20°` | 椭圆 | 白底蓝花青花瓷纹食堂中式汤碗 |
| `ITEM_CT_04` | 餐具 (`tableware`) | `item_ct_chopsticks.png` | `198×96` | `S` | `±180°` | 胶囊 | 暖棕色成双并列摆放的原木竹筷 |
| `ITEM_CT_05` | 餐具 (`tableware`) | `item_ct_lunchbox.png` | `234×186` | `M` | `±25°` | 矩形 | 开盖装有白米饭与肉丸配菜的双格便当盒 |
| `ITEM_CT_06` | 餐具 (`tableware`) | `item_ct_thermos_pink.png` | `146×214` | `M` | `±20°` | 胶囊 | 樱花粉印桃花枝图案的提手学生保温杯 |
| `ITEM_CT_07` | 餐具 (`tableware`) | `item_ct_flask_grey.png` | `188×156` | `M` | `±180°` | 胶囊 | 深灰配黑提手的宽口便携焖烧壶 |
| `ITEM_CT_08` | 蔬菜 (`vegetable`) | `item_ct_veg_pumpkin.png` | `172×164` | `M` | `±20°` | 圆形 | 橙黄带清晰瓜棱与弯蒂的圆润小南瓜 |
| `ITEM_CT_09` | 蔬菜 (`vegetable`) | `item_ct_veg_eggplant.png` | `192×122` | `M` | `±180°` | 胶囊 | 亮紫色带绿萼弯弧形态的长紫茄子 |
| `ITEM_CT_10` | 蔬菜 (`vegetable`) | `item_ct_veg_cabbage.png` | `198×172` | `M` | `±180°` | 椭圆 | 翠绿叶脉配嫩白菜帮的整颗大白菜 |
| `ITEM_CT_11` | 蔬菜 (`vegetable`) | `item_ct_veg_carrot.png` | `168×104` | `S` | `±180°` | 胶囊 | 橘红色带翠绿嫩叶穗的新鲜胡萝卜 |
| `ITEM_CT_12` | 蔬菜 (`vegetable`) | `item_ct_veg_broccoli.png` | `124×118` | `S` | `±180°` | 圆形 | 蓬松深绿花球带粗嫩茎的西兰花朵 |
| `ITEM_CT_13` | 蔬菜 (`vegetable`) | `item_ct_veg_garlic.png` | `132×126` | `S` | `±25°` | 圆形 | 紫白相间带尖芽瓣纹的圆胖紫皮大蒜 |
| `ITEM_CT_14` | 校服外套 (`uniform`) | `item_ct_uniform_drape.png` | `324×286` | `L` | `±25°` | 多边形 | 红白藏青拼色拉链运动校服披挂半展态 |
| `ITEM_CT_15` | 校服外套 (`uniform`) | `item_ct_uniform_fold.png` | `292×248` | `L` | `±180°` | 多边形 | 藏青红条纹运动校服随意团叠摆放态 |
| `ITEM_CT_16` | 调味品 (`condiment`) | `item_ct_soy_sauce.png` | `112×154` | `S` | `±20°` | 胶囊 | 红盖棕液贴白色「酱油」标签的餐桌小瓶 |
| `ITEM_CT_17` | 调味品 (`condiment`) | `item_ct_salt_shaker.png` | `102×134` | `S` | `±20°` | 胶囊 | 银孔圆盖装满白盐的透明玻璃椒盐瓶 |
| `ITEM_CT_18` | 调味品 (`condiment`) | `item_ct_chili_jar.png` | `118×138` | `S` | `±20°` | 矩形 | 红盖满装红油辣子的食堂调味小方罐 |
| `ITEM_CT_19` | 大果蔬 (`big_fruit`) | `item_ct_watermelon.png` | `248×238` | `L` | `±180°` | 圆形 | 翠绿底深绿锯齿纹圆滚滚整颗大西瓜 |
| `ITEM_CT_20` | 大果蔬 (`big_fruit`) | `item_ct_durian.png` | `244×242` | `L` | `±25°` | 椭圆 | 黄绿渐变满身钝三角尖刺的整颗榴莲 |

### 5.4 电影院专属（`atlas_scene_cinema`，20 张）

| 资产 ID | 收纳箱中文品类 (`categoryId`) | 文件名 | 尺寸 (W×H) | 堆叠分级 | 安全旋转角 | 碰撞轮廓 | 视觉造型与多变体绘制说明 |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `ITEM_CN_01` | 爆米花 (`popcorn`) | `item_cn_popcorn_red_up.png` | `188×224` | `M` | `±20°` | 矩形 | 经典红白竖条纹印 POPCORN 的满冒顶立放爆米花桶 |
| `ITEM_CN_02` | 爆米花 (`popcorn`) | `item_cn_popcorn_yellow_spill.png` | `238×178` | `M` | `±180°` | 多边形 | 黄白条纹倾倒翻滚态爆米花桶，桶口撒出一片金黄玉米花 |
| `ITEM_CN_03` | 爆米花 (`popcorn`) | `item_cn_popcorn_blue_box.png` | `196×214` | `M` | `±180°` | 矩形 | 蓝白条纹斜放方形大号纸盒装爆米花 |
| `ITEM_CN_04` | 爆米花 (`popcorn`) | `item_cn_popcorn_cup_yellow.png` | `172×208` | `M` | `±20°` | 矩形 | 暖黄色印红色字样的满杯纸桶爆米花 |
| `ITEM_CN_05` | 3D眼镜 (`glasses_3d`) | `item_cn_3d_redblue.png` | `172×112` | `S` | `±180°` | 胶囊 | 白色纸框左红右蓝镜片复古 3D 眼镜 |
| `ITEM_CN_06` | 3D眼镜 (`glasses_3d`) | `item_cn_3d_black.png` | `176×114` | `S` | `±180°` | 胶囊 | 哑光黑宽镜腿偏光影院 IMAX 3D 眼镜 |
| `ITEM_CN_07` | 3D眼镜 (`glasses_3d`) | `item_cn_3d_burgundy.png` | `174×112` | `S` | `±180°` | 胶囊 | 酒红色粗框深灰偏光影院观影眼镜 |
| `ITEM_CN_08` | 电影海报 (`movie_poster`) | `item_cn_poster_hero.png` | `264×318` | `L` | `±25°` | 矩形 | 夕阳剪影披风英雄印 MOVIE 大字的硬卡纸电影海报 |
| `ITEM_CN_09` | 电影海报 (`movie_poster`) | `item_cn_poster_romance.png` | `274×256` | `L` | `±180°` | 矩形 | 粉紫晚霞情侣侧影的方型浪漫大片宣传画 |
| `ITEM_CN_10` | 电影海报 (`movie_poster`) | `item_cn_poster_legend.png` | `268×284` | `L` | `±180°` | 矩形 | 蓝绿科幻风景印 LEGEND 标题的折页宣传海报 |
| `ITEM_CN_11` | 电影票 (`movie_ticket`) | `item_cn_ticket_green.png` | `134×104` | `S` | `±180°` | 矩形 | 白底翠绿边印黑色二维码与座号的热敏纸电影票 |
| `ITEM_CN_12` | 电影票 (`movie_ticket`) | `item_cn_ticket_gold.png` | `136×104` | `S` | `±180°` | 矩形 | 暖金边印 VIP 徽标与条形码的首映纪念票根 |
| `ITEM_CN_13` | 雨伞 (`umbrella`) | `item_cn_umbrella_pink.png` | `238×116` | `M` | `±180°` | 胶囊 | 樱花粉捆扎完好带挂绳的三折晴雨伞 |
| `ITEM_CN_14` | 雨伞 (`umbrella`) | `item_cn_umbrella_purple.png` | `236×114` | `M` | `±180°` | 胶囊 | 淡紫罗兰色扁手柄便携折叠遮阳伞 |
| `ITEM_CN_15` | 雨伞 (`umbrella`) | `item_cn_umbrella_mint.png` | `238×116` | `M` | `±180°` | 胶囊 | 薄荷绿带圆扣绑带的防风折叠雨伞 |
| `ITEM_CN_16` | 影院小食 (`cinema_snack`) | `item_cn_snack_coffee.png` | `124×154` | `S` | `±20°` | 胶囊 | 白杯配焦糖色隔热杯套与防漏盖的影院热美式杯 |
| `ITEM_CN_17` | 影院小食 (`cinema_snack`) | `item_cn_snack_fries.png` | `156×182` | `M` | `±20°` | 矩形 | 经典红色纸盒满插金黄酥脆炸薯条 |
| `ITEM_CN_18` | 影院小食 (`cinema_snack`) | `item_cn_snack_hotdog.png` | `214×126` | `M` | `±180°` | 胶囊 | 纸托盛放挤有黄芥末与番茄酱波浪线的烤肠热狗 |
| `ITEM_CN_19` | 影院小食 (`cinema_snack`) | `item_cn_snack_glowstick.png` | `218×112` | `M` | `±180°` | 胶囊 | 星星顶造型发淡黄光的影院应援荧光棒 |
| `ITEM_CN_20` | 影院小食 (`cinema_snack`) | `item_cn_snack_fan.png` | `222×164` | `M` | `±180°` | 多边形 | 展开呈半圆印竹叶图案的场刊周边折扇 |

### 5.5 办公区专属（`atlas_scene_office_zone`，20 张）

| 资产 ID | 收纳箱中文品类 (`categoryId`) | 文件名 | 尺寸 (W×H) | 堆叠分级 | 安全旋转角 | 碰撞轮廓 | 视觉造型与多变体绘制说明 |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `ITEM_OF_01` | 电脑配件 (`pc_parts`) | `item_of_keyboard_mech.png` | `284×162` | `L` | `±180°` | 矩形 | 灰粉双拼键帽紧凑 87 键机械键盘 |
| `ITEM_OF_02` | 电脑配件 (`pc_parts`) | `item_of_keyboard_grey.png` | `298×166` | `L` | `±180°` | 矩形 | 深灰配白功能键的标准全尺寸办公键盘 |
| `ITEM_OF_03` | 电脑配件 (`pc_parts`) | `item_of_mouse_black.png` | `124×98` | `S` | `±180°` | 椭圆 | 炭黑带灰色滚轮的人体工学无线鼠标 |
| `ITEM_OF_04` | 电脑配件 (`pc_parts`) | `item_of_mouse_white.png` | `122×96` | `S` | `±180°` | 椭圆 | 纯白圆润流线对称静音办公鼠标 |
| `ITEM_OF_05` | 电脑配件 (`pc_parts`) | `item_of_mouse_green.png` | `124×98` | `S` | `±180°` | 椭圆 | 豆绿色配浅灰滚轮的可爱鹅卵石鼠标 |
| `ITEM_OF_06` | 电脑配件 (`pc_parts`) | `item_of_pen_tablet.png` | `328×234` | `L` | `±180°` | 矩形 | 深灰宽框带侧边快捷键的专业液晶数位手绘板 |
| `ITEM_OF_07` | 电脑配件 (`pc_parts`) | `item_of_monitor.png` | `312×278` | `L` | `±15°` | 矩形 | 银灰窄边框配稳固立柱底座的桌面液晶显示器 |
| `ITEM_OF_08` | 纸箱 (`cardboard_box`) | `item_of_box_long.png` | `358×208` | `L` | `±180°` | 多边形 | 暖棕瓦楞长条封胶大型快递纸箱（高战略压盖物） |
| `ITEM_OF_09` | 纸箱 (`cardboard_box`) | `item_of_box_cube.png` | `264×232` | `L` | `±25°` | 矩形 | 标准正方形顶面贴封条胶带的快递瓦楞箱 |
| `ITEM_OF_10` | 纸箱 (`cardboard_box`) | `item_of_box_file.png` | `238×178` | `M` | `±180°` | 矩形 | 浅牛皮色带白色手写标签条的扁平档案纸盒 |
| `ITEM_OF_11` | 办公设备 (`office_device`) | `item_of_printer_mint.png` | `274×224` | `L` | `±20°` | 矩形 | 奶白配薄荷绿面板吐出一张白纸的桌面喷墨打印机 |
| `ITEM_OF_12` | 办公设备 (`office_device`) | `item_of_printer_black.png` | `292×246` | `L` | `±20°` | 矩形 | 炭黑色多层进纸槽商用激光一体打印机 |
| `ITEM_OF_13` | 办公设备 (`office_device`) | `item_of_telephone_red.png` | `218×186` | `M` | `±25°` | 矩形 | 正红色带螺旋话筒线与白色数字键的办公座机 |
| `ITEM_OF_14` | 办公设备 (`office_device`) | `item_of_calculator.png` | `192×164` | `M` | `±180°` | 矩形 | 橙白复古配色带大显示屏的桌面财务计算器 |
| `ITEM_OF_15` | 公文包 (`briefcase`) | `item_of_briefcase_navy.png` | `268×238` | `L` | `±20°` | 矩形 | 藏青硬挺双皮扣顶提手商务公文包 |
| `ITEM_OF_16` | 公文包 (`briefcase`) | `item_of_briefcase_maroon.png` | `266×234` | `L` | `±20°` | 矩形 | 复古酒红皮革带黄铜锁扣的职场电脑包 |
| `ITEM_OF_17` | 圣诞树 (`xmas_tree`) | `item_of_xmas_pink.png` | `322×204` | `L` | `±180°` | 多边形 | 樱粉色点缀彩球、顶星与紫色底座蝴蝶结的横倒桌面圣诞树 |
| `ITEM_OF_18` | 圣诞树 (`xmas_tree`) | `item_of_xmas_green.png` | `228×236` | `M` | `±20°` | 多边形 | 松绿色挂金星与红彩球的迷你盆栽圣诞树 |
| `ITEM_OF_19` | 桌面文具 (`desk_stationery`) | `item_of_stapler.png` | `156×112` | `S` | `±180°` | 胶囊 | 炭黑哑光流线型办公室重型订书机 |
| `ITEM_OF_20` | 桌面文具 (`desk_stationery`) | `item_of_ashtray.png` | `142×118` | `S` | `±25°` | 矩形 | 铜棕色带四角凹槽的厚实方型金属烟灰缸 |

### 5.6 温馨客厅专属（`atlas_scene_living_room`，20 张）

| 资产 ID | 收纳箱中文品类 (`categoryId`) | 文件名 | 尺寸 (W×H) | 堆叠分级 | 安全旋转角 | 碰撞轮廓 | 视觉造型与多变体绘制说明 |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `ITEM_LR_01` | 抱枕 (`cushion`) | `item_lr_cushion_bear.png` | `268×248` | `L` | `±180°` | 矩形 | 浅天蓝底中央印可爱棕色小熊头像的蓬松方抱枕 |
| `ITEM_LR_02` | 抱枕 (`cushion`) | `item_lr_cushion_plaid.png` | `264×242` | `L` | `±180°` | 矩形 | 暖橙与奶油色交织格纹的布艺沙发靠枕 |
| `ITEM_LR_03` | 抱枕 (`cushion`) | `item_lr_cushion_round.png` | `256×242` | `L` | `±180°` | 圆形 | 奶白色中心纽扣绗缝褶皱圆形蒲团坐垫 |
| `ITEM_LR_04` | 数码影音 (`media_gear`) | `item_lr_remote_tv.png` | `168×104` | `S` | `±180°` | 胶囊 | 深灰带红色电源键与方向圆盘的长条电视遥控器 |
| `ITEM_LR_05` | 数码影音 (`media_gear`) | `item_lr_remote_ac.png` | `158×98` | `S` | `±180°` | 胶囊 | 纯白配浅绿液晶温度小屏的空调遥控器 |
| `ITEM_LR_06` | 数码影音 (`media_gear`) | `item_lr_gamepad_rb.png` | `212×148` | `M` | `±180°` | 胶囊 | 红蓝双拼手柄握把带双摇杆的掌机游戏手柄 |
| `ITEM_LR_07` | 数码影音 (`media_gear`) | `item_lr_gamepad_white.png` | `204×154` | `M` | `±180°` | 多边形 | 奶白配炭黑按键的圆润次世代无线游戏手柄 |
| `ITEM_LR_08` | 客厅绿植 (`houseplant`) | `item_lr_plant_succulent.png` | `144×148` | `S` | `±20°` | 圆形 | 红陶迷你小花盆栽种的肥厚莲座绿多肉 |
| `ITEM_LR_09` | 客厅绿植 (`houseplant`) | `item_lr_plant_monstera.png` | `188×224` | `M` | `±20°` | 多边形 | 奶白哑光瓷瓶斜插两片开背龟背竹大叶 |
| `ITEM_LR_10` | 客厅绿植 (`houseplant`) | `item_lr_plant_tulip.png` | `176×218` | `M` | `±20°` | 多边形 | 浅蓝透明玻璃花瓶插放三支嫩黄郁金香 |
| `ITEM_LR_11` | 家居软装 (`home_decor`) | `item_lr_blanket_knit.png` | `348×264` | `L` | `±180°` | 多边形 | 焦糖奶茶色带麻花针织纹理与流苏边的沙发盖毯 |
| `ITEM_LR_12` | 家居软装 (`home_decor`) | `item_lr_lamp_mushroom.png` | `184×212` | `M` | `±15°` | 多边形 | 奶油白圆伞罩配暖黄光晕的网红蘑菇桌面小台灯 |
| `ITEM_LR_13` | 家居软装 (`home_decor`) | `item_lr_photo_frame.png` | `196×178` | `M` | `±180°` | 矩形 | 浅橡木圆角边框装有海边日落插画的摆台相框 |
| `ITEM_LR_14` | 休闲桌游 (`board_game`) | `item_lr_rubik_cube.png` | `134×138` | `S` | `±25°` | 多边形 | 红蓝黄绿白错乱拧转状态的 2.5D 三阶魔方 |
| `ITEM_LR_15` | 休闲桌游 (`board_game`) | `item_lr_poker_box.png` | `138×124` | `S` | `±180°` | 矩形 | 复古红白红桃 A 封面的纸盒扑克牌（微露两张牌） |
| `ITEM_LR_16` | 休闲桌游 (`board_game`) | `item_lr_wood_train.png` | `218×148` | `M` | `±25°` | 胶囊 | 原木搭配红黄蓝几何积木块的桌面小火车玩具 |
| `ITEM_LR_17` | 休闲桌游 (`board_game`) | `item_lr_scented_candle.png` | `124×134` | `S` | `±20°` | 圆形 | 琥珀棕色圆玻璃杯装奶白香薰蜡烛（附贴纸） |
| `ITEM_LR_18` | 茶几零食 (`living_snack`) | `item_lr_cookie_tin.png` | `214×188` | `M` | `±180°` | 圆形 | 深海蓝圆铁盒盖印黄油曲奇饼干的经典铁盒 |
| `ITEM_LR_19` | 茶几零食 (`living_snack`) | `item_lr_chocolate_bar.png` | `146×112` | `S` | `±180°` | 矩形 | 撕开半截银色锡纸露出方块格的醇厚黑巧克力排 |
| `ITEM_LR_20` | 茶几零食 (`living_snack`) | `item_lr_nuts_jar.png` | `154×172` | `M` | `±20°` | 胶囊 | 红盖透明塑料罐装满扁桃仁与腰果的混合坚果罐 |
