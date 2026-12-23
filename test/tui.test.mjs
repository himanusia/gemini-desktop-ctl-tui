import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { renderFrame, stripAnsi } from '../src/render.mjs';

test('TUI binary prints version and help cleanly', () => {
  const bin = path.resolve(import.meta.dirname, '../bin/gemini-desktop-ctl-tui.mjs');
  const ver = execFileSync(process.execPath, [bin, '--version'], { encoding: 'utf8' });
  assert.match(ver, /gemini-desktop-ctl-tui 0\.3\.0/);
  const help = execFileSync(process.execPath, [bin, '--help'], { encoding: 'utf8' });
  assert.match(help, /Ctrl\+B/);
  assert.match(help, /Ctrl\+M/);
});

test('renderFrame renders header, sidebar, markdown transcript, composer, and model modal', () => {
  const frame = renderFrame(
    {
      connected: true,
      activeChat: 'Audit Visual Proyek Remedi',
      currentModel: 'Neon',
      generating: false,
      approvalPending: false,
      busyLabel: null,
      spinnerIdx: 0,
      sidebarOpen: true,
      sidebarIdx: 0,
      chats: [{ title: 'Audit Visual Proyek Remedi', selected: true, inProgress: true }],
      messages: [
        { role: 'user', text: 'Halo Gemini', time: '20:00' },
        { role: 'assistant', text: '## Ringkasan\n- **Status** oke\n```js\nconst x = 1;\n```', model: 'Neon', time: '20:00' },
      ],
      input: '/m',
      cursor: 2,
      focus: 'input',
      scrollOffset: 0,
      slashIdx: 0,
      modelModalOpen: true,
      modelIdx: 1,
    },
    110,
    32
  );
  const plain = stripAnsi(frame);
  assert.match(plain, /Gemini Desktop/);
  assert.match(plain, /SESSIONS/);
  assert.match(plain, /Audit Visual Proyek Remedi/);
  assert.match(plain, /Select Gemini Desktop Model/);
  assert.match(plain, /Helium/);
  assert.match(plain, /Neon/);
  assert.match(plain, /Carbon/);
});
