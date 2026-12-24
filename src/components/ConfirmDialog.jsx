import React from 'react'
import { usePanel } from '../lib/panel.js'

function ConfirmDialog({ title, body, confirmLabel, danger, onConfirm, onCancel }) {
  const cancelRef = usePanel(onCancel)

  return (
    <div className="overlay" onClick={onCancel}>
      <div
        className="confirm"
        role="alertdialog"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-body">{body}</p>
        <div className="confirm-actions">
          <button type="button" className="btn" ref={cancelRef} onClick={onCancel}>
            Vazgeç
          </button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export default ConfirmDialog
