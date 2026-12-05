# Rebuild from spec: the method

Runs only when the user asks for a rebuild ("rebuild this"). The goal: a new codebase that keeps every good thing the old one does, drops its faults, and is built by someone who has never seen the old code.

## 1. Four roles and one wall

| Role | Reads | Writes | Never |
|---|---|---|---|
| Extractor | old code, running old system | spec (canvas), requirement list, inventory | touches the new repo |
| Test-writer | spec, requirement list, old system as a black box | the checks, recorded from the old system | passes old code to the builder |
| Builder | this step's pack only | the new code, in a new empty repo | reads the old tree, its git history, the inventory, held-back checks |
| Monitor | everything | nothing in either tree | answers a builder question itself |

- The new repo starts empty: no copied folder, no shared git history, no old branch as a remote.
- The builder gets one pack per build step: that step's requirements, their spec frames and their checks. Nothing else.
- A builder question (missing, contradicting or impossible requirement) goes to the monitor, who passes it to the extractor. The answer is added to the spec and the requirement list, then the builder is told to read the spec again. The rest of the build continues meanwhile.
- The monitor screens every message to the builder (briefs, summaries, review notes) for old code: quoted lines, file paths, identifiers that exist only in the old tree. Briefs are written from the spec only. A reviewer who has read old code never quotes it to the builder.
- The builder may read old code only after the final score is in.

## 2. Spec pinned to one commit

The spec, requirement list and inventory are taken from one commit of the old system, written in the trace file. Later commits on the old side come in as a delta pass (inventory diff, new requirements, new checks), never by re-reading "the latest".

## 3. Inventory (extractor's side only)

A mechanical list, made by listing, never by summarising, of every:

route · data collection, table or rule · screen · control (button, handler, shortcut) · timed job · setting (names only, never values of secrets) · permission · signing or store setting · script · CI job · user-facing text (message, error).

- Each line maps to at least one requirement, or is a named drop with its reason. Pass mark: 100 %.
- A "seen on screen" pass adds what no listing finds: the extractor walks every screen of the running old system (each state, each error, keyboard only once) and writes one line of kind `seen` per behaviour that has no file, route or setting of its own (a bar that appears, a browser alert, an error screen, focus kept inside a dialog, one toast at a time).
- A second count comes from the running app (routes hit, screens reached, controls found) and from a second extractor; lines only one count has are settled before the build starts.
- Every drop is listed for the user before the switch. Behaviour nobody can explain is kept by default and put to the user once.

## 4. Requirement list

Numbered `R<n>`, each: given / when / then, its class, its spec frame, its owning build step, its check.

- Traceability: every inventory line has a requirement or a named drop, every requirement has a step and a check, every step has at least one requirement. A requirement no inventory line points at is allowed (the monitor may add one).
- Each check must fail on an empty build (run it once against the empty repo and record that). A check that passes on nothing proves nothing.
- The monitor reads each check against its requirement: does it test the "then", or only that something rendered?
- `scripts/rebuild-trace.mjs <trace.json>` fails when any of this is missing. Run it before the first build step and after every spec change. It proves the links exist, not that they are true: the empty-build run and the frame behind each requirement are checked by the monitor.

## 5. Fixed classes (the parts no screen shows)

Each has its own build step with requirements, or a written "none" with a reason. Absent is a failure.

signing and store identity · permissions · runtime configuration · security (including sign-in revocation) · spending limits · seeds and test data · scripts and CI · release and rollback · logging · migration (with a dry run on a copy of real data).

## 6. Parity scoring

- Characterization checks are recorded from the old system as a black box (inputs in, outputs and writes out), with a fixed clock and fixed ids in the recording harness so two runs match.
- They run after every build step. Parity rate = passed / total for the steps built so far; a step is done at 100 % of its own checks.
- 3 in 10 checks per class are held back: picked by the main session, never shown to the builder, run only at step end and at the final score.
- Known bugs of the old system go on a "fix on purpose" list with the wanted behaviour; their recorded checks are replaced, not copied.
- Timed jobs are checked with a moved clock. Concurrency checks (two writers, retry after a lost reply, offline then online) are written on purpose; a recording will not contain them.
- Screens are compared by pixels per step against the spec frames.
- Not provable by this method, and listed as such: behaviour under load and behaviour over weeks.
- No tests and no running copy of the old system: parity is weaker; say so on the issue and lean on the inventory and the second extractor.

## 7. Scorecard, frozen before the build

Measured on the old system first, with a target per build step: size (source lines without tests), share of tests that run on real emulators or services, known defects, start-up time, cost-relevant reads and writes, and the list of things that are hard to change.

"Easy to extend" is measured, not judged: one feature is held out of the spec and given to a fresh builder at the end; the tokens and lines it takes are the score.

Each phase has a token budget written before it starts. A phase that passes it stops and is reported; it is not quietly extended.

## 8. Done

All of: trace script passes; parity 100 % including held-back checks (minus the fix-on-purpose list); scorecard targets met or each miss listed; and the real thing works:

- the release build is signed with the right identity, installs and starts with real options (no placeholders);
- permission prompts appear and push arrives on a real device or emulator image;
- one real call per third-party service that the tests fake, made on a test project;
- every drop and every "not provable" item is listed for the user before the switch.

The trace script covers sections 2 to 5 only. The second count, the held-back checks, the fix-on-purpose list, the frozen scorecard, the held-out feature and the token budgets are checked by the monitor and written on the issue.

A rebuild that is stopped part-way is counted from the requirement list: done, in progress, not started, by requirement number.

## What the 40-question exam did that this method does not
The method replaces the rebuild exam (claude-sync#224). Kept, in another form: coverage of every part the product ships (inventory kinds and fixed classes), a check per fact (requirement checks), a frozen commit. Dropped, each with its reason:
- **A fresh reader answers questions from the canvas alone.** Dropped as the readiness gate: it sampled 40 facts and passed canvases that missed whole behaviours. Kept as a small check, not a gate: before the build, a helper with no code access answers five "how do I..." task questions from the canvas; a miss is fixed on the frame it belongs to.
- **Sweep of closed sources (issues, PRs, CONTRIBUTING, NOTICE) into the canvas.** Dropped: the extractor reads the old system itself; a behaviour that lives only in an issue is not in the product.
- **Appendix of literal values generated from the repo.** Dropped: each value is now a requirement with its own check.
- **Scope contract and in/out-of-scope rulings per question.** Dropped: the inventory is the scope; what is left out is a named drop with its reason.
- **Question classes for database cost at production size and for deploy and hosting.** Not fixed classes here. Cost belongs to `spend`, shipping to `release`; a query-cost or hosting fact with no line in the inventory is not checked by this method.
- **Taker-miss rate (findability).** Dropped with the taker.
- **Grading full, partial, miss with a miss report per gap, and the "key vs canvas disagree" check.** Dropped with the question set and its key: a requirement check passes or fails, and a failing check names its requirement.
- **Pass rule (zero wrong facts, zero decision gaps; small missing values listed as the residual).** Replaced by the done rule above: trace script passes and parity is 100 %. There is no residual list; a value that matters is a requirement.
- **At most 3 fix rounds, then the advisor; fix by sweeping the thin area; pass a new set from a new writer.** Dropped: there is no question set to re-ask. A parity miss is fixed against its requirement and the held-back checks stand in for the new set. No round limit is set by this method.
- **Keep every set and grade, rerun on each later version.** Replaced: the requirement checks are kept and rerun on every step.
- **Taker gets the full canvas text; every "NOT IN CANVAS" is grep-checked.** Dropped with the taker.
- **Canvas snapshot frozen with the commit.** Kept: the spec is pinned to one commit (section 2), which holds the canvas.
- **Question classes for past bugs, user-facing messages and edge cases.** No class of their own: a message is an inventory line of kind `text`; a past bug or an edge case is a `behaviour` requirement when the extractor finds it in the old system, and is otherwise not covered. Migration stays, as the fixed class `migration`.

## Trace file

One JSON file beside the canvas (`rebuild/trace.json`). The script reads only this.

```json
{
  "spec": { "commit": "<sha of the old system>" },
  "steps": [{ "id": "S1", "title": "Ride requests" }],
  "requirements": [{ "id": "R1", "class": "behaviour", "given": "...", "when": "...", "then": "...", "frame": "v1-flow-request", "step": "S1", "check": "test/rides.test.js#creates a ride", "failsOnEmpty": true }],
  "inventory": [
    { "id": "I1", "kind": "route", "name": "POST /api/rides", "requirements": ["R1"] },
    { "id": "I2", "kind": "script", "name": "old-export.sh", "drop": "replaced by the CSV export, R14" }
  ],
  "classes": { "signing": { "step": "S9" }, "migration": { "none": "no stored data moves: same database" } }
}
```

`class` is `behaviour` or one of the fixed classes: `signing`, `permissions`, `config`, `security`, `spend`, `seeds`, `scripts-ci`, `release`, `logging`, `migration`. A fixed class with a step needs at least one requirement of that class in that step.
