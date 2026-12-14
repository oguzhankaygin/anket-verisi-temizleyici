import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {csvOku, csvYaz} from '../docs/lib/csv.js';
import {degiskenAdi, kimlikSutunu, sayi, sutunTipi, tarih} from '../docs/lib/sutun.js';
import {likertEsle} from '../docs/lib/likert.js';
import {kategoriOner, temizle} from '../docs/lib/temizle.js';
import {olcekAnalizi} from '../docs/lib/olcek.js';
import {temizCikti} from '../docs/lib/cikti.js';
import {claudeYaniti, olcekIstemi} from '../docs/lib/claude.js';

test('5000 × 60 CSV, sütun analizi, temizlik, ölçekler, CSV üretimi 1,5 sn altında', t => {
  const headers = ['E-posta','Başlangıç zamanı','Bitiş zamanı','Cinsiyet','Dikkat', ...Array.from({length: 55}, (_, i) => 'Madde ' + i)];
  const labels = ['Kesinlikle katılmıyorum','Katılmıyorum','Kararsızım','Katılıyorum','Kesinlikle katılıyorum'];
  const rows = Array.from({length: 5000}, (_, r) => [
    'ogrenci' + r + '@ornek.edu.tr', '2026-12-01 10:00:00', r % 50 ? '2026-12-01 10:05:00' : '2026-12-01 10:00:10',
    r % 10 ? 'K' : 'Kadın', r % 20 ? 'A' : 'B',
    ...Array.from({length: 55}, (_, i) => r % 11 === 0 && i < 15 ? '' : labels[(r + i + (r % 17) * (i % 3)) % 5])
  ]);
  rows[4999] = [...rows[1]];
  const csv = csvYaz(headers, rows);
  const run = input => {
    const {basliklar, satirlar} = csvOku(input);
    const eslemeler = new Map(), kategoriler = new Map();
    const used = new Set(['katilimci_no']);
    const sutunlar = basliklar.map((baslik, i) => {
      const values = satirlar.map(row => row[i]);
      const kimlik = kimlikSutunu(baslik, values), tip = kimlik ? 'kimlik' : sutunTipi(values);
      if (tip === 'likert') eslemeler.set(i, likertEsle(values).esleme);
      const donustur = tip === 'tarih' ? value => {
        const time = tarih(value);
        return time === null ? null : new Date(time).toISOString();
      } : tip === 'sayi' ? sayi : null;
      if (i === 3) kategoriler.set(i, new Map(kategoriOner(values).map(({kaynak, hedef}) => [kaynak, hedef])));
      return {ad: degiskenAdi(baslik, used), baslik, kimlik, tip, zaman: i === 1 || i === 2, donustur};
    });
    const olcekler = Array.from({length: 5}, (_, i) => ({
      maddeler: Array.from({length: 11}, (_, j) => 5 + i * 11 + j), ters: [5 + i * 11],
      tersAdlari: {[5 + i * 11]: 'ters_' + i}, min: 1, max: 5, degisken: 'puan_' + i, ad: 'Ölçek ' + i
    }));
    const {veri, rapor} = temizle(satirlar, {sutunlar, eslemeler, kategoriler, olcekler,
      dikkat: {alan: 4, beklenen: 'A'}, sure: {baslangic: 1, bitis: 2}});
    const analyses = olcekler.map(scale => olcekAnalizi(veri, scale));
    const output = temizCikti(veri, sutunlar, olcekler, analyses);
    return {rapor, csv: csvYaz(output.basliklar, output.satirlar)};
  };
  run(csvYaz(headers, rows.slice(0, 100)));
  const start = performance.now();
  const output = run(csv);
  const ms = performance.now() - start;
  t.diagnostic(`5000 × 60 uçtan uca: ${ms.toFixed(1)} ms`);
  assert.ok(ms < 1500, `${ms} ms`);
  assert.equal(output.rapor.son, 4999);
  assert.ok(output.rapor.adimlar.every(step => step.uygulandi));
  assert.equal(output.rapor.adimlar[1].cikarilan, 1);
  assert.ok(output.csv.startsWith('katilimci_no'));
});

test('100 KB kötü niyetli girdilerde ayrıştırıcılar 200 ms altında', t => {
  const book = [{ad: 'madde_1', baslik: 'Bir örnek madde'}];
  const inputs = ['x'.repeat(100000), '{'.repeat(100000), '-\n'.repeat(50000), ' '.repeat(50000) + '\n'.repeat(49999) + 'x',
    '"'.repeat(100000), '1.000'.repeat(20000), '['.repeat(49997) + '{"a":' + ']'.repeat(49998)];
  const rules = [
    ['CSV', value => csvOku(value)], ['Claude', value => claudeYaniti(value, book)],
    ['Sütun', value => sutunTipi([value])], ['Kategori', value => kategoriOner(value.split('\n'))],
    ['İstem', value => olcekIstemi({kodKitabi: [{ad: 'madde_1', baslik: value}]})]
  ];
  for (const [name, rule] of rules) {
    rule('Isınma\n{"yontem":"Örnek"}');
    let worst = 0;
    for (const value of inputs) {
      const start = performance.now();
      rule(value);
      const ms = performance.now() - start;
      worst = Math.max(worst, ms);
      assert.ok(ms < 200, `${name}: ${ms} ms`);
    }
    t.diagnostic(`${name}: en yavaş ${worst.toFixed(1)} ms`);
  }
});
