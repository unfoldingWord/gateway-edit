# Plan: Improve the lexicon popup

## Today
- The popup appears in three places: hovering a word on a scripture card, hovering a word in the quote selector, and clicking a word in the aligner. Two copies of the same component draw it (tc-ui-toolkit and word-aligner-rcl).
- It shows lemma, morphology, Strong's number and one block of text: the short gloss, then every sense run together as "(a) … (b) …".
- That block can be very long: up to 15,000 characters in Hebrew. The scripture card popup ignores the mouse, so it can't be scrolled.
- The entries hold more than we show: separate senses, each with short glosses, comments and Bible references, plus part of speech and source. We already download and cache all of it.
- Loading messages and errors appear as if they were definitions, e.g. "### ERROR: Gloss not found", and are in English only.

## Proposed popup
- **Top:** the word, lemma and short gloss, then morphology and Strong's number in smaller text.
- **Sense used in this verse:** highlighted and listed first, with its glosses, definition and comment. We find it by looking for the verse in each sense's references.
- **Other senses:** a numbered list of short glosses, limited to about 5, then "and 7 more".
- **Bottom:** the source, e.g. "UBS Dictionary of Biblical Hebrew".
- I tested the verse match on six books (TIT, JHN, 1CO, RUT, GEN, PSA). For words with several senses, exactly one matched 94% of the time (71% in Titus). If none or several match, highlight nothing and list the senses normally.

## Steps
1. **Data (gateway-edit):** add a helper that turns a lexicon entry and verse into what the popup shows. Entries with no senses keep using the `long` text. No new download is needed.
2. **One component (scripture-resources-rcl):** build `LexiconPopupContent` there and use it on the scripture cards, replacing the tc-ui-toolkit version. Keep multi-part Hebrew words, main part first.
3. **Quote selector and aligner (gateway-edit):** use the same component. The aligner already passes us the word and its lexicon data, so word-aligner-rcl shouldn't need to change.
4. **Style:** the white box with border and shadow that the quote selector and warnings use, the same half-second delay, and a maximum height that fits the screen.
5. **Messages:** a plain "Loading lexicon…" or "No entry for this word", kept separate from definitions.
6. **Localization:** all new text goes in `translation.json`. Show definitions as plain text, not HTML; the current English lexicons contain no HTML tags.

## Verification
- Unit tests: one, several and no matching senses; no senses; long entries; multi-part Hebrew words; missing entry; loading; every new key in `translation.json`.
- In the app, in all three places: John 3:16, Titus 1:1, Genesis 1:1 and Ruth 3:14, near the screen edges and with a word aligned to several original words.

## Questions for you
- Which matters most to you: readability, the sense for this verse, or something else you've noticed?
- Should users be able to pin the popup (click to keep it open) to scroll and see every sense? I'd leave that for a second phase.
- Is it right to highlight a sense from the dictionary's references? It is the dictionary's view, so I'd label it "Listed for this verse", not "Correct meaning".
