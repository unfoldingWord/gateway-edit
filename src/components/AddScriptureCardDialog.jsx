import React, { useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import TextField from '@mui/material/TextField'
import {
  getScriptureFromUrl,
  INVALID_REPO_URL_ERROR,
  INVALID_URL,
  MANIFEST_INVALID_SHORT_ERROR,
  REPO_NOT_FOUND_ERROR,
  REPO_NOT_SCRIPTURE_ERROR,
} from 'single-scripture-rcl'

const EXAMPLE_URL = 'https://git.door43.org/unfoldingWord/en_ult'

const ERROR_KEYS = {
  [INVALID_REPO_URL_ERROR]: 'add_scripture.invalid_repo_url',
  [INVALID_URL]: 'add_scripture.invalid_url',
  [MANIFEST_INVALID_SHORT_ERROR]: 'add_scripture.invalid_manifest',
  [REPO_NOT_FOUND_ERROR]: 'add_scripture.not_found',
  [REPO_NOT_SCRIPTURE_ERROR]: 'add_scripture.not_scripture',
}

/**
 * Asks for the url of a scripture repo, and adds it to the workspace if it is a bible that has no card yet.
 */
export default function AddScriptureCardDialog({
  findDuplicate,
  isHidden,
  onAdd,
  onClose,
  open,
  originalLanguageOwner,
  reference,
  translate,
}) {
  const [url, setUrl] = useState('')
  const [isChecking, setIsChecking] = useState(false)
  const [problem, setProblem] = useState(null) // { severity, text }
  const checkCount = useRef(0) // to ignore the result of a check if the dialog was closed since

  useEffect(() => {
    checkCount.current++
    setUrl('')
    setIsChecking(false)
    setProblem(null)
  }, [open])

  // TRICKY - don't use a form: the workspace's useResourceClickListener cancels the default action of every click, so
  // a submit button does nothing
  async function onSubmit() {
    if (isChecking || !url.trim()) {
      return
    }

    const check = ++checkCount.current
    setProblem(null)
    setIsChecking(true)
    const { scripture, error } = await getScriptureFromUrl(url, { originalLanguageOwner, reference })

    if (check !== checkCount.current) {
      return
    }
    setIsChecking(false)

    if (error) {
      setProblem({ severity: 'error', text: ERROR_KEYS[error] ? translate(ERROR_KEYS[error]) : error })
      return
    }

    const duplicateId = findDuplicate(scripture)

    if (duplicateId) {
      const key = isHidden(duplicateId) ? 'add_scripture.duplicate_hidden' : 'add_scripture.duplicate'
      setProblem({ severity: 'warning', text: translate(key, { title: scripture.title }) })
      return
    }
    onAdd(scripture)
    onClose()
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth='sm' aria-labelledby='add-scripture-card-title'>
      <DialogTitle id='add-scripture-card-title'>{translate('add_scripture.title')}</DialogTitle>
      <DialogContent>
        <DialogContentText>{translate('add_scripture.description')}</DialogContentText>
        <TextField
          id='add_scripture_card_url'
          autoFocus
          fullWidth
          margin='normal'
          variant='outlined'
          label={translate('add_scripture.url')}
          placeholder={EXAMPLE_URL}
          value={url}
          disabled={isChecking}
          onChange={event => {
            setUrl(event.target.value)
            setProblem(null)
          }}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              onSubmit()
            }
          }}
        />
        {problem && <Alert severity={problem.severity}>{problem.text}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button id='add_scripture_card_cancel' onClick={onClose}>{translate('add_scripture.cancel')}</Button>
        <Button
          id='add_scripture_card_add'
          onClick={onSubmit}
          disabled={isChecking || !url.trim()}
          startIcon={isChecking ? <CircularProgress size={16} /> : null}
        >
          {translate(isChecking ? 'add_scripture.checking' : 'add_scripture.add')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

AddScriptureCardDialog.propTypes = {
  /** (scripture) => id of a card that already shows it, or null */
  findDuplicate: PropTypes.func.isRequired,
  /** (cardId) => true if the card is hidden */
  isHidden: PropTypes.func.isRequired,
  /** called with the scripture settings, see getScriptureFromUrl in single-scripture-rcl */
  onAdd: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  open: PropTypes.bool.isRequired,
  originalLanguageOwner: PropTypes.string,
  /** current reference */
  reference: PropTypes.object,
  translate: PropTypes.func.isRequired,
}
