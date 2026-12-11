<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/hero-dark.svg">
    <img alt="Chandelier — light up Illustrator for AI agents" src="docs/assets/brand/hero-light.svg" width="100%">
  </picture>
</h1>

<p align="center">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-0F1B2D"></a>
  <a href="https://www.npmjs.com/package/chandelier-mcp"><img alt="npm" src="https://img.shields.io/npm/v/chandelier-mcp?color=0F1B2D"></a>
  <img alt="macOS and Windows" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-0F1B2D">
  <img alt="Adobe Illustrator 2025+" src="https://img.shields.io/badge/Illustrator-2025%2B-0F1B2D">
  <img alt="MCP server" src="https://img.shields.io/badge/MCP-server-0F1B2D">
  <a href="https://glama.ai/mcp/servers/acidka/chandelier"><img alt="Chandelier MCP server on Glama" src="https://glama.ai/mcp/servers/acidka/chandelier/badges/score.svg"></a>
  <a href="https://mcpservers.org/servers/acidka/chandelier"><img alt="Listed on mcpservers.org" src="https://mcpservers.org/badge.svg"></a>
  <a href="https://ko-fi.com/acidka"><img alt="Support on Ko-fi" src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=kofi&logoColor=white"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.uk.md">Українська</a> · <b>简体中文</b> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a>
</p>

<p align="center">
  <a href="#quick-start"><b>快速开始</b></a> ·
  <a href="#features"><b>功能</b></a> ·
  <a href="#what-you-can-ask"><b>可以让它做什么</b></a> ·
  <a href="#tools"><b>工具</b></a> ·
  <a href="#how-it-works"><b>工作原理</b></a> ·
  <a href="#status"><b>状态</b></a>
</p>

> 本文译自英文 [README](README.md)；如有出入，以英文版为准。项目文档为英文。

**Chandelier** 是一个 [MCP](https://modelcontextprotocol.io) 服务器，让 AI 智能体（Claude Code、Claude Desktop、
Cursor 及其他 MCP 客户端）在 **Adobe Illustrator** 中工作：制作可直接印刷的文档、编辑、查看结果并导出。它与
Illustrator 保持**一个持久连接**，因此每次调用只需 **约 5 毫秒，而不是约 330 毫秒**，整页内容可在**一次调用**中完成。
`scene` 一次调用即可把图像变成可编辑的矢量形状（色块、区域、平滑的共享边缘，叶子和茎干画成干净的形状）；0.8 新增：
JPEG 插图的描摹更干净，在 PerfectVector 自己的基准上接近它（像素匹配 98.81 % 对 99.13 %，锚点更少）。另有一个实验性的
[Illustrator 内置面板](#chandelier-panel-experimental)，可就选中的内容与智能体对话。

> *Chandelier* 在乌克兰语中是 *люстра*（吊灯），而乌克兰设计师把 Illustrator 叫作「люстра」。这是一个悬挂在
> Illustrator 上方、为 AI 智能体点亮它的项目。

<p align="center">
  <img alt="演示：Claude 通过 Chandelier 在 Illustrator 中制作 12 页 2027 年挂历，自行检查、修正标题颜色并导出 PDF/X-4" src="docs/assets/readme/demo-calendar.gif" width="100%">
</p>

<a id="why"></a>
## 为什么

过去让智能体驱动 Illustrator 只能二选一：写 ExtendScript 文件（快，但看不见结果、很繁琐），或逐个调用 MCP 服务器的
工具（方便，但需要数百次缓慢的调用）。Chandelier 两者兼得：类型化工具、批处理和完整的脚本能力，都通过一个快速连接，
再加上真实印刷任务所需的功能。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/speed-dark.svg">
  <img alt="Bar charts: overhead per call 150 ms (ExtendScript files), 330 ms (ie3 MCP), 5 ms (Chandelier); design from an image 2.5, 5.0 and 1.2 min; 12-page calendar 2.7, 21.4 and 2.0 min" src="docs/assets/readme/speed-light.svg" width="100%">
</picture>

由全新的 Claude 智能体在相同任务上测得（2026-11-22，Illustrator 29.1，Apple M1）：

| 任务 | ExtendScript 文件 | [ie3 MCP](https://github.com/ie3jp/illustrator-mcp-server) | **Chandelier** |
|-----|-------------------:|-----------------------:|---------------:|
| **根据图片重建设计** — 时间 | 2.5 分钟 | 5.0 分钟 | **1.2 分钟** |
| 工具调用 · 输入 token | 16 · 0.81 M | 103 · 3.21 M | **11 · 0.42 M** |
| **根据截图制作 12 页日历** — 时间 | 2.7 分钟 | 21.4 分钟 | **2.0 分钟** |
| 工具调用 · 输入 token | 17 · 0.94 M | 365 · 13.3 M | **17 · 0.78 M** |
| **每次调用开销** | 约 150 毫秒 | 约 330 毫秒 | **约 5 毫秒** |

所有 Chandelier 文件在质量清单上得分 9–10 分（满分 10），带全局色板、段落样式和真正的出血。方法、每次运行及注意事项：
[基准测试](docs/research/benchmarks.md)。

<a id="quick-start"></a>
## 快速开始

**需要：** macOS 或 Windows 11，正在运行的 Adobe Illustrator 2025 或更高版本（已在 macOS 上的 29.1 和 Windows 11 ARM64
上的 2027 / 31.0 测试），使用 Claude Code 和 `npx` 时需要 Node.js 22.15 或更高版本。

**Claude Code — 插件（推荐）：** MCP 服务器、Illustrator 技能以及 `/ai-preview` 和 `/ai-preflight` 命令。

```
/plugin install chandelier --marketplace acidka/chandelier
```

Claude Code 早于 2.1.275 时：先 `/plugin marketplace add acidka/chandelier`，再 `/plugin install chandelier@chandelier`。

**Claude Desktop：** 从 [releases](https://github.com/acidka/chandelier/releases) 下载 `chandelier-<version>.mcpb`
并打开（或 **Settings → Extensions → Install extension**）。它自带依赖，运行在 Claude Desktop 内置的 Node 上。

**任意 MCP 客户端 — 仅服务器：**

```sh
claude mcp add chandelier -- npx -y chandelier-mcp            # Claude Code, macOS
claude mcp add chandelier -- cmd /c npx -y chandelier-mcp     # Claude Code, Windows
```

```json
{ "mcpServers": { "chandelier": { "command": "npx", "args": ["-y", "chandelier-mcp"] } } }
```

在 Windows 上请使用 `"command": "cmd", "args": ["/c", "npx", "-y", "chandelier-mcp"]`：Windows 只有 `npx.cmd`。
插件和 Claude Desktop 包会自行处理。

**Codex、Cursor 及其他智能体：** 服务器本身也带有 Illustrator 技能，智能体可通过 `status {guide: "main"}` 或资源
`chandelier://skill/<name>` 读取。Codex 示例：`codex mcp add chandelier -- npx -y chandelier-mcp`。若要智能体自动加载
技能，用 `npx chandelier-mcp install-skill` 把它复制到技能目录（Codex 会自动找到；其他用 `--dir <技能目录>`）。

Chandelier 已收录在官方 [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.acidka/chandelier)，
名称为 `io.github.acidka/chandelier`。

然后让智能体做点什么（见[可以让它做什么](#what-you-can-ask)）。macOS 权限、Node 版本、精简工具列表、调试日志、
从源码构建：[Setup notes](README.md#quick-start)（英文）。

<a id="features"></a>
## 功能

- **快。** 一个常驻的桥接进程，加上只加载一次到 Illustrator 的辅助运行时；每次调用只发送命令及其参数。`batch`
  一次往返可执行多达 1 000 个工具步骤。
- **简短的构建流程。** 新建文档、一批色板和样式、一批内容、一次检查（`preview {reference, preflight: true}`）、
  一次收尾（`documents save {export: [...]}`）——一页大约八次 Illustrator 调用。
- **工具不够时也有全部能力。** `run_script` 运行带辅助库的 ExtendScript（`AIA.text`、`AIA.swatch`、
  `AIA.at(artboard, …)` …）、可重复运行并带参数的 `.jsx` 构建脚本，以及现成配方（日历月份、标签页、名片、
  样式指南、色卡、可扫描的 EAN-13 / QR 码）。
- **会检查自己的结果。** `preview` 返回画板、对象或区域的图像。给出参考图时，它会报告内容偏移或缩放了多少，并逐项
  列出差异（移动了多少、缺失、多余或改变）及相关对象。它还能自己查看图片和 PDF 文件（尺寸、带坐标网格的放大、取色），
  智能体无需先安装 Python 图像库。
- **图像转矢量。** `scene` 读取图像（或其一部分），找出色块和区域，每条共享边只拟合一次，并在一个撤销步骤中构建
  带全局色板的可编辑叠放形状；支持编辑（合并、改色、删除、文字、渐变）以及把结果与图像对比的 `refine`。在
  [PerfectVector 的公开描摹基准](docs/research/benchmarks.md#2k-scene-on-perfectvectors-tracer-benchmark--2026-11-28)
  （8 张图，2026-12-02）上：0.8 为 7 399 个锚点、98.81 % 像素匹配，0.6 为 19 118 和 96.82 %（PerfectVector：7 751、
  99.13 %）。适用于有机插图；版式和文字仍按测量来构建。
- **可直接印刷。** 带真实出血的 CMYK 文档，全局印刷色和专色色板，段落和字符样式，带精确裁切框、出血框和输出意图
  （FOGRA39、GRACoL…）的 PDF/X-4 导出，自动陷印（Illustrator 的陷印）和黑色叠印，颜色转换。`preflight` 检查要紧的问题（CMYK 中的 RGB、缺失字体、
  溢出文本、发丝线、低分辨率图像、白色叠印、镂空的黑色、未陷印的边缘、总墨量、刀线和后道工艺版、小号反白文字、安全区和折线、印不出的网点…），还能检查品牌规则。
- **印刷品，一次设置正确。** 34 种产品的规格——名片、明信片、传单、信纸、小册子、三折页和对折页、海报、易拉宝、
  横幅、日历、贴纸、贴纸页、卷装标签、门把挂牌、桌牌、胶装封面：成品尺寸、出血、安全区、ppi、折线、页数——一次调用即可设置好：命名的画板、
  不打印的参考线（安全区、折线、书脊、线圈装订区、扣眼、隐藏底座）以及 `CutContour` 模切线，也可沿图稿轮廓生成。
- **批量生产。** `data_merge` 用 CSV 或 JSON 填充模板（任意文本中的 `{{name}}`、替换照片、颜色、可选部分）：每行一个
  画板、拼版或每行一个 PDF/PNG。`batch {files}` 对整个文件夹执行相同步骤。`swatches {recolor}` 把每种颜色对齐到品牌
  色板，也可来自 `.ase` 库。
- **效果及更多。** 实时可编辑的效果（投影、发光、圆角、羽化、模糊…）、符号、图像描摹。
- **安全设计。** 除非要求，绝不启动 Illustrator；绝不碰它没创建或没被要求修改的文档；清理失败调用创建的内容；
  重试 Illustrator 的临时错误；用平实的话解释崩溃和超时。
- **在你身边** *（实验性，0.5）*。[Chandelier 面板](#chandelier-panel-experimental)把聊天放进 Illustrator：选中某物，
  写「把这个改成红色」，智能体就只改它。
- **对智能体友好。** 简洁的响应，约定只在服务器说明中发送一次，错误信息会说明下一步怎么做，还有两个现成提示：
  `recreate_design` 和 `print_export`。

<a id="what-you-can-ask"></a>
## 可以让它做什么

> 把 `poster.png` 里的海报重建为可编辑的 CMYK A3 文档，出血 3 mm，使用全局色板和段落样式，并导出 PDF/X-4。

> 设置一本 16 页的 A5 小册子，以及一个带我们标志的圆形模切贴纸，可直接交给印刷厂。

> 做一份 2027 年挂历：12 页 A4 横版，周一开始，ISO 周数，周末用红色。

> 对打开的文档做印前检查，修好所有错误，并告诉我改了什么。

> 把品牌色全部改为 `cmyk(100, 60, 0, 10)`，并导出每个画板的 PNG 预览。

> 为 `attendees.csv` 的每一行做一张证书，每人导出一个以其姓名命名的 PDF。

> 打开 `~/jobs/spring` 中的每个 `.ai`，把所有颜色对齐到 `brand.ase` 的色板，并把副本保存到 `~/jobs/out`。

<a id="tools"></a>
## 工具

36 个工具（加上面板为 37 个：`events`）；每个修改文档的工具也都可以作为 `batch` 中的一步。

| 分组 | 工具 |
|-------|-------|
| 会话与文档 | `status` · `configure` · `documents` · `document_info` · `history` |
| 查看 | `find_items` · `get_items` · `get_tree` · `selection` · `fonts` |
| 创建 | `create_text` · `create_shape` · `create_path` · `place` · `scene`（图像 → 矢量形状） |
| 编辑 | `edit_text` · `modify_items` · `transform_items` · `duplicate_items` · `arrange_items` · `align_items` · `path_ops` · `delete_items` |
| 结构、颜色与效果 | `layers` · `artboards` · `swatches` · `styles` · `effects` |
| 构建 | `batch`（也可用于多个文件）· `run_script` · `data_merge` · `menu_command` · `symbols` |
| 查看、检查、输出 | `preview` · `preflight` · `export` |
| 仅面板模式 | `events` — 你在[面板](#chandelier-panel-experimental)中选择和输入的内容；在面板中回答 |

所有工具的坐标：`[x, y, w, h]`，从画板左上角起，y 向下，单位为会话单位（pt、mm、in 或 px）。完整目录：
[plan § 6](docs/plan.md#6-tool-catalogue)；智能体使用方法：[agent guide](docs/agent-guide.md)。

<a id="chandelier-panel-experimental"></a>
## Chandelier 面板（实验性）

Illustrator 内的面板，让你和智能体并肩处理同一个文档。macOS；Windows 上需要 x64 版 Illustrator。

- **聊天** — 在 Illustrator 中给智能体写消息。选中某物时，「把这个改成红色」指的就是选中内容：智能体随消息拿到对象
  ID，只修改它们。回答显示在面板中。
- **图片附件** — 点击图片按钮选图，或在输入框里粘贴截图。发送前可以预览和添加文字批注，发送后可在历史会话里查看。
- **Codex** — 安装 Codex CLI 后运行 `chandelier-mcp codex-bridge`。面板消息会带着当前选区和附图启动 Codex 任务。[桥接设置](docs/panel-plan.md#codex-bridge)。
- **会话 / 语言** — 点击 `+` 新建会话，或在「会话」里打开历史对话继续聊；面板支持本 README 的九种语言：默认跟随 Illustrator 的语言，可在「状态」中切换。
- **事件** — 智能体能看到你选中了什么、哪个文档在前面、你何时保存，并且可以等你。
- **唤醒** — 借助 Claude Code 的 [channels](https://code.claude.com/docs/en/channels)，面板中的消息会唤醒空闲的会话。

安装与设置：[README](README.md#chandelier-panel-experimental)（英文）。

<a id="how-it-works"></a>
## 工作原理

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/how-it-works-dark.svg">
  <img alt="How a call travels: AI agent ⇄ MCP ⇄ Chandelier server (Node.js) ⇄ bridge (macOS JXA, Windows COM or the panel's socket) ⇄ Adobe Illustrator with the AIA runtime; previews, differences and preflight results go back to the agent" src="docs/assets/readme/how-it-works-light.svg" width="100%">
</picture>

每次工具调用都变成一个 Apple event（macOS）或 COM 调用（Windows），执行一条运行时命令；Illustrator 重启后运行时会自动
重新加载。在面板模式下，同样的命令经由面板传递（每次约 1.6 毫秒），面板还会把你的选择和输入推送给服务器。架构与决策：
[plan](docs/plan.md)。

<a id="status"></a>
## 状态

当前版本：**0.8.8**（2026-12-11），支持 macOS 和 Windows — npm、MCP Registry、Claude Code 插件和 Claude Desktop 包。
0.8.0 新增：更干净的 `scene` 描摹——JPEG 边缘的杂色条和零散深色并入相邻区域，细线和茎干保持完整，小点（孔、高光）
保持原有大小。PerfectVector 基准：锚点 8 324 → 7 399，匹配 98.04 → 98.81 %。另外新增：28 种印刷品的规格与设置（`print-product` 配方）。0.8.1 新增六种印刷品（门把挂牌、桌牌、胶装封面，共 34 种），并修复了实测中发现的问题：PDF 导出包含所有画板，`preflight` 会提示可变字体。0.8.2 修复了与参考图的对比，并补充了重建指南。0.8.3：每月使用不同颜色的日历会保留各自的颜色（`calendar-month` 配方）。0.8.4 新增陷印：用 Illustrator 的陷印自动生成（“Traps”图层）、黑色叠印，以及新的 `preflight` 检查（镂空的黑色、未陷印的边缘）。0.8.5 新增更多印刷检查（总墨量、专色版、小号反白文字、安全区、网点、重复专色、图像配置文件、条码），EAN/QR 码配方、印刷标记、骑马钉拼版和分色预览。0.8.6 为修复版：`scene` 中无法转为描边的区域不再消失，工具列表也更小。 0.8.7 带来全新面板（明暗主题、中日韩输入、会话、图片附件、简体中文）和 Codex 桥接 `codex-bridge`。 0.8.8 面板支持九种语言。

所有版本：[CHANGELOG](CHANGELOG.md)；后续计划：[roadmap](docs/roadmap.md)；全部文档（英文）：[docs](docs/README.md)。

<a id="support"></a>
## 贡献者

感谢 [ChiayenGu](https://github.com/ChiayenGu) 带来的面板新设计、会话、图片附件、中日韩输入、明暗主题、简体中文和 Codex 桥接（[#1](https://github.com/acidka/chandelier/pull/1)）。

## 支持

Chandelier 免费开源，利用业余时间开发。如果它为你在 Illustrator 中节省了时间，欢迎在 Ko-fi 上请我喝杯咖啡：

<a href="https://ko-fi.com/acidka"><img alt="Support me on Ko-fi" src="https://storage.ko-fi.com/cdn/kofi3.png?v=6" height="40"></a>

<a id="licence"></a>
## 许可

代码：[MIT](LICENSE)。徽标和题图不在 MIT 许可范围内：见 [brand](docs/brand.md#licence)。Adobe 和 Illustrator 是
Adobe Inc. 的商标；本项目与 Adobe 无关，也未获其认可。
