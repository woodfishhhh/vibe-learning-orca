// Vibe Learning Orca plugin worker (zero external npm dependencies).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { OrcaWorkerApi } from 'orca/worker'
import type { ModelSummary, ServerStatus, TopicSummary, WorkspaceSnapshot } from './protocol'

const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/
const APP_ID = 'vibe-learning'
const DEFAULT_PORT = 4178
const MAX_TOPICS = 200
const MAX_MODELS = 200

const SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\b(sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
  /(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi,
  /((?:password|passwd|secret|api_?key|access_?token|refresh_?token|private_?key|cookie)\s*[:=]\s*["']?)[^\s"',;]{6,}/gi
]

type WorkerConfig = {
  backend: string
  model: string
  effort: string
  port: number
  baseUrl: string
  dataDir: string
  serveEntry: string
}

export function redactSecrets(input: string): string {
  let out = input
  out = out.replace(SECRET_PATTERNS[0], '[REDACTED_PRIVATE_KEY]')
  out = out.replace(SECRET_PATTERNS[1], '[REDACTED_TOKEN]')
  out = out.replace(SECRET_PATTERNS[2], '$1[REDACTED_TOKEN]')
  out = out.replace(SECRET_PATTERNS[3], '$1[REDACTED]')
  return out
}

export function isInsideDir(baseDir: string, targetPath: string): boolean {
  const b = path.resolve(baseDir)
  const t = path.resolve(targetPath)
  const rel = path.relative(b, t)
  return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel))
}

export function isSafeLoopbackUrl(rawUrl: string, expectedPort: number): boolean {
  if (/[\r\n\0]/.test(rawUrl)) return false
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'http:') return false
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') return false
    const actualPort = parsed.port ? Number(parsed.port) : 80
    return actualPort === expectedPort
  } catch {
    return false
  }
}

export function resolveDataDir(rawSetting: unknown, env = process.env): string {
  const raw = typeof rawSetting === 'string' ? rawSetting.trim() : ''
  const chosen = raw || env.VIBE_LEARNING_HOME || env.VISUAL_LEARNING_HOME || path.join(os.homedir(), '.vibe-learning')
  if (chosen === '~') return os.homedir()
  if (chosen.startsWith('~/') || chosen.startsWith('~\\')) {
    return path.resolve(os.homedir(), chosen.slice(2))
  }
  return path.resolve(chosen)
}

function resolvePluginRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url))
  return path.resolve(here, '..')
}

async function readWorkerConfig(orca: OrcaWorkerApi): Promise<WorkerConfig> {
  const all = await orca.settings.get()
  const rawBackend = typeof all.backend === 'string' ? all.backend.trim().toLowerCase() : 'auto'
  const backend = ['auto', 'agy', 'claude', 'codex'].includes(rawBackend) ? rawBackend : 'auto'
  const model = typeof all.model === 'string' ? all.model.trim() : ''
  const rawEffort = typeof all.effort === 'string' ? all.effort.trim().toLowerCase() : 'high'
  const effort = ['low', 'medium', 'high'].includes(rawEffort) ? rawEffort : 'high'
  const rawPort = typeof all.port === 'number' ? Math.trunc(all.port) : DEFAULT_PORT
  const port = rawPort >= 1024 && rawPort <= 65535 ? rawPort : DEFAULT_PORT
  const dataDir = resolveDataDir(all.dataDir)
  const serveEntry = path.join(resolvePluginRoot(), 'app', 'serve.mjs')
  return {
    backend,
    model,
    effort,
    port,
    baseUrl: `http://127.0.0.1:${port}`,
    dataDir,
    serveEntry
  }
}

function readJsonFile<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T
  } catch {
    return null
  }
}

function parseMs(iso: unknown): number {
  if (typeof iso !== 'string' || !iso.trim()) return 0
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : 0
}

type RawTopic = {
  title?: unknown
  scope?: unknown
  createdAt?: unknown
  preparing?: unknown
}

type RawBlock = {
  t?: unknown
  kind?: unknown
  kept?: unknown
  svg?: unknown
  title?: unknown
  alt?: unknown
}

type RawQa = {
  id?: unknown
  at?: unknown
  q?: unknown
  thread?: unknown
  retell?: unknown
  lesson?: unknown
  blocks?: unknown
}

export function scanLibrary(dataDir: string, baseUrl: string): { topics: TopicSummary[]; models: ModelSummary[] } {
  let entries: fs.Dirent[] = []
  try {
    entries = fs.readdirSync(dataDir, { withFileTypes: true })
  } catch {
    return { topics: [], models: [] }
  }

  const topics: TopicSummary[] = []
  const models: ModelSummary[] = []

  for (const entry of entries) {
    if (!entry.isDirectory() || !SLUG_RE.test(entry.name)) continue
    const slug = entry.name
    const topicDir = path.join(dataDir, slug)
    if (!isInsideDir(dataDir, topicDir)) continue
    const topicFile = path.join(topicDir, 'topic.json')
    const topic = readJsonFile<RawTopic>(topicFile)
    if (!topic) continue

    const qaDir = path.join(topicDir, 'data', 'qa')
    const qas: RawQa[] = []
    try {
      const qaFiles = fs.readdirSync(qaDir).filter((n) => n.endsWith('.json'))
      for (const file of qaFiles) {
        const qaPath = path.join(qaDir, file)
        if (!isInsideDir(qaDir, qaPath)) continue
        const qa = readJsonFile<RawQa>(qaPath)
        if (qa && typeof qa.q === 'string' && qa.q.trim()) qas.push(qa)
      }
    } catch {
      // No QA entries yet.
    }

    qas.sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? '')))
    const retold = new Set(
      qas.filter((q) => q.retell && typeof q.thread === 'string' && q.thread).map((q) => String(q.thread))
    )
    const asked = qas.filter((q) => !retold.has(String(q.thread ?? '')) && !q.lesson)
    const lastQa = asked[asked.length - 1]
    const lastAt = qas[qas.length - 1]?.at ?? topic.createdAt
    const projectTitle = typeof topic.title === 'string' && topic.title.trim() ? redactSecrets(topic.title.trim()) : slug

    topics.push({
      slug,
      title: projectTitle,
      scope: typeof topic.scope === 'string' ? redactSecrets(topic.scope.trim()) : '',
      count: asked.length,
      totalQas: qas.length,
      last: lastQa && typeof lastQa.q === 'string' ? redactSecrets(lastQa.q.trim()) : '',
      atMs: parseMs(lastAt),
      preparing: Boolean(topic.preparing),
      url: `${baseUrl}/${encodeURIComponent(slug)}/`
    })

    for (const qa of qas) {
      if (!Array.isArray(qa.blocks) || typeof qa.id !== 'string') continue
      qa.blocks.forEach((rawBlock, idx) => {
        const b = rawBlock as RawBlock | null
        if (!b || b.t !== 'view' || b.kind !== 'draw') return
        if (typeof b.kept !== 'string' || !b.kept.trim()) return
        if (typeof b.svg !== 'string' || !b.svg.trim()) return
        const thread = typeof qa.thread === 'string' ? qa.thread : ''
        models.push({
          slug,
          project: projectTitle,
          qa: qa.id as string,
          thread,
          i: idx,
          title: typeof b.title === 'string' ? redactSecrets(b.title.trim()) : '',
          alt: typeof b.alt === 'string' ? redactSecrets(b.alt.trim()) : '',
          atMs: parseMs(b.kept),
          url: `${baseUrl}/${encodeURIComponent(slug)}/#t=${encodeURIComponent(thread)}&q=${encodeURIComponent(qa.id as string)}&i=${idx}`
        })
      })
    }
  }

  topics.sort((a, b) => b.atMs - a.atMs)
  models.sort((a, b) => b.atMs - a.atMs)
  return {
    topics: topics.slice(0, MAX_TOPICS),
    models: models.slice(0, MAX_MODELS)
  }
}

type HealthResponse = {
  app?: unknown
  pid?: unknown
  backend?: unknown
  model?: unknown
}

async function probeServer(cfg: WorkerConfig): Promise<ServerStatus> {
  try {
    const res = await fetch(`${cfg.baseUrl}/__vl`, { signal: AbortSignal.timeout(700) })
    if (!res.ok) {
      return {
        online: false,
        port: cfg.port,
        baseUrl: cfg.baseUrl,
        pid: null,
        backend: cfg.backend,
        model: cfg.model,
        dataDir: cfg.dataDir,
        error: `Port ${cfg.port} returned HTTP ${res.status}`
      }
    }
    const body = (await res.json()) as HealthResponse
    if (body?.app !== APP_ID) {
      return {
        online: false,
        port: cfg.port,
        baseUrl: cfg.baseUrl,
        pid: null,
        backend: cfg.backend,
        model: cfg.model,
        dataDir: cfg.dataDir,
        error: `Port ${cfg.port} is occupied by another service`
      }
    }
    return {
      online: true,
      port: cfg.port,
      baseUrl: cfg.baseUrl,
      pid: typeof body.pid === 'number' ? body.pid : null,
      backend: typeof body.backend === 'string' && body.backend ? body.backend : cfg.backend,
      model: typeof body.model === 'string' ? body.model : cfg.model,
      dataDir: cfg.dataDir
    }
  } catch {
    return {
      online: false,
      port: cfg.port,
      baseUrl: cfg.baseUrl,
      pid: null,
      backend: cfg.backend,
      model: cfg.model,
      dataDir: cfg.dataDir
    }
  }
}

async function startServer(cfg: WorkerConfig): Promise<ServerStatus> {
  const current = await probeServer(cfg)
  if (current.online || current.error) return current

  if (!fs.existsSync(cfg.serveEntry)) {
    return { ...current, error: 'Missing local workbench entrypoint (app/serve.mjs)' }
  }

  fs.mkdirSync(cfg.dataDir, { recursive: true })
  const logFile = path.join(cfg.dataDir, 'server.log')
  const logFd = fs.openSync(logFile, 'a')
  try {
    const childEnv: NodeJS.ProcessEnv = {
      ...process.env,
      VIBE_LEARNING_HOME: cfg.dataDir,
      VIBE_LEARNING_PORT: String(cfg.port),
      VIBE_LEARNING_BACKEND: cfg.backend,
      VIBE_LEARNING_EFFORT: cfg.effort
    }
    if (cfg.model) childEnv.VIBE_LEARNING_MODEL = cfg.model
    else delete childEnv.VIBE_LEARNING_MODEL
    if (process.versions?.electron) childEnv.ELECTRON_RUN_AS_NODE = '1'

    const child = spawn(process.execPath, [cfg.serveEntry, 'run'], {
      cwd: cfg.dataDir,
      detached: true,
      windowsHide: true,
      shell: false,
      stdio: ['ignore', logFd, logFd],
      env: childEnv
    })
    child.unref()
  } finally {
    fs.closeSync(logFd)
  }

  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 150))
    const next = await probeServer(cfg)
    if (next.online) return next
    if (next.error) return next
  }

  return {
    ...current,
    error: `Timed out starting server on 127.0.0.1:${cfg.port}; check server.log in data directory`
  }
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException)?.code === 'EPERM'
  }
}

async function stopServer(cfg: WorkerConfig): Promise<ServerStatus> {
  const current = await probeServer(cfg)
  const pidInfo = readJsonFile<{ pid?: unknown; port?: unknown }>(path.join(cfg.dataDir, 'server.pid'))
  const filePid = pidInfo && Number(pidInfo.port) === cfg.port && typeof pidInfo.pid === 'number' ? pidInfo.pid : null

  if (!current.online && !isPidAlive(filePid ?? -1)) {
    return { ...current, online: false, pid: null }
  }

  if (current.online) {
    try {
      await fetch(`${cfg.baseUrl}/api/shutdown`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: cfg.baseUrl },
        body: '{}',
        signal: AbortSignal.timeout(1500)
      })
    } catch {
      // Fallback to PID termination below.
    }
  }

  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 100))
    const next = await probeServer(cfg)
    if (!next.online) return { ...next, pid: null }
  }

  const targetPid = current.pid ?? filePid
  if (targetPid && isPidAlive(targetPid)) {
    try {
      process.kill(targetPid)
    } catch {
      // Ignore already exited.
    }
    if (process.platform === 'win32' && isPidAlive(targetPid)) {
      execFile('taskkill', ['/PID', String(targetPid), '/T', '/F'], { windowsHide: true }, () => {})
    }
  }

  return {
    online: false,
    port: cfg.port,
    baseUrl: cfg.baseUrl,
    pid: null,
    backend: cfg.backend,
    model: cfg.model,
    dataDir: cfg.dataDir
  }
}

function launchBrowser(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:VL_OPEN_URL'],
        { windowsHide: true, env: { ...process.env, VL_OPEN_URL: url } },
        (err: Error | null) => resolve(!err)
      )
    } else {
      const opener = process.platform === 'darwin' ? 'open' : 'xdg-open'
      execFile(opener, [url], (err: Error | null) => resolve(!err))
    }
  })
}

async function buildSnapshot(orca: OrcaWorkerApi): Promise<WorkspaceSnapshot> {
  const cfg = await readWorkerConfig(orca)
  const status = await probeServer(cfg)
  const { topics, models } = scanLibrary(cfg.dataDir, cfg.baseUrl)
  return { status, topics, models, loadedAt: Date.now() }
}

export default function activate(orca: OrcaWorkerApi): void {
  const broadcast = async () => {
    const snap = await buildSnapshot(orca)
    orca.panels.post('vibe.state', snap)
    return snap
  }

  orca.settings.onDidChange(() => {
    void broadcast().catch((err: unknown) => orca.log(`settings refresh failed: ${String(err)}`))
  })

  orca.panels.handle('vibe.snapshot', async () => buildSnapshot(orca))

  orca.panels.handle('vibe.startServer', async () => {
    const cfg = await readWorkerConfig(orca)
    const status = await startServer(cfg)
    const { topics, models } = scanLibrary(cfg.dataDir, cfg.baseUrl)
    orca.panels.post('vibe.state', { status, topics, models, loadedAt: Date.now() })
    return status
  })

  orca.panels.handle('vibe.stopServer', async () => {
    const cfg = await readWorkerConfig(orca)
    const status = await stopServer(cfg)
    const { topics, models } = scanLibrary(cfg.dataDir, cfg.baseUrl)
    orca.panels.post('vibe.state', { status, topics, models, loadedAt: Date.now() })
    return status
  })

  orca.panels.handle('vibe.openTopic', async (input) => {
    const q = String(input?.question ?? '').trim()
    if (!q || q.length > 4000) {
      const err = new Error('Please enter a non-empty question (up to 4000 characters).') as Error & { code: string }
      err.code = 'invalid_params'
      throw err
    }

    const cfg = await readWorkerConfig(orca)
    const status = await startServer(cfg)
    if (!status.online) {
      const err = new Error(status.error || 'Unable to start local Vibe Learning server.') as Error & { code: string }
      err.code = 'unavailable'
      throw err
    }

    const res = await fetch(`${cfg.baseUrl}/api/new`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: cfg.baseUrl },
      body: JSON.stringify({ q }),
      signal: AbortSignal.timeout(5000)
    })
    const json = (await res.json()) as { slug?: unknown; error?: unknown }
    if (!res.ok || typeof json?.slug !== 'string' || !SLUG_RE.test(json.slug)) {
      const err = new Error(`Failed to create topic (HTTP ${res.status}).`) as Error & { code: string }
      err.code = 'action_failed'
      throw err
    }

    const slug = json.slug
    const url = `${cfg.baseUrl}/${slug}/`
    const askUrl = `${url}?ask=${encodeURIComponent(q)}`
    await orca.storage.set('lastOpenedUrl', askUrl)
    const { topics, models } = scanLibrary(cfg.dataDir, cfg.baseUrl)
    orca.panels.post('vibe.state', { status, topics, models, loadedAt: Date.now() })
    return { slug, url, askUrl, status }
  })

  orca.panels.handle('vibe.openInBrowser', async (input) => {
    const cfg = await readWorkerConfig(orca)
    const targetUrl = String(input?.url ?? '').trim()
    if (!isSafeLoopbackUrl(targetUrl, cfg.port)) {
      const err = new Error('Refused non-loopback or unexpected-port URL.') as Error & { code: string }
      err.code = 'invalid_params'
      throw err
    }
    const opened = await launchBrowser(targetUrl)
    return { opened, url: targetUrl }
  })

  orca.commands.register('vibe-learning.startServer', async () => {
    const cfg = await readWorkerConfig(orca)
    const status = await startServer(cfg)
    if (!status.online) return `Vibe Learning failed to start: ${status.error || 'unknown error'}`
    return `Vibe Learning running at ${status.baseUrl} (backend: ${status.backend})`
  })

  orca.commands.register('vibe-learning.stopServer', async () => {
    const cfg = await readWorkerConfig(orca)
    await stopServer(cfg)
    return `Vibe Learning server on port ${cfg.port} stopped.`
  })

  orca.commands.register('vibe-learning.openWorkbench', async () => {
    const cfg = await readWorkerConfig(orca)
    const status = await startServer(cfg)
    if (!status.online) return `Vibe Learning failed to start: ${status.error || 'unknown error'}`
    const opened = await launchBrowser(`${status.baseUrl}/`)
    return opened ? `Opened ${status.baseUrl}/` : `Server ready at ${status.baseUrl}/`
  })
}
