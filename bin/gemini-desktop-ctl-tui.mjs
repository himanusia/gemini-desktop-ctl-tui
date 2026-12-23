#!/usr/bin/env node
/**
 * gemini-desktop-ctl-tui — Fast OpenCode / Claude Code style full-screen TUI
 * plugin for gemini-desktop-ctl (v0.6.0).
 *
 * v0.6.0 adds:
 * - Native Orca Agent Status Hook + OSC title + BEL notifications (working / needs_input / done / error)
 * - Background sidebar session completion watcher + toast alerts
 * - Interactive Approval Modal (full context, Y/N/1-9, Allow/Deny)
 * - Interactive Multiple-Choice Question Picker Modal (ask_question)
 * - In-process Stop (Esc while generating) and Session Error Retry (Ctrl+E / /retry)
 * - Drag-and-drop / pasted local file path detection in composer
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { FastGeminiClient, LocalCacheStore } from '../src/fast-client.mjs';
import { OrcaNotifier } from '../src/orca-notify.mjs';
import {
  ANSI,
  MODELS,
  filterSessions,
  formatGdcError,
  getSlashMatches,
  renderFrame,
  resolveSlashCommand,
} from '../src/render.mjs';

const VERSION = '0.6.1';

function shortCwd() {
  const cwd = process.cwd();
  const home = os.homedir();
  return cwd.startsWith(home) ? `~${cwd.slice(home.length) || ''}` : cwd;
}

function detectDroppedFilePath(rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) return null;
  const unquoted = s.replace(/^['"]|['"]$/g, '').replace(/\\ /g, ' ');
  const m = unquoted.match(/(\/[^\s'"]+\.(?:png|jpe?g|webp|gif|pdf|txt|md|json|csv|js|ts|py|mjs|tsx|jsx|html|css|log))/i);
  if (!m) return null;
  try {
    if (fs.existsSync(m[1])) return path.basename(m[1]);
  } catch {}
  return null;
}

function printCliHelp() {
  console.log(`Gemini Desktop TUI (v${VERSION}) — Fast OpenCode / Claude Code style plugin for gemini-desktop-ctl

Usage:
  gemini-desktop-ctl tui
  gemini-desktop-ctl-tui [--version | --help]

Shortcuts:
  Ctrl+P        Open fuzzy session picker (/resume)
  Ctrl+M        Open model picker (Helium / Neon / Carbon)
  Ctrl+F        Toggle cross-Space auto-foreground fallback (ON by default)
  Ctrl+A        Review/approve pending prompt or open question picker
  Ctrl+E        Retry after a session error (/retry)
  Ctrl+R        Sync live session & history
  Esc           Stop response (when generating) or close modal / clear input
  PgUp / PgDn   Scroll transcript
  Ctrl+C        Exit

Slash commands:
  /resume [query], /new <prompt>, /model [name], /status, /read, /acc, /stop, /retry, /notify-test, /foreground, /clear, /help, /quit`);
}

class GeminiDesktopTuiApp {
  constructor() {
    const defaultRestore = process.env.GEMINI_CTL_RESTORE_WINDOW !== '0';
    this.cache = new LocalCacheStore();
    this.client = new FastGeminiClient({ restoreWindow: defaultRestore, maxElements: 200 });
    this.notifier = new OrcaNotifier();
    this.state = {
      connected: false,
      activeChat: 'Connecting…',
      pinnedChat: null,
      currentModel: 'Neon',
      cwd: shortCwd(),
      generating: false,
      stopButton: null,
      approvalPending: false,
      approval: { pending: false, context: '', buttons: [], denyButtons: [] },
      approvalModalOpen: false,
      approvalIdx: 0,
      questionPending: false,
      question: { pending: false, question: null, multiSelect: false, options: [], submitButton: null, freeTextField: null, closeButton: null },
      questionModalOpen: false,
      questionIdx: 0,
      questionSelectedIndices: [],
      questionFreeTextMode: false,
      questionFreeText: '',
      sessionError: { hasError: false, message: null, retryButton: null, goBackButton: null },
      toast: null,
      attachedFileHint: null,
      restoreWindow: defaultRestore,
      busyLabel: 'Syncing',
      spinnerIdx: 0,
      chats: [],
      messages: [],
      input: '',
      cursor: 0,
      scrollOffset: 0,
      slashIdx: 0,
      sessionModalOpen: false,
      sessionFilter: '',
      sessionIdx: 0,
      modelModalOpen: false,
      modelIdx: 1,
    };
    this.spinTimer = null;
    this.pollTimer = null;
    this.toastTimer = null;
    this.pollingInFlight = false;
    this.actionInFlight = false;
    this.prevBgInProgress = new Set();
    this.lastApprovalSig = '';
    this.lastQuestionSig = '';
    this.exiting = false;
  }

  render() {
    if (this.exiting) return;
    const cols = process.stdout.columns || 100;
    const rows = process.stdout.rows || 30;
    this.state.attachedFileHint = detectDroppedFilePath(this.state.input);
    process.stdout.write(renderFrame(this.state, cols, rows));
  }

  showToast(text, level = 'info', durationMs = 5000) {
    this.state.toast = { text, level };
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.state.toast = null;
      this.render();
    }, durationMs);
    this.render();
  }

  pushMsg(role, text, extra = {}) {
    this.state.messages.push({ role, text: String(text || ''), ...extra });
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

  loadCachedBootstrap() {
    const cachedChats = this.cache.loadSidebar();
    if (cachedChats.length && this.state.chats.length === 0) {
      this.state.chats = cachedChats;
      const active = cachedChats.find((c) => c.selected) || cachedChats[0];
      if (active?.title) {
        this.state.activeChat = active.title;
        const cachedTurns = this.cache.loadSessionHistory(active.title);
        if (cachedTurns.length && this.state.messages.length === 0) {
          this.applyTurns(cachedTurns);
        }
      }
    }
  }

  applyTurns(turns) {
    if (!Array.isArray(turns) || turns.length === 0) return false;
    this.state.messages = turns.map((t) => ({
      role: t.role === 'user' ? 'user' : 'assistant',
      text: String(t.text || ''),
      model: t.role === 'assistant' ? this.state.currentModel : undefined,
    }));
    this.state.scrollOffset = 0;
    return true;
  }

  _applySnapshotState(st, { pullReply = true, isBackgroundPoll = false } = {}) {
    const wasGenerating = this.state.generating;
    const prevChats = this.state.chats || [];
    const liveTitle = st.activeChat?.title || st.window?.title || this.state.activeChat || 'Gemini Desktop';

    this.state.connected = true;

    // Multi-TUI isolation: if this TUI tab is pinned to a specific session and another
    // TUI tab or subagent switched Gemini Desktop to a different chat, update sidebar
    // status only without overwriting this tab's pinned transcript!
    if (
      isBackgroundPoll &&
      this.state.pinnedChat &&
      liveTitle &&
      liveTitle.toLowerCase() !== this.state.pinnedChat.toLowerCase()
    ) {
      if (Array.isArray(st.chats) && st.chats.length > 0) {
        const pinnedEntry = st.chats.find((c) => c.title.toLowerCase() === this.state.pinnedChat.toLowerCase());
        const nowGenerating = Boolean(pinnedEntry?.inProgress);
        if (wasGenerating && !nowGenerating) {
          this.state.generating = false;
          this.showToast(`✓ Pinned session "${this.state.pinnedChat}" finished`, 'info', 6000);
          void this.notifier.notifyState('done', {
            chatTitle: this.state.pinnedChat,
            message: `Finished: ${this.state.pinnedChat}`,
            force: true,
          });
        } else {
          this.state.generating = nowGenerating;
        }
        this.state.chats = st.chats.slice(0, 30);
        this.cache.saveSidebar(this.state.chats);
      }
      this._scheduleNextPoll();
      return;
    }

    this.state.activeChat = liveTitle;
    if (!this.state.pinnedChat && liveTitle && liveTitle !== 'Connecting…') {
      this.state.pinnedChat = liveTitle;
    }
    this.state.currentModel = st.currentModel || this.state.currentModel;
    this.state.generating = Boolean(st.generating);
    this.state.stopButton = st.stopButton || null;
    this.state.approval = st.approval || { pending: Boolean(st.approvalPending), context: '', buttons: [], denyButtons: [] };
    this.state.approvalPending = Boolean(this.state.approval.pending);
    this.state.question = st.question || { pending: false, question: null, multiSelect: false, options: [], submitButton: null };
    this.state.questionPending = Boolean(this.state.question.pending);
    this.state.sessionError = st.sessionError || { hasError: false, message: null, retryButton: null, goBackButton: null };

    const mIdx = MODELS.findIndex((m) => m.id === String(this.state.currentModel).toLowerCase());
    if (mIdx >= 0) this.state.modelIdx = mIdx;

    if (Array.isArray(st.chats) && st.chats.length > 0) {
      // Detect background sessions that finished while user was on another chat
      const nowInProgress = new Set(st.chats.filter((c) => c.inProgress).map((c) => c.title));
      if (isBackgroundPoll && this.prevBgInProgress.size > 0) {
        for (const title of this.prevBgInProgress) {
          if (!nowInProgress.has(title) && title !== this.state.activeChat) {
            this.showToast(`✓ Background session "${title}" finished`, 'info', 6000);
            void this.notifier.notifyState('done', {
              chatTitle: title,
              message: `Background session finished: ${title}`,
              force: true,
            });
          }
        }
      }
      this.prevBgInProgress = nowInProgress;
      this.state.chats = st.chats.slice(0, 30);
      this.cache.saveSidebar(this.state.chats);
    }

    if (pullReply && Array.isArray(st.turns) && st.turns.length > 0) {
      this.applyTurns(st.turns);
      this.cache.saveSessionHistory(this.state.activeChat, st.turns);
    }

    // Lifecycle & interactive notifications
    if (this.state.approvalPending) {
      const sig = `${this.state.activeChat}::${this.state.approval.context}::${(this.state.approval.buttons || []).map((b) => b.label).join(',')}`;
      if (sig !== this.lastApprovalSig) {
        this.lastApprovalSig = sig;
        this.state.approvalIdx = 0;
        if (!this.state.sessionModalOpen && !this.state.modelModalOpen) {
          this.state.approvalModalOpen = true;
        }
        void this.notifier.notifyState('needs_input', {
          chatTitle: this.state.activeChat,
          message: this.state.approval.context || 'Permission approval required',
        });
      }
    } else {
      this.lastApprovalSig = '';
      this.state.approvalModalOpen = false;
    }

    if (!this.state.approvalPending && this.state.questionPending) {
      const qSig = `${this.state.activeChat}::${this.state.question.question}::${(this.state.question.options || []).map((o) => o.label).join(',')}`;
      if (qSig !== this.lastQuestionSig) {
        this.lastQuestionSig = qSig;
        this.state.questionIdx = 0;
        this.state.questionSelectedIndices = (this.state.question.options || [])
          .filter((o) => o.selected)
          .map((o) => o.index);
        this.state.questionFreeTextMode = false;
        this.state.questionFreeText = '';
        if (!this.state.sessionModalOpen && !this.state.modelModalOpen) {
          this.state.questionModalOpen = true;
        }
        void this.notifier.notifyState('needs_input', {
          chatTitle: this.state.activeChat,
          message: this.state.question.question || 'Gemini is asking a question',
        });
      }
    } else if (!this.state.questionPending) {
      this.lastQuestionSig = '';
      this.state.questionModalOpen = false;
      this.state.questionSelectedIndices = [];
      this.state.questionFreeTextMode = false;
      this.state.questionFreeText = '';
    }

    if (this.state.sessionError.hasError) {
      void this.notifier.notifyState('error', {
        chatTitle: this.state.activeChat,
        message: this.state.sessionError.message || 'Session error',
      });
    } else if (this.state.generating) {
      void this.notifier.notifyState('working', { chatTitle: this.state.activeChat });
    } else if (wasGenerating && !this.state.generating && !this.state.approvalPending && !this.state.questionPending) {
      const lastTurn = (st.turns || []).filter((t) => t.role === 'assistant').slice(-1)[0];
      void this.notifier.notifyState('done', {
        chatTitle: this.state.activeChat,
        message: lastTurn?.text?.slice(0, 180) || `Done: ${this.state.activeChat}`,
      });
    } else if (!this.state.approvalPending && !this.state.questionPending && prevChats.length === 0) {
      this.notifier.setOscTitle('idle', this.state.activeChat);
    }

    this._scheduleNextPoll();
  }

  _scheduleNextPoll() {
    if (this.exiting) return;
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    const anyBgBusy = (this.state.chats || []).some((c) => c.inProgress);
    const intervalMs =
      this.state.generating || this.state.approvalPending || this.state.questionPending
        ? 2500
        : anyBgBusy
          ? 6000
          : 15000;
    this.pollTimer = setTimeout(() => void this._runBackgroundPoll(), intervalMs);
  }

  async _runBackgroundPoll() {
    if (this.exiting || this.pollingInFlight || this.actionInFlight || this.state.sessionModalOpen || this.state.modelModalOpen) {
      this._scheduleNextPoll();
      return;
    }
    this.pollingInFlight = true;
    try {
      const st = await this.client.syncSession({ maxElements: 200 });
      this._applySnapshotState(st, { pullReply: true, isBackgroundPoll: true });
      this.render();
    } catch {
      // Silent on background poll errors; keep existing UI stable
    } finally {
      this.pollingInFlight = false;
      this._scheduleNextPoll();
    }
  }

  openSessionModal() {
    const cachedChats = this.cache.loadSidebar();
    if (cachedChats.length && this.state.chats.length === 0) {
      this.state.chats = cachedChats;
    }
    this.state.modelModalOpen = false;
    this.state.approvalModalOpen = false;
    this.state.questionModalOpen = false;
    this.state.sessionModalOpen = true;
    this.state.sessionFilter = '';
    const activeIdx = this.state.chats.findIndex((c) => c.selected || c.title === this.state.activeChat);
    this.state.sessionIdx = activeIdx >= 0 ? activeIdx : 0;
    this.render();
    void this.refreshChats();
  }

  async refreshChats() {
    this.setBusy('Loading sessions');
    try {
      const ch = await this.client.listChatsFast();
      this.state.chats = (ch.chats || []).slice(0, 30);
      this.cache.saveSidebar(this.state.chats);
      const activeIdx = this.state.chats.findIndex((c) => c.selected);
      if (activeIdx >= 0) {
        this.state.activeChat = this.state.chats[activeIdx].title;
        if (!this.state.sessionFilter) this.state.sessionIdx = activeIdx;
      }
      this.state.connected = true;
    } catch (err) {
      this.pushMsg('system', `Could not refresh sessions: ${formatGdcError(err)}`, { level: 'error' });
    }
    this.setBusy(null);
  }

  async refreshAll({ pullReply = true } = {}) {
    this.loadCachedBootstrap();
    this.actionInFlight = true;
    this.setBusy('Syncing');
    try {
      const st = await this.client.syncSession();
      this._applySnapshotState(st, { pullReply });
    } catch (err) {
      this.state.connected = false;
      this.pushMsg('system', `Could not connect to Gemini Desktop: ${formatGdcError(err)}`, { level: 'error' });
    } finally {
      this.actionInFlight = false;
      this.setBusy(null);
    }
  }

  async switchChat(title, knownIndex = null) {
    this.state.sessionModalOpen = false;
    this.state.activeChat = title;
    this.state.pinnedChat = title;

    const cachedTurns = this.cache.loadSessionHistory(title);
    if (cachedTurns.length > 0) {
      this.applyTurns(cachedTurns);
    }

    this.actionInFlight = true;
    this.setBusy('Switching');
    try {
      const chatObj = this.state.chats.find((c) => c.title.toLowerCase() === String(title).toLowerCase());
      const idxToUse = knownIndex ?? chatObj?.index ?? null;
      const res = await this.client.switchChatFast(title, idxToUse);
      this._applySnapshotState(res, { pullReply: true });
      if ((!res.turns || res.turns.length === 0) && cachedTurns.length === 0) {
        this.state.messages = [];
        this.pushMsg('system', `Switched to "${this.state.activeChat}" (no visible messages yet)`);
      }
    } catch (err) {
      this.pushMsg('system', `Failed to switch chat: ${formatGdcError(err)}`, { level: 'error' });
    } finally {
      this.actionInFlight = false;
      this.setBusy(null);
    }
  }

  async setModel(modelId) {
    this.state.modelModalOpen = false;
    this.actionInFlight = true;
    this.setBusy(`Setting ${modelId}`);
    try {
      const res = await this.client.runCliJson(['set-model', modelId], 45000);
      this.state.currentModel = res.currentModel || modelId;
      this.pushMsg('system', `Model switched to ${this.state.currentModel}`);
    } catch (err) {
      this.pushMsg('system', `Failed to set model: ${formatGdcError(err)}`, { level: 'error' });
    } finally {
      this.actionInFlight = false;
      this.setBusy(null);
    }
  }

  async executeApprovalChoice(btn) {
    if (!btn) return;
    this.state.approvalModalOpen = false;
    this.actionInFlight = true;
    this.setBusy(`${btn.kind === 'deny' ? 'Denying' : 'Approving'}`);
    try {
      const st = await this.client.clickActionElement(btn.index, 260);
      this.showToast(`✓ Clicked "${btn.label}"`, 'info');
      this._applySnapshotState(st, { pullReply: true });
      if (this.state.generating) {
        void this.notifier.notifyState('working', { chatTitle: this.state.activeChat, force: true });
      }
    } catch (err) {
      this.pushMsg('system', `Action "${btn.label}" failed: ${formatGdcError(err)}`, { level: 'error' });
    } finally {
      this.actionInFlight = false;
      this.setBusy(null);
    }
  }

  async approvePending() {
    if (this.state.approvalPending && (this.state.approval.buttons || []).length > 0) {
      this.state.approvalModalOpen = true;
      this.state.approvalIdx = 0;
      this.render();
      return;
    }
    if (this.state.questionPending && (this.state.question.options || []).length > 0) {
      this.state.questionModalOpen = true;
      this.state.questionIdx = 0;
      this.render();
      return;
    }
    this.actionInFlight = true;
    this.setBusy('Checking approval');
    try {
      const st = await this.client.syncSession();
      this._applySnapshotState(st, { pullReply: false });
      if (this.state.approvalPending) {
        this.state.approvalModalOpen = true;
      } else if (this.state.questionPending) {
        this.state.questionModalOpen = true;
      } else {
        this.showToast('No pending approval or question in active session', 'warn');
      }
    } catch (err) {
      this.pushMsg('system', `Check failed: ${formatGdcError(err)}`, { level: 'error' });
    } finally {
      this.actionInFlight = false;
      this.setBusy(null);
    }
  }

  async executeQuestionChoice(opt) {
    if (!opt) return;
    this.state.questionModalOpen = false;
    this.state.questionFreeTextMode = false;
    this.actionInFlight = true;
    this.setBusy('Submitting choice');
    try {
      const isMulti = Boolean(this.state.question?.multiSelect);
      const selectedIndices = isMulti ? [...(this.state.questionSelectedIndices || [])] : [];
      const targets = isMulti
        ? (selectedIndices.length > 0 ? selectedIndices : [opt.index])
        : [opt.index];
      const st = await this.client.answerQuestion({
        optionIndices: targets,
        submitIndex: this.state.question?.submitButton?.index ?? null,
      });
      const label = targets.length > 1 ? `${targets.length} options` : `"${opt.label}"`;
      this.showToast(`✓ Submitted ${label}`, 'info');
      this.state.questionSelectedIndices = [];
      this._applySnapshotState(st, { pullReply: true });
      if (this.state.generating) {
        void this.notifier.notifyState('working', { chatTitle: this.state.activeChat, force: true });
      }
    } catch (err) {
      this.pushMsg('system', `Failed to select option: ${formatGdcError(err)}`, { level: 'error' });
    } finally {
      this.actionInFlight = false;
      this.setBusy(null);
    }
  }

  async executeQuestionFreeText(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const ftIdx = this.state.question?.freeTextField?.index ?? null;
    if (ftIdx == null) {
      this.showToast('No custom text field available in this question card', 'warn');
      return;
    }
    this.state.questionModalOpen = false;
    this.state.questionFreeTextMode = false;
    this.state.questionFreeText = '';
    this.actionInFlight = true;
    this.setBusy('Submitting answer');
    try {
      const st = await this.client.answerQuestion({
        freeText: clean,
        freeTextIndex: ftIdx,
        submitIndex: this.state.question?.submitButton?.index ?? null,
      });
      this.showToast(`✓ Submitted "${clean.slice(0, 32)}"`, 'info');
      this._applySnapshotState(st, { pullReply: true });
      if (this.state.generating) {
        void this.notifier.notifyState('working', { chatTitle: this.state.activeChat, force: true });
      }
    } catch (err) {
      this.pushMsg('system', `Failed to submit custom answer: ${formatGdcError(err)}`, { level: 'error' });
    } finally {
      this.actionInFlight = false;
      this.setBusy(null);
    }
  }

  async executeCloseQuestion() {
    const closeIdx = this.state.question?.closeButton?.index ?? null;
    if (closeIdx == null) {
      this.state.questionModalOpen = false;
      this.render();
      return;
    }
    this.state.questionModalOpen = false;
    this.state.questionFreeTextMode = false;
    this.state.questionFreeText = '';
    this.actionInFlight = true;
    this.setBusy('Closing question');
    try {
      const st = await this.client.closeQuestion(closeIdx);
      this.lastQuestionSig = '';
      this.showToast('✓ Closed question card in Gemini Desktop', 'info');
      this._applySnapshotState(st, { pullReply: true });
    } catch (err) {
      this.pushMsg('system', `Failed to close question card: ${formatGdcError(err)}`, { level: 'error' });
    } finally {
      this.actionInFlight = false;
      this.setBusy(null);
    }
  }

  async stopResponse() {
    this.actionInFlight = true;
    this.setBusy('Stopping');
    try {
      const res = await this.client.stopGenerating(this.state.stopButton?.index ?? null);
      if (res.ok) {
        this._applySnapshotState(res, { pullReply: true });
        this.showToast('■ Response stopped', 'warn');
      } else {
        this.showToast('Nothing is currently generating', 'warn');
      }
    } catch (err) {
      this.pushMsg('system', `Stop failed: ${formatGdcError(err)}`, { level: 'error' });
    } finally {
      this.actionInFlight = false;
      this.setBusy(null);
    }
  }

  async retryError() {
    this.actionInFlight = true;
    this.setBusy('Retrying');
    try {
      const res = await this.client.retrySessionError(this.state.sessionError?.retryButton?.index ?? null);
      if (res.ok) {
        this._applySnapshotState(res, { pullReply: true });
        this.showToast('↻ Retried session', 'info');
      } else {
        this.showToast('No Retry button visible in active session', 'warn');
      }
    } catch (err) {
      this.pushMsg('system', `Retry failed: ${formatGdcError(err)}`, { level: 'error' });
    } finally {
      this.actionInFlight = false;
      this.setBusy(null);
    }
  }

  toggleForeground() {
    this.state.restoreWindow = !this.state.restoreWindow;
    this.client.setRestoreWindow(this.state.restoreWindow);
    this.showToast(
      this.state.restoreWindow
        ? 'Cross-Space auto-foreground ON (auto-returns to Orca)'
        : 'Cross-Space auto-foreground OFF (background-only)',
      this.state.restoreWindow ? 'info' : 'warn'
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
      this.pushMsg('system', `Unknown command "${resolved.command}". Type /help to see commands.`, { level: 'error' });
      return;
    }

    if (resolved.type === 'command') {
      const { cmd, arg } = resolved;
      if (cmd === '/quit') { this.cleanupAndExit(0); return; }
      if (cmd === '/clear') { this.state.messages = []; this.state.scrollOffset = 0; this.render(); return; }
      if (cmd === '/help') {
        this.pushMsg(
          'system',
          'Shortcuts: Ctrl+P sessions · Ctrl+M model · Ctrl+F cross-Space · Ctrl+A approve/question · Ctrl+E retry · Esc stop · Ctrl+R sync · Ctrl+C quit\nCommands: /resume [query] · /new <prompt> · /model [name] · /status · /read · /acc · /stop · /retry · /notify-test · /foreground · /clear · /quit'
        );
        return;
      }
      if (cmd === '/foreground') { this.toggleForeground(); return; }
      if (cmd === '/stop') { await this.stopResponse(); return; }
      if (cmd === '/retry') { await this.retryError(); return; }
      if (cmd === '/notify-test') {
        const res = await this.notifier.notifyState('done', {
          chatTitle: this.state.activeChat,
          message: 'Test notification from gemini-desktop-ctl-tui v0.6.0',
          force: true,
        });
        this.showToast(
          res?.sent
            ? `✓ Orca hook notification sent (HTTP ${res.statusCode})`
            : `✓ OSC bell sent (Orca hook: ${res?.reason || 'not inside Orca pane'})`,
          'info'
        );
        return;
      }
      if (cmd === '/resume') {
        if (arg) await this.switchChat(arg);
        else this.openSessionModal();
        return;
      }
      if (cmd === '/status' || cmd === '/read') { await this.refreshAll({ pullReply: true }); return; }
      if (cmd === '/acc') { await this.approvePending(); return; }
      if (cmd === '/model') {
        if (arg) await this.setModel(arg);
        else { this.state.modelModalOpen = true; this.render(); }
        return;
      }
      if (cmd === '/new') {
        this.pushMsg('user', arg);
        this.actionInFlight = true;
        this.setBusy('Spawning task');
        void this.notifier.notifyState('working', { chatTitle: 'New Task', message: arg, force: true });
        try {
          const res = await this.client.runCliJson(['spawn', arg], 60000);
          this.state.activeChat = res.agent?.chatTitle || this.state.activeChat;
          this.state.pinnedChat = this.state.activeChat;
          this.pushMsg('system', `Started new Task session: ${this.state.activeChat}`);
        } catch (err) {
          this.pushMsg('system', `Spawn failed: ${formatGdcError(err)}`, { level: 'error' });
        } finally {
          this.actionInFlight = false;
          this.setBusy(null);
        }
        return;
      }
      return;
    }

    // Normal prompt -> send & wait with Orca working -> done / needs_input hooks
    const line = resolved.text;
    this.pushMsg('user', line);
    this.actionInFlight = true;
    this.state.generating = true;
    this.setBusy('Waiting for Gemini');
    void this.notifier.notifyState('working', { chatTitle: this.state.activeChat, message: line, force: true });
    try {
      if (this.state.pinnedChat) {
        const quick = await this.client.listChatsFast().catch(() => null);
        const curSelected = quick?.chats?.find((c) => c.selected)?.title;
        if (curSelected && curSelected.toLowerCase() !== this.state.pinnedChat.toLowerCase()) {
          const target = quick.chats.find((c) => c.title.toLowerCase() === this.state.pinnedChat.toLowerCase());
          await this.client.switchChatFast(this.state.pinnedChat, target?.index ?? null);
        }
      }
      const res = await this.client.runCliJson(['send', '--wait', '--timeout', '180000', line], 200000);
      if (res.windowTitle) {
        this.state.activeChat = String(res.windowTitle).replace(/^Gemini\s+[—-]\s+/i, '').trim() || this.state.activeChat;
      }
      this.state.generating = false;
      if (res.status === 'awaiting_approval') {
        const st = await this.client.syncSession().catch(() => null);
        if (st) {
          this._applySnapshotState(st, { pullReply: false });
        } else {
          this.state.approvalPending = true;
          this.state.approval = { pending: true, context: '', buttons: res.approval?.buttons || [], denyButtons: [] };
          this.state.approvalModalOpen = true;
          void this.notifier.notifyState('needs_input', {
            chatTitle: this.state.activeChat,
            message: 'Approval required in Gemini Desktop',
            force: true,
          });
        }
      } else if (res.reply) {
        this.state.approvalPending = false;
        this.pushMsg('assistant', res.reply, { model: this.state.currentModel });
        void this.notifier.notifyState('done', {
          chatTitle: this.state.activeChat,
          message: String(res.reply).slice(0, 180),
          force: true,
        });
      } else {
        this.pushMsg('system', `Status: ${res.status || 'completed'}`);
        void this.notifier.notifyState('done', { chatTitle: this.state.activeChat, force: true });
      }
    } catch (err) {
      this.state.generating = false;
      const errMsg = formatGdcError(err);
      this.pushMsg('system', `Send error: ${errMsg}`, { level: 'error' });
      void this.notifier.notifyState('error', { chatTitle: this.state.activeChat, message: errMsg, force: true });
    } finally {
      this.actionInFlight = false;
      this.setBusy(null);
      this._scheduleNextPoll();
    }
  }

  onKeypress(str, key) {
    if (!key) return;
    if (key.ctrl && key.name === 'c') {
      this.cleanupAndExit(0);
      return;
    }

    // Interactive Approval Modal
    if (this.state.approvalModalOpen && this.state.approval?.pending) {
      const allowBtns = (this.state.approval.buttons || []).map((b) => ({ ...b, kind: 'allow' }));
      const denyBtns = (this.state.approval.denyButtons || []).map((b) => ({ ...b, kind: 'deny' }));
      const all = [...allowBtns, ...denyBtns];
      if (key.name === 'escape') {
        this.state.approvalModalOpen = false;
        this.render();
      } else if (key.name === 'up' && all.length) {
        this.state.approvalIdx = (this.state.approvalIdx - 1 + all.length) % all.length;
        this.render();
      } else if (key.name === 'down' && all.length) {
        this.state.approvalIdx = (this.state.approvalIdx + 1) % all.length;
        this.render();
      } else if (key.name === 'return' && all[this.state.approvalIdx]) {
        void this.executeApprovalChoice(all[this.state.approvalIdx]);
      } else if (str && /^[yY]$/.test(str) && allowBtns[0]) {
        void this.executeApprovalChoice(allowBtns[0]);
      } else if (str && /^[nNdD]$/.test(str) && denyBtns[0]) {
        void this.executeApprovalChoice(denyBtns[0]);
      } else if (str && /^[1-9]$/.test(str)) {
        const idx = Number(str) - 1;
        if (allowBtns[idx]) void this.executeApprovalChoice(allowBtns[idx]);
      }
      return;
    }

    // Interactive Question Picker Modal
    if (this.state.questionModalOpen && this.state.question?.pending) {
      const opts = this.state.question.options || [];
      if (this.state.questionFreeTextMode) {
        if (key.name === 'escape') {
          this.state.questionFreeTextMode = false;
          this.render();
        } else if (key.name === 'return') {
          void this.executeQuestionFreeText(this.state.questionFreeText);
        } else if (key.name === 'backspace') {
          this.state.questionFreeText = [...this.state.questionFreeText].slice(0, -1).join('');
          this.render();
        } else if (str && !key.ctrl && !key.meta && str >= ' ') {
          this.state.questionFreeText += str;
          this.render();
        }
        return;
      }
      if (key.name === 'escape') {
        this.state.questionModalOpen = false;
        this.render();
      } else if (str && /^[xXcC]$/.test(str) && this.state.question.closeButton) {
        void this.executeCloseQuestion();
      } else if (str && /^[tT]$/.test(str) && this.state.question.freeTextField) {
        this.state.questionFreeTextMode = true;
        this.render();
      } else if (key.name === 'space' && this.state.question.multiSelect && opts[this.state.questionIdx]) {
        const idx = opts[this.state.questionIdx].index;
        const set = new Set(this.state.questionSelectedIndices || []);
        if (set.has(idx)) set.delete(idx);
        else set.add(idx);
        this.state.questionSelectedIndices = [...set];
        this.render();
      } else if (key.name === 'up' && opts.length) {
        this.state.questionIdx = (this.state.questionIdx - 1 + opts.length) % opts.length;
        this.render();
      } else if (key.name === 'down' && opts.length) {
        this.state.questionIdx = (this.state.questionIdx + 1) % opts.length;
        this.render();
      } else if (key.name === 'return' && opts[this.state.questionIdx]) {
        void this.executeQuestionChoice(opts[this.state.questionIdx]);
      }
      return;
    }

    // Fuzzy Session Picker Modal
    if (this.state.sessionModalOpen) {
      const filtered = filterSessions(this.state.chats || [], this.state.sessionFilter);
      if (key.name === 'escape') {
        this.state.sessionModalOpen = false;
        this.render();
      } else if (key.ctrl && key.name === 'r') {
        void this.refreshChats();
      } else if (key.name === 'up' && filtered.length) {
        this.state.sessionIdx = (this.state.sessionIdx - 1 + filtered.length) % filtered.length;
        this.render();
      } else if (key.name === 'down' && filtered.length) {
        this.state.sessionIdx = (this.state.sessionIdx + 1) % filtered.length;
        this.render();
      } else if (key.name === 'return' && filtered[this.state.sessionIdx]) {
        const picked = filtered[this.state.sessionIdx];
        void this.switchChat(picked.title, picked.index ?? null);
      } else if (key.name === 'backspace') {
        this.state.sessionFilter = [...this.state.sessionFilter].slice(0, -1).join('');
        this.state.sessionIdx = 0;
        this.render();
      } else if (str && !key.ctrl && !key.meta && str >= ' ') {
        this.state.sessionFilter += str;
        this.state.sessionIdx = 0;
        this.render();
      }
      return;
    }

    // Model Picker Modal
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
    if (key.ctrl && (key.name === 'p' || key.name === 'b')) {
      this.openSessionModal();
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
    if (key.ctrl && key.name === 'e') {
      void this.retryError();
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
        this.state.scrollOffset += 3;
      }
      this.render();
      return;
    }
    if (key.name === 'down') {
      const matches = getSlashMatches(this.state.input);
      if (matches.length) {
        this.state.slashIdx = (this.state.slashIdx + 1) % matches.length;
      } else {
        this.state.scrollOffset = Math.max(0, this.state.scrollOffset - 3);
      }
      this.render();
      return;
    }
    if (key.name === 'escape') {
      if (this.state.generating && !this.state.input) {
        void this.stopResponse();
        return;
      }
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
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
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

    this.loadCachedBootstrap();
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
    const client = new FastGeminiClient({ restoreWindow: true, maxElements: 160 });
    try {
      const st = await client.syncSession({ maxElements: 160 });
      console.log(`Gemini Desktop TUI v${VERSION} — ${st.activeChat?.title || 'Gemini'} (${st.currentModel || 'Neon'})`);
    } catch (err) {
      console.error(`Gemini Desktop TUI v${VERSION}: ${formatGdcError(err)}`);
      process.exit(1);
    }
    process.exit(0);
  }
  const app = new GeminiDesktopTuiApp();
  await app.start();
}

main().catch((err) => {
  process.stdout.write(ANSI.showCursor + ANSI.altOff);
  console.error(err?.message || err);
  process.exit(1);
});
