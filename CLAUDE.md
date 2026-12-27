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
- Netlify runs `yarn update-languages && yarn build` on Node 20.12.2 and publishes `./out`. To reproduce a Netlify-only problem locally, stop `yarn dev` (it shares `.next` with the build), delete `node_modules`, `.next` and `out`, run `yarn install --frozen-lockfile`, then `yarn build`, and serve `./out` with a static server. The clean install matters: leftover packages in `node_modules` can change the bundles and hide the problem.
- Cypress needs a `cypress.env.json` with `TEST_USERNAME` and `TEST_PASSWORD` for a DCS account.
- There is no `lint` script. Run `npx eslint <path>` against `.eslintrc.js`. Key rules: 2-space indent, `curly`, `brace-style: 1tbs`, `react/prop-types`, `no-nested-ternary`, `require-await`, `no-await-in-loop`, and `import/order` (builtin → external → internal → parent → sibling).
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
- `src/components/WorkspaceContainer.jsx` (about 1100 lines) is the center of the app. It builds the `resource-workspace-rcl` `Workspace` grid with `ScriptureCard`s (from `single-scripture-rcl`) and `ResourceCard`s (`src/components/ResourceCard.jsx`, which wraps `translation-helps-rcl` for tN/tQ/tW/tA/TWL). It also handles network and error popups, lexicon loading, and opening the word aligner.
- `src/components/Layout.jsx` handles server selection through URL params, shows onboarding or login, and renders the header and footer.
- Storage: user settings go in localStorage. Alignment data goes in IndexedDB (`app-state`/`dataStore`). The lexicon cache goes in IndexedDB (`gloss-store`).

### Word alignment
- `WordAlignerDialog.jsx` and `WordAlignerArea.jsx` use `enhanced-word-aligner-rcl` (`useAlignmentSuggestions`, `TrainingState`).
- Alignment suggestions come from `enhanced-word-aligner-rcl` 2.x: count tables learned from existing alignments, built on the main thread and saved in IndexedDB. No web worker is used.

### Lexicons
`src/hooks/useLexicon.jsx` and `src/utils/lexiconHelpers.js` load the Greek (`<lang>_ugl`) and Hebrew (`<lang>_uhl`) lexicon repos. See `README-Lexicon.md` for the full flow. The Hebrew manifest's project identifier can be `uhl` or `uhal`, but `*_uhal` repo names are deliberately not supported.

### External RCL dependencies
Most behavior is in these sibling unfoldingWord packages, so bugs often belong there rather than here: `translation-helps-rcl`, `single-scripture-rcl`, `scripture-resources-rcl`, `resource-workspace-rcl`, `gitea-react-toolkit`, `enhanced-word-aligner-rcl`, `word-aligner-rcl`, `bible-reference-rcl`, `tc-ui-toolkit`.
- To develop against local copies, use `yarn dev:local`. It sets the `VITE_USE_LOCAL_*` env vars, which make `vite.config.js` alias the packages to `../<package>/src`. This works only in Vite.
- During development `package.json` sometimes points a dependency at a local `.tgz` file (for example `single-scripture-rcl`). Switch it back to a published version before pushing, since the file doesn't exist on Netlify and the install fails there. When repacking an RCL, bump its version, because Yarn can reuse its cached copy of the same version.
- `single-scripture-rcl` is built with Babel's Flow preset, not TypeScript's. A generic call such as `useRef<Type|null>(null)` is compiled as a comparison and fails at runtime with `ReferenceError: Type is not defined`. Put the type on the variable instead: `const x: { current: Type|null } = useRef(null)`.

### UI libraries
Both Material-UI v4 (`@material-ui/*`, used for the theme in `src/theme.js` and most components) and MUI v5 (`@mui/*`, used in the aligner dialogs) are installed. Tailwind v2 and react-bootstrap are also used. Follow whatever the file you are editing already uses.

v4 and v5 components share global class names (for example `MuiTooltip-tooltip`), and the order of their style sheets can differ between dev and production, so plain `sx` overrides on a v5 component can lose to the v4 defaults. If that happens, wrap the overrides in `'&&': { ... }` to raise their specificity, as in `src/components/OrigQuoteSelector/WordLexiconTooltip.jsx`.

### Desktop app (Electronite)
The desktop app is a URL wrapper (`scripts/shared-build/main.js`) that loads `https://gatewayedit.com/`. It does not bundle the local build. Installers are built with `yarn mac:build-gwe-*-install` / `yarn win:build-gwe-*-install`. The intermediate build is in `scripts/gatewayedit-desktop` and the output goes to `./dist`. Electron and Electronite versions are set in `scripts/mac-build/package.json` and `scripts/win-build/package.json`.

### Misc
- `pages/api/feedback.js` sends feedback email through SendGrid. It is a Next API route, so it does not run in the static export or under Vite.
- `yarn update-languages` regenerates `src/common/languages.json`.
