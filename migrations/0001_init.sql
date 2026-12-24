-- Paylaşılan oyunlar. Her oyun tek satırdır; oturumun tamamı `data` alanında JSON olarak durur.
-- updated_at üzerinde bilerek indeks yok: indeks her yazmayı iki satır yazma sayardı.
CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,            -- paylaşım linkindeki kimlik
  key_hash TEXT NOT NULL,         -- yazma anahtarının SHA-256 özeti (anahtarın kendisi saklanmaz)
  rev INTEGER NOT NULL,           -- sürüm numarası; izleyen ekran bununla "değişti mi" diye sorar
  data TEXT NOT NULL,             -- doğrulanmış oturum (JSON)
  finished INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,    -- epoch ms
  updated_at INTEGER NOT NULL,    -- epoch ms; eski oyunları temizlemek için
  write_day TEXT NOT NULL,        -- son yazmanın günü (UTC, YYYY-AA-GG)
  write_count INTEGER NOT NULL    -- o gün bu oyuna yapılan yazma sayısı
);

-- Günlük oluşturma sayaçları (toplam ve IP özeti başına). Bir günden eski satırlar silinir.
CREATE TABLE IF NOT EXISTS counters (
  day TEXT NOT NULL,
  bucket TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (day, bucket)
) WITHOUT ROWID;
