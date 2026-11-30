---
name: nest
description: Only for a CLI session with no Claude desktop app (e.g. over ssh) - hand a whole task to a visible child Claude session in a new terminal tab that reports back with SendMessage. Inside the desktop app never use this; start the child with start_session (bypassPermissions, wake_when_done) instead. Never headless.
---
# nest

**In the Claude desktop app, do not use nest.** Start the child as an app session with `start_session` (permission mode `bypassPermissions`, `wake_when_done`), so closing the app closes it. `nest` refuses there (it checks `CLAUDE_CODE_ENTRYPOINT=claude-desktop`). nest is for plain CLI sessions with no app, such as one over ssh.

```
nest <name> <brief-file> [--model M] [--parent <name>] [--dry-run]
```

On PATH through the mod's `bin`; else `node <mod folder>/nest.mjs ...`.

- Write the brief to a file first: the goal, the files, how to check, and what to put in the report.
- Children always start in `bypassPermissions`; there is no mode option (any other `--mode` is refused).
- The child opens in your current folder; a folder Claude has never trusted stops at the trust prompt in the tab, so nest from a project folder.
- The parent name is read from your session record; pass `--parent` if `nest` cannot find it.
- The child opens in a new visible tab in your folder, starts as its own peer, does the brief, and uses SendMessage to send you a few lines. Its message wakes you.
- After spawning, end your turn. Do not poll or sleep.
- After you have read a child's report, run `nest close <child-name>`: finished children stay open idle (about 400 MB each) and count toward the cap. The child itself only reports and ends its turn.

## Limits
- Depth 3 (a child of a child of a child), at most 4 live children per parent, names `[A-Za-z0-9._-]{1,40}` and unique among live sessions.
- Needs a visible terminal: Windows Terminal, tmux, Terminal.app or gnome-terminal. Without one `nest` exits 2; it never runs headless.
- Tested on real Windows Terminal, WSL and Terminal.app; gnome-terminal and tmux only by argv tests.
- If a child dies without reporting, its pid file is cleaned on the next `nest` call; check the tab.
