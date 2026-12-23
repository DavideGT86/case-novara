// remax.it: pagina /vendita-appartamenti/novara?page=N. I dati sono negli oggetti "property" dentro la pagina (Next.js),
// il link alla scheda finisce con il codice. Non usare /api/ (vietato da robots.txt).
import { LETTORE, getText, htmlLines } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';
import { withDetail, readPages } from './common.js';

export const name = 'remax';

const TITOLI = { 1: 'Monolocale', 2: 'Bilocale', 3: 'Trilocale', 4: 'Quadrilocale' };

// Oggetto JSON che inizia in s[i] === '{', contando le graffe fuori dalle stringhe.
function objectAt(s, i) {
  let depth = 0, str = false;
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if (str) { if (c === '\\') k++; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return s.slice(i, k + 1);
  }
  return null;
}

export function parseList(html) {
  // Il flusso di Next.js è una serie di stringhe JSON: push([1,"..."]).
  const flow = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map(m => JSON.parse(m[1])).join('');
  const links = new Map([...html.matchAll(/href="(https:\/\/[^"]*remax\.it\/vendita-[^"]*?-(\d+-\d+))"/g)].map(m => [m[2], m[1]]));
  const out = [];
  for (const m of flow.matchAll(/"property":(?=\{"id":)/g)) {
    let p;
    try { p = JSON.parse(objectAt(flow, m.index + m[0].length)); } catch { continue; }
    const url = links.get(p.code);
    if (!url || p.contractType !== 'vendita' || p.city !== 'Novara' || p.isSold) continue;
    out.push({
      key: `remax:${p.code}`, source: name, agency: (p.agencyName || 'RE/MAX').replace(/^REMAX/, 'RE/MAX').split(' - ')[0],
      extId: p.code, title: TITOLI[p.rooms] ?? (p.rooms ? `Appartamento, ${p.rooms} locali` : 'Appartamento'),
      zona: p.neighborhood ? `Novara, ${p.neighborhood}` : 'Novara', address: p.address ?? null,
      price: p.price || null, rooms: p.rooms ?? null, sqm: p.totalArea ?? null, floor: p.floor ?? null,
      url, image: p.mainPhotoUrl ?? null, publishedAt: p.publishedAt ?? null,
    });
  }
  return out;
}

export function parseDetail(html) {
  const lines = htmlLines(html);
  const i = lines.indexOf('Descrizione');
  const dot = lines.indexOf('Dotazioni', i);
  if (i < 0 || dot < 0) throw new Error('scheda senza Descrizione/Dotazioni');
  // Il testo "Perché comprare..." è generato dall'AI del sito: non si usa.
  const ai = lines.findIndex((l, k) => k > i + 2 && /^Perché comprare/.test(l));
  const description = lines.slice(i + 1, ai > 0 && ai < dot ? ai : dot).filter(l => !/^(L'immobile|L'Immobile Perché.*|Leggi di più)$/.test(l)).join(' ');
  const stop = lines.indexOf('Mappa', dot);
  const facts = lines.slice(dot, stop > 0 ? stop : dot + 40);
  const asta = /\b(in asta|all'asta|asta giudiziaria)\b/i.test(description);
  return {
    garage: facts.some(l => /^(box|garage|autorimessa|posto auto coperto)/i.test(l)) ? 1 : garageFromText(description),
    garageInfo: asta ? 'vendita all\'asta' : null,
    state: facts.find(l => /^(nuovo|ottimo|buono|discreto|abitabile|ristrutturato|da ristrutturare)\b/i.test(l))?.toLowerCase() ?? stateFromText(description),
    description: description.slice(0, 1500),
  };
}

export async function collect(cfg, ctx) {
  const items = await readPages(cfg.maxPagine ?? 10, async p => (await getText(p ? `${cfg.pagina}?page=${p + 1}` : cfg.pagina, LETTORE)).text, parseList);
  const out = [];
  for (const it of items) out.push(await withDetail(it, ctx, async x => parseDetail((await getText(x.url, LETTORE)).text)));
  return out;
}
