---
name: web-design-review
description: Review UI code against Vercel's Web Interface Guidelines (accessibility, focus, forms, motion, layout). Use when asked to review or audit a UI, check accessibility, or check a site against best practices.
---

# Web design review

1. Fetch the current guidelines with WebFetch: https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md
2. Read the UI files in scope (the files named, or the changed ones from `git diff --name-only`).
3. Check each file against every rule in the guidelines.
4. Report each problem as `file:line: rule: what to change`, grouped by file, most serious first. Report only real problems; say "no problems found" when none.
5. Fix only when the user asked for fixes.

Source: Vercel Web Interface Guidelines (github.com/vercel-labs/web-interface-guidelines), fetched at run time, not copied here.
