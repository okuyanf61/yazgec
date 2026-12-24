import React, { useEffect, useMemo } from 'react'
import ThemeToggle from './ThemeToggle'
import Wordmark from './Wordmark'
import { questionHtml } from '../lib/questions.js'
import { followAppLink } from '../lib/router.js'
import { SITE_NAME } from '../lib/site.js'

/** /kurallar/<slug>: tek bir kural sorusunun cevabı. İçerik src/lib/questions.js'ten gelir. */
function Question({ question }) {
  // İçerik kendi sabitlerimizden üretilen HTML'dir (kullanıcı girdisi yok).
  const html = useMemo(() => ({ __html: questionHtml(question) }), [question])

  useEffect(() => {
    const previous = document.title
    document.title = `${question.title} · ${SITE_NAME}`
    return () => {
      document.title = previous
    }
  }, [question])

  return (
    <main className="page rules">
      <header className="top">
        <Wordmark as="p" />
        <div className="top-actions">
          <a className="link-btn" href="/" onClick={followAppLink}>
            Skor tut
          </a>
          <ThemeToggle />
        </div>
      </header>
      <article className="rules-doc" onClick={followAppLink} dangerouslySetInnerHTML={html} />
    </main>
  )
}

export default Question
