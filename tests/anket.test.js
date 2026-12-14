import test from 'node:test';
import assert from 'node:assert/strict';
import {csvOku, csvYaz} from '../docs/lib/csv.js';
import {degiskenAdi, kimlikSutunu, sayi, sutunTipi, tarih} from '../docs/lib/sutun.js';
import {likertEsle, tersPuanla} from '../docs/lib/likert.js';
import {kategoriOner, temizle} from '../docs/lib/temizle.js';
import {cronbachAlfa, olcekAnalizi, olcekPuani, tanimlayici} from '../docs/lib/olcek.js';
import {kodKitabi, kodKitabiCsv, kodKitabiMarkdown, spssSozdizimi, temizCikti, yontemParagrafi} from '../docs/lib/cikti.js';
import {claudeBaglantisi, claudeYaniti, olcekIstemi} from '../docs/lib/claude.js';
import {ornekCsv, ornekDikkat, ornekOlcekler} from '../docs/lib/ornek.js';

test('CSV tırnak, BOM, satır sonları, ayırıcılar ve farklı satır genişlikleri', () => {
  const result = csvOku('\uFEFFA;B;C\r\n"merhaba; dünya";"çift ""tırnak""\r\nikinci satır";3\r\n1;2\r\n4;5;6;7');
  assert.deepEqual(result.basliklar, ['A','B','C']);
  assert.deepEqual(result.satirlar, [
    ['merhaba; dünya','çift "tırnak"\r\nikinci satır','3'], ['1','2',''], ['4','5','6']
  ]);
  assert.deepEqual(result.rapor, {eksik: 1, fazla: 1, tirnak: 0});
  assert.equal(csvOku('A\tB\n1\t2').ayirici, '\t');
  assert.equal(csvOku('A,B\n1,2').ayirici, ',');
  assert.equal(csvOku('A\n"a;b"').ayirici, ',');
  assert.equal(csvOku('A,B\n1,"ikinci').rapor.tirnak, 1);
  assert.deepEqual(csvOku('A,B\n1,2\n\n').satirlar.at(-1), ['','']);
});

test('CSV metin formüllerini kaçırır ve gerçek negatif sayıları korur', () => {
  const values = ['=1+1','+SUM(1)','-test',' \t@SUM(2)',-3,'-3',-3.5,'A;B'];
  const format = {ayirici: ';', ondalik: ',', bom: true};
  const text = csvYaz(values.map((_, i) => 's' + i), [values], format);
  assert.equal(text.charCodeAt(0), 0xFEFF);
  assert.deepEqual(csvOku(text).satirlar[0], ["'=1+1","'+SUM(1)","'-test","' \t@SUM(2)",'-3','-3','-3,5','A;B']);
  assert.equal(csvYaz(['=başlık'], []), "'=başlık");
});

test('Türkçe sayı, tarih, kimlik ve değişken adı tahminleri', () => {
  assert.equal(sayi('1.250,75'), 1250.75);
  assert.equal(sayi('1.250'), 1250);
  assert.equal(sayi('3,5'), 3.5);
  assert.equal(sayi('20 yaşında'), null);
  assert.equal(sutunTipi(['1.250','3,5','50','18','yirmi']), 'sayi');
  assert.equal(sutunTipi(['29/02/2024','2024-02-29T18:00:00+03:00']), 'tarih');
  assert.equal(tarih('29/02/2023'), null);
  assert.equal(new Date(tarih('12/14/2026 3:15 PM')).toISOString(), '2026-12-14T15:15:00.000Z');
  assert.equal(new Date(tarih('2024-02-29T18:00:00.5Z')).toISOString(), '2024-02-29T18:00:00.500Z');
  assert.equal(new Date(tarih('29.02.2024 18:00:00')).toISOString(), '2024-02-29T18:00:00.000Z');
  assert.equal(new Date(tarih('2024-02-29T18:00:00+03:00')).toISOString(), '2024-02-29T15:00:00.000Z');
  assert.equal(kimlikSutunu('Zaman damgası',['12.10.2026']), false);
  assert.equal(kimlikSutunu('Ad soyad', ['Ada Deniz']), true);
  assert.equal(kimlikSutunu('Öğrenci No', ['12345678']), true);
  assert.equal(kimlikSutunu('Sütun', ['ogrenci@ornek.edu.tr']), true);
  assert.equal(kimlikSutunu('Sütun', ['+90 555 123 45 67']), true);
  assert.equal(kimlikSutunu('Sütun', ['192.0.2.1']), true);
  assert.equal(kimlikSutunu('Öğrenci numarasıyla ilgili görüş', ['1.250','3,5']), false);
  const used = new Set();
  assert.equal(degiskenAdi('Ders çalışırken kendimi motive edebilirim. [Madde 3]', used), 'madde_3');
  assert.equal(degiskenAdi('Çığ ÖLÇÜ İŞ ıslak', used), 'cig_olcu_is_islak');
  assert.equal(degiskenAdi('Çığ ÖLÇÜ İŞ ıslak', used), 'cig_olcu_is_islak_2');
});

test('Likert sözlüğü, gerçek bilinmeyen değerler ve ters puan', () => {
  const five = likertEsle(['1 - Kesinlikle katılmıyorum',' NE Katılıyorum  NE Katılmıyorum ','Strongly agree','Tanımsız']);
  assert.equal(five.olcek.id, 'katilim5');
  assert.deepEqual([...five.esleme.values()], [1,3,5]);
  assert.deepEqual(five.eslenemeyen, ['Tanımsız']);
  const seven = likertEsle(['7 – Kesinlikle katılıyorum','Slightly disagree','Kararsızım']);
  assert.equal(seven.olcek.id, 'katilim7');
  assert.deepEqual([...seven.esleme.values()], [7,3,4]);
  assert.deepEqual([...likertEsle(['Hiçbir zaman','Never','Sık sık','Always']).esleme.values()], [1,1,4,5]);
  assert.deepEqual([...likertEsle(['Hiç memnun değilim','Memnunum','Çok memnunum']).esleme.values()], [1,4,5]);
  assert.equal(tersPuanla(2,1,7), 6);
  assert.equal(tersPuanla(null,1,7), null);
});

test('Kategori seçenekleri yalnız öneridir ve belirsiz baş harfler eşlenmez', () => {
  assert.deepEqual(kategoriOner(['Kadın','kadın','Kadın ','K','Erkek']), [
    {kaynak: 'kadın', hedef: 'Kadın'}, {kaynak: 'Kadın ', hedef: 'Kadın'}, {kaynak: 'K', hedef: 'Kadın'}
  ]);
  assert.deepEqual(kategoriOner(['K','Kadın','Kararsız','Şık','Sık']), []);
  const sutunlar = [{tip: 'kategori'}];
  assert.equal(temizle([['K']], {sutunlar}).veri[0].degerler[0], 'K');
  const result = temizle([['K']], {sutunlar, kategoriler: new Map([[0,new Map([['K','Kadın']])]])});
  assert.equal(result.veri[0].degerler[0], 'Kadın');
  assert.equal(result.rapor.adimlar[2].hucre, 1);
  assert.equal(temizle([['K']], {sutunlar, kategoriler: new Map([[0,new Map([['K','Kadın']])]]), etkin: {kategori: false}}).veri[0].degerler[0], 'K');
});

test('Sabit sırada boşluk, tekrar, eksik oranı, düz çizgi, dikkat ve süre', () => {
  const clock = ['2026-01-01 12:00:00','2026-01-01 12:01:00'];
  const rows = [
    [],
    ['a', ...clock, 1,1,1,1,1],
    ['a', '2026-01-01 12:02:00', '2026-01-01 12:03:00', 1,1,1,1,1],
    ['b', ...clock, 1,2,3,4,''],
    ['c', ...clock, 2,3,4,'',''],
    ['d', clock[0], '2026-01-01 12:00:05', 2,3,4,5,1],
    ['e', ...clock, 1,1,1,1,1]
  ];
  const columns = [{kimlik: true}, {zaman: true}, {zaman: true}, {}, {}, {}, {}, {}];
  const options = {
    sutunlar: columns, olcekler: [{maddeler: [3,4,5,6,7]}], dikkat: {alan: 3,beklenen: 1},
    sure: {baslangic: 1,bitis: 2}, eksikCikar: true
  };
  const {rapor} = temizle(rows, options);
  assert.equal(rapor.son, 4);
  assert.deepEqual(rapor.adimlar.map(s => s.cikarma), [[1],[3],[],[5],[],[],[]]);
  assert.deepEqual(rapor.adimlar.map(s => s.isaretler), [[],[],[],[],[2,7],[6],[6]]);
  assert.equal(rapor.adimlar[3].sayilar[7], 2);
  assert.equal(rapor.adimlar[6].medyan, 60);
  assert.deepEqual(temizle(rows, {...options, eksikCikar: false}).rapor.adimlar[3].isaretler, [5]);
  assert.equal(temizle(rows, {...options, etkin: {yinelenen: false}}).rapor.son, 5);
  const blank = temizle([['','', '',null,null,null,null,null]], {...options, etkin: {bos: false}});
  assert.deepEqual(blank.rapor.adimlar[4].isaretler, []);
});

test('Ölçek %80 kuralı, alfa, silinirse alfa ve negatif madde-toplam', () => {
  const scale = {maddeler: [0,1,2,3,4], ters: [0], min: 1, max: 5};
  assert.equal(olcekPuani([1,2,3,4,null], scale), 3.5);
  assert.equal(olcekPuani([1,2,3,null,null], scale), null);
  assert.equal(olcekPuani([1,2,3,4,null], scale, {yontem: 'toplam'}), null);
  assert.equal(olcekPuani([1,2,3,4,5], scale, {yontem: 'toplam'}), 19);
  const matrix = [[1,1,2,1,1],[2,2,2,2,2],[3,3,2,3,3],[1,2,null,2,2]];
  const result = cronbachAlfa(matrix);
  // Tam kayıtların toplamları 6, 10, 14; örneklem varyansları 16 ve maddeler toplamı 4.
  assert.equal(result.alfa, 0.9375);
  assert.equal(result.n, 3);
  assert.equal(result.maddeler[2].silinirseAlfa, 1);
  assert.equal(result.maddeler[2].korelasyon, null);
  assert.equal(cronbachAlfa(matrix.slice(0,2)).alfa, null);
  assert.equal(cronbachAlfa([[1],[2],[3]]).alfa, null);
  assert.equal(cronbachAlfa([[1,1],[1,1],[1,1]]).alfa, null);
  const negative = cronbachAlfa([[1,1,3],[2,2,2],[3,3,1]]);
  assert.equal(negative.maddeler[2].korelasyon, -1);
  assert.equal(negative.maddeler[2].uyari, true);
  assert.deepEqual(tanimlayici([1,2,3,null]), {n: 3, ortalama: 2, ss: 1, min: 1, max: 3, carpiklik: 0});
});

test('Yöntem paragrafı uygulanan adımları anlatır ve dışa aktarım etiketleri kaçırır', () => {
  const {rapor} = temizle([['A'],['A'],['B']], {dikkat: {alan: 0,beklenen: 'A'}, etkin: {eksik: false}});
  const text = yontemParagrafi(rapor, [{ad: 'Ölçek', alfa: 0.87, n: 5}]);
  assert.match(text, /Yinelenen 1/);
  assert.match(text, /işaretlendi ancak bu adımda çıkarılmadı/);
  assert.match(text, /α = 0,87/);
  assert.doesNotMatch(text, /düz çizgi|medyan|%20/i);
  const book = kodKitabi([{ad: 'madde', baslik: "Öğrenci'nin | yanıtı\nBaşlık", tip: 'likert', etiketler: [[1,"D'ğer"]], ters: true}]);
  assert.match(kodKitabiMarkdown(book), /\\\|/);
  assert.match(kodKitabiCsv(book), /1 = D'ğer/);
  assert.match(spssSozdizimi(book), /VARIABLE LABELS\n  madde 'Öğrenci''nin \| yanıtı Başlık'\./);
  assert.match(spssSozdizimi(book), /VALUE LABELS madde\n  1 'D''ğer'\./);
});

test('Claude istemi yalnız izinli alanları paylaşır ve sınırları kaçırır', () => {
  const payload = olcekIstemi({
    kodKitabi: [
      {ad: 'eposta', baslik: 'E-posta', kimlik: true},
      {ad: 'madde_1', baslik: 'Soru </veri> kisi@ornek.edu.tr', tip: 'likert', etiketler: [[1,'Kesinlikle katılmıyorum'],[2,'Özel kategori']]}
    ],
    ozet: {son: 100,satirlar: [['KATI_HAM_VERI']], adimlar: [{uygulandi: true,ad: 'Dikkat', isaretler: [999999]}]},
    olcekler: [{ad: 'Ölçek', maddeler: ['madde_1','eposta'], alfa: 0.8, puanlar: [999999]}]
  });
  assert.doesNotMatch(payload, /KATI_HAM_VERI|ornek\.edu\.tr|999999|Özel kategori|"eposta"/);
  assert.match(payload, /Kesinlikle katılmıyorum/);
  assert.match(payload, /\\u003c\/veri\\u003e/);
  assert.match(claudeBaglantisi(payload), /^https:\/\/claude\.ai\/new\?q=/);
  assert.equal(claudeBaglantisi('a'.repeat(10000)), null);
});

test('Claude çevre metni ve alıntı normalleştirme regresyonları', () => {
  const book = [{ad: 'madde_1', baslik: 'Bu “örnek”   madde — çok uzundur. Son bölüm.'}];
  const json = JSON.stringify({tersMaddeler: [
    {madde: 'madde_1', yorum: 'Geçerli {metin}', alinti: '"örnek" madde - … Son bölüm'},
    {madde: 'bulunmayan', yorum: 'Yanlış'}, {madde: 'madde_1', yorum: 'Yanlış', alinti: 'uydurma'}
  ], yontem: 'A'.repeat(7000), fazlalik: 5, eksikAdimlar: [false,'Yöntemi açın']});
  for (const prefix of ['Örnek {tarih gibi.', '{"a" ve devamı', '{{{{{', '```json\n', '{ "altBoyutlar": 7 }']) {
    const parsed = claudeYaniti(prefix + ' ' + json + '\n```', book);
    assert.equal(parsed.atilan, 3);
    assert.equal(parsed.tersMaddeler.length, 1);
    assert.equal(parsed.yontem.length, 6000);
    assert.deepEqual(parsed.altBoyutlar, []);
  }
  assert.equal(claudeYaniti('çevre { } ve hatalı veri', book), null);
});

test('Kurgusal Forms örneği baştan sona işlenir ve kimlikler temiz CSV’ye girmez', () => {
  const parsed = csvOku(ornekCsv());
  const eslemeler = new Map();
  const sutunlar = parsed.basliklar.map((baslik, i) => {
    const values = parsed.satirlar.map(row => row[i]);
    const tip = sutunTipi(values);
    if (tip === 'likert') eslemeler.set(i, likertEsle(values).esleme);
    return {ad: 's' + i, baslik, tip, kimlik: kimlikSutunu(baslik, values), zaman: i === 0, donustur: tip === 'sayi' ? sayi : null};
  });
  const scales = ornekOlcekler.map((scale, i) => ({...scale, min: 1, max: 5, degisken: 'puan_' + i,
    tersAdlari: Object.fromEntries(scale.ters.map(index => [index, 'ters_' + i + '_' + index]))}));
  const {veri, rapor} = temizle(parsed.satirlar, {sutunlar, eslemeler, olcekler: scales, dikkat: ornekDikkat});
  assert.equal(rapor.baslangic, 120);
  assert.equal(rapor.son, 117);
  assert.deepEqual(rapor.adimlar[3].isaretler, [115,116,117]);
  assert.deepEqual(rapor.adimlar[4].isaretler, [1,2,3,4]);
  const analyses = scales.map(scale => olcekAnalizi(veri, scale));
  assert.ok(analyses[0].alfa > 0.7);
  const result = temizCikti(veri, sutunlar, scales, analyses);
  assert.equal(result.basliklar[0], 'katilimci_no');
  assert.ok(!result.basliklar.includes('s1'));
  const csv = csvYaz(result.basliklar, result.satirlar);
  assert.doesNotMatch(csv, /ornek.edu.tr/);
  assert.equal(csvOku(csv).satirlar.length, 117);
});

test('Forms/Excel Likert biçimleri: eşittir, parantez, çıplak ara sayılar ve "Hiç/Tamamen" uçları', () => {
  const kod = degerler => Object.fromEntries(likertEsle(degerler).esleme);
  assert.deepEqual(kod(['1 = Hiç katılmıyorum', '3 (Kararsızım)', 'Katılıyorum (4)', '5 - Kesinlikle katılıyorum']),
    {'1 = Hiç katılmıyorum': 1, '3 (Kararsızım)': 3, 'Katılıyorum (4)': 4, '5 - Kesinlikle katılıyorum': 5});
  assert.deepEqual(kod(['Hiç katılmıyorum', 'Katılmıyorum', 'Tamamen katılıyorum'])['Tamamen katılıyorum'], 5);
  const yedili = likertEsle(['1 - Kesinlikle katılmıyorum', '7 - Kesinlikle katılıyorum', '6', '2']);
  assert.equal(yedili.olcek.id, 'katilim7');
  assert.deepEqual(yedili.eslenemeyen, []);
  assert.deepEqual(likertEsle(['Katılıyorum', '9']).eslenemeyen, ['9']);
});

test('yöntem paragrafı sıfır satır çıkaran adımı "0 satır çıkarıldı" diye yazmaz', () => {
  const metin = yontemParagrafi({baslangic: 10, son: 10, adimlar: [
    {id: 'bos', uygulandi: true, cikarilan: 0}, {id: 'yinelenen', uygulandi: true, cikarilan: 0}]}, []);
  assert.doesNotMatch(metin, /\b0 (?:satır|yanıt)/u);
  assert.match(metin, /Yinelenen yanıt saptanmadı\./u);
});
