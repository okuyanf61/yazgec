import React from 'react'
import { SITE_NAME } from '../lib/site.js'

// Okey taşının dört rengi; harfler sırayla alır.
const COLORS = ['r', 'k', 'b', 'y', 'r', 'b']
const LETTERS = [...SITE_NAME.toLocaleUpperCase('tr')]

/** Ad yazısı: uygulamanın adı okey taşlarıyla. Ekran okuyucu adı tek kelime olarak okur. */
function Wordmark({ as: Tag = 'h1' }) {
  return (
    <Tag className="app-title wordmark" aria-label={SITE_NAME}>
      {LETTERS.map((ch, i) => (
        <span key={i} className={`tile tile-${COLORS[i % COLORS.length]}`} aria-hidden="true">
          {ch}
        </span>
      ))}
    </Tag>
  )
}

export default Wordmark
