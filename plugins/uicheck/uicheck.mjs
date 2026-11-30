// uicheck <url>: opens a page at phone and desktop size in Chromium, reports five kinds of finding with screenshots.
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_SKIP = /delete|remove|pay|buy|send|sign ?out|log ?out|logout|unsubscribe/i;
const RULES = ['console-error', 'request-failed', 'overflow', 'dead-click', 'dead-link'];
const PHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: PHONE_UA },
  desktop: { viewport: { width: 1280, height: 800 } },
};
const CANDIDATES = 'button, [role=button], summary, [onclick], a:not([href]), a[href="#"], a[href^="javascript:"]';

// ---------- pure helpers ----------
export function parseCli(argv) {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      max: { type: 'string', default: '1' }, out: { type: 'string', default: '.uicheck' },
      json: { type: 'boolean', default: false }, click: { type: 'boolean', default: false },
      'no-click': { type: 'boolean', default: false }, off: { type: 'string', default: '' },
      'storage-state': { type: 'string' }, skip: { type: 'string' }, install: { type: 'boolean', default: false },
    },
  });
  if (!values.install && !positionals[0]) throw new Error('missing URL. Usage: uicheck <url> [--max N] [--out DIR] [--json] [--click] [--no-click] [--off rule,rule] [--storage-state FILE] [--skip REGEX]');
  const max = Number.parseInt(values.max, 10);
  if (!(max >= 1)) throw new Error('--max must be a number of 1 or more');
  return {
    url: positionals[0], max, out: values.out, json: values.json, click: values.click, noClick: values['no-click'],
    off: values.off.split(',').map((s) => s.trim()).filter(Boolean), storageState: values['storage-state'],
    skip: values.skip ? new RegExp(values.skip, 'i') : DEFAULT_SKIP, install: values.install,
  };
}
export function isLocalHost(h) {
  h = String(h).toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h.endsWith('.localhost');
}
export function shouldClick(opts, url) {
  if (opts.noClick) return false;
  return Boolean(opts.click) || isLocalHost(new URL(url).hostname);
}
export function slug(url) {
  const p = new URL(url).pathname.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return p || 'index';
}
export function formatFinding(f) {
  return `${f.page}  ${f.size}  ${f.rule}${f.sure ? '' : ' (maybe)'}  ${f.element}  ${f.message}  -> ${f.shot}`;
}
export function sameOrigin(a, b) {
  try { return new URL(a).origin === new URL(b).origin; } catch { return false; }
}
export function dedupe(findings) {
  const failed = new Set(findings.filter((f) => f.rule === 'request-failed').map((f) => `${f.page}|${f.size}`));
  const seen = new Set();
  return findings.filter((f) => {
    if (f.rule === 'console-error' && f.message.startsWith('Failed to load resource') && failed.has(`${f.page}|${f.size}`)) return false;
    const key = [f.page, f.size, f.rule, f.element, f.message].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ---------- Playwright loading ----------
const cacheDir = () => process.env.UICHECK_HOME || path.join(os.homedir(), '.cache', 'uicheck');
function loadPlaywright() {
  try { return createRequire(path.join(cacheDir(), 'package.json'))('playwright'); } catch { return null; }
}
function install() {
  const dir = cacheDir();
  fs.mkdirSync(dir, { recursive: true });
  const pkg = path.join(dir, 'package.json');
  if (!fs.existsSync(pkg)) fs.writeFileSync(pkg, '{"private":true}\n');
  const bin = path.join(dir, 'node_modules', '.bin', process.platform === 'win32' ? 'playwright.cmd' : 'playwright');
  const run = (cmd) => spawnSync(cmd, { shell: true, stdio: 'inherit' }).status === 0;
  if (run(`npm install --prefix "${dir}" --no-audit --no-fund playwright@1.65.1`) && run(`"${bin}" install chromium`)) {
    console.log('uicheck installed');
    return 0;
  }
  console.error('uicheck: install failed');
  return 2;
}

// ---------- in-page helpers (run in the browser) ----------
const INIT = () => {
  window.__uicheckDesc = (el) => {
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '';
    const text = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : cls ? '.' + cls : '') + (text ? ` "${text}"` : '');
  };
};

const findOverflow = () => {
  const out = []; let n = 0;
  const visible = (el) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const mark = (el, message) => { el.setAttribute('data-uicheck-id', ++n); out.push({ id: n, element: window.__uicheckDesc(el), message }); };
  const W = document.documentElement.clientWidth; // not innerWidth: mobile emulation widens it to fit content
  if (document.documentElement.scrollWidth > W + 1) {
    const clipped = (el) => { for (let p = el.parentElement; p; p = p.parentElement) if (['hidden', 'clip', 'auto', 'scroll'].includes(getComputedStyle(p).overflowX)) return true; return false; };
    const bad = [...document.body.querySelectorAll('*')].filter((el) => visible(el) && el.getBoundingClientRect().right > W + 1 && !clipped(el));
    bad.filter((el) => !bad.some((o) => o !== el && o.contains(el))).slice(0, 5)
      .forEach((el) => mark(el, `wider than the screen by ${Math.round(el.getBoundingClientRect().right - W)}px`));
  }
  const cut = [...document.body.querySelectorAll('*')].filter((el) => {
    if (![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) return false;
    if (!visible(el)) return false;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (r.width <= 2 || r.height <= 2) return false;
    const clip = ['hidden', 'clip'];
    if (!clip.includes(s.overflowX) && !clip.includes(s.overflowY)) return false;
    if (s.textOverflow === 'ellipsis') return false;
    const lc = s.getPropertyValue('-webkit-line-clamp'); if (lc && lc !== 'none') return false;
    return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
  });
  cut.slice(0, 5).forEach((el) => mark(el, 'text cut off'));
  return out;
};

const findCandidates = ([sel, skipSrc]) => {
  const skip = new RegExp(skipSrc, 'i');
  const off = '[disabled],[aria-disabled=true],[aria-selected=true],[aria-pressed=true],[aria-current],[data-uicheck=skip]';
  const list = [...document.querySelectorAll(sel)].filter((el) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (r.width <= 0 || r.height <= 0 || s.visibility === 'hidden' || s.display === 'none') return false;
    if (el.matches(off)) return false;
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (el.closest('form') && ((el.tagName === 'BUTTON' && (!type || type === 'submit')) || (el.tagName === 'INPUT' && type === 'submit'))) return false;
    return !skip.test(`${el.innerText || ''} ${el.getAttribute('aria-label') || ''}`);
  }).slice(0, 10);
  list.forEach((el, i) => el.setAttribute('data-uicheck-c', i));
  return list.map((el) => window.__uicheckDesc(el));
};

const findLinks = (skipSrc) => {
  const skip = new RegExp(skipSrc, 'i');
  return [...document.querySelectorAll('a[href]')].map((a, i) => {
    a.setAttribute('data-uicheck-l', i);
    const raw = a.getAttribute('href');
    let missing = false;
    if (raw.startsWith('#') && raw.length > 1) {
      let id = raw.slice(1); try { id = decodeURIComponent(id); } catch { /* keep raw */ }
      missing = !document.getElementById(id) && !document.getElementsByName(id).length;
    }
    return { i, raw, href: a.href, missing, skipped: skip.test(raw), desc: window.__uicheckDesc(a) };
  });
};

// ---------- the run ----------
async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
}
async function load(page, url) {
  const res = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
  await settle(page);
  return res;
}
async function shoot(page, sel, file, fallback) {
  try {
    const loc = page.locator(sel).first();
    await loc.scrollIntoViewIfNeeded({ timeout: 2000 });
    const prev = await loc.evaluate((el) => { const p = [el.style.outline, el.style.outlineOffset]; el.style.outline = '3px solid red'; el.style.outlineOffset = '2px'; return p; });
    await page.screenshot({ path: file });
    await loc.evaluate((el, p) => { el.style.outline = p[0]; el.style.outlineOffset = p[1]; }, prev).catch(() => {});
    return file;
  } catch { return fallback; }
}

async function checkPage(ctx, url, size, o, state) {
  const page = await ctx.newPage();
  const pagePath = new URL(url).pathname + new URL(url).search;
  const base = path.join(o.out, `${slug(url)}-${size}`);
  const pageShot = `${base}.png`;
  const found = [];
  const counts = {};
  const add = async (rule, element, message, sure, sel) => {
    if (o.off.includes(rule)) return;
    const n = (counts[rule] = (counts[rule] || 0) + 1);
    const shot = sel ? await shoot(page, sel, `${base}-${rule}-${n}.png`, pageShot) : pageShot;
    found.push({ page: pagePath, size, rule, element, message, sure, shot });
  };

  let collecting = true;
  const events = [];
  page.on('console', (m) => collecting && m.type() === 'error' && events.push(['console-error', '', m.text()]));
  page.on('pageerror', (e) => collecting && events.push(['console-error', '', e.message]));
  page.on('requestfailed', (r) => {
    if (collecting && sameOrigin(r.url(), url)) events.push(['request-failed', new URL(r.url()).pathname, r.failure()?.errorText || 'request failed']);
  });
  page.on('response', (r) => {
    if (!collecting || r.status() < 400 || !sameOrigin(r.url(), url)) return;
    if (r.request().isNavigationRequest() && r.url() === state.start) return;
    events.push(['request-failed', new URL(r.url()).pathname, `answers ${r.status()}`]);
  });

  try {
    let res;
    try { res = await load(page, url); } catch (e) {
      if (url === state.start) throw new Error(`could not load ${url}: ${e.message.split('\n')[0]}`);
      found.push({ page: pagePath, size, rule: 'request-failed', element: pagePath, message: 'page did not load', sure: true, shot: pageShot });
      return { found, links: [] };
    }
    if (url === state.start && res && res.status() >= 400) throw new Error(`start URL answers ${res.status()}`);
    collecting = false;
    await page.screenshot({ path: pageShot, fullPage: true });
    for (const [rule, element, message] of events) await add(rule, element, message, true);

    if (!o.off.includes('overflow')) {
      for (const f of await page.evaluate(findOverflow)) await add('overflow', f.element, f.message, true, `[data-uicheck-id="${f.id}"]`);
    }
    const links = o.max > 1 && size === 'phone'
      ? await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.href)) : [];

    if (size === 'desktop' && !o.off.includes('dead-link')) {
      const missing = [];
      for (const l of await page.evaluate(findLinks, o.skip.source)) {
        if (l.missing) { missing.push(l); continue; }
        if (l.skipped || l.raw.startsWith('#') || !/^https?:/.test(l.href) || !sameOrigin(l.href, url)) continue;
        const target = l.href.split('#')[0];
        if (state.checked.has(target)) continue;
        state.checked.add(target);
        let status;
        try {
          let r = await ctx.request.head(target, { timeout: 10000, maxRedirects: 5 });
          if (r.status() === 405 || r.status() === 501) r = await ctx.request.get(target, { timeout: 10000, maxRedirects: 5 });
          status = r.status() >= 400 ? String(r.status()) : null;
        } catch { status = 'no answer'; }
        if (status) await add('dead-link', l.desc, `answers ${status}`, true, `[data-uicheck-l="${l.i}"]`);
      }
      // A missing #target is fine when the app routes by hash: setting the hash then changes the page. Tested last, since it may.
      const tried = new Set();
      for (const l of missing) {
        if (tried.has(l.raw)) continue;
        tried.add(l.raw);
        const routed = await page.evaluate(async (h) => {
          let m = false;
          const ob = new MutationObserver(() => { m = true; });
          ob.observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
          location.hash = h;
          await new Promise((r) => setTimeout(r, 500));
          ob.disconnect();
          return m;
        }, l.raw).catch(() => false);
        if (routed) break; // a hash router: the other #links are routes too
        await add('dead-link', l.desc, `${l.raw} target missing`, true, `[data-uicheck-l="${l.i}"]`);
      }
    }

    if (o.clicks && !o.off.includes('dead-click')) await clickPass(page, url, add, o);
    return { found, links };
  } finally {
    await page.close().catch(() => {});
  }
}

async function clickPass(page, url, add, o) {
  const covering = new Set();
  const count = (await page.evaluate(findCandidates, [CANDIDATES, o.skip.source])).length;
  for (let i = 0; i < count; i++) {
    await load(page, url);
    const descs = await page.evaluate(findCandidates, [CANDIDATES, o.skip.source]);
    if (!descs[i]) break;
    const sel = `[data-uicheck-c="${i}"]`;
    const loc = page.locator(sel);
    try { await loc.click({ trial: true, timeout: 2000 }); } catch (e) {
      const m = String(e.message);
      if (/intercepts pointer events|receives pointer events/.test(m)) {
        const by = (m.match(/(<\w[^>]*>)[^\n]*(?:intercepts|receives) pointer events/) || [])[1] || 'another element';
        if (!covering.has(by)) { covering.add(by); await add('dead-click', descs[i], `covered by ${by.slice(0, 80)}`, true, sel); }
      }
      continue;
    }
    let changed = false;
    const flag = () => { changed = true; };
    const onDialog = (d) => { changed = true; d.dismiss().catch(() => {}); };
    const onNav = (f) => { if (f === page.mainFrame()) changed = true; };
    page.on('request', flag); page.on('dialog', onDialog); page.on('popup', flag); page.on('download', flag);
    page.on('filechooser', flag); page.on('framenavigated', onNav);
    try {
      await loc.evaluate((el) => {
        window.__uicheckChanged = false;
        new MutationObserver(() => { window.__uicheckChanged = true; }).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
        window.__uicheck0 = { x: scrollX, y: scrollY, href: location.href, active: document.activeElement };
      });
      await loc.click({ timeout: 2000 });
      await page.waitForTimeout(1000);
      const st = await page.evaluate((s) => {
        const el = document.querySelector(s), a = document.activeElement, b = window.__uicheck0;
        return window.__uicheckChanged || scrollX !== b.x || scrollY !== b.y || location.href !== b.href
          || Boolean(a && a !== document.body && a !== el && a !== b.active);
      }, sel).catch(() => true);
      if (!changed && !st) await add('dead-click', descs[i], 'click did nothing', false, sel);
    } catch { /* click failed or page went away: not a finding */ } finally {
      page.off('request', flag); page.off('dialog', onDialog); page.off('popup', flag); page.off('download', flag);
      page.off('filechooser', flag); page.off('framenavigated', onNav);
    }
  }
}

async function main(argv) {
  let o;
  try { o = parseCli(argv); } catch (e) { console.error(`uicheck: ${e.message}`); return 2; }
  if (o.install) return install();
  const log = o.json ? console.error : console.log;
  const pw = loadPlaywright();
  if (!pw) { console.error('uicheck: Playwright is not installed. Run: uicheck --install'); return 2; }
  let start;
  try { start = new URL(o.url); if (!/^https?:$/.test(start.protocol)) throw new Error('not http'); } catch { console.error(`uicheck: bad URL ${o.url}`); return 2; }
  for (const r of o.off) if (!RULES.includes(r)) { console.error(`uicheck: unknown rule ${r}`); return 2; }
  o.clicks = shouldClick(o, start.href);
  if (!o.clicks && !o.noClick && !o.off.includes('dead-click')) log(`note: click pass skipped on ${start.hostname} (use --click on a throwaway copy)`);
  fs.mkdirSync(o.out, { recursive: true });
  fs.writeFileSync(path.join(o.out, '.gitignore'), '*\n');

  const state = { start: start.href, checked: new Set() };
  const norm = (u) => { const x = new URL(u); x.hash = ''; return x.href; };
  const queue = [norm(start.href)], seen = new Set(queue), pages = [];
  const findings = [];
  let browser;
  try {
    browser = await pw.chromium.launch();
    const ctxs = {};
    for (const [name, opts] of Object.entries(SIZES)) {
      ctxs[name] = await browser.newContext({ ...opts, ...(o.storageState ? { storageState: o.storageState } : {}) });
      await ctxs[name].addInitScript(INIT);
    }
    while (queue.length && pages.length < o.max) {
      const url = queue.shift();
      pages.push(url);
      for (const size of Object.keys(SIZES)) {
        const { found, links } = await checkPage(ctxs[size], url, size, o, state);
        findings.push(...found);
        for (const l of links) {
          let n; try { n = norm(l); } catch { continue; }
          if (/^https?:/.test(n) && sameOrigin(n, start.href) && !o.skip.test(n) && !seen.has(n)) { seen.add(n); queue.push(n); }
        }
      }
    }
    if (queue.length) log(`stopped at ${pages.length} pages`);
  } catch (e) {
    console.error(`uicheck: ${e.message}`);
    return 2;
  } finally {
    await browser?.close().catch(() => {});
  }

  const all = dedupe(findings);
  const maybe = all.filter((f) => !f.sure).length;
  if (o.json) {
    console.log(JSON.stringify({ url: start.href, pages: pages.map((p) => new URL(p).pathname), findings: all, out: o.out }, null, 2));
  } else {
    all.forEach((f) => console.log(formatFinding(f)));
    console.log(all.length
      ? `uicheck: ${all.length} findings (${maybe} maybe) on ${pages.length} pages, screenshots in ${o.out}`
      : `uicheck: clean on ${pages.length} pages, screenshots in ${o.out}`);
  }
  return all.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; });
}
