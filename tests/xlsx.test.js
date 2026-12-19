import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync, crc32} from 'node:zlib';
import {xlsxSatirlari} from '../docs/lib/xlsx.js';
import {tarih} from '../docs/lib/sutun.js';

function zip(entries) {
  const local = [], central = [];
  let offset = 0;
  for (const [path, content, compress, declared, corrupt] of entries) {
    const name = Buffer.from(path), raw = Buffer.from(content);
    const data = corrupt ? Buffer.from([7]) : compress ? deflateRawSync(raw) : raw;
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(compress ? 8 : 0, 8);
    header.writeUInt32LE(crc32(raw), 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(declared ?? raw.length, 22);
    header.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50);
    header.copy(entry, 6, 4);
    entry.writeUInt32LE(offset, 42);
    local.push(header, name, data);
    central.push(entry, name);
    offset += header.length + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(Buffer.concat(central).length, 12);
  end.writeUInt32LE(offset, 16);
  return Uint8Array.from(Buffer.concat([...local, ...central, end])).buffer;
}

function book(rows, date1904 = false) {
  return zip([
    ['xl/workbook.xml', `<workbook><workbookPr date1904="${date1904}"/><sheets>
      <sheet name="Gizli" state="hidden" r:id="a"/><sheet name="Öğrenci &amp; Ders" r:id="b"/>
      <sheet name="Son" r:id="c"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="b" Target="worksheets/forms.xml"/></Relationships>'],
    ['xl/sharedStrings.xml', '<sst><si><r><t>Çağ</t></r><rPh><t>atla</t></rPh><r><t>rı_x000D_&#x130;</t></r></si></sst>'],
    ['xl/styles.xml', `<styleSheet><numFmts><numFmt numFmtId="164" formatCode="dd.mm.yyyy hh:mm"/>
      <numFmt numFmtId="165" formatCode="[Red]0 &quot;days&quot;"/></numFmts>
      <cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/>
      <xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="20"/></cellXfs></styleSheet>`],
    ['xl/worksheets/forms.xml', `<worksheet><sheetData>${rows}</sheetData></worksheet>`, true]
  ]);
}

test('İlk görünür sayfa, zengin metin, hücre boşlukları ve son formül değeri korunur', async () => {
  const result = await xlsxSatirlari(book(`<row/><row r="3"><c t="s"><v>0</v></c>
    <c r="C3" t="inlineStr"><is><t>=a,;&lt;&amp;&#33;</t></is></c><c t="b"><v>1</v></c></row>
    <row r="5"><c t="b"><v>0</v></c><c t="e"><v>#REF!</v></c>
    <c t="str"><f>foo()</f><v>İyi</v></c><c t="n"><f>0.1+0.2</f><v>0.30000000000000004</v></c>
    <c><f>foo()</f></c></row><row><c/></row>`));
  assert.deepEqual(result, {sayfa: 'Öğrenci & Ders', atlananSayfa: 2, satirlar: [
    ['Çağrı\rİ', '', '=a,;<&!', 'TRUE', ''], ['', '', '', '', ''], ['FALSE', '', 'İyi', '0,3', '']
  ]});
});

test('1900 takvimi, özel saat biçimi ve tarih olmayan biçim ayrılır', async () => {
  const {satirlar} = await xlsxSatirlari(book(`<row><c s="1"><v>59</v></c><c s="1"><v>60</v></c>
    <c s="2"><v>61.5</v></c><c s="3"><v>25</v></c><c s="4"><v>0.5</v></c></row>`));
  assert.deepEqual(satirlar[0], ['1900-02-28', '1900-02-28', '1900-03-01 12:00:00', '25', '12:00:00']);
  assert.equal(tarih(satirlar[0][2]), Date.UTC(1900, 2, 1, 12));
  const other = await xlsxSatirlari(book('<row><c s="1"><v>0</v></c></row>', true));
  assert.deepEqual(other.satirlar, [['1904-01-01']]);
});

test('Parola, bozuk dosya, eksik sayfa ve tablo sınırları bildirilir', async () => {
  await assert.rejects(xlsxSatirlari(Uint8Array.of(208, 207, 17, 224).buffer), /Parolalı/);
  await assert.rejects(xlsxSatirlari(zip([['EncryptedPackage', '']])), /Parolalı/);
  await assert.rejects(xlsxSatirlari(new ArrayBuffer(3)), /ZIP/);
  await assert.rejects(xlsxSatirlari(zip([['xl/workbook.xml', '<workbook/>']])), /görünür sayfa/);
  await assert.rejects(xlsxSatirlari(book('<row r="20001"/>')), /20.000 satır/);
  await assert.rejects(xlsxSatirlari(book('<row><c r="SG1"/></row>')), /500 sütun/);
});

test('Bozuk DEFLATE ve yerel başlık reddedilir', async () => {
  await assert.rejects(xlsxSatirlari(zip([['xl/workbook.xml', '', true, 0, true]])), /DEFLATE/);
  const input = zip([['xl/workbook.xml', '']]);
  new DataView(input).setUint16(28, 65535, true);
  await assert.rejects(xlsxSatirlari(input), /ZIP yapısı/);
});

test('Bildirilen boyut küçük olsa da ZIP bombası akışta durdurulur', async () => {
  const input = zip([['xl/workbook.xml', Buffer.alloc(50 * 1024 * 1024 + 1), true, 1]]);
  await assert.rejects(xlsxSatirlari(input), /50 MB/);
});

test('Grafik sekmesi atlanır, mutlak sayfa yolu ve önekli etiketler okunur', async () => {
  const input = zip([
    ['xl/workbook.xml', '<workbook><sheets><sheet name="Grafik" r:id="a"/><sheet name="Veri" r:id="b"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', `<Relationships>
      <Relationship Id="a" Type="type/chartsheet" Target="chartsheets/chart.xml"/>
      <Relationship Id="b" Type="type/worksheet" Target="/xl/worksheets/data.xml"/></Relationships>`],
    ['xl/worksheets/data.xml', '<x:worksheet><x:sheetData><x:row><x:c><x:v>42</x:v></x:c></x:row></x:sheetData></x:worksheet>']
  ]);
  assert.deepEqual(await xlsxSatirlari(input), {sayfa: 'Veri', atlananSayfa: 1, satirlar: [['42']]});
});

test('Ondalıklar Türkçe sayı kuralıyla, saat biçimi tarih eklemeden yazılır', async () => {
  const {numberText} = await import('../docs/lib/xlsx.js');
  assert.deepEqual([1.234, 1e-7, 1e21, -3.5, 12345].map(numberText), ['1,234', '0,0000001', '1000000000000000000000', '-3,5', '12345']);
});

test('Paylaşılan metin tablosunda olmayan referans sessizce boş sayılmaz', async () => {
  await assert.rejects(xlsxSatirlari(book('<row><c t="s"><v>7</v></c></row>')), /paylaşılan metin/);
});
