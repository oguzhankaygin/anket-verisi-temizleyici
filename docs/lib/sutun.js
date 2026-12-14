import {likertEsle} from './likert.js';

export const normal = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr');
export const ascii = value => normal(value).replaceAll('ı', 'i').normalize('NFD').replace(/\p{M}/gu, '');
export const bos = value => value == null || (typeof value === 'string' && !value.trim());

export function sayi(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const str = String(value ?? '').trim();
  if (!/^[+-]?\d+(?:[.,]\d+)*$/.test(str)) return null;
  let clean = str;
  if (/^[+-]?[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(str)) clean = str.replaceAll('.', '');
  const num = Number(clean.replace(',', '.'));
  return Number.isFinite(num) ? num : null;
}

export function tarih(value) {
  const str = String(value ?? '').trim();
  const local = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?: ?([AP]M))?)?$/i.exec(str);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?)?$/.exec(str);
  if (!local && !iso) return null;
  const us = local && (local[7] || +local[2] > 12);
  const [, y, m, d, hour = 0, min = 0, s = 0, fraction = '', zone] = iso ??
    [null, local[3], local[us ? 1 : 2], local[us ? 2 : 1], ...local.slice(4, 7)];
  let h = +hour;
  if (local?.[7]) {
    if (h < 1 || h > 12) return null;
    h = h % 12 + (local[7].toUpperCase() === 'PM' ? 12 : 0);
  }
  if (h > 23 || +min > 59 || +s > 59) return null;
  const date = new Date(0);
  date.setUTCFullYear(+y, +m - 1, +d);
  date.setUTCHours(h, +min, +s, +fraction.padEnd(3, '0'));
  if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +m - 1 || date.getUTCDate() !== +d) return null;
  if (!zone || zone === 'Z') return +date;
  const hours = +zone.slice(1, 3), minutes = +zone.slice(4);
  if (hours > 23 || minutes > 59) return null;
  return +date - (zone[0] === '+' ? 1 : -1) * (hours * 60 + minutes) * 60000;
}

export const eposta = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

export function kimlikSutunu(baslik, degerler) {
  if (eposta.test(String(baslik).trim())) return true;
  const name = ascii(baslik).replace(/[^a-z0-9]+/g, ' ').trim();
  if (/^(?:zaman damgasi|timestamp|baslangic zamani|bitis zamani|start time|completion time)$/.test(name)) return false;
  if (/^(?:e posta|eposta|e mail|email|e posta adresi|e posta adresiniz|eposta adresi|e mail adresi|email address|ad|adiniz|isim|isminiz|soyad|soyadiniz|adi soyadi|adi ve soyadi|katilimci adi|ad soyad|ad ve soyad|adiniz soyadiniz|adiniz ve soyadiniz|tam ad|name|full name|first name|last name|(?:cep )?telefon(?:unuz| numarasi| numaraniz| no)?|phone(?: number)?|(?:ogrenci|student) (?:no|numarasi|numaraniz|number|id)|ip(?: adresi| address)?)$/.test(name)) return true;
  const sample = degerler.filter(v => !bos(v));
  if (!sample.length) return false;
  return sample.filter(value => {
    const v = String(value).trim();
    return v.includes('@') && eposta.test(v) || v.includes('.') && /^(?:\d{1,3}\.){3}\d{1,3}$/.test(v) && v.split('.').every(part => +part <= 255)
      || /[0-9]$/.test(v) && /^(?:\+90|0)?[ (.-]*5\d{2}[ ) .-]*\d{3}[ .-]*\d{2}[ .-]*\d{2}$/.test(v);
  }).length / sample.length >= 0.8;
}

export function sutunTipi(degerler) {
  const values = degerler.filter(v => !bos(v));
  if (!values.length) return 'metin';
  if (kimlikSutunu('', values)) return 'kimlik';
  const unique = [...new Set(values)];
  if (unique.every(v => tarih(v) !== null)) return 'tarih';
  const mapping = likertEsle(unique);
  if (mapping.esleme.size && mapping.eslenemeyen.length < unique.length / 2) return 'likert';
  if (values.filter(v => sayi(v) !== null).length / values.length >= 0.8) return 'sayi';
  return unique.length <= 20 && unique.every(v => String(v).length <= 80) ? 'kategori' : 'metin';
}

export function degiskenAdi(baslik, kullanilan = new Set()) {
  const source = ascii(baslik);
  const item = /\[\s*madde\s+(\d+)\s*\]/.exec(source);
  const words = source.match(/[a-z0-9]+/g) ?? [];
  const meaningful = words.filter(w => !['bir','ve','ile','icin','bu','ne','kadar','soru'].includes(w));
  let base = item ? 'madde_' + item[1] : meaningful.slice(0, 4).join('_') || 'degisken';
  if (!/^[a-z]/.test(base)) base = 'v_' + base;
  base = base.slice(0, 54).replace(/_+$/, '');
  let name = base;
  for (let i = 2; kullanilan.has(name) || /^(?:all|and|by|eq|ge|gt|le|lt|ne|not|or|to|with)$/.test(name); i++) name = base + '_' + i;
  kullanilan.add(name);
  return name;
}
