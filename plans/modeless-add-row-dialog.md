# Plan: Modeless, draggable, resizable "Add Row" dialog for tN / tWL

## What I found
- The add-row popup is `AddRowDialog` from `uw-scripture-tsv` (`src/libs/AddRow/components/AddRowDialog.tsx`), and gateway-edit uses it at `src/components/ResourceCard.jsx:22-31` and `:655-665`.
- It is a plain MUI v5 `Dialog`: a modal with a backdrop, a focus trap and a scroll lock. The focus trap and the backdrop are why text can't be selected or pasted from the scripture panes.
- translation-helps-rcl's `DraggableModal` shows the drag pattern to reuse: `react-draggable` with a `.draggable-dialog-title` handle. uw-scripture-tsv cannot import translation-helps-rcl, so the pattern gets ported into uw-scripture-tsv rather than imported.
- `shouldDisableClick={isAddRowDialogOpen || ...}` (`ResourceCard.jsx:754`) stops clicks on tN/tWL list rows while the dialog is open.

## Decisions (from your answers)
- Add a new `AddRowDialogModeless` in uw-scripture-tsv. The existing `AddRowDialog` stays unchanged.
- Close the add-row dialog when the reference changes (book, chapter or verse).
- `DeleteRowDialog` stays modal.

## uw-scripture-tsv (`~/Development/RCL/uw-scripture-tsv`, branch `feature-mcleanb-Improve-translation-helps`)
1. Add `src/libs/AddRow/components/AddRowDialogModeless.tsx`. It takes the same props as `AddRowDialog` (`title`, `open`, `onClose`, `onSubmit`, `tsvForm`, `style`) plus optional `initialPosition` and `initialSize`.
2. Make it modeless with an MUI `Dialog` that uses `hideBackdrop`, `disableEnforceFocus`, `disableAutoFocus`, `disableScrollLock`, `pointerEvents: none` on the root and `auto` on the paper. Clicks, selection and paste then reach the other panes.
3. Dragging: a `react-draggable` `PaperComponent` with the `DialogTitle` as the handle and `cancel` on the content, so the fields stay usable. Add `react-draggable` as a dependency; gateway-edit already ships it.
4. Resizing: CSS `resize: both; overflow: auto` on the paper, with a min size (500×300) and a max of the viewport. The content scrolls and the action buttons stay pinned. Fallback if that feels poor: `re-resizable`.
5. Escape closes it only while focus is inside the dialog. Check that Autocomplete popups still render above the dialog.
6. Export it from `src/libs/AddRow/index.ts`, and add a story or sandbox example next to `AddTsvRowSandbox.tsx`.
7. Run `pnpm run check`, `lint`, `test` and `build`. Confirm that `dist/index.d.ts` includes the new type.

## gateway-edit
8. In `ResourceCard.jsx`, import `AddRowDialogModeless` in place of `AddRowDialog`. Keep `useAddTsv`, `AddRowForm` and `AddRowButton`.
9. Add a `useEffect` on `bookId`/`chapter`/`verse` that calls `closeAddRowDialog()` while the dialog is open.
10. Keep `shouldDisableClick` while the dialog is open, so `itemIndex` can't change mid-add.
11. For local development, add a `VITE_USE_LOCAL_SCRIPTURE_TSV` alias to `vite.config.js` and `scripts/use-local-deps.sh` (or use `yalc`). Then publish a uw-scripture-tsv beta (`pack-next`/`bump:beta`) and bump `uw-scripture-tsv` in `package.json` before merge.

## Verification
12. Manual checks in Vite dev, for both tN and tWL: the background stays visible; drag by the title; resize from the corner; select scripture text and paste it into a field; the Autocomplete dropdowns work; Add saves the row and Cancel discards it; navigating to another verse closes the dialog; Delete is still modal.
13. Run `npx eslint src/components/ResourceCard.jsx` in gateway-edit.
