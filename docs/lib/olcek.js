import {tersPuanla} from './likert.js';

export function maddePuani(deger, index, olcek) {
  if (!Number.isFinite(deger)) return null;
  const {min = 1, max = 5} = olcek.araliklar?.[index] ?? olcek;
  if (deger < min || deger > max) return null;
  return olcek.ters?.includes(index) ? tersPuanla(deger, min, max) : deger;
}

export function olcekPuani(satir, olcek, {yontem = 'ortalama', enAzOran = 0.8} = {}) {
  let count = 0, sum = 0;
  for (const index of olcek.maddeler) {
    const score = maddePuani(satir[index], index, olcek);
    if (score === null) continue;
    count++;
    sum += score;
  }
  if (!count || count / olcek.maddeler.length < enAzOran) return null;
  return yontem === 'toplam' ? (count === olcek.maddeler.length ? sum : null) : sum / count;
}

function completeRows(matris, k) {
  return matris.filter(row => row.length === k && row.every(Number.isFinite));
}

function moments(values) {
  let n = 0, mean = 0, m2 = 0, m3 = 0, min = Infinity, max = -Infinity;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    const delta = value - mean;
    const step = delta / ++n;
    const term = delta * step * (n - 1);
    m3 += term * step * (n - 2) - 3 * step * m2;
    m2 += term;
    mean += step;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return {n, mean, m2, m3, min, max};
}

export function tanimlayici(values) {
  const {n, mean, m2, m3, min, max} = moments(values);
  return {n, ortalama: n ? mean : null, ss: n > 1 ? Math.sqrt(m2 / (n - 1)) : null,
    min: n ? min : null, max: n ? max : null,
    carpiklik: n > 2 && m2 > 0 ? n * Math.sqrt(n - 1) / (n - 2) * m3 / m2 ** 1.5 : null};
}

function alpha(k, itemVariance, totalVariance) {
  return k >= 2 && totalVariance > 0 ? k / (k - 1) * (1 - itemVariance / totalVariance) : null;
}

export function cronbachAlfa(matris, k = matris[0]?.length ?? 0) {
  const rows = completeRows(matris, k);
  const n = rows.length;
  const unavailable = neden => ({alfa: null, neden, n, maddeler: []});
  if (k < 2) return unavailable('En az iki madde gerekli.');
  if (n < 3) return unavailable('En az üç tam yanıt gerekli.');
  const totals = rows.map(row => row.reduce((a, b) => a + b, 0));
  const totalM2 = moments(totals).m2;
  const itemStats = Array.from({length: k}, (_, i) => moments(rows.map(row => row[i])));
  const itemM2 = itemStats.reduce((sum, item) => sum + item.m2, 0);
  const value = alpha(k, itemM2, totalM2);
  const maddeler = itemStats.map((item, i) => {
    const rest = totals.map((total, r) => total - rows[r][i]);
    const other = moments(rest);
    const cross = rest.reduce((sum, v, r) => sum + (v - other.mean) * (rows[r][i] - item.mean), 0);
    const correlation = item.m2 > 0 && other.m2 > 0 ? Math.max(-1, Math.min(1, cross / Math.sqrt(item.m2 * other.m2))) : null;
    return {indeks: i, silinirseAlfa: alpha(k - 1, itemM2 - item.m2, other.m2),
      korelasyon: correlation, uyari: correlation !== null && correlation < 0};
  });
  return {alfa: value, n, neden: value === null ? 'Toplam puanın varyansı sıfır.' : null, maddeler};
}

export function olcekAnalizi(veri, olcek) {
  const matris = veri.map(row => olcek.maddeler.map(i => maddePuani(row.degerler[i], i, olcek)));
  const puanlar = veri.map(row => olcekPuani(row.degerler, olcek, olcek));
  return {...cronbachAlfa(matris, olcek.maddeler.length), puanlar, istatistik: tanimlayici(puanlar),
    maddeIstatistikleri: olcek.maddeler.map((_, i) => tanimlayici(matris.map(row => row[i])))};
}
