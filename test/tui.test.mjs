import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { FastGeminiClient } from '../src/fast-client.mjs';
import {
  filterSessions,
  formatGdcError,
  renderFrame,
  resolveSlashCommand,
  stripAnsi,
  visibleLen,
} from '../src/render.mjs';

test('TUI binary prints version and help cleanly', () => {
  const bin = path.resolve(import.meta.dirname, '../bin/gemini-desktop-ctl-tui.mjs');
  const ver = execFileSync(process.execPath, [bin, '--version'], { encoding: 'utf8' });
  assert.match(ver, /gemini-desktop-ctl-tui 0\.6\.1/);
  const help = execFileSync(process.execPath, [bin, '--help'], { encoding: 'utf8' });
  assert.match(help, /Ctrl\+P/);
  assert.match(help, /Ctrl\+M/);
});

test('switching chats goes through the ctl, never through a remembered position', async () => {
  const client = new FastGeminiClient({ gdcBin: '/nonexistent' });
  const clicked = [];
  const calls = [];
  client._mods = { parserMod: { parseTree: () => [], extractSidebarChats: () => [{ title: 'Report B', index: 7 }] } };
  client._backend = { clickElement: async (i) => clicked.push(i), getAppState: async () => ({ snapshot: {} }) };
  client._extractStateFromSnapshot = () => ({ activeChat: { title: 'Report A' } });
  client.runCliJson = async (args) => {
    calls.push(args);
    return { ok: true, switchedTo: 'Report A' };
  };
  const res = await client.switchChat('Report');
  assert.deepEqual(clicked, []);
  assert.deepEqual(calls, [['switch-chat', 'Report']]);
  assert.equal(res.switchedTo, 'Report A');
});

test('resolveSlashCommand matches Claude Code / OpenCode behavior', () => {
  assert.deepEqual(resolveSlashCommand('/res', 0), { type: 'command', cmd: '/resume', arg: '' });
  assert.deepEqual(resolveSlashCommand('/new', 0), { type: 'fill', input: '/new ' });
  assert.deepEqual(resolveSlashCommand('/foobar', 0), { type: 'unknown', command: '/foobar' });
  assert.deepEqual(resolveSlashCommand('hello', 0), { type: 'prompt', text: 'hello' });
});

test('filterSessions filters real sessions case-insensitively', () => {
  const list = [{ title: 'Audit Visual Proyek Remedi' }, { title: 'Plupin Shop Rebuild' }];
  assert.equal(filterSessions(list, 'remedi').length, 1);
  assert.equal(filterSessions(list, '').length, 2);
});

test('formatGdcError unwraps nested Orca background_unavailable JSON', () => {
  const raw = '{"ok":false,"error":"Orca RPC computer.click returned error: {\\"code\\":\\"background_unavailable\\",\\"message\\":\\"window 13011 of Gemini is on another Space\\"}"}';
  const formatted = formatGdcError(new Error(raw));
  assert.match(formatted, /another macOS Space/);
  assert.match(formatted, /Ctrl\+F/);
});

test('renderFrame pins every row with zero newlines, centered layout, and session modal', () => {
  const cols = 120;
  const rows = 34;
  const frame = renderFrame(
    {
      connected: true,
      activeChat: 'Ringkasan Riwayat Percakapan',
      currentModel: 'Neon',
      cwd: '~/Code',
      generating: false,
      approvalPending: false,
      restoreWindow: false,
      busyLabel: null,
      spinnerIdx: 0,
      chats: [{ title: 'Ringkasan Riwayat Percakapan', selected: true }],
      messages: [
        { role: 'user', text: 'Cek semua sesi aktif' },
        { role: 'assistant', text: '## Ringkasan\n- Semua oke\n```js\nconst ok = true;\n```' },
      ],
      input: '',
      cursor: 0,
      scrollOffset: 0,
      slashIdx: 0,
      sessionModalOpen: true,
      sessionFilter: 'ring',
      sessionIdx: 0,
      modelModalOpen: false,
      modelIdx: 1,
    },
    cols,
    rows
  );

  assert.equal(frame.includes('\n'), false);
  const plain = stripAnsi(frame);
  assert.match(plain, /Sessions \(1\)/);
  assert.match(plain, /Ringkasan Riwayat Percakapan/);
  assert.match(plain, /ctrl\+p sessions/);
});

import fs from 'node:fs';
import os from 'node:os';
import { LocalCacheStore } from '../src/fast-client.mjs';

test('LocalCacheStore persists and loads per-session history cleanly', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gdc-tui-cache-'));
  const store = new LocalCacheStore(tmp);
  store.saveSessionHistory('Ringkasan Riwayat Percakapan', [
    { role: 'user', text: 'Halo' },
    { role: 'assistant', text: 'Halo juga' },
  ]);
  const loaded = store.loadSessionHistory('ringkasan riwayat percakapan');
  assert.equal(loaded.length, 2);
  assert.equal(loaded[1].text, 'Halo juga');
  fs.rmSync(tmp, { recursive: true, force: true });
});

import http from 'node:http';
import { OrcaNotifier } from '../src/orca-notify.mjs';

test('OrcaNotifier posts valid /hook/gemini payloads + headers + OSC title + BEL', async () => {
  const received = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      received.push({
        url: req.url,
        token: req.headers['x-orca-agent-hook-token'],
        params: Object.fromEntries(new URLSearchParams(body).entries()),
      });
      res.writeHead(200);
      res.end('ok');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  const stdoutChunks = [];
  const notifier = new OrcaNotifier({
    env: {
      ORCA_AGENT_HOOK_PORT: String(port),
      ORCA_AGENT_HOOK_TOKEN: 'test-token-123',
      ORCA_PANE_KEY: 'pane-abc',
      ORCA_TAB_ID: 'tab-1',
      ORCA_WORKTREE_ID: 'wt-1',
    },
    endpointPath: '/nonexistent/endpoint.env',
    writeStdout: (c) => stdoutChunks.push(c),
    bellEnabled: true,
  });

  const r1 = await notifier.notifyState('working', { chatTitle: 'Audit Remedi', message: 'Run audit' });
  assert.equal(r1.sent, true);
  const r2 = await notifier.notifyState('needs_input', { chatTitle: 'Audit Remedi', message: 'Allow folder?' });
  assert.equal(r2.sent, true);
  const r3 = await notifier.notifyState('done', { chatTitle: 'Audit Remedi', message: 'All passed' });
  assert.equal(r3.sent, true);

  server.close();
  assert.equal(received.length, 3);
  assert.equal(received[0].url, '/hook/gemini');
  assert.equal(received[0].token, 'test-token-123');
  assert.equal(JSON.parse(received[0].params.payload).hook_event_name, 'BeforeAgent');
  assert.equal(JSON.parse(received[1].params.payload).hook_event_name, 'Notification');
  assert.equal(JSON.parse(received[1].params.payload).notification_type, 'permission_prompt');
  assert.equal(JSON.parse(received[2].params.payload).hook_event_name, 'AfterAgent');
  assert.ok(stdoutChunks.some((c) => c.includes('\x1b]0;◐ Audit Remedi\x07')));
  assert.ok(stdoutChunks.includes('\x07'));
});

test('renderFrame renders Approval Modal, Question Picker Modal, and Error Banner without wrap', () => {
  const base = {
    connected: true,
    activeChat: 'Test Session',
    currentModel: 'Neon',
    cwd: '~/Code',
    generating: false,
    restoreWindow: true,
    chats: [],
    messages: [{ role: 'assistant', text: 'Waiting for your choice.' }],
    input: '',
    cursor: 0,
  };

  const approvalFrame = renderFrame({
    ...base,
    approvalPending: true,
    approvalModalOpen: true,
    approval: {
      pending: true,
      context: 'Allow access to /Users/mac/Code/project?',
      buttons: [{ index: 42, label: 'Allow once' }, { index: 43, label: 'Allow always' }],
      denyButtons: [{ index: 44, label: 'Deny' }],
    },
  }, 110, 32);
  assert.ok(approvalFrame.includes('Permission Required'));
  assert.ok(approvalFrame.includes('Allow once'));
  assert.ok(approvalFrame.includes('Deny'));
  assert.ok(!approvalFrame.includes('\n'));

  const qFrame = renderFrame({
    ...base,
    questionPending: true,
    questionModalOpen: true,
    question: {
      pending: true,
      question: 'Which environment should we deploy?',
      multiSelect: false,
      options: [
        { index: 51, label: 'Staging', selected: false },
        { index: 52, label: 'Production', selected: false },
      ],
      submitButton: { index: 53, label: 'Submit' },
    },
  }, 110, 32);
  assert.ok(qFrame.includes('Gemini Question'));
  assert.ok(qFrame.includes('Staging'));
  assert.ok(!qFrame.includes('\n'));

  const errFrame = renderFrame({
    ...base,
    sessionError: { hasError: true, message: 'Session ended unexpectedly', retryButton: { index: 60, label: 'Try again' } },
  }, 110, 32);
  assert.ok(errFrame.includes('Session ended unexpectedly'));
  assert.ok(errFrame.includes('/retry'));
  assert.ok(!errFrame.includes('\n'));
});


test('gemini-oneshot prints help cleanly for headless -p subagent usage', () => {
  const help = execFileSync(process.execPath, [path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'bin', 'gemini-oneshot.mjs'), '--help'], { encoding: 'utf8' });
  assert.match(help, /Usage: gemini -p/);
  assert.match(help, /--tg-confirm/);
});
