# Plan: Original-language quote selection in the tWL Add Row dialog

## What I found
- The tWL card (`WorkspaceContainer.jsx:781-798`, `resourceId: 'twl'`) uses the same `ResourceCard` add-row flow. That flow is `useAddTsv` + `AddRowForm` + `AddRowDialogModeless` from scripture-tsv. `AddRowForm` shows a plain TextField for each column, including `OrigWords` and `Occurrence`.
- The original-language verse is already loaded in `WorkspaceContainer`: `originalScriptureBookObjects` + `getVersesForRef(...)` → `verseData.verseObjects` (around `:1030`). It isn't passed to ResourceCard yet.
- tc-ui-toolkit 5.3.3 (MIT, already a gateway-edit dependency) has `VerseCheck/SelectionArea`, which wraps `RenderSelectionTextComponent`. It selects with the mouse over plain verse text and stores `{ text, occurrence, occurrences }`. It also depends on tC-only props (`targetBible`, `toolsSettings`, `translate`, a MyLanguageModal and VerseCheck CSS), so it is too heavy to use directly.
- Its helpers can be reused: `VerseCheck/helpers/selectionHelpers` (`addSelectionToSelections`, `removeSelectionFromSelections`, `selectionArray`, `optimizeSelections`) and `windowSelectionHelpers.getSelectionFromCurrentWindowSelection`. gateway-edit already imports from `tc-ui-toolkit/lib/...` (`src/utils/lexiconHelpers.js`).

## Approach
1. **scripture-tsv:** add an optional `fieldAdornments?: { [column: string]: ReactNode }` prop to `AddRowForm`, which shows a button next to a column's field. Also export a `setRowValues` helper, or reuse `changeRowValue` for each column. Non-tWL dialogs are unchanged.
   - **Persist position and size of `AddRowDialogModeless`:** move its drag, resize and clamp logic into an exported `ModelessDialog` component (or a `useModelessDialogBounds` hook) so `AddRowDialogModeless` and `QuoteSelectionDialog` share it. Add an optional `onBoundsChange?: (bounds: { x, y, width, height }) => void` prop:
     - Position is reported in the existing `onPointerUp` drag handler.
     - Size is reported through a debounced `ResizeObserver` on the Paper, because resizing uses CSS `resize: both` and fires no React events. Report only changes the user made, not the first measurement after opening.
     - `initialPosition`/`initialSize` already set where the dialog appears on each open (the `useLayoutEffect` on `open`). Clamp them to the current window when applied: keep `VISIBLE_MARGIN` of the title bar on screen, and keep the size within `MIN_WIDTH`/`MIN_HEIGHT` and the window. `initialSize.height` is used when given, so a saved height restores too.
     - Without `onBoundsChange` and saved bounds, behavior is unchanged, so other users of the package are not affected. Release a new scripture-tsv version and bump it in gateway-edit.
2. **gateway-edit:** add `src/components/OrigQuoteSelector/` with:
   - `QuoteSelectionArea.jsx`: turns the verse's `verseObjects` into display text plus word tokens. It renders the text with the current selections highlighted, as in tC. Mouse-up adds a selection and clicking a highlight removes it, using the tc-ui-toolkit helpers. It sets RTL `dir` and fonts for Hebrew (`originalLanguageId === 'hbo'`).
   - `QuoteSelectionDialog.jsx`: a small modeless dialog (same pattern as `AddRowDialogModeless`) that shows the reference title and the selection area. The dialog's button row does not change.
     - **Two-way sync with the form, live:** the selection area has no selection state of its own. It is controlled by the Add Row form's values (`newRow.OrigWords` and `newRow.Occurrence` from `useAddTsv`), so the selector and the fields cannot drift apart and no Save/Cancel step is needed:
       - **On open:** the selections are parsed from the current `OrigWords`/`Occurrence` (the reverse conversion in step 3), so the existing quote is highlighted at once, both for a new row with a prefilled value and when editing an existing row.
       - **Selection → fields:** every selection change (add, remove, Clear) works out the new `OrigWords`/`Occurrence` (step 3) and writes both straight away with `changeRowValue`. Write a field only if its value actually changed, to avoid extra renders and loops.
       - **Fields → selection:** typing in the `OrigWords` or `Occurrence` field re-renders the selector, which re-parses the values (memoized on `OrigWords`, `Occurrence` and the verse). Text that does not match the verse, such as a partly typed word, shows no highlight and a short note (for example "Not found in this verse"). The selector never rewrites what the user typed.
       - Undoing everything is left to the Add Row dialog's own **Cancel**, which already throws away the whole new row.
     - A **Clear** button sits inside the selection area, in a small toolbar above the verse text, not in the dialog's button row. It removes every selection, which sets `OrigWords` to empty and `Occurrence` back to its default (`1`). It is disabled when nothing is selected.
     - **Persist position and size:** built on the shared `ModelessDialog` from step 1, so it gets `onBoundsChange({ x, y, width, height })` and clamping in the same way. `ResourceCard` stores the bounds with `useUserLocalStorage('quoteSelectionDialogBounds', null)`, so they are saved per user and survive reloads, and passes them back as `initialPosition`/`initialSize` when the dialog opens. When restoring, clamp the bounds to the current window (keep the title bar on screen and respect min/max width and height) in case the window got smaller. With nothing saved, use the default centered position and size.
3. **Converting selections to the TSV fields:** sort selections into verse order. `OrigWords` is their texts joined with `" & "` for gaps. `Occurrence` is the first selection's occurrence, or `-1`/`0` (see the open questions). Reverse conversion: parse `OrigWords`/`Occurrence` into selections. Split on `&`, trim each part, and find the parts in order in the verse text, the first part at its `Occurrence` and each later part after the previous one. Compare after Unicode NFC normalization and whitespace collapsing. If any part is not found, return `{ selections: [], matched: false }` so the UI can show the note. Both conversions are pure functions in `src/utils/origQuoteHelpers.js`, because the live sync runs them on every change. Converting selections → fields → selections must give back the same selections.
4. **`WorkspaceContainer.jsx`:** work out the current verse's `origVerseObjects`, `originalLanguageId` and the original-language font, and pass them in the tWL card's props.
5. **`ResourceCard.jsx`:** when `cardResourceId === 'twl'`, pass `fieldAdornments={{ OrigWords: <button> }}` that opens `QuoteSelectionDialog`. Pass it `newRow.OrigWords`, `newRow.Occurrence` and an `onChange({ OrigWords, Occurrence })` callback that calls `changeRowValue` for each changed field.
   - The add-row dialog stays open underneath. Closing the add-row dialog or navigating to another verse also closes the selector.
   - For every TSV card (not just tWL), store the Add Row dialog's bounds with `` useUserLocalStorage(`addRowDialogBounds_${cardResourceId}`, null) ``. Keep one entry per resource type, because tN and tWL forms have different columns and need different sizes. Pass the stored value to `AddRowDialogModeless` as `initialPosition`/`initialSize`, and pass the setter as `onBoundsChange`.
6. Disable the button, with a tooltip, until the original-language verse has loaded. For verse spans, join the verses' text.

## Verification
7. Add Jest unit tests in `src/utils/__tests__/` for verseObjects → text, selections → `OrigWords`/`Occurrence`, and the reverse conversion. Cover Greek and Hebrew, repeated words (occurrence 2) and gapped quotes with `&`. Also test the round trip (selections → fields → same selections), that text not in the verse gives `matched: false`, and that differences in NFC form and spacing still match.
8. Manual checks with `yarn dev:local`: select one word, then a phrase, then a gapped phrase; each selection updates `OrigWords`/`Occurrence` straight away; opening the selector on a row that already has `OrigWords` (new and existing rows) highlights it; typing or pasting in `OrigWords`, or changing `Occurrence`, moves the highlight, and a partly typed word shows the "not found" note without the field being changed; Clear empties the selections and the field, and is disabled when nothing is selected; Add Row Cancel throws everything away; move and resize the dialog, close it, reopen it (and reload the page), and it comes back with the same position and size, clamped on screen after the window shrinks; run the same position and size check on the Add Row dialog for the tN and tWL cards, and confirm each keeps its own bounds; the saved row's `OrigWords` and `Occurrence` highlight correctly in the scripture card; Hebrew RTL works; the selector is disabled before the verse loads.
9. Run `npx eslint` on changed gateway-edit files and `pnpm check`/`build` in scripture-tsv.

## Open questions
- Occurrence for gapped (`&`) quotes: use the first part's occurrence, as in the existing tN/tWL data? I'll check real TWL rows to confirm before coding.
  - Answer: yes
- Should this also be available when editing an existing tWL row, and in the tN Add Row dialog (`Quote` column)? Plan: tWL add-row only for now.
  - Answer: yes, also for editing existing
- Selecting by mouse-drag over text, as in tC, versus clicking word tokens: clicking is more reliable for Hebrew maqaf and cantillation marks. Plan: drag-select, with click on a single word as a shortcut.
 - Answer: yes


## Status (2026-12-21)
Working in `yarn dev` (Next). All four repos are on branch `feature-mcleanb-Improve-translation-helps` and pushed.

Done:
- Step 1 (scripture-tsv): `ModelessDialog` (exported; drag/resize, `onBoundsChange`, restored bounds kept on screen), `AddRowDialogModeless` wraps it, `AddRowForm` has `fieldAdornments` and controlled text fields.
- Steps 2–5 (gateway-edit): `src/components/OrigQuoteSelector/` (`QuoteSelectionArea`, `QuoteSelectionDialog`), `src/utils/origQuoteHelpers.js` + 55 Jest tests, tWL verse objects passed from `WorkspaceContainer`, selector button and live two-way sync in `ResourceCard`, Add Row and selector bounds saved per user (`addRowDialogBounds_<resourceId>`, `quoteSelectionDialogBounds`).
- Add Row dialog no longer opens once per tWL row (dialogs rendered once, outside `Card`).
- Existing tWL rows are edited with the Edit dialog (below), which has the quote selector on OrigWords. (A per-row select-words button was tried and removed.) translation-helps-rcl `TsvList`: `renderedActionButtons` can be a function `({ rowIndex, item })`, and the inline inputs show values changed from outside.
- Add Row starts as a copy of the row Add was clicked on (the current row for the toolbar Add button of tN/tQ), with a new ID; unsaved edits to that row are included. scripture-tsv: `rowGenerateFromRow` + `openAddRowDialog(rowIndex | row)` in `useAddTsv` (uses the `itemIndex` prop when given nothing).
- Hovering over a word in the selector shows its lexicon entry, the same as the scripture card's word popup (`WordLexiconTooltip`: tc-ui-toolkit `lookupStrongsNumbers` + `WordLexiconDetails`, with `getLexiconData` from `useLexicon` passed down from `WorkspaceContainer`). Hidden while dragging.
- Each tWL row has an Edit (pencil) button that opens `EditTsvRowDialog`: a modeless form (scripture-tsv `ModelessDialog` + `AddRowForm`) for every column but Reference and ID, with the quote selector on OrigWords. Changes stay in the dialog until Save, which updates the row and saves the file (like Add); Cancel discards. Bounds saved as `editRowDialogBounds_<resourceId>`.
- TWLink check in the Add Row and Edit Row dialogs: a warning under the field when the link is malformed (`rc://*/tw/dict/bible/<kt|names|other>/<article>`) or its article isn't in `<owner>/<languageId>_tw` at `appRef` (DCS contents API, debounced, cached). Warning only, doesn't block saving. `src/utils/twLinkHelpers.js` (+ tests), `src/hooks/useTwLinkCheck.jsx`, `src/components/TwLinkHelperText.jsx`; scripture-tsv `AddRowForm` has `fieldHelperTexts`.
- Tags check in the same dialogs (`checkTags` in `twLinkHelpers.js`): known tags are `keyterm` and `name` (separated by `; `), no duplicates, and they must fit the TWLink category (kt → keyterm, names → name, other → none). Over 8923 rows of en_twl GEN/MAT/TIT it warns on only the 7 outliers. Warnings use the shared `FieldCheckText` component.
- OrigWords/Occurrence check in the same dialogs (`checkOrigQuote` in `origQuoteHelpers.js`): both required, no extra spaces in OrigWords, Occurrence a whole number ≥ 1, OrigWords (each `&` part) in the original-language verse, Occurrence not more than the verse has, gapped parts in order. Over 8923 rows of en_twl GEN/MAT/TIT against UHB/UGNT it warns on none.
- tN Add Row dialog also has the quote selector, on its `Quote` column (`QUOTE_COLUMNS` in `ResourceCard`: twl → OrigWords, tn → Quote); `WorkspaceContainer` passes the tN card the same original-language verse, language and `getLexiconData`. The TWLink/Tags/OrigWords validation is still tWL only.
- UI text is localized: keys in `src/common/translation.json` (`quote_select.*`, `edit_row.*`, `check.*`, `cancel`, `save`), shown with `translate()` from `@utils/lexiconHelpers`. The checks return `messages: [{ key, params }]` instead of text, and `FieldCheckText` translates them, so the utils don't import the localization code (which is ESM and breaks Jest). `checkOrigQuote` and the selector take the quote column's name (`OrigWords`/`Quote`) for their messages. The select-words button is now one shared `SelectWordsButton`.
- Both selector buttons use the aligner link icon (`RxLink2` from `react-icons/rx`), the same as the scripture card.
- Fixes found on the way: translation-helps-rcl `BranchMerger/index.js` import; single-scripture-rcl `import type` for `ScriptureALignmentEditProps`; Vite local-source dev fixes (`vite.config.js`, `scripts/use-local-deps.sh`).

Left to do:
- Manual checks in step 8, especially Hebrew (OT book), drag selection, and saved dialog bounds after reload.
- Manual check of the Edit row dialog: pencil button on a row, edit and Save (saves the file), Cancel, quote selector on OrigWords, list shows the new values.
- Drag selection uses pointer events on words, so on touch screens only tapping works.
- Before merging: publish scripture-tsv, single-scripture-rcl and translation-helps-rcl; point gateway-edit `package.json` at the published versions instead of local `.tgz` paths; then remove the `single-scripture-rcl-type-imports` plugin from `vite.config.js` (only needed for single-scripture-rcl 3.5.7).

## Continuing on another machine
gateway-edit's `package.json` points at local `.tgz` builds of three sibling repos by absolute path. The `.tgz` files are not in git and the beta versions are not on npm, so build them first.

1. Clone or pull all four repos into the same parent folder, keeping the repo names (`gateway-edit`, `scripture-tsv`, `single-scripture-rcl`, `translation-helps-rcl`), and check out `feature-mcleanb-Improve-translation-helps` in each. Use Node >= 18.18 (CI uses 20.12.2).
2. Build each sibling's `.tgz` **without bumping its version**, so the file names match what gateway-edit expects (on Windows, run these in Git Bash because the scripts use `rm -rf`):
   - `cd scripture-tsv && pnpm install && pnpm run prepublishOnly && npm pack` → `scripture-tsv-1.2.1-beta.3.tgz`
   - `cd single-scripture-rcl && yarn && yarn run prepublishOnly && yarn pack` → `single-scripture-rcl-v3.5.8-beta.4.tgz`
   - `cd translation-helps-rcl && yarn && yarn run prepublishOnly && yarn pack` → `translation-helps-rcl-v3.6.11-beta.4.tgz`
3. In gateway-edit, **before** `yarn install`, run `node scripts/update_local_tgz_deps.js`. It points `package.json` at the newest `.tgz` in each sibling folder (with that machine's absolute paths) and runs `yarn install`. The resulting `package.json`/`yarn.lock` path changes are machine-specific.
4. Run `yarn dev` (Next), or `yarn dev:local` (Vite with sibling `src`; needs bash, and skips sibling repos without `node_modules`).

After changing a sibling repo, `yarn dev` only sees the change once it is repacked and reinstalled: run its `pack:next` (scripture-tsv) or `pack-next` (the other two) script, which bumps the beta version and packs, then `node scripts/update_local_tgz_deps.js` in gateway-edit, and restart `yarn dev` (delete `.next` if it still shows old code).
