import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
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
  assert.match(ver, /gemini-desktop-ctl-tui 0\.5\.0/);
  const help = execFileSync(process.execPath, [bin, '--help'], { encoding: 'utf8' });
  assert.match(help, /Ctrl\+P/);
  assert.match(help, /Ctrl\+M/);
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
