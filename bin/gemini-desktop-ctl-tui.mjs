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
  formatGdcError,
  getSlashMatches,
  renderFrame,
  resolveSlashCommand,
} from '../src/render.mjs';

const VERSION = '0.3.2';
const GDC_BIN = process.env.GEMINI_CTL_BIN || path.join(os.homedir(), '.local', 'bin', 'gemini-desktop-ctl');

function runGdc(args, timeoutMs = 45000, { restoreWindow = false } = {}) {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      PATH: `/opt/homebrew/bin:${path.join(os.homedir(), '.local', 'bin')}:/usr/local/bin:/usr/bin:/bin`,
      ...(restoreWindow ? { GEMINI_CTL_RESTORE_WINDOW: '1' } : {}),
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

async function runGdcJson(args, timeoutMs = 45000, opts = {}) {
  const out = await runGdc([...args, '--json'], timeoutMs, opts);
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
  Ctrl+F        Toggle cross-Space --restore-window fallback
  Ctrl+A        Approve pending Allow/Izinkan prompt
  Ctrl+R        Refresh status, sessions, and latest reply
  Tab / Esc     Switch focus between sidebar and composer
  PgUp / PgDn   Scroll transcript
  Ctrl+C        Exit

Slash commands:
  /resume [query], /chats, /model [name], /new <prompt>, /read, /status, /acc, /foreground, /clear, /help, /quit`);
}

class GeminiDesktopTuiApp {
  constructor() {
    this.state = {
      connected: false,
      activeChat: 'Connecting…',
      currentModel: 'Neon',
      generating: false,
      approvalPending: false,
      restoreWindow: process.env.GEMINI_CTL_RESTORE_WINDOW === '1',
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

  gdcOpts() {
    return { restoreWindow: this.state.restoreWindow };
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

  _sidebarCachePath() {
    return path.join(os.homedir(), '.config', 'gemini-desktop-ctl', 'sidebar-cache.json');
  }

  saveSidebarCache(chats) {
    if (!Array.isArray(chats) || chats.length === 0) return;
    try {
      const p = this._sidebarCachePath();
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, JSON.stringify({ updatedAt: new Date().toISOString(), chats: chats.slice(0, 30) }, null, 2));
    } catch {}
  }

  loadCachedSessions() {
    try {
      const p = this._sidebarCachePath();
      if (!fs.existsSync(p)) return;
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      const list = Array.isArray(parsed.chats) ? parsed.chats : [];
      if (list.length && this.state.chats.length === 0) {
        this.state.chats = list.slice(0, 30);
      }
    } catch {}
  }

  applyTurns(turns) {
    if (!Array.isArray(turns) || turns.length === 0) return false;
    this.state.messages = turns.map((t) => ({
      role: t.role === 'user' ? 'user' : 'assistant',
      text: String(t.text || ''),
      model: t.role === 'assistant' ? this.state.currentModel : undefined,
      time: '',
    }));
    this.state.scrollOffset = 0;
    return true;
  }

  async refreshChats() {
    this.setBusy('Loading sessions');
    try {
      const ch = await runGdcJson(['list-chats'], 45000, this.gdcOpts());
      this.state.chats = (ch.chats || []).slice(0, 30);
      this.saveSidebarCache(this.state.chats);
      const activeIdx = this.state.chats.findIndex((c) => c.selected);
      if (activeIdx >= 0) {
        this.state.sidebarIdx = activeIdx;
        this.state.activeChat = this.state.chats[activeIdx].title;
      }
      this.state.connected = true;
    } catch (err) {
      this.pushMsg('system', `Could not refresh sessions: ${formatGdcError(err)}`, { level: 'error' });
    }
    this.setBusy(null);
  }

  async refreshAll({ pullReply = true } = {}) {
    this.loadCachedSessions();
    this.setBusy('Syncing session');
    try {
      const st = await runGdcJson(['status', '--with-history'], 45000, this.gdcOpts());
      this.state.connected = true;
      this.state.activeChat = st.activeChat?.title || st.window?.title || 'Gemini Desktop';
      this.state.currentModel = st.currentModel || this.state.currentModel;
      this.state.generating = Boolean(st.generating);
      this.state.approvalPending = Boolean(st.approvalPending);
      const mIdx = MODELS.findIndex((m) => m.id === String(this.state.currentModel).toLowerCase());
      if (mIdx >= 0) this.state.modelIdx = mIdx;
      if (Array.isArray(st.chats) && st.chats.length > 0) {
        this.state.chats = st.chats.slice(0, 30);
        this.saveSidebarCache(this.state.chats);
        const activeIdx = this.state.chats.findIndex((c) => c.selected);
        if (activeIdx >= 0) this.state.sidebarIdx = activeIdx;
      }
      if (pullReply && Array.isArray(st.turns) && st.turns.length > 0) {
        this.applyTurns(st.turns);
      }
    } catch (err) {
      this.state.connected = false;
      this.pushMsg('system', `Could not connect to Gemini Desktop: ${formatGdcError(err)}`, { level: 'error' });
    }
    this.setBusy(null);
  }

  async switchChat(title) {
    this.setBusy('Switching chat');
    try {
      const res = await runGdcJson(['switch-chat', title, '--with-history'], 90000, this.gdcOpts());
      this.state.activeChat = res.activeChat?.title || res.switchedTo || title;
      this.state.currentModel = res.currentModel || this.state.currentModel;
      this.state.generating = Boolean(res.generating);
      this.state.approvalPending = Boolean(res.approvalPending);
      this.state.focus = 'input';
      if (Array.isArray(res.chats) && res.chats.length > 0) {
        this.state.chats = res.chats.slice(0, 30);
        this.saveSidebarCache(this.state.chats);
        const activeIdx = this.state.chats.findIndex((c) => c.selected);
        if (activeIdx >= 0) this.state.sidebarIdx = activeIdx;
      }
      const loaded = this.applyTurns(res.turns);
      if (!loaded) {
        this.state.messages = [];
        this.pushMsg('system', `Switched to "${this.state.activeChat}" (no visible messages yet)`);
      }
    } catch (err) {
      this.pushMsg('system', `Failed to switch chat: ${formatGdcError(err)}`, { level: 'error' });
    }
    this.setBusy(null);
  }

  async setModel(modelId) {
    this.state.modelModalOpen = false;
    this.setBusy(`Setting ${modelId}`);
    try {
      const res = await runGdcJson(['set-model', modelId], 45000, this.gdcOpts());
      this.state.currentModel = res.currentModel || modelId;
      this.pushMsg('system', `Model switched to ${this.state.currentModel}`);
    } catch (err) {
      this.pushMsg('system', `Failed to set model: ${formatGdcError(err)}`, { level: 'error' });
    }
    this.setBusy(null);
  }

  async approvePending() {
    this.setBusy('Approving');
    try {
      const res = await runGdcJson(['approve', '--yes'], 45000, this.gdcOpts());
      this.state.approvalPending = false;
      this.pushMsg('system', `Approved: ${res.clicked?.label || 'Allow'} in ${res.windowTitle || this.state.activeChat}`);
    } catch (err) {
      this.pushMsg('system', `Approve failed: ${formatGdcError(err)}`, { level: 'error' });
    }
    this.setBusy(null);
  }

  toggleForeground() {
    this.state.restoreWindow = !this.state.restoreWindow;
    this.pushMsg(
      'system',
      this.state.restoreWindow
        ? 'Cross-Space fallback ENABLED (--restore-window). Actions can briefly bring Gemini Desktop forward if it is on another Space.'
        : 'Cross-Space fallback DISABLED (silent background mode only).',
      { level: this.state.restoreWindow ? 'warn' : 'info' }
    );
  }

  async handleSubmit(rawLine, slashIdx = 0) {
    const resolved = resolveSlashCommand(rawLine, slashIdx);
    if (resolved.type === 'empty') return;

    if (resolved.type === 'fill') {
      this.state.input = resolved.input;
      this.state.cursor = [...resolved.input].length;
      this.render();
      return;
    }

    if (resolved.type === 'unknown') {
      this.pushMsg('system', `Unknown command "${resolved.command}". Type /help to see available commands.`, { level: 'error' });
      return;
    }

    if (resolved.type === 'command') {
      const { cmd, arg } = resolved;
      if (cmd === '/quit') {
        this.cleanupAndExit(0);
        return;
      }
      if (cmd === '/clear') {
        this.state.messages = [];
        this.state.scrollOffset = 0;
        this.render();
        return;
      }
      if (cmd === '/help') {
        this.pushMsg(
          'system',
          'Shortcuts: Ctrl+B sidebar · Ctrl+M model · Ctrl+F cross-Space · Ctrl+A approve · Ctrl+R refresh · PgUp/Dn scroll · Ctrl+C quit\nCommands: /resume [query] · /chats · /model [helium|neon|carbon] · /new <prompt> · /read · /status · /acc · /foreground · /clear · /quit'
        );
        return;
      }
      if (cmd === '/foreground') {
        this.toggleForeground();
        return;
      }
      if (cmd === '/resume') {
        if (arg) {
          await this.switchChat(arg);
          return;
        }
        this.state.sidebarOpen = true;
        this.state.focus = 'sidebar';
        this.loadCachedSessions();
        this.render();
        void this.refreshChats();
        return;
      }
      if (cmd === '/chats') {
        this.state.sidebarOpen = !this.state.sidebarOpen;
        this.state.focus = this.state.sidebarOpen ? 'sidebar' : 'input';
        this.loadCachedSessions();
        this.render();
        if (this.state.sidebarOpen) {
          void this.refreshChats();
        }
        return;
      }
      if (cmd === '/status') {
        await this.refreshAll();
        return;
      }
      if (cmd === '/read') {
        await this.refreshAll({ pullReply: true });
        return;
      }
      if (cmd === '/acc') {
        await this.approvePending();
        return;
      }
      if (cmd === '/model') {
        if (arg) {
          await this.setModel(arg);
        } else {
          this.state.modelModalOpen = true;
          this.render();
        }
        return;
      }
      if (cmd === '/new') {
        this.pushMsg('user', arg);
        this.setBusy('Spawning task');
        try {
          const res = await runGdcJson(['spawn', arg], 60000, this.gdcOpts());
          this.state.activeChat = res.agent?.chatTitle || this.state.activeChat;
          this.pushMsg('system', `Started new Task session: ${this.state.activeChat}`);
        } catch (err) {
          this.pushMsg('system', `Spawn failed: ${formatGdcError(err)}`, { level: 'error' });
        }
        this.setBusy(null);
        return;
      }
      return;
    }

    // Normal prompt -> send & wait
    const line = resolved.text;
    this.pushMsg('user', line);
    this.setBusy('Waiting for Gemini');
    try {
      const res = await runGdcJson(['send', '--wait', '--timeout', '180000', line], 200000, this.gdcOpts());
      if (res.windowTitle) {
        this.state.activeChat = String(res.windowTitle).replace(/^Gemini\s+[—-]\s+/i, '').trim() || this.state.activeChat;
      }
      if (res.status === 'awaiting_approval') {
        this.state.approvalPending = true;
        const btns = (res.approval?.buttons || []).map((b) => b.label).join(', ');
        this.pushMsg('system', `Approval required [${btns || 'Allow'}] — press Ctrl+A or type /acc.`, { level: 'warn' });
      } else if (res.reply) {
        this.state.approvalPending = false;
        this.pushMsg('assistant', res.reply, { model: this.state.currentModel });
      } else {
        this.pushMsg('system', `Status: ${res.status || 'completed'}`);
      }
    } catch (err) {
      this.pushMsg('system', `Send error: ${formatGdcError(err)}`, { level: 'error' });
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
    if (key.ctrl && key.name === 'f') {
      this.toggleForeground();
      return;
    }
    if (key.ctrl && key.name === 'a') {
      void this.approvePending();
      return;
    }
    if (key.ctrl && key.name === 'r') {
      void this.refreshAll({ pullReply: true });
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
      const matches = getSlashMatches(this.state.input);
      if (matches.length) {
        const picked = matches[((this.state.slashIdx % matches.length) + matches.length) % matches.length];
        this.state.input = picked.cmd + (picked.requiresArg ? ' ' : '');
        this.state.cursor = [...this.state.input].length;
        this.render();
        return;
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
      const sIdx = this.state.slashIdx;
      this.state.input = '';
      this.state.cursor = 0;
      this.state.slashIdx = 0;
      this.render();
      void this.handleSubmit(value, sIdx);
      return;
    }
    if (key.name === 'backspace') {
      if (this.state.cursor > 0) {
        const chars = [...this.state.input];
        chars.splice(this.state.cursor - 1, 1);
        this.state.input = chars.join('');
        this.state.cursor -= 1;
        this.state.slashIdx = 0;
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
      const matches = getSlashMatches(this.state.input);
      if (matches.length) {
        this.state.slashIdx = (this.state.slashIdx - 1 + matches.length) % matches.length;
      } else {
        this.state.scrollOffset += 2;
      }
      this.render();
      return;
    }
    if (key.name === 'down') {
      const matches = getSlashMatches(this.state.input);
      if (matches.length) {
        this.state.slashIdx = (this.state.slashIdx + 1) % matches.length;
      } else {
        this.state.scrollOffset = Math.max(0, this.state.scrollOffset - 2);
      }
      this.render();
      return;
    }
    if (key.name === 'escape') {
      this.state.input = '';
      this.state.cursor = 0;
      this.state.slashIdx = 0;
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
    readline.emitKeypressEvents(process.stdin, { escapeCodeTimeout: 50 });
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
    await this.refreshAll({ pullReply: true });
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
    try {
      const st = await runGdcJson(['status'], 45000);
      console.log(`Gemini Desktop TUI v${VERSION} — ${st.activeChat?.title || 'Gemini'} (${st.currentModel || 'Neon'})`);
    } catch (err) {
      console.error(`Gemini Desktop TUI v${VERSION} — offline: ${formatGdcError(err)}`);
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
    console.error(`Fatal TUI error: ${formatGdcError(err)}`);
    process.exit(1);
  });
}
