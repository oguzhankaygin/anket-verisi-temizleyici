import {csvYaz} from './csv.js';
import {likertSozlukleri} from './likert.js';

const questions = [
  'Ders çalışırken kendimi motive edebilirim.', 'Zor konuları öğrenmek hoşuma gider.',
  'Öğrenmek için kendime hedef koyarım.', 'Yeni bir konuyu öğrenmek bana sıkıcı gelir.',
  'Bir konuyu anladığımda çalışmaya devam etmek isterim.', 'Çalışma saatlerimi önceden planlarım.',
  'Çalışırken dikkatimi kolayca toplarım.', 'Çalışma planımı sık sık yarıda bırakırım.',
  'Düzenli aralıklarla öğrendiklerimi tekrar ederim.', 'Çalışma hedeflerime ne kadar yaklaştığımı izlerim.'
];

export const ornekOlcekler = [
  {ad: 'Çalışma Motivasyonu', maddeler: [5,6,7,8,9,10,11,12,13,14], ters: [8,12]},
  {ad: 'İçsel motivasyon', maddeler: [5,6,7,8,9], ters: [8]},
  {ad: 'Çalışma düzeni', maddeler: [10,11,12,13,14], ters: [12]}
];
export const ornekDikkat = {alan: 15, beklenen: 'Katılıyorum'};

export function ornekCsv() {
  const basliklar = ['Zaman damgası','E-posta adresi','Cinsiyet','Yaş','Bölüm',
    ...questions.map((question, i) => question + ' [Madde ' + (i + 1) + ']'),
    "Bu maddede 'Katılıyorum' seçeneğini işaretleyiniz", 'Haftalık çalışma saati', 'Sınıf düzeyi'];
  const labels = likertSozlukleri[0].etiketler;
  const rows = Array.from({length: 117}, (_, i) => {
    const responses = questions.map((_, j) => {
      let code = i < 4 ? 3 : Math.max(1, Math.min(5, (i % 5) + 1 + ((i * (j + 3) + j) % 3) - 1));
      if (i >= 4 && (j === 3 || j === 7)) code = 6 - code;
      return labels[code - 1];
    });
    if (i >= 4) for (const start of [0, 5]) {
      if (responses.slice(start, start + 5).every(value => value === responses[start])) {
        responses[start] = responses[start] === labels[1] ? labels[0] : labels[1];
      }
    }
    const age = i % 19 === 0 ? '20 yaşında' : i % 23 === 0 ? 'yirmi' : String(18 + i % 9);
    const output = [
      new Date(Date.UTC(2026, 8, 14, 9, i)).toISOString().slice(0, 19) + 'Z',
      'ogrenci' + (i + 1) + '@ornek.edu.tr', ['Kadın','kadın','Kadın ','K','Erkek','erkek'][i % 6],
      age, ['Psikoloji','İşletme','Sosyoloji','Mühendislik'][i % 4], ...responses,
      i % 17 === 0 ? 'Kararsızım' : 'Katılıyorum', (3 + i % 15) + ',5', (1 + i % 4) + '. sınıf'
    ];
    if (i >= 114) for (let j = 5; j < 9; j++) output[j] = '';
    return output;
  });
  for (const i of [12, 23, 36]) rows.push(['14.09.2026 18:00:00', ...rows[i].slice(1)]);
  return csvYaz(basliklar, rows, {bom: true});
}
