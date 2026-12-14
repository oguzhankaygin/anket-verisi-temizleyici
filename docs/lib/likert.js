const participation = ['Kesinlikle katılmıyorum','Katılmıyorum','Kararsızım','Katılıyorum','Kesinlikle katılıyorum'];
const participationEn = ['Strongly disagree','Disagree','Neither agree nor disagree','Agree','Strongly agree'];
const frequency = ['Hiçbir zaman','Nadiren','Bazen','Sık sık','Her zaman'];
const satisfaction = ['Hiç memnun değilim','Memnun değilim','Ne memnunum ne memnun değilim','Memnunum','Çok memnunum'];
const neutral = ['Ne katılıyorum ne katılmıyorum','Ne katılmıyorum ne katılıyorum','Neutral','Undecided'];
// Forms ve Excel çıktılarında "1 - …", "1 = …", "3 (Kararsızım)", "Kararsızım (3)" biçimleri görülür.
const normalize = v => String(v).trim().toLocaleLowerCase('tr')
  .replace(/^\d+\s*\((.+)\)$/u, '$1').replace(/^(.+?)\s*\(\d+\)$/u, '$1')
  .replace(/^\d+\s*[-–—.):=]\s*/, '').replace(/\s+/g, ' ').replaceAll('ı', 'i');
const tamYuzde = ['Hiç katılmıyorum', 'Tamamen katılıyorum'];
const seven = list => [list[0], list[1], 'Biraz katılmıyorum', list[2], 'Biraz katılıyorum', list[3], list[4]];

export const likertSozlukleri = [
  {id: 'katilim5', ad: '5’li katılım', etiketler: participation, aliases: [participationEn, [null,null,neutral], [tamYuzde[0],null,null,null,tamYuzde[1]]]},
  {id: 'katilim7', ad: '7’li katılım', etiketler: seven(participation), aliases: [seven(participationEn), [null,null,['Slightly disagree','Somewhat disagree','Kısmen katılmıyorum'],neutral,['Slightly agree','Somewhat agree','Kısmen katılıyorum']], [tamYuzde[0],null,null,null,null,null,tamYuzde[1]]]},
  {id: 'siklik5', ad: '5’li sıklık', etiketler: frequency, aliases: [['Never','Rarely','Sometimes','Often','Always'], ['Hiç',null,null,'Genellikle']]},
  {id: 'memnuniyet5', ad: '5’li memnuniyet', etiketler: satisfaction, aliases: [['Very dissatisfied','Dissatisfied','Neither satisfied nor dissatisfied','Satisfied','Very satisfied'], ['Çok memnun değilim',null,['Kararsızım','Neutral'],null,'Kesinlikle memnunum']]}
];

const dictionaries = likertSozlukleri.map(scale => {
  const map = new Map();
  for (const list of [scale.etiketler, ...scale.aliases]) list.forEach((label, i) => {
    if (label) for (const alias of [label].flat()) map.set(normalize(alias), i + 1);
  });
  return {scale, map};
});

export function likertEsle(degerler, tercih) {
  const values = [...new Set(degerler)].filter(v => v != null && String(v).trim());
  const keys = values.map(normalize);
  let best, score = 0;
  for (const dictionary of dictionaries) {
    if (tercih && dictionary.scale.id !== tercih) continue;
    const count = keys.reduce((n, key) => n + Number(dictionary.map.has(key)), 0);
    const prefixMatches = values.reduce((n, value, i) => {
      const prefix = /^\s*(\d+)\s*[-–—.)]/.exec(String(value));
      return n + Number(prefix && +prefix[1] === dictionary.map.get(keys[i]) || false);
    }, 0);
    const ranking = count + prefixMatches / (values.length + 1);
    if (ranking > score || tercih) {
      best = dictionary;
      score = ranking;
    }
  }
  const esleme = new Map(), eslenemeyen = [];
  values.forEach((v, i) => {
    // Doğrusal ölçekte yalnız uç noktalar etiketlidir; aradaki "2", "6" gibi çıplak sayılar kendi kodudur.
    const ciplak = /^\s*\d+\s*$/.test(String(v)) ? Number(v) : NaN;
    const code = best?.map.get(keys[i]) ??
      (best && Number.isInteger(ciplak) && ciplak >= 1 && ciplak <= best.scale.etiketler.length ? ciplak : undefined);
    if (code === undefined) eslenemeyen.push(v);
    else esleme.set(v, code);
  });
  return {olcek: best?.scale ?? null, esleme, eslenemeyen};
}

export const tersPuanla = (deger, min, max) => Number.isFinite(deger) ? min + max - deger : null;
