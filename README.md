<p align="center">
  <a href="https://yazgec.mehmetfatih.com"><img src="public/og.png" alt="Okey taşlarıyla yazılmış Yazgeç adı ve ıstakada dört oyuncunun toplamı" width="720"></a>
</p>

<h1 align="center">Yazgeç</h1>

<p align="center">
  <strong>101 okey için yazboz.</strong> Puanı yaz; katsayıyı, cezayı ve toplamı o hesaplasın.<br>
  Kurulum yok, üyelik yok, ücretsiz.
</p>

<p align="center">
  <a href="https://yazgec.mehmetfatih.com"><strong>yazgec.mehmetfatih.com</strong></a>
  &nbsp;·&nbsp;
  <a href="https://yazgec.mehmetfatih.com/kurallar">Kural defteri</a>
  &nbsp;·&nbsp;
  <a href="#lisans">Lisans</a>
</p>

Yazgeç, masada telefondan ya da tabletten 101 okey skoru tutan bir web uygulamasıdır. Kağıt yazbozun düzenini korur; hesabı, yanlış eli düzeltmeyi ve sonucu paylaşmayı kolaylaştırır. Tarayıcıda açılır, ana ekrana eklenince bağlantı olmadan da çalışır.

<p align="center">
  <img src="docs/gorseller/telefon.png" alt="Telefonda canlı skor tablosu: dört oyuncu, altı el, altta taş biçiminde toplamlar" width="270">
  &nbsp;&nbsp;
  <img src="docs/gorseller/kurallar.png" alt="Telefonda kural defteri sayfası" width="270">
</p>

<p align="center">
  <img src="docs/gorseller/tablet.png" alt="Tablette biten bir oyun: solda skor tablosu, sağda şampiyon ve oturum analizi" width="820">
</p>

## Özellikler

- Dört oyuncu, tekli ya da eşli (iki çift). Oyun partilerden, partiler ellerden oluşur; kaç parti oynanacağı baştan belli olmak zorunda değildir.
- El girişi tek ekranda: elde kalan, "Bitti", "Açamadı", "Çiftten açtı", özel bitişler (çifte, okeyle, elden), cezalar ve rekor. Katlamayı ve toplamı uygulama hesaplar; hesabı açık yazar.
- Kağıt yazboz düzeninde skor tablosu, el ayrıntısı (her kalem kendi satırında) ve oyuncu bazında analiz. Ad yazısı, toplamlar ve şampiyon anı okey taşlarıyla çizilir.
- Girilen el düzeltilebilir, son el geri alınabilir. Oyun cihazda saklanır; sayfa yenilenince kaybolmaz.
- Her oyunun salt okunur canlı linki olur: açan herkes skoru görür, değiştiremez. Oyun bitince aynı link sonuç sayfasıdır.
- Sonuç resim olarak da paylaşılabilir.
- Geçmiş: bu cihazda oynanan oyunlar, oyuncu istatistikleri; eski bir oyun yeniden açılıp sürdürülebilir.
- Kural defteri: [/kurallar](https://yazgec.mehmetfatih.com/kurallar) sayfası ve düz metin hali [/kurallar.md](https://yazgec.mehmetfatih.com/kurallar.md). "Kurala sor", soruyu ve defteri bir yapay zekâya yapıştırmak üzere tek metin halinde kopyalar.
- Ana ekrana eklenebilir; bir kez açıldıktan sonra internet yokken de açılır ve skor tutulur, bağlantı gelince eşitlenir.
- Açık, koyu ve cihaza uyan tema. Telefon dikey ve tablet yatay düzenleri.
- Üyelik, çerez ve reklam yok.

## Çalıştırma

Node.js 22.5 ya da üstü gerekir (testler Node ile gelen SQLite modülünü kullanır).

```bash
npm install
```

Arayüzü geliştirirken:

```bash
npm run dev
```

Uygulama `http://localhost:5173` adresinde açılır. Paylaşım API'si bu modda yoktur; skor tutma, geçmiş ve analiz çalışır, paylaşım "kapalı" görünür.

API ve çevrimdışı çalışma dahil her şeyi yerelde denemek için üretim build'i yerel bir veritabanıyla sunulur. Cloudflare hesabı gerekmez:

```bash
npm run build
```

```bash
npx wrangler d1 migrations apply DB --local --env local
```

```bash
npx wrangler dev --env local
```

## Testler

```bash
npm test
```

Node'un kendi test aracı kullanılır; ek bağımlılık yoktur. Puan hesabı, kural defteri, eşitleme, izleme, API (göç dosyalarındaki şema gerçek SQLite üstünde) ve service worker testlerle denetlenir.

## Yayın

- Statik dosyalar ve API aynı Cloudflare Worker'dan sunulur; veri Cloudflare D1'de durur. Her şey ücretsiz planın içindedir.
- `main` dalına push edilince Cloudflare Workers Builds `npm run build` ve `npx wrangler deploy` çalıştırır.
- Yapılandırma `wrangler.jsonc` dosyasındadır. Veritabanı şeması `migrations/` altındadır; yeni bir göç şu komutla uygulanır:

```bash
npx wrangler d1 migrations apply yazgec --remote
```

- Saklama süresi: paylaşılan bir oyunun verisi (adlar, skorlar), son değişiklikten 30 gün sonra sunucudan silinir ve linki "kapandı" der. Oyun, skoru tutan cihazda ve Geçmiş'inde durur; o cihazda paylaşım bölmesi açılınca ya da oyuna devam edilince aynı link yeniden açılır. Temizlik günde bir kez zamanlanmış olarak çalışır (`wrangler.jsonc`, `triggers`; ücretsiz planda vardır), kendi sunucunda altı saatte bir (`worker/cleanup.js`). Kimlik ve anahtar özeti bir yıl daha durur ki kapanan linki başkası sahiplenemesin.
- Kullanım sayıları (başlayan, biten oyun, açılan izleme linki). İzleme sayısı tahmindir: sunucu ortalama on açılışta birini yazar ve sayacı onar artırır; günlük küçük sayılar oynaktır, haftalık toplam anlamlıdır:

```bash
npm run olcum
```

## Kendi sunucunda çalıştırma

Uygulamanın tamamı Cloudflare olmadan, tek bir sunucuda da çalışır: statik dosyalar, kural defteri, paylaşım API'si ve link önizlemesi. API kodu Cloudflare'dekiyle aynıdır; veri D1 yerine bir SQLite dosyasında durur. Çalışırken hiçbir npm paketi gerekmez (sunucu Node'un kendi `http` ve `sqlite` modüllerini kullanır) ve gizli bilgi, anahtar ya da hesap gerekmez.

Docker ile:

```bash
docker compose up -d --build
```

Uygulama `http://localhost:10101` adresinde açılır. Veri `yazgec-data` adlı volume'da durur; konteyner yeniden kurulsa da oyunlar kalır. Veritabanı şeması açılışta kendiliğinden kurulur ve güncellenir.

Ayarlar isteğe bağlıdır; `docker-compose.yml` ile aynı klasördeki `.env` dosyasına ya da ortama yazılır:

| Değişken | Anlamı | Varsayılan |
|---|---|---|
| `YAZGEC_PORT` | Sunucunun dışarıya açtığı port | `10101` |
| `YAZGEC_BIND` | Portun bağlanacağı adres. Varsayılan yalnızca bu makinedir: site dışarıya, aynı makinedeki ters vekil üzerinden açılır. Vekil başka bir makinedeyse ya da vekilsiz deneyeceksen `0.0.0.0` ver. | `127.0.0.1` |
| `SITE_URL` | Sitenin tam adresi, ör. `https://yazgec.ornek.com`. Arama ve paylaşım önizlemesindeki adresler, `robots.txt` ve site haritası bundan üretilir. Derlemede kullanıldığı için değiştirince imajı yeniden kur (`--build`). | `src/lib/site.js` içindeki adres |
| `TRUST_PROXY_HEADER` | Sunucu bir ters vekilin arkasındaysa, vekilin istemci adresini yazdığı başlık (ör. `x-forwarded-for` ya da `x-real-ip`). Günlük oyun oluşturma sınırı bu adrese göre işler. | boş: bağlantının kendi adresi |

Dikkat edilecekler:

- **HTTPS gerekir.** Ana ekrana ekleme, çevrimdışı çalışma ve panoya kopyalama tarayıcıda yalnızca HTTPS (ya da `localhost`) üzerinde çalışır. Sertifika ve ters vekil (nginx, Caddy, Traefik) senin işindir; vekil istekleri konteynerin portuna iletir.
- **Vekil arkasında `TRUST_PROXY_HEADER` ver.** Verilmezse bütün istekler vekilin adresinden gelmiş sayılır ve bir adresin günde oluşturabileceği oyun sınırı (200) herkes için ortak işler. Vekil kullanmıyorsan bu değişkeni boş bırak: dışarıdan gelen bir başlığa güvenilmez.
- **Vekil kullanıyorsan portu dışarıya açma.** `TRUST_PROXY_HEADER` verilmişken konteynerin portuna vekili atlayarak da ulaşılabiliyorsa, isteyen bu başlığı kendisi yazar ve adres başına sınırı aşar. Varsayılan `YAZGEC_BIND=127.0.0.1` bunu önler; `0.0.0.0` verirsen portu güvenlik duvarında yalnızca vekile aç. `x-forwarded-for` kullanıyorsan vekilin, istemcinin gönderdiği değerin sonuna gerçek adresi eklediğinden (ya da üzerine yazdığından) emin ol: sunucu listenin son değerini okur.
- **Yedek.** Bütün veri volume'daki `yazgec.sqlite` dosyasıdır.
- Sağlık denetimi `/healthz` adresindedir; Docker bunu kendiliğinden kullanır.

Docker'sız (Node.js 22.5 ya da üstü):

```bash
npm run build
```

```bash
npm start
```

Sunucu 8080 portunu dinler ve veriyi `./data` klasörüne yazar. `PORT`, `HOST`, `DATA_DIR`, `SITE_URL` ve `TRUST_PROXY_HEADER` ortam değişkenleriyle değiştirilir; `SITE_URL` derlemeden önce de verilmelidir.

## Klasör yapısı

| Yer | İçerik |
|---|---|
| `src/lib/` | Arayüzden bağımsız mantık: puan hesabı (`scoring.js`), oturum modeli (`session.js`), kural defteri (`rules.js`), eşitleme, geçmiş, sonuç resmi |
| `src/components/` | Ekranlar: kurulum, skor tablosu, el girişi, el ayrıntısı, analiz, paylaşım, geçmiş, kural defteri |
| `src/styles.css` | Bütün stiller; renkler dosyanın başındaki değişkenlerde |
| `worker/` | Cloudflare Worker: paylaşım API'si ve link önizlemesi |
| `server/` | Kendi sunucunda çalıştırmak için Node sunucusu: aynı Worker kodunu statik dosyalar ve SQLite ile sunar |
| `migrations/` | D1 şeması |
| `tools/` | Derleme eklentisi (kural sayfası, manifest, service worker), ikon kaynakları, ölçüm sorguları |
| `test/` | Testler |

## Sürümler

Sürüm numarası commit mesajlarından kendiliğinden çıkar ([semantic-release](https://semantic-release.gitbook.io)): `main`'e gelen `fix:` yama sürümünü, `feat:` küçük sürümü, mesajında `BREAKING CHANGE:` olan commit büyük sürümü artırır; `docs:`, `chore:`, `test:` gibi türler sürüm çıkarmaz. Her sürümde `CHANGELOG.md` güncellenir, `v1.2.3` biçiminde etiket ve GitHub Release oluşturulur. Yayındaki sürüm, uygulamada kurulum ekranının altında yazar.

## Durum ve yol haritası

Uygulama kullanılır durumda ve yayında. Bundan sonrası için düşünülenler:

- Android için mağaza paketi (aynı web uygulamasını saran).
- Masalardan gelen kural farklarına göre kural defterinin genişletilmesi.

Hata ya da öneri için issue açabilirsin.

## Kural defteri

Kurallar tek kaynaktan (`src/lib/rules.js`) üretilir: `/kurallar` sayfası, `/kurallar.md` dosyası ve "Kurala sor" metni aynı içeriği taşır. Puan değerleri deftere elle yazılmaz, puan hesabının kullandığı sabitlerden gelir; defterdeki tablo ve örnek eller uygulamanın hesap fonksiyonuyla bulunur. Böylece defter uygulamayla çelişemez.

101 masadan masaya değişen bir oyundur. Defter belirli bir masanın kurallarını esas alır.

## Lisans

Kaynak kod [PolyForm Noncommercial 1.0.0](LICENSE.md) lisansıyla açıktır: okuyabilir, kendi masan için kurup kullanabilir, değiştirebilir ve ticari olmayan amaçlarla paylaşabilirsin. Ticari kullanım için izin gerekir; bunun için bir issue açarak ulaşabilirsin.

Required Notice: Copyright (c) 2026 Mehmet Fatih (https://yazgec.mehmetfatih.com)
