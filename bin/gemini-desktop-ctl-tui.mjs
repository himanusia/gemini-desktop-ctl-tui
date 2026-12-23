#!/usr/bin/env node
/**
 * gemini-desktop-ctl-tui — Full-screen OpenCode / Claude Code style interactive TUI
 * plugin for gemini-desktop-ctl.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import {
  ANSI,
  MODELS,
  SLASH_COMMANDS,
  renderFrame,
} from '../src/render.mjs';

const VERSION = '0.3.0';
const GDC_BIN = process.env.GEMINI_CTL_BIN || path.join(os.homedir(), '.local', 'bin', 'gemini-desktop-ctl');

function runGdc(args, timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      PATH: `/opt/homebrew/bin:${path.join(os.homedir(), '.local', 'bin')}:/usr/local/bin:/usr/bin:/bin`,
    };
    execFile(
      GDC_BIN,
      args,
      { encoding: 'utf8', timeout: timeoutMs, env, maxBuffer: 10 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error((stderr || stdout || err.message).trim()));
          return;
        }
        resolve(stdout.trim());
      }
    );
  });
}

async function runGdcJson(args, timeoutMs = 45000) {
  const out = await runGdc([...args, '--json'], timeoutMs);
  return JSON.parse(out);
}

function nowTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function printCliHelp() {
  console.log(`Gemini Desktop TUI (v${VERSION}) — full-screen plugin for gemini-desktop-ctl

Usage:
  gemini-desktop-ctl tui
  gemini-desktop-ctl-tui [--version | --help]

Shortcuts inside TUI:
  Ctrl+B        Toggle sessions sidebar
  Ctrl+M        Open model picker (Helium / Neon / Carbon)
  Ctrl+A        Approve pending Allow/Izinkan prompt
  Ctrl+R        Refresh status, sessions, and latest reply
  Tab / Esc     Switch focus between sidebar and composer
  PgUp / PgDn   Scroll transcript
  Ctrl+C        Exit

Slash commands:
  /chats, /model [name], /new <prompt>, /read, /status, /acc, /clear, /help, /quit`);
}

class GeminiDesktopTuiApp {
  constructor() {
    this.state = {
      connected: false,
      activeChat: 'Connecting…',
      currentModel: 'Neon',
      generating: false,
      approvalPending: false,
      busyLabel: 'Connecting',
      spinnerIdx: 0,
      sidebarOpen: true,
      sidebarIdx: 0,
      chats: [],
      messages: [],
      input: '',
      cursor: 0,
      focus: 'input', // 'input' | 'sidebar'
      scrollOffset: 0,
      slashIdx: 0,
      modelModalOpen: false,
      modelIdx: 1,
    };
    this.spinTimer = null;
    this.exiting = false;
  }

  render() {
    if (this.exiting) return;
    const cols = process.stdout.columns || 100;
    const rows = process.stdout.rows || 30;
    process.stdout.write(renderFrame(this.state, cols, rows));
  }

  pushMsg(role, text, extra = {}) {
    this.state.messages.push({
      role,
      text: String(text || ''),
      time: nowTime(),
      ...extra,
    });
    this.state.scrollOffset = 0;
    this.render();
  }

  setBusy(label) {
    this.state.busyLabel = label;
    if (label && !this.spinTimer) {
      this.spinTimer = setInterval(() => {
        this.state.spinnerIdx = (this.state.spinnerIdx + 1) % 10;
        this.render();
      }, 90);
    } else if (!label && this.spinTimer) {
      clearInterval(this.spinTimer);
      this.spinTimer = null;
    }
    this.render();
  }

  loadCachedSessions() {
    const seen = new Set();
    const cached = [];
    const cfgDir = path.join(os.homedir(), '.config', 'gemini-desktop-ctl');
    for (const file of ['acp-sessions.json', 'agents.json']) {
      try {
        const p = path.join(cfgDir, file);
        if (!fs.existsSync(p)) continue;
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        const list = parsed.sessions
          ? Object.values(parsed.sessions)
          : parsed.agents
          ? Object.values(parsed.agents)
          : [];
        for (const item of list) {
          const title = item.chatTitle || item.title;
          if (!title || seen.has(title.toLowerCase())) continue;
          seen.add(title.toLowerCase());
          cached.push({ title, selected: false, inProgress: item.status === 'running' });
        }
      } catch {}
    }
    if (cached.length && this.state.chats.length === 0) {
      this.state.chats = cached.slice(0, 30);
    }
  }

  async refreshChats() {
    this.setBusy('Loading sessions');
    try {
      const ch = await runGdcJson(['list-chats'], 45000);
      this.state.chats = (ch.chats || []).slice(0, 30);
      const activeIdx = this.state.chats.findIndex((c) => c.selected);
      if (activeIdx >= 0) {
        this.state.sidebarIdx = activeIdx;
        this.state.activeChat = this.state.chats[activeIdx].title;
      }
      this.state.connected = true;
    } catch (err) {
      this.pushMsg('system', `Could not refresh sessions: ${err.message}`);
    }
    this.setBusy(null);
  }

  async refreshAll({ pullReply = false, includeChats = false } = {}) {
    this.loadCachedSessions();
    this.setBusy('Syncing status');
    try {
      const st = await runGdcJson(['status'], 45000);
      this.state.connected = true;
      this.state.activeChat = st.activeChat?.title || st.window?.title || 'Gemini Desktop';
      this.state.currentModel = st.currentModel || this.state.currentModel;
      this.state.generating = Boolean(st.generating);
      this.state.approvalPending = Boolean(st.approvalPending);
      const mIdx = MODELS.findIndex((m) => m.id === String(this.state.currentModel).toLowerCase());
      if (mIdx >= 0) this.state.modelIdx = mIdx;
      if (this.state.activeChat && !this.state.chats.some((c) => c.title === this.state.activeChat)) {
        this.state.chats.unshift({ title: this.state.activeChat, selected: true, inProgress: this.state.generating });
      }
    } catch (err) {
      this.state.connected = false;
      this.pushMsg('system', `Could not connect to Gemini Desktop: ${err.message}`);
    }

    if (includeChats) {
      try {
        const ch = await runGdcJson(['list-chats'], 45000);
        this.state.chats = (ch.chats || []).slice(0, 30);
        const activeIdx = this.state.chats.findIndex((c) => c.selected);
        if (activeIdx >= 0) this.state.sidebarIdx = activeIdx;
      } catch {}
    }

    if (pullReply && this.state.connected) {
      try {
        const rep = await runGdcJson(['read-reply'], 45000);
        if (rep?.reply?.text) {
          this.pushMsg('assistant', rep.reply.text, { model: this.state.currentModel });
        }
      } catch {}
    }

    this.setBusy(null);
  }

  async switchChat(title) {
    this.setBusy(`Switching chat`);
    try {
      const res = await runGdcJson(['switch-chat', title], 45000);
      this.state.activeChat = res.switchedTo || title;
      this.state.focus = 'input';
      this.state.messages = [];
      this.pushMsg('system', `Switched to "${this.state.activeChat}"`);
      const rep = await runGdcJson(['read-reply'], 45000).catch(() => null);
      if (rep?.reply?.text) {
        this.pushMsg('assistant', rep.reply.text, { model: this.state.currentModel });
      }
      const ch = await runGdcJson(['list-chats'], 45000).catch(() => null);
      if (ch?.chats) this.state.chats = ch.chats.slice(0, 30);
    } catch (err) {
      this.pushMsg('system', `Failed to switch chat: ${err.message}`);
    }
    this.setBusy(null);
  }

  async setModel(modelId) {
    this.state.modelModalOpen = false;
    this.setBusy(`Setting ${modelId}`);
    try {
      const res = await runGdcJson(['set-model', modelId], 45000);
      this.state.currentModel = res.currentModel || modelId;
      this.pushMsg('system', `Model switched to ${this.state.currentModel}`);
    } catch (err) {
      this.pushMsg('system', `Failed to set model: ${err.message}`);
    }
    this.setBusy(null);
  }

  async approvePending() {
    this.setBusy('Approving');
    try {
      const res = await runGdcJson(['approve', '--yes'], 45000);
      this.state.approvalPending = false;
      this.pushMsg('system', `Approved: ${res.clicked?.label || 'Allow'} in ${res.windowTitle || this.state.activeChat}`);
    } catch (err) {
      this.pushMsg('system', `Approve failed: ${err.message}`);
    }
    this.setBusy(null);
  }

  async handleSubmit(rawLine) {
    const line = rawLine.trim();
    if (!line) return;

    if (line === '/quit' || line === '/exit') {
      this.cleanupAndExit(0);
      return;
    }
    if (line === '/clear') {
      this.state.messages = [];
      this.state.scrollOffset = 0;
      this.render();
      return;
    }
    if (line === '/help') {
      this.pushMsg(
        'system',
        'Shortcuts: Ctrl+B sidebar · Ctrl+M model picker · Ctrl+A approve · Ctrl+R refresh · PgUp/PgDn scroll · Ctrl+C quit\nCommands: /chats · /model [helium|neon|carbon] · /new <prompt> · /read · /status · /acc · /clear · /quit'
      );
      return;
    }
    if (line === '/resume' || line === '/chats') {
      this.state.sidebarOpen = !this.state.sidebarOpen;
      this.state.focus = this.state.sidebarOpen ? 'sidebar' : 'input';
      this.render();
      this.loadCachedSessions();
      this.render();
      if (this.state.sidebarOpen) {
        void this.refreshChats();
      }
      return;
    }
    if (line === '/status') {
      await this.refreshAll();
      return;
    }
    if (line === '/read') {
      await this.refreshAll({ pullReply: true });
      return;
    }
    if (line === '/acc') {
      await this.approvePending();
      return;
    }
    if (line === '/model') {
      this.state.modelModalOpen = true;
      this.render();
      return;
    }
    if (line.startsWith('/model ')) {
      await this.setModel(line.slice(7).trim());
      return;
    }
    if (line.startsWith('/new ')) {
      const prompt = line.slice(5).trim();
      this.pushMsg('user', prompt);
      this.setBusy('Spawning task');
      try {
        const res = await runGdcJson(['spawn', prompt], 60000);
        this.state.activeChat = res.agent?.chatTitle || this.state.activeChat;
        this.pushMsg('system', `Started new Task session: ${this.state.activeChat}`);
      } catch (err) {
        this.pushMsg('system', `Spawn failed: ${err.message}`);
      }
      this.setBusy(null);
      return;
    }

    // Normal prompt -> send & wait
    this.pushMsg('user', line);
    this.setBusy('Waiting for Gemini');
    try {
      const res = await runGdcJson(['send', '--wait', '--timeout', '180000', line], 200000);
      if (res.windowTitle) {
        this.state.activeChat = String(res.windowTitle).replace(/^Gemini\s+[—-]\s+/i, '').trim() || this.state.activeChat;
      }
      if (res.status === 'awaiting_approval') {
        this.state.approvalPending = true;
        const btns = (res.approval?.buttons || []).map((b) => b.label).join(', ');
        this.pushMsg('system', `Approval required [${btns || 'Allow'}] — press Ctrl+A or type /acc.`);
      } else if (res.reply) {
        this.state.approvalPending = false;
        this.pushMsg('assistant', res.reply, { model: this.state.currentModel });
      } else {
        this.pushMsg('system', `Status: ${res.status || 'completed'}`);
      }
    } catch (err) {
      this.pushMsg('system', `Send error: ${err.message}`);
    }
    this.setBusy(null);
  }

  onKeypress(str, key) {
    if (!key) return;
    if (key.ctrl && key.name === 'c') {
      this.cleanupAndExit(0);
      return;
    }

    // Model modal controls
    if (this.state.modelModalOpen) {
      if (key.name === 'escape') {
        this.state.modelModalOpen = false;
        this.render();
      } else if (key.name === 'up') {
        this.state.modelIdx = (this.state.modelIdx - 1 + MODELS.length) % MODELS.length;
        this.render();
      } else if (key.name === 'down') {
        this.state.modelIdx = (this.state.modelIdx + 1) % MODELS.length;
        this.render();
      } else if (key.name === 'return') {
        const chosen = MODELS[this.state.modelIdx % MODELS.length];
        if (chosen) void this.setModel(chosen.id);
      }
      return;
    }

    // Global shortcuts
    if (key.ctrl && key.name === 'b') {
      this.state.sidebarOpen = !this.state.sidebarOpen;
      this.state.focus = this.state.sidebarOpen ? 'sidebar' : 'input';
      this.render();
      return;
    }
    if (key.ctrl && key.name === 'm') {
      this.state.modelModalOpen = true;
      this.render();
      return;
    }
    if (key.ctrl && key.name === 'a') {
      void this.approvePending();
      return;
    }
    if (key.ctrl && key.name === 'r') {
      void this.refreshAll({ pullReply: false });
      return;
    }
    if (key.name === 'pageup') {
      this.state.scrollOffset += 8;
      this.render();
      return;
    }
    if (key.name === 'pagedown') {
      this.state.scrollOffset = Math.max(0, this.state.scrollOffset - 8);
      this.render();
      return;
    }
    if (key.name === 'tab') {
      if (this.state.input.startsWith('/') && !this.state.input.includes(' ')) {
        const matches = SLASH_COMMANDS.filter((c) => c.cmd.startsWith(this.state.input.toLowerCase()));
        if (matches.length) {
          const picked = matches[this.state.slashIdx % matches.length];
          this.state.input = picked.cmd + (picked.cmd === '/new' ? ' ' : '');
          this.state.cursor = [...this.state.input].length;
          this.render();
          return;
        }
      }
      if (this.state.sidebarOpen) {
        this.state.focus = this.state.focus === 'input' ? 'sidebar' : 'input';
        this.render();
      }
      return;
    }

    // Sidebar navigation
    if (this.state.focus === 'sidebar') {
      if (key.name === 'escape') {
        this.state.focus = 'input';
        this.render();
      } else if (key.name === 'up' && this.state.chats.length) {
        this.state.sidebarIdx = Math.max(0, this.state.sidebarIdx - 1);
        this.render();
      } else if (key.name === 'down' && this.state.chats.length) {
        this.state.sidebarIdx = Math.min(this.state.chats.length - 1, this.state.sidebarIdx + 1);
        this.render();
      } else if (key.name === 'return' && this.state.chats[this.state.sidebarIdx]) {
        void this.switchChat(this.state.chats[this.state.sidebarIdx].title);
      }
      return;
    }

    // Composer editing
    if (key.name === 'return') {
      const value = this.state.input;
      this.state.input = '';
      this.state.cursor = 0;
      this.state.slashIdx = 0;
      this.render();
      void this.handleSubmit(value);
      return;
    }
    if (key.name === 'backspace') {
      if (this.state.cursor > 0) {
        const chars = [...this.state.input];
        chars.splice(this.state.cursor - 1, 1);
        this.state.input = chars.join('');
        this.state.cursor -= 1;
        this.render();
      }
      return;
    }
    if (key.name === 'left') {
      this.state.cursor = Math.max(0, this.state.cursor - 1);
      this.render();
      return;
    }
    if (key.name === 'right') {
      this.state.cursor = Math.min([...this.state.input].length, this.state.cursor + 1);
      this.render();
      return;
    }
    if (key.name === 'up') {
      if (this.state.input.startsWith('/')) {
        this.state.slashIdx = Math.max(0, this.state.slashIdx - 1);
      } else {
        this.state.scrollOffset += 2;
      }
      this.render();
      return;
    }
    if (key.name === 'down') {
      if (this.state.input.startsWith('/')) {
        this.state.slashIdx += 1;
      } else {
        this.state.scrollOffset = Math.max(0, this.state.scrollOffset - 2);
      }
      this.render();
      return;
    }
    if (key.name === 'escape') {
      this.state.input = '';
      this.state.cursor = 0;
      this.render();
      return;
    }
    if (str && !key.ctrl && !key.meta && str >= ' ') {
      const chars = [...this.state.input];
      chars.splice(this.state.cursor, 0, str);
      this.state.input = chars.join('');
      this.state.cursor += [...str].length;
      this.state.slashIdx = 0;
      this.render();
    }
  }

  cleanupAndExit(code = 0) {
    this.exiting = true;
    if (this.spinTimer) clearInterval(this.spinTimer);
    if (process.stdin.isTTY) {
      try { process.stdin.setRawMode(false); } catch {}
    }
    process.stdout.write(ANSI.showCursor + ANSI.altOff);
    process.exit(code);
  }

  async start() {
    process.stdout.write(ANSI.altOn + ANSI.hideCursor);
    readline.emitKeypressEvents(process.stdin);
    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
    }
    process.stdin.resume();
    process.stdin.on('keypress', (str, key) => this.onKeypress(str, key));
    process.stdout.on('resize', () => this.render());
    process.on('SIGINT', () => this.cleanupAndExit(0));
    process.on('SIGTERM', () => this.cleanupAndExit(0));

    this.loadCachedSessions();
    this.render();
    await this.refreshAll({ pullReply: false, includeChats: false });
  }
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--version') || argv.includes('-v')) {
    console.log(`gemini-desktop-ctl-tui ${VERSION}`);
    process.exit(0);
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    printCliHelp();
    process.exit(0);
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    // Non-TTY fallback: print live status snapshot cleanly
    try {
      const st = await runGdcJson(['status'], 45000);
      console.log(`Gemini Desktop TUI v${VERSION} — ${st.activeChat?.title || 'Gemini'} (${st.currentModel || 'Neon'})`);
    } catch (err) {
      console.error(`Gemini Desktop TUI v${VERSION} — offline: ${err.message}`);
      process.exit(1);
    }
    process.exit(0);
  }

  const app = new GeminiDesktopTuiApp();
  await app.start();
}

const isEntrypoint = process.argv[1]
  ? import.meta.url === `file://${fs.realpathSync(process.argv[1])}`
  : false;

if (isEntrypoint) {
  main().catch((err) => {
    process.stdout.write(ANSI.showCursor + ANSI.altOff);
    console.error(`Fatal TUI error: ${err.message}`);
    process.exit(1);
  });
}
