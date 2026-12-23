/**
 * OpenCode / Claude Code style full-screen ANSI 24-bit renderer (Catppuccin Mocha)
 * for gemini-desktop-ctl-tui v0.6.1. Zero external dependencies.
 */

const ESC = '\x1b[';
export const ANSI = {
  altOn: '\x1b[?1049h',
  altOff: '\x1b[?1049l',
  syncStart: '\x1b[?2026h',
  syncEnd: '\x1b[?2026l',
  hideCursor: '\x1b[?25l',
  showCursor: '\x1b[?25h',
  clear: '\x1b[2J\x1b[H',
  clearLine: '\x1b[2K',
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  italic: '\x1b[3m',
  underline: '\x1b[4m',
  strike: '\x1b[9m',
  fg: (r, g, b) => `\x1b[38;2;${r};${g};${b}m`,
  bg: (r, g, b) => `\x1b[48;2;${r};${g};${b}m`,
  moveTo: (row, col) => `${ESC}${row};${col}H`,
};

// Catppuccin Mocha — clean OpenCode / Claude Code surfaces
export const THEME = {
  bright: ANSI.fg(245, 247, 255),
  text: ANSI.fg(205, 214, 244),        // #cdd6f4
  subtext: ANSI.fg(166, 173, 200),     // #a6adc8
  muted: ANSI.fg(108, 112, 134),       // #6c7086
  dimBorder: ANSI.fg(58, 60, 78),      // #3a3c4e
  border: ANSI.fg(69, 71, 90),         // #45475a
  borderFocus: ANSI.fg(137, 180, 250), // #89b4fa
  blue: ANSI.fg(137, 180, 250),        // #89b4fa
  lavender: ANSI.fg(180, 190, 254),    // #b4befe
  mauve: ANSI.fg(203, 166, 247),       // #cba6f7
  teal: ANSI.fg(148, 226, 213),        // #94e2d5
  green: ANSI.fg(166, 227, 161),       // #a6e3a1
  yellow: ANSI.fg(249, 226, 175),      // #f9e2af
  red: ANSI.fg(243, 139, 168),         // #f38ba8
  peach: ANSI.fg(250, 179, 135),       // #fab387
  bgBase: ANSI.bg(30, 30, 46),         // #1e1e2e
  bgMantle: ANSI.bg(24, 24, 37),       // #181825
  bgSurface: ANSI.bg(40, 42, 58),      // #282a3a (subtle user turn & composer card)
  bgSurfaceHi: ANSI.bg(53, 55, 75),    // #35374b (active selection)
  bgCode: ANSI.bg(24, 24, 37),         // #181825 (code block)
};

export const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

export const LOGO_LINES = [
  '█▀▀ █▀▀ █▀▄▀█ █ █▄░█ █   █▀▄ █▀▀ █▀▀ █▄▀ ▀█▀ █▀█ █▀█',
  '█▄█ ██▄ █░▀░█ █ █░▀█ █   █▄▀ ██▄ ▄▄█ █░█ ░█░ █▄█ █▀▀',
];

export const SLASH_COMMANDS = [
  { cmd: '/resume', desc: 'Open fuzzy session picker (or /resume <query>)' },
  { cmd: '/new', desc: 'Start a new Task session: /new <prompt>', requiresArg: true },
  { cmd: '/model', desc: 'Switch Gemini Desktop model (Helium / Neon / Carbon)' },
  { cmd: '/status', desc: 'Sync active session & conversation history' },
  { cmd: '/read', desc: 'Pull latest turns from active Gemini Desktop chat' },
  { cmd: '/acc', desc: 'Open/approve pending Allow/Izinkan prompt (Ctrl+A)' },
  { cmd: '/stop', desc: 'Stop current Gemini Desktop response (Esc while generating)' },
  { cmd: '/retry', desc: 'Retry after a Gemini Desktop session error (Ctrl+E)' },
  { cmd: '/notify-test', desc: 'Send a test Orca notification + bell' },
  { cmd: '/foreground', desc: 'Toggle cross-Space --restore-window fallback (Ctrl+F)' },
  { cmd: '/clear', desc: 'Clear local viewport' },
  { cmd: '/help', desc: 'Show keyboard shortcuts & commands' },
  { cmd: '/quit', desc: 'Exit Gemini Desktop TUI' },
];

export const MODELS = [
  { id: 'helium', name: 'Helium', desc: 'Fast everyday model' },
  { id: 'neon', name: 'Neon', desc: 'Balanced default model' },
  { id: 'carbon', name: 'Carbon', desc: 'Deepest reasoning model' },
];

const ANSI_RE = /\x1b\[[0-9;?]*[a-zA-Z]/g;
const ANSI_TOKEN_RE = /(\x1b\[[0-9;?]*[a-zA-Z])/g;

export function stripAnsi(str) {
  return String(str || '').replace(ANSI_RE, '');
}

export function charWidth(ch) {
  const cp = ch.codePointAt(0);
  if (cp == null) return 0;
  if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0)) return 0;
  if (
    (cp >= 0x0300 && cp <= 0x036f) ||
    (cp >= 0x1ab0 && cp <= 0x1aff) ||
    (cp >= 0x1dc0 && cp <= 0x1dff) ||
    (cp >= 0x20d0 && cp <= 0x20ff) ||
    (cp >= 0xfe00 && cp <= 0xfe0f) ||
    (cp >= 0xfe20 && cp <= 0xfe2f)
  ) {
    return 0;
  }
  if (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe19) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1faff)
  ) {
    return 2;
  }
  return 1;
}

export function visibleLen(str) {
  let w = 0;
  for (const ch of stripAnsi(str)) {
    w += charWidth(ch);
  }
  return w;
}

export function truncatePlain(str, maxLen) {
  if (maxLen <= 0) return '';
  const clean = String(str || '').replace(/\r?\n/g, ' ');
  if (visibleLen(clean) <= maxLen) return clean;
  if (maxLen === 1) return '…';
  let out = '';
  let w = 0;
  for (const ch of clean) {
    const cw = charWidth(ch);
    if (w + cw > maxLen - 1) break;
    out += ch;
    w += cw;
  }
  return out + '…';
}

export function truncateAnsi(str, maxWidth) {
  if (maxWidth <= 0) return '';
  const raw = String(str || '').replace(/\r?\n/g, ' ');
  if (visibleLen(raw) <= maxWidth) return raw;
  const parts = raw.split(ANSI_TOKEN_RE);
  let out = '';
  let w = 0;
  let truncated = false;
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('\x1b[')) {
      out += part;
      continue;
    }
    for (const ch of part) {
      const cw = charWidth(ch);
      if (w + cw > maxWidth) {
        truncated = true;
        break;
      }
      out += ch;
      w += cw;
    }
    if (truncated) break;
  }
  return truncated ? `${out}${ANSI.reset}` : out;
}

export function fitAnsi(str, width) {
  const clamped = truncateAnsi(str, width);
  const vlen = visibleLen(clamped);
  if (vlen >= width) return clamped;
  return clamped + ' '.repeat(width - vlen);
}

export function getSlashMatches(rawInput) {
  const input = String(rawInput || '');
  if (!input.startsWith('/') || input.includes(' ')) return [];
  const q = input.toLowerCase();
  return SLASH_COMMANDS.filter((c) => c.cmd.startsWith(q));
}

export function filterSessions(chats = [], query = '') {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return chats;
  return chats.filter((c) => String(c.title || '').toLowerCase().includes(q));
}

export function resolveSlashCommand(rawInput, slashIdx = 0) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return { type: 'empty' };
  if (!trimmed.startsWith('/')) {
    return { type: 'prompt', text: trimmed };
  }

  const spaceIdx = trimmed.indexOf(' ');
  const rawCmd = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
  const arg = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();

  if (rawCmd === '/exit') return { type: 'command', cmd: '/quit', arg };
  if (rawCmd === '/chats' || rawCmd === '/sessions') return { type: 'command', cmd: '/resume', arg };

  const exact = SLASH_COMMANDS.find((c) => c.cmd === rawCmd);
  const matches = exact ? [exact] : SLASH_COMMANDS.filter((c) => c.cmd.startsWith(rawCmd));
  if (matches.length === 0) return { type: 'unknown', command: rawCmd };

  const picked = exact || matches[((slashIdx % matches.length) + matches.length) % matches.length];
  if (picked.requiresArg && !arg) {
    return { type: 'fill', input: `${picked.cmd} ` };
  }
  return { type: 'command', cmd: picked.cmd, arg };
}

export function formatGdcError(err) {
  let msg = String(err?.message || err || 'Unknown error').trim();
  if (msg.startsWith('{')) {
    try {
      const parsed = JSON.parse(msg);
      if (parsed && typeof parsed.error === 'string') msg = parsed.error;
      else if (parsed && typeof parsed.message === 'string') msg = parsed.message;
    } catch {}
  }
  const rpcIdx = msg.indexOf('returned error:');
  if (rpcIdx !== -1) {
    const tail = msg.slice(rpcIdx + 'returned error:'.length).trim();
    if (tail.startsWith('{')) {
      try {
        const inner = JSON.parse(tail);
        const code = String(inner.code || '').toLowerCase();
        const innerMsg = String(inner.message || '');
        if (code === 'background_unavailable' || innerMsg.toLowerCase().includes('on another space')) {
          return 'Gemini Desktop is on another macOS Space — move it here for silent clicks, or press Ctrl+F (/foreground) to allow foreground fallback.';
        }
        if (innerMsg) return innerMsg;
      } catch {}
    }
  }
  const lower = msg.toLowerCase();
  if (lower.includes('background_unavailable') || lower.includes('on another space')) {
    return 'Gemini Desktop is on another macOS Space — move it here for silent clicks, or press Ctrl+F (/foreground) to allow foreground fallback.';
  }
  if (lower.includes('etimedout') || lower.includes('timed out') || lower.includes('timeout')) {
    return 'Timed out waiting for Gemini Desktop AX response — try /status or restart Gemini if busy.';
  }
  return msg;
}

export function wrapPlain(text, width) {
  const safeWidth = Math.max(8, width);
  const out = [];
  for (const rawLine of String(text || '').split('\n')) {
    if (!rawLine) {
      out.push('');
      continue;
    }
    let current = '';
    for (const word of rawLine.split(/(\s+)/)) {
      if (!word) continue;
      if (visibleLen(current + word) <= safeWidth) {
        current += word;
      } else if (!current) {
        let piece = '';
        for (const ch of word) {
          if (visibleLen(piece + ch) > safeWidth) {
            out.push(piece);
            piece = ch;
          } else {
            piece += ch;
          }
        }
        current = piece;
      } else {
        out.push(current.trimEnd());
        current = word.trimStart();
        while (visibleLen(current) > safeWidth) {
          let piece = '';
          let idx = 0;
          const chars = [...current];
          while (idx < chars.length && visibleLen(piece + chars[idx]) <= safeWidth) {
            piece += chars[idx];
            idx += 1;
          }
          if (!piece && chars.length) {
            piece = chars[0];
            idx = 1;
          }
          out.push(piece);
          current = chars.slice(idx).join('');
        }
      }
    }
    if (current) out.push(current.trimEnd());
  }
  return out.length ? out : [''];
}

function oscLink(label, url) {
  if (!url) return label;
  return `\x1b]8;;${url}\x07${label}\x1b]8;;\x07`;
}

function wrapAnsi(str, width) {
  const safeWidth = Math.max(8, width);
  const input = String(str ?? '');
  const tokens = input.split(/(\x1b\[[0-9;]*m|\x1b\]8;;[^\x07]*\x07)/g).filter((t) => t !== '');

  // Flatten into styled word/space units so ANSI codes never split across lines
  const units = [];
  let activeSgr = '';
  let activeLink = '';
  for (const tok of tokens) {
    if (tok.startsWith('\x1b[')) {
      if (tok === '\x1b[0m') activeSgr = '';
      else activeSgr += tok;
      continue;
    }
    if (tok.startsWith('\x1b]8;;')) {
      activeLink = tok === '\x1b]8;;\x07' ? '' : tok;
      continue;
    }
    const parts = tok.split(/(\s+)/);
    for (const p of parts) {
      if (!p) continue;
      units.push({ text: p, sgr: activeSgr, link: activeLink, isSpace: /^\s+$/.test(p) });
    }
  }

  const lines = [];
  let curLine = '';
  let curWidth = 0;
  let openSgr = '';
  let openLink = '';

  const flushLine = () => {
    if (openLink) curLine += '\x1b]8;;\x07';
    if (openSgr) curLine += ANSI.reset;
    lines.push(curLine);
    curLine = '';
    curWidth = 0;
    openSgr = '';
    openLink = '';
  };

  const pushUnit = (text, sgr, link) => {
    if (link !== openLink) {
      if (openLink) curLine += '\x1b]8;;\x07';
      if (link) curLine += link;
      openLink = link;
    }
    if (sgr !== openSgr) {
      if (openSgr) curLine += ANSI.reset;
      if (sgr) curLine += sgr;
      openSgr = sgr;
    }
    curLine += text;
    curWidth += visibleLen(text);
  };

  for (const u of units) {
    const w = visibleLen(u.text);
    if (u.isSpace) {
      if (curWidth === 0) continue;
      if (curWidth + w <= safeWidth) {
        pushUnit(u.text, u.sgr, u.link);
      } else {
        flushLine();
      }
      continue;
    }
    if (curWidth > 0 && curWidth + w > safeWidth) {
      flushLine();
    }
    if (w <= safeWidth) {
      pushUnit(u.text, u.sgr, u.link);
    } else {
      // Hard-break long word while keeping active styles
      let rem = [...u.text];
      while (rem.length > 0) {
        let piece = '';
        let pw = 0;
        while (rem.length > 0) {
          const ch = rem[0];
          const cw = charWidth(ch);
          if (pw + cw > safeWidth && piece.length > 0) break;
          piece += ch;
          pw += cw;
          rem.shift();
        }
        if (curWidth + pw > safeWidth && curWidth > 0) {
          flushLine();
        }
        pushUnit(piece, u.sgr, u.link);
        if (rem.length > 0) {
          flushLine();
        }
      }
    }
  }
  if (curLine || lines.length === 0) flushLine();
  return lines;
}

function styleInlineMarkdown(line, baseColor = THEME.text) {
  // Protect inline code spans first so ** or _ inside code are untouched
  const codeSpans = [];
  let out = String(line ?? '').replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeSpans.length;
    codeSpans.push(`${THEME.bgCode}${THEME.teal} ${code} ${ANSI.reset}${baseColor}`);
    return `\uE000CODE${idx}\uE001`;
  });

  // Markdown links: [label](url)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, url) => {
    const styled = `${THEME.blue}${ANSI.underline}${label}${ANSI.reset}${baseColor}`;
    return oscLink(styled, url);
  });

  // Bare URLs (not already inside OSC 8)
  out = out.replace(/(^|[\s(])(https?:\/\/[^\s)<>]+)/g, (_, pre, url) => {
    const styled = `${THEME.blue}${ANSI.underline}${url}${ANSI.reset}${baseColor}`;
    return `${pre}${oscLink(styled, url)}`;
  });

  // Bold (**text** or __text__)
  out = out.replace(/\*\*([^*]+?)\*\*/g, (_, b) => `${ANSI.bold}${THEME.bright}${b}${ANSI.reset}${baseColor}`);
  out = out.replace(/__([^_]+?)__/g, (_, b) => `${ANSI.bold}${THEME.bright}${b}${ANSI.reset}${baseColor}`);

  // Strikethrough (~~text~~)
  out = out.replace(/~~([^~]+?)~~/g, (_, s) => `${ANSI.strike}${THEME.muted}${s}${ANSI.reset}${baseColor}`);

  // Italic (*text* or _text_)
  out = out.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, (_, pre, it) => `${pre}${ANSI.italic}${THEME.lavender}${it}${ANSI.reset}${baseColor}`);
  out = out.replace(/(^|\s)_([^_\n]+?)_(?=\s|[.,!?;:]|$)/g, (_, pre, it) => `${pre}${ANSI.italic}${THEME.lavender}${it}${ANSI.reset}${baseColor}`);

  // Restore inline code spans
  out = out.replace(/\uE000CODE(\d+)\uE001/g, (_, i) => codeSpans[Number(i)]);
  return `${baseColor}${out}`;
}

function highlightCodeLine(raw) {
  const trimmed = raw.trim();
  if (/^(\/\/|#|\/\*|\*|--)/.test(trimmed)) {
    return `${ANSI.italic}${THEME.muted}${raw}`;
  }
  let out = raw;
  // Strings
  out = out.replace(/("[^"]*"|'[^']*'|`[^`]*`)/g, (m) => `${THEME.green}${m}${THEME.teal}`);
  // Keywords
  out = out.replace(
    /\b(const|let|var|function|async|await|return|if|else|for|while|import|export|from|class|new|try|catch|throw|def|True|False|None|null|true|false)\b/g,
    (m) => `${THEME.mauve}${m}${THEME.teal}`
  );
  // Numbers
  out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, (m) => `${THEME.peach}${m}${THEME.teal}`);
  return `${THEME.teal}${out}`;
}

function renderMarkdownTable(tableLines, innerW) {
  const parsed = tableLines
    .map((l) =>
      l
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim())
    )
    .filter((cells) => cells.length > 0 && !cells.every((c) => /^:?-{2,}:?$/.test(c)));

  if (parsed.length === 0) return [];
  const colCount = Math.max(...parsed.map((r) => r.length));
  const rawWidths = new Array(colCount).fill(3);
  for (const row of parsed) {
    for (let c = 0; c < colCount; c++) {
      const plain = String(row[c] || '').replace(/\*\*|__|~~|`/g, '');
      rawWidths[c] = Math.max(rawWidths[c], Math.min(36, visibleLen(plain)));
    }
  }
  // Shrink proportionally if table exceeds innerW
  const chrome = colCount * 3 + 1;
  const maxContent = Math.max(colCount * 4, innerW - chrome);
  const sumW = rawWidths.reduce((a, b) => a + b, 0);
  const colWidths =
    sumW <= maxContent
      ? rawWidths
      : rawWidths.map((w) => Math.max(4, Math.floor((w / sumW) * maxContent)));

  const border = (l, m, r) =>
    `  ${THEME.border}${l}${colWidths.map((w) => '─'.repeat(w + 2)).join(m)}${r}${ANSI.reset}`;

  const out = [border('┌', '┬', '┐')];
  parsed.forEach((row, rIdx) => {
    const isHeader = rIdx === 0;
    const cells = colWidths.map((w, c) => {
      const rawCell = row[c] || '';
      const styled = isHeader
        ? `${ANSI.bold}${THEME.lavender}${rawCell.replace(/\*\*/g, '')}`
        : styleInlineMarkdown(rawCell, THEME.text);
      return ` ${fitAnsi(styled, w)} `;
    });
    out.push(`  ${THEME.border}│${ANSI.reset}${cells.join(`${THEME.border}│${ANSI.reset}`)}${THEME.border}│${ANSI.reset}`);
    if (isHeader && parsed.length > 1) {
      out.push(border('├', '┼', '┤'));
    }
  });
  out.push(border('└', '┴', '┘'));
  return out;
}

/**
 * OpenCode / Claude Code style rich turn formatting:
 * - User turn: subtle full-width surface card with left accent bar `┃`
 * - Assistant turn: clean `✦` lead bullet + ANSI-safe rich Markdown (bold, italic,
 *   inline code, clickable links, Unicode tables, blockquotes, syntax-tinted code cards,
 *   image & file attachment chips)
 * - System turn: subtle muted/colored single-line status note
 */
export function formatMessageLines(msg, colW) {
  const lines = [];

  if (msg.role === 'user') {
    const innerW = Math.max(12, colW - 4);
    const wrapped = wrapPlain(msg.text, innerW);
    lines.push(`${THEME.mauve}┃${THEME.bgSurface}${' '.repeat(Math.max(0, colW - 1))}${ANSI.reset}`);
    wrapped.forEach((l, idx) => {
      const lead = idx === 0 ? `${THEME.mauve}❯ ${THEME.text}` : `  ${THEME.text}`;
      const body = fitAnsi(`${lead}${l}`, Math.max(1, colW - 3));
      lines.push(`${THEME.mauve}┃${THEME.bgSurface} ${body} ${ANSI.reset}`);
    });
    lines.push(`${THEME.mauve}┃${THEME.bgSurface}${' '.repeat(Math.max(0, colW - 1))}${ANSI.reset}`);
    lines.push('');
    return lines;
  }

  if (msg.role === 'system') {
    const innerW = Math.max(12, colW - 4);
    const color = msg.level === 'error' ? THEME.red : msg.level === 'warn' ? THEME.yellow : THEME.muted;
    const icon = msg.level === 'error' ? '✕' : msg.level === 'warn' ? '▲' : '·';
    wrapPlain(msg.text, innerW).forEach((l, idx) => {
      const pre = idx === 0 ? `${icon} ` : '  ';
      lines.push(`${color}${pre}${l}${ANSI.reset}`);
    });
    lines.push('');
    return lines;
  }

  // Assistant turn — rich OpenCode / Claude Code Markdown renderer
  const innerW = Math.max(12, colW - 3);
  const rawLines = String(msg.text || '').split('\n');
  let inCode = false;
  let firstContent = true;

  for (let li = 0; li < rawLines.length; li++) {
    const raw = rawLines[li];
    const trimmed = raw.trim();

    if (trimmed.startsWith('```')) {
      inCode = !inCode;
      if (inCode) {
        const lang = trimmed.slice(3).trim();
        const tag = lang ? ` ${lang} ` : '';
        lines.push(`  ${THEME.bgCode}${THEME.muted}${fitAnsi(`─${tag}${'─'.repeat(Math.max(0, innerW - tag.length - 1))}`, innerW)}${ANSI.reset}`);
      } else {
        lines.push(`  ${THEME.bgCode}${THEME.muted}${'─'.repeat(innerW)}${ANSI.reset}`);
      }
      firstContent = false;
      continue;
    }

    if (inCode) {
      for (const cl of wrapPlain(raw, innerW - 2)) {
        lines.push(`  ${THEME.bgCode} ${fitAnsi(highlightCodeLine(cl), innerW - 2)} ${ANSI.reset}`);
      }
      continue;
    }

    if (!trimmed) {
      if (!firstContent) lines.push('');
      continue;
    }

    // Markdown table block
    if (/^\|.+\|$/.test(trimmed) && li + 1 < rawLines.length && /^\|.+\|$/.test(rawLines[li + 1].trim())) {
      const tableLines = [raw];
      while (li + 1 < rawLines.length && /^\|.+\|$/.test(rawLines[li + 1].trim())) {
        li += 1;
        tableLines.push(rawLines[li]);
      }
      const rendered = renderMarkdownTable(tableLines, innerW);
      if (rendered.length > 0) {
        if (firstContent) {
          lines.push(`${THEME.blue}✦ ${THEME.muted}Table${ANSI.reset}`);
          firstContent = false;
        }
        lines.push(...rendered);
        continue;
      }
    }

    // Rich Image card: ![Image: caption]
    const imgMatch = trimmed.match(/^!\[Image:\s*([^\]]+)\]$/i);
    if (imgMatch) {
      const caption = imgMatch[1].trim();
      const cardW = Math.min(innerW, Math.max(24, visibleLen(caption) + 12));
      const top = `╭─ 🖼 Image ${'─'.repeat(Math.max(0, cardW - 13))}╮`;
      const body = `│ ${fitAnsi(`${THEME.bright}${caption}`, cardW - 4)} │`;
      const bot = `╰${'─'.repeat(Math.max(0, cardW - 2))}╯`;
      lines.push(`  ${THEME.mauve}${top}${ANSI.reset}`);
      lines.push(`  ${THEME.mauve}${body}${ANSI.reset}`);
      lines.push(`  ${THEME.mauve}${bot}${ANSI.reset}`);
      firstContent = false;
      continue;
    }

    // File attachment chip: 📎 filename.ext
    if (trimmed.startsWith('📎 ')) {
      const fname = trimmed.slice(2).trim();
      lines.push(`  ${THEME.bgSurface}${THEME.blue} 📎 ${ANSI.bold}${THEME.bright}${fname} ${ANSI.reset}`);
      firstContent = false;
      continue;
    }

    // Headings (# .. ####)
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const heading = hMatch[2].replace(/\*\*/g, '');
      const marker = firstContent ? `${THEME.blue}✦ ` : '  ';
      const hColor = level <= 2 ? `${ANSI.bold}${THEME.blue}` : `${ANSI.bold}${THEME.lavender}`;
      wrapPlain(heading, innerW).forEach((hl, i) => {
        lines.push(`${i === 0 ? marker : '  '}${hColor}${hl}${ANSI.reset}`);
      });
      if (level <= 2) {
        lines.push(`  ${THEME.border}${'─'.repeat(Math.min(innerW, Math.max(12, visibleLen(heading))))}${ANSI.reset}`);
      }
      firstContent = false;
      continue;
    }

    // Blockquote (> ...)
    if (/^>\s?/.test(trimmed)) {
      const quote = trimmed.replace(/^>\s?/, '');
      const styled = styleInlineMarkdown(quote, THEME.subtext);
      wrapAnsi(`${ANSI.italic}${styled}`, innerW - 3).forEach((ql) => {
        lines.push(`  ${THEME.mauve}▎ ${ANSI.italic}${THEME.subtext}${ql}${ANSI.reset}`);
      });
      firstContent = false;
      continue;
    }

    // Bullet list (- / * / •, including 2-space nested indent)
    const bulletMatch = raw.match(/^(\s*)([-*•])\s+(.+)$/);
    if (bulletMatch) {
      const nest = Math.min(4, Math.floor(bulletMatch[1].length / 2) * 2);
      const item = bulletMatch[3];
      const styled = styleInlineMarkdown(item, THEME.text);
      wrapAnsi(styled, Math.max(10, innerW - 2 - nest)).forEach((wl, i) => {
        const pre = i === 0 ? `${' '.repeat(nest)}${THEME.teal}• ${THEME.text}` : `${' '.repeat(nest + 2)}${THEME.text}`;
        lines.push(`  ${pre}${wl}${ANSI.reset}`);
      });
      firstContent = false;
      continue;
    }

    // Numbered list (1. / 2. )
    const numMatch = raw.match(/^(\s*)(\d+\.)\s+(.+)$/);
    if (numMatch) {
      const nest = Math.min(4, Math.floor(numMatch[1].length / 2) * 2);
      const num = numMatch[2];
      const item = numMatch[3];
      const styled = styleInlineMarkdown(item, THEME.text);
      wrapAnsi(styled, Math.max(10, innerW - num.length - 1 - nest)).forEach((wl, i) => {
        const pre =
          i === 0
            ? `${' '.repeat(nest)}${THEME.peach}${num} ${THEME.text}`
            : `${' '.repeat(nest + num.length + 1)}${THEME.text}`;
        lines.push(`  ${pre}${wl}${ANSI.reset}`);
      });
      firstContent = false;
      continue;
    }

    // Normal paragraph — style inline Markdown FIRST, then ANSI-aware wrap!
    const styled = styleInlineMarkdown(raw, THEME.text);
    wrapAnsi(styled, innerW).forEach((pl, i) => {
      const pre = firstContent && i === 0 ? `${THEME.blue}✦ ${THEME.text}` : `  ${THEME.text}`;
      lines.push(`${pre}${pl}${ANSI.reset}`);
    });
    firstContent = false;
  }

  lines.push('');
  return lines;
}
function centerRow(content, W, colW) {
  const padL = Math.max(0, Math.floor((W - colW) / 2));
  return `${' '.repeat(padL)}${fitAnsi(content, colW)}`;
}

export function renderFrame(state, cols = 100, rows = 30) {
  const W = Math.max(52, Math.floor(cols));
  const H = Math.max(16, Math.floor(rows));
  // OpenCode-style centered readable column (max 104 cols, full width on narrower panes)
  const colW = Math.min(W - 4, 104);
  const padL = Math.max(0, Math.floor((W - colW) / 2));

  const spin = SPINNER_FRAMES[(state.spinnerIdx || 0) % SPINNER_FRAMES.length];

  // 1. Minimal 1-line top bar (Row 1) — clean like OpenCode
  const fgTag = state.restoreWindow ? `${THEME.peach}◰ FG${THEME.muted} · ` : '';
  let statusBadge;
  if (state.busyLabel) {
    statusBadge = `${THEME.yellow}${spin} ${truncatePlain(state.busyLabel, 18)}`;
  } else if (!state.connected) {
    statusBadge = `${THEME.red}○ offline`;
  } else if (state.approvalPending) {
    statusBadge = `${THEME.red}${ANSI.bold}▲ approval`;
  } else if (state.questionPending) {
    statusBadge = `${THEME.peach}${ANSI.bold}? input needed`;
  } else if (state.sessionError?.hasError) {
    statusBadge = `${THEME.red}${ANSI.bold}✕ error`;
  } else if (state.generating) {
    statusBadge = `${THEME.yellow}◐ generating`;
  } else {
    statusBadge = `${THEME.green}● ready`;
  }

  const rightMeta = `${fgTag}${THEME.mauve}◆ ${state.currentModel || 'Neon'} ${THEME.muted}· ${statusBadge}${ANSI.reset}`;
  const maxTitleW = Math.max(10, colW - visibleLen(rightMeta) - 6);
  const chatTitle = truncatePlain(state.activeChat || 'New Session', maxTitleW);
  const leftMeta = `${THEME.blue}${ANSI.bold}✦ ${THEME.text}${chatTitle}${ANSI.reset}`;
  const topGap = Math.max(1, colW - visibleLen(leftMeta) - visibleLen(rightMeta));
  const headerLine = `${THEME.bgMantle}${centerRow(`${leftMeta}${' '.repeat(topGap)}${rightMeta}`, W, colW)}${ANSI.reset}`;

  // 2. Optional Interactive Alert / Toast Strips
  const alertLines = [];
  if (state.approvalPending) {
    const btns = (state.approval?.buttons || []).map((b) => b.label).slice(0, 3).join(' / ');
    const msg = ` ▲ Approval needed [${btns || 'Allow'}] — press Ctrl+A to review & approve `;
    alertLines.push(`${THEME.bgSurfaceHi}${THEME.red}${ANSI.bold}${centerRow(truncatePlain(msg, colW), W, colW)}${ANSI.reset}`);
  } else if (state.questionPending) {
    const qPreview = state.question?.question || 'Gemini is asking a question';
    const msg = ` ? ${qPreview} — press Ctrl+A to pick an option `;
    alertLines.push(`${THEME.bgSurfaceHi}${THEME.peach}${ANSI.bold}${centerRow(truncatePlain(msg, colW), W, colW)}${ANSI.reset}`);
  } else if (state.sessionError?.hasError) {
    const msg = ` ✕ ${state.sessionError.message || 'Session error'} — press Ctrl+E or /retry `;
    alertLines.push(`${THEME.bgSurfaceHi}${THEME.red}${ANSI.bold}${centerRow(truncatePlain(msg, colW), W, colW)}${ANSI.reset}`);
  } else if (state.toast) {
    const tColor = state.toast.level === 'error' ? THEME.red : state.toast.level === 'warn' ? THEME.yellow : THEME.green;
    alertLines.push(`${THEME.bgSurface}${tColor}${centerRow(truncatePlain(` ${state.toast.text} `, colW), W, colW)}${ANSI.reset}`);
  }

  // 3. OpenCode / Claude Code Composer Card (3 rows: top pad, input line, bottom meta bar)
  const inputFocused =
    !state.modelModalOpen &&
    !state.sessionModalOpen &&
    !state.approvalModalOpen &&
    !state.questionModalOpen;
  const accent = inputFocused ? THEME.blue : THEME.border;
  const rawInput = state.input || '';
  const innerInputW = Math.max(12, colW - 6);
  let inputDisplay;
  let cursorOffset = 2;
  if (!rawInput) {
    const ph = truncatePlain('Ask anything…  / commands · ctrl+p sessions · ctrl+m model', innerInputW);
    inputDisplay = `${THEME.blue}${ANSI.bold}❯ ${ANSI.reset}${THEME.bgSurface}${THEME.muted}${ph}`;
  } else {
    const chars = [...rawInput];
    const curPos = Math.min(chars.length, Math.max(0, state.cursor || 0));
    let start = 0;
    if (curPos > innerInputW) start = curPos - innerInputW;
    const slice = chars.slice(start, start + innerInputW).join('');
    cursorOffset = 2 + visibleLen(chars.slice(start, curPos).join(''));
    inputDisplay = `${THEME.blue}${ANSI.bold}❯ ${ANSI.reset}${THEME.bgSurface}${THEME.text}${slice}`;
  }

  const cwdLabel = truncatePlain(state.cwd || '~', 24);
  const compMetaLeft = `${THEME.mauve}◆ ${state.currentModel || 'Neon'}${THEME.muted} · Task · ${cwdLabel}`;
  const compMetaRight = state.generating
    ? `${THEME.yellow}esc stop${THEME.muted} · / cmds · ctrl+p sessions`
    : state.attachedFileHint
      ? `${THEME.teal}📎 ${truncatePlain(state.attachedFileHint, 22)}${THEME.muted} · enter send`
      : `${THEME.muted}enter send · / cmds · ctrl+p sessions`;
  const compMetaGap = Math.max(1, colW - 3 - visibleLen(compMetaLeft) - visibleLen(compMetaRight));

  const composerRows = [
    centerRow(`${accent}┃${THEME.bgSurface}${' '.repeat(Math.max(0, colW - 1))}${ANSI.reset}`, W, colW),
    centerRow(`${accent}┃${THEME.bgSurface} ${fitAnsi(inputDisplay, colW - 3)} ${ANSI.reset}`, W, colW),
    centerRow(`${accent}┃${THEME.bgSurface} ${compMetaLeft}${' '.repeat(compMetaGap)}${compMetaRight} ${ANSI.reset}`, W, colW),
  ];

  // Slash command popup directly above composer
  const popupRows = [];
  if (inputFocused && rawInput.startsWith('/') && !rawInput.includes(' ')) {
    const matches = getSlashMatches(rawInput).slice(0, 7);
    if (matches.length) {
      const selPos = ((state.slashIdx || 0) % matches.length + matches.length) % matches.length;
      popupRows.push(centerRow(`${THEME.border}┌─ ${THEME.blue}Commands ${THEME.muted}(↑/↓ · Enter/Tab) ${THEME.border}${'─'.repeat(Math.max(0, colW - 30))}┐${ANSI.reset}`, W, colW));
      matches.forEach((m, idx) => {
        const sel = idx === selPos;
        const bg = sel ? THEME.bgSurfaceHi : THEME.bgMantle;
        const ptr = sel ? `${THEME.blue}▸ ` : '  ';
        const rowTxt = `${ptr}${THEME.mauve}${m.cmd.padEnd(13)} ${THEME.subtext}${truncatePlain(m.desc, Math.max(8, colW - 20))}`;
        popupRows.push(centerRow(`${THEME.border}│${bg}${fitAnsi(rowTxt, colW - 2)}${ANSI.reset}${THEME.border}│${ANSI.reset}`, W, colW));
      });
      popupRows.push(centerRow(`${THEME.border}└${'─'.repeat(Math.max(0, colW - 2))}┘${ANSI.reset}`, W, colW));
    }
  }

  // 4. Minimal bottom status bar (Row H)
  const sessionsCount = (state.chats || []).length;
  const footLeft = ` ${THEME.muted}gemini-desktop-ctl-tui v0.6.1${sessionsCount ? ` · ${sessionsCount} sessions` : ''}`;
  const footRight = `${THEME.muted}ctrl+p sessions · ctrl+m model · ctrl+f fg${state.restoreWindow ? '(on)' : ''} · ctrl+r sync · ctrl+c quit `;
  const footGap = Math.max(1, W - visibleLen(footLeft) - visibleLen(footRight));
  const footerLine = `${THEME.bgMantle}${footLeft}${' '.repeat(footGap)}${footRight}${ANSI.reset}`;

  // 5. Main Transcript / Home Canvas
  const bodyH = Math.max(4, H - 1 - alertLines.length - 1);
  const transcriptH = Math.max(1, bodyH - composerRows.length - popupRows.length);

  const rawBody = [];
  if (!state.messages || state.messages.length === 0) {
    // OpenCode-style centered welcome / home screen when empty
    const topPad = Math.max(1, Math.floor((transcriptH - 9) / 2));
    for (let i = 0; i < topPad; i += 1) rawBody.push('');
    for (const logoLine of LOGO_LINES) {
      const lp = Math.max(0, Math.floor((colW - visibleLen(logoLine)) / 2));
      rawBody.push(`${' '.repeat(lp)}${ANSI.bold}${THEME.blue}${logoLine}${ANSI.reset}`);
    }
    rawBody.push('');
    const sub = 'Connected to your native macOS Gemini Desktop app';
    rawBody.push(`${' '.repeat(Math.max(0, Math.floor((colW - sub.length) / 2)))}${THEME.subtext}${sub}${ANSI.reset}`);
    rawBody.push('');
    const hints = [
      `${THEME.mauve}ctrl+p${THEME.muted}  switch / resume session`,
      `${THEME.mauve}ctrl+m${THEME.muted}  switch model (Helium · Neon · Carbon)`,
      `${THEME.mauve}/new  ${THEME.muted}  spawn a new Task session`,
    ];
    for (const h of hints) {
      const hp = Math.max(0, Math.floor((colW - visibleLen(h)) / 2));
      rawBody.push(`${' '.repeat(hp)}${h}${ANSI.reset}`);
    }
  } else {
    for (const m of state.messages) {
      rawBody.push(...formatMessageLines(m, colW));
    }
  }

  if (state.busyLabel) {
    rawBody.push(`${THEME.yellow}${spin} ${state.busyLabel}…${ANSI.reset}`);
  }

  const maxScroll = Math.max(0, rawBody.length - transcriptH);
  const scrollOffset = Math.min(maxScroll, Math.max(0, state.scrollOffset || 0));
  const startIdx = Math.max(0, rawBody.length - transcriptH - scrollOffset);
  const visibleTranscript = rawBody
    .slice(startIdx, startIdx + transcriptH)
    .map((line) => centerRow(line, W, colW));
  while (visibleTranscript.length < transcriptH) {
    visibleTranscript.push('');
  }

  const bodyRows = [...visibleTranscript, ...popupRows, ...composerRows];
  const clampedBody = bodyRows.length > bodyH
    ? bodyRows.slice(bodyRows.length - bodyH)
    : [...Array(bodyH - bodyRows.length).fill(''), ...bodyRows];

  const allRows = [headerLine, ...alertLines, ...clampedBody, footerLine].slice(0, H);
  while (allRows.length < H) {
    allRows.splice(allRows.length - 1, 0, '');
  }

  // Emit exact H rows — ZERO '\n', ZERO wrap/scroll
  let frame = ANSI.syncStart + ANSI.hideCursor;
  for (let i = 0; i < H; i += 1) {
    frame += `${ANSI.moveTo(i + 1, 1)}${ANSI.clearLine}${fitAnsi(allRows[i], W)}${ANSI.reset}`;
  }

  // 6. Optional Centered Fuzzy Session Picker Modal (/resume or Ctrl+P)
  if (state.sessionModalOpen) {
    const modalW = Math.min(72, W - 4);
    const filtered = filterSessions(state.chats || [], state.sessionFilter || '');
    const listH = Math.min(12, Math.max(4, H - 10));
    const modalH = listH + 6;
    const topRow = Math.max(2, Math.floor((H - modalH) / 2));
    const leftCol = Math.max(2, Math.floor((W - modalW) / 2));
    const mLines = [];

    const titleStr = ` Sessions (${filtered.length}) `;
    mLines.push(`${THEME.borderFocus}╭─${ANSI.bold}${THEME.blue}${titleStr}${ANSI.reset}${THEME.borderFocus}${'─'.repeat(Math.max(0, modalW - 3 - titleStr.length))}╮${ANSI.reset}`);

    const filterText = state.sessionFilter
      ? `${THEME.text}${truncatePlain(state.sessionFilter, modalW - 8)}`
      : `${THEME.muted}Type to filter Gemini Desktop sessions…`;
    mLines.push(`${THEME.borderFocus}│${THEME.bgSurface} ${THEME.blue}⌕ ${filterText}${ANSI.reset}${THEME.bgSurface}${' '.repeat(Math.max(0, modalW - 5 - visibleLen(filterText)))}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
    mLines.push(`${THEME.borderFocus}├${'─'.repeat(modalW - 2)}┤${ANSI.reset}`);

    if (filtered.length === 0) {
      mLines.push(`${THEME.borderFocus}│${THEME.bgMantle}${THEME.muted}${fitAnsi('  No matching sessions found', modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
      for (let k = 1; k < listH; k += 1) {
        mLines.push(`${THEME.borderFocus}│${THEME.bgMantle}${' '.repeat(modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
      }
    } else {
      const selIdx = Math.min(Math.max(0, state.sessionIdx || 0), filtered.length - 1);
      let sStart = 0;
      if (selIdx >= listH) sStart = selIdx - listH + 1;
      const slice = filtered.slice(sStart, sStart + listH);
      slice.forEach((c, i) => {
        const realIdx = sStart + i;
        const isSel = realIdx === selIdx;
        const isActive = c.selected || (state.activeChat && c.title === state.activeChat);
        const bg = isSel ? THEME.bgSurfaceHi : THEME.bgMantle;
        const ptr = isSel ? `${THEME.blue}▸ ` : isActive ? `${THEME.green}● ` : '  ';
        const badge = c.inProgress ? ` ${THEME.yellow}◐` : isActive ? ` ${THEME.green}active` : '';
        const titleTxt = truncatePlain(c.title || 'Untitled', Math.max(8, modalW - 6 - visibleLen(badge)));
        const fg = isSel ? `${ANSI.bold}${THEME.text}` : isActive ? THEME.green : THEME.subtext;
        mLines.push(`${THEME.borderFocus}│${bg}${fitAnsi(` ${ptr}${fg}${titleTxt}${badge}`, modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
      });
      for (let k = slice.length; k < listH; k += 1) {
        mLines.push(`${THEME.borderFocus}│${THEME.bgMantle}${' '.repeat(modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
      }
    }

    mLines.push(`${THEME.borderFocus}│${THEME.bgMantle}${THEME.muted}${fitAnsi('  ↑/↓ Navigate · Enter Switch · Ctrl+R Refresh · Esc Close', modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
    mLines.push(`${THEME.borderFocus}╰${'─'.repeat(modalW - 2)}╯${ANSI.reset}`);

    mLines.forEach((ln, idx) => {
      frame += ANSI.moveTo(topRow + idx, leftCol) + ln;
    });
  }

  // 7. Optional Centered Model Picker Modal (Ctrl+M or /model)
  if (state.modelModalOpen) {
    const modalW = Math.min(54, W - 4);
    const modalH = MODELS.length + 5;
    const topRow = Math.max(2, Math.floor((H - modalH) / 2));
    const leftCol = Math.max(2, Math.floor((W - modalW) / 2));
    const mLines = [];
    const titleStr = ' Select Model ';
    mLines.push(`${THEME.borderFocus}╭─${ANSI.bold}${THEME.blue}${titleStr}${ANSI.reset}${THEME.borderFocus}${'─'.repeat(Math.max(0, modalW - 3 - titleStr.length))}╮${ANSI.reset}`);
    mLines.push(`${THEME.borderFocus}│${THEME.bgMantle}${' '.repeat(modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
    MODELS.forEach((m, idx) => {
      const sel = idx === ((state.modelIdx || 0) % MODELS.length);
      const isCur = String(state.currentModel || '').toLowerCase() === m.id;
      const bg = sel ? THEME.bgSurfaceHi : THEME.bgMantle;
      const ptr = sel ? `${THEME.blue}▸ ` : '  ';
      const curTag = isCur ? ` ${THEME.green}✓` : '';
      const rowContent = ` ${ptr}${ANSI.bold}${THEME.text}${m.name.padEnd(9)}${ANSI.reset}${bg}${THEME.subtext}${truncatePlain(m.desc, Math.max(8, modalW - 20))}${curTag}`;
      mLines.push(`${THEME.borderFocus}│${bg}${fitAnsi(rowContent, modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
    });
    mLines.push(`${THEME.borderFocus}│${THEME.bgMantle}${THEME.muted}${fitAnsi('  ↑/↓ Navigate · Enter Select · Esc Cancel', modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
    mLines.push(`${THEME.borderFocus}╰${'─'.repeat(modalW - 2)}╯${ANSI.reset}`);
    mLines.forEach((ln, idx) => {
      frame += ANSI.moveTo(topRow + idx, leftCol) + ln;
    });
  }

  // 8. Optional Centered Interactive Approval Modal (Ctrl+A or auto-popup)
  if (state.approvalModalOpen && state.approval?.pending) {
    const modalW = Math.min(72, W - 4);
    const allowBtns = state.approval.buttons || [];
    const denyBtns = state.approval.denyButtons || [];
    const allChoices = [
      ...allowBtns.map((b, i) => ({ ...b, kind: 'allow', keyHint: i === 0 ? 'Y' : String(i + 1) })),
      ...denyBtns.map((b) => ({ ...b, kind: 'deny', keyHint: 'N' })),
    ];
    const ctxLines = wrapPlain(state.approval.context || 'Gemini Desktop is requesting permission to continue.', modalW - 6).slice(0, 4);
    const modalH = ctxLines.length + Math.max(1, allChoices.length) + 6;
    const topRow = Math.max(2, Math.floor((H - modalH) / 2));
    const leftCol = Math.max(2, Math.floor((W - modalW) / 2));
    const mLines = [];

    const titleStr = ' ▲ Permission Required ';
    mLines.push(`${THEME.red}╭─${ANSI.bold}${THEME.red}${titleStr}${ANSI.reset}${THEME.red}${'─'.repeat(Math.max(0, modalW - 3 - titleStr.length))}╮${ANSI.reset}`);
    for (const cl of ctxLines) {
      mLines.push(`${THEME.red}│${THEME.bgMantle}${fitAnsi(`  ${THEME.text}${cl}`, modalW - 2)}${ANSI.reset}${THEME.red}│${ANSI.reset}`);
    }
    mLines.push(`${THEME.red}├${'─'.repeat(modalW - 2)}┤${ANSI.reset}`);
    const selIdx = Math.min(Math.max(0, state.approvalIdx || 0), Math.max(0, allChoices.length - 1));
    allChoices.forEach((btn, idx) => {
      const isSel = idx === selIdx;
      const bg = isSel ? THEME.bgSurfaceHi : THEME.bgMantle;
      const ptr = isSel ? `${THEME.blue}▸ ` : '  ';
      const badgeColor = btn.kind === 'deny' ? THEME.red : THEME.green;
      const row = ` ${ptr}${badgeColor}[${btn.keyHint}] ${ANSI.bold}${THEME.text}${truncatePlain(btn.label, modalW - 14)}`;
      mLines.push(`${THEME.red}│${bg}${fitAnsi(row, modalW - 2)}${ANSI.reset}${THEME.red}│${ANSI.reset}`);
    });
    mLines.push(`${THEME.red}│${THEME.bgMantle}${THEME.muted}${fitAnsi('  Y Allow · N Deny · ↑/↓ Enter Select · Esc Dismiss', modalW - 2)}${ANSI.reset}${THEME.red}│${ANSI.reset}`);
    mLines.push(`${THEME.red}╰${'─'.repeat(modalW - 2)}╯${ANSI.reset}`);
    mLines.forEach((ln, idx) => {
      frame += ANSI.moveTo(topRow + idx, leftCol) + ln;
    });
  }

  // 9. Optional Centered Interactive Question Picker Modal (ask_question)
  if (state.questionModalOpen && state.question?.pending) {
    const modalW = Math.min(76, W - 4);
    const opts = state.question.options || [];
    const isMulti = Boolean(state.question.multiSelect);
    const hasFreeText = Boolean(state.question.freeTextField);
    const hasClose = Boolean(state.question.closeButton);
    const pickedSet = new Set(Array.isArray(state.questionSelectedIndices) ? state.questionSelectedIndices : []);
    const qLines = wrapPlain(state.question.question || 'Select an option:', modalW - 6).slice(0, 3);
    const listH = Math.min(8, Math.max(2, opts.length));
    const extraRows = (state.questionFreeTextMode || hasFreeText) ? 2 : 0;
    const modalH = qLines.length + listH + extraRows + 6;
    const topRow = Math.max(2, Math.floor((H - modalH) / 2));
    const leftCol = Math.max(2, Math.floor((W - modalW) / 2));
    const mLines = [];

    const titleStr = isMulti ? ' ? Gemini Question (Multi-select) ' : ' ? Gemini Question ';
    mLines.push(`${THEME.peach}╭─${ANSI.bold}${THEME.peach}${titleStr}${ANSI.reset}${THEME.peach}${'─'.repeat(Math.max(0, modalW - 3 - titleStr.length))}╮${ANSI.reset}`);
    for (const ql of qLines) {
      mLines.push(`${THEME.peach}│${THEME.bgMantle}${fitAnsi(`  ${THEME.text}${ql}`, modalW - 2)}${ANSI.reset}${THEME.peach}│${ANSI.reset}`);
    }
    mLines.push(`${THEME.peach}├${'─'.repeat(modalW - 2)}┤${ANSI.reset}`);
    const selIdx = Math.min(Math.max(0, state.questionIdx || 0), Math.max(0, opts.length - 1));
    opts.slice(0, listH).forEach((opt, idx) => {
      const isSel = !state.questionFreeTextMode && idx === selIdx;
      const bg = isSel ? THEME.bgSurfaceHi : THEME.bgMantle;
      const ptr = isSel ? `${THEME.peach}▸ ` : '  ';
      const checked = isMulti ? pickedSet.has(opt.index) : Boolean(opt.selected);
      const marker = isMulti
        ? (checked ? `${THEME.green}[x] ` : `${THEME.muted}[ ] `)
        : (checked ? `${THEME.green}● ` : `${THEME.muted}○ `);
      const row = ` ${ptr}${marker}${THEME.text}${truncatePlain(opt.label, modalW - 12)}`;
      mLines.push(`${THEME.peach}│${bg}${fitAnsi(row, modalW - 2)}${ANSI.reset}${THEME.peach}│${ANSI.reset}`);
    });
    if (state.questionFreeTextMode || hasFreeText) {
      mLines.push(`${THEME.peach}├${'─'.repeat(modalW - 2)}┤${ANSI.reset}`);
      const ftBg = state.questionFreeTextMode ? THEME.bgSurfaceHi : THEME.bgMantle;
      const ftText = state.questionFreeTextMode
        ? `${THEME.peach}▸ ${THEME.text}Custom: ${state.questionFreeText || ''}${THEME.peach}▎`
        : `  ${THEME.muted}[T] ${state.question.freeTextField?.label || 'Add something else'}`;
      mLines.push(`${THEME.peach}│${ftBg}${fitAnsi(` ${ftText}`, modalW - 2)}${ANSI.reset}${THEME.peach}│${ANSI.reset}`);
    }
    const hints = state.questionFreeTextMode
      ? 'Enter Submit custom answer · Esc Back to options'
      : [
          '↑/↓ Nav',
          isMulti ? 'Space Toggle · Enter Submit' : 'Enter Choose',
          hasFreeText ? 'T Custom' : null,
          hasClose ? 'X Close card' : null,
          'Esc Hide',
        ].filter(Boolean).join(' · ');
    mLines.push(`${THEME.peach}│${THEME.bgMantle}${THEME.muted}${fitAnsi(`  ${hints}`, modalW - 2)}${ANSI.reset}${THEME.peach}│${ANSI.reset}`);
    mLines.push(`${THEME.peach}╰${'─'.repeat(modalW - 2)}╯${ANSI.reset}`);
    mLines.forEach((ln, idx) => {
      frame += ANSI.moveTo(topRow + idx, leftCol) + ln;
    });
  }

  // Position cursor inside composer input row (H - 2)
  if (inputFocused) {
    const composerInputRow = H - 2;
    const composerInputCol = Math.min(W - 2, padL + 3 + cursorOffset);
    frame += ANSI.moveTo(composerInputRow, composerInputCol) + ANSI.showCursor;
  }

  frame += ANSI.syncEnd;
  return frame;
}
