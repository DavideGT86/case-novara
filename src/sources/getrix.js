// Siti fatti con Getrix (il gestionale di Immobiliare.it), es. arellirealestate.com.
// Elenco: /web/immobili.asp?tipo_contratto=V&...&num_page=N, link immobile_dettaglio.asp?cod_annuncio=ID.
// Scheda: righe "Prezzo € 67.400", "Comune Briona", "Indirizzo ...", "Superficie" + "62 mq", "Vani 2", "Condizioni ...".
import { getText, htmlLines, decodeEntities, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';
import { withDetail } from './common.js';

export const name = 'getrix';

export function parseList(html, origin) {
  const ids = new Map();
  const re = /immobile_dettaglio\.asp\?cod_annuncio=(\d+)/g;
  for (const m of html.matchAll(re)) {
    if (ids.has(m[1])) continue;
    // Testo della card attorno al link: "Appartamento | ottime condizioni | a Novara | ... | 62 Mq | - 2 Vani"
    const around = htmlLines(html.slice(Math.max(0, m.index - 1500), m.index + 1500)).join(' | ');
    ids.set(m[1], {
      extId: m[1],
      url: `${origin}/web/immobile_dettaglio.asp?cod_annuncio=${m[1]}&language=ita`,
      comune: (around.match(/\|\s*a ([A-ZÀ-Ü][\wÀ-ü' ]+?)\s*\|/) ?? [])[1] ?? null,
      rooms: toInt((around.match(/(\d+)\s*Vani/i) ?? [])[1]),
    });
  }
  return [...ids.values()];
}

export function parseDetail(html) {
  const lines = htmlLines(html);
  // La scheda dati inizia dall'ultima riga "Prezzo": etichetta e valore possono stare sulla stessa riga
  // ("Prezzo € 67.400") o su due righe ("Prezzo" / "€ 67.400").
  const start = Math.max(0, lines.map(l => /^Prezzo\b/i.test(l)).lastIndexOf(true));
  const scheda = lines.slice(start);
  const field = label => {
    const lab = label.toLowerCase();
    for (let i = 0; i < scheda.length; i++) {
      const l = scheda[i];
      if (l.toLowerCase() === lab) return scheda[i + 1] ?? null;
      const m = l.match(new RegExp(`^${label}\\s+(.+)$`, 'i'));
      if (m) return m[1].trim();
    }
    return null;
  };
  const afterLine = field;
  const og = p => decodeEntities((html.match(new RegExp(`<meta[^>]+property="og:${p}"[^>]+content="([^"]*)"`)) ?? [])[1] ?? '');
  const rifIdx = lines.findIndex(l => /^Rif:\s*/.test(l));
  const consIdx = lines.findIndex(l => /^Consistenze$/.test(l));
  const description = (rifIdx >= 0 && consIdx > rifIdx ? lines.slice(rifIdx + 1, consIdx) : [og('description')])
    .filter(l => !/^(Condividi|Stampa)$/.test(l)).join(' ');
  const box = field('Box') ?? field('Box auto') ?? field('Posto auto') ?? field('Posti auto') ?? field('Garage');
  const condizioni = field('Condizioni') ?? field('Stato');
  const comune = field('Comune');
  const zona = (field('Zona') ?? '').replace(/^-\s*/, '').replace(/^zona\s+/i, '');
  const title = decodeEntities((html.match(/<title>([^<]*)<\/title>/) ?? [])[1] ?? '').split(/ in vendita/i)[0];
  return {
    title: title || null,
    price: toInt(field('Prezzo')),
    sqm: toInt(afterLine('Superficie') ?? field('Superficie')),
    rooms: toInt(field('Vani') ?? field('Locali')),
    comune,
    zona: [comune, zona].filter(Boolean).join(', ') || null,
    address: field('Indirizzo'),
    garage: box ? (/^no\b/i.test(box) ? 0 : 1) : garageFromText(description),
    garageInfo: box && !/^no\b/i.test(box) ? `Box ${box}` : null,
    state: condizioni ? condizioni.toLowerCase().replace(/\s*condizioni$/, '') : stateFromText(description),
    description: description.slice(0, 1500),
    image: og('image') || null,
  };
}

export async function collect(cfg, ctx) {
  const origin = new URL(cfg.pagina).origin;
  const sigla = cfg.sigla ?? name;
  const found = new Map();
  for (let p = 1; p <= (cfg.maxPagine ?? 15); p++) {
    const url = p === 1 ? cfg.pagina : `${cfg.pagina}&num_page=${p}`;
    let n = 0;
    for (const l of parseList((await getText(url)).text, origin)) if (!found.has(l.extId)) { found.set(l.extId, l); n++; }
    if (!n) break;
  }
  const comune = cfg.comune?.toLowerCase();
  const out = [];
  for (const it of found.values()) {
    if (comune && it.comune && it.comune.toLowerCase() !== comune) continue;
    const base = { key: `${sigla}:${it.extId}`, source: sigla, agency: cfg.agenzia, title: 'Immobile', ...it };
    const prev = ctx.prev.get(base.key);
    if (prev?.detailAt) base.price = prev.price;
    const l = await withDetail(base, ctx, async x => parseDetail((await getText(x.url)).text));
    if (comune && l.comune && l.comune.toLowerCase() !== comune) continue;
    out.push(l);
  }
  return out;
}
