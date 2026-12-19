// Siti fatti con il gestionale Gestim (es. artekasaimmobiliare.it).
// Elenco: pagina di categoria (12 immobili) + pagine successive via AJAX
//   /moduli/realestate/immobili_elenco_dettaglio.php?p=N&loadAjax=yes  (la ricerca resta nella sessione: serve il cookie)
// Link: /i-<id>-vendita-<n>-locali-<comune>-<zona>/  → locali e comune già dal link.
// Scheda: prezzo "€ 780.000", sezione "Caratteristiche" con "Totale mq: 137", "Locali: 3", "Box: Doppio"...
import { getText, htmlLines, decodeEntities, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';
import { withDetail } from './common.js';

export const name = 'gestim';

const LINK = /href="((?:https?:\/\/[^"/]+)?\/i-(\d+)-vendita-([^"]+?)\/)"/g;

export function parseLinks(html, origin, sigla) {
  const out = new Map();
  for (const m of html.matchAll(LINK)) {
    const [, href, id, slug] = m;
    const rooms = toInt((slug.match(/^(\d)-locali/) ?? [])[1]);
    const parts = slug.replace(/^\d-locali-|^[a-z]+-/, '').split('-');
    const comune = parts[0];
    out.set(id, {
      key: `${sigla}:${id}`,
      extId: id,
      rooms,
      comune: comune ? comune[0].toUpperCase() + comune.slice(1) : null,
      url: href.startsWith('http') ? href : origin + href,
    });
  }
  return [...out.values()];
}

export function parseDetail(html) {
  const lines = htmlLines(html);
  const field = label => {
    const l = lines.find(x => x.toLowerCase().startsWith(label.toLowerCase() + ':'));
    return l ? l.slice(label.length + 1).trim() : null;
  };
  const og = p => decodeEntities((html.match(new RegExp(`<meta[^>]+property="og:${p}"[^>]+content="([^"]*)"`)) ?? [])[1] ?? '');
  const titleOg = og('title'); // "3 LOCALI in vendita a Novara - 1 - Centro Cod. 12226"
  const priceLine = lines.find(l => /^€\s*[\d.]+$/.test(l));
  const i = lines.findIndex(l => l === 'Descrizione');
  const j = lines.findIndex(l => /^Caratteristiche\b/.test(l));
  const description = (i >= 0 && j > i ? lines.slice(i + 1, j) : [og('description')]).join(' ')
    .split(/DEVI VENDERE LA TUA CASA|Per una consulenza gratuita/i)[0].trim();
  const box = field('Box') ?? field('Posto auto') ?? field('Garage');
  const stato = field('Stato') ?? field('Condizioni') ?? field('Stato immobile');
  const zona = (titleOg.match(/in vendita a ([^-]+?) - (?:\d+ - )?(.+?)\s+Cod\./i) ?? []).slice(1).map(s => s.trim());
  return {
    title: (titleOg.match(/^(.+?) in vendita/i) ?? [])[1]?.toLowerCase().replace(/^\w/, c => c.toUpperCase()) ?? null,
    price: toInt(priceLine),
    sqm: toInt(field('Totale mq') ?? field('Mq')),
    rooms: toInt(field('Locali')),
    zona: zona.length ? zona.join(', ') : null,
    garage: box ? (/^no|assente/i.test(box) ? 0 : 1) : garageFromText(description),
    garageInfo: box ? `Box ${box.toLowerCase()}` : null,
    state: stato ? stato.toLowerCase() : stateFromText(description),
    floor: field('Piano'),
    description: description.slice(0, 1500),
    image: og('image') || null,
    extId: (titleOg.match(/Cod\.\s*(.+)$/) ?? [])[1] ?? undefined,
  };
}

export async function collect(cfg, ctx) {
  const jar = new Map();
  const origin = new URL(cfg.pagina).origin;
  const sigla = cfg.sigla ?? name;
  const found = new Map();
  const add = html => { let n = 0; for (const l of parseLinks(html, origin, sigla)) if (!found.has(l.key)) { found.set(l.key, l); n++; } return n; };
  add((await getText(cfg.pagina, { jar })).text);
  for (let p = 1; p <= (cfg.maxPagine ?? 15); p++) {
    const { text } = await getText(`${origin}/moduli/realestate/immobili_elenco_dettaglio.php?p=${p}&loadAjax=yes`, { jar, headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    if (!add(text)) break;
  }
  const comune = cfg.comune?.toLowerCase();
  const items = [...found.values()].filter(l => !comune || (l.comune || '').toLowerCase() === comune);
  const out = [];
  for (const it of items) {
    const base = { source: sigla, agency: cfg.agenzia, title: it.rooms ? `${it.rooms} locali` : 'Immobile', zona: it.comune, ...it };
    const prev = ctx.prev.get(base.key);
    if (prev?.detailAt) base.price = prev.price; // l'elenco non dà il prezzo: si riusa quello letto nella scheda
    out.push(await withDetail(base, ctx, async x => parseDetail((await getText(x.url, { jar })).text)));
  }
  return out;
}
