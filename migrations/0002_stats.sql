-- Günlük kullanım sayaçları. Kişiye ya da cihaza dair hiçbir şey tutulmaz; yalnızca gün başına bir sayı.
--   izleme: paylaşım linkinin bir tarayıcıda açılma sayısı (skor tablosunun ilk yüklenişi)
-- Başlayan ve biten oyun sayıları `games` tablosundan okunur (bkz. tools/olcum.sql).
CREATE TABLE IF NOT EXISTS daily_stats (
  day TEXT NOT NULL,              -- UTC, YYYY-AA-GG
  key TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (day, key)
) WITHOUT ROWID;
