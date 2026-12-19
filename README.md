# Anket Verisi Temizleyici

Google Forms, Microsoft Forms ve Excel anket verilerini tez, bitirme projesi veya ders ödevi için tarayıcıda hazırlayan statik uygulama. CSV ve Excel (.xlsx) dosyalarını içe aktarır, Türkçe ve İngilizce Likert yanıtlarını kodlar, temizlik kararlarını raporlar ve ölçek puanlarını hesaplar. Harici kütüphane, sunucu veya API anahtarı gerektirmez.

[Tarayıcıda kullan](https://oguzhankaygin.github.io/anket-verisi-temizleyici/) — kurulum, hesap veya ücret gerekmez; veriler tarayıcınızdan çıkmaz.

## Kullanım

1. En fazla 20 MB boyutunda bir Excel (.xlsx) veya UTF-8 CSV dosyası seçin, tablo metnini yapıştırın veya 120 kayıtlık kurgusal örneği yükleyin. İlk 10 kaydı, sütun tiplerini, değişken adlarını ve kimlik önerilerini inceleyin. Varsayılan dışa aktarma kimlik olarak seçili sütunları çıkarır ve `katilimci_no` ekler.
2. Likert sözlüğünü ve her yanıtın puanını denetleyin. Eşlenmeyen değerleri inceleyin. Kategori birleştirme önerilerini tek tek onaylayın.
3. Bir ölçeğin maddelerini ve ters puanlanacakları seçin. Alt boyutları ayrı ölçek olarak ekleyin. Ölçek ortalaması varsayılan olarak en az %80 yanıt gerektirir. Toplam için tüm maddelerin yanıtlanması gerekir. Ters puanlar ayrı sütunlara yazılır. Alfa ve madde analizi, ilgili ölçeğin tüm maddeleri geçerli olan kayıtları kullanır.
4. Boş ve yinelenen kayıtları, eksik yanıt eşiğini, düz çizgiyi, dikkat kontrolünü ve varsa başlangıç/bitiş saatlerini inceleyin. Eksikler varsayılan olarak işaretlenir. Düz çizgi, dikkat ve süre kontrolleri kayıtları işaretler. Temizlik seçimlerini geri aldığınızda sonuçlar ham veriden yeniden hesaplanır.
5. Temiz CSV, kod kitabı, SPSS etiket dosyası ve yöntem paragrafını alın. SPSS sözdizimini, temiz CSV'yi uygun ayırıcı ve ondalık ayarıyla içe aktardıktan sonra çalıştırın. İsteğe bağlı Claude incelemesi, soru metinlerini, ölçek ayarlarını ve toplu sonuçları kullanıcı eylemiyle paylaşır.

## Veri ve hesaplama sınırları

- Ham veri varsayılan olarak bellekte tutulur. **Bu cihazda sakla** açıkken aynı sütun düzeni için Likert sözlüğü, onaylı eşleme seçimleri ve ölçek tanımları saklanır. Eşleme seçimi sıraları, seçenek listesi özeti eşleştiğinde geri yüklenir. **Verilerimi sil** belleği ve uygulamanın yerel ayar kaydını temizler. İndirilen dosyalar cihazınızda kalır.
- Kimlik tespiti bir öneridir. Dolaylı tanımlayıcıları, tarihleri ve serbest metin sütunlarını paylaşım öncesinde gözden geçirin. İstem kategori örnekleri, işaretli kayıt numaraları ve ham yanıt satırlarını içermez. İstemdeki soru başlıklarını ve ölçek adlarını paylaşmadan önce kontrol edin.
- Yinelenen kayıt kontrolü, tanınan zaman damgaları dışındaki özgün alanları karşılaştırır. Eksik oranı kimlik ve tanınan zaman alanları dışındaki sütunlara göre hesaplanır. Geçersiz sayısal/tarih girdileri ve eşlenemeyen Likert yanıtları temiz çıktıda boş bırakılır. İmpütasyon uygulanmaz.
- Türkçe sayı kuralında `1.250` bin iki yüz elli, `3,5` üç buçuk olarak yorumlanır. Gün/ay/yıl, ISO ve AM/PM içeren ay/gün/yıl tarihleri desteklenir. Saat dilimi belirtilmemiş tarihler standart çıktı için UTC kabul edilir.
- Excel dosyalarında yalnızca ilk görünür sayfa okunur (en fazla 20.000 satır ve 500 sütun). Formüllerin dosyaya kaydedilmiş son hesaplanan değeri alınır. Bu değer yoksa hücre boş kalır. Makrolar ve grafikler yok sayılır.
- Negatif düzeltilmiş madde-toplam korelasyonu, madde yönünü ve ölçek yapısını inceleme nedenidir. Ölçek puanı ve alfa seçili analiz kurallarına bağlıdır.

## Geliştirme

- Yayın kökü `docs/` (GitHub Pages). Çevrimdışı önbellek ilk başarılı yüklemeden sonra etkinleşir.
- Yerel önizleme: `python3 -m http.server 8000 -d docs`. Test: Node.js 22 ve `npm test`; bağımlılık kurulumu gerekmez.
- Lisans MIT. [Lisans metni](LICENSE)

## Gerekli bilgiler

- Kişisel verileri çıkarılmış gerçek bir Forms/Excel anket dışa aktarımı (Likert biçimlerini genişletmek için).
- Bir araştırma yöntemleri öğretim elemanının yöntem paragrafı ve eşik varsayılanlarını (%20 eksik, %80 madde, medyanın üçte biri) gözden geçirmesi.
