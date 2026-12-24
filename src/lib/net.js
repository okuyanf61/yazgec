// Süre sınırlı istek. Telefonda ağ değişirken ya da uygulama arka plana alınırken bir istek uzun
// süre yanıtsız kalabilir; o sürerken ne gönderim ne yoklama ilerler. Sınır dolunca istek iptal
// edilir ve olağan "ulaşılamadı" yolu (yeniden deneme) işler.

export const REQUEST_TIMEOUT = 15_000

export function fetchWithTimeout(url, init = {}, { ms = REQUEST_TIMEOUT, fetchFn = fetch } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  return fetchFn(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer))
}
