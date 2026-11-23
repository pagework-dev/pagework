# Status

Where the project stands, for someone picking it up cold. Last updated **2026-11-23**, from `main` at `6205e25` plus the documentation added that day. Update this file whenever a roadmap item moves.

## In one paragraph

Milestones **0.1** (parser, templates, pagination, PDF, command line) and **0.2** (the browser editor, local files only) are built, tested and deployed: the editor is live at https://app.pagework.dev as static files on a Cloudflare Worker, and every push to `main` redeploys it after CI passes. Milestone **0.3** (the self-hosted server, personal mode) has started in two open, stacked pull requests, stages 1 and 2 of a planned 14 that run through 0.4. Two things stand between the current code and a trustworthy 1.0: the template measurements are unverified against reference scripts, and the keystroke performance budget is missed.

## If you are starting now

1. Get it running: `pnpm install`, `pnpm test`, `pnpm dev` (Node 26, pnpm 12; HOWTO.md).
2. Read [docs/TOUR.md](docs/TOUR.md) stops 1 to 6 (an afternoon), then stop 7 when you need the editor.
3. Read [docs/KNOWN-ISSUES.md](docs/KNOWN-ISSUES.md), "High".
4. Decide what to do with pull requests 16 and 17 ("In flight", below). Everything else waits on them.

## What works

Checked on 2026-11-23: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (302 tests in 26 files), `pnpm build` and `pnpm e2e` (63 browser tests at phone, tablet and desktop widths) all pass. This was on Node 22.23; CI uses Node 26.

**0.1, Parser and pages** ([ROADMAP.md](ROADMAP.md))

| Item | State |
|---|---|
| Fountain parser, golden files for every section of the Fountain 1.1 guide | Done. `packages/fountain`, `fixtures/fountain/` |
| Incremental re-parsing for the editor | Done, fuzz-tested against the full parser |
| Template schema, loader, `extends`, built-in screenplay templates (US Letter, A4) | Done. `packages/templates`, `templates/`. Values unverified (see below) |
| Pagination: page breaks, (MORE)/(CONT'D), character continued, dual dialogue, scene numbers, title page | Done. `packages/layout`, `fixtures/layout/`. Scene-continued (`CONTINUED:`) is configured but not implemented |
| PDF with embedded Courier Prime | Done. Subset fonts, byte-for-byte repeatable, compared by pixel with reference images |
| `pagework export` command line | Done, plus `pagework parse` for debugging |
| Page counts checked against reference scripts | **Not done.** No reference scripts with known counts are in the repository |

**0.2, The editor**

| Item | State |
|---|---|
| Formatted editor, Final Draft keyboard flow, autocomplete | Done. Enter/Tab tables from DESIGN.md; names, headings, locations, times, transitions |
| The core rule (chosen element = parsed element, after any edit, paste, undo, import) | Done, with a fuzz test (`apps/web/test/core-rule.test.ts`) |
| Scene navigator, page view, reflow view, "Show Fountain" | Done |
| Element bar for touch devices | Done; tested on emulated touch in Chromium only |
| All interface text in translation files | Done, enforced by a test |
| Spellcheck with the script's own names and places | Done: names and locations are marked so the browser's checker skips them |
| Local files only: open, save, save as, export PDF, print, autosave to the browser with restore | Done. The Chrome/Edge file-handle path has no browser test |
| Deployed | https://app.pagework.dev ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)) |

**Performance budgets** (ARCHITECTURE.md), measured with `pnpm perf` on 2026-11-23:

| Budget | Result |
|---|---|
| Editor JavaScript, compressed: under 150 KB | 124.7 KB: passes |
| Open a 120-page script: under 1 s | 502 ms: passes |
| Re-paginate 120 pages: under 150 ms | 91 ms: passes |
| Keystroke work: under 16 ms | median 19.8 ms: **fails** (reported as a CI warning, not a failure) |

## Half-built or not started

- **Template values.** Nearly every measurement in `templates/` is marked `UNVERIFIED`. Accurate pages are the product's main promise. Needs reference scripts (real produced scripts with known page counts, legally usable as test data) and a test that checks them.
- **Keystroke budget.** See above and KNOWN-ISSUES.md 1. ROADMAP.md says budgets are enforced in CI from 0.3; that means removing `continue-on-error` in `.github/workflows/ci.yml`, which first needs the budget met.
- **Scene-continued markers** (`CONTINUED:` / `(CONTINUED)`, ADR 0011 kind 3): in the template schema, ignored by layout.
- **Stage plays**: schema fields exist; no stage templates; `paginate` refuses stage templates. Planned for 1.0, needs an ADR per Fountain extension (ADR 0004).
- **Yjs** ([ADR 0005](docs/adr/0005-yjs-from-day-one.md)): not used anywhere yet. The editor works on plain text; the decision applies once scripts are stored on the server.
- **Browser coverage**: Chromium only; WebKit / iPad Safari, which the docs promise, isn't tested.
- Everything from 0.3 onwards in ROADMAP.md.

## In flight

Two open pull requests, both written with an AI agent, stacked (17 targets 16's branch):

- [pagework-dev/pagework#16](https://github.com/pagework-dev/pagework/pull/16), **0.3 stage 1**: `apps/server` with Hono, Kysely and SQLite (Node's built-in `node:sqlite`, no native modules), numbered migrations with a backup first, the first migration with every planned table, an organisation-scoping helper enforced by a source scan, configuration from environment variables with `docs/CONFIGURATION.md`. Adds three dependencies (hono, @hono/node-server, kysely).
- [pagework-dev/pagework#17](https://github.com/pagework-dev/pagework/pull/17), **0.3 stage 2**: first-run setup, sign-in, sessions, CSRF protection, rate limits and lockout, change password; in the web app, sign-in screens and a "Use without an account" option that keeps today's local-only editor.

Both list "decisions and assumptions (please check)" in their descriptions. They were written before this documentation; when they merge, update ARCHITECTURE.md Part 1, the two provisional recipes in HOWTO.md, and this file.

## What's next

1. Review and merge pull request 16, then 17 (or ask for changes). Resolve the open decisions below that they raise.
2. Continue 0.3 (stages 3 to 7 per pull request 16's plan): scripts and projects stored on the server, snapshots and comparison, Fountain and PDF export from the server, the "export everything" archive, the Docker image, budgets made blocking.
3. Alongside: collect reference scripts and verify the template values; get the keystroke budget under 16 ms.
4. Then 0.4 (team mode) and 1.0 as in ROADMAP.md.

## Open decisions

For the maintainer. None of these has an ADR yet.

1. **"Use without an account" on a server** (pull request 17). ADR 0008 says personal mode always requires login. Pull request 17 keeps a local-only mode, with nothing sent to the server, beside sign-in. Probably compatible (nothing on the server is reachable without login), but it is a product decision that changes what ADR 0008 promises, and may deserve an ADR.
2. **Setup code in the server log** (pull request 17), so the first person to reach a fresh server can't take it over. Not in the docs.
3. **Security thresholds** chosen in pull request 17: 10 failures lock an account for 15 minutes; 30 attempts per address and 10 per email per 15 minutes; passwords 10 to 256 characters; locked accounts keep their sessions.
4. **No native modules** (pull request 16): SQLite and argon2 from Node 26's built-ins rather than packages. The pull request asks whether that needs an ADR; it ties the project to Node 26 or later.
5. **When to make the performance budgets blocking** in CI, given the keystroke budget is missed.
6. **Reference scripts for template verification**: which scripts, and whether they can be committed.
7. **Where the source is offered** (AGPL, ADR 0002): DEPLOYMENT.md notes the repository is private and the app has no About screen with a source link; decide before inviting people outside the project.
8. **How Yjs enters the editor** (ADR 0005): with the server's first save path (0.3) or later.

## Repositories and services

- `pagework-dev/pagework` (this repository): the app. `main` deploys to https://app.pagework.dev.
- `pagework-dev/website`: the static site at https://pagework.dev, deployed by Cloudflare's own Git integration. It shows page 2 of the A4 sample PDF from this repository as an image.
- Cloudflare: the Worker `pagework-app` (secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` in this repository's Actions secrets) and the `pagework.dev` zone.
