import {
  useEffect, useMemo, useRef, useState,
} from 'react'
import { verseObjectsToSegments } from '@utils/origQuoteHelpers'
import { countRowIds, getRowArticle, getRowProblems } from '@utils/rowValidation'
import { checkArticleExists } from '@utils/twLinkHelpers'

const NO_ROWS = []

/**
 * Find the problems of the tN or tWL rows shown on a card. An article that hasn't been looked up yet, or
 * couldn't be, is not a problem.
 * @param {object} params
 * @param {object[]|null} params.rows - rows of the current verse as shown, including unsaved edits; null
 *   when there is nothing to check, e.g. while loading
 * @param {'tn'|'twl'} params.resourceId
 * @param {object} params.tsvs - all the rows of the book file, to find duplicate IDs
 * @param {string|number} params.chapter
 * @param {string|number} params.verse
 * @param {object[]|null} params.origVerseObjects - the current original-language verse
 * @param {function} [params.getOrigVerseObjectsForRef] - gives the verse(s) of a row's Reference
 * @param {object} params.articleConfig - where the articles are: { server, owner, languageId, ref, token }
 * @return {object[][]} the problems ({ key, params } for translate()) of each row, by row index
 */
export default function useRowValidation({
  rows: rows_,
  resourceId,
  tsvs,
  chapter,
  verse,
  origVerseObjects,
  getOrigVerseObjectsForRef,
  articleConfig,
}) {
  // the caller makes a new array on each render, so keep the last one while its rows are the same
  const rowsRef = useRef(NO_ROWS)
  const newRows = rows_ || NO_ROWS

  if (newRows.length !== rowsRef.current.length || newRows.some((row, i) => row !== rowsRef.current[i])) {
    rowsRef.current = newRows
  }

  const rows = rowsRef.current
  const {
    server, owner, languageId, ref, token,
  } = articleConfig
  const [articlesFound, setArticlesFound] = useState({}) // whether each article exists, by its key

  const articles = useMemo(() => rows.map(row => {
    const article = getRowArticle(row, resourceId, { owner, languageId, ref })
    return article && { ...article, key: [server, owner, article.languageId, article.resourceId, ref, article.path].join('|') }
  }), [rows, resourceId, server, owner, languageId, ref])

  useEffect(() => {
    let cancelled = false
    const newArticles = new Map(articles.filter(Boolean).map(article => [article.key, article]))

    newArticles.forEach((article, key) => {
      checkArticleExists({
        server, owner, languageId: article.languageId, resourceId: article.resourceId, path: article.path, ref, token,
      }).then(exists => {
        if (!cancelled) {
          setArticlesFound(found => found[key] === exists ? found : { ...found, [key]: exists })
        }
      })
    })

    return () => {
      cancelled = true
    }
  }, [articles, token]) // eslint-disable-line react-hooks/exhaustive-deps

  const rowProblems = useMemo(() => {
    const idCounts = rows.length ? countRowIds(tsvs, chapter, verse, rows) : null
    const segmentsByReference = {}
    const getSegments = (reference) => {
      if (!segmentsByReference[reference]) {
        segmentsByReference[reference] = verseObjectsToSegments(getOrigVerseObjectsForRef?.(reference) || origVerseObjects)
      }
      return segmentsByReference[reference]
    }
    return rows.map(row => getRowProblems(row, { resourceId, segments: getSegments(row.Reference), idCounts }))
  }, [rows, resourceId, tsvs, chapter, verse, origVerseObjects, getOrigVerseObjectsForRef])

  return useMemo(() => rowProblems.map((problems, index) => {
    const article = articles[index]
    return article && articlesFound[article.key] === false ? [...problems, article.missing] : problems
  }), [rowProblems, articles, articlesFound])
}
