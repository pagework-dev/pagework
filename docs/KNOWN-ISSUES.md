# Known issues

Hacks, fragile areas, dead code, gaps in testing and things worth refactoring, ranked by risk. None of these is fixed here: this is a list to work from. Found by reading the whole codebase and running every check on 2026-11-23.

When you fix one, delete its entry in the same pull request. When you find one, add it.

**Risk** means: how likely it is to hurt a writer (lost work, wrong pages) or the next person changing the code.

## High

### 1. The keystroke budget is not met
`apps/web/e2e/perf.spec.ts:135` requires under 16 ms of work per keystroke on a 120-page script with the CPU throttled 4×. Measured on 2026-11-23: median 19.8 ms (range 15.4 to 55.9). CI runs the budgets in their own job with `continue-on-error: true` (`.github/workflows/ci.yml:52`), so a regression is only a warning. ARCHITECTURE.md calls the budgets requirements and ROADMAP.md says they are enforced from 0.3. Every keystroke runs the incremental parse up to twice (filter and field share a one-entry cache, `apps/web/src/editor/script.ts:32`), `normalise` (up to three passes, `apps/web/src/editor/normalise.ts:93`), and re-decoration of changed lines in view (`apps/web/src/editor/view.ts:343`). The other two budgets pass: open 502 ms (budget 1 s), re-paginate 91 ms (budget 150 ms); JS for the editor screen is 124.7 KB of 150 KB.

### 2. The template measurements are unverified
Almost every value in `templates/base/screenplay.yaml`, `templates/screenplay-us.yaml` and `templates/screenplay-a4.yaml` is marked `UNVERIFIED`: indents, widths, margins, spacing, keep-with-next, minimum lines around a dialogue split, title page positions. Accurate page counts are the product's central promise (README, ADR 0003), and they depend on these numbers. TEMPLATES.md requires checking them against reference scripts with known page counts before release; there is no such test yet (ARCHITECTURE.md Part 2, Testing: "Reference scripts are checked against known page counts").

### 3. A failed PDF write is not reported
`exportPdf` in `apps/web/src/lib/document.svelte.ts:365` awaits `writeToHandle(target, blob)` with no `catch`. If writing fails (disk full, permission revoked), the promise rejects unhandled: `doc.busy` is reset by the `finally`, but the writer sees no notice and may believe the PDF was saved. `writeScript` (same file, `:258`) handles the same failure properly and is the pattern to copy.

### 4. The File System Access path has no browser test
Every browser test deletes `showOpenFilePicker` and `showSaveFilePicker` (`apps/web/e2e/files.spec.ts:14-15`, `perf.spec.ts:22-23`, `security.spec.ts:12-13`), so the tests always use the file input and download fallback. Chrome and Edge, the main browsers, use the other path: opening with a handle, Save writing back to the same file, Save as, cancelling a picker, and write errors (`apps/web/src/files/system.ts`, `lib/document.svelte.ts:258-309`). None of it is tested.

## Medium

### 5. Browser coverage is narrower than the plan
ARCHITECTURE.md (Part 2, Testing; Browser support) promises Playwright on Chromium and WebKit, with iPadOS Safari supported and the on-screen keyboard checked. `apps/web/playwright.config.ts` runs Chromium only, emulating tablet and phone sizes. The touch element bar's keyboard positioning (`apps/web/src/components/ElementBar.svelte:16-25`, `visualViewport`) and printing from a frame (`apps/web/src/files/pdf.ts:57`) are the parts most likely to differ on Safari.

### 6. Template fields that do nothing
- `pagination.scene_continued` (ADR 0011, kind 3: `CONTINUED:` / `(CONTINUED)`) is in the schema and resolved into `Template.pagination.sceneContinued` (`packages/templates/src/loader.ts:348`), but `packages/layout` never reads it. Setting `enabled: true` silently has no effect.
- Stage templates: the schema accepts `act_heading` and `stage_direction`, and TEMPLATES.md lists `base/stage.yaml`, `stage-us.yaml` and `stage-uk-au.yaml`, but none exist and `paginate` throws for `kind: stage` (`packages/layout/src/paginate.ts:69`). Planned for 1.0.

### 7. The same lists are repeated in many files
Adding an element type means editing about a dozen lists that must agree: `packages/fountain/src/elements.ts`, `packages/templates/src/types.ts` (`ScreenplayElementName`), `packages/templates/src/loader.ts` (`SCREENPLAY_ELEMENTS`), `packages/templates/schema.json`, `packages/layout/src/model.ts` (`LineRole`), `apps/web/src/editor/elements.ts` (`SCRIPT_ELEMENTS`, three tables, `LEADING_MARKER`), `apps/web/src/editor/view.ts:52` (`STYLED_ELEMENTS`), `apps/web/src/editor/commands.ts:175` (`writerElement` spells the list out again instead of using `isScriptElement`), `apps/web/src/components/ElementBar.svelte` (`SHORT`), `apps/web/src/styles/editor.css`, and `i18n/en-AU.json`. TypeScript catches most omissions through `Record<…>` types, but not the CSS, the schema or `writerElement`. HOWTO.md lists them in order.

### 8. Forcing markers are known in three places
The parser's rules (`packages/fountain/src/parse.ts:153-191`), the editor's `LEADING_MARKER`, `withMarker` and `stripMarker` (`apps/web/src/editor/elements.ts:120-245`), and the hidden-range logic in `lineSyntax` (`elements.ts:136`) must agree on every marker. Nothing shares the definitions; the core-rule fuzz test (`apps/web/test/core-rule.test.ts`) is what catches a disagreement.

### 9. Pagination runs on the main thread
`apps/web/src/editor/pagination.ts:47` runs the whole paginator 300 ms after typing stops: about 90 ms on the throttled reference script, during which the editor can't respond. ADR 0009 allows "after typing pauses or in a Web Worker"; this meets the letter, but a writer who resumes typing just as it runs will feel it, and the cost grows with script length.

### 10. Doc drift
- `docs/TEMPLATES.md`: `pnpm templates:preview` doesn't exist (step 4 of "Writing a new template"); the stage templates in "Where templates live" don't exist (see 6).
- `docs/DESIGN.md`, "Anchor per screen": "The app opens to the script list". There is no script list yet; the app opens to the editor (the script list comes with the server, 0.3).
- `docs/ARCHITECTURE.md` Part 2, Configuration, points to `docs/CONFIGURATION.md`, which arrives with pull request 16.
- `package.json` says `"engines": { "node": ">=26" }`, but pnpm doesn't enforce it, and everything on `main` currently passes on Node 22.23. The server in pull request 16 needs Node 26 (`node:sqlite`, `crypto.argon2`), so don't rely on older versions working.
- `.github/workflows/ci.yml:37` refers to "pull request 12" without a link.

## Low

### 11. Dead or redundant code
- `canWriteFiles` (`apps/web/src/files/system.ts:44`) is exported and never used.
- `Speech.name` (`packages/layout/src/blocks.ts:261`, declared in the `Speech` interface) is set and never read; the continued-speaker check uses its own `name` variable.
- `FontInfo` fields `bbox`, `capHeight`, `italicAngle`, `isFixedPitch`, `weightClass` (`packages/pdf/src/ttf.ts`) are read from the font but unused by the renderer (probably left over from embedding the fonts by hand, before the switch to fontkit subsetting in git history). Only a test reads `isFixedPitch`.
- `typeSpec` (`apps/web/src/editor/input.ts:29`) is used only by tests; it duplicates the body of `typingInput` (`:40`), so the tests exercise a copy of the real input handler rather than the handler itself.
- `PageEdgeWidget.estimatedHeight` (`apps/web/src/editor/view.ts:561`) returns `-1`, which is CodeMirror's default.

### 12. Duplicated helpers
- The `templates/` directory walk: `readTemplates` (`apps/cli/src/export.ts:25`) and `builtInTemplates` (`apps/web/build/templates.ts:19`).
- The title page's title as one line: `apps/cli/src/export.ts:77-83` and `scriptTitle` (`apps/web/src/files/import.ts:32`).
- Binary search for the element at a line: `firstEndingAtOrAfter` (`packages/fountain/src/incremental.ts:79`) and `elementIndexAt` (`apps/web/src/editor/lines.ts:7`); and three "element type at line" helpers: `lineKind` (`lines.ts:31`), `lineKindAt` (`apps/web/src/editor/intents.ts:82`), `kindAt` (`apps/web/src/editor/normalise.ts:41`).
- Line-ending normalisation: `normaliseNewlines` (`packages/fountain/src/lines.ts:47`, not exported from the package) and `importScript` (`apps/web/src/files/import.ts:21`).
- Mac detection by user agent: `ElementPicker.svelte:14` and `FileMenu.svelte:15`.
- The `.primary` button style: `NoticeBar.svelte:61` and `SaveQuestion.svelte:68` (a candidate for `styles/base.css`).

### 13. Interface text outside the translation file
`apps/web/src/lib/document.svelte.ts:244` and `:350` give the browser's save dialog the descriptions "Fountain" and "PDF" as literals. The interface-text test only scans `.svelte` files. Number and date formats are fixed to `en-AU` (`apps/web/src/i18n/index.ts:26`, `components/NoticeBar.svelte:5`) and the translation table is a single imported file; fine until a second language is added.

### 14. Small fragilities
- A restored draft's template may no longer exist (renamed or removed): `restoreOffer` sets `session.templateId = draft.templateId` (`lib/document.svelte.ts:159`), and `templateById` silently falls back to the first template (`lib/templates.ts:17`) while the toolbar's select holds an id it can't show.
- `startDocument` adds window and document listeners (`lib/document.svelte.ts:128-132`) and is not safe to call twice. `ElementBar.svelte:12-25` adds `matchMedia` and `visualViewport` listeners that are never removed. Harmless while each is created once per page.
- Two breakpoints: phones default to reflow below 600 px (`PHONE_WIDTH`, `lib/session.svelte.ts:25`), while the navigator becomes a sheet below 900 px (`SceneNavigator.svelte:111`, `Toolbar.svelte:67`). Probably deliberate; not written down.
- `syntaxCache` in `apps/web/src/editor/view.ts:178` empties completely when it reaches 4,000 entries, so a long script scrolled through can cause a burst of recomputation.
- The PDF renderer measures every style with the regular font's space width (`packages/pdf/src/render.ts:140`) and parses the regular font twice (`:106`, `:138`). Correct only because layout supports monospaced fonts only (`packages/layout/src/fonts.ts`).
- The page view counts one editor row per title page source line (`titleRowCount`, `apps/web/src/editor/pages.ts:242`) to draw the first page edge, which is approximate.
- The print frame and its blob URL live for ten minutes (`apps/web/src/files/pdf.ts:80`); the new-tab fallback (`:73`) runs only if `print()` throws, not if the browser silently can't print a PDF in a frame.
- `packages/fountain/src/incremental.ts:146` compares with an invisible byte-order mark inside a string literal. Now commented; editors and some tools may strip or mangle it.
- The Wrangler version is pinned in two places (`.github/workflows/deploy.yml:48`, `docs/DEPLOYMENT.md:47`).

## Critical paths without tests

Unit tests were added on 2026-11-23 for autocomplete (`apps/web/test/suggest.test.ts`), `lineSyntax` and the marker helpers (`line-syntax.test.ts`), `pageAt` and `positionOf` (`pages.test.ts`) and `t()` (`i18n.test.ts`). Still missing, roughly most important first:

1. **File System Access flows** (issue 4): open with a handle, Save to the same file, Save as, cancelled pickers, write failures, and the export write failure (issue 3).
2. **Incremental decorations equal a full rebuild.** `linePlugin` (`apps/web/src/editor/view.ts:343`) patches decorations for changed lines only; nothing checks that the patched set matches `buildLines` over the whole view after random edits (as `apps/web/test/separators.test.ts` does for separators). A mismatch would show wrong formatting until the next scroll.
3. **`pageMap`** (`apps/web/src/editor/pages.ts:140`): turning a page model into editor page breaks, (MORE) and repeated cues. Only covered indirectly by `apps/web/e2e/editor.spec.ts`. A Node unit test with a small page model would be cheap, but needs an `EditorState` with `scriptField`.
4. **Reference page counts** (issue 2): a test that real reference scripts paginate to their known counts.
5. **Footers and left/right page numbers**: the built-in templates only use a header page number on the right, so the footer branch of `pageNumberLines` (`packages/layout/src/paginate.ts`, end of file) and the other alignments are untested.
6. **Restoring drafts across template changes** (issue 14) and IndexedDB failing mid-session (`apps/web/src/files/drafts.ts`, only a fake failing store is tested).
7. **`templateVariables`** (`apps/web/src/editor/view.ts:67`): the template-to-CSS bridge; covered only by the page-view browser test.
8. **WebKit / iPad Safari** (issue 5).
