# Vibe Learning for Orca

[中文文档](README.zh-CN.md)

Ask a question, and AI explains the core mechanism while drawing an interactive, step-by-step diagram on a local whiteboard.

This repository packages a **native Orca sidebar plugin** (`trusted-worker` + TSX Components panel), a **cross-platform multi-backend web workbench** (`app/`), and an **Orca Bot bidirectional sync skill** (`bot-skill/vibe-learning/`) sharing the same local data store (`~/.vibe-learning/`).

> Adapted from [Tasihi89/vibe-learning](https://github.com/Tasihi89/vibe-learning) (MIT License). All vendor libraries (`marked`, `DOMPurify`, `KaTeX`) and their licenses are preserved in [`app/vendor/`](app/vendor/README.md).

![Vibe Learning Home](docs/images/home.png)

![Step-by-step Whiteboard](docs/images/step.png)

## What's New in This Adaptation

- **Native Orca Sidebar Plugin**: Start/stop the local server (`127.0.0.1:4178`), launch new learning topics in one click, browse recent projects and saved **Mental Models**, and jump straight to the workbench.
- **Cross-Platform (Windows / macOS / Linux)**: Safe `shell: false` process spawning, Windows `.cmd` shim resolution, atomic JSON persistence, and loopback-only (`127.0.0.1`) HTTP serving with strict `Origin` and path-traversal checks.
- **Multi-CLI Backend Support**: Configurable via Orca Settings or environment variables:
  - `auto` (detects `agy` → `claude` → `codex`)
  - `agy` (Antigravity CLI)
  - `claude` (Claude Code CLI)
  - `codex` (OpenAI Codex CLI — runs with `-s read-only` sandbox, so it cannot write to `files/`; prefer `agy` or `claude` when saving reference files is needed)
- **Orca Bot ↔ Web Workbench Sync**: Copy [`bot-skill/vibe-learning/`](bot-skill/vibe-learning/SKILL.md) into any Orca Bot's `skills/` directory so chat explanations, teach-back diagrams, and web annotations stay synchronized in `~/.vibe-learning/`.

## Install

### Option 1: Orca Plugin Marketplace
Open Orca **Settings → Plugins**, search for **Vibe Learning**, and install & approve.

### Option 2: Orca CLI
```sh
orca plugin install woodfishhhh/vibe-learning-orca
```

### Option 3: Standalone Web Workbench (without Orca)
Requires Node.js >= 18 and at least one logged-in AI CLI (`agy`, `claude`, or `codex`):

```sh
node app/serve.mjs
```

## Orca Settings

Under **Settings → Plugins → Vibe Learning**:

| Setting | Default | Description |
| --- | --- | --- |
| `backend` | `auto` | CLI backend (`auto`, `agy`, `claude`, `codex`) |
| `model` | `""` | Optional model override (defaults: `gemini-4-hydrogen` for `agy`, `opus` for `claude`) |
| `effort` | `high` | Reasoning effort (`low`, `medium`, `high`) |
| `port` | `4178` | Loopback HTTP port on `127.0.0.1` |
| `dataDir` | `~/.vibe-learning` | Shared local directory for web workbench and Orca Bot |

## Using with Orca Bot (Bidirectional Sync)

Copy `bot-skill/vibe-learning/` into your Orca Bot's skills folder (e.g. `~/.orca/bots/<bot-name>/skills/vibe-learning/`):

- **Read existing projects & models**: `node scripts/vl-bridge.mjs list` / `read <slug>`
- **Save Bot explanations & teach-back diagrams back to the web workbench**: `node scripts/vl-bridge.mjs save-qa --slug <slug> --question "..." --blocks-file <blocks.json>`
- **Open or create a web topic from Bot**: `node scripts/vl-bridge.mjs open-topic "..."`

All reads/writes run through `vl-bridge.mjs` with automatic secret redaction and validation against [`app/schema.md`](app/schema.md).

## Repository Structure

```text
├── orca-plugin.json               # Orca plugin manifest (trusted-worker + components panel)
├── src/
│   ├── protocol.ts                # Typed panel <-> worker bridge contract
│   ├── worker.ts                  # Orca worker: server lifecycle, library scanner, commands
│   ├── panel.tsx                  # Orca sidebar TSX UI
│   ├── panel.check.ts             # Deterministic check/screenshot scenarios
│   ├── panel.test.tsx             # Panel unit tests (orca/testing)
│   └── worker.test.ts             # Worker integration & security tests
├── app/
│   ├── serve.mjs                  # Local HTTP server & multi-backend CLI runner
│   ├── render.mjs                 # Topic renderer & schema validator
│   ├── home.html / template.html  # Zero-CDN local web workbench UI
│   ├── answer-spec.md             # AI visual explanation specification
│   ├── topic-spec.md              # Topic preparation specification
│   ├── schema.md                  # On-disk JSON data contract
│   ├── check.mjs                  # Headless browser layout verification
│   ├── serve.test.mjs             # Server security & backend tests
│   └── vendor/                    # Bundled marked, DOMPurify, and KaTeX
└── bot-skill/vibe-learning/       # Portable Orca Bot skill + vl-bridge CLI
```

## Development & Verification

```sh
orca plugin validate . --json
npx -p typescript tsc -p .
orca plugin test . --json
orca plugin check . --json
```

## License

- Core & adaptations: [MIT License](LICENSE)
- Third-party frontend libraries in `app/vendor/`: see [`app/vendor/README.md`](app/vendor/README.md)
