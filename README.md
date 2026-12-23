# gemini-desktop-ctl-tui

Standalone interactive Terminal UI (TUI) plugin for `gemini-desktop-ctl`. Chat with the macOS Gemini Desktop app directly from **Orca terminals**, macOS Terminal, Ghostty, tmux, or SSH.

## Install

```bash
git clone https://github.com/himanusia/gemini-desktop-ctl-tui.git
ln -sf "$(pwd)/gemini-desktop-ctl-tui/bin/gemini-desktop-ctl-tui.mjs" ~/.local/bin/gemini-desktop-ctl-tui
```

Once symlinked on your `PATH`, `gemini-desktop-ctl` auto-discovers it:

```bash
gemini-desktop-ctl tui
```

## Commands Inside TUI

- `/chats` — List numbered Gemini Desktop sidebar sessions
- `/use <num|name>` — Switch active session
- `/new <prompt>` — Spawn a new Task session
- `/read` — Print the latest assistant reply
- `/status` — Show active chat, model, and approval flag
- `/model [name]` — List models or switch (`helium`, `neon`, `carbon`)
- `/acc` — Approve a pending Allow/Izinkan prompt
- `/quit` — Exit

## Test

```bash
npm test
```

## License

MIT
