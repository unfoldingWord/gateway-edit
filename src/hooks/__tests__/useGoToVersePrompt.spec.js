/** @jest-environment jsdom */
import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import useGoToVersePrompt from '../useGoToVersePrompt.jsx'
import useSaveChangesPrompt from '../useSaveChangesPrompt.jsx'

const translations = require('../../common/translation.json')

const translate = (key, options = {}) => translations[key].replace(/{{(\w+)}}/g, (match, name) => options[name])
const goToVerse = jest.fn()
let saveChanges, prompt

// stands in for components/PromptDialog.jsx, since Jest isn't set up for JSX
const PromptDialog = ({
  content, isWarning, noText, onNo, onYes, title, yesText,
}) => React.createElement('div', { role: 'dialog' },
  React.createElement('h2', null, title),
  React.createElement('p', isWarning ? { role: 'alert' } : null, content),
  React.createElement('button', { onClick: onNo }, noText),
  React.createElement('button', { onClick: onYes }, yesText),
)

// shows the dialog as WorkspaceContainer does
function Harness() {
  saveChanges = useSaveChangesPrompt()
  prompt = useGoToVersePrompt({
    bookId: 'tit',
    currentReference: { chapter: '3', verse: '4' },
    discardUnsavedChanges: saveChanges.discardUnsavedChanges,
    goToVerse,
    savedChanges: saveChanges.savedChanges,
    translate,
  })
  return prompt.promptProps && React.createElement(PromptDialog, prompt.promptProps)
}

let answer // promise of the user's choice
const clickVerse = () => act(() => {
  answer = prompt.onVerseSelect({ chapter: '3', verse: '7' })
})
const edit = card => act(() => saveChanges.setSavedChanges(card, false))
const isPageBlocked = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

describe('useGoToVersePrompt', () => {
  beforeEach(() => {
    goToVerse.mockClear()
    window.confirm = jest.fn()
    render(React.createElement(Harness))
  })

  afterEach(() => {
    expect(window.confirm).not.toHaveBeenCalled()
  })

  it('asks with a regular dialog when there are no unsaved changes', async () => {
    clickVerse()
    expect(screen.getByText('Go to Titus 3:7?')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(goToVerse).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('Continue'))
    expect(goToVerse.mock.calls).toEqual([[{ chapter: '3', verse: '7' }]])
    await expect(answer).resolves.toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('stays on the current verse', async () => {
    clickVerse()
    fireEvent.click(screen.getByText('Stay'))
    expect(goToVerse).not.toHaveBeenCalled()
    await expect(answer).resolves.toBe(false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('warns about unsaved changes on any card, and keeps them if the user stays', () => {
    edit('tn')
    clickVerse()
    expect(screen.getByRole('alert').textContent).toContain('Titus 3:7')

    fireEvent.click(screen.getByText('Stay and keep changes'))
    expect(goToVerse).not.toHaveBeenCalled()
    expect(saveChanges.savedChanges).toBe(false)
    expect(isPageBlocked()).toBe(true)
  })

  it('clears the unsaved changes of all cards if the user continues, so there is no system prompt', async () => {
    edit('tn')
    edit('TARGET_LITERAL')
    clickVerse()
    fireEvent.click(screen.getByText('Continue and lose changes'))
    expect(goToVerse).toHaveBeenCalledTimes(1)
    expect(saveChanges.savedChanges).toBe(true)
    expect(isPageBlocked()).toBe(false)
    await expect(saveChanges.checkUnsavedChanges()).resolves.toBe(true)
  })

  it('becomes a warning if a card reports a change while asking', () => {
    clickVerse()
    edit('TARGET_LITERAL')
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText('Continue and lose changes')).toBeTruthy()
  })
})
