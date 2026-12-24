import React from 'react'
import './NewVersionNotice.css'

// Yeni sürüm (Yazgeç) ayrı bir adreste yayında. Bu çağrı oraya götürür; buradaki oyun oraya taşınmaz.
const NEW_VERSION_URL = 'https://yazgec.mehmetfatih.com/?k=yazboz'

function NewVersionNotice({ inGame }) {
  // Oyun sürerken küçük bir satır: bağlantı yeni sekmede açılır ki buradaki oyun kapanmasın.
  if (inGame) {
    return (
      <p className="new-version new-version-compact">
        <span>Yeni sürüm yayında: <strong>Yazgeç</strong>. Bu oyun oraya taşınmaz.</span>
        <a href={NEW_VERSION_URL} target="_blank" rel="noopener">Yeni sekmede aç</a>
      </p>
    )
  }

  return (
    <aside className="new-version" aria-label="Yeni sürüm">
      <div className="new-version-text">
        <strong>Yazboz'un yeni sürümü yayında: Yazgeç</strong>
        <p>
          Oyun silinmez, yanlış el düzeltilir, skor linkle paylaşılır. Dört kişilik oyun içindir.
        </p>
        <p className="new-version-note">
          Ayrı bir adrestir: buradaki oyun oraya taşınmaz.
        </p>
      </div>
      <a className="new-version-btn" href={NEW_VERSION_URL}>Yeni sürüme geç</a>
    </aside>
  )
}

export default NewVersionNotice
