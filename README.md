# LoL Güvenli Skin Manager & Anlık Stat Paneli

Vanguard ve Riot Kullanım Koşullarına %100 uyumlu, salt okunur yerel web uygulaması.

## Özellikler
- **Gerçek Riot Data Dragon Kataloğu:** Tüm güncel LoL şampiyonları, tüm kostümler ve yüksek çözünürlüklü resmi splash art görselleri.
- **Arama, Filtreleme & Şampiyon Seçimi:** Rol, sahiplik/favori/loadout durumu ve metin araması.
- **Yerel Koleksiyon & Loadout Kaydı:** Seçimlerin `data/loadout.json` dosyasına kaydedilir.
- **Canlı Maç İzleyici (`127.0.0.1:2999`):** LoL maçına girdiğinde Riot'un resmi **Live Client Data API** servisine otomatik bağlanır; KDA, CS/dk, Altın, Görüş Skoru, eşyalar ve takım skor tablosunu anlık gösterir. Maç dışındayken **Demo Modu** ile test edilebilir.

## Kurulum ve Çalıştırma
1. Bilgisayarında **Node.js 18+** kurulu olsun.
2. **Windows:** `baslat.bat` dosyasına çift tıkla (tarayıcı otomatik açılır).
   **Mac / Linux / Terminal:**
   ```bash
   node server.js
   ```
3. Tarayıcıda `http://localhost:3000` adresini aç.

> **Güvenlik Notu:** Bu proje oyun dosyalarına dokunmaz, bellek okumaz veya enjeksiyon yapmaz. Yalnızca Riot'un resmi Data Dragon CDN'i ve yerel Live Client Data API'sini kullanır.
