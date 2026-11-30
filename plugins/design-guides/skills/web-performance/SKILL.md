---
name: web-performance
description: Web performance practices for apps, pages and their backends (load speed, Core Web Vitals, images, fonts, caching, code splitting, re-renders, lists, API calls, database queries, background jobs). Use when building, planning or reviewing a web app, page, API or backend, or when asked to make something faster, fix slow loading or run a performance audit.
---

# Web performance

Apply these when you build or review web UI or a backend. Measure first, then fix the biggest cost. Least cost comes first: never add a paid service or extra infrastructure as a default.

## 1. Load the maintained guides (live, never copied)

Fetch each one with WebFetch and follow it:
- https://raw.githubusercontent.com/addyosmani/web-quality-skills/main/skills/performance/SKILL.md covers images (WebP/AVIF, lazy-loading below the screen), fonts (self-host, few weights), code splitting by page, third-party scripts loaded after the page, compression (Brotli/Gzip), browser caching for static files, and timeouts.
- https://raw.githubusercontent.com/addyosmani/web-quality-skills/main/skills/core-web-vitals/SKILL.md covers LCP, INP and CLS, server or build-time rendering, real-user measurement, and slow devices.
- Fetch this one only when the project uses React or Next.js: https://raw.githubusercontent.com/vercel-labs/agent-skills/main/skills/react-best-practices/SKILL.md covers request dedupe, parallel requests, streaming and re-renders.

If a fetch fails, say so and use the checklist below on its own.

## 2. What the guides miss (check each one)

UI:
- Show skeleton loading screens shaped like the content, never a blank page or a lone spinner.
- Update the UI before the server responds (optimistic UI), and roll back with a visible error if the request fails.
- Stream AI responses token by token. Never wait for the full answer.
- Debounce search and autocomplete inputs (about 200 to 300 ms), and cancel stale requests (AbortController).
- Prevent duplicate API calls: dedupe in-flight requests and disable a submit button while it is pending.
- Virtualize long lists (hundreds of rows or more), and paginate API results (cursor-based for feeds).
- Prevent unnecessary re-renders: stable props, memoize only where a profile shows a cost, keep state close to where it is used.
- Remove unused dependencies, and check bundle size before adding a new one.

Backend and database:
- Run independent requests in parallel (`Promise.all` or the language's equivalent), never one after another.
- Set a timeout on every external API call, and retry with backoff only on idempotent calls.
- Fix N+1 queries: batch them, use a join, or use the ORM's include/preload.
- Select only the columns you need. Never `SELECT *` on hot paths.
- Add indexes for the common filters and sorts, and check them with `EXPLAIN`.
- Use database connection pooling, which is required on serverless (use the host's pooler).
- Move slow tasks (email, image processing, AI batches, exports) to a background job queue. Start with what the stack already has (a DB-backed queue, the host's queue or cron) before adding a service.
- Place the app servers in the same region as the database.

Testing:
- Test on a slow phone and network: DevTools CPU 4x slowdown plus a "Slow 4G" profile, and Lighthouse mobile.

## 3. Apply only when a measured need exists (never defaults)

These add cost or moving parts. Propose one only with the number that justifies it (for example p95 latency, cache hit rate or traffic), and its monthly cost:
- A Redis or other cache service. First try HTTP caching, an in-process cache, or the host's free KV.
- A CDN beyond what the host gives for free. Most static hosts (Cloudflare Pages, Netlify, GitHub Pages) already serve files through one.
- Load-balancing traffic across several app instances. One instance is fine until it is not.
- OpenTelemetry tracing. Start with timing logs on slow routes, and add it when requests cross several services.
- A paid real-user monitoring tool. Start with the free `web-vitals` library, or the host's free analytics.

## Output

When reviewing, report each problem as `file:line: practice: what to change`, most costly first, and say "no problems found" when there are none. When building, apply the practices without being asked and name in the PR any section-3 item you added and why.

Sources: addyosmani/web-quality-skills (MIT) and vercel-labs/agent-skills, fetched at run time. The checklist comes from the user's list of 31 practices (claude-sync-data#1151).
