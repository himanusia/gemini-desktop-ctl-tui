/**
 * Full-screen ANSI 24-bit (Catppuccin Mocha) renderer & command helpers
 * for gemini-desktop-ctl-tui. Zero external dependencies.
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
  fg: (r, g, b) => `\x1b[38;2;${r};${g};${b}m`,
  bg: (r, g, b) => `\x1b[48;2;${r};${g};${b}m`,
  moveTo: (row, col) => `${ESC}${row};${col}H`,
};

// Catppuccin Mocha palette
export const THEME = {
  text: ANSI.fg(205, 214, 244),        // #cdd6f4
  subtext: ANSI.fg(166, 173, 200),     // #a6adc8
  muted: ANSI.fg(108, 112, 134),       // #6c7086
  border: ANSI.fg(69, 71, 90),         // #45475a
  borderFocus: ANSI.fg(137, 180, 250), // #89b4fa
  blue: ANSI.fg(137, 180, 250),        // #89b4fa
  mauve: ANSI.fg(203, 166, 247),       // #cba6f7
  teal: ANSI.fg(148, 226, 213),        // #94e2d5
  green: ANSI.fg(166, 227, 161),       // #a6e3a1
  yellow: ANSI.fg(249, 226, 175),      // #f9e2af
  red: ANSI.fg(243, 139, 168),         // #f38ba8
  peach: ANSI.fg(250, 179, 135),       // #fab387
  bgSurface: ANSI.bg(49, 50, 68),      // #313244
  bgMantle: ANSI.bg(24, 24, 37),       // #181825
  bgOverlay: ANSI.bg(69, 71, 90),      // #45475a
  bgCode: ANSI.bg(36, 39, 58),         // #24273a
};

export const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

export const SLASH_COMMANDS = [
  { cmd: '/resume', desc: 'Open & focus sessions sidebar (or /resume <query>)' },
  { cmd: '/chats', desc: 'Toggle sessions sidebar & refresh live chats' },
  { cmd: '/model', desc: 'Open model picker (or /model helium|neon|carbon)' },
  { cmd: '/new', desc: 'Spawn a new Task session: /new <prompt>', requiresArg: true },
  { cmd: '/read', desc: 'Refresh latest assistant reply from active chat' },
  { cmd: '/status', desc: 'Refresh live Gemini Desktop status' },
  { cmd: '/acc', desc: 'Approve pending Allow/Izinkan prompt' },
  { cmd: '/foreground', desc: 'Toggle cross-Space --restore-window fallback (Ctrl+F)' },
  { cmd: '/clear', desc: 'Clear local viewport transcript' },
  { cmd: '/help', desc: 'Show keyboard shortcuts & commands' },
  { cmd: '/quit', desc: 'Exit Gemini Desktop TUI' },
];

export const MODELS = [
  { id: 'helium', name: 'Helium', desc: 'Fast everyday Gemini Desktop model' },
  { id: 'neon', name: 'Neon', desc: 'Balanced default Gemini Desktop model' },
  { id: 'carbon', name: 'Carbon', desc: 'Deepest reasoning Gemini Desktop model' },
];

const ANSI_RE = /\x1b\[[0-9;?]*[a-zA-Z]/g;
const ANSI_TOKEN_RE = /(\x1b\[[0-9;?]*[a-zA-Z])/g;

export function stripAnsi(str) {
  return String(str || '').replace(ANSI_RE, '');
}

export function charWidth(ch) {
  const cp = ch.codePointAt(0);
  if (cp == null) return 0;
  // Control chars & combining diacritical marks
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
  // Wide CJK, fullwidth forms, and common emoji blocks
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

export function padRightAnsi(str, width) {
  const vlen = visibleLen(str);
  if (vlen >= width) return str;
  return str + ' '.repeat(width - vlen);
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

/**
 * Claude Code / OpenCode slash-command resolver.
 * - Partial slash commands (e.g. "/res" + Enter) resolve to the highlighted match ("/resume").
 * - Commands requiring an argument (e.g. "/new" with no text) return { type: 'fill', input: '/new ' }.
 * - Unrecognized "/..." strings NEVER fall through as chat prompts to Gemini Desktop.
 */
export function resolveSlashCommand(rawInput, slashIdx = 0) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return { type: 'empty' };
  if (!trimmed.startsWith('/')) {
    return { type: 'prompt', text: trimmed };
  }

  const spaceIdx = trimmed.indexOf(' ');
  const rawCmd = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
  const arg = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();

  if (rawCmd === '/exit') {
    return { type: 'command', cmd: '/quit', arg };
  }

  const exact = SLASH_COMMANDS.find((c) => c.cmd === rawCmd);
  const matches = exact ? [exact] : SLASH_COMMANDS.filter((c) => c.cmd.startsWith(rawCmd));

  if (matches.length === 0) {
    return { type: 'unknown', command: rawCmd };
  }

  const picked = exact || matches[((slashIdx % matches.length) + matches.length) % matches.length];
  if (picked.requiresArg && !arg) {
    return { type: 'fill', input: `${picked.cmd} ` };
  }
  return { type: 'command', cmd: picked.cmd, arg };
}

/**
 * Clean human-readable formatter for nested JSON / Orca RPC errors.
 */
export function formatGdcError(err) {
  let msg = String(err?.message || err || 'Unknown error').trim();

  // Unwrap top-level CLI JSON error: {"ok":false,"error":"..."}
  if (msg.startsWith('{')) {
    try {
      const parsed = JSON.parse(msg);
      if (parsed && typeof parsed.error === 'string') {
        msg = parsed.error;
      } else if (parsed && typeof parsed.message === 'string') {
        msg = parsed.message;
      }
    } catch {}
  }

  // Unwrap embedded Orca RPC JSON payload
  const rpcIdx = msg.indexOf('returned error:');
  if (rpcIdx !== -1) {
    const tail = msg.slice(rpcIdx + 'returned error:'.length).trim();
    if (tail.startsWith('{')) {
      try {
        const inner = JSON.parse(tail);
        const code = String(inner.code || '').toLowerCase();
        const innerMsg = String(inner.message || '');
        if (code === 'background_unavailable' || innerMsg.toLowerCase().includes('on another space')) {
          return 'Gemini Desktop is on another macOS Space — move Gemini to this Space for silent clicks, or press Ctrl+F (/foreground) to allow bringing it forward briefly.';
        }
        if (innerMsg) return innerMsg;
      } catch {}
    }
  }

  const lower = msg.toLowerCase();
  if (lower.includes('background_unavailable') || lower.includes('on another space')) {
    return 'Gemini Desktop is on another macOS Space — move Gemini to this Space for silent clicks, or press Ctrl+F (/foreground) to allow bringing it forward briefly.';
  }
  if (lower.includes('etimedout') || lower.includes('timed out') || lower.includes('timeout')) {
    return 'Timed out waiting for Gemini Desktop AX response — try /status or restart Gemini if it is busy.';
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

function styleInlineMarkdown(line) {
  let out = line;
  out = out.replace(/`([^`]+)`/g, (_, code) => `${THEME.bgCode}${THEME.teal} ${code} ${ANSI.reset}${THEME.text}`);
  out = out.replace(/\*\*([^*]+)\*\*/g, (_, b) => `${ANSI.bold}${THEME.mauve}${b}${ANSI.reset}${THEME.text}`);
  return out;
}

export function formatMessageLines(msg, contentWidth) {
  const innerW = Math.max(12, contentWidth - 5);
  const lines = [];

  if (msg.role === 'user') {
    lines.push(`${THEME.mauve}┃ ${ANSI.bold}You${ANSI.reset} ${THEME.muted}${msg.time || ''}${ANSI.reset}`);
    for (const l of wrapPlain(msg.text, innerW)) {
      lines.push(`${THEME.mauve}┃ ${THEME.text}${l}${ANSI.reset}`);
    }
    lines.push('');
    return lines;
  }

  if (msg.role === 'system') {
    const color = msg.level === 'error' ? THEME.red : msg.level === 'warn' ? THEME.yellow : THEME.muted;
    const bullet = msg.level === 'error' ? '✕' : msg.level === 'warn' ? '▲' : '•';
    const wrapped = wrapPlain(msg.text, innerW);
    wrapped.forEach((l, idx) => {
      const prefix = idx === 0 ? `  ${bullet} ` : '    ';
      lines.push(`${color}${prefix}${l}${ANSI.reset}`);
    });
    lines.push('');
    return lines;
  }

  // Assistant message with lightweight Markdown rendering
  const modelTag = msg.model ? ` ${THEME.muted}· ${msg.model}${ANSI.reset}` : '';
  lines.push(`${THEME.blue}┃ ${ANSI.bold}✦ Gemini${ANSI.reset}${modelTag} ${THEME.muted}${msg.time || ''}${ANSI.reset}`);

  const rawLines = String(msg.text || '').split('\n');
  let inCode = false;
  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('```')) {
      inCode = !inCode;
      if (inCode) {
        const lang = trimmed.slice(3).trim();
        const label = lang ? ` ${lang} ` : '';
        const bar = '─'.repeat(Math.max(2, innerW - label.length - 2));
        lines.push(`${THEME.blue}┃ ${THEME.border}╭─${THEME.teal}${label}${THEME.border}${bar}${ANSI.reset}`);
      } else {
        lines.push(`${THEME.blue}┃ ${THEME.border}╰${'─'.repeat(Math.max(2, innerW - 1))}${ANSI.reset}`);
      }
      continue;
    }

    if (inCode) {
      for (const cl of wrapPlain(raw, innerW - 3)) {
        lines.push(`${THEME.blue}┃ ${THEME.border}│ ${THEME.bgCode}${THEME.teal}${fitAnsi(cl, innerW - 3)}${ANSI.reset}`);
      }
      continue;
    }

    if (/^#{1,3}\s+/.test(trimmed)) {
      const heading = trimmed.replace(/^#{1,3}\s+/, '');
      for (const hl of wrapPlain(heading, innerW)) {
        lines.push(`${THEME.blue}┃ ${ANSI.bold}${THEME.blue}${hl}${ANSI.reset}`);
      }
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const item = trimmed.replace(/^[-*]\s+/, '');
      const wrapped = wrapPlain(item, innerW - 2);
      wrapped.forEach((wl, idx) => {
        const prefix = idx === 0 ? `${THEME.teal}• ${THEME.text}` : `  ${THEME.text}`;
        lines.push(`${THEME.blue}┃ ${prefix}${styleInlineMarkdown(wl)}${ANSI.reset}`);
      });
      continue;
    }

    for (const pl of wrapPlain(raw, innerW)) {
      lines.push(`${THEME.blue}┃ ${THEME.text}${styleInlineMarkdown(pl)}${ANSI.reset}`);
    }
  }
  lines.push('');
  return lines;
}

export function renderFrame(state, cols = 100, rows = 30) {
  const W = Math.max(48, Math.floor(cols));
  const H = Math.max(14, Math.floor(rows));

  const sidebarOpen = Boolean(state.sidebarOpen) && W >= 72;
  const sidebarW = sidebarOpen ? Math.min(30, Math.floor(W * 0.28)) : 0;
  const mainW = sidebarOpen ? W - sidebarW - 1 : W;

  const spin = SPINNER_FRAMES[(state.spinnerIdx || 0) % SPINNER_FRAMES.length];

  // 1. Header bar (Row 1)
  const fgPill = state.restoreWindow ? `${THEME.bgSurface}${THEME.peach} ◰ FG ${ANSI.reset}${THEME.bgMantle} ` : '';
  const modelPill = `${THEME.bgSurface}${THEME.mauve} ◆ ${state.currentModel || 'Neon'} ${ANSI.reset}`;
  let statusPill;
  if (state.busyLabel) {
    statusPill = `${THEME.bgSurface}${THEME.yellow} ${spin} ${truncatePlain(state.busyLabel, 18)} ${ANSI.reset}`;
  } else if (!state.connected) {
    statusPill = `${THEME.bgSurface}${THEME.red} ○ OFFLINE ${ANSI.reset}`;
  } else if (state.approvalPending) {
    statusPill = `${THEME.bgSurface}${THEME.red}${ANSI.bold} ▲ APPROVAL ${ANSI.reset}`;
  } else if (state.generating) {
    statusPill = `${THEME.bgSurface}${THEME.yellow} ◐ GENERATING ${ANSI.reset}`;
  } else {
    statusPill = `${THEME.bgSurface}${THEME.green} ● READY ${ANSI.reset}`;
  }

  const headerRight = `${fgPill}${modelPill}${THEME.bgMantle} ${statusPill}${THEME.bgMantle} `;
  const maxTitleW = Math.max(8, W - visibleLen(headerRight) - 24);
  const title = truncatePlain(state.activeChat || 'Gemini Desktop', maxTitleW);
  const headerLeft = `${THEME.bgMantle}${ANSI.bold}${THEME.blue} ✦ Gemini Desktop ${ANSI.reset}${THEME.bgMantle}${THEME.muted}│ ${THEME.text}${title} `;
  const headerGap = Math.max(1, W - visibleLen(headerLeft) - visibleLen(headerRight));
  const headerLine = fitAnsi(`${headerLeft}${' '.repeat(headerGap)}${headerRight}${ANSI.reset}`, W);

  // 2. Optional approval alert bar
  const alertLines = [];
  if (state.approvalPending) {
    const msg = ` ▲ Approval pending in Gemini Desktop — press Ctrl+A or type /acc to approve `;
    alertLines.push(`${THEME.bgOverlay}${THEME.red}${ANSI.bold}${fitAnsi(truncatePlain(msg, W), W)}${ANSI.reset}`);
  }

  // 3. Composer box (ALWAYS 3 rows pinned right above Footer)
  const composerW = mainW;
  const composerInnerW = Math.max(10, composerW - 4);
  const inputFocused = state.focus === 'input' && !state.modelModalOpen;
  const bColor = inputFocused ? THEME.borderFocus : THEME.border;

  const promptPrefix = `${THEME.mauve}${ANSI.bold}❯ ${ANSI.reset}`;
  const rawInput = state.input || '';
  const placeholder = `${THEME.muted}${truncatePlain('Message Gemini Desktop… (/ for commands, Ctrl+M model)', Math.max(8, composerInnerW - 2))}${ANSI.reset}`;
  let inputDisplay;
  let cursorOffset = 2; // after '❯ '
  if (!rawInput) {
    inputDisplay = `${promptPrefix}${placeholder}`;
  } else {
    const chars = [...rawInput];
    const maxInputW = Math.max(4, composerInnerW - 2);
    const curPos = Math.min(chars.length, Math.max(0, state.cursor || 0));
    let start = 0;
    if (curPos > maxInputW) start = curPos - maxInputW;
    const slice = chars.slice(start, start + maxInputW).join('');
    cursorOffset = 2 + visibleLen(chars.slice(start, curPos).join(''));
    inputDisplay = `${promptPrefix}${THEME.text}${slice}${ANSI.reset}`;
  }

  const topTitle = ` ${state.focus === 'sidebar' ? 'Sidebar focused (Esc/Tab to type)' : 'Composer'} `;
  const topTitleClamped = truncatePlain(topTitle, Math.max(4, composerW - 4));
  const topDash = Math.max(0, composerW - 3 - visibleLen(topTitleClamped));
  const composerLines = [
    fitAnsi(`${bColor}╭─${THEME.muted}${topTitleClamped}${bColor}${'─'.repeat(topDash)}╮${ANSI.reset}`, composerW),
    fitAnsi(`${bColor}│ ${fitAnsi(inputDisplay, composerInnerW)} ${bColor}│${ANSI.reset}`, composerW),
    fitAnsi(`${bColor}╰${'─'.repeat(Math.max(0, composerW - 2))}╯${ANSI.reset}`, composerW),
  ];

  // Slash autocomplete popup (above composer, if input starts with '/')
  const popupLines = [];
  if (inputFocused && rawInput.startsWith('/') && !rawInput.includes(' ')) {
    const matches = getSlashMatches(rawInput).slice(0, 6);
    if (matches.length) {
      const pHeader = ' Commands (↑/↓ · Enter/Tab) ';
      const pDash = Math.max(0, composerW - 3 - visibleLen(pHeader));
      popupLines.push(fitAnsi(`${THEME.border}┌─${THEME.blue}${pHeader}${THEME.border}${'─'.repeat(pDash)}┐${ANSI.reset}`, composerW));
      const selPos = ((state.slashIdx || 0) % matches.length + matches.length) % matches.length;
      matches.forEach((m, idx) => {
        const sel = idx === selPos;
        const bg = sel ? THEME.bgSurface : '';
        const arrow = sel ? `${THEME.blue}▸ ` : '  ';
        const lineText = `${arrow}${THEME.mauve}${m.cmd.padEnd(12)} ${THEME.subtext}${truncatePlain(m.desc, Math.max(6, composerW - 18))}`;
        popupLines.push(fitAnsi(`${THEME.border}│${bg}${fitAnsi(lineText, composerW - 2)}${ANSI.reset}${THEME.border}│${ANSI.reset}`, composerW));
      });
      popupLines.push(fitAnsi(`${THEME.border}└${'─'.repeat(Math.max(0, composerW - 2))}┘${ANSI.reset}`, composerW));
    }
  }

  // Footer (Row H)
  const footerText = ` Ctrl+B Sidebar · Ctrl+M Model · Ctrl+F Cross-Space${state.restoreWindow ? '(ON)' : ''} · Ctrl+A Approve · Ctrl+R Refresh · Ctrl+C Quit`;
  const footerLine = `${THEME.bgMantle}${THEME.muted}${fitAnsi(truncatePlain(footerText, W), W)}${ANSI.reset}`;

  // 4. Middle area height
  const bodyH = Math.max(4, H - 1 - alertLines.length - 1);
  const transcriptH = Math.max(1, bodyH - composerLines.length - popupLines.length);

  // Build transcript lines
  const allTranscriptLines = [];
  if (!state.messages || state.messages.length === 0) {
    allTranscriptLines.push('');
    allTranscriptLines.push(`  ${ANSI.bold}${THEME.blue}✦ Gemini Desktop TUI${ANSI.reset} ${THEME.muted}v0.3.1${ANSI.reset}`);
    allTranscriptLines.push(`  ${THEME.subtext}Connected directly to your macOS Gemini Desktop app via gemini-desktop-ctl.${ANSI.reset}`);
    allTranscriptLines.push('');
    allTranscriptLines.push(`  ${THEME.muted}• Type any message below and press Enter to chat${ANSI.reset}`);
    allTranscriptLines.push(`  ${THEME.muted}• Type ${THEME.text}/res${THEME.muted} + Enter (or ${THEME.text}Ctrl+B${THEME.muted}) to browse & switch sessions${ANSI.reset}`);
    allTranscriptLines.push(`  ${THEME.muted}• Press ${THEME.text}Ctrl+M${THEME.muted} to switch models (${THEME.mauve}Helium / Neon / Carbon${THEME.muted})${ANSI.reset}`);
    allTranscriptLines.push(`  ${THEME.muted}• Press ${THEME.text}Ctrl+F${THEME.muted} if Gemini Desktop is on another macOS Space${ANSI.reset}`);
  } else {
    for (const m of state.messages) {
      allTranscriptLines.push(...formatMessageLines(m, mainW));
    }
  }

  if (state.busyLabel) {
    allTranscriptLines.push(`${THEME.yellow}  ${spin} ${state.busyLabel}...${ANSI.reset}`);
  }

  const maxScroll = Math.max(0, allTranscriptLines.length - transcriptH);
  const scrollOffset = Math.min(maxScroll, Math.max(0, state.scrollOffset || 0));
  const startIdx = Math.max(0, allTranscriptLines.length - transcriptH - scrollOffset);
  const visibleTranscript = allTranscriptLines.slice(startIdx, startIdx + transcriptH);
  while (visibleTranscript.length < transcriptH) {
    visibleTranscript.push('');
  }

  const rightColumn = [...visibleTranscript, ...popupLines, ...composerLines];
  // Strictly clamp rightColumn to exactly bodyH rows, keeping composer at the bottom
  const finalRight = rightColumn.length > bodyH
    ? rightColumn.slice(rightColumn.length - bodyH)
    : [...Array(bodyH - rightColumn.length).fill(''), ...rightColumn];

  // Build sidebar column (if open)
  const bodyRows = [];
  if (sidebarOpen) {
    const sbBorder = state.focus === 'sidebar' ? THEME.borderFocus : THEME.border;
    const sidebarRows = [];
    sidebarRows.push(`${THEME.bgMantle}${ANSI.bold}${THEME.subtext}${fitAnsi(' SESSIONS (↑/↓ Enter)', sidebarW)}${ANSI.reset}`);
    const chats = state.chats || [];
    if (chats.length === 0) {
      sidebarRows.push(`${THEME.muted}${fitAnsi('  (press Ctrl+R to load)', sidebarW)}${ANSI.reset}`);
    } else {
      const listH = Math.max(1, bodyH - 1);
      const selIdx = Math.min(Math.max(0, state.sidebarIdx || 0), chats.length - 1);
      let sbStart = 0;
      if (selIdx >= listH) sbStart = selIdx - listH + 1;
      for (const [i, c] of chats.slice(sbStart, sbStart + listH).entries()) {
        const realIdx = sbStart + i;
        const isCursor = state.focus === 'sidebar' && realIdx === selIdx;
        const isActive = c.selected || (state.activeChat && c.title === state.activeChat);
        const prefix = isCursor ? '▸ ' : isActive ? '● ' : '  ';
        const dot = c.inProgress ? ' ◐' : '';
        const label = truncatePlain(c.title || 'Untitled', Math.max(4, sidebarW - 4 - visibleLen(dot)));
        const bg = isCursor ? THEME.bgSurface : '';
        const fg = isCursor ? `${ANSI.bold}${THEME.blue}` : isActive ? THEME.green : THEME.subtext;
        sidebarRows.push(`${bg}${fg}${fitAnsi(`${prefix}${label}${dot}`, sidebarW)}${ANSI.reset}`);
      }
    }
    while (sidebarRows.length < bodyH) {
      sidebarRows.push(' '.repeat(sidebarW));
    }

    for (let r = 0; r < bodyH; r += 1) {
      bodyRows.push(fitAnsi(`${sidebarRows[r]}${sbBorder}│${ANSI.reset}${fitAnsi(finalRight[r] || '', mainW)}`, W));
    }
  } else {
    for (let r = 0; r < bodyH; r += 1) {
      bodyRows.push(fitAnsi(finalRight[r] || '', W));
    }
  }

  // Assemble exact H rows with explicit ANSI.moveTo(row, 1) — ZERO '\n', ZERO wrap/scroll!
  const allRows = [headerLine, ...alertLines, ...bodyRows, footerLine].slice(0, H);
  while (allRows.length < H) {
    allRows.splice(allRows.length - 1, 0, ' '.repeat(W));
  }

  let frame = ANSI.syncStart + ANSI.hideCursor;
  for (let i = 0; i < H; i += 1) {
    frame += `${ANSI.moveTo(i + 1, 1)}${ANSI.clearLine}${fitAnsi(allRows[i], W)}${ANSI.reset}`;
  }

  // 5. Optional centered Model Picker Modal (Ctrl+M)
  if (state.modelModalOpen) {
    const modalW = Math.min(52, W - 4);
    const modalH = MODELS.length + 5;
    const topRow = Math.max(2, Math.floor((H - modalH) / 2));
    const leftCol = Math.max(2, Math.floor((W - modalW) / 2));
    const lines = [];
    const titleStr = ' Select Gemini Desktop Model ';
    lines.push(`${THEME.borderFocus}╭─${ANSI.bold}${THEME.blue}${titleStr}${ANSI.reset}${THEME.borderFocus}${'─'.repeat(Math.max(0, modalW - 3 - titleStr.length))}╮${ANSI.reset}`);
    lines.push(`${THEME.borderFocus}│${THEME.bgMantle}${' '.repeat(modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
    MODELS.forEach((m, idx) => {
      const sel = idx === ((state.modelIdx || 0) % MODELS.length);
      const isCur = String(state.currentModel || '').toLowerCase() === m.id;
      const bg = sel ? THEME.bgSurface : THEME.bgMantle;
      const marker = sel ? `${THEME.mauve}▸ ` : '  ';
      const curTag = isCur ? ` ${THEME.green}(active)` : '';
      const rowContent = `${marker}${ANSI.bold}${THEME.text}${m.name.padEnd(8)}${ANSI.reset}${bg}${THEME.subtext}${truncatePlain(m.desc, Math.max(8, modalW - 22))}${curTag}`;
      lines.push(`${THEME.borderFocus}│${bg}${fitAnsi(rowContent, modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
    });
    lines.push(`${THEME.borderFocus}│${THEME.bgMantle}${THEME.muted}${fitAnsi('  ↑/↓ Navigate · Enter Select · Esc Cancel', modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
    lines.push(`${THEME.borderFocus}╰${'─'.repeat(modalW - 2)}╯${ANSI.reset}`);
    lines.forEach((ln, idx) => {
      frame += ANSI.moveTo(topRow + idx, leftCol) + ln;
    });
  }

  // Position cursor cleanly inside the middle row of the 3-row composer (H - 2)
  if (inputFocused) {
    const composerInputRow = H - 2;
    const composerInputCol = Math.min(W - 2, (sidebarOpen ? sidebarW + 1 : 0) + 3 + cursorOffset);
    frame += ANSI.moveTo(composerInputRow, composerInputCol) + ANSI.showCursor;
  }

  frame += ANSI.syncEnd;
  return frame;
}
