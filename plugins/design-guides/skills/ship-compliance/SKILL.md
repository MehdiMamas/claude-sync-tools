---
name: ship-compliance
description: Legal, privacy and accessibility checks for an app, page, service, email or subscription before it ships (privacy policy, terms, cookie consent, trackers, unsubscribe, data rights, dark patterns, accessibility, licences, AI labels, refunds, auto-renewal) and the security checklist before publish. Use when building, launching, publishing or shipping a user-facing product, adding sign-up, payments, analytics, marketing email or AI output, or when asked to check an app for legal trouble.
---

# Ship compliance

**This is not legal advice.** It catches common problems in code and writes the legal pages the product ships with. Say this once in your report, with one plain line advising the owner to have a lawyer review the pages as well (most of all for payments, health data, children or many users).

## 1. Load the maintained guides (live, never copied)

Fetch each one with WebFetch and apply it to the UI in scope:
- https://raw.githubusercontent.com/addyosmani/web-quality-skills/main/skills/accessibility/SKILL.md (accessibility skill, MIT)
- https://raw.githubusercontent.com/a11yproject/a11yproject.com/main/src/_data/checklists.json (the A11Y Project checklist, each item with its WCAG reference)

If a fetch fails, say so and check contrast (WCAG AA 4.5:1 text, 3:1 large text and UI), alt text, keyboard navigation and visible focus yourself.

## A. Check and fix in code (defaults, every product)

Accessibility
- Colour contrast, alt text on meaningful images (`alt=""` on decorative ones), full keyboard navigation with visible focus, and labelled form fields.

Consent and tracking
- Load no analytics, ads or tracking scripts or pixels until the user consents. Use a maintained consent library ([orestbida/cookieconsent](https://github.com/orestbida/cookieconsent), MIT) rather than a home-made banner. Its "Reject" option is as easy to use as "Accept".
- Audit every third-party SDK, analytics and tracker in the code and the built page. List each one with what it collects. For a deployed site, [Blacklight](https://github.com/the-markup/blacklight-collector) can scan it.
- Make marketing consent a separate checkbox, unticked by default and apart from the terms checkbox.

Data
- Collect only the fields the feature needs. Drop the rest from forms, logs and analytics.
- Set data retention limits: delete or anonymise old records (a scheduled job), and write the periods down for the privacy policy.
- Add data access and deletion requests: an export of the user's data and a delete-account path that really deletes, or a documented request route.
- Never use user data to train AI models without a separate opt-in. Check AI vendor settings, such as API data-retention or training opt-outs.

Sign-up and terms
- Add a checkbox to accept the terms and privacy policy, unticked by default and linking both.
- Record each acceptance with user, document version, timestamp and IP or device, so it can be shown later.

Honest UI (no dark patterns: see [deceptive.design/types](https://www.deceptive.design/types))
- No fake countdown timers or fake scarcity, no fake or unverifiable reviews or testimonials, and no unsupported claims ("#1", "bank-grade", "SOC 2" without a report, uptime numbers you do not measure).
- No hidden fees: show the full price, taxes and fees before checkout.
- No confirm-shaming, pre-ticked boxes, sneaking items into the basket, or a roach motel.

Subscriptions
- Disclose auto-renewal (price, period, renewal date) before purchase and in the confirmation.
- Make cancelling as easy as signing up: online, in the same place, with no call or chat required. The US FTC click-to-cancel rule was vacated in July 2025, but ROSCA and state auto-renewal laws still apply.

Email
- Every marketing email has a working unsubscribe link and a one-click `List-Unsubscribe` header ([RFC 8058](https://www.rfc-editor.org/rfc/rfc8058.txt)), honoured at once. Transactional email stays separate.

AI content
- Label AI-generated content (text, images, audio, chatbots) where users see it. EU AI Act Art. 50 transparency duties apply from 2026-08-02.

Licences and assets
- Check open-source licence obligations: run `npx license-checker-rseidelsohn --summary` (npm) or the stack's equivalent. Flag GPL/AGPL in closed code, and ship the required notices.
- Verify the licence of every image, font and icon, and keep a source list. Self-hosted fonts must allow web embedding.
- Use no customer or partner logos without written permission; flag each one for the user to confirm.

Contact
- Show business contact details (legal name, email, postal address where required) in the footer or an About or Imprint page.

## B. Only when relevant (ask or check, never add by default)

- **Children:** if under-13s (US COPPA) or under-16s (EU, varies by country) may use it, verifiable parental consent comes before any collection. Otherwise state an age limit and gate it.
- **Payments and refunds:** a refund policy and payment-provider terms. Card data goes through the provider (Stripe and others), never your server.
- **Data processing agreements:** a DPA with each processor that touches personal data (hosting, email, analytics, AI APIs). Most offer a standard one to accept.
- **Sub-processors list:** publish one when selling to businesses, or when the privacy policy or GDPR customers need it.
- **DMCA:** register a designated agent with the US Copyright Office if users can upload content.
- **SOC 2 or other certifications:** claim one only with a current report. Otherwise remove the claim.
- **Uptime commitments:** state an SLA only if you measure it and can pay its credits. Otherwise say "best effort".

## C. Legal pages (Claude writes them; they ship with the product)

- Privacy policy (built from the data audit in A: what, why, retention, processors, rights, contact).
- Terms of service.
- Refund policy.
- Cookie policy (often part of the privacy policy).

Write each one as a finished, public page linked from the footer and the sign-up form, with an effective date and version (the version the acceptance record in A stores). No "draft" banner or placeholder text. Fill it with facts from the code (the actual trackers, fields, processors and retention), never boilerplate claims; ask the owner only for facts the code cannot show (legal name, address, refund terms). Advise a lawyer's review in the report, not on the page.

## D. Security before publish

Read `security-checklist.md` (this folder; if it is missing, say so and use OWASP ASVS directly; OWASP ASVS is its base) and check each item that fits the stack in scope. Report `file:line: item: fix`; `[host]` items as "confirm the host/CDN is patched". Never scan the owner's other apps for it.

## Output

When reviewing, report each item as `file:line: rule: what to change`, grouped A, B, C, D, most serious first, and say "no problems found" when there are none. When building, apply section A without being asked, list which B items apply and why, and list the C pages written and where they are linked.

Sources (fetched 2026-11-05): addyosmani/web-quality-skills, the A11Y Project, orestbida/cookieconsent, deceptive.design, RFC 8058, and for click-to-cancel and AI Act dates the law-firm summaries linked in claude-sync-data#1154. The checklist comes from the user's 35-item list (#1154).
