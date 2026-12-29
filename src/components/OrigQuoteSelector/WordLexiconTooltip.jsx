import React, { useState } from 'react'
import PropTypes from 'prop-types'
import { Tooltip } from '@mui/material'
// TRICKY - importing from direct path gets around exported css styles which crash nextjs
import { lookupStrongsNumbers } from 'tc-ui-toolkit/lib/ScripturePane/helpers/lexiconHelpers'
import WordLexiconDetails from 'tc-ui-toolkit/lib/WordLexiconDetails/index'
import { translate } from '@utils/lexiconHelpers'

const ENTER_DELAY = 500 // ms, so the tooltip doesn't flash while moving across words

/**
 * The lexicon details of an original-language word, the same as the scripture
 * card's word popup. It is rendered only while the tooltip is open, so the
 * lookup uses the glosses loaded by then.
 */
function LexiconDetails({ wordObject, getLexiconData }) {
  const strong = wordObject?.strong || wordObject?.strongs
  const lexiconData = strong ? lookupStrongsNumbers(strong, getLexiconData) : null

  if (!lexiconData) {
    return <span>{wordObject?.text}: no lexicon data</span>
  }

  return (
    <WordLexiconDetails
      lexiconData={lexiconData}
      wordObject={wordObject}
      translate={translate}
      isHebrew={!!lexiconData.uhl}
    />
  )
}

LexiconDetails.propTypes = {
  wordObject: PropTypes.object,
  getLexiconData: PropTypes.func.isRequired,
}

/**
 * Shows the lexicon entry of an original-language word on hover. Without
 * getLexiconData or a word object, it renders just the word.
 */
export default function WordLexiconTooltip({
  wordObject,
  getLexiconData,
  disabled = false,
  children,
}) {
  const [isOpen, setIsOpen] = useState(false)

  if (!getLexiconData || !wordObject) {
    return children
  }

  return (
    <Tooltip
      title={<LexiconDetails wordObject={wordObject} getLexiconData={getLexiconData} />}
      open={isOpen && !disabled}
      onOpen={() => setIsOpen(true)}
      onClose={() => setIsOpen(false)}
      enterDelay={ENTER_DELAY}
      enterNextDelay={ENTER_DELAY}
      placement="top"
      componentsProps={{
        tooltip: {
          sx: {
            // TRICKY - Material-UI v4 and MUI v5 tooltips share the global class MuiTooltip-tooltip, and the
            // order of their style sheets differs between dev and production. The doubled class makes these
            // styles win over the v4 ones (dark background, small text) in either order.
            '&&': {
              bgcolor: 'background.paper',
              color: 'text.primary',
              border: '1px solid',
              borderColor: 'divider',
              boxShadow: 3,
              maxWidth: 420,
              // the tooltip flips below the word if there is no room above it. At just under half the window, a
              // long entry always fits on one of the sides, and the rest of it can be scrolled to.
              boxSizing: 'border-box',
              maxHeight: 'calc(50vh - 48px)',
              overflowY: 'auto',
              fontSize: '0.9rem',
              fontWeight: 'normal',
              p: 1.5,
              // macOS hides scroll bars until the user scrolls; one with its own style is always shown (when the
              // content overflows). TRICKY - don't set scrollbar-width or scrollbar-color: Chrome then ignores these.
              '&::-webkit-scrollbar': { width: 10 },
              '&::-webkit-scrollbar-track': { bgcolor: 'grey.200', borderRadius: '5px' },
              '&::-webkit-scrollbar-thumb': { bgcolor: 'grey.500', borderRadius: '5px' },
            },
          },
        },
      }}
    >
      {children}
    </Tooltip>
  )
}

WordLexiconTooltip.propTypes = {
  /** the word's verseObject, with strong, lemma and morph */
  wordObject: PropTypes.object,
  /** (lexiconId, entryId) => { [lexiconId]: { [entryId]: gloss } }, from useLexicon */
  getLexiconData: PropTypes.func,
  /** hide the tooltip, for example while dragging a selection */
  disabled: PropTypes.bool,
  children: PropTypes.element.isRequired,
}
