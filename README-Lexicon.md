# Lexicon loading in gatewayEdit

This document follows how gatewayEdit finds, downloads, unpacks and caches the original-language lexicons
(Greek for NT books, Hebrew for OT books), and how glosses for Strong's numbers reach the UI. It names the
function that runs at each step.

Main files:

| File | Role |
|---|---|
| `src/hooks/useLexicon.jsx` | the hook that runs the whole flow |
| `src/utils/lexiconHelpers.js` | finding the lexicon repo, the gloss cache, extracting glosses from the zip |
| `src/components/WorkspaceContainer.jsx` | calls `useLexicon` and preloads glosses for the current verse |
| `gitea-react-toolkit` (2.4.2) | reads the repo from the DCS API, downloads and unzips the repo zip |

Line numbers below are from the time of writing and will drift.

## Overview

```
WorkspaceContainer
  └─ useLexicon({ bookId, languageId, server, owner })
       1. find      initLexiconForTestament() ─► findBestLexicon() ─► getLexiconData()   (DCS manifest)
       2. read repo useRepository()  ─► onRepository() ─► setRepository()               (DCS API)
       3. download  loadLexiconDataForRepo() ─► storeZip() ─► storeZipFromRepo()         (repo zip → zip-store)
       4. glosses   fetchGlossesForVerse() ─► fetchGlossesForStrongsNumbers()
                       ─► getZip() (JSZip) ─► extractGlossesFromRepoZip() (JSON.parse)  (→ gloss-store)
       5. read      getLexiconData(lexiconId, entryId)                                   (UI, no fetching)
```

Each step is started by a state change from the step before it.

## Storage

Both stores are in IndexedDB, so they survive page reloads.

| Store | What | Key | Managed by |
|---|---|---|---|
| `zip-store` | the downloaded lexicon repo zip (raw `ArrayBuffer`) | `<server>/<owner>/<repo>/archive/<tag>.zip` (`zipUri()`) | gitea-react-toolkit |
| `gloss-store` | glosses extracted so far, as parsed objects keyed by entry id | `<server>/<owner>/<languageId>_<repoResourceId>/<ref>` (`getGlossesCachePath()`) | `saveToGlossesStore()` / `fetchFromGlossesStore()` / `removeFromGlossesStore()` in `lexiconHelpers.js` |
| `gloss-store` | the publish date of the release that was downloaded | the key above + `\|released_at` | `saveLexiconReleasedAt()` / `fetchLexiconReleasedAt()` in `lexiconHelpers.js` |

In memory, the glosses loaded so far are kept in `lexiconGlossesRef.current` in `useLexicon`.

The stored zip and glosses are kept until the lexicon repo changes on DCS (see "Keeping the zip up to date" in
step 3), or until the browser's site data is cleared or the browser evicts it.

## Step 1: find the lexicon repo

`WorkspaceContainer` calls `useLexicon({ bookId, languageId, server, owner })`, where `owner` is the app's
current owner (the organization the user picked). The search is started by the `useEffect` on
`[languageId, owner, server]` in `useLexicon.jsx` (around line 391).

1. **`getLexicons()`** (inside that effect) waits 2 s so other resources load first, then calls
   `initLexiconForTestament(isNT_, owner)` for the current book's testament. It waits another 1 s and calls
   `initLexiconForTestament(!isNT_, owner)` for the other testament.
2. **`initLexiconForTestament(isNT, owner)`** (`useLexicon.jsx:378`) calls
   `findBestLexicon(languageId, server, owner || 'test_org', setLexicon, isNT)`, where
   `setLexicon` is `setGreekLexConfig` or `setHebrewLexConfig`. If nothing is found it sets the testament's
   error with `setOrigLangError()`.
3. **`findBestLexicon()`** (`lexiconHelpers.js:43`) tries these owners and languages in order and stops at the first that
   works:
   1. `<owner>` / `<languageId>`
   2. `unfoldingWord` / `<languageId>`
   3. `test_org` / `<languageId>`
   4. `<owner>` / `en`
   5. `unfoldingWord` / `en`

   Some pairs repeat when `owner` is one of the fixed owners: with `test_org` (also the default when no
   owner is given) pair 3 repeats pair 1; with `unfoldingWord` pairs 2 and 5 repeat pairs 1 and 4. Each repeat
   costs an extra manifest request when that pair has no lexicon.

   When it finds one, it calls `setLexConfig(lexConfig)`. If none works it logs
   `initLexicon() - failure to find <Greek|Hebrew> Lexicon` and returns `null`.
4. **`getLexiconData(languageId, httpConfig, server, owner, isNT)`** (`lexiconHelpers.js:125`, not the
   same as the hook's `getLexiconData`) reads the repo's `manifest.yaml` with `core.getResourceManifest()`
   from `scripture-resources-rcl`. The repo is `<languageId>_ugl` for NT. For OT it tries
   `<languageId>_uhal` first, then `<languageId>_uhl` if that repo is missing or not usable, before
   `findBestLexicon()` moves on to the next pair. For each repo, `getLatestRelease()` gets the latest release from
   `/api/v1/repos/<owner>/<repo>/releases/latest`. **A repo with no release is skipped**: branches are never
   used. The manifest is read at the release's tag. It accepts a repo only if the manifest has a project with
   identifier `ugl` for NT, or `uhl` or `uhal` for OT (either one, whatever the repo name),
   **and a `format` of `json` or `application/json`** (case ignored). It returns:

   ```js
   { httpConfig, server, owner, languageId, resourceId, repoResourceId, lexiconPath, ref, releasedAt, origLangId }
   ```

   `resourceId` is always `ugl` or `uhl`, because it is matched with the lexicon id of Strong's numbers.
   `repoResourceId` (`ugl`, `uhal` or `uhl`) is the ending of the repo name.
   `ref` is the release tag (e.g. `v0.3.1`) and `releasedAt` is its publish date.

   `lexiconPath` is the project's `path` without a leading `./`. `origLangId` is `el-x-koine` or `hbo`.

Result: `greekLexConfig` and `hebrewLexConfig` are set. `origlangLexConfig` (a `useMemo`) is the one for
the current book's testament (`getOriginalLanguageConfig()`).

## Step 2: read the repo from DCS

`useLexicon.jsx` calls **`useRepository()`** from gitea-react-toolkit on every render (around line 94):

```js
useRepository({
  full_name: lexRepoFullName,   // `${owner}/${languageId}_${repoResourceId}`, e.g. unfoldingWord/en_ugl
  branch: origlangLexConfig?.ref,
  config: origlangLexConfig,
  repository,                   // useLexicon state, null until set
  onRepository,
})
```

1. While `repository` is `null` and `full_name` is set, `useRepository` calls its `read()` →
   `readRepository()` (gitea-react-toolkit `helpers.js`), which gets the repo from the DCS API.
2. It adds `branch` to the repo and calls **`onRepository(repo)`** (`useLexicon.jsx:151`).
3. `onRepository` calls `setRepository(repo)` if the repo has a branch and its `html_url` differs from the
   current one.

When the testament changes, the `useEffect` on `[isNT_]` clears `repository`, the verse's Strong's
numbers, `lexiconGlossesRef` and `lexCacheInit`, so the other testament's lexicon goes through steps 2–4.

`useRepository` reads a repo only while the `repository` passed to it is `null`: its read effect runs when
`full_name` is set and `repository.full_name` is not. So when step 1 finds a different lexicon repo (the
owner, language or server changed), `useLexicon` has to clear `repository` itself:

- `lexKey` is the current lexicon's gloss-store key (`getGlossesCachePath()`), or `null` before one is found.
- The `useEffect` on `[lexKey]` clears `repository`, `lexiconGlossesRef` and `lexCacheInit` when `lexKey`
  changes from one lexicon to another. Unlike the testament effect it keeps `strongsNumbersInVerse`, so the
  current verse's glosses are loaded from the new lexicon once step 3 finishes.
- `onRepository()` only accepts the repo named by the current `lexRepoFullName` (`isCurrentLexiconRepo()`),
  so a read started before the switch can't bring back the old repo.

## Step 3: download the repo zip

Started by the `useEffect` on `[repository]` (around line 420).

1. **`loadLexiconDataForRepo()`** runs only if not already loading, `repository` is set and is the current
   lexicon repo, this `repository` hasn't been loaded yet (`loadedRepositoryRef`), and
   `lexiconProps.actions.storeZip` exists. The effect runs on `[repository, fetchingLexicon]`, so a repo
   that arrives while another load is running is loaded when that load finishes. It:
   1. checks for the zip: **`isLexiconRepoCached()`** → `getGlossFromCachedLexicon(1)` →
      `unzipFileFromCachedLexicon('1.json')` → `lexiconProps.actions.fileFromZip('<lexiconPath>/1.json')`;
   2. checks that the stored data is up to date: compares `origlangLexConfig.releasedAt` with
      **`fetchLexiconReleasedAt()`**. If they differ, removes the old glosses (**`removeFromGlossesStore()`**)
      and the old zip (**`lexiconProps.actions.removeZip()`**). See "Keeping the zip up to date" below;
   3. loads the glosses already extracted: `fetchFromGlossesStore(getGlossesCachePath())`;
   4. if the zip isn't stored, downloads it with **`lexiconProps.actions.storeZip()`**, checks again, and if
      it's there saves `releasedAt` with **`saveLexiconReleasedAt()`**;
   5. if the lexicon changed while it was loading (`lexKeyRef.current` is no longer the key it started
      with), drops the results;
   6. if the zip is now there: `updateLexiconGlosses(lexiconWords)`, `setLexCacheInit(true)`,
      `setOrigLangError(null)`, `removeOtherLexiconVersions()`;
   7. otherwise: sets the error `Could not load <Greek|Hebrew> lexicon repo zip: <cache path>`.

2. **Keeping the zip up to date.** Step 1 looks up the latest release on every page load, so a new release is
   found the next time the app loads. Its tag is part of the zip and gloss keys, so it is downloaded as a new
   entry. `loadLexiconDataForRepo()` also saves the release's publish date, in case the same tag is published
   again:

   | Stored publish date | Result |
   |---|---|
   | same as the release's | the stored zip and glosses are used; nothing is downloaded |
   | different | the zip and the glosses extracted from it are removed, and the zip is downloaded again |
   | none | as for "different" |

   The glosses are removed together with the zip because `extractGlossesFromRepoZip()` skips entries that are
   already stored, so glosses from the old zip would otherwise outlive it. Once the lexicon is loaded,
   **`removeOtherLexiconVersions()`** removes the zips and glosses of the repo's other versions (older
   releases, and the `master` branch used before releases).

3. The download, in gitea-react-toolkit:

   ```
   storeZip()                                         components/repository/useRepository.js
     └─ storeRepositoryZip({ repository, config })    components/repository/helpers.js
          └─ storeZipFromRepo({ owner: repository.owner.username, repo: repository.name,
                                branch: repository.branch, server: config.server })
                                                       components/repository/zip-core.js
               ├─ zipUriSubPath(owner, repo, branch)  → `owner/repo/archive/<branch>.zip`
               ├─ get({ url, config: { server, responseType: 'arraybuffer' }, noCache: true })
               │     axios with baseURL = config.server (core/gitea-api/http/http.js)
               │     → GET <server>/<owner>/<repo>/archive/<branch>.zip
               └─ zipStore.setItem(zipUri(...), arrayBuffer)    raw, not parsed
   ```

   Example URL: `https://git.door43.org/unfoldingWord/en_ugl/archive/v0.6.zip`.

   The URL pieces come from `origlangLexConfig` (server, branch = `ref`) and from the repo DCS returned in
   step 2 (owner, name), so `findBestLexicon()` in step 1 decides which repo is downloaded.

## Step 4: extract glosses for a verse

1. **Preloading per verse.** `WorkspaceContainer.jsx` has a `useEffect` ("pre-cache glosses on verse change",
   around line 1121). For each verse of the current reference it calls
   `fetchGlossesForVerse(origVerseObjects, originalLanguageId)`.
2. **`fetchGlossesForVerse(verseObjects, languageId)`** (`useLexicon.jsx:304`):
   - returns if `languageId` is not the current lexicon's `origLangId`;
   - gets the Strong's numbers with `core.getWordObjects()` and `core.getStrongsList()`
     (`scripture-resources-rcl`);
   - if the list changed, saves it with `setStrongsNumbersInVerse(strongs)`;
   - if glosses are already loaded, calls `fetchGlossesForStrongsNumbers(strongs)` now. Otherwise the
     `useEffect` on `[lexCacheInit, strongsNumbersInVerse]` (**`updateGlossesForLatestVerse()`**, around
     line 476) calls it once step 3 has set `lexCacheInit`.

   When the original language card shows a whole chapter, it tells `WorkspaceContainer` with
   `onChapterViewChange`, which calls **`fetchGlossesForChapter(verseObjects, languageId)`**. It saves the
   chapter's Strong's numbers, and a `useEffect` loads them in one fetch, after the current verse's.
3. **`fetchGlossesForStrongsNumbers(strongs)`** (`useLexicon.jsx`). Fetches run one at a time, in order
   (`createTaskQueue()`); `fetchingGlosses` is true until the last one is done:
   1. `fetchFromGlossesStore(getGlossesCachePath())`: the glosses extracted before (or `{}`). If they have every
      entry, apart from those already known to be missing (`missingEntriesRef`), steps 2 and 3 are skipped;
   2. **`getFilesFromCachedLexicon()`** → `getFilesFromRepoZip()` → **`getZip()`** (gitea-react-toolkit
      `zip-core.js`): reads the `ArrayBuffer` from `zip-store` and unzips it with
      **`JSZip.loadAsync()`**. Returns `zip.files`, the entries keyed by path. Does not download.
   3. **`extractGlossesFromRepoZip(lexRepoName, origlangLexConfig, strongs, glosses, files)`**
      (`lexiconHelpers.js:257`), for each Strong's number:
      - `getStrongsParts()`: splits compound Hebrew numbers;
      - `lexiconEntryIdFromStrongs()` / `lexiconIdFromStrongs()` (`tc-ui-toolkit`): entry id (the Strong's
        number as a number; Greek numbers have an extra last digit, which is dropped: `G00050` → `5`,
        `G23160` → `2316`; Hebrew numbers are used as is: `H0430` → `430`, and a compound `c:H0430`
        gives `0` (skipped) and `430`) and lexicon id (`ugl` / `uhl`);
      - skips parts from the other lexicon and entries already loaded;
      - reads `<lexRepoName>/<lexiconPath>/<entryId>.json` from the zip with `fileObject.async('string')`,
        then **`JSON.parse`**. It adds `repo: lexRepoName` and stores the result in `glosses[entryId]`;
      - skips an entry with a console warning if its file can't be read, isn't valid JSON, or isn't a JSON
        object, so one bad file doesn't stop the others;
      - returns `true` if anything was added.
   4. Any error in these steps (for example from IndexedDB) is logged, and `fetchingGlosses` is always
      cleared (`finally`), so later fetches still run.
   5. If the lexicon changed while it was working, the glosses are dropped. Otherwise, if something was
      added, **`updateLexiconGlosses()`** puts the glosses in `lexiconGlossesRef.current` and saves them with
      `saveToGlossesStore()`; if nothing was added it only sets `lexiconGlossesRef.current`.

## Step 5: show a gloss

**`getLexiconData(lexiconId, entryId, reference)`** (`useLexicon.jsx`) is passed from `WorkspaceContainer` to the
scripture cards, the TSV cards (quote selector word tooltips) and `WordAlignerDialog`. It never fetches:

- If `lexiconGlossesRef.current[entryId]` exists, it returns `{ [lexiconId]: { [entryId]: gloss } }`.
  `gloss.popup` is what the lexicon popup shows (`getLexiconPopupData()` in `src/utils/lexiconPopup.js`). It uses the
  optional `reference` (`{ chapter, verse }`) to find the sense listed for the verse. The scripture cards,
  the quote selector and the aligner draw it with `LexiconPopupContent` from `scripture-resources-rcl`.
- Otherwise it returns a message in the same shape, built by `getReasonForLexiconFailure()` and
  `messageToGloss()` (`{ brief: message, long: message }`). The message is the testament's error
  (`### ERROR: …`), or the step that hasn't finished: `Not ready - searching for lexicon`,
  `Not ready - loading lexicon repo data`, `Not ready - fetching lexicon repo`,
  `Not ready - initializing glosses`, or otherwise `### ERROR: Gloss not found`. Its
  `popup.text` is what the user sees in place of a definition, chosen by `getLexiconMessageKey()`:
  - `Loading lexicon…`: a step hasn't finished.
  - `The lexicon could not be loaded`: the testament has an error.
  - `No entry for this word`: it was looked up and isn't in the lexicon (`missingEntriesRef`).
  - `Go to this word's verse to load its entry`: it wasn't looked up. Only the words of the current verse, and of
    the chapter if the original language card shows it, are looked up.

`getLexiconData` is a `useCallback` with `[]` dependencies, so it stays the same function for the components
that hold it. It reads the current state through `getMessageGlossRef`, which is set to the latest
render's `getMessageGloss()` on every render.

## What happens when the JSON is missing

| Case | Result |
|---|---|
| No repo found has a manifest project with `format: json` (e.g. a markdown-only lexicon) | `findBestLexicon()` returns `null` after all tries; the testament's error is set; nothing is downloaded. |
| Manifest has a JSON project but the zip has no `<lexiconPath>/1.json` | Zip is downloaded, the check still fails, `Could not load … lexicon repo zip` is set, `lexCacheInit` stays `false`, no glosses. The zip is downloaded again on every page load, since the check fails each time. |
| Some entries have no `.json` file | Those entries are skipped without an error, and not tried again until the page is reloaded; other glosses work. |
| Some entry files are not valid JSON objects | Those entries are skipped with a console warning, and not tried again until the page is reloaded; other glosses work. The popup shows `No entry for this word` for them. |

Markdown (`.md`) lexicon entries are not supported: step 1 accepts only `format: json`, and step 4 reads
only `<entryId>.json` with `JSON.parse`.

## Known issues

- **Switching lexicon while a gloss extraction is running.** `fetchGlossesForStrongsNumbers()` does
  nothing while another extraction runs (`fetchingGlosses`). If the new lexicon becomes ready during an
  extraction for the old one, the current verse's glosses are not loaded until the user moves to another
  verse. Unlikely in practice, since finding and downloading a lexicon takes seconds and an extraction much
  less. Inferred from the code, not tested.
- **`fetchGlossesForVerse` must stay below `fetchGlossesForStrongsNumbers`.** Its dependency list reads that
  `const` while rendering. Above it, rendering throws `Cannot access 'fetchGlossesForStrongsNumbers' before
  initialization` wherever `const` isn't turned into `var` by the build (confirmed in a test).
