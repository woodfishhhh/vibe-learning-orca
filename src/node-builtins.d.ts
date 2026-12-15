// Minimal Node built-in declarations for `tsc -p .` without committing `node_modules/@types/node`.
// Orca's `.orca/types/tsconfig.json` pins `typeRoots` to `.orca/types`, so `node:*` modules
// and `process` are typed here for zero-dependency typechecking.

declare namespace NodeJS {
  interface ProcessEnv {
    [key: string]: string | undefined
  }
  interface ErrnoException extends Error {
    code?: string
  }
}

declare const process: {
  readonly env: NodeJS.ProcessEnv
  readonly platform: string
  readonly execPath: string
  readonly versions?: { readonly electron?: string }
  kill(pid: number, signal?: string | number): boolean
}

declare module 'node:fs' {
  export interface Dirent {
    name: string
    isDirectory(): boolean
    isFile(): boolean
  }
  export function existsSync(path: string): boolean
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void
  export function openSync(path: string, flags: string): number
  export function closeSync(fd: number): void
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function readdirSync(path: string): string[]
  export function readdirSync(path: string, options: { withFileTypes: true }): Dirent[]
  export function mkdtempSync(prefix: string): string
  export function writeFileSync(path: string, data: string): void
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void
}

declare module 'node:os' {
  export function homedir(): string
  export function tmpdir(): string
}

declare module 'node:path' {
  export function join(...paths: string[]): string
  export function resolve(...paths: string[]): string
  export function dirname(p: string): string
  export function relative(from: string, to: string): string
  export function isAbsolute(p: string): boolean
}

declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string
}

declare module 'node:net' {
  export interface Server {
    unref(): this
    on(event: string, listener: (...args: unknown[]) => void): this
    listen(port: number, host: string, cb: () => void): this
    address(): { port: number } | string | null
    close(cb?: (err?: Error) => void): this
  }
  export function createServer(): Server
}

declare module 'node:child_process' {
  export interface ChildProcess {
    unref(): void
  }
  export function spawn(
    command: string,
    args: readonly string[],
    options?: {
      cwd?: string
      detached?: boolean
      windowsHide?: boolean
      shell?: boolean
      stdio?: unknown[]
      env?: NodeJS.ProcessEnv
    }
  ): ChildProcess
  export function execFile(
    file: string,
    args: readonly string[],
    optionsOrCb: unknown,
    cb?: (error: Error | null) => void
  ): void
}
