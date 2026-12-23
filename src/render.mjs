/**
 * Full-screen ANSI 24-bit (Catppuccin Mocha) renderer for gemini-desktop-ctl-tui.
 * Zero external dependencies.
 */

const ESC = '\x1b[';
export const ANSI = {
  altOn: '\x1b[?1049h',
  altOff: '\x1b[?1049l',
  hideCursor: '\x1b[?25l',
  showCursor: '\x1b[?25h',
  clear: '\x1b[2J\x1b[H',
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
  text: ANSI.fg(205, 214, 244),       // #cdd6f4
  subtext: ANSI.fg(166, 173, 200),    // #a6adc8
  muted: ANSI.fg(108, 112, 134),      // #6c7086
  border: ANSI.fg(69, 71, 90),        // #45475a
  borderFocus: ANSI.fg(137, 180, 250),// #89b4fa
  blue: ANSI.fg(137, 180, 250),       // #89b4fa
  mauve: ANSI.fg(203, 166, 247),      // #cba6f7
  teal: ANSI.fg(148, 226, 213),       // #94e2d5
  green: ANSI.fg(166, 227, 161),      // #a6e3a1
  yellow: ANSI.fg(249, 226, 175),     // #f9e2af
  red: ANSI.fg(243, 139, 168),        // #f38ba8
  peach: ANSI.fg(250, 179, 135),      // #fab387
  bgSurface: ANSI.bg(49, 50, 68),     // #313244
  bgMantle: ANSI.bg(24, 24, 37),      // #181825
  bgOverlay: ANSI.bg(69, 71, 90),     // #45475a
  bgCode: ANSI.bg(36, 39, 58),        // #24273a
};

export const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

export const SLASH_COMMANDS = [
  { cmd: '/resume', desc: 'Browse & resume Gemini Desktop sessions instantly' },
  { cmd: '/chats', desc: 'Toggle & refresh Gemini Desktop sessions sidebar' },
  { cmd: '/model', desc: 'Open interactive model picker (Helium / Neon / Carbon)' },
  { cmd: '/new', desc: 'Spawn a new Task session: /new <prompt>' },
  { cmd: '/read', desc: 'Refresh latest assistant reply from active chat' },
  { cmd: '/status', desc: 'Refresh live Gemini Desktop status' },
  { cmd: '/acc', desc: 'Approve pending Allow/Izinkan prompt' },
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

export function stripAnsi(str) {
  return String(str || '').replace(ANSI_RE, '');
}

export function visibleLen(str) {
  return [...stripAnsi(str)].length;
}

export function truncatePlain(str, maxLen) {
  const chars = [...String(str || '')];
  if (maxLen <= 0) return '';
  if (chars.length <= maxLen) return chars.join('');
  if (maxLen === 1) return '…';
  return chars.slice(0, maxLen - 1).join('') + '…';
}

export function padRightAnsi(str, width) {
  const vlen = visibleLen(str);
  if (vlen >= width) return str;
  return str + ' '.repeat(width - vlen);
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
      if ([...(current + word)].length <= safeWidth) {
        current += word;
      } else if (!current) {
        let rest = [...word];
        while (rest.length > safeWidth) {
          out.push(rest.slice(0, safeWidth).join(''));
          rest = rest.slice(safeWidth);
        }
        current = rest.join('');
      } else {
        out.push(current.trimEnd());
        current = word.trimStart();
        while ([...current].length > safeWidth) {
          const chars = [...current];
          out.push(chars.slice(0, safeWidth).join(''));
          current = chars.slice(safeWidth).join('');
        }
      }
    }
    if (current) out.push(current.trimEnd());
  }
  return out.length ? out : [''];
}

function styleInlineMarkdown(line) {
  let out = line;
  // Inline code `...`
  out = out.replace(/`([^`]+)`/g, (_, code) => `${THEME.bgCode}${THEME.teal} ${code} ${ANSI.reset}${THEME.text}`);
  // Bold **...**
  out = out.replace(/\*\*([^*]+)\*\*/g, (_, b) => `${ANSI.bold}${THEME.mauve}${b}${ANSI.reset}${THEME.text}`);
  return out;
}

export function formatMessageLines(msg, contentWidth) {
  const innerW = Math.max(12, contentWidth - 4);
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
    for (const l of wrapPlain(msg.text, innerW)) {
      lines.push(`${THEME.muted}  • ${l}${ANSI.reset}`);
    }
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
        lines.push(`${THEME.blue}┃ ${THEME.border}│ ${THEME.bgCode}${THEME.teal}${padRightAnsi(cl, innerW - 3)}${ANSI.reset}`);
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
  const W = Math.max(48, cols);
  const H = Math.max(14, rows);

  const sidebarOpen = Boolean(state.sidebarOpen) && W >= 72;
  const sidebarW = sidebarOpen ? Math.min(30, Math.floor(W * 0.28)) : 0;
  const mainW = sidebarOpen ? W - sidebarW - 1 : W;

  const spin = SPINNER_FRAMES[state.spinnerIdx % SPINNER_FRAMES.length];

  // 1. Header bar (1 row)
  const title = truncatePlain(state.activeChat || 'Gemini Desktop', Math.max(12, W - 46));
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

  const headerLeft = `${THEME.bgMantle}${ANSI.bold}${THEME.blue} ✦ Gemini Desktop ${ANSI.reset}${THEME.bgMantle}${THEME.muted}│ ${THEME.text}${title} `;
  const headerRight = `${modelPill}${THEME.bgMantle} ${statusPill}${THEME.bgMantle} `;
  const headerGap = Math.max(1, W - visibleLen(headerLeft) - visibleLen(headerRight));
  const headerLine = `${headerLeft}${' '.repeat(headerGap)}${headerRight}${ANSI.reset}`;

  // 2. Approval alert bar (optional 1 row)
  const alertLines = [];
  if (state.approvalPending) {
    const msg = ` ▲ Approval pending in Gemini Desktop — press Ctrl+A or type /acc to approve `;
    alertLines.push(`${THEME.bgOverlay}${THEME.red}${ANSI.bold}${padRightAnsi(truncatePlain(msg, W), W)}${ANSI.reset}`);
  }

  // 3. Composer box (3 rows) + footer (1 row)
  const composerW = mainW;
  const composerInnerW = Math.max(10, composerW - 4);
  const inputFocused = state.focus === 'input' && !state.modelModalOpen;
  const bColor = inputFocused ? THEME.borderFocus : THEME.border;

  const promptPrefix = `${THEME.mauve}${ANSI.bold}❯ ${ANSI.reset}`;
  const rawInput = state.input || '';
  const placeholder = `${THEME.muted}Message Gemini Desktop… (/ for commands, Ctrl+M model)${ANSI.reset}`;
  let inputDisplay;
  let cursorOffset = 2; // after '❯ '
  if (!rawInput) {
    inputDisplay = `${promptPrefix}${placeholder}`;
  } else {
    const chars = [...rawInput];
    const maxInputW = composerInnerW - 2;
    let start = 0;
    if (state.cursor > maxInputW) start = state.cursor - maxInputW;
    const slice = chars.slice(start, start + maxInputW).join('');
    cursorOffset = 2 + (state.cursor - start);
    inputDisplay = `${promptPrefix}${THEME.text}${slice}${ANSI.reset}`;
  }

  const topTitle = ` ${state.focus === 'sidebar' ? 'Sidebar focused (Esc/Tab to type)' : 'Composer'} `;
  const topDash = Math.max(0, composerW - 3 - topTitle.length);
  const composerLines = [
    `${bColor}╭─${THEME.muted}${topTitle}${bColor}${'─'.repeat(topDash)}╮${ANSI.reset}`,
    `${bColor}│ ${padRightAnsi(inputDisplay, composerInnerW)} ${bColor}│${ANSI.reset}`,
    `${bColor}╰${'─'.repeat(Math.max(0, composerW - 2))}╯${ANSI.reset}`,
  ];

  // Slash autocomplete popup (above composer, if input starts with '/')
  const popupLines = [];
  if (inputFocused && rawInput.startsWith('/') && !rawInput.includes(' ')) {
    const q = rawInput.toLowerCase();
    const matches = SLASH_COMMANDS.filter((c) => c.cmd.startsWith(q)).slice(0, 6);
    if (matches.length) {
      popupLines.push(`${THEME.border}┌─ ${THEME.blue}Commands ${THEME.border}${'─'.repeat(Math.max(0, composerW - 13))}┐${ANSI.reset}`);
      matches.forEach((m, idx) => {
        const sel = idx === (state.slashIdx % matches.length);
        const bg = sel ? THEME.bgSurface : '';
        const lineText = ` ${THEME.mauve}${m.cmd.padEnd(9)} ${THEME.subtext}${truncatePlain(m.desc, Math.max(8, composerW - 15))}`;
        popupLines.push(`${THEME.border}│${bg}${padRightAnsi(lineText, composerW - 2)}${ANSI.reset}${THEME.border}│${ANSI.reset}`);
      });
      popupLines.push(`${THEME.border}└${'─'.repeat(Math.max(0, composerW - 2))}┘${ANSI.reset}`);
    }
  }

  // Footer (1 row)
  const footerText = ` Ctrl+B Sidebar · Ctrl+M Model · Ctrl+A Approve · Ctrl+R Refresh · PgUp/Dn Scroll · Ctrl+C Quit`;
  const footerLine = `${THEME.bgMantle}${THEME.muted}${padRightAnsi(truncatePlain(footerText, W), W)}${ANSI.reset}`;

  // 4. Middle area height
  const bodyH = Math.max(4, H - 1 - alertLines.length - 1); // minus header, alerts, footer
  const transcriptH = Math.max(2, bodyH - composerLines.length - popupLines.length);

  // Build transcript lines
  const allTranscriptLines = [];
  if (!state.messages || state.messages.length === 0) {
    allTranscriptLines.push('');
    allTranscriptLines.push(`  ${ANSI.bold}${THEME.blue}✦ Gemini Desktop TUI${ANSI.reset} ${THEME.muted}v0.3.0${ANSI.reset}`);
    allTranscriptLines.push(`  ${THEME.subtext}Connected directly to your macOS Gemini Desktop app via gemini-desktop-ctl.${ANSI.reset}`);
    allTranscriptLines.push('');
    allTranscriptLines.push(`  ${THEME.muted}• Type any message below and press Enter to chat${ANSI.reset}`);
    allTranscriptLines.push(`  ${THEME.muted}• Press ${THEME.text}Ctrl+B${THEME.muted} to browse & switch Gemini Desktop sessions${ANSI.reset}`);
    allTranscriptLines.push(`  ${THEME.muted}• Press ${THEME.text}Ctrl+M${THEME.muted} to switch models (${THEME.mauve}Helium / Neon / Carbon${THEME.muted})${ANSI.reset}`);
    allTranscriptLines.push(`  ${THEME.muted}• Type ${THEME.text}/read${THEME.muted} to pull the latest reply from the active desktop tab${ANSI.reset}`);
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
  while (rightColumn.length < bodyH) rightColumn.unshift('');

  // Build sidebar column (if open)
  const bodyRows = [];
  if (sidebarOpen) {
    const sbBorder = state.focus === 'sidebar' ? THEME.borderFocus : THEME.border;
    const sidebarRows = [];
    sidebarRows.push(`${THEME.bgMantle}${ANSI.bold}${THEME.subtext}${padRightAnsi(' SESSIONS (↑/↓ Enter)', sidebarW)}${ANSI.reset}`);
    const chats = state.chats || [];
    if (chats.length === 0) {
      sidebarRows.push(`${THEME.muted}${padRightAnsi('  (press Ctrl+R to load)', sidebarW)}${ANSI.reset}`);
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
        const label = truncatePlain(c.title || 'Untitled', Math.max(6, sidebarW - 4 - dot.length));
        const bg = isCursor ? THEME.bgSurface : '';
        const fg = isCursor ? `${ANSI.bold}${THEME.blue}` : isActive ? THEME.green : THEME.subtext;
        sidebarRows.push(`${bg}${fg}${padRightAnsi(`${prefix}${label}${dot}`, sidebarW)}${ANSI.reset}`);
      }
    }
    while (sidebarRows.length < bodyH) {
      sidebarRows.push(' '.repeat(sidebarW));
    }

    for (let r = 0; r < bodyH; r += 1) {
      bodyRows.push(`${sidebarRows[r]}${sbBorder}│${ANSI.reset}${padRightAnsi(rightColumn[r] || '', mainW)}`);
    }
  } else {
    for (let r = 0; r < bodyH; r += 1) {
      bodyRows.push(padRightAnsi(rightColumn[r] || '', mainW));
    }
  }

  let frame = ANSI.clear + [headerLine, ...alertLines, ...bodyRows, footerLine].join('\n');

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
      const sel = idx === (state.modelIdx % MODELS.length);
      const isCur = String(state.currentModel || '').toLowerCase() === m.id;
      const bg = sel ? THEME.bgSurface : THEME.bgMantle;
      const marker = sel ? `${THEME.mauve}▸ ` : '  ';
      const curTag = isCur ? ` ${THEME.green}(active)` : '';
      const rowContent = `${marker}${ANSI.bold}${THEME.text}${m.name.padEnd(8)}${ANSI.reset}${bg}${THEME.subtext}${truncatePlain(m.desc, Math.max(8, modalW - 22))}${curTag}`;
      lines.push(`${THEME.borderFocus}│${bg}${padRightAnsi(rowContent, modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
    });
    lines.push(`${THEME.borderFocus}│${THEME.bgMantle}${THEME.muted}${padRightAnsi('  ↑/↓ Navigate · Enter Select · Esc Cancel', modalW - 2)}${ANSI.reset}${THEME.borderFocus}│${ANSI.reset}`);
    lines.push(`${THEME.borderFocus}╰${'─'.repeat(modalW - 2)}╯${ANSI.reset}`);
    lines.forEach((ln, idx) => {
      frame += ANSI.moveTo(topRow + idx, leftCol) + ln;
    });
  }

  // Position cursor cleanly inside composer when focused
  if (inputFocused) {
    const composerInputRow = 1 + alertLines.length + bodyH - 1;
    const composerInputCol = (sidebarOpen ? sidebarW + 1 : 0) + 3 + cursorOffset;
    frame += ANSI.showCursor + ANSI.moveTo(composerInputRow, composerInputCol);
  } else {
    frame += ANSI.hideCursor;
  }

  return frame;
}
