# Super Organizer H5（《超级整理师》H5 复刻版）

本项目以 **移动端 Web / H5** 为目标平台，1:1 复刻并优化 iOS App Store 休闲益智收纳小游戏 **《超级整理师 - 找一找隐藏的物品》**，已完成 `M0 ~ M6` 全量交付与多轮真机体验优化（含 **236 张**正式 WebP 图集与 `3200×2000` 超宽全景 2.5D 轴测房间底图、PixiJS v8 低功耗按需渲染引擎、Beam-Search 防死局求解器、**6 章 36 关**递进挑战与可视化微调编辑器）。

- 🌐 **线上体验地址（Cloudflare Workers）**：https://super-organizer.cici.asia/

## 核心玩法与特色

- **超宽 `3200×2000` 全景 2.5D 微缩房间 + 精准等轴多边形自然堆叠**：覆盖 6 大经典场景（`温馨客厅`、`顶楼阳台`、`学校食堂`、`办公区`、`电影院`、`泳池边`），采用双阶段蓝噪铺面 + 3~4 层轻量局部微叠算法、`32×32` Alpha Bitmask 真实遮挡判定（`12%` 阈值）与同层等轴 `Y` 轴遮挡序。
- **6 章 36 关递进难度曲线（`Lv.1 ~ Lv.36`）**：由第 1 章 64 件 / 12 箱逐步递进至第 6 章传奇宗师 332 件 / 55 箱，引入 4 层微叠与跨品类穿插混排，全部 36 关均通过 Beam-Search `2 箱 + 5 槽` 无道具可解性自动化校验。
- **独立防遮挡操作区与移动端手感优化**：
  - 顶部 2 开 + 1 可解锁中文语义收纳箱（支持一键 `装满` 与满箱自动连消 `Combo`）+ 7 格横向暂存栏（默认开启满槽宽容态 `fullSlotGraceMode`）；
  - 底部独立暖色操作栏承载全景定位滑块（含 `◀ N` / `N ▶` 离屏目标提示）与 4 枚对称道具圆钮，与场景素材彻底零重叠；
  - 全局移动端防长按文本选中与菜单呼出、上下安全区垂直拖拽与 26px 宽容点击命中。
- **治愈系离线预渲染背景音乐 + 全场景 ASMR 整理音效**：
  - 内置 3 首原创循环轻音乐（《午后手账时光》《阳光微缩房间》《轻快收纳圆舞》），通过 `OfflineAudioContext` 一次性离线合成带 1.6s 混响尾折返的无缝立体声 PCM 循环，运行期仅占用单个 `AudioBufferSourceNode`，零下载体积膨胀、几乎零 CPU 功耗；
  - 全覆盖木质轻弹拾取、卡林巴递升装箱、纸箱封箱胶带「嘶啪」+ 连消和弦、扫把清扫、锁扣解锁、自动归箱滑音与胜利竖琴（自动压低 BGM 避让），首页顶栏、关内顶栏与设置弹窗均可一键开关。
- **移动端低功耗 0-FPS 按需渲染架构**：
  - 按实际容器宽度自适应原生视网膜分辨率（关闭 4× MSAA、启用 `low-power` WebGL），场景物品与接触阴影单批合批渲染；
  - 静止思考、首页选关、弹窗与切后台时自动停用渲染与 `Ticker.system` 降为 **0.0 FPS**，配合单场景显存回收与 `cleanBg` 懒加载，大幅降低长时间游玩发热量。
- **全 36 关真实玩家排行榜（Cloudflare D1 实时全服榜，零假数据）**：
  - 每一关（`Lv.1 ~ Lv.36`）均配备独立排行榜，仅收录真实玩家通关成绩，按星级优先、耗时更短、最高连消更高排序，支持自定义玩家昵称、36 关榜单快捷切换与通关后自动冲榜；
  - 首页关卡卡片、首页顶栏、关内设置与通关结算均提供一键看榜入口，在无后端静态预览或离线环境下自动平滑回退本地真实记录。
- **四层云存档与发版无损保留进度**：
  - 本地 `localStorage` + `IndexedDB` 镜像 + 首方长效 `Cookie` + Cloudflare D1 云存档（`/api/progress`）单调非破坏性合并，确保发版更新、清理缓存或飞行中切后台均不丢档；
  - 首页顶栏提供 `☁️ 云存档` 弹窗，展示专属 6 位同步码，支持在重装 PWA / 更换浏览器或设备后通过昵称或同步码一键找回进度，并内置 `version.json` 发版检测与保留进度安全刷新。
- **全关卡防误触重开保护**：
  - 关内设置、暂存栏满槽弹窗与首页未完成存档均将破坏性重开/放弃按钮物理隔离至危险区；
  - 触发重开、放弃或首页点击卡片覆盖未完成进度时，均弹出带实时进度摘要与 **800ms 防连点解锁倒计时** 的二次确认窗，杜绝误点清零整局进度。

## 快速启动与命令

```bash
# 1. 安装依赖
pnpm install

# 2. 启动本地 H5 开发服 (支持手机竖屏调试)
pnpm dev

# 3. 打开隐藏的内置可视化关卡堆叠微调器与防死局校验页
# 浏览器访问 http://127.0.0.1:5173/?editor=1

# 4. 运行全套 Vitest 单元测试与 36 关防死局求解器回归
pnpm test

# 5. 构建生产静态包 (dist/)
pnpm run build

# 6. 本地预览生产包
pnpm run preview
```

### 工具链脚本

```bash
pnpm run art:registry  # 编译注册表 -> src/data/asset-registry.json (236 项 / 54 品类)
pnpm run art:vector    # SVG + rsvg-convert 直出矢量 UI / VFX
pnpm run art:pack      # 切分九宫格、统一描边、打 8 套 WebP 图集与烘焙 32×32 Bitmask
pnpm run levels:gen    # 基于等轴热区多边形与 Beam-Search 求解器生成并校验全部 36 关及 docs/level-design.md
```

## 项目文档导航

- 📘 **[完整玩法与交互策划方案（v2.0）](./docs/gameplay-design.md)**
- 🎨 **[2.5D 微缩堆叠与移动端美术规范（v2.0）](./docs/art-requirements.md)**
- 🗂️ **[全量贴图枚举总表（Asset Manifest）](./docs/asset-manifest.md)**
- 🚀 **[完整研发推进路线图（M0 ~ M6）](./docs/development-roadmap.md)**
- 🗺️ **[6 章 36 关全量配置与求解器校验报告](./docs/level-design.md)**

## 仓库目录结构

```text
super-organizer/
├── docs/                           # 玩法、美术、贴图清单、研发路线图与 36 关设计报告
├── tools/
│   ├── art-pipeline/               # 注册表编译、矢量 UI/VFX 生成、九宫格抠图与 WebP 图集/Bitmask 打包
│   └── level-gen/                  # 等轴多边形蓝噪铺面 + 4 层微叠 + Beam-Search 防死局关卡生成器
├── public/assets/
│   ├── backgrounds/                # 12 张 3200×2000 WebP 2.5D 全景底图 (6 场景 × base/clean)
│   └── atlases/                    # 8 套 WebP 图集 + PixiJS Spritesheet JSON
├── src/
│   ├── core/                       # types, 32×32 Bitmask occlusion, GameSession, Beam-Search solver, StorageManager, LeaderboardService
│   ├── audio/                      # OfflineAudioContext 3 首治愈轻音乐合成器 + 全套 ASMR 整理音效与触觉震动
│   ├── render/                     # AssetLoader (单场景显存回收+懒加载) 与 PixiJS v8 0-FPS 按需渲染 GameStage
│   ├── ui/                         # 6 章 36 关手账选关、每关排行榜弹窗、防误触二次确认、Before/After 对比结算
│   ├── editor/                     # ?editor=1 可视化关卡堆叠微调与一键 Solver 校验
│   ├── data/                       # asset-registry.json, item-bitmasks.json, scene-hotspots.ts, levels/level_01~36.json
│   └── main.ts                     # 应用入口、防长按选中拦截与生命周期节能协调
├── worker/                         # Cloudflare Worker 后端（/api/leaderboard* + /api/progress* 云存档 + D1 持久化 + Static Assets）
├── tests/                          # Vitest 资源、遮挡、核心状态机、排行榜与 36 关防死局自动化回归测试
└── .github/workflows/deploy.yml    # GitHub Pages 自动化测试构建部署流
```

## 远程仓库

- **GitHub**：`https://github.com/GOD-OF-PPT/super-organizer.git`（默认分支 `main`）
