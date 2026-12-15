import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import * as panel from './panel'
import type { ServerStatus, WorkspaceSnapshot } from './protocol'

let view: TestPanel | undefined
afterEach(() => view?.unmount())

const NOW = 1797312000000

function makeStatus(online: boolean): ServerStatus {
  return {
    online,
    port: 4178,
    baseUrl: 'http://127.0.0.1:4178',
    pid: online ? 4242 : null,
    backend: 'agy',
    model: 'gemini-4-hydrogen',
    dataDir: '~/.vibe-learning'
  }
}

function makeSnapshot(online: boolean): WorkspaceSnapshot {
  return {
    status: makeStatus(online),
    topics: [
      {
        slug: 'tcp-handshake',
        title: 'TCP 三次握手',
        scope: '为什么建立连接需要三次',
        count: 3,
        totalQas: 4,
        last: '为什么两次不够？',
        atMs: NOW - 60000,
        preparing: false,
        url: 'http://127.0.0.1:4178/tcp-handshake/'
      }
    ],
    models: [
      {
        slug: 'tcp-handshake',
        project: 'TCP 三次握手',
        qa: 'q1',
        thread: 'rt1',
        i: 1,
        title: '双向确认模型',
        alt: '客户端与服务端互相确认收发能力',
        atMs: NOW - 30000,
        url: 'http://127.0.0.1:4178/tcp-handshake/#t=rt1&q=q1&i=1'
      }
    ],
    loadedAt: NOW
  }
}

test('renders empty state when no topics exist', async () => {
  const host = mockHost({
    requests: {
      'vibe.snapshot': () => ({
        status: makeStatus(false),
        topics: [],
        models: [],
        loadedAt: NOW
      })
    }
  })
  view = await mount(panel, { host })
  assert.ok(view.find({ text: '未启动' }))
  assert.ok(view.find({ label: '还没有学习项目' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('toggles server, creates new topic, opens item, and updates on vibe.state post', async () => {
  let online = false
  const host = mockHost({
    requests: {
      'vibe.snapshot': () => makeSnapshot(online),
      'vibe.startServer': () => {
        online = true
        return makeStatus(true)
      },
      'vibe.stopServer': () => {
        online = false
        return makeStatus(false)
      },
      'vibe.openTopic': ({ question }: { question: string }) => {
        online = true
        return {
          slug: 'http-cache',
          url: 'http://127.0.0.1:4178/http-cache/',
          askUrl: `http://127.0.0.1:4178/http-cache/?ask=${encodeURIComponent(question)}`,
          status: makeStatus(true)
        }
      }
    }
  })

  view = await mount(panel, { host })
  assert.ok(view.find({ text: '未启动' }))
  assert.ok(view.find({ label: 'TCP 三次握手' }))

  await view.press({ text: '启动服务' })
  assert.ok(view.find({ text: '在线' }))

  await view.type({ label: '想学什么' }, 'HTTP 强缓存和协商缓存')
  await view.press({ text: '开新题并打开' })
  assert.equal(view.valueOf({ label: '想学什么' }), '')
  assert.equal(host.callsOf('shell.openExternal').length, 1)

  await view.select({ label: '学习数据视图' }, 'models')
  assert.ok(view.find({ label: '双向确认模型' }))

  await view.press({ label: '双向确认模型' })
  assert.equal(host.callsOf('shell.openExternal').length, 2)

  // Worker state broadcast updates the panel live.
  await view.post('vibe.state', makeSnapshot(false))
  assert.ok(view.find({ text: '未启动' }))

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('shows error callout and avoids opening browser when startServer fails on item click', async () => {
  const host = mockHost({
    requests: {
      'vibe.snapshot': () => makeSnapshot(false),
      'vibe.startServer': () => ({
        ...makeStatus(false),
        error: 'Port 4178 occupied'
      })
    }
  })

  view = await mount(panel, { host })
  await view.press({ label: 'TCP 三次握手' })
  assert.ok(view.find({ text: 'Port 4178 occupied' }))
  assert.equal(host.callsOf('shell.openExternal').length, 0)

  await view.select({ label: '学习数据视图' }, 'models')
  await view.press({ label: '双向确认模型' })
  assert.ok(view.find({ text: 'Port 4178 occupied' }))
  assert.equal(host.callsOf('shell.openExternal').length, 0)

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})
