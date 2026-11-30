---
name: uicheck
description: Automatic first look at a built web screen. Run it on a URL after building or changing a page, and before using it by hand; it opens the page at phone (390 px) and desktop size and reports console errors, failed requests, content off the edge or cut off, clicks that do nothing and dead links, with screenshots.
---
# uicheck

Run it on the page you built or are testing:

```
uicheck <url>
```

It is on PATH through the mod's `bin`. If not, use `node <mod folder>/uicheck.mjs <url>`. First time only: `uicheck --install` (Playwright and Chromium into `~/.cache/uicheck`, about a minute).

- Default checks one page (fast, use while building). `--max N` follows same-origin links up to N pages.
- Clicks run only on localhost (127.0.0.1, ::1, *.localhost). Elsewhere add `--click` and only on a throwaway copy; `--no-click` always skips them. Buttons whose text matches delete, remove, pay, buy, send, sign out, log out, unsubscribe are never clicked (`--skip REGEX` changes this).
- `--out <dir>` screenshot folder (default `./.uicheck`, git-ignored), `--json` machine output, `--off rule,rule` turns rules off, `--storage-state <file>` for a signed-in page (Playwright format).
- Exit 0 clean, 1 findings, 2 could not run. Each finding is one line: `page  size  rule  element  message  -> screenshot`, the screenshot has the element outlined in red.
- A `dead-click (maybe)` line is a guess: the click changed nothing it could see. Check it by hand; it may be fine.

How to use the result:
- Open the screenshots of every finding and of each page; look at them, do not only read the lines.
- Fix what it finds before calling a screen done. If a finding is on purpose, say why in your report.
- A clean run means nothing obvious is broken. It does not mean the screen does what it should: still do the user's tasks by hand.
