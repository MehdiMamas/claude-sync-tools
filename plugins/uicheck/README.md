# uicheck

`uicheck <url>` opens a web page in Chromium at phone (390 px) and desktop (1280 px) size and prints what is obviously broken, with screenshots. It needs only Node 20+ and Playwright, and works without Claude.

## Install
```
uicheck --install
```
Puts Playwright 1.65.1 and Chromium in `~/.cache/uicheck` (override with `UICHECK_HOME`). Put `bin/` on PATH or run `node uicheck.mjs <url>`.

## Use
```
uicheck <url> [--max N] [--out DIR] [--json] [--click] [--no-click] [--off rule,rule] [--storage-state FILE] [--skip REGEX]
```
- `--max N` pages to check (default 1); with more, same-origin links are followed.
- `--out DIR` screenshots (default `.uicheck`, which gets a `.gitignore` of `*`).
- Clicks run only on localhost, 127.0.0.1, ::1 and `*.localhost`; use `--click` elsewhere, on a throwaway copy only. `--no-click` always skips them.
- `--skip REGEX` never click or follow things matching it (default: delete, remove, pay, buy, send, sign out, log out, unsubscribe).
- `--storage-state FILE` a Playwright storage state, for a signed-in page.
- `--json` prints one JSON object and nothing else on stdout.

## The five rules
1. `console-error`: console errors and uncaught page errors.
2. `request-failed`: same-origin requests that fail or answer 400 or more.
3. `overflow`: content wider than the screen, and text cut off by a fixed-size box.
4. `dead-click`: a button covered by another element (sure), or a click that changes nothing visible (maybe). Only when clicks run.
5. `dead-link`: same-origin links that answer 400 or more, and `#id` links with no target.

## Exit codes
0 no findings, 1 findings, 2 could not run (bad arguments, Playwright missing, start URL not loadable).

## What it cannot do
It finds broken, not wrong: it does not know what a button should do. No taste, no real phone keyboard or microphone. Dead clicks are guesses.

## Privacy
Screenshots stay on this machine in `--out`; nothing is uploaded.
