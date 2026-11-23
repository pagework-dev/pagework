# Architecture

This document has two parts.

- **Part 1, as built** describes the code on `main` today: what lives where, how the main operations flow through real files, the data shapes and the dependencies. It was written from the code on 2026-11-23. When it disagrees with the code, the code is right and this part gets fixed.
- **Part 2, the design** is the original architecture, written before the code. It is still the target, and its rules (performance budgets, the core editing rule, privacy, export behaviour) are requirements. Much of it (the server, accounts, teams, sharing) is not built yet. Where Part 2 and an ADR disagree, the ADR wins and Part 2 gets fixed.

For a reading order see [TOUR.md](TOUR.md); for step-by-step changes see [HOWTO.md](HOWTO.md); for where the project stands see [../STATUS.md](../STATUS.md).

# Part 1: As built

## What the app does

Pagework is a screenplay editor that runs in the browser: the writer works on a formatted script page, Final Draft style, while the text underneath is plain [Fountain](https://fountain.io). The same parser and pagination engine run in the editor and in the PDF exporter, so the page breaks, (MORE) and (CONT'D) on screen are exactly those in the exported PDF. Today it is a static web app (scripts live in the writer's files and in the browser's own storage, nothing is sent anywhere) plus a command-line exporter; the self-hosted server is the next milestone.

## Directory map

A pnpm workspace (`pnpm-workspace.yaml`): four libraries in `packages/`, two programs in `apps/`, and data in `templates/` and `fixtures/`.

```
packages/fountain   text  → Element[]        (parser; no DOM, no Node APIs)
packages/templates  YAML  → Template         (schema, loader, extends, units → points)
packages/layout     Element[] + Template → PageModel   (pagination; pure functions)
packages/pdf        PageModel + fonts    → PDF bytes   (pdf-lib + fontkit)
apps/cli            pagework export / pagework parse   (Node)
apps/web            the browser editor                 (Svelte 5 + CodeMirror 6)
templates/          the built-in templates as YAML
fixtures/           reference inputs and expected outputs for tests
```

Imports only go down this list's arrows: `fountain` ← `layout` ← `pdf`, `templates` ← `layout`, and the apps use the packages. Packages never import from apps. The packages must run unchanged in the browser and in Node ([ADR 0003](adr/0003-typescript-end-to-end.md)), which is why `tsconfig.base.json` sets `"types": []` (no Node or DOM globals unless a package opts in).

| Path | What it holds | Why it is there |
|---|---|---|
| `packages/fountain/src/` | `parse.ts` (whole-script parser), `incremental.ts` (re-parse only around an edit), `lines.ts` (split into logical lines, hiding notes and boneyard), `emphasis.ts` (`*italic*`, `**bold**`, `_underline_`), `markers.ts` + `import.ts` (recognise and strip typed (MORE)/(CONT'D)), `debug.ts` (line-by-line type listing for `pagework parse`), `elements.ts` (the output types) | One parser for every consumer. Its output models screenwriting concepts, not Fountain syntax |
| `packages/templates/` | `schema.json` (JSON Schema for a template file), `src/loader.ts` (parse YAML, validate, resolve `extends`, convert lengths to points), `src/types.ts` (the resolved `Template`) | Formats are data, not code ([ADR 0007](adr/0007-templates-as-data.md)) |
| `packages/layout/src/` | `blocks.ts` (elements → printable blocks: wrapping, case, scene numbers, character-continued), `paginate.ts` (blocks → pages: breaks, (MORE)/(CONT'D), page numbers), `title.ts` (title page), `wrap.ts`, `fonts.ts` (character width), `text.ts` (draw pages as text for tests), `model.ts` (output types) | The single source of page breaks for the editor and the PDF |
| `packages/pdf/` | `src/render.ts` (PageModel → PDF), `src/ttf.ts` (reads font metrics), `fonts/` (Courier Prime, four styles, with its OFL licence) | PDF output that runs in Node and the browser |
| `apps/cli/src/` | `main.ts` (argument parsing, exit codes), `export.ts` (read file and templates, run the pipeline, write the PDF) | Export without a browser; also the reference for the committed sample PDFs |
| `apps/web/src/` | `main.ts` + `App.svelte` (mount and screen layout), `components/` (toolbar, menus, navigator, status bar, dialogs), `editor/` (everything CodeMirror: parsing state, element-first editing, decorations, page edges, autocomplete), `files/` (open/save, drafts in IndexedDB, PDF and print), `lib/` (shared app state and helpers), `i18n/` (all interface text), `styles/` (design tokens and the page CSS) | The 0.2 editor |
| `apps/web/build/` | `templates.ts` (Vite plugin: resolves `templates/` at build time into a virtual module), `headers.ts` (security headers and `_headers`), `bundle-size.ts` (JS budget check) | Keeps the YAML parser and schema validator out of the browser; makes the browser enforce "talks to its own server only" |
| `apps/web/test/`, `apps/web/e2e/` | Unit tests (Vitest, in Node) and browser tests (Playwright) | |
| `templates/` | `base/screenplay.yaml` (shared rules), `screenplay-us.yaml`, `screenplay-a4.yaml` | Top level on purpose, so non-programmers can find them |
| `fixtures/fountain/` | One `.fountain` per Fountain 1.1 guide section + expected `.json` element list | Parser golden files. Edit the JSON by hand; never regenerate it from the parser (see its README) |
| `fixtures/layout/` | `<template id>/<name>.fountain` + expected `.txt` page picture; `templates/` holds test-only templates with short pages | Layout golden files |
| `fixtures/sample-script.*` | An original sample script, its page pictures per template (`.txt`, snapshot), its PDFs (compared byte for byte) and `pdf-images/` (rasterised pages, compared by pixel) | End-to-end reference output |
| `docs/` | This file, design, templates, deployment, ADRs, tour, how-to, known issues | |
| `wrangler.jsonc`, `.github/workflows/` | Cloudflare Worker config; CI and deploy workflows | See [DEPLOYMENT.md](DEPLOYMENT.md) |

The marketing site `pagework.dev` is a separate repository (`pagework-dev/website`): static HTML and CSS with its own README and DESIGN.md. Nothing in this repository depends on it.

## How the main operations flow

### 1. A keystroke

This is the hot path, with a 16 ms budget (Part 2, Performance budgets). Everything here is incremental.

1. CodeMirror receives the input. `typingInput` (`apps/web/src/editor/input.ts:40`) upper-cases it if the line is a character cue, and dispatches a transaction.
2. Before the transaction is applied, the transaction filter `keepChosenTypes` (`apps/web/src/editor/intents.ts:126`) runs. It asks the incremental parser what the new text reads as (`updateParsed`, `editor/script.ts:40`, which calls `updateScript` in `packages/fountain/src/incremental.ts:128`). Then `normalise` (`editor/normalise.ts:83`) compares each re-parsed line with the element the writer chose for it (`intentResolver`, `intents.ts:98`) and adds or removes Fountain forcing markers (`.`, `!`, `@`, `>`, `~`) so the parser reads the chosen element. The marker changes are appended to the same transaction, so one undo removes both.
3. The state field `scriptField` (`editor/script.ts:57`) updates the `ParsedScript`. `updateParsed` remembers its last call, so the parse done in step 2 is reused rather than repeated.
4. The view updates. `linePlugin` (`editor/view.ts:343`) re-decorates only the changed lines in view: a line class per element (`pw-action`, `pw-character`…), hidden markers, emphasis, notes. `separatorField` (`view.ts:482`) hides the empty line between paragraphs. `suggestionField` (`editor/suggest.ts:116`) computes an inline autocomplete. Page edges are not recomputed; they are mapped through the edit.
5. The update listener in `components/Editor.svelte` calls `textChanged()` (`lib/document.svelte.ts:103`), which marks the script changed and schedules a draft write, and `report()`, which updates `session` (current element, scene, page) for the toolbar and status bar.

### 2. Counting pages after typing pauses

1. The `pagination` view plugin (`editor/pagination.ts:15`) restarts a 300 ms timer on every change (`PAGINATION_DELAY_MS`).
2. When it fires it calls `paginate(elements, template)` (`packages/layout/src/paginate.ts:64`). That calls `buildBlocks` (`layout/src/blocks.ts`) to turn elements into blocks, then places blocks on pages, splitting speeches with (MORE)/(CONT'D) by the template's rules, and adds page numbers and the title page.
3. `pageMap` (`editor/pages.ts:140`) translates the page model's source points back into document positions (`positionOf`, `pages.ts:86`): where each page starts, the (MORE) and repeated cue at each break, and which cues get a (CONT'D) decoration.
4. The map is dispatched as the `setPageMap` effect. `pageEdgeField` in `view.ts` draws page edges (page view) or "Page n" markers (reflow view); `linePlugin` rebuilds in view. The callback `onPages` updates the page count and scene list in `session`.

The paginator runs on the main thread, not in a worker; on the reference 120-page script it takes about 90 ms with the CPU throttled 4×.

### 3. Opening a file

1. File › Open (`components/FileMenu.svelte`) or Ctrl/Cmd+O (`lib/shortcuts.ts`, handled in `App.svelte`) calls `openScript` (`lib/document.svelte.ts:200`).
2. `readyToReplace` (`document.svelte.ts:183`) asks "Save the changes first?" through `doc.question`, which `components/SaveQuestion.svelte` shows as a modal dialog.
3. `chooseScript` (`files/system.ts:75`) uses the File System Access API where the browser has it (so Save can write back to the same file), otherwise a hidden `<input type="file">`.
4. `importScript` (`files/import.ts:20`) normalises line endings and strips typed continuation markers ([ADR 0011](adr/0011-continuation-markers-render-only.md)) with `removeContinuationMarkers` (`packages/fountain/src/import.ts:16`).
5. `begin` (`document.svelte.ts:138`) calls `loadText` (`lib/editor-view.ts:24`), which reaches the `load` function registered by `Editor.svelte`: it replaces the CodeMirror state (fresh undo history) and re-applies the current template, layout and "Show Fountain" settings.

Save and Save as (`document.svelte.ts:282`, `:287`) write through the file handle, or fall back to a download.

### 4. Exporting a PDF

In the browser: `exportPdf` (`lib/document.svelte.ts:339`) → `pdfOfScript` parses the current text → `makePdf` (`files/pdf.ts:28`) loads `@pagework/pdf` and the four font files on demand (a separate chunk, so it is not in the editor's JS budget) → `paginate` → `renderPdf` (`packages/pdf/src/render.ts:81`) → the bytes are saved through a file handle or a download. Print (`printScript`) builds the same PDF and opens the browser's print dialog on it in a hidden frame (`printPdf`, `files/pdf.ts:57`), so printed pages match exported ones.

On the command line: `pnpm pagework export script.fountain --template screenplay-a4 -o out.pdf` → `run` (`apps/cli/src/main.ts:51`) → `exportPdf` (`apps/cli/src/export.ts:56`): strip markers, parse, read every YAML file under `templates/`, `resolveTemplate`, `paginate`, `renderPdf`, write the file.

`renderPdf` embeds only the glyphs used (fontkit subsetting), with fixed subset tags and no dates, so the same script always gives the same bytes. Characters Courier Prime lacks print as `?` and are reported.

### 5. Autosave and restore

1. `textChanged` schedules the draft with `draftWriter` (`files/drafts.ts:122`): 250 ms after the last change, or at once when the page is hidden. The draft is built lazily (a function is passed), so the whole text isn't copied on each keystroke.
2. The draft (`Draft`, `drafts.ts:7`) goes to IndexedDB (`indexedDbDrafts`, `drafts.ts:62`); only the newest 10 are kept. The status bar shows "Changes kept in this browser".
3. On the next visit, `startDocument` (`document.svelte.ts:111`) opens IndexedDB and `draftToOffer` picks the newest draft with unsaved work; `components/NoticeBar.svelte` offers to restore it.
4. Where IndexedDB fails (some private windows), an in-memory store stands in, the writer is told, and the browser warns before the tab closes.

### 6. Templates reaching the browser

At build time (and on file change in `pnpm dev`), `templatesPlugin` (`apps/web/build/templates.ts:41`) reads `templates/`, validates and resolves every non-base template, and serves them as JSON through the virtual module `virtual:pagework-templates` (typed in `apps/web/src/virtual.d.ts`). `lib/templates.ts` picks the default (US Letter for US, CA, MX and PH locales, A4 elsewhere). The browser never loads YAML or the schema validator.

## Data models

```
Fountain text ──parse──▶ Element[] ──buildBlocks──▶ Block[] ──paginate──▶ PageModel ──renderPdf──▶ PDF
                  ▲                     ▲                                    │
             ParsedScript           Template ◀── resolveTemplate(YAML)       └──pageMap──▶ PageMap (editor)
           (incremental)
```

| Type | Defined in | What it is |
|---|---|---|
| `Element` | `packages/fountain/src/elements.ts:120` | A union of 14 element types (`scene_heading`, `action`, `character`, `dialogue`, `parenthetical`, `lyrics`, `transition`, `centered`, `page_break`, `section`, `synopsis`, `note`, `boneyard`, `title_page`), told apart by `type`. Each has `lines: [first, last]` (1-based source lines). Text is `Span[]` (runs with `bold`/`italic`/`underline`) with Fountain syntax already removed. A `Character` has `name`, `extensions` (such as `V.O.`) and `dual` |
| `ParsedScript` | `packages/fountain/src/incremental.ts:24` | The text, its lines and its elements, plus `reparsed` (which lines the last update re-read). This is what the editor keeps in `scriptField` |
| `TemplateFile` / `Template` | `packages/templates/src/loader.ts`, `types.ts:84` | A template as written (YAML, lengths with units, `extends`), and as resolved (merged, every length in points, every element style filled in) |
| `Block`, `Speech`, `RowGroup` | `packages/layout/src/blocks.ts` | Internal to layout: printable lines that don't yet have a page. A `Speech` keeps its cue separate so it can be repeated with (CONT'D) after a split |
| `PageModel` → `Page` → `PageLine` | `packages/layout/src/model.ts` | The output: page size, font, and per page a list of lines with `x`, `y` (points from the top-left), `spans`, `role`, an optional `source` (`SourcePoint`: line and printed column) and an optional `marker` such as "(CONT'D)" |
| `PageMap`, `PageBreak` | `apps/web/src/editor/pages.ts` | The page model translated to editor positions, for drawing page edges and the status bar |
| `Pending`, `chosenTypes` | `apps/web/src/editor/intents.ts` | The element the writer chose for an empty line (Fountain can't store it until there is text), and the elements chosen in a transaction |
| `Draft` | `apps/web/src/files/drafts.ts:7` | The safety copy in IndexedDB: id, text, file name, template id, unsaved flag, time |
| `doc`, `session` | `apps/web/src/lib/document.svelte.ts:62`, `lib/session.svelte.ts:51` | Svelte reactive state: the file and save state, notices and questions (`doc`); template, scenes, page count, current element, view settings (`session`) |

There is no database yet. The planned tables are in Part 2, Data model, and the first ones arrive with pull request 16 (see STATUS.md).

## External dependencies

Exact versions are pinned in each `package.json`; licences are in `THIRD_PARTY_NOTICES.md`. New dependencies need the maintainer's agreement first (AGENTS.md).

| Dependency | Used by | Why it exists |
|---|---|---|
| `@codemirror/state`, `@codemirror/view`, `@codemirror/commands` | `apps/web` | The text editor ([ADR 0009](adr/0009-frontend.md)): plain-text editing with decorations suits Fountain as the source ([ADR 0004](adr/0004-fountain-as-source.md)), handles long documents and on-screen keyboards. `commands` gives undo history and the default keymap |
| `svelte` | `apps/web` | The interface around the editor ([ADR 0009](adr/0009-frontend.md)); compiles to small direct DOM updates |
| `pdf-lib` | `packages/pdf` | Writes PDF files, in Node and the browser |
| `@pdf-lib/fontkit` | `packages/pdf` | Lets pdf-lib embed TrueType fonts as subsets |
| `yaml` | `packages/templates` | Reads template files (YAML is friendlier to hand-edit than JSON, ADR 0007) |
| `@cfworker/json-schema` | `packages/templates` | Validates template files against `schema.json`; small and runs anywhere |
| Courier Prime (files, not a package) | `packages/pdf/fonts` | The script font, on screen and embedded in PDFs (SIL OFL) |
| TypeScript, Vite, Vitest, `@sveltejs/vite-plugin-svelte`, `svelte-check` | dev | Type checking, the dev server and build, unit tests |
| ESLint + `typescript-eslint`, Prettier + `prettier-plugin-svelte` | dev | Lint (strict, type-aware) and formatting |
| `@playwright/test` | dev | Browser tests and performance budgets |
| `@types/node` | dev | Node types for the CLI and build scripts only |
| poppler (`pdftoppm`) | tests | Rasterises PDFs for the image comparison test (`apps/cli/test/pdf-images.test.ts`) |
| Wrangler (run with `npx`, not installed) | deploy | Publishes `apps/web/dist` to the Cloudflare Worker `pagework-app` |

Runtime requirements: Node 26 (`.node-version`, `engines`), pnpm 12 (`packageManager`). The TypeScript sources run directly under Node with type stripping, so the CLI has no build step; that is why `tsconfig.base.json` sets `erasableSyntaxOnly` (no enums, namespaces or parameter properties) and relative imports name the `.ts` file.

# Part 2: The design

The original architecture, kept as written. Not built yet: `apps/server`, `packages/fdx`, Yjs storage, accounts, teams, sharing, snapshots, the database. Built: the parser, templates, layout, PDF, and the browser editor working with local files.

## Overview

Pagework is one server process and one browser app, shipped as one Docker image.

```
 Browser (apps/web)                         Server (apps/server)
 ┌───────────────────────────────┐          ┌────────────────────────────┐
 │ Svelte UI                     │          │ HTTP API (Hono)            │
 │ CodeMirror 6 editor           │  HTTPS   │ Auth, orgs, permissions    │
 │ Yjs document ◄────────────────┼──────────┼► Yjs document store        │
 │ IndexedDB copy (offline, v2)  │ (WS, v2) │ PDF / FDX export           │
 │                               │          │ SQLite or PostgreSQL       │
 │  uses: fountain, layout       │          │  uses: fountain, layout,   │
 └───────────────────────────────┘          │        pdf, fdx            │
                                            └────────────────────────────┘
```

The browser and the server run the same parser and the same pagination engine. That is the central design constraint: the page count in the editor and the page count in the exported PDF come from one piece of code ([ADR 0003](adr/0003-typescript-end-to-end.md)).

## Repository layout

A pnpm workspace.

| Path | Contents |
|---|---|
| `packages/fountain` | Fountain parser. Text in, typed element list out. Incremental: re-parses only the changed region. No DOM, no Node APIs. |
| `packages/layout` | Pagination engine. Element list plus a template in, page model (lines with positions, page breaks, (MORE)/(CONT'D), scene numbers) out. Pure functions. |
| `packages/templates` | Template schema, loader, `extends` resolution and validation. |
| `templates/` | The built-in templates as YAML files. Top level on purpose, so they are easy to find and edit. |
| `packages/pdf` | Renders a page model to PDF with pdf-lib and an embedded Courier Prime. Runs in Node and in the browser. |
| `packages/fdx` | Final Draft `.fdx` import and export. |
| `apps/server` | HTTP API, auth, database, document storage, export endpoints, static file serving for the web app. |
| `apps/web` | The browser app: Svelte 5 and CodeMirror 6. |
| `fixtures/` | Reference scripts and expected output (element lists, page models, PDFs) used by tests. |
| `docs/` | This documentation. |

Dependency direction is strictly one way: `fountain` ← `layout` ← `pdf`, and both apps depend on the packages, never the reverse. Packages never import from apps.

## The document

### Source of truth

A script's text is Fountain ([ADR 0004](adr/0004-fountain-as-source.md)). The editor edits Fountain text directly; formatting is applied on screen by decorating the text, not by converting it into a different structure.

Pagework adds a small number of extensions for stage plays and production features. Every extension is written so that other Fountain apps degrade gracefully: they see a note, a section or a boneyard comment, never broken formatting. Extensions are listed in `docs/TEMPLATES.md` and versioned with the template schema.

### Editing behaviour

Fountain is the storage format, not the interface. Writers see and edit a formatted script page and work the way they do in Final Draft; they never need to know Fountain syntax. This is a requirement, not a nice-to-have.

**Element-first editing.** Every line has an element type (scene heading, action, character, parenthetical, dialogue, transition, and the stage equivalents). The writer chooses the type with the keyboard, the toolbar or the touch element bar; the editor writes whatever Fountain is needed to make the text parse as that type.

**The editor owns the markers.** Fountain decides some types by inference (a line in capitals followed by text is a character) and others by marker characters (`.` forces a scene heading, `@` a character, `!` action, `>` a transition). The editor:

- adds a forcing marker whenever inference alone would give the wrong type, and removes it when it's no longer needed;
- hides markers in the formatted view, so the writer sees `INT. KITCHEN - NIGHT`, not `.int. kitchen - night`;
- shows case as the template displays it (character cues and scene headings in capitals) while keeping what the writer typed;
- re-checks the surrounding lines after every edit, so typing in one line can never silently change the type of the line after it.

The rule the tests enforce: **the element type the writer chose is the type the parser reads back**, for every element, after any edit, paste, undo or import.

**Keyboard flow.** Enter and Tab move between elements in the standard screenwriting sequence; the exact mapping is in `docs/DESIGN.md`. Autocomplete offers character names, scene heading prefixes (INT., EXT.), locations, times of day and transitions already used in the script.

**Paste.** Text pasted from Fountain files, Final Draft, PDFs or plain email keeps its element types where they can be recognised. Anything ambiguous becomes action, never a guessed type that changes later lines.

**Continuation markers are never in the text** ([ADR 0011](adr/0011-continuation-markers-render-only.md)). `(MORE)`, `(CONT'D)` and `CONTINUED:` are added by the paginator when rendering, according to the template, and shown in the editor as decorations that can't be edited. Paste and import strip them; extensions that are content, such as `(V.O.)` and `(O.S.)`, are kept.

**Source view.** A "Show Fountain" toggle displays the raw text with light syntax colouring, for writers who prefer it. Both views edit the same document.

### Storage

Each script is stored as a Yjs document from the first version ([ADR 0005](adr/0005-yjs-from-day-one.md)), with a plain Fountain copy saved alongside it on every save.

- The Yjs state is what the editor loads and syncs. It makes offline editing and real-time co-writing additions rather than rewrites.
- The plain Fountain copy is what search, export, snapshots and backups use. A user can always get their script out as a `.fountain` file, even if Yjs state were lost.

### Snapshots

A snapshot is a named, immutable copy of the Fountain text at a point in time, with the user who took it. Comparing snapshots is a text diff mapped onto scenes. Automatic snapshots are taken before imports, restores and large deletions.

## Data model

All tables that hold user content carry `org_id`, from the first migration ([ADR 0008](adr/0008-deployment-modes.md)). Every query that reads user content filters by the caller's organisation in one shared query helper, and tests check that no route can read across organisations.

| Table | Purpose |
|---|---|
| `users` | Account: email, display name, password hash (argon2id), status (active, disabled, invited, locked), instance role (admin, user), must-change-password flag, two-factor secret (encrypted), last sign-in, created date |
| `sessions` | Server-side sessions; the cookie holds only a random ID. Revocable per user. |
| `password_resets` | Single-use reset tokens (stored hashed), with expiry and who issued them |
| `groups`, `group_members` | Version 2: named groups of users within an organisation, granted access to projects together |
| `orgs` | Organisation. Personal mode creates exactly one. |
| `memberships` | `user_id`, `org_id`, `role` (owner, admin, writer, commenter, reader) |
| `invites` | Pending invitations with expiry |
| `projects` | A container for related scripts (a feature, a series, a season) |
| `scripts` | Title, template ID, page size, owner, project, timestamps |
| `script_state` | Current Yjs state (binary) and current Fountain text |
| `script_snapshots` | Named Fountain copies |
| `comments` | Anchored to a text range by Yjs relative positions, threaded |
| `audit_log` | Who did what, to which script or account, and when. Includes every admin action. |

Permissions are checked on the server for every request. The browser hides controls a user cannot use, but never enforces anything.

## Deployment modes

One codebase, one image, chosen by configuration ([ADR 0008](adr/0008-deployment-modes.md)).

| Mode | Who it's for | Differences |
|---|---|---|
| `personal` | One writer on their own server | One account, created at first run. One organisation. No sign-up, no invites. Login is still required. |
| `team` | A writing room, company or theatre group | Organisations, invitations, roles, audit log. Sign-up off by default; admins invite. |
| `hosted` | The paid service run by Thorngate | `team` plus public sign-up, quotas and billing. Billing sits behind an interface; the self-hosted modes never load it. |

Changing from `personal` to `team` is supported and keeps all data. Going back is not.

## User administration

Team mode includes an administration console following the conventions of directory tools such as Active Directory: a table of accounts, a detail pane per account, status as words, and bulk actions. It borrows the conventions, not the look ([ADR 0012](adr/0012-instance-and-org-admins.md)).

### Two levels of admin

| | Instance admin | Organisation admin |
|---|---|---|
| Exists in | `team` mode (self-hosted). In `hosted` mode, only the operator. | `team` and `hosted` |
| Manages | Every account on the server | Membership of their organisation |
| Can | Create, disable, enable and delete accounts; send password resets; force sign-out; require a password change; unlock; reset two-factor; promote other instance admins | Invite and remove members; change members' roles; transfer scripts between members |
| Cannot | See or choose anyone's password | Change anything about an account itself (its password, status or two-factor), because the account may belong to other organisations |

The first account created on a new server is the first instance admin. The server always keeps at least one active instance admin; the last one can't be disabled or demoted.

### Account statuses

- **Active:** can sign in.
- **Invited:** has been sent an invitation and has not yet set a password.
- **Locked:** too many failed sign-ins. Unlocks automatically after a delay, or straight away by an admin.
- **Disabled:** can't sign in. All sessions end immediately. Scripts, comments and history are kept.

Deleting an account requires its scripts to be transferred to another member first, so no one's work disappears with an account.

### Password resets

Admins never see or set passwords.

- **With SMTP configured:** "Send password reset" emails the user a single-use link.
- **Without SMTP, or in person:** "Create reset link" gives the admin a single-use link to hand over. It expires after 24 hours, and the user sets their own password when they use it.
- Users can request their own reset from the sign-in page when SMTP is configured.
- Reset tokens are stored hashed, used once, and invalidate all of the account's existing sessions when used.

### The console

- **Users table:** name, email, status, instance role, organisations, last sign-in. Search, filter by status and organisation, sort by any column. Bulk actions: disable, enable, resend invitation, send password reset.
- **Detail pane:** account details, membership list, recent activity from the audit log, and the actions above.
- Every admin action is written to the audit log with who did it and when.

## Requests and sync

**Version 1:** the editor saves Yjs updates to the server over HTTP, batched (about one request per second while typing, plus on blur and page hide). The server merges the updates, writes the new state, regenerates the Fountain copy, and returns.

**Version 2:** a WebSocket sync channel (Yjs protocol) for real-time co-writing, presence and live comments, plus an IndexedDB copy of open scripts so writing continues offline and merges when the connection returns. Because the stored format is already Yjs, neither needs a data migration.

## Export and import

- **PDF:** produced by `packages/pdf` from the same page model the editor shows. Server-side by default; in the browser when offline.
- **Fountain:** the plain text copy, with Pagework extensions kept.
- **Final Draft (.fdx):** import maps FDX paragraph types to Fountain elements; export does the reverse. Anything that can't round-trip is reported to the user, never silently dropped.
- **Word (.docx):** export only in version 1, built from the page model with styles per element type, so the document stays editable in Word. Word lays out pages itself, so page breaks can differ slightly from the PDF; the export dialog says so. (`.docx` import arrives with script conversion.)
- **Print:** generates the PDF and opens the browser's print dialog on it, so printed pages always match exported pages. The editor view itself is never printed.
- **Export everything:** one archive containing every script the user can access, as Fountain and PDF, plus a manifest. Available to every user, in every mode.
- **Not supported:** Fade In's `.fadein` format. Fade In imports FDX and Fountain, which covers moving scripts to and from it.
- Import never overwrites. It creates a new script, or a new snapshot of an existing one.
- Import and export never contain continuation markers ([ADR 0011](adr/0011-continuation-markers-render-only.md)).

## Sharing (version 2)

View-only links for sending a script to readers outside the organisation, such as competitions, producers or a cast.

- A link is issued to a named recipient, can expire, can be revoked, and records when it was opened.
- The reader sees rendered pages with no download, print or export controls. Optionally, pages are served as images so the text can't be selected; this is off by default because it makes the script unreadable to screen readers.
- Every page carries a visible watermark with the recipient's name, plus an invisible per-link mark, so a leaked copy can be traced.
- Share pages send `noindex` and AI-training opt-out headers (`noai`, TDM reservation). These only deter crawlers that respect them.
- What this cannot do, and the interface says so plainly: stop someone photographing or screenshotting the screen. Watermarking is the real protection; it makes leaks traceable, not impossible.

## Privacy

- **No telemetry.** Pagework does not collect usage statistics, crash reports or analytics, and makes no network requests other than to the server it is served from and any SMTP server the admin configures. Diagnostic counts (such as unresolved lines in script conversion) are stored locally and never sent anywhere.
- Fonts and all front-end assets are self-hosted in the image; nothing loads from a CDN.

## Interface text and spelling

- **All interface text lives in translation files** from the first screen, with English (Australian) as the source. Components never contain literal user-facing strings. Shipping other languages is later work; making it possible is not.
- **Spellcheck** uses the browser's built-in checker in the writer's chosen language. Each script has its own dictionary, which automatically includes the script's character names and locations so they aren't flagged.

## Upgrades

- Database migrations run automatically on start-up, in order, inside a transaction where the database allows it.
- Before running migrations, the server writes a backup of the SQLite file (or refuses to start on PostgreSQL until the admin confirms a backup, via an environment variable).
- Each release's notes list its migrations and any manual steps. Downgrades are not supported; restore the backup instead.

## Authentication

- Email and password, argon2id hashing, server-side sessions in an HttpOnly, Secure, SameSite=Lax cookie.
- Rate limiting on sign-in and password reset; accounts lock after repeated failed sign-ins.
- Two-factor authentication with an authenticator app (TOTP) and single-use recovery codes, in 1.0. Instance admins can require it for everyone.
- Version 2: OpenID Connect sign-in, for self-hosters using Authentik, Keycloak and similar.
- Email (invitations, password resets) via SMTP settings. Without SMTP, admins get copyable single-use links instead (see User administration).

## Configuration

Environment variables only, documented in one place (`docs/CONFIGURATION.md`, written with the server). Required: `PAGEWORK_MODE`, `PAGEWORK_SECRET`, `PAGEWORK_URL`. Database defaults to SQLite in the `/data` volume; set `DATABASE_URL` to use PostgreSQL ([ADR 0006](adr/0006-database.md)).

## Performance budgets

Measured in CI with Chromium's CPU throttled 4×, as a stand-in for the reference device (a low-end Chromebook with 4 GB of RAM). A change that breaks a budget fails the build.

| Measure | Budget |
|---|---|
| Open a 120-page script and show the first page | under 1 s |
| Keystroke to screen update, 120-page script | under 16 ms (one frame) |
| Full re-pagination of a 120-page script | under 150 ms, off the keystroke path |
| JavaScript for the editor screen, compressed | under 150 KB |
| Server memory at idle, personal mode | under 100 MB |

On the keystroke path: parse the changed lines, update decorations. Pagination runs after typing pauses, or in a worker.

## Testing

- **Parser:** golden files. Each fixture is a `.fountain` file with the expected element list next to it, including every example from the Fountain specification.
- **Layout:** fixtures with expected page breaks and line positions. Reference scripts are checked against known page counts.
- **PDF:** rendered pages compared to reference images, with a small tolerance.
- **Templates:** every template renders the standard sample script; the output is snapshot-tested so a template change can't silently move a page break.
- **Server:** API tests against both SQLite and PostgreSQL, including cross-organisation access tests.
- **Web:** Playwright tests on Chromium and WebKit (for iPad Safari), at 375 px, 768 px and 1280 px wide.

## Browser support

The last two versions of Chrome, Edge, Firefox and Safari, including iPadOS Safari. ChromeOS on low-end hardware is the performance reference.
