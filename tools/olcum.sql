-- Kullanım ölçümü: son 30 günde gün gün başlayan, en az bir eli girilen ve biten oyunlar ile
-- açılan izleme linkleri. Günler UTC'dir. Çalıştırmak için: npm run olcum
-- "izleme" bir tahmindir: sunucu her açılışı değil, ortalama on açılışta birini yazar ve sayacı
-- onar artırır (bkz. worker/api.js, VIEW_SAMPLE). Sayı zaten ölçeklenmiştir, yeniden çarpılmaz;
-- günlük küçük sayılarda oynaktır (3 açılış 0 ya da 10 görünebilir), haftalık toplamda anlamlıdır.
-- Sunucu oyunların verisini 30 gün, kaydını bir yıl saklar: toplamdaki "baslayan" ve "biten" son bir
-- yılı, "el_girilen" yalnızca verisi duran (son 30 günde değişen) oyunları sayar.
SELECT
  g.gun AS gun,
  g.baslayan AS baslayan,
  g.el_girilen AS el_girilen,
  g.biten AS biten,
  COALESCE(s.n, 0) AS izleme
FROM (
  SELECT
    date(created_at / 1000, 'unixepoch') AS gun,
    COUNT(*) AS baslayan,
    SUM(CASE WHEN data LIKE '%"hands":[{%' THEN 1 ELSE 0 END) AS el_girilen,
    SUM(finished) AS biten
  FROM games
  WHERE created_at >= (strftime('%s', 'now', '-30 days') * 1000)
  GROUP BY gun
) g
LEFT JOIN daily_stats s ON s.day = g.gun AND s.key = 'izleme'
ORDER BY g.gun DESC;

-- Bugüne kadarki toplam.
SELECT
  COUNT(*) AS baslayan,
  SUM(CASE WHEN data LIKE '%"hands":[{%' THEN 1 ELSE 0 END) AS el_girilen,
  SUM(finished) AS biten,
  (SELECT COALESCE(SUM(n), 0) FROM daily_stats WHERE key = 'izleme') AS izleme
FROM games;
