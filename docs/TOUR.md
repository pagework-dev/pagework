# A guided tour of the code

A reading order for learning this codebase, written for someone comfortable with Python and Flask.

**A note on languages.** There is no Rust in Pagework. Everything is **TypeScript** (JavaScript with types), the interface uses **Svelte 5**, and the editor is built on **CodeMirror 6**. [ADR 0003](adr/0003-typescript-end-to-end.md) explains why: the parser and paginator must run in the browser, and one implementation must serve both the editor and the PDF. So where you asked for Rust idioms, this tour explains the TypeScript, Svelte and CodeMirror idioms instead, each the first time it appears, with a Python comparison where one helps.

Line numbers were checked on 2026-11-23. If one has drifted, search the file for the name given next to it.

Before you start, get it running (details in [HOWTO.md](HOWTO.md)):

```bash
pnpm install
```

```bash
pnpm test
```

```bash
pnpm dev
```

Keep `pnpm parse <file.fountain>` handy: it prints every line of a script with the element type the parser gave it, which makes the parser easy to poke at.

## Stop 1: what a script is made of

**Read** `packages/fountain/src/elements.ts` (the whole file, 136 lines).

**Look for:** the output of the parser. Every other part of the system consumes this list, so learn the names here: `scene_heading`, `action`, `character`, `dialogue`, `parenthetical`, and so on.

**Idioms:**

- **`interface`** (`elements.ts:9`, `Span`): describes the shape of an object, like a Python `TypedDict`. It exists only for the type checker and disappears when the code runs.
- **Optional fields** `bold?: true` (`elements.ts:11`): the field may be absent. `true` as a *type* means "if present, it is exactly `true`". With `exactOptionalPropertyTypes` on (in `tsconfig.base.json`), "absent" and "present but `undefined`" are different, so code adds a field only when it has a value (see `withNotes`, `parse.ts:203`).
- **Tuple types with labels** `[first: number, last: number]` (`elements.ts:17`): a fixed-length array, like a Python `tuple[int, int]`.
- **Discriminated unions** (`elements.ts:120`, `type Element = TitlePage | SceneHeading | …`): an `Element` is exactly one of these, and the `type` field says which. This is the most important idiom in the codebase. When code checks `if (el.type === "character")`, TypeScript *narrows* `el` to `Character` inside the `if`, so `el.name` is allowed there and nowhere else. Python's closest equivalent is a `Union` of dataclasses with a `Literal` tag, matched with `match`.
- **`Element["type"]`** (`elements.ts:136`): an indexed type, "the type of the `type` field of `Element`", which is the union of all 14 strings. Saves writing the list twice.

## Stop 2: the parser

**Read** `packages/fountain/src/lines.ts`, then `packages/fountain/src/parse.ts` from `parse` (`parse.ts:317`) backwards into `parseLines` (`:331`) and `classify` (`:96`).

**Look for:** two passes. `classify` decides a kind for every line by looking at its neighbours (a cue needs an empty line before it and text after it; a transition is upper case, ends `TO:`, and stands alone). `parseLines` then groups consecutive lines of the same kind into elements and handles the empty lines between them. `lines.ts` runs first and removes notes (`[[…]]`) and boneyard (`/* … */`), which can span lines.

**Idioms:**

- **`import type { … }`** (`parse.ts:1`): imports used only as types are erased at run time. Required here (`verbatimModuleSyntax`) because Node runs these files directly by stripping the types.
- **Imports end in `.ts`** (`import … from "./emphasis.ts"`): unusual for TypeScript, and deliberate, so Node can run the source with no build step (`tsconfig.base.json`, `allowImportingTsExtensions`).
- **`const` and `let`**: `const` can't be reassigned (the object it holds can still change); `let` can. There is no `var` anywhere.
- **Arrow functions** `(line) => …`: anonymous functions, like `lambda` but allowed to have a body in `{ … }`.
- **`noUncheckedIndexedAccess`** (`parse.ts:115`): `lines[i]` has type `LogicalLine | undefined`, because an index can be out of range. So the code checks `if (line === undefined) break;` before use. You will see this pattern everywhere; it is the price of never getting `undefined is not an object` at run time.
- **`?.` and `??`** (`rangeOf`, `parse.ts:209`): `lines[0]?.first` is "`.first` if `lines[0]` exists, else `undefined`"; `x ?? 0` is "`x` unless it is `null` or `undefined`, then `0`". Unlike Python's `or`, `??` keeps `0` and `""`.
- **Regular expressions as literals** `/^(?:INT|EXT|…)[.\s]/i` (`parse.ts:37`): like `re.compile(r"…", re.I)`. The `u` flag enables Unicode classes such as `\p{L}` (any letter, `parse.ts:60`).
- **Template strings** `` `${a} and ${b}` ``: like Python f-strings.
- **Strict equality** `===`: always used instead of `==`, which converts types. The one deliberate `==` is `running == null` (`packages/layout/src/paginate.ts:210`), which matches both `null` and `undefined`.

**Then read** `packages/fountain/src/incremental.ts`. Start with the comment at the top (it explains *boundaries*), then `updateScript` (`:128`). This is the keystroke path: it re-parses only the paragraphs around an edit and reuses everything else. The tests in `packages/fountain/test/incremental.test.ts` check after thousands of random edits that the result always equals a full `parse`. If you ever change the parser, those tests are your safety net.

- **`readonly`** (`incremental.ts:24-35`, `ReadonlySet` at `:48`): the type checker refuses writes. It documents "this value is shared, don't mutate it".
- **Throwing errors** (`incremental.ts:137`): `throw new RangeError(…)`, like `raise ValueError(…)`. Errors are caught with `try { … } catch (error) { … }`. **There is no `?` operator** as in Rust and no checked exceptions: any function can throw, and the type system doesn't track it. This codebase uses two styles:
  - throw for programming errors and invalid input that should stop the operation (`TemplateError`, below);
  - return a union for expected failures, so the caller must handle them. `options` in `apps/cli/src/main.ts:21-23` returns either the parsed options or a `string` error message, and `run` checks `typeof parsed === "string"`. `chooseSaveLocation` (`apps/web/src/files/system.ts:108`) returns `FileHandle | null | "cancelled"`. This is the closest thing to Rust's `Result`.

**Also skim** `emphasis.ts`: `parseInline` (`:198`) and `inlineMarks` (`:239`) share one walk over the line through a `Sink` interface (`:16`), so the parser and the editor can never disagree about where emphasis is. `type Style = Omit<Span, "text">` (`:3`) is a *utility type*: `Span` without its `text` field. Others you'll meet: `Partial<T>` (every field optional), `Record<K, V>` (a dict type), `Extract<Union, Shape>` (the members of a union matching a shape).

## Stop 3: templates

**Read** `templates/base/screenplay.yaml` and `templates/screenplay-a4.yaml`, then [TEMPLATES.md](TEMPLATES.md), then `packages/templates/src/types.ts` and `loader.ts` from `resolveTemplate` (`loader.ts:262`).

**Look for:** a template file is merged with its parent (`merge`, `:121`), validated against `schema.json` (`parseTemplate`, `:103`), and every length (`"1.5in"`, `"25mm"`) converted to points (1/72 in). Missing fields are collected and reported together rather than one at a time (the `missing` list in `reader`, `:180`). Note the many `UNVERIFIED` comments in the YAML: those measurements haven't been checked against reference scripts yet (KNOWN-ISSUES.md).

**Idioms:**

- **Classes and `extends`** (`TemplateError`, `loader.ts:24`): `class TemplateError extends Error { override name = "TemplateError"; }` is a custom exception, like `class TemplateError(Exception): pass`. `override` marks a field or method replacing the parent's; the compiler insists on it. Classes are rare here (CLAUDE.md prefers plain functions and data); they appear where a library expects one (`Error`, CodeMirror's `WidgetType`).
- **`unknown`**: a value whose type isn't known yet. Unlike `any`, you can't use it until you've checked what it is.
- **Type guards** `function isObject(value: unknown): value is Json` (`:74`): a function returning a boolean that also tells the type checker what the value is when it returns true. Like `TypeGuard` in Python.
- **Generics** `optional: <T>(path: string, fallback: T): T` (`:197`): `T` is a type parameter, like `TypeVar`. Whatever type the fallback has is the type returned.
- **Closures as objects** (`reader`, `:180`): a function that builds an object of small functions sharing local variables (`missing`). The codebase uses this instead of classes. In Python you'd write a small class.
- **`as`** (`schema as object`, `:30`): a type assertion. It tells the compiler "trust me"; it doesn't convert anything at run time. Each one is a spot where a mistake won't be caught, so they are kept few.

## Stop 4: layout

**Read** `packages/layout/src/model.ts` (the output), then `blocks.ts` from `buildBlocks` (`:383`), then `paginate.ts` from `paginate` (`:64`), especially `placeSpeech` (`:102`) and `placeLines` (`:131`).

**Look for:** two phases. `buildBlocks` decides everything that doesn't depend on where pages fall: wrapping, upper case, scene numbers, and the "same character speaks again" (CONT'D). `paginate` then fills pages, and is where (MORE) and the split-speech (CONT'D) are added. Continuation markers are created here and nowhere else ([ADR 0011](adr/0011-continuation-markers-render-only.md)).

Run the golden tests and look at a picture to see what layout produces:

```bash
pnpm vitest run packages/layout
```

```bash
cat fixtures/layout/test-short/dialogue-split.txt
```

**Idioms:**

- **`switch` on a union's tag** (`blocks.ts:415`): `switch (el.type) { case "scene_heading": … }` narrows `el` in each case, like `match` in Python.
- **Spread** `{ ...row, y }` (`paginate.ts`, inside `emit`): copies an object and overrides fields, like `{**row, "y": y}`. `[...a, ...b]` does the same for arrays.
- **Destructuring** `const { page } = template;` and `const [first, last] = element.lines;`: unpacking, like `first, last = element.lines`.
- **Functions defined inside functions** (`placeSpeech` inside `paginate`): they share the cursor `c` without passing it around.

## Stop 5: PDF and the command line

**Read** `apps/cli/src/main.ts` and `apps/cli/src/export.ts` (`exportPdf`, `:56`): the whole pipeline in about 40 lines. Then `packages/pdf/src/render.ts` (`renderPdf`, `:81`).

```bash
pnpm pagework export fixtures/sample-script.fountain --template screenplay-a4 -o /tmp/sample.pdf
```

**Idioms:**

- **`async` / `await` / `Promise`** (`renderPdf`): the same idea as Python's `asyncio`. An `async function` returns a `Promise` (like a coroutine); `await` waits for it. There is one thread, so `await` is where other work (the browser redrawing, a click) can happen. `void somePromise()` (in the web app, for example `App.svelte`) means "start this and deliberately don't wait".
- **`as const satisfies …`** (`render.ts:29-34`, `FONT_FILES`): `as const` keeps the exact string values as types; `satisfies` checks the object has the right shape without widening it.
- **`import.meta.url`** (`main.ts:105`): the current file's URL, like `__file__`. The check around it is the equivalent of `if __name__ == "__main__":`.

## Stop 6: the web app shell

**Read** `apps/web/src/main.ts`, `App.svelte`, `lib/session.svelte.ts`, `lib/document.svelte.ts` (skim), `components/Toolbar.svelte`, `components/StatusBar.svelte`.

**Look for:** state lives in two reactive objects, `session` (what the chrome shows) and `doc` (file and save state). Components read them, and change them only through functions in `lib/`. All visible text comes from `t("key")` (`i18n/index.ts:14`) and the translation file `i18n/en-AU.json`; a test fails if a component contains literal text.

**Svelte 5 idioms** (the "runes", which start with `$`):

- **`$state(...)`** (`lib/document.svelte.ts:62`, `lib/session.svelte.ts:51`): makes an object reactive. Any component that reads `session.pageCount` re-renders when it changes. Runes only work in `.svelte` files and files named `*.svelte.ts`, which is why those two files have that odd extension.
- **`$derived(...)`** (`components/FileMenu.svelte:18`): a value computed from reactive state, recomputed when that state changes. Like a cached property that knows when to invalidate.
- **`$effect(() => …)`** (`App.svelte:22`): runs the function now and again whenever reactive state it read changes. Here it keeps the window title up to date.
- **`$props()`** (`components/Menu.svelte:5`): a component's inputs, like keyword arguments.
- **Markup**: `{#if …}`, `{#each items as item (item.id)}`, `onclick={…}`, `bind:value={session.templateId}` (two-way binding, `Toolbar.svelte`), `class:open={…}` (toggle a class). `<style>` in a component applies only to that component.
- **`onMount`** (`App.svelte`, `Editor.svelte:46`): runs after the component is on the page; the function it returns runs when the component is removed (clean-up).

## Stop 7: the editor (the hard part)

Take this slowly; it's where most of the subtle code is. CodeMirror 6 has its own model, so learn its five ideas first:

1. **State is immutable.** An `EditorState` holds the document, the selection and every extension's data. You never change it; you create a **transaction** (`state.update({ changes, selection, … })`) and get a new state.
2. **State fields** (`StateField.define`) are your own data stored in the state, recomputed from each transaction. `scriptField` (`apps/web/src/editor/script.ts:57`) keeps the parsed script in step with the text. Think of a field as a reducer: `(old value, transaction) → new value`.
3. **Facets** are configuration values (`elementEditing`, `editor/intents.ts:48`; `templateFacet` in `view.ts`). **Compartments** (`editor/index.ts`) let a facet be swapped later, which is how changing the template or turning on "Show Fountain" works (`Editor.svelte`, the `$effect.root` blocks at `:118` and `:132`).
4. **Effects and annotations** attach extra information to a transaction. `setPending` (an effect) records the element chosen for an empty line; `chosenTypes` (an annotation, `intents.ts:38`) says which element the writer chose for which line.
5. **Decorations** change how text looks without changing it: line classes, hidden ranges, widgets. A **view plugin** (`ViewPlugin`) computes decorations for the visible part of the document.

**Read in this order:**

1. `editor/index.ts`: the list of everything the editor adds to CodeMirror. Note the keymap wrapped in `Prec.high` (`:103`) so it wins over the default keys, and how each key is disabled while "Show Fountain" is on.
2. `editor/elements.ts`: the Enter/Tab tables from DESIGN.md (`ENTER`, `TAB`, `ENTER_ON_EMPTY`), and `lineSyntax` (`:136`), which works out what to hide on a line. `isScriptElement` (`:22`) is a type guard again.
3. `editor/script.ts`: `scriptField`, and the one-entry cache in `updateParsed` (`:40`).
4. `editor/intents.ts`: **the core rule** ("the element the writer chose is the element the parser reads back"). `keepChosenTypes` (`:126`) is a *transaction filter*: it sees every transaction before it is applied and can add changes. It hands the work to `normalise`.
5. `editor/normalise.ts`: tries candidate texts for each line (without marker, with marker) and keeps the first that parses as wanted and doesn't break a neighbour (`keepsOthers`, `:139`). Up to three passes, because fixing one line can change the next.
6. `editor/commands.ts`: Enter, Tab, Backspace as *commands* (functions `({ state, dispatch }) => boolean`; returning `false` lets CodeMirror try the next binding). Start with `enter` (`:209`).
7. `editor/view.ts`: decorations. `buildLines` (`:212`) makes the line classes that `styles/editor.css` turns into indents; `linePlugin` (`:343`) updates only changed lines on a keystroke. The widget classes (`MarkerWidget` `:144`, `PageEdgeWidget` `:501`) draw things that aren't text: (CONT'D), page edges.
8. `editor/pagination.ts` and `editor/pages.ts`: counting pages after a pause and mapping the result back to editor positions.
9. `components/Editor.svelte`: where CodeMirror is created and connected to `session`.

**Idioms:**

- **`class … extends WidgetType`** with `override eq` and `toDOM` (`view.ts:144`): CodeMirror calls `toDOM` to draw the widget and `eq` to decide whether an old drawing can be reused.
- **Module-level `let`** (`lib/editor-view.ts:8`, `editor/script.ts:32`): module variables act as singletons, like module globals in Python. `editor-view.ts` holds "the one editor on the screen" so menus can act on it.
- **Shared mutable state**: there are no locks, `Arc` or `Mutex` in JavaScript, because there is only one thread. The equivalent risk is *re-entrancy across `await`*: between two `await`s in `lib/document.svelte.ts`, the writer can click something else. That is why `exportPdf` and `printScript` check and set `doc.busy`.

The tests that pin the editor's behaviour are `apps/web/test/core-rule.test.ts` (including a random-writing fuzz test) and the browser tests in `apps/web/e2e/editor.spec.ts`.

## Stop 8: files, drafts and the browser

**Read** `files/import.ts`, `files/system.ts`, `files/drafts.ts`, `files/pdf.ts`.

**Look for:** feature detection (`access`, `system.ts:36`) chooses between the File System Access API and plain file inputs and downloads. `drafts.ts` wraps IndexedDB's callback API in promises.

**Idioms:**

- **Wrapping callbacks in a Promise** (`request<T>`, `drafts.ts:50`): `new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); … })`. The standard way to make an old event-style API awaitable.
- **Dynamic `import()`** (`files/pdf.ts`, `makePdf`): loads a module only when called. Vite puts it in a separate file, which is how the large PDF code stays out of the editor's JavaScript budget.
- **`typeof next === "function"`** (`drafts.ts:140`): a run-time type check that also narrows the type.

## Stop 9: tests, CI and deployment

**Read** `.github/workflows/ci.yml`, `apps/web/playwright.config.ts`, `apps/web/e2e/perf.spec.ts`, [DEPLOYMENT.md](DEPLOYMENT.md).

**Look for:** the kinds of test (golden files, snapshots, byte-for-byte PDFs, pixel comparison, fuzzing, browser tests at three widths, performance budgets) and which fixture each compares against. HOWTO.md, "Run the tests", lists them.

## Practice changes

Small changes that prove you understand the pieces. Do each on a branch, run the checks in AGENTS.md, and throw the branch away afterwards (or keep it if the maintainer wants the change: these are real, but not requested).

1. **Add a transition to autocomplete.** In `apps/web/src/editor/suggest.ts:29`, add `"SMASH CUT TO:"` to `TRANSITIONS`. Add a case to `apps/web/test/suggest.test.ts` that types `>S` and expects `MASH CUT TO:`. Run `pnpm vitest run --project @pagework/web`. *Proves:* you can find behaviour from DESIGN.md in the code and test it.
2. **Change a template value and see it ripple.** In `templates/base/screenplay.yaml`, change `pagination.scene_heading.keep_with_next` from `2` to `3`. Run `pnpm test`: the layout golden files and the sample-script snapshots may fail. Read the diff of `fixtures/sample-script.screenplay-us.txt` (`pnpm test -u` writes the new snapshot) and explain which page break moved and why. The committed PDFs will also differ; HOWTO.md says how they're regenerated. Revert afterwards: real template values must come from reference scripts, not guesses. *Proves:* you understand templates → layout → fixtures.
3. **Add a status bar message.** Make the status bar show the template's name (for example "Screenplay (A4)") next to the element. Add nothing literal to the component: add a key such as `"status.template": "{name}"` to `apps/web/src/i18n/en-AU.json`, read the template with `templateById(session.templateId)` (`lib/templates.ts`), and display `t("status.template", { name })` in `components/StatusBar.svelte`. Run `pnpm typecheck`, `pnpm test` (the interface-text test checks the key is used) and `pnpm e2e`. *Proves:* you know Svelte reactivity, the translation rule and the shared state.
