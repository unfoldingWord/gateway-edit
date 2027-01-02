# Plan: Resolve merge conflicts by verse (editable scriptures first)

## Problem
- Door43 merges by line, and edits near each other conflict even in different verses. The app then only lists "Cards With Conflicts" and the user is stuck.
- I compared six open merge requests by verse. Two had real line conflicts:
  - Ruth (es-419_glt #30): 3 verses edited by the user, 51 on master, none in common. It could merge by itself.
  - Jonah (es-419_gst #7): one verse edited on both sides. One question for the user.
- **Existing data loss risk:** when a save fails, `ScriptureCard` retries by making the newest book on the server match the user's whole copy. That can undo verses saved in between, such as from another tab.

## Rules
- Compare three versions of each verse: the **original** (where the branches split), **mine** and **theirs** (master).
- **Nothing disappears silently.** A missing or empty verse is never taken as a deletion.
- Compare text and alignments separately, so the user is only asked about text.
- Before saving, check that every verse from all three versions is there, and that each text is from one of them or was approved by the user. If not, stop and change nothing.
- Keep a backup of the user's branch before replacing it.

## Normalize before comparing
- Every comparison uses a normalized copy of the verse. **The normalized copy is never saved**; the saved text is always what someone wrote.
- **To decide if a verse changed**, ignore what readers can't see:
  - accented letters stored in different ways (Unicode NFC), which matters for Greek, Hebrew and many gateway languages
  - whitespace and line endings (see below)
  - how USFM is written: line breaks between markers, and the order of attributes in `\w` and `\zaln-s`
- **Alignments** are compared as links between words, with occurrence numbers counted again, not as USFM text.
- **To match words when carrying over alignments**, also ignore capitals and the style of quotes and apostrophes (curly or straight).
- **Still real changes:** punctuation, capitals, quote style and paragraph markers. Zero-width characters count too, since some scripts need them.
- If two versions are the same once normalized, it isn't a conflict.

### Line endings (CR/LF)
- Convert CRLF and single CR to LF in all three books **before splitting them into verses**, and ignore a byte order mark at the start and blank lines at the end. Otherwise a file saved on Windows looks changed in every verse.
- Save with the line endings that master has, so the merge doesn't change every line. If master has both kinds, use LF.

### Whitespace
- **Treated as one space when comparing:** repeated spaces, tabs, line breaks and non-breaking spaces. Spaces at the start or end of a verse, and next to a marker where they don't separate words, are ignored.
- **A real change:** adding or removing the space between two words ("into" and "in to"), since that changes the words and their alignments. Also a space added or removed next to punctuation, which some languages need (`mot !`), but that counts as a punctuation change.
- **Only one side changed whitespace, and the other changed nothing:** keep the change, so a clean-up isn't lost.
- **One side changed whitespace, the other the text:** use the text, without asking.
- **Both changed only whitespace, differently:** keep the one on master, without asking.

## What is automatic, in this order
1. **Only one side changed the verse:** use that one. This covers people working in different parts of a book.
2. **Both made the same change:** use it.
3. **One changed the text, the other only the alignments:** use the new text and carry over the newer alignments.
4. **Same text, different alignments:** combine them by original-language word. Where they disagree, keep mine and list the verse for review.
5. **Only punctuation, capitals or paragraph markers differ on one side:** combine them.
6. **Both changed different words:** combine them, but ask the user to approve, since the sentence may no longer read well.
7. **Both changed the same words:** ask the user.

## Pasted or AI-generated text
- **Keeping alignments:** match the words of the new text to all three versions, not just one. Match exact words first, then moved phrases, then changed capitals and small spelling changes.
- **Today's helper** (`updateAlignmentsToTargetVerse`) is a good base, but moving a phrase in my test sentence dropped two links that could have been kept. If it fails, it removes all alignments. Instead, keep every link that is still valid.
- **Unmatched words** stay unaligned. The aligner's suggestions can be offered for them, but are never saved as finished without review.
- **Missing verses:** keep the newest existing verse and say so: "Found 18 of 22 verses. Verses 4, 9, 10 and 15 were kept as they were." Deleting needs a separate, explicit choice.
- **Lost verse markers:** if a missing verse's text is found at the end of the verse before it, offer to split it there, so it isn't there twice.
- **Also flag:** repeated or out-of-order verses, joined verses (`\v 3-4` against 3 and 4, handled as one), and verses that became much shorter.
- **Catch it at the paste:** if text with several verses is pasted into one verse, offer to put each in its place before saving.

## Asking the user
- One verse at a time, without alignments or markers: "Ruth 2:7 (1 of 3)", with **Mine** and **Theirs** side by side and the different words highlighted.
- Three buttons: **Use mine**, **Use theirs**, **Edit**. Edit starts from the combined text. "Show original" is a small link.
- **Decide later** keeps the answers given so far and leaves the branch as it is.
- At the end, one summary: merged automatically, chosen, kept because missing, and verses that need aligning.

## Scenarios
"Mine" is the user's branch, "theirs" is master, and "original" is the verse where the two split.

### Two people editing
| Scenario | How it's resolved | Ask the user? |
|---|---|---|
| Different verses, chapters or parts of the book | Take each changed verse from whoever changed it | No |
| Both made the same change to a verse | Use it | No |
| One changed the text, the other only the alignments | Use the new text and carry over the newer alignments | No |
| Same text, but both changed alignments | Combine them by original-language word; where they disagree, keep mine and list the verse for review | No |
| Line endings differ (CRLF, CR or LF) | Ignore when comparing; save with the ones on master | No |
| Only whitespace changed, on one side | Keep the change; if the other side changed the text, use the text | No |
| Only whitespace changed, differently on both sides | Keep the one on master | No |
| A space between words added or removed ("into", "in to") | A text change, handled as one | Only if both changed those words |
| Same once normalized in any other way, such as accents stored differently | Not a change; keep the one on master | No |
| One changed only punctuation, capitals or paragraph markers | Combine both changes | No |
| Same verse, different words changed | Combine them and show the result | Yes, approve |
| Same verse, same words changed | Show both versions with the differences highlighted | Yes: mine, theirs or edit |
| One deleted or emptied a verse, the other edited it | Keep the edited verse and list it in the summary | No |
| One joined verses (`\v 3-4`), the other edited 3 or 4 | Treat 3-4 as one piece and show both versions | Yes, if both changed it |
| Headings, chapter introductions or file headers changed | Same rules, as separate pieces | Only if both changed the same one |

### Pasted or AI-generated text
| Scenario | How it's resolved | Ask the user? |
|---|---|---|
| Verse reworded, master unchanged | Use the new text, keep the alignments of words that still match, and leave the rest unaligned | No |
| Verse reworded, master also changed it | Show both; then match alignments against all three versions | Yes: mine, theirs or edit |
| Phrases moved within the verse | Match the moved words so they keep their alignments | No |
| Verses missing or empty | Keep the newest existing verse and list it in the summary | Only to delete it |
| Verse marker lost, so its text is at the end of the verse before | Offer to split it there | Yes, approve |
| Verses repeated | Show the copies if they differ; otherwise keep one | Yes, if they differ |
| Verses out of order | Put them back in order and list them | No |
| Verse became much shorter | Flag it as possibly cut off | Yes, approve |
| Several verses pasted into one verse | Offer to put each in its place before saving | Yes, approve |

### Saving
| Scenario | How it's resolved | Ask the user? |
|---|---|---|
| Either branch changed while the user was deciding | Compare again and keep the answers that still apply | Only for new conflicts |
| User chooses "Decide later" | Keep the answers so far and leave the branch as it is | No |
| A verse would be lost, or has text nobody wrote or approved | Stop and change nothing | No, show an error |
| Another file on the branch conflicts | Stop and change nothing | No, show an error |
| A save fails partway | Keep the backup branch and apply only the edited verses again | No |

## Saving the result
- Door43 would still see a conflict if we only saved the merged text on the user's branch. So make the branch again from the newest master, with the merged book as one commit, after copying the old branch to a backup.
- Any other file changed on the branch must be carried over. If one conflicts, stop.
- If either branch changed in the meantime, compare again before saving.

## Steps
1. **Test the save on QA (stop here if it fails):** backup, remake the branch, and confirm that Door43 then reports no conflict and the open merge request still works.
2. **Fix the save retry** in `single-scripture-rcl`, so it reapplies only the edited verses.
3. **Verse merge:** pure functions in `src/utils/verseMerge/`, with tests for every case above. Start with the normalizing, including tests with Greek, Hebrew and accented text, mixed whitespace, and the same book with CRLF, CR and LF, which must show no changed verses. Chapter introductions, headings and file headers are separate pieces.
4. **Alignments:** the three-version matching, compared with today's helper on real verses.
5. **Run it on real merge requests**, read-only, and report how many verses need a question before building any screens.
6. **Connect it** to "update from master" and "Merge my work": resolve what is automatic, then show the dialog only if needed.
7. **Paste check**, as a separate change.
8. **Later:** notes, questions and word lists, by row ID with the same rules; then articles, by paragraph.

## Questions for you
- When both people changed different words in a verse, should the user approve the combined text (my suggestion), or should it merge silently?
- How do people paste whole chapters today: into one verse in gatewayEdit, on the Door43 site, or with another tool? That decides how early step 7 should come.
- Remaking the branch replaces its commits with one. Is a backup branch enough history, and when may backups be deleted?
- Should the dialog show who made the other change, and when?
- When both changed the alignments of the same text and they disagree, is keeping mine right, or should theirs win?
