/**
 * Orca Agent Lifecycle & Notification Bridge for gemini-desktop-ctl-tui v0.6.0.
 *
 * Connects to Orca's native /hook/gemini HTTP endpoint (reading endpoint.env
 * dynamically just like ~/.orca/agent-hooks/gemini-hook.sh) AND emits OSC 0
 * terminal titles + optional BEL (\x07) so Orca's tab glyphs (Working / Needs You /
 * Done / Error), desktop notifications, sounds, Dock badge, Activity Inbox, and
 * Orca Mobile push notifications work natively.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

function parseEnvFile(filePath) {
  const out = {};
  try {
    if (!filePath || !fs.existsSync(filePath)) return out;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)\s*$/);
      if (!m) continue;
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      out[m[1]] = val;
    }
  } catch {}
  return out;
}

export function defaultEndpointPath() {
  if (process.env.ORCA_AGENT_HOOK_ENDPOINT) return process.env.ORCA_AGENT_HOOK_ENDPOINT;
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'orca', 'agent-hooks', 'endpoint.env');
  }
  return path.join(os.homedir(), '.config', 'orca', 'agent-hooks', 'endpoint.env');
}

export class OrcaNotifier {
  constructor({
    env = process.env,
    endpointPath = defaultEndpointPath(),
    writeStdout = (chunk) => process.stdout.write(chunk),
    bellEnabled = process.env.GEMINI_CTL_NO_BELL !== '1',
  } = {}) {
    this.env = env;
    this.endpointPath = endpointPath;
    this.writeStdout = writeStdout;
    this.bellEnabled = bellEnabled;
    this.lastState = null;
    this.lastNotifyKey = null;
    this.sessionId = `gdc-tui-${process.pid}`;
  }

  _resolveHookConfig() {
    const fileEnv = parseEnvFile(this.endpointPath);
    const port = Number(fileEnv.ORCA_AGENT_HOOK_PORT || this.env.ORCA_AGENT_HOOK_PORT || 0);
    const token = fileEnv.ORCA_AGENT_HOOK_TOKEN || this.env.ORCA_AGENT_HOOK_TOKEN || '';
    const hookEnv = fileEnv.ORCA_AGENT_HOOK_ENV || this.env.ORCA_AGENT_HOOK_ENV || 'production';
    const version = fileEnv.ORCA_AGENT_HOOK_VERSION || this.env.ORCA_AGENT_HOOK_VERSION || '1';
    const paneKey = this.env.ORCA_PANE_KEY || '';
    const tabId = this.env.ORCA_TAB_ID || '';
    const worktreeId = this.env.ORCA_WORKTREE_ID || '';
    const launchToken = this.env.ORCA_AGENT_LAUNCH_TOKEN || '';
    return { port, token, hookEnv, version, paneKey, tabId, worktreeId, launchToken };
  }

  setOscTitle(state, chatTitle = 'Gemini Desktop') {
    const cleanTitle = String(chatTitle || 'Gemini Desktop').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 60);
    const glyph =
      state === 'working'
        ? '◐'
        : state === 'needs_input'
          ? '▲'
          : state === 'error'
            ? '✕'
            : '✦';
    try {
      this.writeStdout(`\x1b]0;${glyph} ${cleanTitle}\x07`);
    } catch {}
  }

  ringBell() {
    if (!this.bellEnabled) return;
    try {
      this.writeStdout('\x07');
    } catch {}
  }

  async postHookEvent(payloadObj) {
    const cfg = this._resolveHookConfig();
    if (!cfg.port || !cfg.token || !cfg.paneKey) {
      return { sent: false, reason: !cfg.paneKey ? 'no_pane_key' : 'no_endpoint' };
    }

    const params = new URLSearchParams();
    params.set('launchToken', cfg.launchToken);
    params.set('paneKey', cfg.paneKey);
    params.set('tabId', cfg.tabId);
    params.set('worktreeId', cfg.worktreeId);
    params.set('env', cfg.hookEnv);
    params.set('version', cfg.version);
    params.set('payload', JSON.stringify(payloadObj));
    const body = params.toString();

    return new Promise((resolve) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: cfg.port,
          path: '/hook/gemini',
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(body),
            'X-Orca-Agent-Hook-Token': cfg.token,
          },
          timeout: 1500,
        },
        (res) => {
          res.resume();
          resolve({ sent: res.statusCode >= 200 && res.statusCode < 300, statusCode: res.statusCode });
        }
      );
      req.on('timeout', () => {
        req.destroy();
        resolve({ sent: false, reason: 'timeout' });
      });
      req.on('error', (err) => {
        resolve({ sent: false, reason: err?.code || 'error' });
      });
      req.write(body);
      req.end();
    });
  }

  /**
   * Report a lifecycle state transition to Orca:
   * - 'working'     -> BeforeAgent (spinner in Orca tab)
   * - 'needs_input' -> Notification(permission_prompt) + BEL (amber ? Needs You)
   * - 'done'        -> AfterAgent + BEL (emerald dot + desktop/mobile notification)
   * - 'error'       -> AfterAgent(error) + BEL (red dot)
   * - 'idle'        -> OSC title only (quiet)
   */
  async notifyState(state, { chatTitle = 'Gemini Desktop', message = '', force = false } = {}) {
    const key = `${state}::${chatTitle}::${String(message || '').slice(0, 60)}`;
    if (!force && this.lastState === state && (state === 'working' || state === 'idle' || this.lastNotifyKey === key)) {
      return { skipped: true };
    }
    this.lastState = state;
    this.lastNotifyKey = key;
    this.setOscTitle(state, chatTitle);

    const now = new Date().toISOString();
    let payload = null;
    if (state === 'working') {
      payload = {
        hook_event_name: 'BeforeAgent',
        session_id: this.sessionId,
        prompt: String(message || chatTitle).slice(0, 240),
        timestamp: now,
      };
    } else if (state === 'done') {
      this.ringBell();
      payload = {
        hook_event_name: 'AfterAgent',
        session_id: this.sessionId,
        prompt_response: String(message || `Finished: ${chatTitle}`).slice(0, 300),
        stop_hook_active: false,
        timestamp: now,
      };
    } else if (state === 'needs_input') {
      this.ringBell();
      payload = {
        hook_event_name: 'Notification',
        notification_type: 'permission_prompt',
        session_id: this.sessionId,
        message: String(message || `Action needed in ${chatTitle}`).slice(0, 300),
        timestamp: now,
      };
    } else if (state === 'error') {
      this.ringBell();
      payload = {
        hook_event_name: 'AfterAgent',
        session_id: this.sessionId,
        status: 'error',
        prompt_response: String(message || `Error in ${chatTitle}`).slice(0, 300),
        timestamp: now,
      };
    }

    if (!payload) return { sent: false, reason: 'osc_only' };
    return this.postHookEvent(payload);
  }
}
