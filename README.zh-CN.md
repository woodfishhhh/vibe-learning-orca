# Vibe Learning for Orca（可视化心智模型学习台）

[English README](README.md)

想学什么，写一句问题，AI 一边讲清核心规律，一边画出可分步翻页的交互原理图。

本仓库提供 **原生 Orca 侧边栏插件**（`trusted-worker` + TSX Components 面板）、**跨平台多后端本地网页工作台**（`app/`）以及 **Orca Bot 双向数据互通 Skill**（`bot-skill/vibe-learning/`），三端共用同一份本地数据目录（`~/.vibe-learning/`）。

> 本项目改编自 [Tasihi89/vibe-learning](https://github.com/Tasihi89/vibe-learning)（MIT License），完整保留原作者 MIT 协议与 [`app/vendor/`](app/vendor/README.md) 第三方开源库许可说明。

![首页](docs/images/home.png)

![一步步翻页的白板](docs/images/step.png)

## 核心增强特性

- **原生 Orca 侧边栏面板**：一键启停本地工作台（`127.0.0.1:4178`）、输入框直接开新题并跳转浏览器、实时查看学习项目列表与收藏的 **思维模型**、展示共享数据目录状态。
- **跨平台支持（Windows / macOS / Linux）**：全部子进程采用 `shell: false` 数组参数防注入、自动解析 Windows `.cmd` shim、原子写入 JSON、严格校验回环 `Host` / `Origin` 与路径防穿越。
- **多 CLI 后端切换**：支持在 Orca 插件设置或环境变量中切换：
  - `auto`（自动探测 `agy` → `claude` → `codex`）
  - `agy`（Antigravity CLI）
  - `claude`（Claude Code CLI）
  - `codex`（OpenAI Codex CLI — 当前以 `-s read-only` 只读沙箱运行，无法写入 `files/` 资料目录；如需写资料建议优先选用 `agy` 或 `claude`）
- **Orca Bot ↔ 网页工作台双向互通**：将 [`bot-skill/vibe-learning/`](bot-skill/vibe-learning/SKILL.md) 复制到任意 Orca 学习 Bot 的 `skills/` 目录，即可与网页工作台共享同一份学习项目、问答树、划词备注与思维模型。

## 安装与使用

### 方式一：Orca 插件市场
打开 Orca **设置 → 插件（Plugins）**，搜索 **Vibe Learning** 安装并授权。

### 方式二：Orca CLI 安装
```sh
orca plugin install woodfishhhh/vibe-learning-orca
```

### 方式三：独立运行网页工作台（不依赖 Orca）
确保本机已安装 Node.js >= 18，且至少登录了一个 AI CLI（`agy`、`claude` 或 `codex`）：

```sh
node app/serve.mjs
```

## Orca 插件设置项

在 **设置 → 插件 → Vibe Learning** 中可随时配置：

| 设置项 | 默认值 | 说明 |
| --- | --- | --- |
| `backend` | `auto` | AI CLI 后端（`auto` / `agy` / `claude` / `codex`） |
| `model` | `""` | 可选模型覆盖（留空时 `agy` 默认 `gemini-4-hydrogen`，`claude` 默认 `opus`） |
| `effort` | `high` | 思考力度（`low` / `medium` / `high`） |
| `port` | `4178` | 本地回环监听端口（`127.0.0.1`） |
| `dataDir` | `~/.vibe-learning` | 与 Orca Bot 共享的学习数据目录 |

## 搭配 Orca Bot 双向互通

把 `bot-skill/vibe-learning/` 复制到你的 Orca Bot 技能目录（如 `~/.orca/bots/<bot-name>/skills/vibe-learning/`）：

- **查看历史项目与思维模型**：`node scripts/vl-bridge.mjs list` / `read <slug>`
- **讲完写回共享库（网页 2 秒自动刷新）**：`node scripts/vl-bridge.mjs save-qa --slug <slug> --question "..." --blocks-file <blocks.json>`
- **在网页工作台开新题**：`node scripts/vl-bridge.mjs open-topic "..."`

所有读写均经过 `vl-bridge.mjs` 自动脱敏与 [`app/schema.md`](app/schema.md) 校验，拒绝写入疑似密钥/Token/私钥内容。

## 本地开发与验证

```sh
orca plugin validate . --json
npx -p typescript tsc -p .
orca plugin test . --json
orca plugin check . --json
```

## 开源协议

- 主体代码与适配改造：[MIT License](LICENSE)
- 页面离线依赖库（marked、DOMPurify、KaTeX）：见 [`app/vendor/README.md`](app/vendor/README.md)
