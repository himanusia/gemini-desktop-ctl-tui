import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(__dirname, '../bin/gemini-desktop-ctl-tui.mjs');

test('TUI binary prints version and help cleanly', () => {
  const v = execFileSync(process.execPath, [BIN, '--version'], { encoding: 'utf8' }).trim();
  assert.match(v, /^gemini-desktop-ctl-tui 0\./);
  const h = execFileSync(process.execPath, [BIN, '--help'], { encoding: 'utf8' });
  assert.match(h, /\/chats/);
  assert.match(h, /\/acc/);
});
