// consorzioimmobiliare.com: l'elenco arriva da POST /ajax.html?azi=Archivio&lin=it&n=N
// con i soli parametri di ricerca (Src_Li_Tip=V = vendita). Ogni card ha già tutto:
// prezzo, "73 m² | 3 Locali | 2 Camere | 1 Bagni | 1 Box / 1 Posti auto", "3 locali in vendita a Novara (Bicocca)".
import { getText, stripHtml, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';

export const name = 'consorzio';

export function parseList(html, origin) {
  const out = [];
  for (const m of html.matchAll(/<a class="[^"]*annuncio[^"]*"[^>]*title="([^"]*)"[^>]*href ?="([^"]+)">([\s\S]*?)<\/a>/g)) {
    const [, titolo, href, body] = m;
    const pick = cls => stripHtml((body.match(new RegExp(`class="${cls}">([\\s\\S]*?)</div>`)) ?? [])[1]);
    const info = pick('more-info');
    const categoria = pick('categoria');
    const desc = pick('desc').replace(/\s*\[\.\.\.\]$/, '');
    const loc = categoria.match(/in vendita a ([^(]+?)(?:\s*\(([^)]+)\))?$/i);
    const box = toInt((info.match(/(\d+)\s*Box/i) ?? [])[1]);
    const posti = toInt((info.match(/(\d+)\s*Posti auto/i) ?? [])[1]);
    const id = (href.match(/-(\d+-\d+)$/) ?? [])[1] ?? href;
    out.push({
      key: `consorzio:${id}`,
      source: name,
      agency: 'Consorzio Immobiliare',
      extId: id,
      title: categoria.split(' in vendita')[0] || stripHtml(titolo),
      comune: loc?.[1]?.trim() ?? null,
      zona: [loc?.[1]?.trim(), loc?.[2]?.trim()].filter(Boolean).join(', ') || null,
      price: toInt(pick('prezzo').replace(/€.*/, '')),
      rooms: toInt((info.match(/(\d+)\s*Locali/i) ?? [])[1]),
      sqm: toInt((info.match(/(\d+)\s*m/) ?? [])[1]),
      garage: box ? 1 : garageFromText(`${titolo} ${desc}`), // solo posti auto = da verificare
      garageInfo: [box && `${box} box`, posti && `${posti} posti auto`].filter(Boolean).join(', ') || null,
      state: stateFromText(`${titolo} ${desc}`),
      description: `${stripHtml(titolo)}. ${desc}`.slice(0, 1500),
      url: origin + href,
      image: (body.match(/<img[^>]+src="([^"]+)"/) ?? [])[1] ? origin + body.match(/<img[^>]+src="([^"]+)"/)[1] : null,
      detailAt: new Date().toISOString(),
    });
  }
  return out;
}

export async function collect(cfg) {
  const origin = new URL(cfg.base).origin;
  const body = new URLSearchParams({
    H_Url: `${origin}/it/vendite/`, Src_Li_Tip: 'V', Src_Li_Cat: '', Src_Li_Cit: '', Src_Li_Zon: '',
    Src_T_Pr1: '', Src_T_Pr2: '', Src_T_Mq1: '', Src_T_Mq2: '', Src_T_Cod: '', Src_Li_Ord: '',
  }).toString();
  const found = new Map();
  for (let p = 1; p <= (cfg.maxPagine ?? 10); p++) {
    const { text } = await getText(`${origin}/ajax.html?azi=Archivio&lin=it&n=${p === 1 ? '' : p}`, {
      method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
    });
    let n = 0;
    for (const l of parseList(text, origin)) if (!found.has(l.key)) { found.set(l.key, l); n++; }
    if (!n) break;
  }
  const comune = cfg.comune?.toLowerCase();
  return [...found.values()].filter(l => !comune || (l.comune || '').toLowerCase() === comune);
}
