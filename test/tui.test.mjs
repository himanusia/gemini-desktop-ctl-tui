import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import {
  formatGdcError,
  renderFrame,
  resolveSlashCommand,
  stripAnsi,
  visibleLen,
} from '../src/render.mjs';

test('TUI binary prints version and help cleanly', () => {
  const bin = path.resolve(import.meta.dirname, '../bin/gemini-desktop-ctl-tui.mjs');
  const ver = execFileSync(process.execPath, [bin, '--version'], { encoding: 'utf8' });
  assert.match(ver, /gemini-desktop-ctl-tui 0\.3\.2/);
  const help = execFileSync(process.execPath, [bin, '--help'], { encoding: 'utf8' });
  assert.match(help, /Ctrl\+B/);
  assert.match(help, /Ctrl\+M/);
  assert.match(help, /Ctrl\+F/);
});

test('resolveSlashCommand matches Claude Code / OpenCode behavior', () => {
  // Partial /res + Enter immediately resolves to /resume
  assert.deepEqual(resolveSlashCommand('/res', 0), { type: 'command', cmd: '/resume', arg: '' });
  // /res with query passes query through
  assert.deepEqual(resolveSlashCommand('/res Audit Visual', 0), { type: 'command', cmd: '/resume', arg: 'Audit Visual' });
  // /new with no arg fills composer instead of submitting
  assert.deepEqual(resolveSlashCommand('/new', 0), { type: 'fill', input: '/new ' });
  // /new with prompt executes
  assert.deepEqual(resolveSlashCommand('/new build app', 0), { type: 'command', cmd: '/new', arg: 'build app' });
  // Unknown /... NEVER falls through as a chat prompt
  assert.deepEqual(resolveSlashCommand('/foobar', 0), { type: 'unknown', command: '/foobar' });
  // Normal text becomes a chat prompt
  assert.deepEqual(resolveSlashCommand('hello world', 0), { type: 'prompt', text: 'hello world' });
});

test('formatGdcError unwraps nested Orca background_unavailable JSON cleanly', () => {
  const raw = '{"ok":false,"error":"Orca RPC computer.click returned error: {\\"code\\":\\"background_unavailable\\",\\"message\\":\\"window 13011 of Gemini is on another Space\\"}"}';
  const formatted = formatGdcError(new Error(raw));
  assert.match(formatted, /another macOS Space/);
  assert.match(formatted, /Ctrl\+F/);
  assert.doesNotMatch(formatted, /"ok":false/);
});

test('renderFrame pins every row explicitly with zero newlines and never overflows cols', () => {
  const cols = 120;
  const rows = 32;
  const frame = renderFrame(
    {
      connected: true,
      activeChat: 'Ringkasan Riwayat Percakapan',
      currentModel: 'Neon',
      generating: false,
      approvalPending: false,
      restoreWindow: false,
      busyLabel: null,
      spinnerIdx: 0,
      sidebarOpen: true,
      sidebarIdx: 1,
      chats: Array.from({ length: 22 }, (_, i) => ({
        title: `Session Chat ${i + 1} with a very long title to test truncation`,
        selected: i === 0,
        inProgress: i < 5,
      })),
      messages: [
        { role: 'user', text: 'Test long message ' + 'x'.repeat(300), time: '20:40' },
        { role: 'system', level: 'error', text: 'Error: ' + 'y'.repeat(260), time: '20:40' },
      ],
      input: '/res',
      cursor: 4,
      focus: 'input',
      scrollOffset: 0,
      slashIdx: 0,
      modelModalOpen: false,
      modelIdx: 1,
    },
    cols,
    rows
  );

  // Zero raw newlines in frame -> impossible to scroll terminal buffer!
  assert.equal(frame.includes('\n'), false);

  // Verify Header on row 1, Composer on rows H-3..H-1, Footer on row H
  const rowMatches = [...frame.matchAll(/\x1b\[(\d+);1H\x1b\[2K([^\x1b]*(?:\x1b\[[0-9;?]*m[^\x1b]*)*)/g)];
  assert.equal(rowMatches.length, rows);
  for (const [, rowNumStr, content] of rowMatches) {
    const vlen = visibleLen(content);
    assert.ok(vlen <= cols, `Row ${rowNumStr} overflowed: ${vlen} > ${cols}`);
  }
  const plain = stripAnsi(frame);
  assert.match(plain, /Gemini Desktop/);
  assert.match(plain, /Composer/);
  assert.match(plain, /Commands/);
  assert.match(plain, /\/resume/);
  assert.match(plain, /Ctrl\+B Sidebar/);
});
