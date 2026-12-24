import React, { useEffect, useMemo } from 'react'
import Wordmark from './Wordmark'
import AskBox from './AskBox'
import ThemeToggle from './ThemeToggle'
import { RULES_TEXT_PATH, rulesHtml } from '../lib/rules.js'
import { questionsIndexHtml } from '../lib/questions.js'
import { followAppLink, hashTarget } from '../lib/router.js'
import { RULES_TITLE } from '../lib/site.js'

/** /kurallar: kural defteri. İçerik src/lib/rules.js'ten gelir; düz metin hali /kurallar.md. */
function Rules({ onBack }) {
  // İçerik kendi sabitlerimizden üretilen HTML'dir (kullanıcı girdisi yok).
  const html = useMemo(() => ({ __html: `${rulesHtml()}\n${questionsIndexHtml()}` }), [])

  // Adres bir bölümü gösteriyorsa (/kurallar#ceza) içerik çizilince oraya git.
  useEffect(() => {
    const id = hashTarget(window.location.hash)
    if (id) document.getElementById(id)?.scrollIntoView()
  }, [])

  // Sayfa uygulamanın içinden açıldığında sekme başlığı da kural defterininki olsun.
  useEffect(() => {
    const previous = document.title
    document.title = RULES_TITLE
    return () => {
      document.title = previous
    }
  }, [])
  return (
    <main className="page rules">
      <header className="top">
        <Wordmark as="p" />
        <div className="top-actions">
          <a
            className="link-btn"
            href="/"
            onClick={(e) => {
              e.preventDefault()
              onBack()
            }}
          >
            Skor tut
          </a>
          <ThemeToggle />
        </div>
      </header>

      <article className="rules-doc" onClick={followAppLink} dangerouslySetInnerHTML={html} />

      <p className="rules-top">
        <a href="#bas" className="inline-link">
          Başa dön
        </a>
      </p>

      <section className="rules-ask" aria-labelledby="rules-ask-title">
        <h2 id="rules-ask-title">Kurala sor</h2>
        <p>
          Aklına takılan bir durumu yaz, metni kopyala ve kullandığın yapay zekâya yapıştır; cevabı bu
          deftere göre verir.
        </p>
        <AskBox idPrefix="rules-ask" />
        <p className="note">
          Düz metin hali:{' '}
          <a href={RULES_TEXT_PATH} className="inline-link">
            {RULES_TEXT_PATH}
          </a>
        </p>
      </section>
    </main>
  )
}

export default Rules
