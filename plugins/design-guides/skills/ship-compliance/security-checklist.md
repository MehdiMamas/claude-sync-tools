# Security before publish: living checklist

Consulted when something is published. It is not an audit of the owner's apps: never scan them because a tip arrived. The base is OWASP: [ASVS 5.0.0](https://asvs.owasp.org/) (CC BY-SA 4.0) and the [Cheat Sheet Series](https://cheatsheetseries.owasp.org/IndexTopTen.html); this list holds only extra one-liners from tips the owner sends.

Tags: `[app]` fix in our code; `[host]` framework, server or CDN level: confirm it is patched or configured, nothing to change in app code. Skip items that do not apply to the stack in scope.

## Items
- Authentication
  - [app] Long usernames/passwords (bcrypt cuts at 72 bytes): pre-hash (SHA-256 then base64) or use argon2id; cap input length.
  - [app] 2FA code replay: make each code single-use and rate-limit attempts.
  - [app] nOAuth email spoof: link accounts by the provider's immutable user id, never by email.
  - [app] SAML signature bypass: use a maintained SAML library, validate the signature on the assertion you actually read.
  - [app] JWT alg confusion: pin the accepted algorithm and key; reject `none`.
  - [app] Timing attacks on secret compare: use a constant-time compare (`crypto.timingSafeEqual`).
  - [app] Predictable tokens (`Math.random`): use a CSPRNG (`crypto.randomBytes`, `crypto.randomUUID`).
- Input and parsing
  - [app] ReDoS: no nested or ambiguous quantifiers on user input; use a linear-time engine or a length cap.
  - [app] Prototype pollution: reject `__proto__`, `constructor`, `prototype` keys in merges; use `Object.create(null)` or Maps.
  - [app] Server-side template injection: never build a template from user input; pass data as variables.
  - [app] XXE: disable DTDs and external entities in the XML parser.
  - [app] Unicode lookalikes: normalise (NFKC) and compare case-folded before uniqueness checks on names and emails.
  - [app] GraphQL alias/batch abuse: limit depth, alias count and query cost; disable introspection in production.
  - [app] Padding oracle: use authenticated encryption (AES-GCM, ChaCha20-Poly1305), return one generic error.
- Network and access
  - [app] Spoofed client IP (`X-Forwarded-For`): trust the header only from your own proxy and take the right-most trusted hop.
  - [app] WebSocket hijack: check `Origin` on the upgrade and authenticate the socket itself.
  - [app] DB views bypassing row-level security (Supabase): create views with `security_invoker = true`.
  - [host] HTTP/2 Rapid Reset: confirm the server or CDN is patched or caps stream resets.
  - [host] Request smuggling: front proxy and origin must agree on message framing; reject ambiguous `Content-Length`/`Transfer-Encoding`.
  - [host] Cache poisoning: key the cache on every header that changes the response; do not reflect unkeyed headers.

Origin of the first 20 items: a reel, "20 (pen-test level) ways a stranger hacks your vibecoded app", sent 2026-11-14 (claude-sync-data#1943).

## Intake
A tip sent "to keep in mind" (text or screenshot) goes into this list at once: one line, the fix, a source link when there is one; skip it when already listed (add the new source to the existing line). Store text only, no images. A tip already covered by an ASVS item gets a one-line pointer to it, not a copy. A tip you cannot verify or with no known fix is added as `[unverified]` or `fix: open` and the owner is told. Re-read the file before writing so a parallel add is not overwritten. It is never an audit task. Rule: `docs/rules/ship-security-checklist.md`.
