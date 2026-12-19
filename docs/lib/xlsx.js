const MB = 1024 * 1024;
const encrypted = "Parolalı veya eski .xls dosyası; Excel'de .xlsx ya da CSV olarak kaydedin";
const tooLarge = 'Excel dosyasının açılmış boyutu sınırı aşıyor (girdi başına 50 MB, toplam 100 MB).';
const invalid = 'Excel dosyasının ZIP yapısı bozuk.';
const decoder = new TextDecoder();

async function inflate(data, limit) {
  let reader;
  try {
    reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  } catch {
    throw new Error('Tarayıcı Excel sıkıştırmasını desteklemiyor. Güncel bir tarayıcı kullanın.');
  }
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read().catch(() => {
      throw new Error('Excel dosyasındaki sıkıştırılmış veri bozuk (DEFLATE).');
    });
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw new Error(tooLarge);
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

function zip(buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  const u16 = i => view.getUint16(i, true);
  const u32 = i => view.getUint32(i, true);
  if (bytes.length >= 4 && u32(0) === 0xe011cfd0) throw new Error(encrypted);
  let end = bytes.length - 22;
  const start = Math.max(0, end - 65535);
  while (end >= start && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  if (end < start) throw new Error('Dosya geçerli bir ZIP (.xlsx) değil.');
  const directory = u32(end + 16), count = u16(end + 10);
  if (directory + u32(end + 12) !== end) throw new Error(invalid);
  const entries = new Map();
  let offset = directory;
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || u32(offset) !== 0x02014b50) throw new Error(invalid);
    const nameEnd = offset + 46 + u16(offset + 28);
    const next = nameEnd + u16(offset + 30) + u16(offset + 32);
    if (next > end) throw new Error(invalid);
    const name = decoder.decode(bytes.subarray(offset + 46, nameEnd));
    if (name === 'EncryptedPackage' || u16(offset + 8) & 1) throw new Error(encrypted);
    entries.set(name, offset);
    offset = next;
  }
  let remaining = 100 * MB;
  return async (name, optional = false) => {
    const pos = entries.get(name);
    if (pos === undefined) {
      if (optional) return '';
      throw new Error('Excel çalışma kitabı veya sayfası bulunamadı.');
    }
    const local = u32(pos + 42), method = u16(pos + 10);
    const size = u32(pos + 24), limit = Math.min(remaining, 50 * MB);
    if (size > limit) throw new Error(tooLarge);
    if (local + 30 > directory || u32(local) !== 0x04034b50 || u16(local + 8) !== method) throw new Error(invalid);
    if (u16(local + 6) & 1) throw new Error(encrypted);
    const from = local + 30 + u16(local + 26) + u16(local + 28);
    const to = from + u32(pos + 20);
    if (to > directory || decoder.decode(bytes.subarray(local + 30, local + 30 + u16(local + 26))) !== name) throw new Error(invalid);
    if (method !== 0 && method !== 8) throw new Error('Excel dosyasının sıkıştırma yöntemi desteklenmiyor.');
    const data = bytes.subarray(from, to);
    const result = method === 8 ? await inflate(data, limit) : data;
    if (result.length !== size) throw new Error(invalid);
    remaining -= size;
    return decoder.decode(result);
  };
}

const entities = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"};
function decode(text) {
  return text.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);/g, (_, key) => {
    if (key in entities) return entities[key];
    const code = key.startsWith('#x') ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : '�';
  }).replace(/_x([\da-f]{4})_/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

// Yalnızca gereken OOXML etiketlerini işle, büyük sayfalar için DOM oluşturma.
function* tags(xml) {
  const stack = [];
  const error = new Error('Excel dosyasındaki XML yapısı bozuk.');
  const token = /<!--[^]*?-->|<\?[^]*?\?>|<\/?(?:[\w.-]+:)?([\w.-]+)((?:"[^"]*"|'[^']*'|[^<>"'])*)>|[^<]+/gy;
  let index = 0;
  while (index < xml.length) {
    const match = token.exec(xml);
    if (!match) throw error;
    index = token.lastIndex;
    const [raw, name, attrs] = match;
    if (!name) {
      if (raw[0] !== '<' && ['t', 'v'].includes(stack.at(-1))) yield {text: decode(raw)};
      continue;
    }
    if (raw.startsWith('</')) {
      if (stack.pop() !== name) throw error;
      yield {end: name};
      continue;
    }
    const attr = Object.create(null);
    for (const [, key, , value] of attrs.matchAll(/([\w:.-]+)\s*=\s*(["'])(.*?)\2/gs)) attr[key] = decode(value);
    yield {name, attr, parent: stack.at(-1)};
    if (attrs.endsWith('/')) yield {end: name};
    else stack.push(name);
  }
  if (stack.length) throw error;
}

function dateStyles(xml) {
  const formats = new Map(), styles = [];
  for (const {name, attr, parent} of tags(xml)) {
    if (name === 'numFmt') {
      const code = (attr.formatCode ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
      if (/[yd]/i.test(code)) formats.set(+attr.numFmtId, 'date');
      else if (/[hs]/i.test(code)) formats.set(+attr.numFmtId, 'time');
    }
    if (name === 'xf' && parent === 'cellXfs') {
      const id = +attr.numFmtId;
      styles.push((id >= 14 && id <= 17) || id === 22 ? 'date'
        : (id >= 18 && id <= 21) || (id >= 45 && id <= 47) ? 'time' : formats.get(id) ?? false);
    }
  }
  return styles;
}

function dateText(value, date1904, kind) {
  // Excel'in gerçekte olmayan 29 Şubat 1900 günü (60) için 28 Şubat kullanılır.
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, value >= 60 ? 30 : 31);
  const date = new Date(epoch + Math.round(value * 86400) * 1000);
  if (!Number.isFinite(+date)) return '';
  // Yalnızca saat içeren hücreye (ör. 0,5 → 12:00) sahte tarih ekleme.
  if (kind === 'time' && value >= 0 && value < 1) return date.toISOString().slice(11, 19);
  return date.toISOString().slice(0, 19).replace('T', ' ').replace(/ 00:00:00$/, '');
}

// Uygulamanın Türkçe sayı kuralıyla tutarlı: ondalık ayırıcı virgül, binlik ayırıcı ve üslü gösterim yok
// ("1.234" bin iki yüz otuz dört okunacağı için 1,234 yazılır).
export function numberText(number) {
  const text = Number(number.toPrecision(15)).toLocaleString('en-US', {useGrouping: false, maximumSignificantDigits: 15});
  return text.replace('.', ',');
}

function cellText(cell, value, shared, styles, date1904) {
  if (cell.t === 'e' || value === '') return '';
  if (cell.t === 's') {
    if (!Object.hasOwn(shared, +value)) throw new Error('Excel dosyasındaki paylaşılan metin tablosu eksik veya bozuk.');
    return shared[+value];
  }
  if (cell.t === 'b') return /^(1|true)$/i.test(value) ? 'TRUE' : 'FALSE';
  if (cell.t && cell.t !== 'n') return value;
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  const kind = styles[+(cell.s ?? 0)];
  return kind ? dateText(number, date1904, kind) : numberText(number);
}

function sharedStrings(xml) {
  const strings = [];
  let value = '', phonetic = false;
  for (const {name, end, text} of tags(xml)) {
    if (name === 'rPh') phonetic = true;
    if (end === 'rPh') phonetic = false;
    if (text && !phonetic) value += text;
    if (end === 'si') {
      strings.push(value);
      value = '';
    }
  }
  return strings;
}

function rowsFrom(xml, shared, styles, date1904) {
  const rows = [];
  let row, cell, value, column, width = 0, phonetic = false, characters = 0;
  let rowNumber = 0;
  for (const {name, attr, end, text, parent} of tags(xml)) {
    if (name === 'row' && parent === 'sheetData') {
      rowNumber = attr.r ? Number(attr.r) : rowNumber + 1;
      if (!Number.isInteger(rowNumber) || rowNumber <= rows.length || rowNumber > 20000) {
        throw new Error('Satır numarası geçersiz veya 20.000 satır sınırı aşıldı.');
      }
      while (rows.length < rowNumber - 1) rows.push([]);
      row = [];
      rows.push(row);
      column = 0;
    }
    if (!row) continue;
    if (end === 'row') { row = null; continue; }
    if (name === 'c') {
      cell = attr;
      value = '';
      if (cell.r) {
        const ref = /^([A-Z]+)\d+$/i.exec(cell.r);
        if (!ref) throw new Error('Excel hücre adresi geçersiz.');
        column = 0;
        for (const ch of ref[1].toUpperCase()) column = column * 26 + ch.charCodeAt(0) - 64;
        column--;
      }
      if (column >= 500) throw new Error('500 sütun sınırı aşıldı.');
    }
    if (name === 'rPh') phonetic = true;
    if (end === 'rPh') phonetic = false;
    if (cell && text && !phonetic) value += text;
    if (end === 'c' && cell) {
      const result = cellText(cell, value, shared, styles, date1904);
      characters += result.length;
      if (characters > 50 * MB) throw new Error('Sayfadaki toplam metin 50 milyon karakteri aşıyor.');
      row[column++] = result;
      cell = null;
    }
  }
  const nonempty = record => record.some(v => v.trim());
  while (rows.length && !nonempty(rows.at(-1))) rows.pop();
  if (!rows.length) return [];
  const data = rows.slice(rows.findIndex(nonempty));
  for (const record of data) width = Math.max(width, record.length);
  return data.map(record => Array.from({length: width}, (_, i) => record[i] ?? ''));
}

export async function xlsxSatirlari(arrayBuffer) {
  const read = zip(arrayBuffer);
  let date1904 = false, count = 0;
  const visible = [];
  for (const {name, attr} of tags(await read('xl/workbook.xml'))) {
    if (name === 'workbookPr') date1904 = /^(1|true)$/i.test(attr.date1904);
    if (name === 'sheet') {
      count++;
      if (!attr.state || attr.state === 'visible') visible.push(attr);
    }
  }
  if (!visible.length) throw new Error('Excel dosyasında görünür sayfa bulunamadı.');
  const paths = new Map();
  for (const {name, attr} of tags(await read('xl/_rels/workbook.xml.rels'))) {
    if (name !== 'Relationship' || !attr.Id || !attr.Target || attr.TargetMode === 'External') continue;
    if (attr.Type && !attr.Type.endsWith('/worksheet')) continue;
    const base = 'https://xlsx.invalid/xl/workbook.xml';
    let url;
    try { url = new URL(attr.Target, base); } catch { continue; }
    if (url.origin === 'https://xlsx.invalid') paths.set(attr.Id, url.pathname.slice(1));
  }
  const sheet = visible.find(item => paths.has(item['r:id']));
  if (!sheet) throw new Error('Görünür Excel çalışma sayfası bulunamadı.');
  const path = paths.get(sheet['r:id']);
  const styles = dateStyles(await read('xl/styles.xml', true));
  const shared = sharedStrings(await read('xl/sharedStrings.xml', true));
  const satirlar = rowsFrom(await read(path), shared, styles, date1904);
  return {satirlar, sayfa: sheet.name, atlananSayfa: count - 1};
}
