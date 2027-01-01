# Plan: Improve the lexicon popup

## Today
- The popup appears in three places: hovering a word on a scripture card, hovering a word in the quote selector, and clicking a word in the aligner. Two copies of the same component draw it (tc-ui-toolkit and word-aligner-rcl).
- It shows lemma, morphology, Strong's number and one block of text: the short gloss, then every sense run together as "(a) … (b) …".
- That block can be very long: up to 15,000 characters in Hebrew. The popup can be scrolled in the scripture cards and the quote selector (done since this plan was written).
- The entries hold much more than we show (see below). We already download and cache all of it.
- Loading messages and errors appear as if they were definitions, e.g. "### ERROR: Gloss not found", and are in English only.

## What else the lexicons hold
Checked every entry in the latest releases, `en_ugl` v0.6 (5,423 entries) and `en_uhal` v0.3.1 (8,674). Percentages are the share of words in TIT, JHN, 1CO, RUT, GEN and PSA that would show the item, using the one sense listed for the verse.

**Worth showing**
- **Part of speech:** 97% of Greek words, 90% of Hebrew. Short, e.g. "noun, m."
- **Topic of the sense** (`domains`): 77–89%. One or two words that tell senses apart, e.g. "Time", "Relatives". Greek also has a subtopic, but it can be very long.
- **Comment on the sense:** 22–26% of Greek words, almost none in Hebrew. Often translation advice, e.g. on δοῦλος in Titus 1:1. Typically 300–400 characters, but some run to thousands, so show the start only.
- **Synonyms and antonyms:** synonyms for 20–34% of Hebrew words, antonyms for 5–12%. Almost none in Greek. They are Hebrew words with no English gloss.
- **Set phrases** (`collocations`): 3–8% of Greek, 2–4% of Hebrew. Useful when the meaning belongs to the phrase, e.g. נשׂא אִשָּׁה in Ruth 1:4.
- **Note for this verse:** about 1% or less, but specific. E.g. Genesis 1:2: which English Bibles have "Spirit" and which "wind". Hebrew notes use unexplained abbreviations (MT, HOTTP, NJPS).

**Better left for a "more" view, or out**
- Related words (about half of words, up to 64 in one entry), alternate spellings, Greek endings and derivation, and related names.
- Map coordinates for places (about 1% of Hebrew words): could become a map link later.
- `links` such as "Flora:5.1.2" point to UBS background articles. They are now in the `<language>_resources` repos, so the popup links to them (see "Third phase"). IDs and entry codes mean nothing to users.

**Needed to get the right answer**
- **`otherEntries`:** some Strong's numbers cover several words. Looking here too finds most of the Hebrew words that otherwise match no sense (1.2 of 1.3% in Genesis).
- **Basic entries:** about 10% of Hebrew words and 3% of Greek have only a Strong's or Dodson definition, with no senses or part of speech.

## Proposed popup
The first version has what is listed here. Set phrases, synonyms, antonyms, verse notes and comments may be added later, after trying it in the app.
- **Top:** the word, with the short gloss (bold) and part of speech in italics after it; the lemma on the next line; then morphology and Strong's number in smaller text. The short gloss is left out when it is the same as a listed sense.
- **Listed for this verse:** the sense highlighted and listed first, with its glosses, topic and definition. We find it by looking for the verse in each sense's references.
- **Other senses:** a numbered list of short glosses with their topics, limited to about 5, then "and 7 more".
- **Bottom:** the source, e.g. "UBS Dictionary of Biblical Hebrew".
- I tested the verse match on six books (TIT, JHN, 1CO, RUT, GEN, PSA). For words with several senses, exactly one matched 94% of the time (71% in Titus). If none or several match, highlight nothing and list the senses normally.

## Steps
1. **Data (gateway-edit) - done:** `getLexiconPopupData()` in `src/utils/lexiconPopup.js`, a helper that turns a lexicon entry and verse into what the popup shows, looking in `otherEntries` too. Entries with no senses keep using the `long` text. No new download is needed.
2. **One component (scripture-resources-rcl) - done:** build `LexiconPopupContent` there and use it on the scripture cards, replacing the tc-ui-toolkit version (still used by apps that don't give popup data). Keep multi-part Hebrew words, main part first.
3. **Quote selector and aligner (gateway-edit) - done:** use the same component. The aligner passes the word and its lexicon data to `showPopover` in `WordAlignerArea.jsx`, so word-aligner-rcl didn't need to change.
4. **Style - done, except to check the fonts in the app:** the white box with border and shadow that the quote selector and warnings use, the same half-second delay, and a maximum height that fits the screen (already done in the quote selector). Hebrew in Ezra, Greek in Noto Sans.
5. **Messages (gateway-edit) - done:** a plain "Loading lexicon…", "No entry for this word", "The lexicon could not be loaded" or "Go to this word's verse to load its entry" in place of the definition.
6. **Localization - done:** all new text goes in `translation.json`. Show definitions as plain text, not HTML; the current English lexicons contain no HTML tags.
7. **Second phase: click to keep the popup open (scripture-resources-rcl) - done:** on the scripture cards, a click on a word keeps its popup open, with a close button. Another click on the word, Escape, a click outside or changing verse closes it, and meanwhile hovering other words doesn't open theirs. Not in the quote selector, where a click selects the word; the aligner's popup already stays open.

## Third phase: comments and background articles
- **Shown for the sense listed for the verse:** the UBS comment, and a "Background article" link for each article in `links`. If no sense or several match, neither is shown.
- **Long comments** are cut to about 300 characters. In a popup kept open by a click, "Show more" opens the rest. While hovering, a line says to click the word.
- **Articles** open in the floating card of the Research card, from the repo found by `researchRepo.js`, and the popup then closes. This works without the Research card.
- **Quote selector and aligner:** only the start of the comment. They have no article links, because the floating card would open behind their dialogs.
- **Needs** a scripture-resources-rcl release after 6.6.5. Earlier versions ignore the new data.
- **Spanish:** `es-419_ugl` v1.2 has another format, without verse references or article links, so its popup shows only the basic text.

## Verification
- Unit tests: one, several and no matching senses; no senses; a match in `otherEntries`; long entries and comments; multi-part Hebrew words; missing entry; loading; every new key in `translation.json`.
- In the app, in all three places: John 3:16, Titus 1:1, Genesis 1:1 and Ruth 3:14, near the screen edges and with a word aligned to several original words.

## Decisions
- The sense for this verse matters most, so it is shown first.
- Start small: part of speech, topic, the sense for this verse, and a short list of the other senses.
- No English glosses for Hebrew synonyms, since synonyms aren't in the first version.
- Clicking to keep the popup open was left for a second phase (step 7).
- The highlighted sense is labeled "Listed for this verse", since it is the dictionary's view. If the verse is listed for no sense, or for several, nothing is highlighted.
