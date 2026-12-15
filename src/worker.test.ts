import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { isInsideDir, isSafeLoopbackUrl, redactSecrets, scanLibrary } from './worker'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-worker-test-'))
  tempDirs.push(dir)
  return dir
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close((err) => (err ? reject(err) : resolve(port)))
    })
  })
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('security helpers validate paths, loopback URLs, and redact secrets', () => {
  const base = path.join(os.tmpdir(), 'vl-sec-base')
  assert.equal(isInsideDir(base, path.join(base, 'topic-a')), true)
  assert.equal(isInsideDir(base, base), false)
  assert.equal(isInsideDir(base, path.join(base, '..', 'escape')), false)

  assert.equal(isSafeLoopbackUrl('http://127.0.0.1:4178/demo/', 4178), true)
  assert.equal(isSafeLoopbackUrl('http://127.0.0.1:4178/demo/#t=rt1&q=q1&i=1', 4178), true)
  assert.equal(isSafeLoopbackUrl('http://localhost:4178/', 4178), true)
  assert.equal(isSafeLoopbackUrl('http://127.0.0.1:4178/demo/\r\ncalc', 4178), false)
  assert.equal(isSafeLoopbackUrl('http://127.0.0.1:4178/demo/\ncalc', 4178), false)
  assert.equal(isSafeLoopbackUrl('http://127.0.0.1:4178/demo/\0calc', 4178), false)
  assert.equal(isSafeLoopbackUrl('http://127.0.0.1:9999/', 4178), false)
  assert.equal(isSafeLoopbackUrl('https://example.com/', 4178), false)
  assert.equal(isSafeLoopbackUrl('file:///etc/passwd', 4178), false)

  const workerSource = fs.readFileSync(fileURLToPath(new URL('./worker.ts', import.meta.url)), 'utf8')
  assert.equal(workerSource.includes('cmd.exe'), false)

  assert.equal(redactSecrets('key sk-1234567890abcdef1234567890'), 'key [REDACTED_TOKEN]')
})

test('scanLibrary reads topics and kept models while excluding retell QAs from count', () => {
  const dir = makeTempDir()
  const slugDir = path.join(dir, 'tcp-handshake')
  fs.mkdirSync(path.join(slugDir, 'data', 'qa'), { recursive: true })
  fs.writeFileSync(
    path.join(slugDir, 'topic.json'),
    JSON.stringify({
      schema: 2,
      slug: 'tcp-handshake',
      title: 'TCP 握手 sk-1234567890abcdef1234567890',
      scope: '建立连接流程',
      createdAt: '2026-12-15T01:00:00.000Z'
    })
  )
  fs.writeFileSync(
    path.join(slugDir, 'data', 'qa', 'q1.json'),
    JSON.stringify({
      id: 'q1',
      at: '2026-12-15T01:01:00.000Z',
      q: '为什么需要三次握手？',
      blocks: [{ t: 'text', md: '因为要确认双方收发正常。' }]
    })
  )
  fs.writeFileSync(
    path.join(slugDir, 'data', 'qa', 'q2.json'),
    JSON.stringify({
      id: 'q2',
      at: '2026-12-15T01:02:00.000Z',
      q: '我复述一遍',
      thread: 'rt1',
      retell: { qa: 'q1' },
      blocks: [
        {
          t: 'view',
          kind: 'draw',
          title: '双向确认图',
          alt: '双方收发确认',
          kept: '2026-12-15T01:03:00.000Z',
          svg: '<svg viewBox="0 0 100 50"></svg>'
        }
      ]
    })
  )

  const res = scanLibrary(dir, 'http://127.0.0.1:4178')
  assert.equal(res.topics.length, 1)
  assert.equal(res.topics[0].count, 1)
  assert.equal(res.topics[0].totalQas, 2)
  assert.equal(res.topics[0].title, 'TCP 握手 [REDACTED_TOKEN]')
  assert.equal(res.models.length, 1)
  assert.equal(res.models[0].title, '双向确认图')
})

test('worker starts local server, creates a topic, refreshes snapshot, and stops cleanly', async () => {
  const dir = makeTempDir()
  const port = await getFreePort()
  const host = mockHost({
    settings: {
      backend: 'auto',
      model: '',
      effort: 'high',
      port,
      dataDir: dir
    }
  })

  const worker = await mountWorker(main, { host })
  try {
    const initial = await worker.request('vibe.snapshot')
    assert.equal(initial.status.online, false)
    assert.equal(initial.status.port, port)
    assert.deepEqual(initial.topics, [])

    await assert.rejects(() => worker.request('vibe.openTopic', { question: '   ' }))
    await assert.rejects(() => worker.request('vibe.openInBrowser', { url: 'https://evil.example/' }))

    const started = await worker.request('vibe.startServer')
    assert.equal(started.online, true)
    assert.equal(started.port, port)

    const created = await worker.request('vibe.openTopic', { question: '什么是事件循环？' })
    assert.ok(created.slug)
    assert.ok(created.url.startsWith(`http://127.0.0.1:${port}/`))

    const afterCreate = await worker.request('vibe.snapshot')
    assert.equal(afterCreate.status.online, true)
    assert.equal(afterCreate.topics.length, 1)

    const stopped = await worker.request('vibe.stopServer')
    assert.equal(stopped.online, false)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.request('vibe.stopServer').catch(() => {})
    await worker.deactivate()
  }
})
