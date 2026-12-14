import {normal, bos, tarih} from './sutun.js';

export function kategoriOner(degerler) {
  const groups = new Map();
  for (const value of degerler) {
    if (bos(value)) continue;
    const key = normal(value).normalize('NFC');
    if (!groups.has(key)) groups.set(key, new Map());
    const variants = groups.get(key);
    variants.set(value, (variants.get(value) ?? 0) + 1);
  }
  const candidates = new Map();
  for (const [key, variants] of groups) {
    if (key.length < 2) continue;
    const first = key[0];
    if (!candidates.has(first)) candidates.set(first, []);
    candidates.get(first).push(tercih(variants));
  }
  return [...groups].flatMap(([key, variants]) => {
    const options = candidates.get(key);
    const target = /^\p{L}$/u.test(key) && options?.length === 1 ? options[0] : tercih(variants);
    return [...variants.keys()].filter(value => value !== target).map(kaynak => ({kaynak, hedef: target}));
  });
}

function tercih(variants) {
  const [best] = [...variants].sort(([a, an], [b, bn]) =>
    Number(a !== a.trim()) - Number(b !== b.trim()) ||
    Number(!/^[\p{Lu}]/u.test(a)) - Number(!/^[\p{Lu}]/u.test(b)) || bn - an)[0];
  return best.trim();
}

export const adimAdlari = {
  bos: 'Boş satırlar', yinelenen: 'Yinelenen yanıtlar', kategori: 'Kategori birleştirme',
  eksik: 'Eksik yanıtlar', duz: 'Düz çizgi', dikkat: 'Dikkat kontrolü', hiz: 'Çok hızlı tamamlama'
};

const result = (veri, cikarma = [], isaretler = [], ayrinti = {}) => ({
  veri, rapor: {cikarma, isaretler, ...ayrinti}
});

function ayir(veri, predicate) {
  const kept = [], removed = [];
  for (const row of veri) (predicate(row) ? removed : kept).push(row);
  return result(kept, removed.map(row => row.no));
}

export const bosSatirlar = veri => ayir(veri, row => row.ham.every(bos));

export function yinelenenler(veri, alanlar) {
  const seen = new Set();
  return ayir(veri, row => {
    if (!alanlar.length) return false;
    const key = JSON.stringify(alanlar.map(i => row.ham[i]));
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  });
}

export function kategorileriBirlestir(veri, eslemeler) {
  let hucre = 0;
  const degisen = new Set();
  const updated = veri.map(row => {
    const degerler = row.degerler.slice();
    for (const [index, map] of eslemeler) {
      if (!map.has(row.ham[index]) || map.get(row.ham[index]) === degerler[index]) continue;
      degerler[index] = map.get(row.ham[index]);
      hucre++;
      degisen.add(row.no);
    }
    return {...row, degerler};
  });
  return result(updated, [], [], {hucre, degisen: degisen.size});
}

export function eksikVeri(veri, alanlar, esik = 0.2, cikar = false) {
  const counts = Object.fromEntries(alanlar.map(i => [i, 0]));
  const flagged = [];
  for (const row of veri) {
    let missing = 0;
    for (const i of alanlar) if (bos(row.degerler[i]) || row.gecersiz?.has(i)) {
      counts[i]++;
      missing++;
    }
    if (alanlar.length && missing / alanlar.length > esik) flagged.push(row.no);
  }
  const excluded = new Set(cikar ? flagged : []);
  return result(cikar ? veri.filter(row => !excluded.has(row.no)) : veri,
    cikar ? flagged : [], cikar ? [] : flagged, {sayilar: counts, esik, alanSayisi: alanlar.length});
}

export function duzCizgi(veri, olcekler) {
  const scales = olcekler.filter(scale => scale.maddeler.length >= 5);
  return result(veri, [], veri.filter(row => scales.some(({maddeler}) => {
    const first = row.degerler[maddeler[0]];
    return !bos(first) && maddeler.every(i => !row.gecersiz?.has(i) && row.degerler[i] === first);
  })).map(row => row.no));
}

export function dikkatKontrolu(veri, alan, beklenen) {
  return result(veri, [], veri.filter(row => row.ham[alan] !== beklenen).map(row => row.no));
}

export function hizliTamamlama(veri, baslangic, bitis) {
  const durations = [];
  for (const row of veri) {
    const start = tarih(row.ham[baslangic]), end = tarih(row.ham[bitis]);
    if (start !== null && end !== null && end >= start) durations.push({no: row.no, seconds: (end - start) / 1000});
  }
  const sorted = durations.map(item => item.seconds).sort((a, b) => a - b);
  const medyan = sorted.length ? (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2 : null;
  return result(veri, [], durations.filter(item => item.seconds < medyan / 3).map(item => item.no), {medyan, gecerli: sorted.length});
}

export function temizle(satirlar, ayar = {}) {
  const {
    sutunlar = [], eslemeler = new Map(), kategoriler = new Map(), olcekler = [],
    etkin = {}, esik = 0.2, eksikCikar = false, dikkat, sure
  } = ayar;
  let veri = satirlar.map((ham, i) => ({no: i + 1, ham, degerler: ham}));
  const adimlar = [];
  const run = (id, action, hazir = true) => {
    const once = veri.length;
    const uygulandi = etkin[id] !== false && hazir;
    const output = uygulandi ? action(veri) : result(veri);
    veri = output.veri;
    adimlar.push({id, ad: adimAdlari[id], once, sonra: veri.length, uygulandi, ...output.rapor});
  };
  const indices = sutunlar.length ? sutunlar.map((_, i) => i) : (satirlar[0] ?? []).map((_, i) => i);
  const zaman = i => sutunlar[i]?.zaman || i === sure?.baslangic || i === sure?.bitis;
  const responses = indices.filter(i => !sutunlar[i]?.kimlik && !zaman(i));
  const duplicateFields = indices.filter(i => !zaman(i));
  run('bos', bosSatirlar);
  run('yinelenen', rows => yinelenenler(rows, duplicateFields), duplicateFields.length > 0);
  const conversionCache = sutunlar.map(s => s?.donustur ? new Map() : null);
  veri = veri.map(row => {
    const gecersiz = new Set();
    const degerler = row.ham.map((value, i) => {
      if (bos(value)) return null;
      const sutun = sutunlar[i];
      if (sutun?.tip === 'likert') {
        const code = eslemeler.get(i)?.get(value);
        if (code !== undefined) return code;
        gecersiz.add(i);
      }
      const cache = conversionCache[i];
      if (cache) {
        if (!cache.has(value)) cache.set(value, sutun.donustur(value));
        const converted = cache.get(value);
        if (converted !== null) return converted;
        gecersiz.add(i);
      }
      return value;
    });
    return {...row, degerler, gecersiz};
  });
  run('kategori', rows => kategorileriBirlestir(rows, kategoriler), kategoriler.size > 0);
  run('eksik', rows => eksikVeri(rows, responses, esik, eksikCikar), responses.length > 0);
  run('duz', rows => duzCizgi(rows, olcekler), olcekler.some(o => o.maddeler.length >= 5));
  run('dikkat', rows => dikkatKontrolu(rows, dikkat.alan, dikkat.beklenen), Number.isInteger(dikkat?.alan) && !bos(dikkat.beklenen));
  run('hiz', rows => hizliTamamlama(rows, sure.baslangic, sure.bitis), Number.isInteger(sure?.baslangic) && Number.isInteger(sure?.bitis) && sure.baslangic !== sure.bitis);
  return {veri, rapor: temizlikRaporu(adimlar, satirlar.length)};
}

export function temizlikRaporu(adimlar, baslangic = adimlar[0]?.once ?? 0) {
  return {baslangic, son: adimlar.at(-1)?.sonra ?? baslangic,
    adimlar: adimlar.map(adim => ({...adim, cikarilan: adim.cikarma.length, isaretlenen: adim.isaretler.length}))};
}
