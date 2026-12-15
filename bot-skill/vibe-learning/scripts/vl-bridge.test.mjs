#!/usr/bin/env node
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findServeJs, parseFlags, listAll, readProject, saveQa, redactSecrets } from './vl-bridge.mjs';
import { checkTopic, listTopics, listModels } from '../../../app/render.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BRIDGE = path.join(HERE, 'vl-bridge.mjs');

test('findServeJs resolves app/serve.mjs from repository, env override, and Orca current hash layout', () => {
  const autoPath = findServeJs({});
  assert.equal(autoPath, path.resolve(HERE, '..', '..', '..', 'app', 'serve.mjs'));
  assert.equal(fs.existsSync(autoPath), true);
  assert.equal(findServeJs({ VIBE_LEARNING_SERVE_JS: '/custom/serve.mjs' }), '/custom/serve.mjs');

  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-find-serve-'));
  try {
    const appData = path.join(tmpHome, 'AppDataRoaming');
    const hash = 'a'.repeat(64);
    const pluginDir = path.join(appData, 'orca', 'plugins', 'github.woodfishhhh.vibe-learning');
    const targetServe = path.join(pluginDir, hash, 'app', 'serve.mjs');
    fs.mkdirSync(path.dirname(targetServe), { recursive: true });
    fs.writeFileSync(path.join(pluginDir, 'current'), `${hash}\n`, 'utf8');
    fs.writeFileSync(targetServe, '// mock\n', 'utf8');

    const resolvedWin = findServeJs({ APPDATA: appData }, tmpHome, 'win32', '/nonexistent/serve.mjs');
    assert.equal(resolvedWin, targetServe);

    const xdgHome = path.join(tmpHome, 'xdg');
    const linuxPlugin = path.join(xdgHome, 'orca', 'plugins', 'vibe-learning', 'current', 'app', 'serve.mjs');
    fs.mkdirSync(path.dirname(linuxPlugin), { recursive: true });
    fs.writeFileSync(linuxPlugin, '// mock\n', 'utf8');
    const resolvedLinux = findServeJs({ XDG_CONFIG_HOME: xdgHome }, tmpHome, 'linux', '/nonexistent/serve.mjs');
    assert.equal(resolvedLinux, linuxPlugin);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('vl-bridge save-qa, read, list, secret redaction, and CLI work end-to-end', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-bridge-test-'));
  try {
    const cfg = { root: tmpRoot, port: 4199, host: '127.0.0.1', base: 'http://127.0.0.1:4199', serveJs: '' };

    // 1. save-qa creates topic.json + main QA compatible with render.mjs checkTopic & listTopics
    const svg1 = '<svg viewBox="0 0 720 240"><rect x="20" y="20" width="200" height="80" rx="8" style="fill:var(--accent-soft)"/><text x="120" y="65" text-anchor="middle">TCP 握手</text></svg>';
    const mainRes = saveQa({
      config: cfg,
      slug: 'tcp-handshake',
      title: 'TCP 三次握手',
      scope: '搞懂为什么必须是三次而不是两次',
      brief: '双方都要确认自己的发送和接收能力正常。',
      starters: ['为什么两次握手会出问题？'],
      question: 'TCP 为什么需要三次握手？',
      blocks: [
        { t: 'text', md: '核心规律：**三次握手**确认双方的发与收都正常。' },
        { t: 'view', kind: 'draw', title: '三次握手确认模型', alt: '客户端和服务端互发 SYN 与 ACK', svg: svg1 },
      ],
    });
    assert.equal(mainRes.ok, true);
    assert.equal(mainRes.slug, 'tcp-handshake');

    // 2. save-qa with anchorQa creates valid side-note thread
    const noteRes = saveQa({
      config: cfg,
      slug: 'tcp-handshake',
      question: 'ACK 是什么？',
      anchorQa: mainRes.id,
      anchorText: '三次握手',
      blocks: [
        { t: 'text', md: '**ACK** 是确认收到对方序号的标记位。' },
        { t: 'view', kind: 'draw', title: 'ACK 确认号', alt: 'ack=seq+1', svg: '<svg viewBox="0 0 300 120"><text x="20" y="50">ack = seq + 1</text></svg>' },
      ],
    });
    assert.ok(noteRes.thread);

    // 3. save-qa with retellQa + kept writes model that listModels & listAll discover
    const retellRes = saveQa({
      config: cfg,
      slug: 'tcp-handshake',
      question: '我复述一遍：两次握手无法确认客户端的接收能力。',
      retellQa: mainRes.id,
      kept: true,
      blocks: [
        { t: 'text', md: '主干讲对了，补充：第二次握手其实确认了服务端收发和客户端发送，缺的是确认服务端能收客户端的确认。' },
        { t: 'view', kind: 'draw', title: 'TCP 双向能力确认模型', alt: '修正后三次握手模型', svg: svg1 },
      ],
    });
    assert.ok(retellRes.thread.startsWith('rt'));

    // 4. Verify compatibility with app/render.mjs checkTopic / listTopics / listModels
    const lint = checkTopic(path.join(tmpRoot, 'tcp-handshake'));
    assert.deepEqual(lint.errors, [], `checkTopic errors: ${lint.errors.join('; ')}`);
    assert.deepEqual(lint.warnings, [], `checkTopic warnings: ${lint.warnings.join('; ')}`);

    const upstreamTopics = listTopics(tmpRoot);
    assert.equal(upstreamTopics.length, 1);
    assert.equal(upstreamTopics[0].count, 2);
    const upstreamModels = listModels(tmpRoot);
    assert.equal(upstreamModels.length, 1);
    assert.equal(upstreamModels[0].title, 'TCP 双向能力确认模型');

    // 5. Verify bridge list & read + secret redaction
    const listed = listAll({ config: cfg });
    assert.equal(listed.topics.length, 1);
    assert.equal(listed.models.length, 1);
    assert.equal(listed.models[0].title, 'TCP 双向能力确认模型');

    const readOut = readProject('tcp-handshake', { config: cfg });
    assert.equal(readOut.mainQas.length, 1);
    assert.equal(readOut.threads.length, 2);
    assert.equal(readOut.threads[0].kind, 'note');
    assert.equal(readOut.threads[0].anchor.text, '三次握手');
    assert.equal(readOut.threads[1].kind, 'retell');

    // 6. Verify secret rejection on save-qa (including scope, starters, anchorText) & mutual exclusion
    assert.throws(() => saveQa({
      config: cfg,
      slug: 'tcp-handshake',
      question: '包含敏感 token sk-1234567890abcdef1234567890',
      blocks: [{ t: 'text', md: 'test' }],
    }), /疑似密钥/);
    assert.throws(() => saveQa({
      config: cfg,
      slug: 'tcp-handshake',
      question: '正常问题',
      scope: 'password=supersecretvalue123',
      blocks: [{ t: 'text', md: 'test' }],
    }), /疑似密钥/);
    assert.throws(() => saveQa({
      config: cfg,
      slug: 'tcp-handshake',
      question: '正常问题',
      starters: ['Bearer abcdefghijklmnopqrstuvwxyz123456'],
      blocks: [{ t: 'text', md: 'test' }],
    }), /疑似密钥/);
    assert.throws(() => saveQa({
      config: cfg,
      slug: 'tcp-handshake',
      question: '正常问题',
      anchorQa: mainRes.id,
      anchorText: 'ghp_abcdefghijklmnopqrstuvwxyz123456',
      blocks: [{ t: 'text', md: 'test' }],
    }), /疑似密钥/);
    assert.throws(() => saveQa({
      config: cfg,
      slug: 'tcp-handshake',
      question: '互斥参数测试',
      anchorQa: mainRes.id,
      retellQa: mainRes.id,
      blocks: [{ t: 'text', md: 'test' }],
    }), /不能同时使用/);
    assert.equal(redactSecrets('token=ghp_abcdefghijklmnopqrstuvwxyz123456'), 'token=[REDACTED_TOKEN]');

    // 7. Verify boolean flags (--with-svg, --kept) do not swallow positional slug
    const parsedRead = parseFlags(['--with-svg', 'tcp-handshake']);
    assert.equal(parsedRead.flags['with-svg'], true);
    assert.deepEqual(parsedRead.pos, ['tcp-handshake']);
    const parsedKept = parseFlags(['--kept', 'extra-pos']);
    assert.equal(parsedKept.flags.kept, true);
    assert.deepEqual(parsedKept.pos, ['extra-pos']);

    const cliRead = JSON.parse(execFileSync(process.execPath, [
      BRIDGE, 'read', '--with-svg', 'tcp-handshake',
    ], {
      encoding: 'utf8',
      env: { ...process.env, VIBE_LEARNING_HOME: tmpRoot, VIBE_LEARNING_PORT: '4199' },
    }));
    assert.equal(cliRead.ok, true);
    assert.ok(cliRead.mainQas[0].blocks[1].svg.includes('<svg'));

    // 8. Verify CLI invocation end-to-end with temp env & --blocks-file
    const blocksFile = path.join(tmpRoot, 'cli-blocks.json');
    fs.writeFileSync(blocksFile, JSON.stringify([
      { t: 'text', md: 'CLI 写入的讲解。' },
      { t: 'view', kind: 'draw', title: 'CLI 图', alt: '测试图', svg: svg1 },
    ]), 'utf8');
    const cliOut = JSON.parse(execFileSync(process.execPath, [
      BRIDGE, 'save-qa',
      '--slug', 'cli-topic',
      '--title', 'CLI 测试主题',
      '--question', 'CLI 问题',
      '--blocks-file', blocksFile,
    ], {
      encoding: 'utf8',
      env: { ...process.env, VIBE_LEARNING_HOME: tmpRoot, VIBE_LEARNING_PORT: '4199' },
    }));
    assert.equal(cliOut.ok, true);
    const cliList = JSON.parse(execFileSync(process.execPath, [BRIDGE, 'list'], {
      encoding: 'utf8',
      env: { ...process.env, VIBE_LEARNING_HOME: tmpRoot, VIBE_LEARNING_PORT: '4199' },
    }));
    assert.equal(cliList.topics.length, 2);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
