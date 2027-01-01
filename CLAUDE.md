# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

gatewayEdit is a React web app for viewing and editing Bible translation resources (book packages) stored on Door43 Content Service (DCS, a Gitea server, default `https://git.door43.org`). It shows several scripture and translation-helps "cards" in one draggable workspace, saves edits back to DCS user branches, and has a word aligner with machine-learning alignment suggestions. Most of the domain logic is in external unfoldingWord RCL packages; this repo mainly wires them together.

## Commands

Use Yarn (there is a `yarn.lock`). Node >= 18.18; CI uses Node 20.12.2.

```bash
yarn                     # install (postinstall sets up husky)
yarn dev                 # Next.js dev server at http://localhost:3000 (8 GB heap)
yarn build               # next build && next export -> static site in ./out
yarn start               # serve the production Next build

yarn dev:vite            # alternate Vite dev server (see "Two build systems")
yarn dev:local           # Vite with sibling RCL repos aliased from ../<rcl>/src

yarn test:unit           # Jest with coverage (only tests under __tests__ dirs)
yarn test:unit-nocov     # Jest, all *.spec/*.test files, no coverage
npx jest src/utils/__tests__/lexiconHelpers.spec.js   # run a single test file
npx jest -t "test name"                                # run tests by name

yarn cypress             # Cypress, interactive (needs `yarn dev` running in another terminal)
yarn test:headless       # starts dev server and runs Cypress headless
```

- `dev`, `build` and `start` all run `scripts/set-env.sh` first. It updates `public/build_number` and writes `NEXT_PUBLIC_BUILD_NUMBER/BRANCH/CONTEXT` into `.env.local`, so those two files change when you run them.
- Cypress needs a `cypress.env.json` with `TEST_USERNAME` and `TEST_PASSWORD` for a DCS account.
- There is no `lint` script. Run `npx eslint <path>` against `.eslintrc.js`. This can fail with "couldn't determine the plugin `react-hooks` uniquely", because `eslint-config-next` may install its own copy of the plugin. If so, lint with a temporary config outside the repo that leaves out the `next` configs. Key rules: 2-space indent, `curly`, `brace-style: 1tbs`, `react/prop-types`, `no-nested-ternary`, `require-await`, `no-await-in-loop`, and `import/order` (builtin → external → internal → parent → sibling).
- Jest ignores any path that contains `components`, so component tests are not run. The jest `moduleFileExtensions` is only `js`/`ts`.
- The CI test job in `.github/workflows/main.yml` is disabled (`if: false`). CI only builds the Electronite desktop installers.

## Architecture

### Two build systems, one source tree
- **Next.js 12** (main, deployed to Netlify): `pages/_app.jsx` sets up providers and `pages/index.js` loads `WorkspaceContainer` with `dynamic(..., { ssr: false })`. Routes are `/` and `/settings`. It ships as a static export (`trailingSlash: true`, unoptimized images).
- **Vite** (alternate): `index.html` → `src/main.jsx` → `src/App.jsx`. This repeats the provider tree from `_app.jsx` and does its own simple routing with `useAppNavigation` (it detects Next by checking `window.__NEXT_DATA__`).
- If you change the provider setup or add a route, update **both** `pages/_app.jsx` and `src/App.jsx`.
- Path aliases (`@components`, `@context`, `@hooks`, `@utils`, `@common`, `@styles`) are defined separately in `jsconfig.json`, `vite.config.js`, `jest.config.js` and `.eslintrc.js`. Keep them in sync.

### State and data flow
- Provider order: `AuthContextProvider` (`src/context/AuthContext.jsx`, which handles the Gitea login and server selection through `gitea-react-toolkit`) → `StoreContextProvider` (`src/context/StoreContext.jsx`, the app-wide state store).
- `StoreContext` keeps the current reference, owner, language, server, card layout and similar settings. It persists them per user in localStorage (`useUserLocalStorage`, with keys namespaced by username). It also holds `mergeStatusForCards`: each card reports its merge status with the master branch through `updateMergeState`, and `useMergeCardsProps` / `useUpdateCardsProps` combine those reports into the header's app-wide "update from master" and "merge my work" actions.
- `src/components/WorkspaceContainer.jsx` (about 1400 lines) is the center of the app. It builds the `resource-workspace-rcl` `Workspace` grid with `ScriptureCard`s (from `single-scripture-rcl`) and `ResourceCard`s (`src/components/ResourceCard.jsx`, which wraps `translation-helps-rcl` for tN/tQ/tW/tA/TWL). It also handles network and error popups, lexicon loading, and opening the word aligner.
- `src/components/Layout.jsx` handles server selection through URL params, shows onboarding or login, and renders the header and footer.
- Cards that the user adds from the left menu (read-only scripture cards and the Research card) are managed by `src/hooks/useAddedScriptureCards.js` and `src/utils/addedScriptureCards.js`, including their place in the layout.
- `useResourceClickListener` (from `translation-helps-rcl`) listens for clicks on `window`. It cancels the default action of every click and opens links in its own pop-up, so ordinary links and form submit buttons don't work in the workspace. To make a link work, stop the click from reaching `window`, as `ResearchContent.jsx` does.
- Storage: user settings go in localStorage. Alignment data goes in IndexedDB (`app-state`/`dataStore`). The lexicon cache goes in IndexedDB (`gloss-store`). The card layout, organization, language and Bible reference are also saved in the user's Door43 account (see below).

### Settings in the user's account
The card layout (with the hidden and added cards), organization, language and Bible reference are saved in `settings.json` in a private repo, `<username>/gatewayedit-settings`, so that they survive incognito windows and work on other computers. The design is in `plans/save-layout-to-account.md`.
- **Privacy:** nothing confidential may be sent. Only what `filterSettings()` in `src/utils/accountLayout.js` copies is saved, and only while the repo is private. To save another setting, add it to `ACCOUNT_KEYS` and to that filter, or to `CARD_SETTINGS` if each card has its own key for it (such as its scripture, font size, columns and verse/chapter view). Scriptures are sent only if their repo is public, and never with the title that a card saved, since that can belong to the scripture it showed before.
- `src/utils/accountSettings.js` makes the requests. Don't use the repo functions of `gitea-react-toolkit` for this: their commits have the user's real email address.
- `src/utils/accountLayoutSync.js` decides which settings win and when to save. Each save is a commit, so a change of only the Bible reference waits 5 minutes, or until the page is hidden or closed. `src/hooks/useAccountLayout.js` connects it to `StoreContext`.
- The cards must not open before `isAccountLayoutReady`, or the grid would save its default layout over the user's.
- Account Setup is skipped when the organization and language are known after loading. `Layout.jsx` shows a spinner until then.
- Change these settings only through `useUserLocalStorage`. Changes made directly in localStorage are not saved in the account.

### Research card
Read-only background research for the current verse or chapter. The design and decisions are in `plans/add-research-card.md`.
- The data is Markdown in `<languageId>_resources` repos, always on `https://git.door43.org`. `src/utils/researchRepo.js` uses the first that exists: the current organization's, then unfoldingWord's for the current language, then `unfoldingWord/en_resources`. Only a 404 moves on to the next; other errors are shown with Retry.
- Files are `<book>/<chapter>/<verse>.md` and `<book>/<chapter>/chapter.md`. A missing file means there is no research, not an error.
- `src/utils/researchHtml.js` converts and sanitizes the Markdown. Always use it (through `ResearchContent.jsx`), because `markdownToHtml` does not sanitize.
- Links open in `ResearchLinkCard.jsx`, a floating card rendered outside the workspace grid.

### Word alignment
- `WordAlignerDialog.jsx` and `WordAlignerArea.jsx` use `enhanced-word-aligner-rcl` (`useAlignmentSuggestions`, `TrainingState`).
- Alignment suggestions come from `enhanced-word-aligner-rcl` 2.x: count tables learned from existing alignments, built on the main thread and saved in IndexedDB. No web worker is used.

### External RCL dependencies
Most behavior is in these sibling unfoldingWord packages, so bugs often belong there rather than here: `translation-helps-rcl`, `single-scripture-rcl`, `scripture-resources-rcl`, `resource-workspace-rcl`, `gitea-react-toolkit`, `enhanced-word-aligner-rcl`, `word-aligner-rcl`, `bible-reference-rcl`, `tc-ui-toolkit`.
- To develop against local copies, use `yarn dev:local`. It sets the `VITE_USE_LOCAL_*` env vars, which make `vite.config.js` alias the packages to `../<package>/src`. This works only in Vite.
- During development `package.json` sometimes points a dependency at a local `.tgz` file (for example `enhanced-word-aligner-rcl`). Switch it back to a published version before merging.

### UI libraries
Both Material-UI v4 (`@material-ui/*`, used for the theme in `src/theme.js` and most components) and MUI v5 (`@mui/*`, used in the aligner dialogs) are installed. Tailwind v2 and react-bootstrap are also used. Follow whatever the file you are editing already uses, except for modals (dialogs, drawers): use v5, like the RCL dialogs. A v4 and a v5 modal that are open together keep taking the focus from each other until the call stack overflows.

### Desktop app (Electronite)
The desktop app is a URL wrapper (`scripts/shared-build/main.js`) that loads `https://gatewayedit.com/`. It does not bundle the local build. Installers are built with `yarn mac:build-gwe-*-install` / `yarn win:build-gwe-*-install`. The intermediate build is in `scripts/gatewayedit-desktop` and the output goes to `./dist`. Electron and Electronite versions are set in `scripts/mac-build/package.json` and `scripts/win-build/package.json`.

### Misc
- `pages/api/feedback.js` sends feedback email through SendGrid. It is a Next API route, so it does not run in the static export or under Vite.
- `yarn update-languages` regenerates `src/common/languages.json`.
