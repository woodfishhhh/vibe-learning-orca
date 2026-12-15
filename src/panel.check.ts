import { defineCheck } from 'orca/testing'

const NOW = 1797312000000

export default defineCheck({
  empty: {
    requests: {
      'vibe.snapshot': () => ({
        status: {
          online: false,
          port: 4178,
          baseUrl: 'http://127.0.0.1:4178',
          pid: null,
          backend: 'auto',
          model: '',
          dataDir: '~/.vibe-learning'
        },
        topics: [],
        models: [],
        loadedAt: NOW
      })
    }
  },
  running: {
    requests: {
      'vibe.snapshot': () => ({
        status: {
          online: true,
          port: 4178,
          baseUrl: 'http://127.0.0.1:4178',
          pid: 12345,
          backend: 'agy',
          model: 'gemini-4-hydrogen',
          dataDir: '~/.vibe-learning'
        },
        topics: [
          {
            slug: 'tcp-handshake',
            title: 'TCP 三次握手',
            scope: '为什么建立连接必须是三次',
            count: 4,
            totalQas: 5,
            last: '为什么两次握手无法防止历史连接？',
            atMs: NOW - 180000,
            preparing: false,
            url: 'http://127.0.0.1:4178/tcp-handshake/'
          },
          {
            slug: 'event-loop',
            title: 'JavaScript 事件循环',
            scope: '宏任务、微任务与渲染帧的关系',
            count: 2,
            totalQas: 2,
            last: 'Promise.then 为什么比 setTimeout 先执行？',
            atMs: NOW - 3600000,
            preparing: false,
            url: 'http://127.0.0.1:4178/event-loop/'
          }
        ],
        models: [
          {
            slug: 'tcp-handshake',
            project: 'TCP 三次握手',
            qa: 'q1',
            thread: 'rt1',
            i: 1,
            title: '双向发收能力确认模型',
            alt: '客户端与服务端互相确认序列号',
            atMs: NOW - 120000,
            url: 'http://127.0.0.1:4178/tcp-handshake/#t=rt1&q=q1&i=1'
          }
        ],
        loadedAt: NOW
      })
    }
  },
  error: {
    requests: {
      'vibe.snapshot': () => ({
        status: {
          online: false,
          port: 4178,
          baseUrl: 'http://127.0.0.1:4178',
          pid: null,
          backend: 'claude',
          model: 'opus',
          dataDir: '~/.vibe-learning',
          error: 'Port 4178 is occupied by another service'
        },
        topics: [],
        models: [],
        loadedAt: NOW
      })
    }
  }
})
