#!/usr/bin/env node
/**
 * Headless one-shot runner for `gemini -p "<prompt>"` (used by Claude Code,
 * Codex, shell scripts, or any subagent caller).
 *
 * Spawns an isolated Gemini Desktop Task tab via `gemini-desktop-ctl`, polls
 * safely under the UI lock until completion, and prints clean reply text (or
 * structured JSON with --json).
 */
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

function parseArgs(argv) {
  const opts = {
    prompt: '',
    model: null,
    namespace: 'subagent',
    timeoutMs: 180000,
    json: false,
    tgConfirm: false,
    notifyDone: false,
    active: false,
    restoreWindow: process.env.GEMINI_CTL_RESTORE_WINDOW !== '0',
  };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') {
      opts.help = true;
    } else if (a === '-p' || a === '--prompt') {
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) { opts.prompt = argv[++i]; }
    } else if (a === '-m' || a === '--model') {
      opts.model = argv[++i] || null;
    } else if (a === '--namespace' || a === '--ns') {
      opts.namespace = argv[++i] || 'subagent';
    } else if (a === '--timeout') {
      opts.timeoutMs = Number(argv[++i]) || 180000;
    } else if (a === '--json' || a === '--output-format=json') {
      opts.json = true;
    } else if (a === '--output-format') {
      const fmt = argv[++i];
      if (fmt === 'json') opts.json = true;
    } else if (a === '--tg-confirm') {
      opts.tgConfirm = true;
    } else if (a === '--notify-done') {
      opts.notifyDone = true;
    } else if (a === '--active') {
      opts.active = true;
    } else if (a === '--no-restore-window') {
      opts.restoreWindow = false;
    } else if (a === '--restore-window') {
      opts.restoreWindow = true;
    } else if (a === '-h' || a === '--help') {
      opts.help = true;
    } else if (!a.startsWith('-')) {
      positional.push(a);
    }
  }
  if (!opts.prompt && positional.length) {
    opts.prompt = positional.join(' ');
  }
  return opts;
}

function runGdc(args, timeoutMs = 200000) {
  const gdcBin = process.env.GEMINI_CTL_BIN || path.join(os.homedir(), '.local', 'bin', 'gemini-desktop-ctl');
  return new Promise((resolve, reject) => {
    execFile(gdcBin, args, { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      const raw = (stdout || '').trim();
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed.ok === false) return reject(new Error(parsed.error || raw));
          return resolve(parsed);
        } catch {
          if (!err) return resolve({ ok: true, raw });
        }
      }
      reject(new Error((stderr || err?.message || 'gemini-desktop-ctl failed').trim()));
    });
  });
}

async function readPipedStdin() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8').trim();
}

export async function runOneShot(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(`Usage: gemini -p "<prompt>" [options]

Options:
  -p, --prompt <text>       Prompt to run in an isolated Gemini Desktop Task tab
  -m, --model <name>        Model: helium | neon | carbon
  --namespace <name>        Subagent tracking namespace (default: subagent)
  --timeout <ms>            Wait timeout in ms (default: 180000)
  --active                  Send to current active chat instead of spawning a new Task tab
  --tg-confirm              Route approval prompts to Telegram confirmation
  --notify-done             Send Telegram alert on completion
  --no-restore-window       Strict background-only mode (no cross-Space fallback)
  --json                    Emit full structured JSON output`);
    return 0;
  }

  let prompt = opts.prompt;
  if (!prompt) {
    prompt = await readPipedStdin();
  }
  if (!prompt) {
    console.error('Error: missing prompt. Pass -p "<prompt>".');
    return 1;
  }

  const commonFlags = ['--json'];
  if (opts.restoreWindow) commonFlags.push('--restore-window');
  if (opts.tgConfirm) commonFlags.push('--tg-confirm');
  if (opts.notifyDone) commonFlags.push('--notify-done');

  let result;
  if (opts.active) {
    const args = ['send', prompt, '--wait', '--timeout', String(opts.timeoutMs), ...commonFlags];
    if (opts.model) args.push('--model', opts.model);
    result = await runGdc(args, opts.timeoutMs + 30000);
  } else {
    const spawnArgs = ['spawn', prompt, '--namespace', opts.namespace, ...commonFlags];
    if (opts.model) spawnArgs.push('--model', opts.model);
    const spawned = await runGdc(spawnArgs, 90000);
    const agentId = spawned.agent?.id;
    if (!agentId) {
      throw new Error('Spawn succeeded but no agent id was returned.');
    }
    const pollArgs = ['poll', agentId, '--namespace', opts.namespace, '--read', '--timeout', String(opts.timeoutMs), ...commonFlags];
    const polled = await runGdc(pollArgs, opts.timeoutMs + 30000);
    const entry = Array.isArray(polled.agents) ? polled.agents[0] : polled;
    result = {
      ok: true,
      agentId,
      chatTitle: entry?.chatTitle || spawned.agent?.chatTitle || null,
      status: entry?.status || polled.status || 'completed',
      reply: entry?.reply || polled.reply || '',
      approval: entry?.approval || polled.approval || null,
    };
  }

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.status === 'awaiting_approval') {
    console.error(`[awaiting_approval] Gemini Desktop requires permission in "${result.chatTitle || 'active chat'}".`);
    return 2;
  } else {
    console.log(result.reply || '');
  }
  return result.status === 'awaiting_approval' ? 2 : 0;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('gemini-oneshot.mjs') || process.argv[1]?.endsWith('gemini-oneshot')) {
  runOneShot()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err?.message || String(err));
      process.exit(1);
    });
}
