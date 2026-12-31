# Plan: Chapter view for the Literal, Simplified and Original Language cards

## What the user sees
- The "Show whole chapter" button that added read-only cards already have, on all three built-in cards. Each card remembers its own setting.
- The current verse is marked and scrolled to. It works as it does today: edit, align, save, warnings and quote highlighting. The other verses are read-only.
- Clicking another verse's number goes to that verse, with the usual unsaved-changes prompt first.

## What I found
- `single-scripture-rcl` 3.5.12, already installed here, has `ChapterView` and the button. One line in `ScriptureCard.tsx` (`canShowChapter = readOnly && !usingOriginalBible`) limits them to added cards.
- Removing that limit alone isn't enough: `ChapterView` replaces the `ScripturePane`s, which do the editing and aligning. Editing would stop, the align button would do nothing, and switching views could lose unsaved edits.
- Lexicon entries load only for the current verse, so other Greek or Hebrew words would say "Go to this word's verse to load its entry".

## Steps
1. **Allow it (single-scripture-rcl):** show the button on every scripture card.
2. **Keep the current verse live (single-scripture-rcl):** `ChapterView` shows the existing `ScripturePane` for each current verse, and plain text for the rest. Switching views must not remount the panes, so unsaved edits survive. Added cards get the same layout.
3. **While editing (single-scripture-rcl):** disable the view button when a verse's text box is open, as the align button does.
4. **Go to a verse (single-scripture-rcl):** add an optional `onVerseSelect({ chapter, verse })` prop. Verse numbers are keyboard-accessible buttons only when it is given. A verse span goes to its first verse.
5. **Connect it (gateway-edit):** in `WorkspaceContainer.jsx`, pass `onVerseSelect` to all scripture cards. It calls `checkUnsavedChanges()`, then `onReferenceChange()`.
6. **Lexicon (both repos):** the original language card reports when it shows a chapter. `WorkspaceContainer` then loads that chapter's entries in one request, after the current verse's. `useLexicon` skips requests made during another, so it must queue this one.
7. **Text and docs:** add the verse button's label to `translation.json` and the RCL's `localize.ts`; update the card's README.
8. **Release:** publish `single-scripture-rcl`, then update its version in `package.json`.

## Phase 2 (later): edit any verse
1. Clicking another verse's text in an editable card checks for unsaved changes first, using the same prompt as Phase 1's verse numbers. If the user cancels, nothing changes.
2. Otherwise the app goes to that verse, and all the cards update to it.
3. The clicked verse then opens for editing in the card where it was clicked, once that card has updated.
- Only the current verse is ever live, so saving and aligning don't need to change.

## Verification
- Unit tests: button on each card type, current verse editable and others not, edits kept when switching views, verse click, verse spans, lexicon queue.
- Test the Babel output of `single-scripture-rcl` too, since code that passes `tsc` and Jest can still miscompile.
- In the app, both testaments: edit, switch views, save, align, select a tN quote, go to another verse with unsaved edits, and hover words. Check speed with Psalm 119 in all three cards.

## Decisions
- Each card has its own button; there is no switch for all three.
- Phase 1: only the current verse is editable.
- Phase 2: any verse can be edited, by making it the current verse first.
