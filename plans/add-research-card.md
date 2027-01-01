# Plan: Add a Research card

**Status:** all steps are built. What is left to check is under "Verification", and later ideas are under "Not done".

## What the user sees
- **Add:** "Add Research Card" in the left hamburger menu, below "Add Scripture Card". There is one Research card; if it is already open, the item scrolls to it, and if it is hidden, it restores it.
- **Read:** the card follows the current book, chapter and verse, and shows the research as formatted text. It is read-only.
- **Switch:** a title bar button switches between the current verse and a chapter summary, like the button on the scripture cards. The choice is remembered. The summary lists each item once, with links to its verses.
- **Language:** the card uses the research repo for the user's organization and gateway language if there is one, and otherwise falls back (see "Which repo"). It shows which repo it is using, so English content isn't a surprise.
- **No data:** about one verse in four has none, and the card says so. If a translated repo has no file but English does, the card offers the English one.
- **Links:** clicking a link opens its content in a floating card that can be dragged and resized, while the workspace stays usable. Links inside it open in the same card, with a Back button.
- **Manage:** move, resize, hide, change font size, and remove (with a confirmation). The card is saved per user in this browser.

## What I found
- The research data is in the public repo [unfoldingWord/en_resources](https://git.door43.org/unfoldingWord/en_resources), branch `master`. All 66 books are there.
- Door43 serves the files to a browser app without a login: raw addresses return the Markdown and images and allow requests from any site, and a missing file returns 404. Files may be cached for 6 hours, so updates can take that long to appear.
- "Add Scripture Card" already has most of the pattern: menu item, saved positions, removal. Its layout code handles only scripture cards.
- `Card` (translation-helps-rcl) accepts extra title bar buttons and any content. All the work can stay in gateway-edit.
- `CardContent` shows Markdown for tA and tW, but it leaves no chance to fix image addresses or clean the HTML, so this card should not use it. The converter it uses, `markdownToHtml` from `markdown-translatable`, can be called directly.
- Tested on `markdownToHtml`: headings, lists, images, links and inline HTML work. It does not sanitize: a `<script>` and an `onerror` handler came through unchanged. Markdown tables come out as plain text, but the research files have none.
- `dompurify` is installed only through another package.
- `useResourceClickListener` already opens `rc://` and tW/tA links from any card in a pop-up (`DraggableCard`). Any other link shows an error there, and it cancels every click's default action, so ordinary links don't open either.
- That pop-up can be dragged but not resized, and it is a modal dialog, so it blocks the workspace while open.
- `react-draggable` is already a dependency. `react-resizable` is installed only through another package.

## Which repo
The card uses the first of these that exists on `https://git.door43.org`:
1. `<current organization>/<current language>_resources`
2. `unfoldingWord/<current language>_resources`
3. `unfoldingWord/en_resources`

- Example for organization `es-419_gl` and language `es-419`: `es-419_gl/es-419_resources`, then `unfoldingWord/es-419_resources`, then `unfoldingWord/en_resources`.
- Only a 404 moves on to the next repo. A network or server error shows an error with Retry, so a brief outage doesn't switch the user to English.
- The choice is per repo, not per verse. A missing file normally means "no research data", so it can't tell us that a verse hasn't been translated yet. When a translated repo has no file, the card also checks `unfoldingWord/en_resources`, and offers the English file if there is one.
- Only `unfoldingWord/en_resources` was found when I searched Door43, so for now everyone gets English.

## Data layout
```text
rut/2/7.md                       one card per verse; no file if the verse has no data
rut/2/chapter.md                 chapter summary; no file if the chapter has no data
psa/60/front.md                  Psalm titles
articles/flora-3.1.1.md          handbook articles, shared by all books
words/teknon-4.md                Greek translation advice, shared by all cards
guides/textual-reasons.md        why readings were set aside, linked from textual notes
routes/075-ruth.md               Bible routes, with a .geojson file beside each
images/WEB-0055_barleyhead.jpg   at most 640 pixels
```
- Book IDs are lowercase, and chapter and verse numbers have no leading zeros. Verse numbers already follow unfoldingWord numbering.
- Links and images use relative paths, such as `../../articles/flora-3.1.1.md`. There are no `rc://` links or heading anchors.
- Each view needs one request for its text, plus its images. The fullest verse has 35 images (Deuteronomy 8:8) and the fullest chapter has 97 (Leviticus 11).
- Each card carries its own image credits, United Bible Societies attribution and, where used, MACULA credit. All must stay visible.
- The files are built by `plans/build_research_cards.py` in the ubs-open-license repo. Fix content there, not by hand.

## Steps
1. **Data:** copy a few files from `en_resources` into a test fixture: Ruth 2:7, its chapter file, one article and one route. *(Built with the Ruth 2:7 and chapter files only; the tests didn't need the others.)*
2. **Finding the repo:** `src/utils/researchRepo.js` builds the list above without duplicates (for `unfoldingWord` and `en` it is one repo), and checks each with `/api/v1/repos/<owner>/<repo>`. It uses the repo's default branch, and remembers the repos it found until the page is reloaded. Failed requests and "not found" are not remembered, so a repo published while the app is open is found at the next verse or language change. The server, `unfoldingWord`, `en` and `_resources` go in `src/common/constants.js`.
3. **Paths:** `src/utils/researchHelpers.js` builds the address of a verse or chapter file in the chosen repo, and turns a relative link or image path into a full address, based on the file it is in.
4. **Loading:** `src/hooks/useResearch.js` fetches and caches files by address, and ignores late replies after navigation. It treats 404 as "no research data", separate from a network error, which can be retried. It sends no login token.
5. **Card:** `src/components/ResearchCard.jsx` puts the content inside `Card`, plus the view button. When a verse has no data, it says so and offers the chapter summary. If the English file exists, it also shows a "Show in English" button, for verses and chapter summaries. English content is labeled, and its links and images come from the English repo. Going to another verse returns to the translated repo.
6. **Rendering:** `src/components/ResearchContent.jsx`, used by this card and the floating card, does this in order: `markdownToHtml`, fix link and image addresses, sanitize with `dompurify` (add it to `package.json`), then show.
   - Load images only as they scroll into view, and fit them to the card's width.
   - Keep the `dir` and `lang` attributes, which Hebrew needs.
   - This is in `src/utils/researchHtml.js`. It also removes `id`, `class` and `style`, so the data can't affect the rest of the app.
7. **Link targets:** `src/utils/researchLinks.js` works out what a link points to:
   - A Markdown file in the repo (verse, article, word or route): fetch and show it.
   - An image: show it with its description and credit, which are in the paragraph after it.
   - A link clicked with Ctrl, Cmd, Shift or Alt: leave it to the browser.
   - A `.geojson` file: open it in a new browser tab. Showing it on a map is a later step.
   - Any other website: open it in a new browser tab. Most sites don't let another page fetch or embed them.
8. **Floating link card:** `src/components/ResearchLinkCard.jsx` is a non-modal window with a title, Back, "Open in new tab" and Close. It uses `react-draggable` and `react-resizable` (add it to `package.json`), stays within the window, and remembers its size and position (`src/utils/floatingBox.js`). Esc also closes it. `src/hooks/useResearchLinks.js` keeps the history for Back, and `src/hooks/useResearchFile.js` loads the page. It shows loading, not-found and network errors.
   - The Research card and this card handle their own link clicks and stop them reaching `useResourceClickListener`, so the old pop-up doesn't open too. Other cards' links don't change.
   - It is rendered in `WorkspaceContainer`, outside the grid, so dragging it can't drag the Research card.
9. **Menu:** add the item to `Drawer.jsx`, on the workspace only. It sets `isResearchCardRequested` in `StoreContext`, and the workspace then adds, restores or scrolls to the card. Whether the user has the card is saved by `useAddedScriptureCards`, like the added scripture cards.
10. **Workspace:** add the card to `WorkspaceContainer.jsx` with the fixed ID `resource_card_research`. Extend `useAddedScriptureCards` so its layout code also places and restores this card, including after "Reset Resource Layout".
11. **Text:** put all new text in `src/common/translation.json`.

## Verification
- Unit tests: the repo search (each of the three found, duplicates, 404 compared with a network error, changing organization or language, a late reply for the old language), file paths (including Psalm titles), relative links and images from each folder, missing verses and chapters, the English offer (file in English, in neither repo, and not offered when already using English), unsafe HTML removed, late replies, network errors, each type of link (including broken links), and layout for both kinds of added card.
- In the app, with the sample data: add, switch views, navigate, move, hide, restore, reset layout, reload and remove. Check Leviticus 11 (97 images), a verse with no data, a Psalm title, Hebrew text direction, and offline.
- Search order in the app: use mocked replies for the first two repos until a translated one exists, then change organization and language with the card open.
- Links in the app: open each type, follow a link inside the card and go Back, drag and resize it (also in a small window), change verse while it is open, and check that links in the tN and tA cards still work as before.

### Done
- All 282 unit tests pass, including the new ones, and ESLint passes on the Research files.
- In a browser with a stand-in login and live `en_resources` data: every item above except those under "Still to check". The Spanish repo and the network error were simulated.

### Still to check
- Dragging and resizing the Research card itself, and its font size.
- Leviticus 11 (97 images).
- Changing organization while the card is open (changing language was checked), and clicking a route's `.geojson` link. Both have unit tests.
- Logging out and in with a real account, and editing and saving in other cards while the Research card is open.
- The floating card's network error and "page not found" messages (the loading code has unit tests).
- A touch screen, and the desktop app.

## Decided
- The repo search order above.
- Offer the English file when a translated repo has none.
- Verse links, including those in the chapter summary, open in the floating card. The workspace stays on its verse.
- There is one floating card. Clicking another link, in the Research card or in the floating card, replaces its content, and Back returns to the previous content.
- One file per verse, and none for verses without data.
- Chapter view is a summary, because that is what the chapter files hold.

## Not done
- If a translated repo has no file for a link, the floating card says the page was not found. It doesn't offer the English page, as the Research card does.
- Showing route `.geojson` files on a map.
