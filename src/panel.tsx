import './protocol'
import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Code,
  EmptyState,
  Heading,
  IconButton,
  Input,
  Link,
  List,
  ListItem,
  plugin,
  read,
  RelativeTime,
  Row,
  set,
  shell,
  Spinner,
  Stack,
  Tab,
  Tabs,
  Text,
  type PanelContext
} from 'orca'
import type { WorkspaceSnapshot } from './protocol'

const snapshot = atom<WorkspaceSnapshot | null>(null)
const question = atom('draftQuestion', '', { persist: 'plugin' })
const activeTab = atom<'topics' | 'models'>('activeTab', 'topics', { persist: 'plugin' })
const busy = atom(false)
const actionError = atom<string | null>(null)
const lastOpenedUrl = atom<string | null>(null)

async function refreshSnapshot(): Promise<void> {
  try {
    const next = await plugin.request('vibe.snapshot')
    set(snapshot, next)
    set(actionError, next.status.error ?? null)
  } catch (err) {
    set(actionError, err instanceof Error ? err.message : String(err))
  }
}

async function openUrl(url: string, viaPress: boolean): Promise<void> {
  set(lastOpenedUrl, url)
  if (viaPress) {
    try {
      const res = await shell.openExternal(url)
      if (res.opened || res.reason === 'cancelled') return
    } catch {
      // Fall through to worker fallback if external consent is unavailable.
    }
  }
  await plugin.request('vibe.openInBrowser', { url })
}

async function toggleServer(): Promise<void> {
  const cur = read(snapshot)
  set(busy, true)
  set(actionError, null)
  try {
    const status = cur?.status.online
      ? await plugin.request('vibe.stopServer')
      : await plugin.request('vibe.startServer')
    if (status.error) set(actionError, status.error)
    await refreshSnapshot()
  } catch (err) {
    set(actionError, err instanceof Error ? err.message : String(err))
  } finally {
    set(busy, false)
  }
}

async function openWithServer(targetUrl?: string): Promise<void> {
  const cur = read(snapshot)
  set(busy, true)
  set(actionError, null)
  try {
    let baseUrl = cur?.status.baseUrl ?? 'http://127.0.0.1:4178'
    if (!cur?.status.online) {
      const status = await plugin.request('vibe.startServer')
      baseUrl = status.baseUrl
      if (!status.online) {
        set(actionError, status.error ?? 'Failed to start local server.')
        return
      }
      await refreshSnapshot()
    }
    await openUrl(targetUrl ?? `${baseUrl}/`, true)
  } catch (err) {
    set(actionError, err instanceof Error ? err.message : String(err))
  } finally {
    set(busy, false)
  }
}

async function openWorkbench(): Promise<void> {
  await openWithServer()
}

async function createAndOpenTopic(viaPress: boolean): Promise<void> {
  const q = read(question).trim()
  if (!q) return
  set(busy, true)
  set(actionError, null)
  try {
    const created = await plugin.request('vibe.openTopic', { question: q })
    set(question, '')
    await openUrl(created.askUrl, viaPress)
    await refreshSnapshot()
  } catch (err) {
    set(actionError, err instanceof Error ? err.message : String(err))
  } finally {
    set(busy, false)
  }
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    plugin.on('vibe.state', (next) => {
      set(snapshot, next)
      if (next.status.error) set(actionError, next.status.error)
    })
  )
  void refreshSnapshot()
}

export default function Panel() {
  const snap = read(snapshot)
  const isBusy = read(busy)
  const err = read(actionError)
  const draft = read(question)
  const tab = read(activeTab)
  const recentUrl = read(lastOpenedUrl)

  if (!snap) {
    return (
      <Stack gap="md">
        <Row justify="between" align="center">
          <Heading level={2}>Vibe Learning</Heading>
          <Spinner label="正在加载本地学习工作台" />
        </Row>
        <Text muted size="sm">正在读取本机服务状态与学习项目…</Text>
      </Stack>
    )
  }

  const { status, topics, models } = snap
  const online = status.online
  const backendLabel = status.model ? `${status.backend} · ${status.model}` : status.backend

  return (
    <Stack gap="md">
      {/* 服务状态区 */}
      <Box padding="sm" gap="sm" border={online ? 'success' : true} radius="md" background="card">
        <Row justify="between" align="center" gap="xs">
          <Row gap="xs" align="center">
            <Heading level={2}>Vibe Learning</Heading>
            <Badge tone={online ? 'success' : 'neutral'}>{online ? '在线' : '未启动'}</Badge>
          </Row>
          <IconButton
            icon="refresh"
            label="刷新状态与项目"
            tooltip="刷新"
            size="xs"
            variant="ghost"
            disabled={isBusy}
            onPress={refreshSnapshot}
          />
        </Row>

        <Row justify="between" align="center" gap="xs" wrap>
          <Text size="xs" muted>
            {`127.0.0.1:${status.port} · ${backendLabel}`}
          </Text>
          {status.pid ? <Text size="xs" muted>{`PID ${status.pid}`}</Text> : null}
        </Row>

        <Row gap="xs" wrap>
          <Button
            size="sm"
            variant={online ? 'outline' : 'solid'}
            tone={online ? 'danger' : 'accent'}
            icon={online ? 'stop' : 'play'}
            disabled={isBusy}
            onPress={toggleServer}
          >
            {online ? '停止服务' : '启动服务'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            icon="open-external"
            disabled={isBusy}
            onPress={openWorkbench}
          >
            打开工作台
          </Button>
        </Row>
      </Box>

      {err ? (
        <Callout tone="danger" title="操作异常" icon="warning">
          <Text size="xs">{err}</Text>
        </Callout>
      ) : null}

      {/* 快速提问开新题 */}
      <Stack gap="xs">
        <Input
          label="想学什么"
          labelHidden
          placeholder="输入一句想学的问题，直接开新题…"
          value={draft}
          maxLength={4000}
          disabled={isBusy}
          onChange={(v) => set(question, v)}
          onSubmit={() => {
            void createAndOpenTopic(false)
          }}
        />
        <Row justify="between" align="center" gap="xs">
          <Button
            size="sm"
            variant="solid"
            tone="accent"
            icon="rocket"
            disabled={isBusy || !draft.trim()}
            onPress={() => createAndOpenTopic(true)}
          >
            开新题并打开
          </Button>
          {recentUrl ? (
            <Link href={recentUrl}>最近打开</Link>
          ) : (
            <Text size="xs" muted>AI 边讲边画</Text>
          )}
        </Row>
      </Stack>

      {/* 项目与思维模型列表 */}
      <Tabs
        label="学习数据视图"
        value={tab}
        onChange={(v) => set(activeTab, v === 'models' ? 'models' : 'topics')}
      >
        <Tab value="topics" label={`学习项目 (${topics.length})`} icon="book">
          {topics.length === 0 ? (
            <EmptyState
              icon="book"
              title="还没有学习项目"
              description="在上方输入一句想学的问题，或通过 Orca Bot 讲解后自动同步到这里。"
            />
          ) : (
            <List label="学习项目列表">
              {topics.map((t) => {
                const summary = [
                  `${t.count} 问答`,
                  t.preparing ? '开题中' : '',
                  t.last || t.scope
                ]
                  .filter(Boolean)
                  .join(' · ')
                return (
                  <ListItem
                    key={t.slug}
                    title={t.title}
                    description={summary}
                    icon="file-text"
                    onPress={() => openWithServer(t.url)}
                  >
                    {t.atMs > 0 ? <RelativeTime at={t.atMs} format="short" muted /> : null}
                  </ListItem>
                )
              })}
            </List>
          )}
        </Tab>

        <Tab value="models" label={`思维模型 (${models.length})`} icon="layers">
          {models.length === 0 ? (
            <EmptyState
              icon="layers"
              title="暂无思维模型"
              description="在学习页复述并点选「收进思维模型」后，会展示在这里。"
            />
          ) : (
            <List label="思维模型库">
              {models.map((m) => (
                <ListItem
                  key={`${m.slug}-${m.qa}-${m.i}`}
                  title={m.title || m.alt || m.project}
                  description={m.project}
                  icon="lightbulb"
                  onPress={() => openWithServer(m.url)}
                >
                  {m.atMs > 0 ? <RelativeTime at={m.atMs} format="short" muted /> : null}
                </ListItem>
              ))}
            </List>
          )}
        </Tab>
      </Tabs>

      {/* Bot 双向互通提示区 */}
      <Box padding="sm" gap="xs" border radius="md" background="muted">
        <Row gap="xs" align="center">
          <Text size="xs" weight="semibold">Orca Bot ↔ 网页共享数据目录</Text>
          <Badge tone="accent">双向互通</Badge>
        </Row>
        <Code>{status.dataDir}</Code>
        <Text size="xs" muted>
          Bot 与网页工作台读写同一份活数据，问答、备注与思维模型实时同步。
        </Text>
      </Box>
    </Stack>
  )
}
