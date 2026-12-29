# Plan: Validation warnings on the scripture, tN and tWL cards

## What is checked today
- **Literal and Simplified Translation** share `ScriptureCard` (single-scripture-rcl). Its link icon has one check, `isUsfmAligned()` in `useScriptureAlignmentEdit.tsx:96`: every target word is aligned, and every original word has a target word.
- **Gap, confirmed by test:** an alignment to an original word that isn't in the verse still shows "Alignment is Valid" if everything else is aligned. If it replaces a real word, the icon says "Invalid", the same as an unfinished verse.
- **Hidden fix:** opening the aligner, or finishing a verse text edit, runs `migrateTargetAlignmentsToOriginal()`, which drops those alignments without telling the user.
- **tN:** `checkTnQuote()` checks Quote and Occurrence against the original verse, including intros, general notes, `-1` and verse ranges.
- **tWL:** `checkOrigQuote()` checks OrigWords and Occurrence, `useTwLinkCheck()` checks the TWLink format and that the article exists, and `checkTags()` checks Tags.
- **Gap:** the tN and tWL checks run only in the add and edit row dialogs, and don't block saving. Rows already in the file are never checked on the card.

## Proposed behavior
- A yellow warning triangle in the card's icon bar, shown only when the current verse has problems. The tooltip gives the count; clicking lists each problem with its verse.
- Warnings only: nothing is blocked or changed. No icon while data is loading or a check can't run (`unknown`).
- The link icon keeps its meaning (alignment finished or not). The warning icon means something is wrong.

## Steps
1. **Shared icon (translation-helps-rcl):** reuse the unused `alert` icon in `Card.js:256`. Replace the black speech bubble and its dot with MUI's filled `Warning` triangle in yellow (start with `#FBC02D`, and check that it stands out on the white card). The dot goes because a dot already means "update available".
   - Add `onAlertClick` and `alertTitle` (tooltip and `aria-label`) props, replacing the click handler that only logs. `alert` stays false by default, so other cards don't change.
   - Export the triangle button on its own too, so tWL rows use the same icon.
   - Export a small `ValidationProblemsPopup` that lists `[{ reference, message }]`, for both card types.
2. **Scripture check (single-scripture-rcl):** add `getAlignmentProblems(targetUsfm, originalVerseObjects)`. It uses the `unmatched` flag that word-aligner-rcl already sets, on alignments that have target words. My test flagged wrong words, extra words and wrong occurrence totals, but not case differences or unaligned words.
3. Run it wherever `isUsfmAligned()` runs, so it follows unsaved edits, but on the text before migration. Report per verse next to `versesAlignmentStatus`, and pass `alert`, `alertTitle` and `onAlertClick` to `Card`. Skip the Original Source card.
4. **tN and tWL check (gateway-edit):** add `src/utils/rowValidation.js`, which runs the existing checks on every row of the current verse, and pass the same three props to `Card` from `ResourceCard`. Clicking a problem selects its row.
   - New for tWL: TWLink is empty.
   - New for tN: Note is empty, or SupportReference isn't `rc://<language or *>/ta/man/<manual>/<article>` or its article (`<manual>/<article>/01.md`) isn't in the translationAcademy repo. An empty SupportReference is fine: about 1 in 5 English notes have none.
   - New for both: ID is missing, or used by another row in the book file.
   - Leave out the "`other` links usually have no tags" check at first. It would flag 170 of 7,372 `other` links in six English books, 154 of them in Psalms. The add and edit dialogs keep it.
   - **tWL rows:** each row with a problem also shows the yellow triangle, first in its action buttons (`twlRowActionButtons` in `ResourceCard.jsx`, which already gets the `rowIndex`). Its tooltip lists that row's problems, and clicking it opens the edit row dialog, where the problems can be fixed. If editing is off, it opens the problem list instead. It must stop the click from also selecting the row.
   - Validate the rows as shown, including unsaved edits (`listItems`), and keep the results by row index so the card icon and the row icons always agree.
   - **tN note shown:** if the current note has a problem, show a yellow strip above it in `ResourceCard.jsx`, e.g. "This note: Quote is not in this verse", with an Edit button that opens the edit row dialog (hidden if editing is off). No strip means the note shown is fine.
   - **tN icon bar:** the triangle covers every note in the verse. Its tooltip says which notes, e.g. "2 of 5 notes have problems: 3 and 5 (this note)", numbered like the card's note counter. Clicking it lists the problems by note with the current one marked, and picking one goes to that note through the same `showSaveChangesPrompt` as the arrows, so unsaved edits aren't lost.
5. For article lookups, generalize `checkTwArticleExists()` and its cache to cover tA too, and check only the current verse's links.
6. **Localization:** every new string goes in `src/common/translation.json` and is shown with `translate()`: tooltips, `aria-label`s, the popup title and close button, the tN strip and its Edit button, and the phase 2 message. No text is written in the components.
   - Checks return `{ key, params }`, not text, as the existing ones do. Reuse the `check.*` keys, and put new checks there and new UI text under `validation.*`.
   - Use whole sentences with `{{placeholders}}` (never joined pieces), and separate keys for one and many, like `check.tags_unknown_one` / `_many`.
   - translation-helps-rcl has no `translate`, so its triangle and popup take already-translated text as props. That includes replacing the hard-coded `aria-label='warning'` in `Card`.
   - `ScriptureCard` already receives `translate` from gateway-edit, so it uses that with the `validation.*` keys, and falls back to English for apps that don't pass it.
   - Existing text also moved to localization: "Alignment is Valid" / "Alignment is Invalid" (`alignment.*`), and the shared card's "Save", "Saved", "Minimize", "Preview" and its pair "Markdown" (`card.*`, passed to `Card` in a `labels` prop).
7. Publish translation-helps-rcl, then single-scripture-rcl, then update both versions here.

## Phase 2: tell the user about dropped alignments
8. In `ScriptureCard.tsx`, when the user picks a verse to align that has alignment problems, list them before the aligner opens, with "Open aligner" and "Cancel" buttons. The message comes first, not after, so the aligner dialog can't cover it and the user can back out before anything is dropped.
   - Finishing a verse text edit also drops these alignments, so list the ones removed after the edit.

## Verification
- Unit tests: good, wrong, extra, wrong-occurrence, unaligned and verse-span alignments; tN intros, ranges and `-1`; bad tWL links and tags; empty TWLink and Note; bad, missing-article and empty SupportReference; missing and duplicate IDs. Also test that every new key, including those used by single-scripture-rcl, is in `translation.json`, as the existing check specs do.
- In the app with `yarn dev:local`: the icon appears, updates after an edit, clears after a fix, and resets on navigation. On tWL, only the rows with problems have a triangle, and it still fits at narrow card widths. On tN, check four cases: no problems, only the note shown, only another note, and both; also a verse with one note (no counter), and going to a note with unsaved edits. Then scan a few real books to see how many warnings appear before release.

## Decisions (from your answers)
- A wrong occurrence total (`1/2` when the word appears once) is a warning, worded separately from "word not in verse".
- Only the current verse is checked, not the whole book.
- The user is told, before the aligner opens, which mismatched alignments it will drop (phase 2).
- Also check for an empty TWLink or Note, a bad SupportReference, and missing or duplicate IDs.
- On tWL cards, each row with a problem has its own warning icon, as well as the one in the icon bar.
- On tN cards, a strip above the note marks a problem in the note shown; the icon bar triangle covers the whole verse.
- All new UI text is localized, along with the two alignment strings and the shared card's Save, Saved, Minimize and Preview/Markdown.
- The warning uses the existing `alert` icon, changed to a yellow MUI warning triangle.
- Words that match the read form (Qere) that UHB v3.0.0 moved to a footnote are still a warning, with their own message. Opening the aligner drops those alignments.
- Old tN notes whose Quote isn't in the original language (English text or a heading, with Occurrence 0) get one warning, not two.
