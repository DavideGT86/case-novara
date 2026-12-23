// lacittaimmobiliare.it: elenco /annunci?page=N con blocchi "row row-annunci" (vendite e affitti insieme),
// scheda /annuncio/<id>/<slug> con "Stato Immobile", "Piano"... (etichetta e valore su righe successive).
import { LETTORE, getText, htmlLines, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';
import { withDetail, readPages, valueAfter } from './common.js';

export const name = 'lacitta';

export function parseList(html) {
  return html.split('row row-annunci').slice(1).map(c => {
    const url = c.match(/href="([^"]*\/annuncio\/(\d+)\/[^"]*)"/);
    const block = cls => htmlLines((c.match(new RegExp(`class="${cls}[^"]*">([\\s\\S]*?)</div>`)) ?? [])[1] ?? '').join(' ');
    const head = htmlLines((c.match(/<h3>([\s\S]*?)<\/h3>/) ?? [])[1] ?? '').join(' '); // "3 locali/Attico - Novara(NO)"
    const m = head.match(/^(.*?) - ([^-(]+)\(/);
    if (!url || !m || !/vendit/i.test(block('contratto'))) return null;
    const tipo = m[1];
    const locali = tipo.match(/4 o più|[1-3](?= local)/i)?.[0];
    return {
      key: `lacitta:${url[2]}`, source: name, agency: 'La Città Immobiliare',
      extId: block('codice_annuncio') || url[2],
      title: tipo.replace(/\//g, ', '), comune: m[2].trim(), zona: m[2].trim(),
      price: toInt((block('prezzo').match(/€\s*([\d.]+)/) ?? [])[1]),
      rooms: locali ? parseInt(locali, 10) : null,
      sqm: toInt((block('superficie').match(/(\d+)/) ?? [])[1]),
      url: url[1], image: (c.match(/<img[^>]+src="([^"]+)"/) ?? [])[1] ?? null,
      description: block('descrizione').replace(/\s*\[\.\.\.\].*$/, ''),
    };
  }).filter(Boolean);
}

export function parseDetail(html) {
  const lines = htmlLines(html);
  const end = lines.findIndex(l => l === 'Superficie');
  const start = lines.findIndex(l => l === 'Vendite');
  if (start < 0 || end < start) throw new Error('scheda senza descrizione');
  const description = lines.slice(start + 1, end).join(' ');
  const facts = lines.slice(end, lines.indexOf('Richiedi informazioni') > end ? lines.indexOf('Richiedi informazioni') : end + 80);
  return {
    garage: garageFromText(description),
    state: valueAfter(facts, 'Stato Immobile')?.toLowerCase() ?? stateFromText(description),
    floor: valueAfter(facts, 'Piano'),
    description: description.slice(0, 1500),
  };
}

export async function collect(cfg, ctx) {
  const items = await readPages(cfg.maxPagine ?? 15, async p => (await getText(`${cfg.pagina}?page=${p + 1}`, LETTORE)).text, html => {
    const l = parseList(html);
    // Una pagina di soli affitti non deve fermare la lettura: si tiene un segnaposto.
    return l.length || !html.includes('row row-annunci') ? l : [{ key: `vuota:${html.length}` }];
  });
  const out = [];
  for (const it of items.filter(l => l.comune === 'Novara')) {
    const d = await withDetail(it, ctx, async x => parseDetail((await getText(x.url, LETTORE)).text));
    // Anche con i dati già letti vince la descrizione completa, non l'estratto dell'elenco.
    const prev = ctx.prev.get(it.key)?.description;
    out.push(prev && prev.length > (d.description ?? '').length ? { ...d, description: prev } : d);
  }
  return out;
}
