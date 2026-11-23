# How to make common changes

Recipes, each with the files to touch in order. Read [AGENTS.md](../AGENTS.md) (rules and checks) first; [TOUR.md](TOUR.md) explains the code these recipes touch.

Two rules apply to every recipe:

- **Tests first for the core packages** (`fountain`, `layout`, `pdf`, `templates`): write the failing fixture or test, then the code.
- **Never guess formatting rules.** Margins, indents, page breaks and (CONT'D) behaviour come from templates and reference scripts. If a rule is unclear, ask the maintainer.

## Set up, run and check

Needs Node 26 (`.node-version`) and pnpm 12 (`corepack enable` gives the version in `package.json`). The image-comparison test needs poppler's `pdftoppm` (`sudo apt-get install poppler-utils`, or `brew install poppler`).

```bash
pnpm install
```

| What | Command | Notes |
|---|---|---|
| Run the editor | `pnpm dev` | Vite dev server, usually http://localhost:5173. Reloads on save, including template YAML |
| Build the editor | `pnpm build` | Static files in `apps/web/dist`, including `_headers` |
| Export a PDF | `pnpm pagework export script.fountain --template screenplay-a4 -o script.pdf` | Templates: `screenplay-a4`, `screenplay-us` |
| See how a script parses | `pnpm parse script.fountain` | One row per line: number, element type, text |
| Type check | `pnpm typecheck` | `tsc` for every package, `svelte-check` for the web app (warnings fail) |
| Lint | `pnpm lint` | ESLint, strict type-aware rules |
| Format | `pnpm format` (write) / `pnpm format:check` | Prettier. Markdown and `fixtures/` are not formatted |
| Unit tests | `pnpm test` | Vitest, every package. `pnpm test:watch` to rerun on save |
| One package's tests | `pnpm vitest run --project @pagework/layout` | Or a path: `pnpm vitest run packages/layout` |
| Templates only | `pnpm templates:test` | |
| Browser tests | `pnpm e2e` | Playwright, builds first. Needs Chromium: `pnpm --filter @pagework/web exec playwright install chromium` |
| Performance budgets | `pnpm perf` | Bundle size, then timings with the CPU throttled 4×. The keystroke budget currently fails (KNOWN-ISSUES.md) |

CI (`.github/workflows/ci.yml`) runs typecheck, lint, format check, test, build and e2e, and runs perf as a separate, non-blocking job.

### The kinds of test, and what they compare against

| Test | Compares with | When it fails |
|---|---|---|
| `packages/fountain/test/golden.test.ts` | `fixtures/fountain/*.json` | Parser output changed. Fix the parser, or edit the JSON by hand with a reason. Never regenerate the JSON from the parser |
| `packages/fountain/test/incremental.test.ts` | a full `parse` after random edits | The incremental parser disagrees with the full one |
| `packages/layout/test/golden.test.ts` | `fixtures/layout/<template>/*.txt` | Page layout changed |
| `packages/layout/test/templates.test.ts` | `fixtures/sample-script.<template>.txt` (snapshot) | The sample script's pages moved. `pnpm test -u` rewrites it; explain the change in the commit |
| `apps/cli/test/cli.test.ts` | `fixtures/sample-script.<template>.pdf`, byte for byte | Anything in the PDF changed |
| `apps/cli/test/pdf-images.test.ts` | `fixtures/pdf-images/*.png` | A change you can see (more than 0.2% of pixels) |
| `apps/web/test/core-rule.test.ts` | what the parser reads back | The editor wrote Fountain that reads as a different element |
| `apps/web/test/interface-text.test.ts` | `i18n/en-AU.json` | Literal text in a component, an unused key, or American spelling |
| `apps/web/test/tokens.test.ts` | `styles/tokens.css`, DESIGN.md | Raw colours outside tokens, contrast too low, infinite animation |

## Regenerate committed reference output

Only after checking the new output by eye, and with the reason in the commit message.

1. **Sample page pictures** (`fixtures/sample-script.*.txt`): `pnpm test -u`, then read the diff.
2. **Sample PDFs**:
   ```bash
   pnpm pagework export fixtures/sample-script.fountain --template screenplay-us -o fixtures/sample-script.screenplay-us.pdf
   ```
   ```bash
   pnpm pagework export fixtures/sample-script.fountain --template screenplay-a4 -o fixtures/sample-script.screenplay-a4.pdf
   ```
3. **Page images** (after the PDFs; see `fixtures/pdf-images/README.md`), for each template:
   ```bash
   pdftoppm -r 50 -png fixtures/sample-script.screenplay-us.pdf fixtures/pdf-images/sample-script.screenplay-us
   ```
4. The website repository shows page 2 of the A4 PDF as an image; its README says how to update it.

## Add a parser rule or fix a parsing bug

1. `fixtures/fountain/<name>.fountain` and a hand-written `<name>.json` with the expected `Element[]` (or a case in `packages/fountain/test/parse.test.ts`). Run `pnpm vitest run --project @pagework/fountain` and see it fail.
2. `packages/fountain/src/parse.ts` (`classify` decides line kinds; `parseLines` builds elements), or `lines.ts` / `emphasis.ts`.
3. If the rule looks at neighbouring lines, check `packages/fountain/src/incremental.ts`: its boundaries (`BARRIERS`, `isBoundary`) assume a cue can't reach back across certain elements. The incremental tests will tell you if the assumption broke.
4. `pnpm test`. Layout fixtures and the sample PDFs may change too; see "Regenerate committed reference output".

## Add a new element type

The equivalent of "a new cue type". This is the largest change in this document and touches every layer. Fountain has no new elements, so a new one is a **Pagework extension to Fountain**: ADR 0004 requires an ADR for each extension, and it must degrade gracefully in other Fountain apps. Stop and propose the ADR before writing code. Stage elements (`act_heading`, `stage_direction`) already exist in the template schema and are the likely first case.

In order:

1. **ADR** in `docs/adr/` (copy the template in `docs/adr/README.md`), and its row in the README's table.
2. **Fixture**: `fixtures/fountain/<name>.fountain` + `.json`.
3. **Parser**: `packages/fountain/src/elements.ts` (new interface, add it to the `Element` union), `parse.ts` (a `LineKind` and the rule in `classify`, then building it in `parseLines`), `debug.ts` if it has flags worth printing. If it must not be crossed by a dual-dialogue `^`, add it to `BARRIERS` in `incremental.ts`.
4. **Templates**: `packages/templates/schema.json` (`$defs.elements.properties`), `src/types.ts` (`ScreenplayElementName` or `StageElementName`), `src/loader.ts` (`SCREENPLAY_ELEMENTS` / `STAGE_ELEMENTS`; every listed element becomes required), `templates/base/*.yaml` (its style, with a source comment for every value: `packages/templates/test/builtin.test.ts` checks this), `docs/TEMPLATES.md`.
5. **Layout**: `packages/layout/src/model.ts` (`LineRole`), `blocks.ts` (`buildBlocks`: how it becomes rows, and whether it can split across pages), a fixture in `fixtures/layout/test-short/`.
6. **Editor**: `apps/web/src/editor/elements.ts` (`SCRIPT_ELEMENTS`, the `ENTER`/`TAB`/`ENTER_ON_EMPTY` tables, which must follow DESIGN.md's keyboard table; `LEADING_MARKER`, `withMarker`, `stripMarker` if it has a forcing marker; `SHORTCUT_ELEMENTS` only if it gets a Ctrl/Cmd+digit), `editor/normalise.ts` (if its marker can be removed when inference would read it anyway), `editor/view.ts` (`STYLED_ELEMENTS`, `lineClass`), `styles/editor.css` (a `.pw-<name>` block of variables, and the selector lists that use them, in page and reflow view).
7. **Interface**: `apps/web/src/i18n/en-AU.json` (`element.<name>`, and `bar.<name>` for the touch bar), `components/ElementBar.svelte` (`SHORT`).
8. **Docs**: DESIGN.md's keyboard table (in its own pull request, as DESIGN.md asks), ARCHITECTURE.md's element list.
9. `pnpm typecheck` will point at every `switch` and `Record<ScriptElement, …>` you missed. Then the full checks.

## Add a template field

1. `packages/templates/test/loader.test.ts`: a failing test for the new field.
2. `packages/templates/schema.json`: the field, with a `description`. Lengths use `$defs.length`.
3. `packages/templates/src/types.ts`: the resolved field, in points.
4. `packages/templates/src/loader.ts`: read it in `resolveTemplate` with the `reader` helpers (`r.length`, `r.optional`, `r.flag`). Fields under `pagination` are required: no hidden defaults (TEMPLATES.md).
5. `templates/base/*.yaml`: give it a value, with a source comment.
6. The code that uses it, usually `packages/layout/src/blocks.ts` or `paginate.ts`, with a layout fixture. If the editor shows it, `apps/web/src/editor/view.ts` (`templateVariables`) and `styles/editor.css`.
7. `docs/TEMPLATES.md`.

## Add a template (a house format)

Follow [TEMPLATES.md](TEMPLATES.md), "Writing a new template", with one correction: `pnpm templates:preview` doesn't exist yet. Instead, run `pnpm dev` (templates reload on save and appear in the toolbar's Format list) and `pnpm templates:test`. Then add the id to the `it.each` lists in `packages/layout/test/templates.test.ts` and `apps/cli/test/cli.test.ts` if it is a built-in, and commit its sample outputs ("Regenerate committed reference output").

## Add interface text

1. `apps/web/src/i18n/en-AU.json`: a key named `area.thing` and Australian English text, sentence case. Placeholders are `{name}`; numbers passed as numbers are formatted for the locale.
2. In the component: `t("area.thing", { name })`. Never a literal string, in markup or in attributes such as `aria-label` and `title`.
3. Singular/plural: two keys, `….one` and `….other`, chosen in code (see `notice.markersRemoved.*` in `lib/document.svelte.ts`).
4. `pnpm test` runs `apps/web/test/interface-text.test.ts`, which fails on literal text, unused keys and American spellings.

## Add a UI setting

Example: the View menu's page/reflow choice. A setting the writer changes lives in `session`; one that changes the editor reaches CodeMirror through a facet in a compartment.

1. `apps/web/src/lib/session.svelte.ts`: the field in `Session` and its default in `session`. If it should survive a reload on this device, store it like `layout` (`storedLayout` / `rememberLayout`), inside `try`/`catch`: storage can be refused.
2. `apps/web/src/i18n/en-AU.json`: its label.
3. The control: an entry in `components/ViewMenu.svelte` (a `MenuItem`, see `lib/menu.ts`; `checked` makes it a checkbox, add `radio` for a choice), or a control in `Toolbar.svelte`.
4. If the editor must react: a `Facet` in `apps/web/src/editor/view.ts` or `intents.ts`, a `Compartment` in `editor/index.ts` (`ScriptEditor`), and in `components/Editor.svelte` add it to `currentModes()` and to a `$effect` that calls `reconfigure`. Code that reads it uses `state.facet(…)`.
5. If it changes appearance: classes or variables in `styles/editor.css`, using tokens from `styles/tokens.css` only.
6. A browser test in `apps/web/e2e/views.spec.ts`; check DESIGN.md's states and widths (375, 768, 1280 px).

## Add a keyboard shortcut or editor command

1. A test in `apps/web/test/core-rule.test.ts` that runs the command on an `EditorState` and checks what the parser reads back.
2. The command in `apps/web/src/editor/commands.ts`: `({ state, dispatch }) => boolean`. Return `false` when it doesn't apply so other keys still work. Mark element choices with the `chosenTypes` annotation so `normalise` keeps them.
3. Bind it in `writingKeys` in `editor/index.ts` (editor keys), or in `lib/shortcuts.ts` (file actions, handled in `App.svelte`). Avoid keys browsers keep (Ctrl+N, Ctrl+T, Ctrl+W).
4. If it shows in a menu, the label and the keys in `components/FileMenu.svelte`.

## Add a command-line command

`apps/cli` is the only "endpoint" on `main` today.

1. `apps/cli/test/cli.test.ts`: call `run([...])` with a fake `Io` and check output and exit code (0 done, 1 failed, 2 bad usage).
2. `apps/cli/src/main.ts`: the usage text (`USAGE`), any new flags in `options`, and a branch in `run`. Put the work in its own module beside `export.ts`.
3. If it needs a root script, add it to the root `package.json` like `parse`.

## Add an API route (after the server lands)

**Provisional.** There is no server on `main`. Pull request 16 adds `apps/server` (Hono, Kysely, SQLite); this recipe follows that branch and must be checked once it is merged.

1. A test in `apps/server/test/` that calls the app and checks the response, including a request from another organisation that must be refused (ADR 0008).
2. A route module in `apps/server/src/routes/<area>.ts` exporting `function <area>Routes(deps: Deps): Hono<AppEnv>` (see `routes/health.ts`).
3. Register it in `apps/server/src/app.ts` with `api.route("/", <area>Routes(deps))`, so it is under `/api`.
4. Errors: throw `ApiError` (`src/errors.ts`) with a stable code such as `"not_found"`, never a sentence. The web app words each code in `en-AU.json`.
5. Content tables only through `scoped(db, orgId)` (`src/scope.ts`); `test/scope.test.ts` fails on any other query of them.
6. A new environment variable goes in `src/config.ts` and `docs/CONFIGURATION.md` (a test checks they match).

## Add a database field and migration (after the server lands)

**Provisional**, as above (pull request 16).

1. A new file `apps/server/src/db/migrations/000N-<what>.ts` exporting `migration: Migration` with an `up(db)` that uses Kysely's schema builder. Never edit a migration that has been released: every change is a new file.
2. Register it in `apps/server/src/db/migrations/index.ts` (names sort in the order they run).
3. Update the table's type in `apps/server/src/db/schema.ts`. Use the portable types listed there (UUID text ids, ISO 8601 text times, 0/1 flags, `binary(db)` for blobs), so PostgreSQL works too (ADR 0006).
4. A test in `apps/server/test/migrate.test.ts`. Migrations run in a transaction, after a backup of the SQLite file.
5. Update Part 2, Data model, in `docs/ARCHITECTURE.md`.

## Deploy

The web app deploys itself: every push to `main` runs CI, and when CI passes, `.github/workflows/deploy.yml` runs `wrangler deploy`, which builds `apps/web` and publishes it to the Cloudflare Worker `pagework-app` at https://app.pagework.dev. Nothing deploys from pull requests.

- First-time setup, checking a deployment and rolling back: [DEPLOYMENT.md](DEPLOYMENT.md).
- Try the deploy without publishing: `npx wrangler@4.162.0 deploy --dry-run`.
- The self-hosted Docker image doesn't exist yet (0.3).
- The website (`pagework.dev`) is deployed separately from its own repository, by Cloudflare's Git integration.
