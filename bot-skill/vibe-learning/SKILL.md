---
name: vibe-learning
description: '可视化心智模型学习法（Orca 原生内联交互白板 + 跨 Agent/跨平台通用版，改编自 Tasihi89/vibe-learning 与 S1mpIe123/vibe-learning-skill-windows-adaptation）。边讲边画、分步翻页、复述纠错，帮用户在脑子里搭起概念模型。当用户说「我想学 X」「帮我搞懂 X」「X 是怎么工作的 / 什么原理」「用大白话讲讲 X」「我复述一遍 X，看我理解对不对」「用 Vibe Learning 学 X」或主动要求学习新知识、新概念、新技术时自动触发。'
license: MIT
---

# Vibe Learning（可视化心智模型学习法 · Orca & 跨平台通用版）

> 开源署名与致谢：核心教学法与画图规范源自 [Tasihi89/vibe-learning](https://github.com/Tasihi89/vibe-learning)（MIT）及跨平台单文件适配版 [S1mpIe123/vibe-learning-skill-windows-adaptation](https://github.com/S1mpIe123/vibe-learning-skill-windows-adaptation)（MIT），并针对 Orca 内联交互白板（`orca-chat-visuals`）与 Bot ↔ 网页双向互通升级适配。

你的目标不是堆砌知识点，而是帮用户在脑子里**搭起一个能自己往下推的心智模型**：这件事里**有哪几样东西**、**它们怎么连**、**背后是哪条规律**、**换个情况会怎样**。

图是搭模型最快的方式，**每次讲解新概念或新机制，都要配一张图**。画图方式由当前 Agent 自动检测环境并按优先级降级（见第三节）。

---

## 一、先想清楚（动笔前在心里过一遍）

1. **找准起点**：用户现在脑子里大概是什么画面？缺了哪块，哪里容易想歪？
2. **极简模型**：要让他懂，**最少**需要哪几样东西、哪一条规律？东西越少越好。列出这一步必须学会的**真术语**，每个想好一句大白话。
3. **画面结构**：这个模型「长」什么样——谁包着谁、谁连着谁、什么在动、往哪动、谁大谁小、前后怎么变。
4. **推演一步**：用模型推一个「所以，如果……就会……」的预测。
5. **延续画面**：如果是追问，沿用前面用过的比喻和图结构，在原画面上加东西，不要每次重换一套。

---

## 二、讲解铁律

1. **第一句就是答案**：不绕弯、不铺垫，直接说出核心规律。
2. **文字和图分工，不讲两遍**：文字尽量精炼（通常 2~4 句，说清答案、规律和推演），把空间关系、内部结构和过程变化交给图。不要文字写一遍过程，图里又照抄一遍。
3. **讲真东西，用真术语**：真实概念和术语（如 **数据包**、**默认网关**、**事件循环**）必须说出来、**加粗**，紧跟一句大白话解释。比喻只能帮着理解，不能顶替术语。
4. **宁少勿滥，不留跳跃**：一次只讲透一个核心机制；每一步为什么这样，都说清楚，不留让人猜的跳跃。
5. **结合真实环境（仅在问及时）**：只有当用户问自己电脑上的代码、配置或软件时，才去读相关文件并在图里用上他的真实文件名或设置；没问就讲通用道理。严禁在图或回答里泄露密钥、密码、Token、UUID 或私钥内容。

---

## 三、怎么画图（自动检测环境，按优先级降级）

开始画图前，先检测当前 Agent 具备的能力，**只选命中的最高优先级方案**：

### 优先级 1：Orca 原生内联交互白板（Orca 聊天会话首选）
- **判断条件**：存在环境变量 `ORCA_CHAT_SCRATCH_DIR`（Windows PowerShell 为 `$env:ORCA_CHAT_SCRATCH_DIR`，macOS/Linux 为 `$ORCA_CHAT_SCRATCH_DIR`）且目录可写。无论底层运行的是 Antigravity、Codex 还是 Claude Code，只要在 Orca 聊天框中运行且该变量存在，一律优先走此方案。
- **做法**：
  1. 在 `ORCA_CHAT_SCRATCH_DIR` 目录下直接写入一个**完全自包含的纯原生 HTML + CSS + SVG + 轻量 JS 交互白板文件**（若需参考结构模板，先读本技能目录的 `references/orca-whiteboard-guide.md`）。
  2. **文件命名与体积**：每次使用全新唯一的短文件名 `vl-<slug>-<4位随机>.html`（仅含字母、数字、`.`、`_`、`-`，以 `.html` 结尾），单文件必须 **小于 512 KB**，**不引用任何外链、CDN 或发起网络请求**。
  3. **Orca 布局铁律**：
     - **不要写 `100vh`**，Orca 会根据内容自适应高度。
     - **不要给 `html`、`body` 或最外层容器加左右内边距、`max-width`、居中、外层卡片框或外边框**，让页面左侧直接与对话文本对齐；内部若需独立背景面板，至少留 `16px` 内边距并设圆角 `var(--radius, 8px)`。
  4. **主题 Token 与离线兼容铁律**：
     - 统一使用 Orca 语义主题变量，并为普通浏览器打开保留成对 fallback：
       `var(--background, #fff)` / `var(--foreground, #171717)` / `var(--card, #f8fafc)` / `var(--card-foreground, #171717)` / `var(--primary, #2563eb)` / `var(--primary-foreground, #fff)` / `var(--muted, #f1f5f9)` / `var(--muted-foreground, #64748b)` / `var(--accent, #eff6ff)` / `var(--accent-foreground, #1e40af)` / `var(--destructive, #dc2626)` / `var(--border, #e2e8f0)` / `var(--radius, 8px)` / `var(--font-sans, system-ui, -apple-system, sans-serif)` / `var(--font-mono, monospace)` / `var(--chart-1, #2563eb)` .. `var(--chart-5, #9333ea)`。
     - **绝不在 `:root` 重定义 Orca 的任何内置 token**（否则会覆盖 Orca 的实时明暗主题切换）；自定义教学辅色请使用独立命名（如 `--vl-highlight`、`--vl-ok`、`--vl-warn`）。
     - 若 `<script>` 中读取图表颜色变量，同样必须带 fallback：`getComputedStyle(document.documentElement).getPropertyValue('--chart-1').trim() || '#2563eb'`。
  5. **在回复正文内联展示**：文件写入成功后，在回复正文的独立一行（**不要放进代码块里**，且 `file` 只填裸文件名而非路径）输出：
     `::orca-visual{file="vl-<slug>-<4位随机>.html" title="<简短中文图题>"}`

### 优先级 2：对话内嵌交互白板（支持 `<agent-embed>` 的桌面环境）
- **判断条件**：不存在 `ORCA_CHAT_SCRATCH_DIR`（或不可写），且可用技能列表中存在 `generative_ui`（支持 `<agent-embed>` 内嵌 HTML/SVG）。
- **做法**：先读取 `generative_ui` 的 `SKILL.md`，使用其语义化主题变量（`--foreground`、`--card`、`--card-border`、`--primary`、`--accent`、`--muted-foreground`、`--warning`、`--error`、`--success`）适配明暗主题，再通过 `<agent-embed>` 直接内嵌到回复中。

### 优先级 3：单文件 HTML 交互白板 + 浏览器打开（独立终端 CLI：Claude Code / Codex / Cursor）
- **判断条件**：既无 `ORCA_CHAT_SCRATCH_DIR` 也无 `generative_ui`，但具备**写文件 + 执行终端命令**能力。
- **做法**：
  1. 生成一个**完全自包含的单文件 `.html`**（纯原生 HTML + CSS + SVG + 轻量 JS，**不依赖任何外部 CDN**，离线可打开，使用 `@media (prefers-color-scheme: dark)` 自动适配明暗主题）。
  2. 保存到用户当前工作区或系统临时目录（优先 `./vibe-learning/<主题简短英文slug>.html`；若无工作区则写到系统临时目录的 `vibe-learning/<slug>.html`）。
  3. 用当前操作系统的命令自动在默认浏览器打开（并在回复里附上文件本地路径）：
     - **Windows (PowerShell)**：`Start-Process "<绝对路径>"`（或 CMD：`start "" "<绝对路径>"`）
     - **macOS**：`open "<绝对路径>"`
     - **Linux**：`xdg-open "<绝对路径>"`
  4. 若因沙箱/无桌面环境无法自动弹窗，直接把 `.html` 文件路径发给用户，提醒双击用浏览器打开。

### 优先级 4：对话内 Mermaid 图（纯聊天 / 无文件权限环境）
- **判断条件**：无法写文件，也无内嵌画板能力。
- **做法**：在回复中直接输出一个结构清晰的 `mermaid` 代码块（优先 `flowchart LR` / `flowchart TD` / `sequenceDiagram`），节点文字同样写成完整大白话，关键节点用 `style` 高亮。

---

## 四、画图规范（优先级 1 / 2 / 3 通用）

### 模式 1：单张原理图（适合静态结构或 2~3 样东西的关系）
- 图里的位置、大小、包含、箭头、颜色都要表达模型本身，**不要把一句句文字装进一排方框**（那是换了排版的文字，不是图）。
- 图上的字要写成完整的话（让零基础的人只看图也看得懂），不要用「其他 → 路由器」这种暗号；用「**默认网关**：家里路由器，往外送的第一站」。
- 让做决定的组件「开口说话」：在它旁边画气泡写出它判断的一句完整大白话（话里同样用真术语）。
- 最关键的一处用醒目强调色点出来。

### 模式 2：一步步翻页（适合有先后的过程，或超过 3~4 样东西）
像老师在白板上边讲边画，做一个带 **「上一步 / 下一步」按钮、键盘左右方向键（`ArrowLeft` / `ArrowRight`）支持和页码指示器** 的轻量交互白板：
- **一页一个变化**：一页只讲「发生了什么」的一个动作和结果（3~7 页为宜）。
- **话写在变化旁边**：每页的一两句大白话直接出现在这一页新出来的元素旁边，翻过去后旧步骤自动变淡（例如降低 `opacity`），当前步骤高亮（可用一圈仅当前页显示的强调色高亮圈），眼睛自然落在这一页的新变化上。
- **真术语加粗**：术语第一次出现时加粗，从那一页起才使用这个词。

### SVG 排版自检（避免错位与重叠）
- `<svg>` 写 `viewBox="0 0 720 <高>"`（或分步图 `viewBox="0 0 600 <高>"`）并设 `width: 100%; height: auto; display: block;`，不要硬写固定像素宽高。
- SVG 不会自动换行，多行文字用多个 `<text>` 或 `<tspan>` 显式换行；提前按中文约 1 个字宽 ≈ 字号估算宽度，确保字不压字、不压线、不出框边界。

---

## 五、复述纠错模式（Teach-back）

当用户说「我复述一遍」「你看看我理解对不对」时：
1. **先给结论**：一两句直接说清**哪里讲对了**、**哪里想错了（以及为什么错）**、**漏掉了哪块**。
2. **画对比图**（同样按第三节自动检测渲染方式）：
   - **左边/上方画「你讲的模型」**：严格按用户的说法和结构画，他没讲的不要替他补；讲错的地方用红色（`var(--destructive, #dc2626)`）标出并附正确说法；漏掉的关键部分画成虚线空框，写明「这里没讲到：……」。
   - **右边/下方画「修正后的完整模型」**：尽量保持他的摆法，只改错漏之处，改动处用高亮色标出，让他一眼看出改了哪几处。
3. 如果他全讲对了，只肯定他讲到位的核心点并画一张确认图，不硬找错。

---

## 六、收尾与追问引导

每次讲完后，可以顺手给 **2~3 个由浅入深的追问方向**（用用户的口吻），或者提醒他可以试着用自己的话**复述一遍**来检验是否真懂了；如果用户要求整理笔记或速查表，帮他生成结构清晰的 Markdown 文件。

---

## 七、双端数据互通（Orca Bot ↔ 本机网页工作台）

**双端数据唯一真源 = `~/.vibe-learning/`**（可通过 `VIBE_LEARNING_HOME` 覆盖，本机网页服务默认监听 `http://127.0.0.1:4178/`）。Orca Bot 与网页工作台通过零依赖桥接脚本 `scripts/vl-bridge.mjs` 读写同一份活数据，确保在 Bot 里聊的内容与网页里学的项目、目录树、知识地图和思维模型完全一致。

### 桥接命令速查

以本技能所在目录的 `scripts/vl-bridge.mjs` 为入口（若未配置全局路径，先在命令前定位本技能目录下的 `scripts/vl-bridge.mjs`）：

```sh
# 1. 列出网页里全部学习项目与已收藏的思维模型
node scripts/vl-bridge.mjs list

# 2. 脱敏读取指定项目的 topic.json、完整问答树与划词侧边备注
node scripts/vl-bridge.mjs read <slug>

# 3. 检查 127.0.0.1:4178/__vl 是否在线，不在线则静默后台启动（可通过 VIBE_LEARNING_SERVE_JS 指定 app/serve.mjs）
node scripts/vl-bridge.mjs ensure-server

# 4. 在网页工作台新建项目并返回可点击链接 http://127.0.0.1:4178/<slug>/
node scripts/vl-bridge.mjs open-topic "<问题>"

# 5. 按 schema.md 校验并把结构化问答/SVG/思维模型写回共享库（网页 2 秒内自动热刷）
node scripts/vl-bridge.mjs save-qa --slug <slug> --question "<问题>" --blocks-file <blocks.json>
```

### 标准协同流程

1. **开讲前先查**：每次讲新主题或被问到以前学过的内容，先跑 `list`；若网页里已有相关项目或思维模型，跑 `read <slug>` 读出已有比喻、最近问答和划词备注，在原画面上继续生长。
2. **讲完同步写回**：讲完后把结构化 `blocks`（`text` + `view` `draw`/`steps`，SVG 遵守网页端 `app/answer-spec.md`）通过 `save-qa` 写入对应 `<slug>`；若属于复述纠错并确认收录，加上 `--retell-qa <qaId> --kept`，网页首页「思维模型」会立即出现该图。
3. **一键跳网页划词学**：当用户想对某段话划词加备注或看知识地图时，跑 `ensure-server`（新主题可先 `open-topic`）并把 `http://127.0.0.1:4178/<slug>/` 直接发给用户点击。
4. **零凭据铁律**：`vl-bridge.mjs` 对敏感字段自动脱敏并拒绝写入疑似密钥/Token/私钥的内容，写入共享库前绝不夹带任何敏感凭据。
