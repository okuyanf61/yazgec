import React from 'react'
import Wordmark from './Wordmark'
import { closeOpenGame } from '../lib/session.js'

/**
 * Beklenmeyen bir hata ekranı boş bırakmasın: ne olduğunu söyler ve iki çıkış sunar.
 * "Yeniden dene" sayfayı yeniler. O da işe yaramazsa "Açık oyunu kapat" (onay ister) açık oyunun
 * kaydını yoldan çeker; Geçmiş'teki oyunlar ve paylaşım linkleri silinmez.
 */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { failed: false, asking: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.error('ekran', error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    const reload = () => window.location.reload()
    const close = () => {
      closeOpenGame(window.localStorage)
      window.location.assign('/')
    }
    return (
      <main className="page">
        <header className="top">
          <Wordmark />
        </header>
        <div className="headline" role="alert">
          <strong className="headline-name">Bir şey ters gitti</strong>
          <span className="note">
            Ekran çizilirken beklenmeyen bir hata oldu. Bu cihazdaki oyunların silinmedi.
          </span>
        </div>
        {this.state.asking ? (
          <div className="headline" role="alertdialog" aria-labelledby="reset-title" aria-describedby="reset-text">
            <strong id="reset-title">Açık oyun kapatılsın mı?</strong>
            <span id="reset-text" className="note">
              Şu an açık olan oyun kapanır ve uygulama kurulum ekranıyla açılır. Geçmiş’teki oyunlar ve paylaşım
              linkleri silinmez; en az bir eli girilmiş oyun Geçmiş’te durur.
            </span>
            <div className="action-pair">
              <button type="button" className="btn btn-block" autoFocus onClick={() => this.setState({ asking: false })}>
                Vazgeç
              </button>
              <button type="button" className="btn btn-danger btn-block" onClick={close}>
                Açık oyunu kapat
              </button>
            </div>
          </div>
        ) : (
          <div className="action-bar">
            <button type="button" className="btn btn-primary btn-block" onClick={reload}>
              Yeniden dene
            </button>
            <div className="secondary-actions">
              <button type="button" className="link-btn" onClick={() => this.setState({ asking: true })}>
                Yine olmuyorsa: açık oyunu kapat
              </button>
            </div>
          </div>
        )}
      </main>
    )
  }
}

export default ErrorBoundary
