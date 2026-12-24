# 101 Yazboz Uygulaması

101 oyunu için basit ve kullanıcı dostu bir yazboz (skor takip) uygulaması.

## Özellikler

- ✅ Tekli veya eşli oyun modları
- ✅ Esnek oyuncu sayısı (2-6 tekli, 4-8 eşli)
- ✅ Her el için puan ve ceza girişi
- ✅ Otomatik toplam puan hesaplama
- ✅ El geçmişi görüntüleme
- ✅ Final skorları ve sıralama
- ✅ Modern ve responsive tasarım

## Kurulum

```bash
npm install
```

## Çalıştırma

Geliştirme modu:
```bash
npm run dev
```

Uygulama `http://localhost:5173` adresinde açılacaktır.

## Kullanım

1. Oyun modunu seçin (Tekli veya Eşli)
2. Oyuncu sayısını belirleyin
3. Oyuncu isimlerini girin
4. Her el sonunda:
   - Elde kalan puanları girin
   - Cezaları girin
   - "El Sonuçlarını Kaydet" butonuna tıklayın
5. Son ele geçerken "Son Ele Geç" butonuna tıklayın
6. Final skorları otomatik olarak hesaplanır ve gösterilir

## Docker ile Deploy

### Docker Compose ile Çalıştırma

```bash
# Docker image'ı build et ve container'ı başlat
docker-compose up -d --build

# Logları görüntüle
docker-compose logs -f

# Container'ı durdur
docker-compose down
```

Uygulama `http://localhost` adresinde çalışacaktır.

### Docker ile Manuel Deploy

```bash
# Image'ı build et
docker build -t 101-yazboz .

# Container'ı çalıştır
docker run -d -p 80:80 --name 101-yazboz 101-yazboz

# Container'ı durdur
docker stop 101-yazboz
docker rm 101-yazboz
```

### Production Build

```bash
npm run build
```

Build edilen dosyalar `dist` klasöründe oluşturulur.

## Teknolojiler

- React 18
- Vite
- Modern CSS
- Docker
- Nginx