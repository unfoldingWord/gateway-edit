# Plan: Save the card layout to the user's Door43 account (issue #816)

**Status: built, not committed.** Step 1 passed on QA and production. What differs from the plan:
- The very first save, which creates the repo, comes 1.5 seconds after the change instead of 10, so that it isn't lost when an incognito window is closed soon after.
- If the account couldn't be read in time and this browser never had the user's layout, it doesn't save over the one in the account. Changes made in that session aren't kept in the account.
- The grid also changes the layout by itself. Only moves and resizes that follow a mouse or touch release count as the user's.
- Only the public repo problem is shown to the user. If the repo isn't ours, or is from a newer version, that is only logged.
- **Added at the user's request:** the organization, language and Bible reference are saved too (`owner`, `languageId`, `bibleReference`).
  - Account Setup is skipped if the organization and language are known after login.
  - Choosing an organization or going to another verse also creates the repo, so nearly every user gets one.
  - A change of only the verse is saved after 5 minutes without another, or when the page is hidden or closed, to limit commits. An unsent verse never undoes settings that another browser saved since.
- **Also added:** settings of each card (`cardSettings`): the scripture it was switched to, the verse/chapter view, font size, Markdown view and columns. Also the recent scriptures (`scriptureVersionHistory`).
  - Scriptures whose repo isn't public stay in that browser only. Titles are replaced by the name of the repo, since a card can save the title of the scripture it showed before.
  - Not saved: the size and place of dialogs, the selected note, the feedback form, the server and developer settings.
- The file is `settings.json`, since it holds more than the layout.
- Logging in elsewhere ends the earlier login's access (the app already did this), so two browsers can't both save at once. Unsent changes wait for the next login.

## Problem
- The layout is saved only in this browser, so an incognito window, a cleared cache or another computer starts from the default.
- PR #817 can't work: `/api/v1/user/settings` has a fixed list of fields and drops anything else. The PR also never saves "Reset Resource Layout", and misses the hidden and added cards.

## Where to save it
- **A private repo on the user's own account**, `<username>/gatewayedit-settings`, with one file, `settings.json`, read and written with the Gitea API. gatewayEdit already reads and writes files in repos this way.
- **Created only when needed:** at the first save, so never for a user who keeps the default layout. Its description says what it is for and that deleting it only resets the saved layout.
- **Each save is a commit.** To limit them, save 10 seconds after the last change, and only if something differs.
- **Checked:** our login may create a private repo, and it doesn't appear in the catalog or in a search without a login.
- **Considered instead:** a user variable (`/user/actions/variables`), which needs no repo or commits but is meant for Actions.

## What is saved
- One JSON file with a format version and the time saved, holding these per-user settings: `resourceLayout`, `preCurrentLayout`, `minimizedCardIds`, `minimizedCardITitles`, `addedScriptureCards`, `addedScriptureCardPositions`, `hasResearchCard`, `owner`, `languageId`, `bibleReference`.
- They go together, because a layout without its added or hidden cards would be wrong.

## Privacy: no confidential user information on Door43
- Save only the settings listed above, each reduced to known fields: card IDs, positions, sizes, titles, the repo an added card shows, and the organization, language and Bible reference. Anything else is dropped, so a new setting is never sent by accident.
- Never save the user's name, email, login token, feedback form, selected quote, or any text or edits.
- **Added cards:** remove any login, token or query from repo links. Leave out cards for repos that aren't public, since even the name could be confidential; they stay in this browser only.
- **Must be private:** create the repo as private, and check that it still is at login and before each save. If it is public, don't save, and tell the user why. Never change its visibility ourselves.
- **Commits:** git records an author. Send the username and a no-reply address, never the user's real name or email, and use a fixed message, "Update settings".
- **History keeps old values,** so the filter must run before every save; a later save can't take something back.
- Never put the saved values or the token in a URL, the console or an error message.
- Treat the file as if others might see it: nothing in it should matter if they did.

## Steps
1. **Test the API (stop here if it fails):** with a QA test account logged in through the app, create the private repo, then create, read and update the file with made-up data. Confirm that a second account and a logged-out browser can't see the repo, in search or the catalog either, and that the commit shows no real name or email. Repeat on production, then delete the test repos.
2. **`src/utils/accountSettings.js`:** find or create the repo, and read and write the file, with the privacy filter applied to every write. A missing repo or file means nothing is saved yet. Updating needs the file's current `sha`; if another window saved first, read it again and retry once. Errors never log the user out or open a network pop-up. If a repo with that name exists but isn't ours, leave it alone and don't save.
3. **Load at login:** `src/hooks/useAccountLayout.js`, used in `StoreContext`, puts the account's values in localStorage before the cards open, then has the settings re-read. Wait 3 seconds at most, then open with the local layout and ignore a late reply, so cards never jump.
4. **Save on change:** `setUserItem` in `useUserLocalStorage.jsx` reports changes to the listed settings, including those made inside the RCLs. Save 10 seconds after the last one, one save at a time, and only if the values differ from the last saved. Also save when the tab is hidden or the user logs out.
5. **Don't overwrite good data:** defaults written at startup are not changes. Save nothing until the account has been read successfully; if that failed, retry it before the first save.
6. **Docs:** add the new storage to `CLAUDE.md`.

## Which layout wins
- The account's, unless this browser has changes it couldn't send (a saved "not sent" flag); then this browser's.
- Nothing in the account yet: this browser's layout is uploaded if the user has changed it, so current users keep theirs.
- Two windows open at once: the last change wins. An open window doesn't update itself.
- Production and QA each keep their own copy.

## Verification
- Unit tests: read, create the repo and file, update, outdated `sha`, repo deleted or made public, 401/403/404, timeout, bad JSON, newer format, too large; defaults not uploaded; failed read never overwrites; reset is saved; unsent changes win; switching users never mixes layouts.
- Privacy tests: unknown settings and fields are dropped; links lose logins and tokens; cards for private repos are left out; no name, email or token is in what is sent, committed or logged. In the app, read the saved value back and check it by eye.
- In the app, on QA and production: arrange, hide and add cards in incognito, close, reopen and log in. Then repeat offline, with a reset, and in two browsers.

## Checked in a browser
- With the test account on QA and production, in new browser profiles: no repo until the first change, move and hide cards, close the tab at once, and log in again with the layout restored.
- On QA: choose an organization and language in Account Setup, go to another verse and close the tab. In a new profile the setup never showed, and the cards opened at that verse.
- On QA: offline and back, add the Research card, reset, log out, and the message about a public repo (with a faked reply).

## Still to check
- That another logged-in user can't see the repo (only a browser without a login was tested), a touch screen, the desktop app, and added scripture cards in the real app.

## Questions for you
- Is it worth doing? The last comment on the issue says "Maybe it's not worth it". It is a moderate change, and every user who changes their layout gets an extra repo.
- Is `gatewayedit-settings` a good name? Users will see it in their repo list.
- Is richmahn happy with the app creating a repo for each user? Worth asking before step 2.
