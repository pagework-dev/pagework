# Instructions for AI coding agents

Rules for any AI tool working in this repository. `CLAUDE.md` imports this file; when code comments say "CLAUDE.md", they mean these rules. Humans may find it useful too.

## Read before changing anything

1. `STATUS.md`: where the project stands and what is in flight.
2. `docs/ARCHITECTURE.md`: what lives where. Part 1 is the code as built; Part 2 is the design it is built against.
3. `docs/adr/`: decisions already made. Do not quietly work around one. If a task seems to need a different decision, stop and say so; a change of direction gets a new ADR.
4. `docs/DESIGN.md` before touching anything visible.
5. `docs/TEMPLATES.md` before touching layout, pagination or templates.
6. `docs/KNOWN-ISSUES.md` before touching an area: the trap may already be listed.

`docs/HOWTO.md` has step-by-step recipes (files to touch, in order) for the common changes. `docs/TOUR.md` explains the code and its idioms.

## Commands

Node 26 and pnpm 12. Run from the repository root.

```bash
pnpm install
```

| Purpose | Command |
|---|---|
| Type check (all packages, Svelte with warnings as errors) | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Format check / fix | `pnpm format:check` / `pnpm format` |
| Unit tests | `pnpm test` |
| One package | `pnpm vitest run --project @pagework/<fountain\|templates\|layout\|pdf\|cli\|web>` |
| Build the web app | `pnpm build` |
| Browser tests (builds first) | `pnpm e2e` |
| Performance budgets | `pnpm perf` |
| Run the editor | `pnpm dev` |
| Export a PDF | `pnpm pagework export <file.fountain> --template screenplay-a4 -o out.pdf` |
| Show how a script parses | `pnpm parse <file.fountain>` |

In a Playwright run, pass `--trace off` unless you need traces: `pnpm e2e --trace off`.

## Before finishing any task

1. Run, and read the output of: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`, `pnpm build`.
2. If you touched `apps/web`, also `pnpm e2e`. If you touched the editor, layout or parser, also `pnpm perf` and compare the numbers with STATUS.md (the keystroke budget already fails; don't make it worse).
3. If a committed reference output changed (`fixtures/`), check it is a change you intended and say why in the commit. Never regenerate expected output to make a test pass.
4. UI work: the self-audit in `docs/DESIGN.md`, "Checks before merging UI work" (contrast, 375/768/1280 px, keyboard only, every state designed).
5. Update the docs your change makes wrong: ARCHITECTURE.md Part 1 for structure, HOWTO.md for recipes, KNOWN-ISSUES.md if you fixed or found an issue, STATUS.md if a roadmap item moved.
6. Report what you ran and what failed, with the output. If you skipped a check, say so.

## Ground rules

- **Small, reviewable changes.** One logical change per commit. Do not bundle refactors with features.
- **Commit messages** follow `area: what changed` (see CONTRIBUTING.md): imperative, lower case, no full stop. Areas: `parser`, `layout`, `pdf`, `templates`, `cli`, `web`, `server`, `fixtures`, `docs`, `ci`, `build`, `test`. Commits are signed off (DCO) by the human maintainer, who is responsible for them. End every commit message with these two trailer lines, each on its own line:

  ```
  Signed-off-by: timezonex <contact@thorngate.xyz>
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  ```
- **Tests first for the core packages.** Parser, layout and PDF changes start with a failing fixture or test.
- **Never guess formatting rules.** Margins, indents, page-break and (CONT'D) behaviour come from templates and reference fixtures, not from memory. If a rule is unclear, ask.
- **No new dependencies without asking.** State the package, its size and licence, and why the standard library or existing code isn't enough. Pin exact versions; update `THIRD_PARTY_NOTICES.md`.
- **Performance budgets are requirements** (ARCHITECTURE.md, Performance budgets). Don't add work to the keystroke path: parse the changed lines and update decorations, nothing more. Pagination runs after typing pauses.
- **No placeholder content.** No invented statistics, testimonials, sample users or fake data in the UI or docs. Sample scripts must be original or public domain.
- **No generative AI, and script content never leaves the server** (ADR 0010). Do not add AI integrations of any kind without a new ADR.
- **Never write continuation markers into script text** (ADR 0011). `(MORE)`, `(CONT'D)` and `CONTINUED` come from the paginator only; importers strip them.
- **No telemetry, no third-party requests.** No analytics, no CDN assets, no external fonts. The app talks to its own server only; the content security policy in `apps/web/build/headers.ts` enforces it and `apps/web/e2e/security.spec.ts` checks it.
- **No literal interface strings in components.** All user-facing text goes in `apps/web/src/i18n/en-AU.json`.

## Sessions

- Work on a branch and open a pull request; never push to `main` (it deploys to production).
- One roadmap stage per pull request, small enough to review in one sitting.

## Conventions

**Language and types**

- TypeScript strict, plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. Check `arr[i]` for `undefined`; add optional fields only when they have a value.
- Only syntax Node can strip (`erasableSyntaxOnly`): no `enum`, `namespace` or constructor parameter properties. Use string unions and `as const` objects.
- Relative imports name the file with `.ts`; type-only imports use `import type`.
- Packages (`packages/*`) use no DOM or Node APIs. Only `apps/cli`, `apps/web/build` and tests may use Node.
- Prefer plain functions and data over classes, except where a library expects classes (`Error`, CodeMirror's `WidgetType`, `ViewPlugin.fromClass`).
- No `any` without a comment saying why.

**Naming**

- Name things after the screenwriting concept (`sceneHeading`, `dialogueBlock`, `cue`), not the implementation.
- Element type strings are snake_case and shared by every layer: `scene_heading`, `parenthetical`, and so on. Template YAML keys are snake_case; resolved TypeScript fields are camelCase (`space_before` → `spaceBefore`).
- Source lines are 1-based (`lines: [first, last]`, `SourcePoint.line`); columns and document offsets are 0-based.
- Lengths in templates carry units; everything after `resolveTemplate` is in points (1/72 in).

**Errors**

- Libraries throw for invalid input (`TemplateError`, `RangeError`) with a message that says what to fix.
- Expected outcomes are return values: `null` for "nothing" or "cancelled", or a union such as `FileHandle | null | "cancelled"`.
- In the web app, failures become a `doc.notice` with words from the translation file (`notice.*Failed`, with the reason). Never a blank screen, never an error code without words.
- In the CLI, exit codes are 0 done, 1 failed, 2 bad usage, and messages go to stderr.

**Comments**

- Explain *why*, not what. Cite the ADR or doc section that a rule comes from (`// ADR 0011`, `ARCHITECTURE.md, Performance budgets`).
- Template values carry a source comment, or `UNVERIFIED` if they haven't been checked against a reference.

**Styling**

- Colours, sizes, spacing and motion come from `apps/web/src/styles/tokens.css` only; no raw hex in components (a test checks).
- System UI font for the interface; Courier Prime only on the script page.
- Every empty, loading, error and offline state is designed. Copy names the action ("Export PDF", not "Submit").
- Australian/British English in docs and interface text ("colour", "organisation", "centred"); code identifiers follow their platform (`color` in CSS, `center` in templates).

**File layout**

- Editor behaviour in `apps/web/src/editor/`, one concern per file (see ARCHITECTURE.md, Directory map). Shared app state in `apps/web/src/lib/*.svelte.ts`. Browser file handling in `apps/web/src/files/`.
- Tests: `packages/*/test/*.test.ts`, `apps/*/test/*.test.ts` (Vitest, in Node), `apps/web/e2e/*.spec.ts` (Playwright).
- Reference data in `fixtures/`, built-in templates in `templates/`.

## Do not touch without the maintainer asking

- **`docs/adr/*`**: accepted records are never edited (typos and "Superseded by" excepted). A new decision is a new numbered file.
- **`LICENSE`, `NOTICE`**, and the licence headers in package files (AGPL-3.0-only, with section 7 terms).
- **`docs/DESIGN.md`** and **`apps/web/src/styles/tokens.css`**: changed deliberately, in their own pull request.
- **Expected outputs in `fixtures/`**: `fixtures/fountain/*.json` are written by hand and never regenerated from the parser. Sample PDFs, page pictures and page images are regenerated only for an intended change, checked by eye (HOWTO.md).
- **Template values in `templates/`**: never guessed. An `UNVERIFIED` value changes only with a reference.
- **`packages/pdf/fonts/`**: the font files and their OFL licence.
- **`.github/workflows/deploy.yml`, `wrangler.jsonc`**: production deployment.
- **`pnpm-lock.yaml`**: only through `pnpm install` for an agreed dependency change.

## Known traps

Details and more in `docs/KNOWN-ISSUES.md`.

- **The incremental parser must always equal a full parse.** Any parser rule that looks at neighbouring lines can break `updateScript`'s boundaries (`packages/fountain/src/incremental.ts`). Run the incremental tests after any parser change.
- **The editor writes text.** `keepChosenTypes` (`apps/web/src/editor/intents.ts`) adds and removes Fountain markers in the same transaction as the writer's edit. A new command that changes text must annotate its element choices with `chosenTypes`, or `normalise` will "correct" them.
- **Undo, redo, file loads and "Show Fountain" bypass normalisation** (`verbatim`, `isUserEvent("undo")`, `elementEditing`). Don't route other edits through these.
- **Three places know the Fountain forcing markers**: the parser (`parse.ts`), the editor (`LEADING_MARKER`, `withMarker`, `stripMarker` in `apps/web/src/editor/elements.ts`) and the hidden-range logic (`lineSyntax`). Change one, change all.
- **Element lists are repeated** across `elements.ts`, `templates/src/types.ts`, `loader.ts`, `schema.json`, `layout/src/model.ts`, `editor/elements.ts`, `editor/view.ts`, `ElementBar.svelte` and `editor.css`. HOWTO.md, "Add a new element type", lists them in order.
- **The committed sample PDFs are compared byte for byte.** Any change to layout, templates, fonts or the PDF renderer changes them; pdf-lib or fontkit upgrades probably will too.
- **Packages are imported as TypeScript source** (`"exports": "./src/index.ts"`); there is no build step for them. Don't add one.
- **The PDF code is loaded on demand** (`apps/web/src/files/pdf.ts`). A static import of `@pagework/pdf` anywhere in the web app pulls about 500 KB into the editor's bundle and breaks the 150 KB budget.
- **Text in `.ts` files is still interface text** if a person sees it (for example file picker descriptions); it belongs in the translation file.
- **The server is not on `main` yet.** Pull requests 16 and 17 add it. Don't document or depend on `apps/server` until they merge.
