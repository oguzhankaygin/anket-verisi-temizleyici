import {csvYaz} from './csv.js';

const tr = new Intl.NumberFormat('tr-TR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
export const ondalikGoster = value => Number.isFinite(value) ? tr.format(value) : '—';

export function kodKitabi(sutunlar) {
  return sutunlar.map(({ad, baslik, tip, etiketler = [], ters = false, eksik = 'Boş hücre', kimlik = false}) =>
    ({ad, baslik, tip, etiketler, ters, eksik, kimlik}));
}

const fields = ['Değişken adı', 'Özgün soru / açıklama', 'Tip', 'Değer etiketleri', 'Ters puan', 'Eksik değer'];
const bookRows = book => book.map(s => [
  s.ad, s.baslik, s.tip, s.etiketler.map(([code, label]) => code + ' = ' + label).join(' · '),
  s.ters ? 'Evet' : 'Hayır', s.eksik
]);

export const kodKitabiCsv = book => csvYaz(fields, bookRows(book), {bom: true});
export function kodKitabiMarkdown(book) {
  const escape = value => String(value).replace(/[&<>]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'}[ch]))
    .replace(/[\\|`*_[\]]/g, '\\$&').replace(/\r?\n/g, ' ');
  const row = values => '| ' + values.map(escape).join(' | ') + ' |';
  return ['# Kod kitabı', '', row(fields), row(fields.map(() => '---')), ...bookRows(book).map(row)].join('\n');
}

const spsQuote = value => "'" + String(value).replace(/[\r\n\t]+/g, ' ').replaceAll("'", "''") + "'";
export function spssSozdizimi(book) {
  const variable = book.map(item => '  ' + item.ad + ' ' + spsQuote(item.baslik));
  const labels = book.flatMap(item => item.etiketler.length ? [
    'VALUE LABELS ' + item.ad,
    ...item.etiketler.map(([code, label], i) => '  ' + (typeof code === 'number' ? code : spsQuote(code)) + ' ' +
      spsQuote(label) + (i === item.etiketler.length - 1 ? '.' : ''))
  ] : []);
  return [...(variable.length ? ['VARIABLE LABELS', ...variable.slice(0, -1), variable.at(-1) + '.'] : []), ...labels, ''].join('\n');
}

export function yontemParagrafi(rapor, olcekler, {kimlikCikar = false, donusumler = {}} = {}) {
  const sentences = [`Veri hazırlama sürecine ${rapor.baslangic} yanıtla başlandı.`];
  if (donusumler.likert) sentences.push(`Eşlenebilen Likert yanıtları ${donusumler.likert} sütunda sayısal puanlara dönüştürüldü.`);
  if (donusumler.sayi) sentences.push(`${donusumler.sayi} sütundaki sayısal değerlerin yazımı standartlaştırıldı.`);
  if (donusumler.tarih) sentences.push(`${donusumler.tarih} sütundaki tarihler ISO 8601 biçimine dönüştürüldü.`);
  for (const step of rapor.adimlar.filter(adim => adim.uygulandi)) {
    switch (step.id) {
      case 'bos':
        if (step.cikarilan) sentences.push(`Tamamen boş ${step.cikarilan} satır çıkarıldı.`);
        break;
      case 'yinelenen':
        sentences.push(step.cikarilan ? `Yinelenen ${step.cikarilan} yanıt çıkarıldı ve her tekrar grubunun ilk kaydı korundu.`
          : 'Yinelenen yanıt saptanmadı.');
        break;
      case 'kategori':
        if (step.hucre) sentences.push(`Onaylanan kategori eşlemeleriyle ${step.degisen} kayıttaki ${step.hucre} hücre birleştirildi.`);
        break;
      case 'eksik': {
        const limit = new Intl.NumberFormat('tr-TR', {style: 'percent', maximumFractionDigits: 2}).format(step.esik);
        const checked = `Yanıt alanlarının ${limit} eşiğini aşan oranda eksik olduğu`;
        if (step.cikarilan) sentences.push(`${checked} ${step.cikarilan} kayıt analiz dışı bırakıldı.`);
        else if (step.isaretlenen) sentences.push(`${checked} ${step.isaretlenen} kayıt işaretlendi ancak bu adımda çıkarılmadı.`);
        else sentences.push(`Eksik veri oranı ${limit} eşiğine göre incelendi ve eşiği aşan kayıt saptanmadı.`);
        break;
      }
      case 'duz':
      case 'dikkat':
      case 'hiz': {
        const description = {
          duz: 'bir ölçekte en az beş maddenin tamamına aynı yanıt verme',
          dikkat: 'dikkat kontrolünde beklenen yanıtı vermeme',
          hiz: 'geçerli tamamlama sürelerinin medyanının üçte birinden kısa sürede tamamlama'
        }[step.id];
        if (step.id === 'hiz' && !step.gecerli) break;
        sentences.push(step.isaretlenen
          ? `${step.isaretlenen} kayıt ${description} nedeniyle işaretlendi ancak bu adımda çıkarılmadı.`
          : `Kayıtlar ${description} açısından incelendi ve bu ölçütü karşılayan kayıt saptanmadı.`);
        break;
      }
    }
  }
  if (kimlikCikar) sentences.push('Temiz veri dosyasından seçili kimlik sütunları çıkarıldı ve katılımcılara sıra numarası verildi.');
  sentences.push(`Temizlik sonunda ${rapor.son} kayıt kaldı.`);
  for (const scale of olcekler) {
    const {ad, alfa, n, ters, yontem, enAzOran = 0.8} = scale;
    if (ters?.length) sentences.push(`“${ad}” için ${ters.length} madde ters puanlandı.`);
    if (scale.istatistik?.n) {
      const threshold = new Intl.NumberFormat('tr-TR', {style: 'percent', maximumFractionDigits: 2}).format(enAzOran);
      sentences.push(yontem === 'toplam' ? `“${ad}” puanı, tüm maddeler yanıtlandığında madde puanlarının toplamıyla hesaplandı.`
        : `“${ad}” puanı, maddelerin en az ${threshold} kadarı yanıtlandığında mevcut madde puanlarının ortalamasıyla hesaplandı.`);
    }
    if (Number.isFinite(alfa)) sentences.push(`“${ad}” için Cronbach alfa iç tutarlılık katsayısı tam yanıt veren ${n} kayıt üzerinden α = ${ondalikGoster(alfa)} olarak hesaplandı.`);
  }
  return sentences.join(' ');
}

export function temizCikti(veri, sutunlar, olcekler, analizler, {kimlikCikar = true} = {}) {
  const kept = sutunlar.map((s, i) => ({...s, i})).filter(s => !kimlikCikar || !s.kimlik);
  const book = kept.map(s => ({...s, ters: false}));
  if (kimlikCikar) book.unshift({ad: 'katilimci_no', baslik: 'Katılımcı sıra numarası', tip: 'sayi'});
  const transforms = olcekler.flatMap((scale, scaleIndex) => scale.ters.flatMap(i => {
    const source = kept.find(s => s.i === i);
    if (!source) return [];
    const ad = scale.tersAdlari[i];
    const bounds = scale.araliklar?.[i] ?? scale;
    const etiketler = (source.etiketler ?? []).map(([code, label]) => [bounds.min + bounds.max - code, label]).sort(([a], [b]) => a - b);
    book.push({ad, baslik: source.baslik, tip: source.tip, ters: true, etiketler});
    return [{i, scaleIndex}];
  }));
  for (const scale of olcekler) book.push({ad: scale.degisken, baslik: scale.ad + ' ölçek puanı', tip: 'sayi'});
  const satirlar = veri.map((row, r) => [
    ...(kimlikCikar ? [r + 1] : []),
    ...kept.map(s => row.gecersiz?.has(s.i) ? null : row.degerler[s.i]),
    ...transforms.map(({i, scaleIndex}) => {
      const scale = olcekler[scaleIndex];
      const value = row.degerler[i];
      const {min, max} = scale.araliklar?.[i] ?? scale;
      return Number.isFinite(value) && value >= min && value <= max ? min + max - value : null;
    }),
    ...analizler.map(analysis => analysis.puanlar[r])
  ]);
  return {basliklar: book.map(s => s.ad), satirlar, kitap: kodKitabi(book)};
}

export function paylasimMetni(value, limit = 600) {
  return String(value ?? '').split(/\s+/).map(word => word.includes('@') ? '[çıkarıldı]' : word).join(' ').slice(0, limit);
}
