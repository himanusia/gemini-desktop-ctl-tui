import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMessageLines } from '../src/render.mjs';

test('formatMessageLines preserves bold across line wraps and strips raw **', () => {
  const text = 'Ini contoh **teks bold yang cukup panjang sehingga pasti terpotong ke baris berikutnya** dengan rapi.';
  const lines = formatMessageLines({ role: 'assistant', text }, 44);
  const joined = lines.join('\n');
  assert.ok(joined.includes('\x1b[1m'), 'expected ANSI bold escape');
  assert.ok(!joined.includes('**'), 'raw ** markers should not remain');
  assert.ok(lines.length >= 3, 'expected wrapped lines');
});

test('formatMessageLines renders italic, strike, inline code, and OSC 8 clickable links', () => {
  const text = 'Cek *miring*, ~~coret~~, `npm test`, dan [Orca Docs](https://orca.dev/docs).';
  const joined = formatMessageLines({ role: 'assistant', text }, 96).join('\n');
  assert.ok(joined.includes('\x1b[3m'), 'expected ANSI italic');
  assert.ok(joined.includes('\x1b[9m'), 'expected ANSI strikethrough');
  assert.ok(joined.includes('npm test'), 'expected inline code');
  assert.ok(joined.includes('\x1b]8;;https://orca.dev/docs\x07'), 'expected OSC 8 hyperlink');
});

test('formatMessageLines renders Markdown tables as Unicode box-drawing tables', () => {
  const text = '| Repo | Status |\n| --- | --- |\n| core | OK |\n| tui | v0.7.0 |';
  const joined = formatMessageLines({ role: 'assistant', text }, 80).join('\n');
  assert.ok(joined.includes('┌') && joined.includes('┬') && joined.includes('┐'), 'expected top border');
  assert.ok(joined.includes('├') && joined.includes('┼') && joined.includes('┤'), 'expected header divider');
  assert.ok(joined.includes('└') && joined.includes('┴') && joined.includes('┘'), 'expected bottom border');
});

test('formatMessageLines renders image cards, file chips, blockquotes, numbered lists, and code blocks', () => {
  const text = [
    '## Ringkasan',
    '> Catatan penting **tebal**',
    '1. Langkah pertama',
    '![Image: Diagram arsitektur]',
    '📎 tree-parser.mjs',
    '```js',
    'const ok = true; // ready',
    '```',
  ].join('\n');
  const joined = formatMessageLines({ role: 'assistant', text }, 80).join('\n');
  assert.ok(joined.includes('🖼 Image'), 'expected image card');
  assert.ok(joined.includes('📎'), 'expected file chip');
  assert.ok(joined.includes('▎'), 'expected blockquote bar');
  assert.ok(joined.includes('1.'), 'expected numbered list');
  assert.ok(joined.includes('const'), 'expected code block content');
});
