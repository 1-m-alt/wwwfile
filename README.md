# wwwfile

A minimal, keyboard-driven local file manager. Node + TypeScript server, React + React Router client (bundled with Vite).

```bash
npm install
npm run dev              # serves your home folder at http://localhost:4321
npm run dev -- ~/Code    # or any other folder
npm start                # production build
```

`PORT` and `ROOT` environment variables also work. The server only listens on 127.0.0.1 and rejects requests from other origins; every path is confined to the root folder.

Press `?` in the app for all shortcuts.

| Keys | Action |
| --- | --- |
| `↑ ↓` / `k j` | Move cursor |
| `Shift+↑ ↓` / `K J` | Extend selection |
| `Space`, `Ctrl/⌘+A`, `Esc` | Toggle, select all, clear |
| `Enter` `→` `l` / `Backspace` `←` `h` | Open / parent folder |
| `Alt+← →` | Back / forward |
| `0`, `1`–`9` | Home, places in the sidebar |
| `n` / `Shift+N` | New file / folder |
| `r` `F2` | Rename |
| `Ctrl/⌘+C X V` | Copy, cut, paste into current folder |
| `Delete`, `⌘+Backspace` | Delete (confirm with `Enter`) |
| `.` | Show hidden files |

Actions apply to the selection, or to the item under the cursor when nothing is selected.
