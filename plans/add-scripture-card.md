# Plan: Let the user add read-only scripture cards

## What the user sees
- **Add:** a new "Add Scripture Card" item in the left hamburger menu, just above "Reset Resource Layout", opens a dialog that asks for the repo URL. The URL is checked before the card is added, and any problem is shown in the dialog.
- **Use:** the card follows the current verse and highlights quotes like the others. It can be moved, resized, hidden and restored. It has no edit, align, save, update or merge.
- **Remove:** "Remove Resource Card" in the card's settings menu, with a confirmation. A hidden card must be restored first.
- **No switching:** an added card always shows the repo it was added with. To see a different one, add another card.
- **Repo URL on hover:** hovering the title of any scripture card, built-in or added, shows the URL of its repo, e.g. `https://git.door43.org/unfoldingWord/en_ult`.
- Added cards are saved per user in this browser, like the layout, and stay when the user changes gateway language or organization.

## What I found
- Each scripture card's settings menu can already switch to another Bible by URL. The checks we need (valid URL, repo exists, is a Bible) are there, but locked inside `useScriptureSettings` in single-scripture-rcl.
- The shared card already has a remove button (`onRemoveCard`). Nothing uses it yet, and its text is English only.
- The original language card is already read-only: `ScriptureCard` turns off editing, alignment, the user branch and merge reporting for it. But it decides this from the resource being Greek or Hebrew, so there is no way to ask for it on another Bible.
- Cards report merge status by resource ID alone, so an added `ult` card would overwrite the Literal Translation card's status.
- The grid gives a card with no saved position a tiny 1×1 space. This would happen on adding a card, on "Reset Resource Layout", and on restoring any hidden card, because restoring brings back an older saved layout.

## Steps
1. **single-scripture-rcl, read-only:** add a `readOnly` prop to `ScriptureCard` that makes any Bible behave like the original language card, by extending the checks that card already uses. It turns off editing, alignment and their warnings, never looks for or creates a user branch, skips merge and update reporting, and leaves the Bible selector out of the settings menu (font size and remove stay).
2. **single-scripture-rcl, shared pieces:** move the URL check into an exported `getScriptureFromUrl()`, used by the settings menu and the new dialog. Add `onRemoveCard` and pass it to the card. When the URL names no branch or tag, ask the server for the repo's default branch; today's code assumes `master`.
3. **single-scripture-rcl, title hover:** wrap the title in a tooltip styled like the lexicon and warning ones. Build the URL from the server, owner, language and resource the card has loaded. The existing `getRepoUrl()` can't be used as is: it misreads the original language card's link, which is an API address.
4. **translation-helps-rcl:** allow the remove button's text to be translated.
5. **Saved list (gateway-edit):** keep `addedScriptureCards` in `StoreContext` with `useUserLocalStorage`: card number, title, server, owner, language, resource, branch or tag, and link. Numbers start at 3 (0–2 are taken) and aren't reused.
6. **Dialog (gateway-edit):** `AddScriptureCardDialog.jsx`, opened from the new item in the left hamburger menu (`Drawer.jsx`), with Add and Cancel and a "checking" state. Don't add duplicates: warn "You already have that card", with its title, and keep the dialog open. If that card is hidden, say it can be restored from "Recent cards". Hide the menu item on the settings page.
7. **Workspace (gateway-edit):** add the saved cards to `cards` in `WorkspaceContainer.jsx`, using their own server, owner and language. Give each a fixed ID as its grid key, not its title, since two cards could share a title.
8. **Layout (gateway-edit):** a helper that gives any added card missing from the layout a normal size at the bottom, for every screen width. Remember each added card's last size and position so hiding and restoring keeps them.
9. **Removing (gateway-edit):** delete the card from the list and layout, and clear its saved settings and font size.
10. **Localization:** all new text goes in `translation.json`.
11. **Release:** publish the two RCLs, then update their versions in `package.json`.

## What counts as a duplicate
- Another added card with the same server, repo and branch or tag.
- The original language card, if it is showing that repo (UGNT or UHB), whichever testament is open.
- Not the Literal or Simplified Translation cards: those are editable and show the user's edits, while an added card shows the default branch.

## Verification
- Unit tests: the URL check (bad URL, missing repo, not a Bible, SSH and door43.org links, branch or tag, a default branch that isn't `master`), the duplicate check, the repo URL (built-in, original language, other server), the layout helper, and adding and removing cards.
- In the app: hover the title of every scripture card, in both testaments, and check the URL opens the right repo.
- In the app: add, move, resize, hide, restore, reset layout, reload, log out and in, change language and organization, remove. Try two added cards and a book the repo doesn't have.
- Add a second copy of the current ULT with unmerged edits: the original must still edit, save and merge, and the added card must make no branch requests.

## Decisions (from your answers)
- Users can add several cards, with no limit, but not duplicates.
- An added card can't be switched to another Bible.
- An added card shows the repo's default branch, not the user's unmerged edits.
- Repos on other servers are allowed, e.g. a QA repo while on production.

## Question for you
- If the URL names a branch or tag, e.g. `.../en_ult/src/tag/v86`, should the card show that version? I assumed yes, with the default branch used only for a plain repo URL.
