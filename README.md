# claude-sync-tools

Small single-purpose Claude Code plugins.

```
claude plugin marketplace add MehdiMamas/claude-sync-tools
claude plugin install <name>@claude-sync-tools
```

| Plugin | What it does |
|---|---|
| uicheck | `uicheck <url>`: first look at a built page at phone and desktop size (console errors, failed requests, overflow, dead clicks and links) |
| design-guides | web design review, web performance, ship compliance, software architecture and the blueprint canvas skill with its gate (no hooks) |
| nest | `nest <name> <brief-file>`: a visible child Claude session in a new terminal tab that reports back to its parent |
| chat-links | `chat_link`: a clickable link that opens this chat at a given message |
| tab-title | Terminal tab title `<project> · <topic>` |
| tidy | Daily trim of build caches and Claude temp files; low-disk warning |
| challenge | Makes Claude research alternatives and ask before a platform or tool is picked |
| setup-scout | Reviews and refreshes your Claude Code setup (skills, plugins, MCPs) |

Tests: `node --test` on each plugin's `*.test.mjs`. MIT licensed.
