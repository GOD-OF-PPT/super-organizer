# 《超级整理师》H5 复刻版 — 完整游戏研发推进路线图（M0 ~ M6）

> **文档版本**：v1.0  
> **配套文档**：[玩法与交互策划方案](./gameplay-design.md) ｜ [2.5D 微缩堆叠美术规范](./art-requirements.md) ｜ [230 张全量贴图枚举总表](./asset-manifest.md)

---

## 1. 总体研发架构与技术栈选型

本项目采用**「单一数据源驱动（Single Source of Truth）+ 双轨并行流水线」**架构：将 `docs/asset-manifest.md` 编译为机器可读的 `src/data/asset-registry.json`，同时驱动 **AI 美术自动化生产管线**、**参数化关卡生成与防死局求解器** 以及 **PixiJS v8 运行时引擎**。

| 层次 | 选型方案 | 职责与选型理由 |
| :--- | :--- | :--- |
| **构建与语言** | `Vite 6 + TypeScript 5 + pnpm` | 毫秒级热更新、严格类型校验、原生支持开发态 `/editor` 按需挂载与生产包 Tree-Shaking |
| **核心渲染引擎** | `PixiJS v8`（WebGL2 / Canvas 回退） | 硬件加速渲染 `1800×2400` 2.5D 轴测微缩底图、百件物品多层叠压、动态接触阴影、双指缩放与敞口箱前后三明治落箱动效 |
| **外围 UI & 音效** | 轻量 HTML/CSS 弹窗层 + `Web Audio API` 程序化合成器 | 零框架冗余体积；手账章节选关、Before/After 滑动对比手柄与清脆木琴/竖琴多巴胺音效零延迟加载 |
| **美术自动化管线** | 内置 `image-generator` (Nano Banana) + `rsvg-convert` + `Python (Pillow/NumPy/SciPy)` | 35 张几何 UI/VFX 矢量直出；12 张 2.5D 底图与 3 张插画 UI 生成+同构编辑；180 张物品以 `20 × (3×3)` 九宫格白底合图生图，经内部白色保护漫水抠图、距离场统一 `#4A3525` 粗描边、自动打包 8 套 WebP 图集并离线烘焙 `32×32` Alpha Bitmask |
| **关卡生产与质保** | `TypeScript` 参数化堆叠生成器 + `Beam-Search` 防死局求解器 + `/editor` 可视化微调 + `Vitest` | 结合底图承载热区多边形、L/M/S 金字塔与安全旋转角自动堆叠生成，离线校验无道具可解性与峰值槽深，支持可视化拖拽精调 |

---

## 2. 完整仓库工程目录蓝图

```text
super-organizer/
├── docs/
│   ├── gameplay-design.md          # 玩法与交互策划方案 (v2.0)
│   ├── art-requirements.md         # 2.5D 微缩堆叠与移动端美术规范 (v2.0)
│   ├── asset-manifest.md           # 230 张全量贴图枚举总表
│   ├── development-roadmap.md      # 完整研发推进路线图 (M0 ~ M6)
│   └── level-design.md             # 首发 18 关全量配置与 Solver 校验报告
├── tools/
│   ├── art-pipeline/
│   │   ├── build_registry.py       # 解析 asset-manifest.md -> src/data/asset-registry.json
│   │   ├── gen_vector_ui_vfx.py    # 矢量 SVG + rsvg-convert 直出 35 张几何 UI/VFX
│   │   ├── process_and_pack.py     # 九宫格智能切分、白心保护抠图、统一 #4A3525 描边、打 8 套 WebP 图集与烘焙 32x32 Bitmask
│   │   ├── raw_overrides/          # 手动外部替换图热目录（覆盖同名资产即自动重跑后处理）
│   │   └── .cache/                 # 生图原始缓存与切图中间产物（已 gitignore）
│   └── level-gen/
│       └── generate_levels.ts      # 参数化热区堆叠生成 + Beam-Search 防死局校验 -> level_01~18.json & docs/level-design.md
├── public/
│   └── assets/
│       ├── backgrounds/            # 12 张 1800×2400 WebP 场景底图 (6 场景 × base/clean)
│       └── atlases/                # 8 套 WebP 图集 + PixiJS JSON Hash (ui_vfx, common_items, 6×scene)
├── src/
│   ├── core/
│   │   ├── types.ts                # 全局数据结构、SaveData、InLevelSnapshot、LevelStackingSpec
│   │   ├── occlusion.ts            # 32×32 Alpha Bitmask 空间遮挡判定与 depth 分级计算（纯 TS）
│   │   ├── session.ts              # 局内核心状态机：3/4 敞口箱出栈、FillingFull 锁、7 格暂存预占锁、Combo 连消与道具
│   │   ├── solver.ts               # Beam-Search 离线/浏览器端防死局求解校验器
│   │   └── storage.ts              # localStorage 持久化、每日免费额度刷新与单局实时快照恢复
│   ├── audio/
│   │   └── SoundManager.ts         # Web Audio API 程序化解压音效合成器与触觉震动封装
│   ├── render/
│   │   ├── AssetLoader.ts          # 图集按需懒加载、后台静默预载与旧场景显存 destroy 回收
│   │   └── GameStage.ts            # PixiJS v8 竖屏 1080×1920 舞台、四态手势、动态投影、三明治落箱与粒子 VFX
│   ├── ui/
│   │   └── Overlays.ts             # 主页手账选关、新手 5 步轻量引导、设置/复活弹窗与 Before/After 滑动对比结算
│   ├── editor/
│   │   └── LevelEditorOverlay.ts   # ?editor=1 可视化关卡微调、热区显示、实时 Solver 校验与 JSON 导出
│   ├── data/
│   │   ├── asset-registry.json     # 230 项贴图单一数据源
│   │   ├── item-bitmasks.json      # 180 项物品离线烘焙 32×32 Alpha Bitmask
│   │   ├── scene-hotspots.ts       # 6 大 2.5D 场景家具多边形承载热区
│   │   └── levels/                 # 首发 18 关定稿 JSON (level_01.json ~ level_18.json)
│   └── main.ts                     # 应用入口、视口安全区与全局生命周期协调
├── tests/                          # Vitest 单元测试与 18 关 Solver 回归测试
├── .github/workflows/deploy.yml    # GitHub Pages 自动化构建部署工作流
└── package.json
```

---

## 3. 七大里程碑推进步骤与量化验收标准（M0 ~ M6）

### M0：工程基建与单一数据源契约
- **目标**：搭建 `Vite + TypeScript + PixiJS v8 + Vitest` 工程骨架，锁定 `1080×1920` 移动端安全区自适应壳与 230 项资产注册表。
- **核心任务**：
  1. 配置 `package.json`、`tsconfig.json`、`vite.config.ts`、`index.html`（禁用网页默认缩放与下拉回弹）；
  2. 编写 `tools/art-pipeline/build_registry.py` 解析 `docs/asset-manifest.md` 输出 `src/data/asset-registry.json`；
  3. 预置缺失贴图自动矢量占位兜底逻辑，保证任意时刻工程均可零报错运行。
- **验收标准（DoD）**：`pnpm install && pnpm run build` 零报错；`asset-registry.json` 精确含 230 条记录且字段齐全。

### M1：AI 生图 + 矢量 UI + 自动抠图统一 `#4A3525` 描边与图集打包管线
- **目标**：全自动产出全部 **230 张正式贴图**、**8 套 WebP 图集**、**12 张 `1800×2400` 场景底图** 与 **180 项 `32×32` Alpha Bitmask**。
- **三路生产策略**：
  1. **35 张几何 UI 与 VFX**：`gen_vector_ui_vfx.py` 生成对称 SVG 并通过 `rsvg-convert` 光栅化输出，确保 9-Slice 九宫格与对称框沿绝对锐利；
  2. **3 张插画 UI + 12 张 2.5D 场景底图**：调用内置 `image-generator` 生成 `UI_01/25/26` 及 6 张纯净无散落杂物的 `*_base` 轴测房间图，再以 `*_base` 原图为参考进行同构图生图编辑生成像素级透视对齐的 6 张 `*_clean` 整洁底图；
  3. **180 张可拾取物品（`20 × 3×3` 九宫格合图）**：按主题编为 20 组（每组 9 件），调用 `image-generator` 生成纯白底无阴影九宫格合图；由 `process_and_pack.py` 执行**外边界漫水填充抠图（保留物品内部白色区域）→ 连通域九宫格聚类切分 → 腐蚀 `1px` 去白边 → `scipy.ndimage.distance_transform_edt` 统一合成 `2.8px` `#4A3525` 封闭外描边 → 居中定寸留 `2px` 安全边 → MaxRects/Shelf 自动打包 8 套 `≤ 2048×2048` WebP 图集（含 `padding=2, extrude=2`）并烘焙 `32×32` Bitmask**。
- **验收标准（DoD）**：12 张底图 + 8 套 WebP 图集 + 230 个 frame + 180 个非空 Bitmask 100% 齐全；首屏加载包体 `≤ 2.0 MB`；抽检切图无白边毛刺、无自带偏移黑影。

### M2：核心玩法引擎与单关垂直切片
- **目标**：实现纯 TS 逻辑核心（`occlusion.ts`、`session.ts`）与 PixiJS v8 舞台（`GameStage.ts`），1:1 复刻并优化 iOS 实机手感。
- **核心任务**：
  1. `32×32` Bitmask 空间遮挡计算（`≤ 12%` 解锁、`depth 0~3+` 四阶压暗 `[1.0, 0.86, 0.74, 0.64]`）；
  2. 2.5D 场景四态互斥手势（`< 8px` 轻点、边界阻尼拖拽、`1.0x~2.5x` 双指捏合与滚轮缩放、双击缩放）+ 动态接触投影（静置 `(+4,+5)px` → 起飞 `(+14,+18)px` → 进 HUD 消隐）；
  3. 顶部 3 敞口收纳箱（`open_back` / 沉降物品 / `open_front` 真实夹层落箱 + 中文品类标签 + 青色 `X/N` 跳字）+ `categoryId` 多变体匹配 + `FillingFull` 在途满箱锁 + `70ms` 自动连消 `Combo`；
  4. 顶部 7 格暂存栏（`In-Flight` 预占锁防第 8 格越界 + 同品类归拢 + `[品类名]` 白色尖角气泡 + `fullSlotGraceMode` 第 7 格宽容态）+ 左下角 `取出 / 提示 / +箱位` 道具。
- **验收标准（DoD）**：高频狂点无溢出/无假死；双指缩放平移流畅 60fps；全部核心状态机单元测试 100% 通过。

### M3：关卡生产工具链（热区 + 参数化堆叠 + 防死局 Solver + `/editor`）
- **目标**：建立零死局、高产量的关卡自动化生成与可视化精调工具链。
- **核心任务**：
  1. 为 6 张 2.5D 底图定义精确家具承载热区多边形（`src/data/scene-hotspots.ts`）；
  2. 实现束搜索防死局求解校验器 `src/core/solver.ts`（Beam Width `64~96`）；
  3. 实现参数化自动堆叠生成器 `tools/level-gen/generate_levels.ts`（严格数量守恒 + 多色/立卧变体混排 + `maxRotationDeg` 约束 + 不合格自动重采样）；
  4. 实现 `?editor=1` 可视化微调页（热区预览、拖拽位置、调旋转角与 `zIndex`、浏览器内一键运行 Solver 校验、导出 JSON）。
- **验收标准（DoD）**：单关生成 + Solver 校验 `< 2s` 完成；`/editor` 支持所见即所得微调与校验导出。

### M4：首发 18 关全量生成与难度曲线调优
- **目标**：生成覆盖 6 大场景 × 3 阶难度（初识篇 `Lv.1~6` / 进阶篇 `Lv.7~12` / 大师篇 `Lv.13~18`）的 18 个完整定稿关卡并沉淀 `docs/level-design.md`。
- **核心任务**：物品总量从 `20` 件平滑攀升至 `180+` 件，单箱容量覆盖 `4 ~ 7`，全量通过数量守恒、安全旋转角与无道具可解性（峰值槽深 `≤ 4/5/6`）回归校验。
- **验收标准（DoD）**：18 关全部通过 `tests/levels.test.ts` 全量求解回归，无孤儿件、无死局。

### M5：外围闭环、程序化治愈音效与单局实时快照存档
- **目标**：补齐完整商业化休闲小游戏闭环与治愈解压体验。
- **核心任务**：主页手账 6 大场景 18 关选关、Lv.1~2 轻量化 5 步新手引导、设置与复活弹窗、通关斜向扫光切换 `*_clean` 整洁底图 + `Before ◀│▶ After` 自由拖拽对比滑块、Web Audio API 程序化木琴/礼花/竖琴音效与安卓震动、`InLevelSnapshot` 单局毫秒级断点续玩。
- **验收标准（DoD）**：局内任意时刻刷新浏览器均可 100% 精确恢复残局；通关 Before/After 对比顺滑、音效无延迟。

### M6：性能压测、全量回归测试与线上 H5 部署
- **目标**：确保多机型竖屏视口、显存控制、首屏包体与交互零瑕疵，提供一键自动化部署工作流。
- **核心任务**：运行 Vitest 全量测试、`pnpm run build` 产物体积核验、配置 `.github/workflows/deploy.yml`、启动本地预览并在真实浏览器手机竖屏视口下完成全链路点击/通关/刷新续玩/编辑器端到端 QA。
- **验收标准（DoD）**：Vitest 全部通过、构建 0 警告报错、浏览器控制台 0 报错、所有核心场景实机截图核验通过。

---

## 4. 核心技术风险与前置规避预案

| 风险点 | 前置工程规避方案 |
| :--- | :--- |
| **AI 生图画风漂移、白边杂边或错切** | 采用「白底 3×3 九宫格合图 + 边界漫水填充（保护物体内部白色）+ 程序化距离场统一合成 `2.8px #4A3525` 描边 + 9 格覆盖率自动质检」，彻底屏蔽生图边缘差异 |
| **高频快速连点导致槽位越界或满箱溢出** | 引入双并发锁：`box.inFlightCount` 触发 `FillingFull` 锁 + `inFlightToBufferCount` 触发槽位预占锁，确保高速连点状态机绝对确定 |
| **切图自带偏移黑影导致旋转穿帮** | 严格禁止贴图自带阴影，全部由 PixiJS 引擎在场景层按统一左上 45° 光源动态渲染接触阴影，入槽/入箱平滑消隐 |
| **iOS Safari 显存崩溃与音频自动播放限制** | 切关显式 `destroy` 上一场景专属图集与底图纹理，DPR 限幅 `≤ 2.5`；Web Audio 在首次 `pointerdown` 自动 `resume()` |
| **切后台/刷新丢失整局进度** | 每次状态结算自动将轻量化 `InLevelSnapshot` 写入 `localStorage`，启动页一键无损恢复 |
