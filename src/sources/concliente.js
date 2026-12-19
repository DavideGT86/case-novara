// concliente.net: rete di 10 agenzie novaresi con un'unica pagina /vendita/ che elenca tutti gli immobili.
// Ogni blocco <div class="mk-text-block"> ha: logo dell'agenzia, "Comune | Zona", "Tipo - NNmq",
// "RIF. XXX", inizio descrizione e prezzo. Solo pochi immobili "in evidenza" hanno una scheda raggiungibile,
// quindi si usano i dati dell'elenco (box e stato si ricavano dall'inizio della descrizione).
import { getText, stripHtml, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';

export const name = 'concliente';

const AGENZIE = [
  ['alfa', 'Alfa Immobiliare'], ['bagnato', 'C.B. Immobili (Bagnato)'], ['icos', 'Icos Immobiliare'],
  ['marchio', 'Immobiliare Marchio'], ['novara-immobiliare', 'Novara Immobiliare'], ['olivieri', 'Olivieri Real Estate'],
  ['prospettive', 'Prospettive Casa'], ['provinelli', 'Provinelli RE'], ['vercelloni', 'Vercelloni Servizi Immobiliari'],
];
const agencyFromLogo = src => {
  const s = (src || '').toLowerCase();
  const hit = AGENZIE.find(([k]) => s.includes(k));
  return hit ? `${hit[1]} (Concliente)` : 'Concliente';
};

const ROOMS = { monolocale: 1, bilocale: 2, trilocale: 3, quadrilocale: 4 };
export function roomsFromType(tipo) {
  const t = (tipo || '').toLowerCase();
  const n = t.match(/(\d)\s*(?:o più\s*)?locali/);
  if (n) return Number(n[1]);
  const w = Object.keys(ROOMS).find(k => t.includes(k));
  return w ? ROOMS[w] : null;
}

export function parseList(html, base = 'https://concliente.net') {
  const items = new Map();
  const chunks = html.split('class="mk-text-block"').slice(1);
  // Il link (solo per gli immobili in evidenza) sta subito PRIMA del blocco di testo.
  const parts = html.split('class="mk-text-block"');
  chunks.forEach((c, idx) => {
    const block = c.split('<div class="clearboth">')[0];
    const rif = stripHtml((block.match(/<strong>\s*RIF\.\s*([^<]+)<\/strong>/i) ?? [])[1]);
    if (!rif || items.has(rif)) return;
    const loc = stripHtml((block.match(/<em>([\s\S]*?)<\/em>/) ?? [])[1]);
    const h3 = [...block.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map(m => stripHtml(m[1]));
    const tipo = h3[0] ?? '';
    const price = toInt((h3.find(h => /€/.test(h)) ?? '').replace(/€.*/, ''));
    const excerpt = stripHtml((block.match(/<\/strong>\s*-?([\s\S]*?)<\/p>/) ?? [])[1]);
    const [comune, zona] = loc.split('|').map(s => s.trim());
    const before = parts[idx].slice(-800);
    const href = (before.match(/<a href="(\/[^"]+-vendita-[^"]+)"/g) ?? []).pop()?.match(/"([^"]+)"/)?.[1];
    items.set(rif, {
      key: `concliente:${rif}`,
      source: name,
      agency: agencyFromLogo((block.match(/<img[^>]+src="([^"]+)"/) ?? [])[1]),
      extId: rif,
      title: tipo.replace(/\s*-\s*[\d.,]+\s*mq$/i, '') || 'Immobile',
      comune: comune || null,
      zona: [comune, zona].filter(Boolean).join(', ') || null,
      price,
      rooms: roomsFromType(tipo),
      sqm: toInt((tipo.match(/([\d.,]+)\s*mq/i) ?? [])[1]?.replace(/,\d+$/, '')),
      garage: garageFromText(excerpt),
      state: stateFromText(excerpt),
      description: excerpt,
      url: href ? base + encodeURI(decodeURI(href)) : `${base}/vendita/`,
      image: null,
      detailAt: new Date().toISOString(),
    });
  });
  return [...items.values()];
}

export async function collect(cfg) {
  const { text } = await getText(cfg.pagina);
  const all = parseList(text, new URL(cfg.pagina).origin);
  return cfg.comune ? all.filter(l => (l.comune || '').toLowerCase() === cfg.comune.toLowerCase()) : all;
}
