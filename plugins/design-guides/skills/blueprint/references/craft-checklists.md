# Craft checklists (claude-sync-data#2033, #2031, #2032)

What the best practitioners of each craft do, as checks on a canvas. Sources were fetched 2026-11-30; **(J)** marks a judgement with no source. A reviewer gets only the checklist of the craft it reviews, plus the shared habits and the diagram checks.

## Gate or reviewer
- **Gate (`blueprint-check.mjs`, structure only):** the `domain` section exists (or is N/A with a reason), plus the checks already in the script. Nothing else from this file is gated yet: a new gate check needs group rule 14 (replay on real canvases) first, and no Design-format canvas was available to replay on.
- **Reviewer (judgement, every item below):** one fresh reviewer per craft. Candidates to gate later, once replayed: frame sizes match a device preset; frame names match the pattern; every diagram frame has a title and a legend or direct labels; unrounded contrast for every token pair; token names match the pattern and components hold no raw hex; every `data-decision` has 2 or more rejected options; every glossary term appears in UI, schema and code (grep); every state has an exit and none is unreachable; research facts carry n of N plus an evidence link; a screens page with more than 12 frames has `sections`, each with a header frame.

## Device frames (#2032)
- Desktop **1920×920** and phone **414×896**. Content scrolls inside the frame.
- Any other device only at an exact, measured size with its source written on the frame.
- Diagram, plan and text frames are not devices; they may be any size that fits their content.

## The 10 shared habits
| # | Habit | Source |
|---|---|---|
| 1 | **Answer first.** The title states the takeaway; method and details go underneath. | Datawrapper, IxDF, Amazon PR/FAQ |
| 2 | **One thing per frame.** One actor per journey, one C4 level per diagram, one question per visual, one doc type per frame. | NN/g, c4model.com, diataxis.fr |
| 3 | **Every claim is traceable.** An evidence link and n of N; assumptions labelled "assumption". | Maze, NN/g, GOV.UK |
| 4 | **Nothing unlabelled.** Every element, arrow and colour is named; a legend on the frame; colour is never the only signal. | C4 checklist, WCAG 1.4.1 |
| 5 | **One name per concept, everywhere.** Glossary = UI label = schema = code = token name. | Fowler/Evans DDD, Primer |
| 6 | **Rejected options, with reasons.** At least 2 per decision; at least 3 options when exploring. | industrialempathy.com, MADR, producttalk.org |
| 7 | **States are explicit.** Every state and transition drawn, each state has an exit, impossible states excluded. | Stately, NN/g |
| 8 | **Status and versions are visible.** Ready / in progress / superseded; nothing deleted. | Figma Dev Mode, Nygard ADRs |
| 9 | **Validated or hypothesis.** A structure or finding without test data is labelled a hypothesis. | NN/g, GOV.UK |
| 10 | **Short, then split.** At most 2 disclosure levels; split a page that runs long. | Google design docs, NN/g |

## Cover: information designer + Figma file conventions
- Holds name, one-line description, status and owner; sections numbered in reading order, each linked. [Figma](https://www.figma.com/best-practices/team-file-organization/)
- Names make sense out of context ("Account auth", not "Auth").
- A large board has a "start here" and labelled zones of consistent size. [Miro](https://help.miro.com/hc/articles/360017730973-Structuring-Board-Content) (community-level source)

## Plan: product manager / spec writer
- Top: one sentence each for problem, success, audience. [Lenny's PRD](https://www.atlassian.com/software/confluence/templates/lennys-product-requirements)
- At least 2 non-goals a reader could plausibly have expected. [Google](https://www.industrialempathy.com/posts/design-docs-at-google/)
- One line each for security, privacy, observability, cost ("none, because..." is allowed).
- Success is one number with a target, a date and a guardrail (weak source).
- A "what the user gets" paragraph, then the 5 hardest questions with answers. [Amazon](https://www.aboutamazon.com/news/workplace/an-insider-look-at-amazons-culture-and-processes)
- Acceptance criteria are Given/When/Then, about 3 steps, no UI verbs. [Cucumber](https://cucumber.io/docs/bdd/better-gherkin)
- No pasted schemas or code; link them. Active voice, plain words. [digital.gov](https://digital.gov/guides/plain-language/writing)

## Research / findings: UX researcher
- Each finding has separate Fact, Insight, Recommendation fields; the fact has no interpretation. [Maze](https://maze.co/collections/user-research/atomic-research/)
- Facts are counts (n of N), never "many users". Each has an evidence link and 1-3 tags from a fixed list of at most 10. [NN/g](https://www.nngroup.com/articles/research-repositories/)
- Each recommendation cites its insight ID; nothing orphaned.
- A Limitations block and an "evidence against" line where it exists. [IxDF](https://ixdf.org/literature/article/ux-research-communication-report-writing)
- Method and sample size shown (NN/g: 5 users qualitative, 20+ quantitative). [NN/g](https://www.nngroup.com/articles/how-many-test-users/)
- Team beliefs labelled "Assumption (untested)". [GOV.UK](https://www.gov.uk/service-manual/user-research/start-by-learning-user-needs)
- Personas cite their research; each attribute names the decision it informs. [NN/g](https://www.nngroup.com/articles/persona/)
- Options: at least 3, each with its riskiest assumption and the test for it. [Torres](https://www.producttalk.org/opportunity-solution-tree/)

## Domain (the `domain` section): ontologist / information architect
Comes before screens. N/A only with a reason (a change that adds no new object or term).
- A scope frame plus 10 or more **competency questions**, each linked to the schema element or screen that answers it. [Ontology 101](https://protege.stanford.edu/publications/ontology_development/ontology101-noy-mcguinness.html)
- A **glossary**: every term is "X is a (parent) that (difference)", the parent is itself in the glossary, no definition reuses its term. [GO](https://wiki.geneontology.org/Guidelines_for_GO_term_definitions), [OBO](https://obofoundry.org/principles/fp-000-summary.html)
- One canonical name per concept, with an "also called / never call it" column. (OBO P12)
- A **coverage table** maps each term to UI label, schema name, code name and token, zero mismatches (grep-checkable). [Fowler](https://martinfowler.com/bliki/UbiquitousLanguage.html)
- A term with two meanings gets one definition per context and a context map. [Fowler](https://martinfowler.com/bliki/BoundedContext.html)
- **Object map, relationships, actions, attributes come before screens** (OOUX/ORCA); every screen names the object it shows. [Prater](https://www.infoq.com/podcasts/object-oriented-ux-sophia-prater/)
- Each relationship card: a sentence, cardinality at both ends, the effect of deletion, required or not.
- A **roles x objects** actions grid; every action is a control on some screen.
- Each object has a lifecycle state diagram. (J)
- Sitemap and taxonomy before navigation; "validated" only with card-sort and tree-test results attached, otherwise "hypothesis". [NN/g](https://www.nngroup.com/articles/ia-vs-navigation/)
- Changing a term's meaning creates a new term; the old one is deprecated and kept in a change log. (OBO P19)

## Flows: interaction / service designer
- Each flow title names actor, goal, trigger; each frame is a **journey** (across channels, with emotion) or a **flow** (one product), never both. [NN/g](https://www.nngroup.com/articles/user-journeys-vs-user-flows/)
- Journey steps tagged "researched" or "assumption"; each phase ends in an opportunity with an owner and a metric. [NN/g](https://www.nngroup.com/articles/journey-mapping-101/)
- **Wireflows:** each arrow starts on the exact button or link and ends on the result, including the same screen in a changed state (toast, error). [NN/g](https://www.nngroup.com/articles/wireflows/)
- A screen with 3 or more modes gets a **statechart**: guards in order, a default last, one outcome per state and event, no impossible combination such as loading + error. [Stately](https://stately.ai/docs/state-machines-and-statecharts)
- Every state and transition maps to a frame or a test. [Stately](https://stately.ai/docs/testing)
- A service blueprint uses fixed lanes: customer, frontstage, backstage, processes, evidence. [NN/g](https://www.nngroup.com/articles/service-blueprints-definition/)
- **Edge cases for every flow.** Sourced: empty (first use, no results), loading, error (inline, input kept, next step given), dependency down (fallback frame), interrupted and resumed. [NN/g](https://nngroup.com/articles/empty-state-interface-design), [NN/g](https://www.nngroup.com/articles/error-message-guidelines/). (J): offline, permission denied, long or localised text, two tabs or devices, double submit, slow network.

## Screens: UI designer
- Frames are the device sizes above; names follow `Flow / Screen / State / Device`. (J)
- **Layout by journey (#2031).** Never one long row or a plain grid.
  - One **header frame per journey**: title, one-line purpose, link to the flow that leads there, link to its first screen, updated date.
  - The **main path runs left to right**, in the order the user goes; its **states and errors sit in a row below it**.
  - **Journeys are stacked vertically**; vertical space is free. An older version's journeys and the new ones go in separate columns.
  - In Studio, one page `sections` entry per journey and every frame has a `section`.
- Empty, loading and error are three distinct frames for every screen that shows data; "No records" never shows while loading. [NN/g](https://nngroup.com/articles/empty-state-interface-design)
- "Ready for dev" status on each handed-off frame, with a note when it changes. [Figma](https://help.figma.com/hc/en-us/articles/26781702258583-Dev-Mode-statuses-and-notifications)
- Annotations are curated: behaviour, accessibility and intent only, never values the visual shows. [Figma](https://www.figma.com/blog/annotations-in-dev-mode/)
- Exploration frames sit apart from the agreed flow; platforms are stacked one above the other.
- Targets at least 24x24 CSS px (WCAG 2.5.8; 44x44 enhanced). [W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)

## Design: design-system designer
- Tokens in three tiers, **ref, sys, comp**; components never use a raw hex. [Material](https://unpkg.com/@material/web@1.0.1/docs/theming/README.md)
- Names follow `property.role.emphasis.state` (`color.background.danger.bold.hovered`), never colour names. [Atlassian](https://atlassian.design/foundations/color)
- Each colour states its role and a "use for / never for" line. [Carbon](https://carbondesignsystem.com/elements/color/overview/)
- Each foreground/background pair prints its **unrounded** contrast ratio and pass/fail: 4.5:1 text, 3:1 large text, UI and focus. [WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
- Every mode (light, dark, high-contrast) side by side under the same token names. [Primer](https://github.com/primer/primitives)
- A state grid per interactive component: default, hover, active, focus, selected, disabled, loading.
- Type as named styles (size, weight, line height bundled); screens use no size outside the list. [Carbon](https://carbondesignsystem.com/elements/typography/overview/)
- Spacing, size and radius are multiples of one stated base unit. [Carbon](https://carbondesignsystem.com/elements/2x-grid/overview/)
- Each component: anatomy, variants table, states grid, "when not to use", do/don't pairs with the reason. [Carbon](https://carbondesignsystem.com/components/button/usage/)
- Names the token source file, build tool and CI check; tokens exported as DTCG JSON pinned to a draft. [DTCG](https://www.designtokens.org/tr/drafts/format/)

## Architecture: software architect
- **One C4 level and one scope per diagram**; the title names type and scope ("Container diagram for X"). [c4model.com](https://c4model.com/diagrams/notation)
- A legend on every diagram covers every shape, colour, line and icon, and reads in greyscale. [C4 checklist](https://c4model.com/diagrams/checklist)
- Each box has name, type, one-line responsibility and (containers) technology. Each arrow points one way and says what it carries and the protocol; "Uses" alone is never a label.
- The context diagram shows no technology. Deployment is one diagram per environment. [C4](https://c4model.com/diagrams/deployment)
- Numbered runtime sequences cover key use cases, start-up and shutdown, error handling. [arc42 s6](https://docs.arc42.org/section-6/)
- Each quality requirement is a scenario with a number ("responds within 1 s"). [arc42 s10](https://docs.arc42.org/section-10/)
- Each endpoint: summary, description, operationId, responses, security, tags, plus a "called when" line (J). [OpenAPI](https://spec.openapis.org/oas/latest.html)
- Each diagram passes the C4 checklist with no narrative needed.

## Decisions: architect + PM
- ADR/MADR form: context, drivers, options each with good / bad / neutral points, decision, consequences **including the negative ones**. [Nygard](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions), [MADR](https://adr.github.io/madr/)
- At least 2 rejected options, each naming the goal it fails.
- A reversed decision is marked superseded and links its replacement; never edited or deleted.
- Each has an owner and a decide-by date; an objections list with an answer beside each ("approved" = every row answered). [RFC 7282](https://www.rfc-editor.org/rfc/rfc7282)

## Every diagram and chart: information designer
- The title states the takeaway; precise definitions go in a smaller note. [Datawrapper](https://www.datawrapper.de/blog/text-in-data-visualizations/)
- Direct labels instead of a legend wherever a label fits, plus one annotation saying why the data looks as it does. C4 diagrams still want a legend for symbols.
- Grey for context and **one** highlight colour. At most about 7 categorical hues, each keeping its colour everywhere; lightness differs; passes a colour-blind simulation. [Datawrapper](https://www.datawrapper.de/blog/colors/)
- At most 3 text or element sizes; the largest carries the most important item. Each label sits nearer its own element than any other. [NN/g](https://www.nngroup.com/articles/principles-visual-design/)
- Comparisons use small multiples on the same scale, not overlays (Tufte; secondary source).
- At most 2 disclosure levels, one route to each detail. [NN/g](https://www.nngroup.com/articles/progressive-disclosure/)
- Explainers expose key assumptions as inputs, read fine as static text, and ask "predict before reveal" where a concept has a right answer. [Bret Victor](https://worrydream.com/ExplorableExplanations/), [Nicky Case](https://blog.ncase.me/explorable-explanations-4-more-design-patterns/)

## Not verified
Not fetched: Harel, Shostack, Abby Covert, Apple HIG, Material 3 JS pages. Secondary or snippet only: Tufte, METHONTOLOGY, Pidcock, Moesta. Unconfirmed: Apple 44 pt and Material 48 dp targets (WCAG 24 px is confirmed). Weak: success-metric templates, Miro layout.
