import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isInsideDir,
  filePath,
  isAllowedRequest,
  isAllowedVideoPath,
  unwrapWindowsShim,
  resolveBackendConfig,
  buildAgySettings,
  killAllRuns,
  CLAUDE_TOOLS,
  errorCode,
  toolStatus,
} from './serve.mjs';

test('isInsideDir and filePath prevent directory traversal and sibling prefix escape', () => {
  const base = path.join(os.tmpdir(), 'vl-proj-test');
  assert.equal(isInsideDir(path.join(base, 'files'), path.join(base, 'files', 'note.md')), true);
  assert.equal(isInsideDir(path.join(base, 'files'), path.join(base, 'files')), false);
  assert.equal(isInsideDir(path.join(base, 'files'), path.join(base, 'files2', 'note.md')), false);
  assert.equal(isInsideDir(path.join(base, 'files'), path.join(base, 'topic.json')), false);

  assert.equal(filePath(base, '../topic.json'), null);
  assert.equal(filePath(base, '..\\data\\qa\\1.json'), null);
  assert.ok(filePath(base, 'sub/notes.md')?.endsWith(path.join('files', 'sub', 'notes.md')));
});

test('isAllowedRequest enforces loopback Host, Origin, and JSON Content-Type', () => {
  const allowed = ['127.0.0.1:4178', 'localhost:4178'];
  assert.deepEqual(isAllowedRequest({ method: 'GET', headers: { host: '127.0.0.1:4178' } }, allowed), { ok: true });
  assert.deepEqual(isAllowedRequest({ method: 'GET', headers: { host: 'evil.example:4178' } }, allowed), { ok: false, code: 403, error: 'host' });
  assert.deepEqual(
    isAllowedRequest({ method: 'POST', headers: { host: '127.0.0.1:4178', origin: 'https://evil.example', 'content-type': 'application/json' } }, allowed),
    { ok: false, code: 403, error: 'origin' }
  );
  assert.deepEqual(
    isAllowedRequest({ method: 'POST', headers: { host: '127.0.0.1:4178', origin: 'http://127.0.0.1:4178', 'content-type': 'text/plain' } }, allowed),
    { ok: false, code: 415, error: 'type' }
  );
  assert.deepEqual(
    isAllowedRequest({ method: 'POST', headers: { host: '127.0.0.1:4178', origin: 'http://127.0.0.1:4178', 'content-type': 'application/json' } }, allowed),
    { ok: true }
  );
  assert.deepEqual(
    isAllowedRequest({ method: 'DELETE', headers: { host: 'localhost:4178', origin: 'http://localhost:4178' } }, allowed),
    { ok: true }
  );
});

test('unwrapWindowsShim resolves .exe and node .js targets without shell', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-shim-'));
  try {
    const exeTarget = path.join(tmp, 'node_modules', 'pkg', 'bin', 'cli.exe');
    fs.mkdirSync(path.dirname(exeTarget), { recursive: true });
    fs.writeFileSync(exeTarget, '');
    const exeCmd = path.join(tmp, 'cli.cmd');
    fs.writeFileSync(exeCmd, '@ECHO off\n"%dp0%\\node_modules\\pkg\\bin\\cli.exe" %*\n');
    assert.deepEqual(unwrapWindowsShim(exeCmd, '/usr/bin/node'), { command: exeTarget, prefixArgs: [] });

    const jsTarget = path.join(tmp, 'node_modules', 'pkg2', 'bin', 'cli.js');
    fs.mkdirSync(path.dirname(jsTarget), { recursive: true });
    fs.writeFileSync(jsTarget, '');
    const jsCmd = path.join(tmp, 'cli2.cmd');
    fs.writeFileSync(jsCmd, '@ECHO off\n"%_prog%" "%dp0%\\node_modules\\pkg2\\bin\\cli.js" %*\n');
    assert.deepEqual(unwrapWindowsShim(jsCmd, 'C:\\node\\node.exe'), { command: 'C:\\node\\node.exe', prefixArgs: [jsTarget] });

    const pnpmCmd = path.join(tmp, 'cli-pnpm.cmd');
    fs.writeFileSync(pnpmCmd, '@ECHO off\nnode "%~dp0\\node_modules\\pkg2\\bin\\cli.js" %*\n');
    assert.deepEqual(unwrapWindowsShim(pnpmCmd, 'C:\\node\\node.exe'), { command: 'C:\\node\\node.exe', prefixArgs: [jsTarget] });

    const yarnCmd = path.join(tmp, 'cli-yarn.cmd');
    fs.writeFileSync(yarnCmd, '@ECHO off\n"%basedir%\\node_modules\\pkg\\bin\\cli.exe" %*\n');
    assert.deepEqual(unwrapWindowsShim(yarnCmd, 'C:\\node\\node.exe'), { command: exeTarget, prefixArgs: [] });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('isAllowedVideoPath, CLAUDE_TOOLS, killAllRuns, and no cmd.exe checks pass', () => {
  assert.equal(isAllowedVideoPath(path.resolve(os.tmpdir(), 'lesson.mp4')), true);
  assert.equal(isAllowedVideoPath(path.resolve(os.tmpdir(), 'lesson.WEBM')), true);
  assert.equal(isAllowedVideoPath('relative/lesson.mp4'), false);
  assert.equal(isAllowedVideoPath(path.resolve(os.tmpdir(), 'secret.txt')), false);

  assert.ok(CLAUDE_TOOLS.learn[1].includes('Write(./files/**)'));

  const killed = [];
  const fakeRuns = new Map([
    ['a', new Set([{ kill: () => killed.push('r1') }, { kill: () => { throw new Error('boom'); } }])],
    ['b', new Set([{ kill: () => killed.push('r2') }])],
  ]);
  killAllRuns(fakeRuns);
  assert.deepEqual(killed, ['r1', 'r2']);

  const serveSrc = fs.readFileSync(new URL('./serve.mjs', import.meta.url), 'utf8');
  assert.equal(serveSrc.includes('cmd.exe'), false);
});

test('resolveBackendConfig selects available backend in auto mode and honors explicit overrides', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-backend-'));
  try {
    const fakeClaude = path.join(tmp, 'claude');
    const fakeAgy = path.join(tmp, 'agy');
    fs.writeFileSync(fakeClaude, '');
    fs.writeFileSync(fakeAgy, '');

    const autoCfg = resolveBackendConfig({ PATH: tmp, VIBE_LEARNING_CLAUDE_BIN: fakeClaude, VIBE_LEARNING_AGY_BIN: fakeAgy }, {}, 'linux');
    assert.equal(autoCfg.backend, 'agy');
    assert.equal(autoCfg.model, 'gemini-4-hydrogen');
    assert.equal(autoCfg.effort, 'high');
    assert.equal(autoCfg.binary?.command, fakeAgy);

    const claudeCfg = resolveBackendConfig({ PATH: '', VIBE_LEARNING_BACKEND: 'claude', VIBE_LEARNING_CLAUDE_BIN: fakeClaude }, {}, 'linux');
    assert.equal(claudeCfg.backend, 'claude');
    assert.equal(claudeCfg.model, 'opus');
    assert.equal(claudeCfg.binary?.command, fakeClaude);

    const customCfg = resolveBackendConfig({ PATH: '', VIBE_LEARNING_BACKEND: 'codex', VIBE_LEARNING_MODEL: 'gpt-5', VIBE_LEARNING_EFFORT: 'medium' }, {}, 'linux');
    assert.equal(customCfg.backend, 'codex');
    assert.equal(customCfg.model, 'gpt-5');
    assert.equal(customCfg.effort, 'medium');
    assert.equal(customCfg.binary, null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('buildAgySettings restricts writes to files/ and denies sensitive dotfiles', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-agy-'));
  try {
    const home = path.join(tmp, 'home');
    fs.mkdirSync(path.join(home, '.ssh'), { recursive: true });
    const cwd = path.join(tmp, 'topic');

    const learnCfg = JSON.parse(buildAgySettings(cwd, 'learn', false, home));
    assert.equal(learnCfg.allowNonWorkspaceAccess, false);
    assert.ok(learnCfg.permissions.deny.includes('command(*)'));
    assert.ok(learnCfg.permissions.deny.some((r) => r.includes('.ssh')));
    assert.ok(learnCfg.permissions.allow.some((r) => r.startsWith('write_file(') && r.endsWith('/files)')));

    const researchCfg = JSON.parse(buildAgySettings(cwd, 'research', true, home));
    assert.equal(researchCfg.allowNonWorkspaceAccess, true);
    assert.ok(researchCfg.permissions.deny.includes('write_file(*)'));
    assert.deepEqual(researchCfg.permissions.allow, ['read_url(*)']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('errorCode and toolStatus classify common CLI errors and tools', () => {
  assert.equal(errorCode('401 Unauthorized: not logged in'), 'session_expired');
  assert.equal(errorCode('429 RESOURCE_EXHAUSTED'), 'rate_limited');
  assert.equal(errorCode('ECONNREFUSED 127.0.0.1'), 'network');
  assert.equal(errorCode('context length exceeded'), 'prompt_too_large');
  assert.equal(errorCode('something else'), 'upstream_error');

  assert.equal(toolStatus('read_file', { AbsolutePath: 'C:\\demo\\a.ts' }), '在读 a.ts');
  assert.equal(toolStatus('search_web', { query: 'TCP handshake' }), '在网上搜「TCP handshake」');
});
