import {xlsxSatirlari} from './lib/xlsx.js';
import {csvOku, csvYaz} from './lib/csv.js';
import {ascii, bos, degiskenAdi, kimlikSutunu, sayi, sutunTipi, tarih} from './lib/sutun.js';
import {likertEsle, likertSozlukleri} from './lib/likert.js';
import {temizle, kategoriOner, adimAdlari} from './lib/temizle.js';
import {olcekAnalizi} from './lib/olcek.js';
import {kodKitabiCsv, kodKitabiMarkdown, ondalikGoster, spssSozdizimi, temizCikti, yontemParagrafi} from './lib/cikti.js';
import {claudeBaglantisi, claudeYaniti, olcekIstemi} from './lib/claude.js';
import {ornekCsv, ornekDikkat, ornekOlcekler} from './lib/ornek.js';

const $ = id => document.getElementById(id);
const storageKey = 'anket-verisi-temizleyici-ayar-v1';
const sections = ['yuklu','esleme','olcek','temizlik','cikti'];
const tips = {likert: 'Likert', sayi: 'Sayısal', kategori: 'Kategori', metin: 'Metin', tarih: 'Tarih', kimlik: 'Kimlik'};
let state, output, editing = -1, generation = 0, saveGeneration = 0;

function el(tag, text) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  return node;
}

function button(text, action) {
  const node = el('button', text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function label(text, control) {
  const node = el('label', text + ' ');
  node.append(control);
  return node;
}

function check(text, checked, action) {
  const input = el('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => action(input.checked));
  const node = el('label');
  node.className = 'check';
  node.append(input, ' ' + text);
  return node;
}

function select(options, selected, change, name) {
  const node = el('select');
  if (name) node.setAttribute('aria-label', name);
  for (const [value, text] of options) {
    const option = el('option', text);
    option.value = value;
    node.append(option);
  }
  node.value = selected;
  if (change) node.addEventListener('change', () => change(node.value));
  return node;
}

function table(headers, rows, name, preview = false) {
  const wrapper = el('div');
  wrapper.className = 'scroll' + (preview ? ' preview' : '');
  wrapper.tabIndex = 0;
  wrapper.setAttribute('role', 'region');
  wrapper.setAttribute('aria-label', name);
  const grid = el('table');
  const head = grid.createTHead().insertRow();
  for (const header of headers) {
    const cell = el('th', header);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = grid.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) {
      const cell = row.insertCell();
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value ?? '—';
    }
  }
  wrapper.append(grid);
  return wrapper;
}

function details(text, ...children) {
  const node = el('details');
  node.append(el('summary', text), ...children);
  return node;
}

function readSettings() {
  try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; }
}

async function digest(value) {
  if (!globalThis.crypto?.subtle) return null;
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function saveSettings() {
  const revision = ++saveGeneration;
  try {
    if (!$('sakla').checked) {
      localStorage.removeItem(storageKey);
      return;
    }
    if (!state) return;
    const current = state;
    const items = await Promise.all(current.columns.map(async (s, i) => {
      const manual = [...(current.manual.get(i) ?? [])];
      const approved = [...(current.categories.get(i) ?? [])];
      const options = s.tip === 'kategori' && approved.length ? suggestions(s) : [];
      return {
        likert: current.preferences.get(i),
        ...(manual.length && {likertValues: await digest(s.values), manual: manual.map(([value, code]) => [s.values.indexOf(value), code])}),
        ...(approved.length && {categoryValues: await digest(options), approved: options.flatMap(({kaynak, hedef}, index) =>
          current.categories.get(i)?.get(kaynak) === hedef ? [index] : [])})
      };
    }));
    if (revision !== saveGeneration || current !== state) return;
    if (!current.signature) {
      $('durum').textContent = 'Ayarları saklamak için uygulamayı HTTPS veya localhost üzerinden açın.';
      return;
    }
    localStorage.setItem(storageKey, JSON.stringify({signature: current.signature, items, scales: current.scales}));
  } catch {
    if (revision === saveGeneration) $('durum').textContent = 'Bu tarayıcıda ayarlar saklanamadı.';
  }
}

async function restoreSettings(current, saved) {
  if (!saved || !current.signature || saved.signature !== current.signature) return;
  await Promise.all(current.columns.map(async (s, i) => {
    const item = saved.items?.[i];
    if (!item) return;
    if (likertSozlukleri.some(scale => scale.id === item.likert)) {
      current.preferences.set(i, item.likert);
      s.tip = 'likert';
    }
    if (Array.isArray(item.manual) && item.likertValues && item.likertValues === await digest(s.values)) {
      s.tip = 'likert';
      current.manual.set(i, new Map(item.manual.filter(([index, code]) => s.values[index] !== undefined && Number.isInteger(code))
        .map(([index, code]) => [s.values[index], code])));
    }
    if (Array.isArray(item.approved) && item.categoryValues) {
      const options = suggestions(s);
      if (item.categoryValues === await digest(options)) current.categories.set(i, new Map(item.approved
        .filter(index => options[index]).map(index => [options[index].kaynak, options[index].hedef])));
    }
  }));
  if (Array.isArray(saved.scales)) current.scales = saved.scales;
}

function suggestions(column) {
  return column.suggestions ??= kategoriOner(column.responses);
}

function stepNav() {
  const id = location.hash.slice(1);
  const target = sections.includes(id) && state ? id : 'veri';
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash !== '#veri' && !state) link.setAttribute('aria-disabled', 'true');
    else link.removeAttribute('aria-disabled');
    if (link.hash === '#' + target) link.setAttribute('aria-current', 'step');
    else link.removeAttribute('aria-current');
  }
}

async function load(source, sample, version) {
  const parsed = typeof source === 'string' ? csvOku(source) : {
    basliklar: (source.satirlar[0] ?? []).map(value => value.trim()),
    satirlar: source.satirlar.slice(1), rapor: {}
  };
  if (!parsed.basliklar.some(Boolean)) {
    $('durum').textContent = 'Başlık satırı bulunamadı. Başlıkları içeren bir CSV veya Excel dosyası seçin.';
    return;
  }
  const saved = $('sakla').checked ? readSettings() : null;
  const names = new Set(['katilimci_no']);
  const columns = parsed.basliklar.map((baslik, i) => {
    const responses = parsed.satirlar.map(row => row[i]);
    const name = ascii(baslik);
    const kimlik = kimlikSutunu(baslik, responses);
    const tarihSutunu = /^(?:zaman damgasi|timestamp|(?:baslangic|bitis|tamamlama|tamamlanma|son degistirme) (?:zamani|tarihi|saati)|start (?:time|date)|completion time|end (?:time|date)|last modified time)$/.test(name);
    // Microsoft Forms her satıra benzersiz "Kimlik" (ID) verir; yanıt sayılırsa yinelenen kayıtlar hiç bulunamaz.
    const satirNo = /^(?:kimlik|id|yanit kimligi|response id)$/.test(name);
    const zaman = tarihSutunu || satirNo;
    return {baslik, ad: degiskenAdi(baslik, names), tip: kimlik ? 'kimlik' : tarihSutunu ? 'tarih' : sutunTipi(responses),
      kimlik, zaman, responses, values: [...new Set(responses.filter(v => !bos(v)))]};
  });
  const current = {
    rows: parsed.satirlar, columns, preferences: new Map(), manual: new Map(), categories: new Map(),
    scales: sample ? ornekOlcekler.map(scale => ({...scale, min: 1, max: 5, yontem: 'ortalama', enAzOran: 0.8})) : [],
    options: {etkin: {}, esik: 0.2, eksikCikar: false, dikkat: sample ? {...ornekDikkat} : {}}
  };
  if ($('sakla').checked) {
    try {
      current.signature = await digest(parsed.basliklar);
      await restoreSettings(current, saved);
    } catch { /* Dosya ayarlar olmadan da açılabilir. */ }
  }
  if (version !== generation) return;
  state = current;
  $('kimlik-cikar').checked = true;
  $('claude-yanit').value = '';
  $('inceleme').replaceChildren();
  $('cikti-durum').textContent = '';
  $('olcek-durum').textContent = '';
  resetScaleForm();
  for (const id of sections) $(id).hidden = false;
  $('onizleme').replaceChildren(table(['Kayıt', ...parsed.basliklar], parsed.satirlar.slice(0, 10).map((row, i) => [i + 1, ...row]), 'İlk 10 ham kayıt', true));
  const {eksik, fazla, tirnak} = parsed.rapor;
  $('durum').textContent = (sample ? 'Kurgusal örnek yüklendi. ' : '') +
    (source.atlananSayfa ? `İlk sayfa (${source.sayfa}) okundu; ${source.atlananSayfa} sayfa atlandı. ` : '') +
    `${current.rows.length} kayıt, ${columns.length} sütun. ` +
    (eksik || fazla || tirnak ? `Eksik hücreli satır ${eksik}, fazla hücreli satır ${fazla}, kapanmamış tırnak ${tirnak}. Kısa satırlar tamamlandı ve başlıksız fazla hücreler dışarıda bırakıldı.` : '');
  renderColumns();
  renderMappings();
  renderStepOptions();
  stepNav();
  recalculate();
}

function renderColumns() {
  const rows = state.columns.map((s, i) => {
    const input = el('input');
    input.value = s.ad;
    input.setAttribute('aria-label', 'Değişken adı, ' + (s.baslik || 'sütun ' + (i + 1)));
    input.addEventListener('change', () => {
      const names = new Set(['katilimci_no', ...state.columns.filter(other => other !== s).map(other => other.ad)]);
      s.ad = degiskenAdi(input.value, names);
      input.value = s.ad;
      recalculate();
    });
    return [i + 1, s.baslik, input, select(Object.entries(tips), s.tip, value => {
      s.tip = value;
      if (value === 'kimlik') s.kimlik = true;
      renderColumns();
      $('sutunlar').querySelectorAll('select')[i].focus();
      renderMappings();
      renderStepOptions();
      recalculate();
    }, 'Sütun tipi, ' + (s.baslik || i + 1)), check('Kimlik', s.kimlik, value => {
      s.kimlik = value;
      if (!value && s.tip === 'kimlik') {
        s.tip = 'metin';
        renderColumns();
        $('sutunlar').querySelectorAll('input[type="checkbox"]')[i].focus();
        renderMappings();
      }
      renderStepOptions();
      recalculate();
    })];
  });
  $('sutunlar').replaceChildren(table(['#','Özgün başlık','Değişken adı','Tip','Çıktıdan çıkarılabilir'], rows, 'Sütun ayarları'));
}

function mapping(s, i) {
  const found = likertEsle(s.values, state.preferences.get(i));
  const map = new Map(found.esleme);
  for (const [value, code] of state.manual.get(i) ?? []) {
    if (code === 0) map.delete(value);
    else if (code > 0 && code <= (found.olcek?.etiketler.length ?? 5)) map.set(value, code);
  }
  return {...found, map, remaining: s.values.filter(value => !map.has(value))};
}

function renderMappings() {
  const likert = [], category = [];
  state.columns.forEach((s, i) => {
    if (s.tip === 'likert') {
      const result = mapping(s, i);
      const unmatched = el('p', result.remaining.length ? `${result.remaining.length} farklı değer eşlenemedi.` : 'Tüm dolu değerler eşlendi.');
      unmatched.className = result.remaining.length ? 'warning' : '';
      const scale = select([['','Otomatik'], ...likertSozlukleri.map(item => [item.id, item.ad])], state.preferences.get(i) ?? '', value => {
        if (value) state.preferences.set(i, value);
        else state.preferences.delete(i);
        state.manual.delete(i);
        const changed = renderMappings();
        changed.get(i).open = true;
        changed.get(i).querySelector('select').focus();
        recalculate();
      });
      const rows = s.values.map(value => {
        const labels = result.olcek?.etiketler ?? likertSozlukleri[0].etiketler;
        const mapped = result.map.get(value);
        const control = select([['','Eşlenmedi'], ...labels.map((label, index) => [index + 1, (index + 1) + ' · ' + label])], mapped ?? '', code => {
          if (!state.manual.has(i)) state.manual.set(i, new Map());
          state.manual.get(i).set(value, code ? Number(code) : 0);
          unmatched.textContent = mapping(s, i).remaining.length ? mapping(s, i).remaining.length + ' farklı değer eşlenemedi.' : 'Tüm dolu değerler eşlendi.';
          unmatched.className = mapping(s, i).remaining.length ? 'warning' : '';
          recalculate();
        }, s.baslik + ', ' + value);
        return [value, control];
      });
      likert.push([i, details(s.baslik, label('Likert sözlüğü', scale), unmatched, table(['Özgün yanıt','Puan'], rows, 'Likert eşleme, ' + s.baslik))]);
    }
    if (s.tip === 'kategori') {
      const proposed = suggestions(s);
      if (!proposed.length) return;
      const options = proposed.map(({kaynak, hedef}) => check(JSON.stringify(kaynak) + ' → ' + hedef, state.categories.get(i)?.get(kaynak) === hedef, enabled => {
        if (!state.categories.has(i)) state.categories.set(i, new Map());
        if (enabled) state.categories.get(i).set(kaynak, hedef);
        else state.categories.get(i).delete(kaynak);
        recalculate();
      }));
      category.push(details(s.baslik + ' · ' + proposed.length + ' öneri', ...options));
    }
  });
  $('likertler').replaceChildren(el('h3','Likert eşleme'), ...(likert.length ? likert.map(([, node]) => node) : [el('p','Likert olarak işaretlenmiş sütun yok.')]));
  $('kategoriler').replaceChildren(el('h3','Kategori birleştirme'), ...(category.length ? category : [el('p','Kategori birleştirme önerisi yok.')]));
  return new Map(likert);
}

function columnOptions(predicate) {
  return [['','Seçin'], ...state.columns.flatMap((s, i) => predicate(s) ? [[i, s.baslik || s.ad]] : [])];
}

function renderStepOptions() {
  const options = state.options;
  const controls = [];
  for (const [id, name] of Object.entries(adimAdlari)) {
    const row = el('div');
    row.append(check(name, options.etkin[id] !== false, value => {
      options.etkin[id] = value;
      recalculate();
    }));
    if (id === 'eksik') {
      const threshold = el('input');
      threshold.type = 'number';
      threshold.min = '0';
      threshold.max = '100';
      threshold.step = 'any';
      threshold.value = options.esik * 100;
      threshold.addEventListener('change', () => {
        if (threshold.value === '' || !threshold.validity.valid) {
          threshold.value = options.esik * 100;
          return;
        }
        options.esik = Number(threshold.value) / 100;
        recalculate();
      });
      const settings = el('div');
      settings.className = 'form-row';
      settings.append(label('Satır başına eksik yanıt eşiği (%)', threshold), label('Eşiği aşan kayıtlar', select(
        [['0','İşaretle'], ['1','Çıkar']], Number(options.eksikCikar), value => {
          options.eksikCikar = value === '1';
          recalculate();
        })));
      row.append(settings);
    }
    if (id === 'dikkat') {
      const attention = options.dikkat;
      const settings = el('div');
      settings.className = 'form-row';
      const expected = select([], '', value => {
        attention.beklenen = value === '' ? undefined : state.columns[attention.alan].values[Number(value)];
        recalculate();
      });
      const update = () => {
        expected.replaceChildren();
        const values = state.columns[attention.alan]?.values ?? [];
        expected.append(...[ ['', 'Seçin'], ...values.map((v, i) => [i,v])].map(([v, text]) => {
          const option = el('option', text);
          option.value = v;
          return option;
        }));
        const index = values.indexOf(attention.beklenen);
        expected.value = index < 0 ? '' : String(index);
        expected.disabled = !values.length;
      };
      settings.append(label('Dikkat kontrol sorusu', select(columnOptions(s => !s.kimlik), attention.alan ?? '', value => {
        attention.alan = value === '' ? undefined : Number(value);
        attention.beklenen = undefined;
        update();
        recalculate();
      })), label('Beklenen yanıt', expected));
      update();
      row.append(settings);
    }
    if (id === 'hiz') {
      const settings = el('div');
      settings.className = 'form-row';
      options.sure ??= {};
      const timeColumns = columnOptions(s => s.tip === 'tarih');
      for (const [field, title] of [['baslangic','Başlangıç sütunu'], ['bitis','Bitiş sütunu']]) {
        settings.append(label(title, select(timeColumns, options.sure[field] ?? '', value => {
          options.sure[field] = value === '' ? undefined : Number(value);
          recalculate();
        })));
      }
      row.append(settings);
    }
    controls.push(row);
  }
  $('adimlar').replaceChildren(...controls);
}

function resetScaleForm() {
  editing = -1;
  $('olcek-form').reset();
  $('oran').disabled = false;
  $('olcek-kaydet').textContent = 'Ölçeği ekle';
  $('olcek-iptal').hidden = true;
  $('madde-secimi').open = false;
  $('maddeler').replaceChildren();
}

function renderItems(selected = new Map()) {
  const rows = state.columns.flatMap((s, i) => {
    if (s.kimlik || !['likert','sayi'].includes(s.tip)) return [];
    const field = check(s.baslik || s.ad, selected.has(i), on => {
      reverse.firstElementChild.disabled = !on;
      if (!on) reverse.firstElementChild.checked = false;
    });
    const reverse = check('Ters puanla', selected.get(i) === true, () => {});
    field.firstElementChild.dataset.item = i;
    reverse.firstElementChild.dataset.reverse = i;
    reverse.firstElementChild.disabled = !selected.has(i);
    return [[field, reverse]];
  });
  $('maddeler').replaceChildren(rows.length ? table(['Maddeyi seç','Puan yönü'], rows, 'Ölçek maddeleri') : el('p','Ölçek için Likert veya sayısal sütun gerekli.'));
}

function selection() {
  return new Map([...document.querySelectorAll('#maddeler [data-item]:checked')].map(input => [
    Number(input.dataset.item), document.querySelector('#maddeler [data-reverse="' + input.dataset.item + '"]').checked
  ]));
}

function editScale(index) {
  const scale = state.scales[index];
  editing = index;
  $('olcek-adi').value = scale.ad;
  $('yontem').value = scale.yontem;
  $('oran').value = scale.enAzOran * 100;
  $('oran').disabled = scale.yontem === 'toplam';
  $('min').value = scale.min;
  $('max').value = scale.max;
  $('olcek-kaydet').textContent = 'Değişiklikleri uygula';
  $('olcek-iptal').hidden = false;
  $('madde-secimi').open = true;
  renderItems(new Map(scale.maddeler.map(i => [i, scale.ters.includes(i)])));
  $('olcek-adi').focus();
}

function renderAnalysis(scales, results) {
  const nodes = scales.map((scale, i) => {
    const analysis = results[i];
    const node = el('div');
    node.className = 'analysis';
    const actions = el('div');
    actions.className = 'actions';
    actions.append(button('Düzenle', () => editScale(i)), button('Kaldır', () => {
      state.scales.splice(i, 1);
      resetScaleForm();
      recalculate();
    }));
    node.append(el('h3', scale.ad), el('p', analysis.alfa === null ? analysis.neden : 'Cronbach α = ' + ondalikGoster(analysis.alfa) + ' (tam yanıt n = ' + analysis.n + ')'));
    const statRow = stat => [stat.n, stat.ortalama, stat.ss, stat.min, stat.max, stat.carpiklik].map((value, index) => index ? ondalikGoster(value) : value);
    const statHeaders = ['n','Ortalama','SS','En küçük','En büyük','Çarpıklık'];
    const rows = scale.maddeler.map((index, j) => {
      const item = analysis.maddeler[j];
      const warning = el('span', item?.uyari ? 'Ters puanlamayı kontrol edin' : '—');
      if (item?.uyari) warning.className = 'warning';
      return [state.columns[index].ad, scale.ters.includes(index) ? 'Ters' : 'Standart',
        ondalikGoster(item?.korelasyon), ondalikGoster(item?.silinirseAlfa), warning, ...statRow(analysis.maddeIstatistikleri[j])];
    });
    node.append(table(statHeaders, [statRow(analysis.istatistik)], scale.ad + ' ölçek puanı özeti'),
      details('Madde analizi', table(['Madde','Puan yönü','Düzeltilmiş madde-toplam r','Madde silinirse α','Uyarı', ...statHeaders], rows, scale.ad + ' madde analizi')), actions);
    return node;
  });
  $('analizler').replaceChildren(...(nodes.length ? nodes : [el('p','Ölçek eklediğinizde puan özeti ve madde analizi burada görünür.')]));
}

function renderReport(rapor) {
  const rows = rapor.adimlar.map(s => [s.ad, s.uygulandi ? 'Uygulandı' : 'Uygulanmadı', s.once, s.cikarilan, s.isaretlenen, s.sonra]);
  const flagged = rapor.adimlar.flatMap(s => s.isaretler.map(no => [no, s.ad]));
  const excluded = rapor.adimlar.flatMap(s => s.cikarma.map(no => [no, s.ad]));
  const missing = rapor.adimlar.find(step => step.id === 'eksik');
  const nodes = [
    el('h3', 'Temizlik raporu'), el('p', `Başlangıç ${rapor.baslangic} kayıt · Son ${rapor.son} kayıt`),
    table(['Adım','Durum','Önce','Çıkan','İşaretlenen','Kalan'], rows, 'Temizlik adımlarının kayıt sayıları')
  ];
  if (flagged.length) {
    const preview = el('div');
    const info = el('p');
    info.setAttribute('role', 'status');
    const records = new Map();
    for (const [no, reason] of flagged) {
      if (!records.has(no)) records.set(no, []);
      records.get(no).push(reason);
    }
    const picker = select([['','Ham kayıt seçin'], ...[...records].map(([no, reasons]) => [no, no + ' · ' + reasons.join(', ')])], '', value => {
      preview.replaceChildren();
      info.textContent = '';
      if (!value) return;
      const raw = state.rows[Number(value) - 1];
      const visible = state.columns.flatMap((s, i) => s.kimlik ? [] : [[s.baslik || s.ad, raw[i]]]);
      info.textContent = value + ' numaralı ham kayıt gösteriliyor.';
      preview.append(table(['Sütun', 'Ham yanıt'], visible, 'İşaretli ham kayıt ' + value));
    });
    nodes.push(details(`İşaretli kayıtlar (${records.size})`, label('İşaretli ham kaydı incele', picker), info, preview));
  }
  if (excluded.length) nodes.push(details(`Çıkarılan kayıtlar (${excluded.length})`,
    table(['Ham kayıt no','Çıkarma adımı'], excluded, 'Çıkarılan ham kayıt numaraları')));
  if (missing?.uygulandi) nodes.push(details('Madde ve sütun bazında eksik yanıt',
    table(['Değişken','Eksik veya geçersiz'], Object.entries(missing.sayilar).map(([i, n]) => [state.columns[i].ad, n]), 'Sütunların eksik yanıt sayıları')));
  const duration = rapor.adimlar.find(step => step.id === 'hiz');
  if (duration?.uygulandi) nodes.push(el('p', duration.gecerli
    ? `Tamamlama süresi medyanı ${ondalikGoster(duration.medyan)} sn · ${duration.gecerli} geçerli süre`
    : 'Hız kontrolü için geçerli başlangıç ve bitiş çifti bulunamadı.'));
  const category = rapor.adimlar.find(step => step.id === 'kategori');
  if (category?.hucre) nodes.push(el('p', `${category.degisen} kayıtta ${category.hucre} kategori hücresi birleştirildi.`));
  $('rapor').replaceChildren(...nodes);
}

function recalculate() {
  if (!state) return;
  const mappings = new Map();
  const columns = state.columns.map((s, i) => {
    if (s.tip === 'sayi') return {...s, donustur: sayi};
    if (s.tip === 'tarih') return {...s, donustur: value => {
      const timestamp = tarih(value);
      return timestamp === null ? null : new Date(timestamp).toISOString();
    }};
    if (s.tip !== 'likert') return s;
    const found = mapping(s, i);
    mappings.set(i, found.map);
    const labels = found.olcek?.etiketler ?? (found.map.size ? likertSozlukleri[0].etiketler : []);
    return {...s, etiketler: labels.map((label, j) => [j + 1, label])};
  });
  const eligible = i => columns[i] && !columns[i].kimlik && ['sayi','likert'].includes(columns[i].tip);
  const used = new Set(['katilimci_no', ...columns.map(s => s.ad)]);
  const scales = state.scales.map(o => {
    const maddeler = o.maddeler.filter(eligible);
    const ters = o.ters.filter(i => maddeler.includes(i));
    return {...o, maddeler, ters, degisken: degiskenAdi(o.ad + ' puan', used),
      araliklar: Object.fromEntries(maddeler.flatMap(i => columns[i].tip === 'likert'
        ? [[i, {min: 1, max: columns[i].etiketler.length || 5}]] : [])),
      tersAdlari: Object.fromEntries(ters.map(i => [i, degiskenAdi(columns[i].ad + ' ters', used)]))};
  });
  const draft = selection();
  const currentItems = [...document.querySelectorAll('#maddeler [data-item]')].map(input => Number(input.dataset.item));
  const available = columns.flatMap((_, i) => eligible(i) ? [i] : []);
  if (currentItems.join() !== available.join()) renderItems(draft);
  const categories = new Map([...state.categories].filter(([i, map]) => map.size && columns[i]?.tip === 'kategori'));
  const {veri, rapor} = temizle(state.rows, {...state.options, sutunlar: columns, eslemeler: mappings, kategoriler: categories, olcekler: scales});
  const analyses = scales.map(scale => olcekAnalizi(veri, scale));
  const kimlikCikar = $('kimlik-cikar').checked;
  output = temizCikti(veri, columns, scales, analyses, {kimlikCikar});
  const summaries = scales.map((scale, i) => {
    const {alfa, n, istatistik} = analyses[i];
    return {...scale, alfa, n, istatistik};
  });
  const transformations = {likert: new Set(), sayi: new Set(), tarih: new Set()};
  for (const row of veri) for (let i = 0; i < columns.length; i++) {
    const group = transformations[columns[i].tip];
    if (group && !columns[i].kimlik && !row.gecersiz.has(i) && !bos(row.degerler[i])) group.add(i);
  }
  const method = yontemParagrafi(rapor, summaries, {kimlikCikar: kimlikCikar && columns.some(s => s.kimlik),
    donusumler: Object.fromEntries(Object.entries(transformations).map(([key, set]) => [key, set.size]))});
  $('yontem-metni').value = method;
  output.istem = olcekIstemi({
    kodKitabi: output.kitap, ozet: {...rapor, yontem: method},
    olcekler: summaries.map((scale, index) => ({
      ...scale, maddeler: scale.maddeler.map(i => columns[i].ad), ters: scale.ters.map(i => columns[i].ad),
      maddeOzetleri: analyses[index].maddeler.map(item => ({...item, ad: columns[scale.maddeler[item.indeks]].ad}))
    }))
  });
  $('istem').value = output.istem;
  $('inceleme').replaceChildren();
  renderAnalysis(scales, analyses);
  renderReport(rapor);
  if ($('sakla').checked) void saveSettings();
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], {type: type + ';charset=utf-8'}));
  const link = el('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('cikti-durum').textContent = name + ' indiriliyor.';
}

async function copy(id, message) {
  const area = $(id);
  try {
    await navigator.clipboard.writeText(area.value);
    $('cikti-durum').textContent = message;
  } catch {
    area.focus();
    area.select();
    $('cikti-durum').textContent = 'Metin seçildi. Tarayıcınızın kopyalama komutunu kullanın.';
  }
}

$('yukle').addEventListener('click', () => void load($('metin').value, false, ++generation));
$('ornek').addEventListener('click', () => {
  $('dosya').value = '';
  $('metin').value = '';
  void load(ornekCsv(), true, ++generation);
});
$('dosya').addEventListener('change', async () => {
  const file = $('dosya').files[0];
  if (!file) return;
  const version = ++generation;
  const excel = /\.xls[xm]?$/i.test(file.name) || file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (file.size > 20 * 1024 * 1024) {
    $('durum').textContent = 'Dosya boyutu 20 MB sınırını aşıyor.';
    return;
  }
  try {
    const source = excel ? await xlsxSatirlari(await file.arrayBuffer()) : await file.text();
    if (version === generation) {
      $('metin').value = '';
      await load(source, false, version);
    }
  } catch (error) {
    if (version === generation) $('durum').textContent = excel ? error.message : 'Dosya okunamadı. UTF-8 CSV dosyasını yeniden seçin veya içeriğini yapıştırın.';
  }
});
$('sil').addEventListener('click', () => {
  generation++;
  state = output = undefined;
  $('sakla').checked = false;
  void saveSettings();
  for (const id of sections) $(id).hidden = true;
  for (const id of ['dosya','metin','claude-yanit','yontem-metni','istem']) $(id).value = '';
  for (const id of ['onizleme','sutunlar','likertler','kategoriler','analizler','adimlar','rapor','inceleme']) $(id).replaceChildren();
  resetScaleForm();
  $('durum').textContent = 'Yüklenen veriler ve bu cihazdaki kayıtlı ayarlar silindi.';
  stepNav();
});
$('tema').addEventListener('change', () => {
  const theme = $('tema').value;
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
});
$('sakla').checked = Boolean(readSettings());
$('sakla').addEventListener('change', async () => {
  const current = state;
  if (current && $('sakla').checked && !current.signature) {
    try { current.signature = await digest(current.columns.map(s => s.baslik)); } catch { /* Durumu saklama işlemi bildirir. */ }
  }
  if (current === state) await saveSettings();
});
$('kimlik-cikar').addEventListener('change', recalculate);
$('olcek-iptal').addEventListener('click', () => {
  resetScaleForm();
  renderItems();
});
$('yontem').addEventListener('change', () => { $('oran').disabled = $('yontem').value === 'toplam'; });
$('olcek-form').addEventListener('submit', event => {
  event.preventDefault();
  const ad = $('olcek-adi').value.trim();
  const selected = selection();
  const min = $('min').valueAsNumber, max = $('max').valueAsNumber;
  if (!ad || selected.size < 2 || !Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
    $('olcek-durum').textContent = 'Ölçek adı girin, en az iki madde seçin ve üst sınırı alt sınırdan büyük tutun.';
    if (selected.size < 2) $('madde-secimi').open = true;
    return;
  }
  const scale = {ad, min, max, maddeler: [...selected.keys()], ters: [...selected].flatMap(([i, on]) => on ? [i] : []),
    yontem: $('yontem').value, enAzOran: $('oran').valueAsNumber / 100};
  if (editing < 0) state.scales.push(scale);
  else state.scales[editing] = scale;
  $('olcek-durum').textContent = ad + ' ölçeği kaydedildi.';
  resetScaleForm();
  recalculate();
});
$('indir').addEventListener('click', () => download('temiz-anket.csv', csvYaz(output.basliklar, output.satirlar, {
  ayirici: $('ayirici').value === 'tab' ? '\t' : $('ayirici').value, ondalik: $('ondalik').value, bom: $('bom').checked
}), 'text/csv'));
$('kitap-csv').addEventListener('click', () => download('kod-kitabi.csv', kodKitabiCsv(output.kitap), 'text/csv'));
$('kitap-md').addEventListener('click', () => download('kod-kitabi.md', kodKitabiMarkdown(output.kitap), 'text/markdown'));
$('spss').addEventListener('click', () => download('anket-etiketleri.sps', spssSozdizimi(output.kitap), 'text/plain'));
$('yontem-kopyala').addEventListener('click', () => void copy('yontem-metni', 'Paragraf kopyalandı.'));
$('istem-kopyala').addEventListener('click', () => void copy('istem', 'İstem kopyalandı.'));
$('claude-ac').addEventListener('click', () => {
  const url = claudeBaglantisi(output.istem);
  if (url) window.open(url, '_blank', 'noopener,noreferrer');
  else {
    window.open('https://claude.ai/new', '_blank', 'noopener,noreferrer');
    void copy('istem', 'Uzun istem kopyalandı. Claude sohbetine yapıştırabilirsiniz.');
  }
});
$('yanit-oku').addEventListener('click', () => {
  const response = claudeYaniti($('claude-yanit').value, output.kitap);
  $('inceleme').replaceChildren();
  if (!response) {
    $('cikti-durum').textContent = 'Beklenen JSON yanıtı bulunamadı. Claude’un yanıtının tamamını yapıştırın.';
    return;
  }
  for (const [title, items] of [['Ters maddeler',response.tersMaddeler], ['Alt boyutlar',response.altBoyutlar], ['Eksik adımlar',response.eksikAdimlar]]) {
    if (!items.length) continue;
    const list = el('ul');
    for (const item of items) list.append(el('li', typeof item === 'string' ? item :
      item.madde + ' · ' + item.yorum + (item.alinti ? ' (“' + item.alinti + '”)' : '')));
    $('inceleme').append(el('h3', title), list);
  }
  if (response.yontem) $('inceleme').append(el('h3','Yöntem değerlendirmesi'), el('p', response.yontem));
  $('cikti-durum').textContent = `Yanıt okundu. Geçersiz olduğu için atılan öğe sayısı ${response.atilan}.`;
});
window.addEventListener('hashchange', stepNav);
for (const link of document.querySelectorAll('nav a')) link.addEventListener('click', event => {
  if (link.getAttribute('aria-disabled') !== 'true') return;
  event.preventDefault();
  $('durum').textContent = 'Bu adımı açmak için CSV, Excel dosyası veya kurgusal örnek yükleyin.';
  $('dosya').focus();
});
stepNav();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
