// Shared panel <-> worker contract for Vibe Learning.
export {}

export type TopicSummary = {
  slug: string
  title: string
  scope: string
  count: number
  totalQas: number
  last: string
  atMs: number
  preparing: boolean
  url: string
}

export type ModelSummary = {
  slug: string
  project: string
  qa: string
  thread: string
  i: number
  title: string
  alt: string
  atMs: number
  url: string
}

export type ServerStatus = {
  online: boolean
  port: number
  baseUrl: string
  pid: number | null
  backend: string
  model: string
  dataDir: string
  error?: string
}

export type WorkspaceSnapshot = {
  status: ServerStatus
  topics: TopicSummary[]
  models: ModelSummary[]
  loadedAt: number
}

declare module 'orca' {
  interface PluginRequests {
    /** Reads local server health, projects, and saved mental models. */
    'vibe.snapshot': { output: WorkspaceSnapshot }
    /** Starts the local Vibe Learning HTTP workbench if not already running. */
    'vibe.startServer': { output: ServerStatus }
    /** Stops the local Vibe Learning HTTP workbench. */
    'vibe.stopServer': { output: ServerStatus }
    /** Ensures the server is running, creates a new topic from `question`, and returns its URL. */
    'vibe.openTopic': {
      input: { question: string }
      output: { slug: string; url: string; askUrl: string; status: ServerStatus }
    }
    /** Fallback browser opener for validated loopback URLs when host shell API is unavailable. */
    'vibe.openInBrowser': {
      input: { url: string }
      output: { opened: boolean; url: string }
    }
  }

  interface PluginPanelEvents {
    /** Broadcast whenever server state or local library data updates. */
    'vibe.state': WorkspaceSnapshot
  }
}
