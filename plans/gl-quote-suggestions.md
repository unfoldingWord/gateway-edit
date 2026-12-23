# Plan: Original-language suggestions from a GL quote in the selection dialog

## Goal
The quote selection dialog (`src/components/OrigQuoteSelector/QuoteSelectionDialog.jsx`, used by the tWL and tN Add Row and Edit Row dialogs) gets:
- a **GL Quote** text input;
- a **Refresh Suggestions** button, enabled only when GL Quote has text (after trimming);
- a list of original-language suggestions for that GL quote, best first.

Pressing Refresh Suggestions replaces the current selection with the top suggestion. Each suggestion in the list has an **APPLY** button that replaces the selection with that suggestion. The selection then writes `OrigWords`/`Quote` and `Occurrence` through the existing two-way sync, the same as clicking words.

When the dialog opens with a GL Quote but no original-language quote, the suggestions are made automatically, as if Refresh Suggestions had been pressed (once the alignment history has loaded).

This is the reverse of the word aligner's suggestions in `enhanced-word-aligner-rcl`. There, the original-language words are known and target (GL) words are suggested. Here, the GL words are known and original-language words are suggested.

## What I found (verified in the code)
- **The aligner's engine:** `enhanced-word-aligner-rcl/src/suggester/LookupSuggester.ts`.
  - It is a count table built from past alignments. For each original-language word or group, it counts the GL phrases it was aligned to.
  - Each source word is keyed at 4 levels, most specific first: full Strong's, Strong's without Hebrew prefixes, lemma, surface. The levels are weighted `[1, 0.9, 0.8, 0.6]`.
  - **Scoring:** `count / (seen + smoothing) × levelWeight × positionScore`, plus a word-level model (`wordCounts`/`stemCounts`) for phrases never seen whole.
  - **Choosing:** suggestions are then chosen greedily so that no word is used twice.
  - **Data:** `fromTrainingData.ts` (`toVerseTokens`, `toAlignedVerse`) turns aligned verses into `TAlignedVerse` (`source`, `target`, `alignments` as index lists). `normalizeTarget()` normalizes GL words (NFC, lowercase, punctuation, zero-width characters, Arabic vowel marks, Devanagari fixes). `lookupStore.ts` caches the counts per book in IndexedDB.
- **Not exported:** the package's `src/index.ts` exports only `useAlignmentSuggestions`, `TrainingState`, `TranslationMemoryUtils`, `Localization` and the word-aligner-rcl helpers. So none of the suggester code (`LookupSuggester`, `normalizeTarget`, `toAlignedVerse`) can be imported by gateway-edit today.
- **Why the engine can't be reused as is:**
  - It is one-directional: its keys are original-language words and its values are GL phrases.
  - `suggest()` aligns a whole verse at once.
  - We need the opposite keys, and a **ranked list of candidates for one GL phrase**, not a single assignment for the whole verse.
- **The literal bible in gateway-edit:**
  - `WorkspaceContainer.jsx` loads the original-language book with `useScripture({ ..., wholeBook: true })` (`:900`).
  - The literal bible (ULT for `en`, GLT for other GLs, `:641`) is loaded only inside its `ScriptureCard`. The word aligner gets its USFM only when it is opened (`alignerData.bibleUsfm`, `WordAlignerDialog.jsx:158`).
  - So a second `useScripture` (or `core.resourceFromResourceLink` + `parseUsfm`) is needed to get the literal book's aligned verseObjects.
- **GL quotes for tWL rows:** translation-helps-rcl works out `glQuote` for each tWL row from the GL bibles' alignments (`core/glQuotes.js`: `getAlignedText`, `addGlQuotesTo`; loaded in `hooks/useExtraContent.js` for the tWL list view only). This is the original → GL direction, already done for us.
- **Already available:** gateway-edit already has the original verse tokens with `strong`/`lemma`/`morph` (`verseObjectsToSegments` keeps `wordObject`), and `quoteToSelection`/`selectionToQuote` to turn a word selection into `OrigWords`/`Occurrence` and back.

## Approach

### 0. Exports from enhanced-word-aligner-rcl (decided: export them)
Release a new version of enhanced-word-aligner-rcl that exports:
- **GL normalization and tokens:** `normalizeTarget`, `stem`, `toVerseTokens`, `toAlignedVerse`/`fromAlignerVerse`, `sourceKeys`/`joinKey`, and the types (`TSourceToken`, `TTargetToken`, `TAlignedVerse`). gateway-edit then uses the same GL normalization as the aligner, including the Arabic and Devanagari rules, instead of a copy.
- **Read access to the saved counts:** `LookupStore` (or a small read-only API on top of it), `lookupIndexKey`/`lookupBookKey`, `LOOKUP_STORE_VERSION`, `LookupSuggester` (for `deserialize`) and the group naming (`getGroupName`, `${bibleId}_${testament}`, where `bibleId` is like `unfoldingWord/en/ult`). With these, gateway-edit can read the per-book counts the aligner saved in IndexedDB (`app-state`/`dataStore`) and invert them (step 3).
  - To keep gateway-edit off the internal storage format, the export should be a function, such as `loadSavedLookupCounts(storage, groupName)` → `LookupSuggester`, rather than gateway-edit reading the keys itself. A format change (`LOOKUP_STORE_VERSION`) then stays inside the package.
- Add these to `src/index.ts` (for example as a `Suggester` namespace), with tests that the exports exist.
- During development, use a local `.tgz` as with the other RCLs, and switch to the published version before merging.

### 1. Where the suggestions come from
Rank candidates from three sources, from most to least direct:

- **A. Direct alignment in the current verse** (highest confidence):
  - If the GL quote's words are found in order in the current literal-bible verse, and those words are aligned, the original words they are aligned to (`\zaln` milestones) are a suggestion.
  - Use `normalizeTarget`-style matching, and allow `…`/`&` gaps in the GL quote.
  - When the GL phrase occurs more than once in the verse, each occurrence gives its own suggestion.
  - This is `getAlignedText` run backwards, and it needs no history.
- **B. GL history: literal-bible alignments** (statistical):
  - Count, for each normalized GL phrase and each GL word, the original-language keys (the 4 levels above) they were aligned to.
  - For the current verse, find the original words and groups whose keys the GL quote's phrase or words were aligned to before, and score them.
  - This covers a GL quote typed from another translation, or a verse whose literal bible isn't aligned yet.
  - **Includes the aligner's saved counts (decided):** the counts the word aligner saved for every book the user has aligned in this GL's literal bible and testament (step 0), inverted. This gives history from all those books without loading their USFM.
- **C. Selection history: translationWords List rows** (statistical):
  - Each tWL row gives a pair (GL quote → OrigWords). The GL quote is the row's `glQuote`, or worked out from the literal bible with `getAlignedText`.
  - These pairs are whole quotes picked by people, including gapped `&` quotes, so they count as phrase-level evidence.
  - Also save the user's own choices: when a row is saved after a suggestion was used or a GL Quote was entered, add the pair (GL quote → OrigWords keys) to a local history (IndexedDB, per user and GL), so suggestions improve with use.

### 2. A reverse lookup engine (gateway-edit, `src/utils/glQuoteSuggester.js`)
A small engine modelled on `LookupSuggester`, but keyed the other way:
- **Training input:** aligned verses `{ source: TSourceToken[], target: TTargetToken[], alignments: [srcIdx[], tgtIdx[]][] }`, the same shape as the aligner's `TAlignedVerse`, so the conversion code can be shared later. For tWL and selection history, quote pairs `{ glQuote, sourceTokens }`.
- **Counts:**
  - `phraseCounts`: normalized GL phrase → source group key (per level, words joined with `+`) → count.
  - `wordCounts`: GL word → single source key (per level) → count.
  - `glSeen`: GL phrase or word → times seen, which is the denominator.
- **Suggesting**, `suggest(glQuote, verseTokens)` → `[{ selection: number[], confidence, kind: 'aligned'|'phrase'|'word'|'twl'|'history' }]`:
  1. Normalize the GL quote and split it into words, and into parts on `…`/`&`.
  2. **Phrase level:**
     - For each history phrase key that the GL quote matches, either whole or as a part, take its source group keys.
     - Find the groups in the verse at each level (most specific first, as `collectCandidates` does). A source group may be non-contiguous, allowing a gap of up to a few words like the aligner's `maxTargetGap`.
     - Score = `count / (glSeen + smoothing) × levelWeight`.
  3. **Word level:**
     - For each GL word, find the verse's original words whose keys it was aligned to.
     - Build candidate selections by joining the best matches into one span (in verse order, with gaps allowed).
     - Score = mean word probability × the share of GL words covered × `wordModelWeight`.
  4. **Merging:**
     - Merge candidates that select the same words, keeping the highest confidence and the most specific `kind`.
     - Drop candidates below `minConfidence`.
     - Sort by confidence, highest first. Break ties by fewer gaps, then by verse order.
  5. **Repeated quotes:** when a candidate's words occur more than once in the verse, offer one suggestion per occurrence. Use a small penalty for the less likely ones, as the aligner's `occurrenceMismatch` does, if the GL quote's own occurrence in the literal verse is known.
- **Confidence scale:** A (direct alignment) uses a fixed high confidence (for example 0.95 per occurrence found). B and C are scored as above. Tune the weights against real data (step 6) rather than guessing.
- **Pure functions:** the engine has no React and no IndexedDB, so it can be tested in Jest the way `origQuoteHelpers.js` is.

### 3. Building and caching the history (`src/hooks/useGlQuoteHistory.js`)
- **Only the literal bible (decided):** ULT for `en`, GLT for other GLs. Not the other GL bibles that translation-helps-rcl lists.
- **Aligner's saved counts:**
  - Load them with the export from step 0, for group `${owner}/${languageId}/${ult|glt}_${testament}`.
  - Invert them into the reverse engine. Each `phraseCounts` entry (source key at a level → GL phrase → count) becomes GL phrase → source key → count. `wordCounts` becomes GL word → source key → count.
  - Reload when the aligner saves a book (or on dialog open, if no event is available).
  - These counts are per browser profile, as the aligner stores them, not per DCS user.
- **Literal bible, current book:**
  - Load the current book of the GL's literal bible, the same resource as the first scripture card: `TARGET_LITERAL`, owner, language, `appRef`. Use `wholeBook: true` with `useScripture`, or the `loadGlBible` pattern.
  - Pull out each verse's alignments from the `\zaln` milestones. Word-aligner-rcl's `AlignmentHelpers`, already a dependency through enhanced-word-aligner-rcl, have helpers for this; check which one fits before writing our own.
  - Add every aligned verse to the engine.
- **tWL rows, saved for every book opened:**
  - Each time a book is opened, load its tWL TSV, which the tWL card already loads but only for its current verse. Use the same resource link, or `useTsvData` content if it's already loaded.
  - For each row, take `glQuote` (from `getAlignedText` against the literal bible) and the original tokens of `OrigWords`/`Occurrence` (`quoteToSelection` on that verse), and add the pair.
  - Save that book's tWL selection pairs in IndexedDB (`localforage`), per user, GL and testament (decided): the store is named like `${username}_${owner}/${languageId}_${testament}`, and each book inside it is keyed by the SHAs of the tWL file and the literal-bible book.
  - The suggester's history is all the saved books in the same user, GL and testament, not just the current one. Opening more books gives more history, so names and key terms seen in earlier books are suggested in later ones.
  - A book whose SHAs haven't changed is not counted again. When they change (new edits or merges), replace that book's pairs.
  - As with `lookupStore.ts`, keep counts per book, so replacing one book subtracts its old counts and adds the new ones without rebuilding the others.
  - Saved books can also be listed and cleared, for example from the dialog or settings.
- **Selection history:**
  - IndexedDB through `localforage`, which gateway-edit already uses for the lexicon. Kept per user, GL and testament (decided), not shared with other users, with a size cap.
  - Add a pair when the user saves a row whose quote came from a suggestion, or saves with a GL Quote entered.
- **Caching:** like `lookupStore.ts`, save the counts per book, keyed by the SHA of the literal-bible USFM and tWL file, so a book is counted once. Rebuild when the SHA changes or the store version is bumped.
- **Other books:**
  - tWL selections build up across every book opened (above).
  - For literal-bible alignments, start with the current book only. Optionally also save each opened book's alignment counts the same way, per book and keyed by SHA, so alignment history also builds up across books. See open question 2 for reusing the aligner's saved counts instead.
- **Status:** the hook returns `{ suggester, status: 'loading'|'ready'|'error', counts }`.

### 4. The UI (QuoteSelectionDialog / QuoteSelectionArea)
- **Input and button:**
  - Above the verse, add a **GL Quote** `TextField` (small, full width) and a **Refresh Suggestions** button.
  - The button is disabled while GL Quote is empty or only spaces, and while the history is loading (with a tooltip saying why).
  - Enter in the field runs Refresh.
- **Prefill the GL Quote (tWL and tN, decided):**
  - tWL: use the row's `glQuote` if there is one.
  - tWL without `glQuote`, and tN (which has no `glQuote` column): use the literal-bible text aligned to the row's current `OrigWords`/`Quote` and `Occurrence`, with `getAlignedText` (exported by translation-helps-rcl's `core/glQuotes.js`) on the literal-bible verse of the row's Reference.
  - If there's no quote yet, or it isn't aligned, leave it empty; the user types or pastes the GL words.
  - Keep the text while the dialog is open, and clear it when the dialog opens for another row.
- **On Refresh (decided):**
  - Run `suggest()` and show the results in a list under the field, best first.
  - Replace the current selection with the top suggestion straight away, so OrigWords/Quote and Occurrence are filled in.
  - If there are no suggestions, leave the selection as it is.
  - Each item shows the original words (with `&` for gaps), its occurrence when more than 1, and a confidence bar or percentage. A small label says where it came from (aligned / history / tWL).
  - Hovering an item previews it in the verse, using the existing preview highlight (`PREVIEW_BACKGROUND`).
  - Each item has an **APPLY** button that replaces the current selection with that suggestion (not added to it). The fields update through `onSelectionChange` → `selectionToQuote`.
  - Mark the item that matches the current selection (for example, its APPLY button is replaced by "applied", or the row is highlighted), so it's clear which one is in use.
  - Clicking words in the verse still adds and removes words, so a suggestion can be adjusted after it's applied.
  - "No suggestions" when the list is empty.
- **Stale results:** the suggestions are only worked out on Refresh, not on every keystroke, as requested. Editing GL Quote after a Refresh marks the list as out of date (greyed, with a hint to refresh).
- **Text and layout:**
  - All new UI text goes in `src/common/translation.json` (`quote_select.gl_quote`, `quote_select.refresh_suggestions`, `quote_select.apply`, `quote_select.no_suggestions`, …) and is shown with `translate()`.
  - Lexicon hover keeps working on the verse words.
  - Keep the dialog usable at its saved size: the suggestion list scrolls, and the verse stays visible.

### 5. Wiring
- `WorkspaceContainer` builds the history with `useGlQuoteHistory` (it has `bookId`, owner, language, `appRef`, the original book objects, and the tWL resource config) and passes `getGlQuoteSuggestions(glQuote, verseObjects)` to the tWL and tN cards. This is the same route as `getOrigVerseObjectsForRef`.
- `ResourceCard` and `EditTsvRowDialog` pass it to `QuoteSelectionDialog`, along with the row's `glQuote` for the prefill.

### 6. Measuring before tuning (as in the aligner repo's plans)
- Write a test script (Jest, temporary or in `src/utils/__tests__`) that uses real data: en_twl, ULT and UGNT/UHB for a few books (TIT, MAT, GEN, as in the validation checks).
- Hold out one tWL row at a time, take its `glQuote`, and ask for suggestions using history built without that row. Record whether the real `OrigWords`/`Occurrence` is suggestion #1, in the top 3, or missing.
- Report these per source (A only; A+B; A+B+C) and per kind of quote (single word, phrase, gapped, repeated word). Use the numbers to set the weights and `minConfidence`.
- Also test GL quotes typed from UST, where source A seldom applies, to see what B and C add on their own.

## Verification
- **Unit tests** for the engine:
  - normalization;
  - phrase and word counts;
  - non-contiguous source groups;
  - repeated words (one suggestion per occurrence);
  - Greek and Hebrew (prefixed Strong's like `b:H7225`);
  - a GL quote with `…`/`&`;
  - order by confidence;
  - nothing suggested for an empty quote.
- **Unit tests** for the per-book store: add a book, replace it (its counts are subtracted, not doubled), remove it, and combine several books.
- **Unit tests** for pulling alignments from literal-bible verseObjects, using a fixture verse with nested `\zaln` milestones.
- **The step 6 numbers** are recorded in this plan.
- **Manual checks:**
  - The button is disabled with an empty or space-only GL Quote and enabled with text.
  - Refresh fills the list, best first, and replaces the selection with the top suggestion.
  - Hover previews, and APPLY replaces the selection with that suggestion; the OrigWords/Quote and Occurrence fields update.
  - Editing the GL Quote marks the list as out of date.
  - A tWL edit opens with `glQuote` prefilled. A tN row (and a tWL row without `glQuote`) opens with the literal-bible text aligned to its quote.
  - Books aligned earlier in the word aligner add to the suggestions (aligner's saved counts).
  - Another user on the same browser doesn't get your selection history, and a different GL or testament doesn't either.
  - Hebrew (RTL) works.
  - The book changes and the history reloads.
  - Works offline after the history is cached.
  - Open book A and then book B; B's suggestions include tWL selections from A.
  - Reopening A doesn't count it again.
  - After A's tWL file changes, its pairs are replaced, not added twice.
  - Clearing saved history works.

## Status (2026-12-21)
Implemented; unit tested; not yet tried in the browser.
- **enhanced-word-aligner-rcl:** `src/suggester/savedCounts.ts`, packed as `2.0.3-beta.1`, and gateway-edit's `package.json` points at the local `.tgz`.
  - `loadSavedLookupCounts(groupName, storage?)` reads only, and leaves a saved index of another version alone; `LookupStore.load()` would delete it.
  - `getLookupGroupName(bibleId, bookId)`.
  - Exported as `Suggester.*` from the package index, along with `normalizeTarget`, `stem`, `sourceKeys`, `joinKey`, `toVerseTokens`, `toAlignedVerse`, `fromAlignerVerse`, `LookupSuggester` and `LOOKUP_STORE_VERSION`.
  - Tests in `src/suggester/__tests__/savedCounts.test.ts`; all 91 of the package's tests pass.
- **gateway-edit:**
  - `src/utils/glQuoteSuggester.js` is the reverse engine (`GlQuoteSuggester`: `addAlignedVerse`, `addQuotePair`, `addLookupCounts`, `suggest`). It also holds `getVerseAlignments` (reads `\zaln`) and `getAlignedGlQuote` (literal-bible text aligned to some original words, for the prefill and the tWL pairs).
    - It imports `normalizeTarget`/`sourceKeys` from `enhanced-word-aligner-rcl/dist/suggester/LookupSuggester`, not the package index, so Jest can load them. `jest.config.js` now transforms that folder (`transformIgnorePatterns`).
  - `src/utils/glQuoteHistory.js`: `GlQuoteHistory` (per-book tWL pairs keyed by SHA, plus the user's selections, per user, GL and testament, in IndexedDB `gl-quote-history`), `makeTwlQuotePairs`, `parseTsv`.
  - `src/hooks/useGlQuoteHistory.jsx`:
    - **Literal book:** it takes the literal book from the Literal Translation scripture card (`literalBookObjects`) and does no fetch of its own, so it follows the user's edit branch and edits made in the card.
      - single-scripture-rcl's `ScriptureCard` has a new optional `onBookLoaded({ cardNum, resourceId, owner, languageId, ref, bookId, bookObjects })` prop, called whenever the card's book loads or changes. Packed as `3.5.8-beta.7`.
      - `WorkspaceContainer` passes `onBookLoaded` to card 0 and uses the book only while it is the ULT/GLT of the current owner, GL and book, since the user can switch that card to another bible. If the card shows another bible, suggestions stay "loading".
      - **tWL list GL Quote column:** it uses the same book. translation-helps-rcl `useContent`/`useExtraContent` take a new optional `glBooks` (packed as `3.6.11-beta.8`, with tests in `src/hooks/__tests__/useExtraContent.test.js`).
        - Given an array, the list gets its GL quotes from those books and loads nothing itself. Given null, it shows no GL quotes yet. Undefined keeps the old behavior: it loads the GL bibles from `master`.
        - `WorkspaceContainer` passes `twlGlBooks`: the literal card's book, null while it loads, or undefined if that card has been switched to another bible.
        - Only the literal bible is given, so a row the ULT doesn't align no longer falls back to the UST, as it could when the GL bibles were loaded from the tW manifest's relations.
      - The suggester is built once per book. Edits made later reach the current verse's alignments and the GL Quote lookup, which read the card's latest book, but not the rest of the book's counts until the book is opened again.
    - Saves the book's tWL pairs when its SHA changed (DCS contents API).
    - Builds the suggester from: the current book's alignments; the aligner's saved counts, where the current book may count twice, as in the aligner; and every saved book's tWL pairs plus the user's selections.
    - Exposes `status`, `getSuggestions`, `getGlQuote`, `saveSelection` and `clearHistory`.
    - Called in `WorkspaceContainer` and passed to the tWL and tN cards as `glQuoteHistory`.
  - UI:
    - `OrigQuoteSelector/GlQuoteSuggestions.jsx` has the GL Quote field, the Refresh Suggestions button (disabled when the field is empty or the history is still loading, with a tooltip saying why), and the list with confidence bars, APPLY buttons, hover preview and an out-of-date note.
    - `QuoteSelectionDialog` holds the suggestions. Refresh replaces the selection with the top one.
    - `ResourceCard` (Add Row) and `EditTsvRowDialog` keep the GL Quote and save the selection when the row is added or saved.
    - **Initial GL Quote:** when a tWL or tN add/edit dialog is shown, `ResourceCard` works out `initialGlQuote` (`useInitialGlQuote`) and passes it in (to `EditTsvRowDialog` for edit, which passes it on, and to `QuoteSelectionDialog`).
      - The value is the item's current GL Quote: for tWL, the GL Quote the list shows for the row (for Add Row, the row Add was clicked on). If the item has none (always so for tN), it is the literal-bible text aligned to the row's quote.
      - The literal-bible lookup is `glQuoteHistory.getGlQuote(origWords, occurrence, reference)`. It uses translation-helps-rcl's `getAlignedTextFromBible` on the literal book, which is what the tWL list uses for its GL Quote column, so the two agree. It matches the quote's words and occurrence in the literal verse's `\zaln` milestones and needs nothing from the original-language verse. The occurrence must be passed as a string: a number matches nothing.
      - If the literal bible is still loading, it is tried again on each render until there is a value. After that it is kept until the dialog is shown again or another row is shown.
      - **GL Quote kept by the add/edit dialog:** each dialog holds the row's GL Quote. It is filled with `initialGlQuote` when the dialog is shown, using `usePrefillGlQuote`, which never overwrites what the user typed or cleared. `QuoteSelectionDialog` shows that value and reports every change back with `onGlQuoteChange`.
      - Both dialogs show it in a read-only "GL Quote" line (`GlQuoteLine`), marked when it differs from the initial value.
      - **Edit:** a changed GL Quote alone enables Save. Save calls `onSave(values, { glQuote })`. `ResourceCard.saveEditedRow` saves it to the history only when the GL Quote, the quote or the Occurrence changed, because unchanged it is just the literal bible's own alignment. If only the GL Quote changed, the TSV file is not written.
      - **Add:** the new row's GL Quote is saved to the history with the row.
      - The GL Quote is not a TSV column; the tWL list's GL Quote column still comes from the literal bible.
      - Tests in `src/hooks/__tests__/useInitialGlQuote.spec.js` and `usePrefillGlQuote.spec.js`, with jsdom.
  - Tests: `glQuoteSuggester.spec.js` (13) and `glQuoteHistory.spec.js` (7).
- **Not done yet:**
  - A way to see and clear the saved history in the UI (`clearHistory` exists, but no button).
  - Choosing a single-verse literal verse for ranges: source A is skipped for range references, which is the same as for tWL pairs.
  - Browser checks.
- **Cost on every book open:**
  - The literal book is downloaded again. The tWL list card loads it too, for its GL quotes, but keeps it inside translation-helps-rcl.
  - The tWL file is fetched once to check its SHA.

### Measurements (step 6)
Setup: leave-one-out on real en_twl rows. Each row's GL quote is its ULT-aligned text. The history was built without that row's pair and without its verse's alignments. Script: `scratchpad/measureGlQuote.spec.js`, not in the repo.
- A = current-verse alignments only.
- BC = book alignments + tWL pairs, without A.
- ABC = all three.

| Book | rows | A #1 / top 3 | BC #1 / top 3 | ABC #1 / top 3 |
|---|---|---|---|---|
| TIT | 182 | 97.3% / 100% | 23.1% / 29.1% | 97.3% / 100% |
| MAT | 3100 | 95.0% / 99.9% | 64.4% / 76.1% | 94.8% / 100% |
| GEN | 5641 | 88.3% / 98.7% | 72.8% / 82.0% | 88.8% / 99.2% |

- **Remaining #1 misses with A** are mostly GL words that occur twice in the verse ("Father" for both ὁ Πατήρ and τῷ Πατρί, "peace" twice). The right one is #2.
- **BC is weak in a small book (TIT)** because it has little history. The aligner's saved counts from other books, and the tWL pairs of earlier books, are meant to fill that. Not measured yet.
- **Bug found by measuring:** aligned words were matched on loosened text, so Ἰσαάκ and Ἰσαὰκ collided. They are now matched on exact NFC text, since alignment occurrences are counted on exact text.

## Open questions (answered)
1. **Share code with the aligner?** Export `normalizeTarget`, `toVerseTokens`/`toAlignedVerse` and the key helpers (`sourceKeys`) from `enhanced-word-aligner-rcl`, and maybe put the reverse engine there, or keep a copy in gateway-edit? Exporting avoids two copies of the GL normalization (Arabic and Devanagari rules) drifting apart, but needs a release of that package.
  - Answer: export them

2. **Reuse the aligner's saved counts?** The aligner already caches per-book counts in IndexedDB (`lookupStore.ts`), which could be inverted (source key → GL phrase becomes GL phrase → source key). This would give history from every book the user has aligned, with no extra loading, but it ties gateway-edit to that package's internal storage format (`LOOKUP_STORE_VERSION`).
  - Answer: export them

3. **Which literal bible:** ULT/GLT only, or every GL bible that translation-helps-rcl lists for GL quotes (`getGlAlignmentBiblesList`)?
  - Answer: ULT/GLT only

4. **tN:** tN rows have no `glQuote` column. Should the tN dialog also prefill GL Quote (for example from the literal-bible text aligned to the current `Quote`)?
  - Answer: yes

5. **Selection history scope:** per user only, or also from other users' tWL edits? Merged tWL files already cover the second case through source C.
  - Answer: per user only for same GL and testament

6. **Picking a suggestion:** should it replace the current selection, or add to it (for building gapped quotes)? Proposed: replace, since manual clicking still adds.
  - Answer: replace.  when `Refresh Suggestions` is pressed it should replace the current selection with the top suggestions, and each suggestion should have an `APPLY` button next to it.
