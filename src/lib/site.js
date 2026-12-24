// Sitenin adı, açıklaması ve tam adresi. Arama ve paylaşım önizlemesi etiketleri, robots.txt,
// site haritası ve manifest buradan beslenir (bkz. tools/site-plugin.js).
// SITE_URL kalıcı adrestir; Worker'ın bağlı olduğu alan adları wrangler.jsonc içindedir.

export const SITE_URL = 'https://yazgec.mehmetfatih.com'
export const SITE_NAME = 'Yazgeç'
export const SITE_SHORT_NAME = 'Yazgeç'
/** İndirilen dosya adlarında kullanılan, Türkçe harfsiz kısa ad. */
export const SITE_SLUG = 'yazgec'
export const SITE_TITLE = 'Yazgeç: 101 okey için yazboz'
export const SITE_DESCRIPTION =
  'Yazgeç, 101 okey için yazboz: tekli ya da eşli oyunda puanı yaz, katsayıyı, cezayı ve toplamı kendisi hesaplasın; canlı skoru linkle paylaş. Kurulum yok, üyelik yok, ücretsiz.'
export const RULES_TITLE = '101 okey kuralları ve puanlama · Yazgeç'
export const RULES_DESCRIPTION =
  "101 okey nasıl oynanır, puan nasıl yazılır: açma, katlama, özel bitişler ve katsayı, ceza, rekor, eşli oyun, parti ve şampiyon. Yazgeç'in kullandığı kurallar."

/** Cloudflare Web Analytics belirteci (çerezsiz ziyaret sayımı). Boşsa sayfaya hiçbir betik eklenmez. */
export const CF_BEACON_TOKEN = ''
