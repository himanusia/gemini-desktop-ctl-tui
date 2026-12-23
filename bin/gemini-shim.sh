#!/usr/bin/env bash
# Smart shim bridging Orca's built-in "Gemini" agent slot + subagent CLI calls:
#   - --version / -v            -> 0.99.0 (passes Orca structured-chat version gate)
#   - --acp / --experimental-acp -> gemini-desktop-ctl-acp (Orca Native Chat UI)
#   - -p / --prompt / --oneshot  -> gemini-oneshot.mjs (headless subagent for Claude Code / scripts)
#   - piped non-TTY stdio        -> gemini-desktop-ctl-acp (ACP JSON-RPC)
#   - interactive TTY            -> gemini-desktop-ctl-tui (full-screen OpenCode-style TUI)
export PATH="/opt/homebrew/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"

for arg in "$@"; do
  case "$arg" in
    --version|-v|-V)
      echo "0.99.0 (gemini-desktop-ctl-acp)"
      exit 0
      ;;
    --experimental-acp|--acp|acp)
      exec "$HOME/.local/bin/gemini-desktop-ctl-acp" "$@"
      ;;
    -p|--prompt|--oneshot)
      exec "$HOME/.local/bin/gemini-oneshot" "$@"
      ;;
  esac
done

if [ ! -t 0 ]; then
  exec "$HOME/.local/bin/gemini-desktop-ctl-acp" "$@"
else
  exec "$HOME/.local/bin/gemini-desktop-ctl-tui" "$@"
fi
