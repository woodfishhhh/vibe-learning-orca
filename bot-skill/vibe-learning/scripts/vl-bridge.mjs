#!/usr/bin/env node
/**
 * Vibe Learning 双向数据桥接 CLI（零依赖，仅 Node 内置模块）
 * 用于 Orca Bot 与本地 Vibe Learning 网页工作台共享同一份数据真源（~/.vibe-learning/）。
 *
 * 子命令：
 *   list [--with-svg]
 *   read <slug> [--with-svg]
 *   ensure-server
 *   open-topic <question>
 *   save-qa --slug <slug> --question <q> (--blocks-file <path> | --blocks-json <json>) [选项]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
export const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
export const KINDS = ['draw', 'steps', 'tree', 'web', 'flow', 'compare', 'cause', 'analogy', 'layers', 'instance', 'timeline', 'scale', 'formula'];
export const WREL = ['contains', 'partOf', 'isa', 'kind', 'needs', 'usedBy', 'causes', 'because', 'contrast', 'extends', 'example'];
export const DEFAULT_LEARNER = '没有特别说明。当他从零学起：讲真概念、真术语，每个术语紧跟一句大白话；图上的字写成完整的话，不用暗号式的缩写。';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function orcaPluginRoots(env = process.env, homeDir = os.homedir(), platform = process.platform) {
  const roots = [];
  if (platform === 'win32') {
    roots.push(env.APPDATA ? path.join(env.APPDATA, 'orca', 'plugins') : path.join(homeDir, 'AppData', 'Roaming', 'orca', 'plugins'));
  } else if (platform === 'darwin') {
    roots.push(path.join(homeDir, 'Library', 'Application Support', 'orca', 'plugins'));
  } else {
    if (env.XDG_CONFIG_HOME) roots.push(path.join(env.XDG_CONFIG_HOME, 'orca', 'plugins'));
    roots.push(path.join(homeDir, '.config', 'orca', 'plugins'));
  }
  roots.push(path.join(homeDir, '.orca', 'plugins'));
  return [...new Set(roots.filter(Boolean))];
}

const DEFAULT_REPO_SERVE_JS = path.resolve(HERE, '..', '..', '..', 'app', 'serve.mjs');

export function findServeJs(
  env = process.env,
  homeDir = os.homedir(),
  platform = process.platform,
  repoServeJs = DEFAULT_REPO_SERVE_JS
) {
  if (env.VIBE_LEARNING_SERVE_JS) return env.VIBE_LEARNING_SERVE_JS;

  const candidates = [repoServeJs].filter(Boolean);

  for (const pluginRoot of orcaPluginRoots(env, homeDir, platform)) {
    try {
      for (const entry of fs.readdirSync(pluginRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (entry.name === 'vibe-learning' || entry.name.endsWith('.vibe-learning')) {
          const pluginDir = path.join(pluginRoot, entry.name);
          const currentFile = path.join(pluginDir, 'current');
          try {
            if (fs.existsSync(currentFile) && fs.statSync(currentFile).isFile()) {
              const hash = fs.readFileSync(currentFile, 'utf8').trim();
              if (/^[a-f0-9]{16,128}$/i.test(hash)) {
                candidates.push(path.join(pluginDir, hash, 'app', 'serve.mjs'));
              }
            }
          } catch {
            // Ignore unreadable current pointer file.
          }
          candidates.push(path.join(pluginDir, 'current', 'app', 'serve.mjs'));
          candidates.push(path.join(pluginDir, 'app', 'serve.mjs'));
        }
      }
    } catch {
      // Ignore missing or unreadable Orca plugins root.
    }
  }

  candidates.push(
    path.join(homeDir, 'vibe-learning', 'app', 'serve.mjs'),
    path.join(homeDir, 'vibe-learning', 'serve.mjs')
  );

  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

export function getConfig(env = process.env) {
  const root = env.VIBE_LEARNING_HOME || env.VISUAL_LEARNING_HOME || path.join(os.homedir(), '.vibe-learning');
  const port = Number(env.VIBE_LEARNING_PORT || env.VISUAL_LEARNING_PORT) || 4178;
  const host = '127.0.0.1';
  const base = `http://${host}:${port}`;
  const serveJs = findServeJs(env);
  return { root, port, host, base, serveJs };
}

const str = (v) => typeof v === 'string' && v.trim().length > 0;
const arr = (v) => (Array.isArray(v) ? v : []);

function isInsideDir(baseDir, targetPath) {
  const b = path.resolve(baseDir);
  const t = path.resolve(targetPath);
  const rel = path.relative(b, t);
  return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\b(sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
  /(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi,
  /((?:password|passwd|secret|api_?key|access_?token|refresh_?token|private_?key|cookie)\s*[:=]\s*["']?)[^\s"',;]{6,}/gi,
];

export function redactSecrets(input) {
  if (typeof input !== 'string') return input;
  let out = input;
  out = out.replace(SECRET_PATTERNS[0], '[REDACTED_PRIVATE_KEY]');
  out = out.replace(SECRET_PATTERNS[1], '[REDACTED_TOKEN]');
  out = out.replace(SECRET_PATTERNS[2], '$1[REDACTED_TOKEN]');
  out = out.replace(SECRET_PATTERNS[3], '$1[REDACTED]');
  return out;
}

export function containsSecret(input) {
  if (typeof input !== 'string') return false;
  return SECRET_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(input);
  });
}

function redactDeep(val) {
  if (typeof val === 'string') return redactSecrets(val);
  if (Array.isArray(val)) return val.map(redactDeep);
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (/^(token|secret|password|passwd|cookie|apiKey|privateKey)$/i.test(k) && typeof v === 'string') {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactDeep(v);
      }
    }
    return out;
  }
  return val;
}

function topicDirs(root) {
  try {
    return fs.readdirSync(root).filter((d) => SLUG_RE.test(d) && fs.existsSync(path.join(root, d, 'topic.json')));
  } catch {
    return [];
  }
}

function readQAs(root, slug) {
  const qaDir = path.join(root, slug, 'data', 'qa');
  try {
    return fs.readdirSync(qaDir)
      .filter((n) => n.endsWith('.json'))
      .map((n) => readJson(path.join(qaDir, n)))
      .filter((q) => q && str(q.q))
      .sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? '')));
  } catch {
    return [];
  }
}

function qaPlainText(qa) {
  return arr(qa?.blocks)
    .map((b) => {
      if (b?.t === 'text') return b.md || '';
      if (b?.t === 'view' && b.kind === 'steps') {
        return arr(b.steps).map((s) => s?.say || s?.md || '').filter(Boolean).join(' ');
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');
}

export function listAll(opts = {}) {
  const cfg = opts.config || getConfig();
  const withSvg = Boolean(opts.withSvg);
  const topics = [];
  const models = [];

  for (const slug of topicDirs(cfg.root)) {
    const topic = readJson(path.join(cfg.root, slug, 'topic.json')) || {};
    const qas = readQAs(cfg.root, slug);
    const retold = new Set(qas.filter((q) => q.retell && q.thread).map((q) => q.thread));
    const asked = qas.filter((q) => !retold.has(q.thread) && !q.lesson);
    const last = asked[asked.length - 1];
    topics.push({
      slug,
      title: str(topic.title) ? redactSecrets(topic.title) : slug,
      scope: str(topic.scope) ? redactSecrets(topic.scope) : '',
      count: asked.length,
      totalQas: qas.length,
      last: last ? redactSecrets(last.q) : '',
      at: qas[qas.length - 1]?.at || topic.createdAt || '',
      preparing: Boolean(topic.preparing),
      url: `${cfg.base}/${slug}/`,
    });

    for (const qa of qas) {
      arr(qa.blocks).forEach((b, i) => {
        if (b?.t !== 'view' || b.kind !== 'draw' || !str(b.kept) || !str(b.svg)) return;
        models.push({
          slug,
          project: str(topic.title) ? redactSecrets(topic.title) : slug,
          qa: qa.id,
          thread: qa.thread || '',
          i,
          title: str(b.title) ? redactSecrets(b.title) : '',
          alt: str(b.alt) ? redactSecrets(b.alt) : '',
          at: b.kept,
          url: `${cfg.base}/${slug}/#t=${encodeURIComponent(qa.thread || '')}&q=${encodeURIComponent(qa.id)}&i=${i}`,
          ...(withSvg ? { svg: b.svg } : { svgLength: b.svg.length }),
        });
      });
    }
  }

  topics.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  models.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { ok: true, root: cfg.root, baseUrl: cfg.base, topics, models };
}

export function readProject(slug, opts = {}) {
  const cfg = opts.config || getConfig();
  const withSvg = Boolean(opts.withSvg);
  if (!SLUG_RE.test(String(slug ?? ''))) {
    throw new Error(`非法项目 slug：${slug}`);
  }
  const dir = path.join(cfg.root, slug);
  if (!isInsideDir(cfg.root, dir)) {
    throw new Error(`非法项目路径：${slug}`);
  }
  const topicFile = path.join(dir, 'topic.json');
  const topic = readJson(topicFile);
  if (!topic) {
    throw new Error(`找不到项目：${slug}`);
  }
  const qas = readQAs(cfg.root, slug);
  const qaMap = new Map(qas.map((q) => [q.id, q]));

  const formatBlock = (b) => {
    const out = redactDeep(b);
    if (!withSvg && out && typeof out === 'object' && typeof out.svg === 'string') {
      out.svgLength = out.svg.length;
      delete out.svg;
    }
    return out;
  };

  const formatQa = (qa) => ({
    id: qa.id,
    at: qa.at,
    q: redactSecrets(qa.q),
    ...(qa.thread ? { thread: qa.thread } : {}),
    ...(qa.anchor ? { anchor: redactDeep(qa.anchor) } : {}),
    ...(qa.retell ? { retell: redactDeep(qa.retell) } : {}),
    ...(qa.color ? { color: qa.color } : {}),
    ...(qa.interrupted ? { interrupted: true } : {}),
    ...(Array.isArray(qa.marks) && qa.marks.length ? { marks: redactDeep(qa.marks) } : {}),
    ...(Array.isArray(qa.qmarks) && qa.qmarks.length ? { qmarks: redactDeep(qa.qmarks) } : {}),
    blocks: arr(qa.blocks).map(formatBlock),
  });

  const mainQas = [];
  const threadOrder = [];
  const threadMap = new Map();
  for (const qa of qas) {
    const t = qa.thread || '';
    if (!t) {
      mainQas.push(formatQa(qa));
      continue;
    }
    if (!threadMap.has(t)) {
      const entry = {
        thread: t,
        kind: qa.retell ? 'retell' : 'note',
        ...(qa.anchor ? { anchor: redactDeep(qa.anchor), parentThread: qaMap.get(qa.anchor.qa)?.thread || '' } : {}),
        ...(qa.retell ? { retell: redactDeep(qa.retell) } : {}),
        ...(qa.color ? { color: qa.color } : {}),
        qas: [],
      };
      threadMap.set(t, entry);
      threadOrder.push(entry);
    }
    threadMap.get(t).qas.push(formatQa(qa));
  }

  const filesDir = path.join(dir, 'files');
  let files = [];
  try {
    files = fs.readdirSync(filesDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => {
        const st = fs.statSync(path.join(filesDir, e.name));
        return { name: e.name, size: st.size, mtime: new Date(st.mtimeMs).toISOString() };
      });
  } catch { /* no files */ }

  return {
    ok: true,
    slug,
    url: `${cfg.base}/${slug}/`,
    topic: redactDeep(topic),
    mainQas,
    threads: threadOrder,
    files,
  };
}

export function validateSvg(svg, label) {
  if (typeof svg !== 'string' || !/^\s*<svg[\s>]/i.test(svg)) {
    throw new Error(`${label}：svg 必须是完整的 <svg> 标签`);
  }
  if (!/viewBox\s*=/.test(svg)) {
    throw new Error(`${label}：svg 缺少 viewBox 属性`);
  }
  if (svg.length > 30000) {
    throw new Error(`${label}：svg 超过 30KB 限制`);
  }
  if (/<(?:script|image|foreignObject)\b/i.test(svg) || /\son[a-z]+\s*=/i.test(svg)) {
    throw new Error(`${label}：svg 禁止包含 script、image、foreignObject 或事件属性`);
  }
}

export function validateBlocks(blocks) {
  if (!Array.isArray(blocks) || !blocks.length) {
    throw new Error('blocks 必须是非空数组');
  }
  blocks.forEach((b, idx) => {
    const at = `第 ${idx + 1} 块`;
    if (!b || typeof b !== 'object' || !['text', 'view', 'saved', 'img', 'fold'].includes(b.t)) {
      throw new Error(`${at}：t 只能是 text / view / saved / img / fold`);
    }
    if (b.t === 'text' && !str(b.md)) throw new Error(`${at}：text 缺少非空 md`);
    if (b.t === 'saved' && !str(b.path)) throw new Error(`${at}：saved 缺少 path`);
    if (b.t === 'img' && !(Array.isArray(b.items) && b.items.length && b.items.every((it) => str(it?.src)))) {
      throw new Error(`${at}：img 需要包含有效的 items`);
    }
    if (b.t === 'fold' && (!str(b.title) || !str(b.md))) {
      throw new Error(`${at}：fold 需要 title 和 md`);
    }
    if (b.t !== 'view') return;
    if (!KINDS.includes(b.kind)) {
      throw new Error(`${at}：未知 kind「${b.kind}」，只能是 ${KINDS.join(' / ')}`);
    }
    const k = b.kind;
    if (k === 'draw') {
      validateSvg(b.svg, `${at}(draw)`);
      if (b.kept != null && typeof b.kept !== 'string') {
        throw new Error(`${at}(draw)：kept 必须是 ISO 时间字符串`);
      }
    } else if (k === 'steps') {
      const steps = arr(b.steps);
      if (steps.length < 2) throw new Error(`${at}(steps)：至少需要 2 步`);
      if (typeof b.svg === 'string') {
        validateSvg(b.svg, `${at}(steps)`);
        steps.forEach((s, si) => {
          if (!str(s?.say) && !str(s?.md)) throw new Error(`${at}(steps) 第 ${si + 1} 步缺少 say 或 md`);
        });
        const marks = [...b.svg.matchAll(/data-step=(?:"([^"]*)"|'([^']*)')/g)].map((m) => m[1] ?? m[2]);
        if (!marks.length) throw new Error(`${at}(steps)：svg 里缺少 data-step 标记`);
        for (const v of marks) {
          const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(v);
          if (!m) throw new Error(`${at}(steps)：data-step「${v}」格式只能为 N 或 N-M`);
          if (+m[1] < 1 || +m[1] > steps.length || (m[2] != null && +m[2] < +m[1])) {
            throw new Error(`${at}(steps)：data-step「${v}」超出 1..${steps.length}`);
          }
        }
      } else {
        steps.forEach((s, si) => validateSvg(s?.svg, `${at}(steps) 第 ${si + 1} 步`));
      }
    } else if (k === 'tree' && !str(b.root?.name)) {
      throw new Error(`${at}(tree)：root 缺少 name`);
    } else if (k === 'web') {
      if (!str(b.center?.name) || !arr(b.links).length) throw new Error(`${at}(web)：缺少 center.name 或 links`);
      for (const l of arr(b.links)) {
        if (!WREL.includes(l?.rel)) throw new Error(`${at}(web)：非法 rel「${l?.rel}」`);
      }
    } else if (k === 'flow' && !arr(b.steps).length) {
      throw new Error(`${at}(flow)：steps 不能为空`);
    } else if (k === 'compare') {
      const n = arr(b.items).length;
      if (n < 2) throw new Error(`${at}(compare)：items 至少 2 项`);
      for (const r of arr(b.rows)) {
        if (arr(r?.values).length !== n) throw new Error(`${at}(compare)：行「${r?.aspect}」values 数量与 items 不一致`);
      }
    } else if (k === 'cause' && arr(b.chain).length < 2) {
      throw new Error(`${at}(cause)：chain 至少 2 环`);
    } else if (k === 'analogy' && (!arr(b.pairs).length || !str(b.breaks))) {
      throw new Error(`${at}(analogy)：缺少 pairs 或 breaks`);
    } else if (k === 'layers' && arr(b.layers).length < 2) {
      throw new Error(`${at}(layers)：layers 至少 2 层`);
    } else if (k === 'instance' && !str(b.code) && !arr(b.rows).length) {
      throw new Error(`${at}(instance)：需要 code 或 rows`);
    } else if (k === 'timeline' && !arr(b.events).length) {
      throw new Error(`${at}(timeline)：events 不能为空`);
    } else if (k === 'scale' && !arr(b.items).every((it) => Number.isFinite(Number(it?.value)))) {
      throw new Error(`${at}(scale)：items.value 必须为数字`);
    } else if (k === 'formula' && !str(b.tex)) {
      throw new Error(`${at}(formula)：缺少 tex`);
    }
  });
}

function defaultLearner(root) {
  const p = readJson(path.join(root, 'profile.json'));
  return str(p?.learner) ? p.learner.trim() : DEFAULT_LEARNER;
}

export function saveQa(opts) {
  const cfg = opts.config || getConfig();
  const slug = String(opts.slug ?? '').trim();
  if (!SLUG_RE.test(slug)) throw new Error(`非法项目 slug（仅允许小写字母、数字和连字符）：${slug}`);
  const question = String(opts.question ?? '').trim();
  if (!question) throw new Error('question 不能为空');
  if (str(opts.anchorQa) && str(opts.retellQa)) {
    throw new Error('--anchor-qa 与 --retell-qa 不能同时使用');
  }

  const rawBlocks = opts.blocks;
  const serialized = [
    JSON.stringify(rawBlocks),
    question,
    opts.title || '',
    opts.scope || '',
    opts.brief || '',
    JSON.stringify(opts.starters || []),
    opts.anchorText || '',
  ].join('\n');
  if (containsSecret(serialized)) {
    throw new Error('检测到疑似密钥/Token/私钥内容，已拒绝写入共享学习库');
  }

  const blocks = structuredClone(rawBlocks);
  if (opts.kept) {
    const drawIndices = [];
    blocks.forEach((b, i) => {
      if (b?.t === 'view' && b.kind === 'draw') drawIndices.push(i);
    });
    if (drawIndices.length) {
      const targetIdx = drawIndices[drawIndices.length - 1];
      if (!blocks[targetIdx].kept) blocks[targetIdx].kept = new Date().toISOString();
    }
  }
  validateBlocks(blocks);

  const dir = path.join(cfg.root, slug);
  if (!isInsideDir(cfg.root, dir)) throw new Error(`非法项目路径：${slug}`);
  const topicPath = path.join(dir, 'topic.json');
  let topic = readJson(topicPath);
  const nowIso = new Date().toISOString();
  const plainQ = question.replace(/\s+/g, ' ');
  const fallbackTitle = plainQ.length > 24 ? plainQ.slice(0, 24) + '…' : plainQ;

  if (!topic) {
    topic = {
      schema: 2,
      slug,
      title: str(opts.title) ? opts.title.trim().slice(0, 40) : fallbackTitle,
      scope: str(opts.scope) ? opts.scope.trim().slice(0, 300) : '',
      learner: defaultLearner(cfg.root),
      sources: [],
      brief: str(opts.brief) ? opts.brief.trim().slice(0, 12000) : '',
      starters: Array.isArray(opts.starters) ? opts.starters.filter(str).map((s) => s.trim().slice(0, 200)).slice(0, 4) : [],
      createdAt: nowIso,
    };
  } else {
    if (!Number.isInteger(topic.schema)) topic.schema = 2;
    topic.slug = slug;
    if (!str(topic.learner)) topic.learner = defaultLearner(cfg.root);
    if (str(opts.title)) topic.title = opts.title.trim().slice(0, 40);
    else if (!str(topic.title)) topic.title = fallbackTitle;
    if (str(opts.scope)) topic.scope = opts.scope.trim().slice(0, 300);
    if (str(opts.brief)) topic.brief = opts.brief.trim().slice(0, 12000);
    if (Array.isArray(opts.starters) && opts.starters.length) {
      topic.starters = opts.starters.filter(str).map((s) => s.trim().slice(0, 200)).slice(0, 4);
    }
    delete topic.preparing;
  }
  fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
  writeJsonAtomic(topicPath, topic);

  const id = str(opts.id) ? opts.id.trim() : ('q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  if (!ID_RE.test(id)) throw new Error(`非法 QA id：${id}`);

  let thread = str(opts.thread) ? opts.thread.trim() : undefined;
  let anchor;
  let retell;

  if (str(opts.anchorQa)) {
    const aqaId = opts.anchorQa.trim();
    if (!ID_RE.test(aqaId)) throw new Error(`非法 anchor-qa id：${aqaId}`);
    const srcQa = readJson(path.join(dir, 'data', 'qa', `${aqaId}.json`));
    if (!srcQa) throw new Error(`找不到要挂载备注的原问答：${aqaId}`);
    const anchorText = str(opts.anchorText) ? opts.anchorText.trim() : qaPlainText(srcQa).slice(0, 24);
    if (!anchorText) throw new Error('anchor-text 不能为空');
    const full = qaPlainText(srcQa);
    const idx = full.indexOf(anchorText);
    const start = idx >= 0 ? idx : 0;
    const end = idx >= 0 ? idx + anchorText.length : anchorText.length;
    anchor = { qa: aqaId, start, end, text: anchorText };
    if (!thread) thread = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  }

  if (str(opts.retellQa)) {
    const rqaId = opts.retellQa.trim();
    if (!ID_RE.test(rqaId)) throw new Error(`非法 retell-qa id：${rqaId}`);
    const srcQa = readJson(path.join(dir, 'data', 'qa', `${rqaId}.json`));
    if (!srcQa) throw new Error(`找不到要复述的原问答：${rqaId}`);
    retell = { qa: rqaId };
    if (!thread) thread = 'rt' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  }

  const qa = {
    id,
    at: nowIso,
    q: question,
    ...(thread ? { thread } : {}),
    ...(anchor ? { anchor } : {}),
    ...(retell ? { retell } : {}),
    blocks,
  };
  const qaFile = path.join(dir, 'data', 'qa', `${id}.json`);
  writeJsonAtomic(qaFile, qa);

  const hashPart = thread ? `#t=${encodeURIComponent(thread)}&q=${encodeURIComponent(id)}` : `#q=${encodeURIComponent(id)}`;
  return {
    ok: true,
    slug,
    id,
    thread: thread || '',
    file: qaFile,
    url: `${cfg.base}/${slug}/${hashPart}`,
  };
}

async function checkServer(base) {
  try {
    const r = await fetch(`${base}/__vl`, { signal: AbortSignal.timeout(800) });
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.app === 'vibe-learning' ? j : 'other';
  } catch {
    return null;
  }
}

export async function ensureServer(opts = {}) {
  const cfg = opts.config || getConfig();
  let st = await checkServer(cfg.base);
  if (st === 'other') {
    throw new Error(`端口 ${cfg.port} 已被其他程序占用`);
  }
  if (st) {
    return { ok: true, online: true, started: false, url: `${cfg.base}/`, pid: st.pid, port: cfg.port };
  }
  if (!fs.existsSync(cfg.serveJs)) {
    throw new Error(`找不到服务端入口：${cfg.serveJs}`);
  }
  fs.mkdirSync(cfg.root, { recursive: true });
  const logFile = path.join(cfg.root, 'server.log');
  const logFd = fs.openSync(logFile, 'a');
  const child = spawn(process.execPath, [cfg.serveJs, 'run'], {
    cwd: os.homedir(),
    detached: true,
    windowsHide: true,
    shell: false,
    stdio: ['ignore', logFd, logFd],
    env: {
      ...process.env,
      VIBE_LEARNING_HOME: cfg.root,
      VIBE_LEARNING_PORT: String(cfg.port),
    },
  });
  child.unref();
  fs.closeSync(logFd);

  for (let i = 0; i < 65; i++) {
    await new Promise((r) => setTimeout(r, 150));
    st = await checkServer(cfg.base);
    if (st && st !== 'other') {
      return { ok: true, online: true, started: true, url: `${cfg.base}/`, pid: st.pid, port: cfg.port };
    }
  }
  throw new Error(`Vibe Learning 服务启动超时，请查看日志：${logFile}`);
}

export async function openTopic(question, opts = {}) {
  const cfg = opts.config || getConfig();
  const q = String(question ?? '').trim();
  if (!q) throw new Error('open-topic 需要提供非空问题');
  await ensureServer({ config: cfg });
  const r = await fetch(`${cfg.base}/api/new`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: cfg.base },
    body: JSON.stringify({ q }),
    signal: AbortSignal.timeout(5000),
  });
  const j = await r.json();
  if (!r.ok || !j?.slug) {
    throw new Error(`创建学习项目失败（HTTP ${r.status}）：${JSON.stringify(j)}`);
  }
  return {
    ok: true,
    slug: j.slug,
    url: `${cfg.base}/${j.slug}/`,
    askUrl: `${cfg.base}/${j.slug}/?ask=${encodeURIComponent(q)}`,
  };
}

const BOOL_FLAGS = new Set(['with-svg', 'kept']);

export function parseFlags(args) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) {
      pos.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    if (eq > 0) {
      flags[a.slice(2, eq)] = a.slice(eq + 1);
    } else {
      const k = a.slice(2);
      if (BOOL_FLAGS.has(k)) {
        flags[k] = true;
        continue;
      }
      const next = args[i + 1];
      if (next != null && !next.startsWith('--')) {
        flags[k] = next;
        i++;
      } else {
        flags[k] = true;
      }
    }
  }
  return { flags, pos };
}

function usage() {
  return [
    '用法：node vl-bridge.mjs <command> [options]',
    '  list [--with-svg]                         列出共享库全部项目与思维模型',
    '  read <slug> [--with-svg]                  读取指定项目完整问答树与备注（脱敏）',
    '  ensure-server                             确保 127.0.0.1:4178 服务在线',
    '  open-topic <question>                     新建网页项目并返回可点击链接',
    '  save-qa --slug <slug> --question <q> (--blocks-file <path> | --blocks-json <json>)',
    '          [--title <t>] [--scope <s>] [--brief <b>] [--thread <tid>]',
    '          [--anchor-qa <id> --anchor-text <text>] [--retell-qa <id>] [--kept]',
  ].join('\n');
}

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  if (!cmd || cmd === '-h' || cmd === '--help') {
    console.log(usage());
    return;
  }
  const { flags, pos } = parseFlags(argv.slice(1));
  const cfg = getConfig();

  if (cmd === 'list') {
    console.log(JSON.stringify(listAll({ config: cfg, withSvg: Boolean(flags['with-svg']) }), null, 2));
    return;
  }
  if (cmd === 'read') {
    const slug = pos[0] || flags.slug;
    if (!slug) throw new Error('read 需要提供 <slug>');
    console.log(JSON.stringify(readProject(slug, { config: cfg, withSvg: Boolean(flags['with-svg']) }), null, 2));
    return;
  }
  if (cmd === 'ensure-server') {
    console.log(JSON.stringify(await ensureServer({ config: cfg }), null, 2));
    return;
  }
  if (cmd === 'open-topic') {
    const question = pos.join(' ').trim() || (typeof flags.question === 'string' ? flags.question : '');
    console.log(JSON.stringify(await openTopic(question, { config: cfg }), null, 2));
    return;
  }
  if (cmd === 'save-qa') {
    let blocks;
    if (typeof flags['blocks-json'] === 'string') {
      blocks = JSON.parse(flags['blocks-json']);
    } else if (typeof flags['blocks-file'] === 'string') {
      const raw = flags['blocks-file'] === '-'
        ? fs.readFileSync(0, 'utf8')
        : fs.readFileSync(flags['blocks-file'], 'utf8');
      blocks = JSON.parse(raw.replace(/^\uFEFF/, ''));
    } else {
      throw new Error('save-qa 需要 --blocks-file <json> 或 --blocks-json <json>');
    }
    let starters;
    if (typeof flags['starters-file'] === 'string') {
      starters = JSON.parse(fs.readFileSync(flags['starters-file'], 'utf8').replace(/^\uFEFF/, ''));
    }
    const res = saveQa({
      config: cfg,
      slug: flags.slug || pos[0],
      question: flags.question,
      blocks,
      title: typeof flags.title === 'string' ? flags.title : undefined,
      scope: typeof flags.scope === 'string' ? flags.scope : undefined,
      brief: typeof flags.brief === 'string' ? flags.brief : undefined,
      starters,
      thread: typeof flags.thread === 'string' ? flags.thread : undefined,
      anchorQa: typeof flags['anchor-qa'] === 'string' ? flags['anchor-qa'] : undefined,
      anchorText: typeof flags['anchor-text'] === 'string' ? flags['anchor-text'] : undefined,
      retellQa: typeof flags['retell-qa'] === 'string' ? flags['retell-qa'] : undefined,
      kept: Boolean(flags.kept),
      id: typeof flags.id === 'string' ? flags.id : undefined,
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  throw new Error(`未知子命令：${cmd}\n${usage()}`);
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  main().catch((err) => {
    console.error(JSON.stringify({ ok: false, error: err?.message || String(err) }));
    process.exit(1);
  });
}
