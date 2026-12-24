// Açılan bölmelerin (el girişi, el ayrıntısı, paylaşım, kurala sor, analiz, onay, şampiyon anı) ortak davranışı.
//
// Odak yalnızca bölme AÇILDIĞINDA verilir. Arka plandaki güncellemeler (izleyen ekranın yoklaması,
// eşitleme durumu) üst bileşeni yeniden çizer; odak her çizimde yeniden verilseydi, bölmedeki
// metin kutusuna yazan kişinin odağı kaybolur ve telefonda klavye kapanırdı. Bu yüzden etkinin
// bağımlılığı boştur ve kapatma fonksiyonunun güncel hali bir ref üzerinden okunur.
//
// Bölme ekranı kaplıyorsa (telefonda alttan açılan bölme, onay penceresi, şampiyon anı) kipseldir:
//   - arkadaki her şey devre dışı kalır (inert): Tab ile ya da ekran okuyucuyla ulaşılmaz,
//   - Tab bölmenin içinde döner,
//   - aria-modal="true" olur.
// Geniş ekranda bölme skor tablosunun yanında durur; orada kipsel değildir ve tablo erişilebilir kalır.
// Kapanınca odak, bölmeyi açan düğmeye döner. Escape yalnızca en üstteki bölmeyi kapatır.

import { useEffect, useRef } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Açık bölmeler; en üstteki sonda. */
const stack = []

/**
 * Tab'a basıldığında odağın gideceği sıra: bölmenin kenarında başa ya da sona sarar, bölmenin
 * dışındaysa içeri alır. Tarayıcının kendi sırası yeterliyse (ortadaki bir öğe) null döner.
 */
export function wrapFocusIndex(count, current, backwards) {
  if (count === 0) return null
  if (current < 0) return backwards ? count - 1 : 0
  if (backwards && current === 0) return count - 1
  if (!backwards && current === count - 1) return 0
  return null
}

/** Öğenin kendisi ya da bir üstü ekrana sabitlenmiş mi (ekranı kaplayan bölme). */
function covers(el) {
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    if (window.getComputedStyle(node).position === 'fixed') return true
  }
  return false
}

/**
 * Dönen ref, açılışta odaklanacak öğeye verilir (bölmenin içinde olmalı).
 * `lockScroll`: bölme açıkken arkadaki sayfa kaymasın.
 * `escape`: Escape bölmeyi kapatsın mı (yarım kalan el girişinde kapatmaz).
 */
export function usePanel(onClose, { lockScroll = false, escape = true } = {}) {
  const focusRef = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const opener = document.activeElement
    const dialog = focusRef.current?.closest?.('[role="dialog"], [role="alertdialog"]') || null
    const token = {}
    stack.push(token)
    focusRef.current?.focus()

    let disabled = []
    const release = () => {
      for (const el of disabled) el.inert = false
      disabled = []
    }
    const apply = () => {
      release()
      if (!dialog) return
      const modal = covers(dialog)
      dialog.setAttribute('aria-modal', String(modal))
      if (!modal) return
      for (let node = dialog; node.parentElement && node !== document.body; node = node.parentElement) {
        for (const sibling of node.parentElement.children) {
          if (sibling !== node && !sibling.inert) {
            sibling.inert = true
            disabled.push(sibling)
          }
        }
      }
    }
    apply()

    const onKey = (e) => {
      if (stack[stack.length - 1] !== token) return
      if (e.key === 'Escape') {
        if (escape) closeRef.current?.()
        return
      }
      if (e.key !== 'Tab' || !dialog || dialog.getAttribute('aria-modal') !== 'true') return
      const items = [...dialog.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length > 0)
      const to = wrapFocusIndex(items.length, items.indexOf(document.activeElement), e.shiftKey)
      if (to === null) {
        if (items.length === 0) e.preventDefault()
        return
      }
      e.preventDefault()
      items[to].focus()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', apply)
    const previous = document.body.style.overflow
    if (lockScroll) document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', apply)
      release()
      stack.splice(stack.indexOf(token), 1)
      if (lockScroll) document.body.style.overflow = previous
      // Odak, bölmeyi açan düğmeye döner (hâlâ sayfadaysa); yoksa sayfanın başında kaybolurdu.
      if (opener && opener !== document.body && opener.isConnected && typeof opener.focus === 'function') opener.focus()
    }
  }, [])

  return focusRef
}
