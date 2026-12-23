/**
 * In-process direct Orca RPC client for gemini-desktop-ctl-tui v0.6.0.
 * - Eliminates per-action Node process spawns and repeated listWindows calls.
 * - Supports direct elementIndex fast-switching (1 AX scan instead of 2-3).
 * - Handles cross-Space fallback (--restore-window) with automatic focus return to Orca.
 * - Surfaces approval prompts (with context + allow/deny buttons), interactive multiple-choice
 *   questions, session errors (retry button), and stop-response control directly in-process.
 * - Maintains tiny local sidebar + per-session history caches for <50ms perceived switches.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function isStaleElementError(err) {
  return /stale|element_not_found|element_not_clickable/i.test(String(err?.message || err || ''));
}

function isBackgroundUnavailableError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  return msg.includes('background_unavailable') || msg.includes('on another space');
}

function returnFocusToTerminal() {
  const appName = process.env.GEMINI_CTL_RETURN_FOCUS_APP || 'Orca';
  if (!appName || appName === 'none') return;
  try {
    execFile('osascript', ['-e', `tell application "${appName}" to activate`], { timeout: 2500 }, () => {});
  } catch {}
}

export class LocalCacheStore {
  constructor(cfgDir = path.join(os.homedir(), '.config', 'gemini-desktop-ctl')) {
    this.cfgDir = cfgDir;
    this.sidebarPath = path.join(cfgDir, 'sidebar-cache.json');
    this.historyPath = path.join(cfgDir, 'history-cache.json');
  }

  loadSidebar() {
    try {
      if (!fs.existsSync(this.sidebarPath)) return [];
      const parsed = JSON.parse(fs.readFileSync(this.sidebarPath, 'utf8'));
      return Array.isArray(parsed.chats) ? parsed.chats.slice(0, 30) : [];
    } catch {
      return [];
    }
  }

  saveSidebar(chats) {
    if (!Array.isArray(chats) || chats.length === 0) return;
    try {
      fs.mkdirSync(this.cfgDir, { recursive: true });
      fs.writeFileSync(
        this.sidebarPath,
        JSON.stringify({ updatedAt: new Date().toISOString(), chats: chats.slice(0, 30) }, null, 2)
      );
    } catch {}
  }

  _readHistoryMap() {
    try {
      if (!fs.existsSync(this.historyPath)) return {};
      const parsed = JSON.parse(fs.readFileSync(this.historyPath, 'utf8'));
      return parsed && typeof parsed.sessions === 'object' ? parsed.sessions : {};
    } catch {
      return {};
    }
  }

  loadSessionHistory(title) {
    if (!title) return [];
    const key = String(title).trim().toLowerCase();
    const map = this._readHistoryMap();
    const entry = map[key];
    return Array.isArray(entry?.turns) ? entry.turns : [];
  }

  saveSessionHistory(title, turns) {
    if (!title || !Array.isArray(turns) || turns.length === 0) return;
    try {
      fs.mkdirSync(this.cfgDir, { recursive: true });
      const map = this._readHistoryMap();
      const key = String(title).trim().toLowerCase();
      map[key] = {
        title: String(title),
        updatedAt: new Date().toISOString(),
        turns: turns.slice(-40),
      };
      const entries = Object.entries(map).sort((a, b) =>
        String(b[1].updatedAt || '').localeCompare(String(a[1].updatedAt || ''))
      );
      const trimmed = Object.fromEntries(entries.slice(0, 30));
      fs.writeFileSync(this.historyPath, JSON.stringify({ sessions: trimmed }, null, 2));
    } catch {}
  }
}

export class FastGeminiClient {
  constructor({ gdcBin, restoreWindow = true, maxElements = 200 } = {}) {
    this.gdcBin = gdcBin || process.env.GEMINI_CTL_BIN || path.join(os.homedir(), '.local', 'bin', 'gemini-desktop-ctl');
    this.restoreWindow = Boolean(restoreWindow);
    this.maxElements = maxElements;
    this._mods = null;
    this._backend = null;
  }

  setRestoreWindow(val) {
    this.restoreWindow = Boolean(val);
    if (this._backend) {
      this._backend.restoreWindow = this.restoreWindow;
    }
  }

  async _ensureInProcess() {
    if (this._backend && this._mods) return true;
    try {
      const realBin = fs.realpathSync(this.gdcBin);
      const rootDir = path.resolve(path.dirname(realBin), '..');
      const backendUrl = pathToFileURL(path.join(rootDir, 'src', 'backends', 'orca-computer.mjs')).href;
      const parserUrl = pathToFileURL(path.join(rootDir, 'src', 'tree-parser.mjs')).href;
      const [backendMod, parserMod] = await Promise.all([import(backendUrl), import(parserUrl)]);
      this._mods = { backendMod, parserMod };
      this._backend = new backendMod.OrcaComputerBackend({
        transport: 'rpc',
        timeoutMs: 30000,
        restoreWindow: false, // Managed explicitly below for automatic focus return
      });
      return true;
    } catch {
      return false;
    }
  }

  async _clickWithSmartForeground(elementIndex) {
    try {
      return await this._backend.clickElement(elementIndex);
    } catch (err) {
      if (this.restoreWindow && isBackgroundUnavailableError(err)) {
        this._backend.restoreWindow = true;
        try {
          const res = await this._backend.clickElement(elementIndex);
          returnFocusToTerminal();
          return res;
        } finally {
          this._backend.restoreWindow = false;
        }
      }
      throw err;
    }
  }

  _extractStateFromSnapshot(snap, nodes) {
    const p = this._mods.parserMod;
    const chats = p.extractSidebarChats(nodes);
    const activeChat = chats.find((c) => c.selected) || null;
    const modelBtn = p.findModelButton(nodes);
    const approval = p.detectApprovalPrompt(nodes);
    const question = typeof p.detectInteractiveQuestion === 'function'
      ? p.detectInteractiveQuestion(nodes)
      : { pending: false, question: null, multiSelect: false, options: [], submitButton: null };
    const sessionError = typeof p.detectSessionError === 'function'
      ? p.detectSessionError(nodes)
      : { hasError: false, message: null, retryButton: null, goBackButton: null };
    const stopButton = typeof p.findStopButton === 'function' ? p.findStopButton(nodes) : null;
    const turns = p.extractConversationTurns(nodes);
    return {
      ok: true,
      window: snap.window || {},
      activeChat,
      currentModel: modelBtn?.currentModel || null,
      generating: p.isGenerating(nodes),
      stopButton,
      approvalPending: Boolean(approval.pending),
      approval,
      questionPending: Boolean(question.pending),
      question,
      sessionError,
      chats,
      turns,
    };
  }

  async syncSession({ maxElements = this.maxElements } = {}) {
    if (await this._ensureInProcess()) {
      const res = await this._backend.getAppState({ maxElements });
      const snap = res.snapshot;
      const nodes = this._mods.parserMod.parseTree(snap.treeText || '');
      return this._extractStateFromSnapshot(snap, nodes);
    }
    return this.runCliJson(['status', '--with-history'], 45000);
  }

  async listChatsFast() {
    if (await this._ensureInProcess()) {
      const res = await this._backend.getAppState({ maxElements: 120 });
      const nodes = this._mods.parserMod.parseTree(res.snapshot.treeText || '');
      const chats = this._mods.parserMod.extractSidebarChats(nodes);
      return { ok: true, chats };
    }
    return this.runCliJson(['list-chats'], 45000);
  }

  async clickActionElement(elementIndex, waitAfterMs = 220) {
    if (await this._ensureInProcess()) {
      await this._clickWithSmartForeground(elementIndex);
      if (waitAfterMs > 0) await sleep(waitAfterMs);
      return this.syncSession({ maxElements: this.maxElements });
    }
    throw new Error('In-process backend unavailable for direct element click.');
  }

  async stopGenerating(knownStopIndex = null) {
    if (await this._ensureInProcess()) {
      let idx = knownStopIndex;
      if (idx == null) {
        const st = await this.syncSession({ maxElements: 160 });
        idx = st.stopButton?.index ?? null;
      }
      if (idx == null) return { ok: false, stopped: false, reason: 'not_generating' };
      try {
        await this._clickWithSmartForeground(idx);
      } catch (err) {
        if (isStaleElementError(err)) {
          const fresh = await this.syncSession({ maxElements: 160 });
          if (!fresh.stopButton) return { ok: true, stopped: true };
          await this._clickWithSmartForeground(fresh.stopButton.index);
        } else {
          throw err;
        }
      }
      await sleep(220);
      const after = await this.syncSession({ maxElements: this.maxElements });
      return { ...after, stopped: !after.generating };
    }
    throw new Error('In-process backend unavailable for stop.');
  }

  async retrySessionError(knownRetryIndex = null) {
    if (await this._ensureInProcess()) {
      let idx = knownRetryIndex;
      if (idx == null) {
        const st = await this.syncSession({ maxElements: 180 });
        idx = st.sessionError?.retryButton?.index ?? null;
      }
      if (idx == null) return { ok: false, retried: false, reason: 'no_retry_button' };
      await this._clickWithSmartForeground(idx);
      await sleep(250);
      const after = await this.syncSession({ maxElements: this.maxElements });
      return { ...after, retried: true };
    }
    throw new Error('In-process backend unavailable for retry.');
  }

  async answerQuestion({
    optionIndex = null,
    optionIndices = null,
    submitIndex = null,
    freeText = null,
    freeTextIndex = null,
  } = {}) {
    if (await this._ensureInProcess()) {
      if (freeText != null && String(freeText).trim() && freeTextIndex != null) {
        let filled = false;
        try {
          await this._backend.setValue(freeTextIndex, String(freeText));
          await sleep(180);
          filled = true;
        } catch {}
        if (!filled) {
          await this._clickWithSmartForeground(freeTextIndex);
          await sleep(180);
          await this._backend.pasteText(String(freeText));
          await sleep(200);
        }
      } else {
        const targets = Array.isArray(optionIndices) && optionIndices.length > 0
          ? optionIndices
          : (optionIndex != null ? [optionIndex] : []);
        for (const idx of targets) {
          await this._clickWithSmartForeground(idx);
          await sleep(150);
        }
      }

      if (submitIndex != null) {
        try {
          await this._clickWithSmartForeground(submitIndex);
          await sleep(220);
        } catch (err) {
          if (!isStaleElementError(err)) throw err;
        }
      } else if (freeText != null && String(freeText).trim()) {
        try {
          await this._backend.pressKey('Return');
          await sleep(220);
        } catch {}
      }
      return this.syncSession({ maxElements: this.maxElements });
    }
    throw new Error('In-process backend unavailable for answering question.');
  }

  async closeQuestion(closeIndex) {
    if (closeIndex == null) {
      return { ok: false, closed: false, reason: 'no_close_button' };
    }
    if (await this._ensureInProcess()) {
      await this._clickWithSmartForeground(closeIndex);
      await sleep(220);
      return this.syncSession({ maxElements: this.maxElements });
    }
    throw new Error('In-process backend unavailable for closing question.');
  }

  async switchChatFast(title, knownIndex = null) {
    if (await this._ensureInProcess()) {
      let clicked = false;
      let usedIndex = knownIndex;

      if (knownIndex != null) {
        try {
          await this._clickWithSmartForeground(knownIndex);
          clicked = true;
        } catch (err) {
          if (!isStaleElementError(err)) throw err;
        }
      }

      if (!clicked) {
        const scan = await this._backend.getAppState({ maxElements: 120 });
        const nodes = this._mods.parserMod.parseTree(scan.snapshot.treeText || '');
        const chats = this._mods.parserMod.extractSidebarChats(nodes);
        const q = String(title || '').trim().toLowerCase();
        const match =
          chats.find((c) => c.title.toLowerCase() === q) ||
          chats.find((c) => c.title.toLowerCase().includes(q));
        if (!match) {
          throw new Error(`No sidebar chat matched "${title}".`);
        }
        usedIndex = match.index;
        await this._clickWithSmartForeground(match.index);
      }

      await sleep(180);
      const after = await this._backend.getAppState({ maxElements: this.maxElements });
      const afterNodes = this._mods.parserMod.parseTree(after.snapshot.treeText || '');
      const state = this._extractStateFromSnapshot(after.snapshot, afterNodes);
      return { ...state, switchedTo: state.activeChat?.title || title, usedIndex };
    }

    return this.runCliJson(['switch-chat', title, '--with-history'], 45000);
  }

  runCliJson(args, timeoutMs = 120000) {
    const finalArgs = [...args];
    if (this.restoreWindow && !finalArgs.includes('--restore-window')) {
      finalArgs.push('--restore-window');
    }
    if (!finalArgs.includes('--json')) {
      finalArgs.push('--json');
    }
    return new Promise((resolve, reject) => {
      execFile(
        this.gdcBin,
        finalArgs,
        { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 },
        (err, stdout, stderr) => {
          const raw = (stdout || '').trim();
          if (raw) {
            try {
              const parsed = JSON.parse(raw);
              if (parsed.ok === false) {
                return reject(new Error(parsed.error || raw));
              }
              return resolve(parsed);
            } catch {
              if (!err) return resolve({ ok: true, raw });
            }
          }
          reject(new Error((stderr || err?.message || 'gemini-desktop-ctl failed').trim()));
        }
      );
    });
  }
}
