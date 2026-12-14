const delimiters = [',', ';', '\t'];

export function csvOku(metin) {
  const source = metin.replace(/^\uFEFF/, '');
  const counts = [0, 0, 0];
  let quoted = false, content = false;
  for (const ch of source) {
    if (ch === '"') {
      quoted = !quoted;
      content = true;
    }
    if (quoted) continue;
    if (ch === '\r' || ch === '\n') {
      if (content) break;
      continue;
    }
    const index = delimiters.indexOf(ch);
    if (index >= 0) counts[index]++;
    if (index >= 0 || ch.trim()) content = true;
  }
  const ayirici = delimiters[counts.indexOf(Math.max(...counts))];
  const records = [];
  let row = [], fieldStart = 0, chunkStart = 0, prefix = '', malformed = 0;
  quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch !== '"') continue;
      if (source[i + 1] === '"') i++;
      else {
        prefix = source.slice(chunkStart, i).replaceAll('""', '"');
        chunkStart = i + 1;
        quoted = false;
      }
    } else if (ch === '"' && i === fieldStart) {
      chunkStart = i + 1;
      quoted = true;
    } else if (ch === ayirici || ch === '\r' || ch === '\n') {
      row.push(prefix + source.slice(chunkStart, i));
      prefix = '';
      if (ch !== ayirici) {
        records.push(row);
        row = [];
        if (ch === '\r' && source[i + 1] === '\n') i++;
      }
      fieldStart = chunkStart = i + 1;
    }
  }
  if (row.length || fieldStart < source.length) {
    const tail = source.slice(chunkStart);
    row.push(prefix + (quoted ? tail.replaceAll('""', '"') : tail));
    records.push(row);
  }
  if (quoted) malformed++;
  const header = records.findIndex(record => record.length !== 1 || record[0].trim());
  const basliklar = (records[header] ?? []).map(v => v.trim());
  let eksik = 0, fazla = 0;
  const satirlar = (header < 0 ? [] : records.slice(header + 1)).map(record => {
    if (record.length < basliklar.length) eksik++;
    if (record.length > basliklar.length) fazla++;
    return Array.from({length: basliklar.length}, (_, i) => record[i] ?? '');
  });
  return {basliklar, satirlar, ayirici, rapor: {eksik, fazla, tirnak: malformed}};
}

export function csvYaz(basliklar, satirlar, {ayirici = ',', ondalik = '.', bom = false} = {}) {
  const cell = value => {
    let str = String(value ?? '');
    if (typeof value === 'number') str = str.replace('.', ondalik);
    else if (/^[\s\uFEFF]*[=+@-]/.test(str) && !/^[+-]?\d+(?:[.,]\d+)?$/.test(str.trim())) str = "'" + str;
    return str.includes(ayirici) || /["\r\n]/.test(str) ? '"' + str.replaceAll('"', '""') + '"' : str;
  };
  return (bom ? '\uFEFF' : '') + [basliklar, ...satirlar].map(row => row.map(cell).join(ayirici)).join('\r\n');
}
