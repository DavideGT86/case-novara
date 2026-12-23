// novariaimmobiliare.it: elenco /immobili/?contratto=vendita-residenziale&pagina=N con card <article class="nov-card">,
// scheda con "Descrizione" e "Dettagli" (etichetta e valore su righe successive).
import { LETTORE, getText, htmlLines, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';
import { withDetail, readPages, valueAfter } from './common.js';

export const name = 'novaria';

const PAROLE = { monolocale: 1, bilocale: 2, trilocale: 3, quadrilocale: 4 };
// "Trilocale con box", "2 vani arredato", "3V+DD.SS.": alcune card non scrivono i locali a parte.
export const roomsFromTitle = t => PAROLE[(t.match(/\b(mono|bi|tri|quadri)locale/i) ?? [])[0]?.toLowerCase()] ?? toInt((t.match(/\b(\d)\s*(?:vani|v\b)/i) ?? [])[1]);

export function parseList(html) {
  return html.split(/<article class="nov-card/).slice(1).map(c => {
    const card = c.split('</article>')[0];
    const url = card.match(/href="([^"]+\/immobili\/([^"/]+)\/)"/);
    const lines = htmlLines(card);
    const title = htmlLines((card.match(/class="nov-card__title">([\s\S]*?)<\/h3>/) ?? [])[1] ?? '')[0] ?? '';
    const loc = htmlLines((card.match(/class="nov-card__loc">([\s\S]*?)<\/p>/) ?? [])[1] ?? '').join(' ');
    const text = lines.join(' ');
    if (!url) return null;
    const quartiere = (loc.match(/^(.+), Novara$/) ?? [])[1];
    return {
      key: `novaria:${url[2]}`, source: name, agency: 'Novaria Servizi Immobiliari',
      extId: (title.match(/^Rif\.\s*(\S+)/) ?? [])[1] ?? url[2],
      title: title.replace(/^Rif\.\s*(E\s)?\S+\s*/, ''),
      comune: /(^|, )Novara$/.test(loc) ? 'Novara' : loc,
      zona: quartiere ? `Novara, ${quartiere}` : loc,
      price: toInt((text.match(/([\d.]+)\s*€/) ?? [])[1]),
      rooms: toInt((text.match(/(\d+)\s*local/i) ?? [])[1]) ?? roomsFromTitle(title),
      sqm: toInt((text.match(/(\d+)\s*m²/) ?? [])[1]),
      url: url[1], image: (card.match(/<img[^>]+src="([^"]+)"/) ?? [])[1] ?? null,
    };
  }).filter(Boolean);
}

export function parseDetail(html) {
  const lines = htmlLines(html);
  const i = lines.indexOf('Descrizione');
  const j = lines.indexOf('Dettagli', i);
  if (i < 0 || j < 0) throw new Error('scheda senza Descrizione/Dettagli');
  const title = lines.find(l => /^Rif\. /.test(l)) ?? '';
  const description = lines.slice(i + 1, j).join(' ');
  const details = lines.slice(j);
  const box = valueAfter(details, 'Box') ?? valueAfter(details, 'Garage') ?? valueAfter(details, 'Posto auto');
  return {
    address: valueAfter(details, 'Indirizzo'),
    garage: box && /^(sì|si|\d|singol|doppi)/i.test(box) && box !== '0' ? 1 : garageFromText(`${title}. ${description}`),
    state: valueAfter(details, 'Condizioni')?.toLowerCase() ?? stateFromText(description),
    description: description.slice(0, 1500),
  };
}

export async function collect(cfg, ctx) {
  const items = (await readPages(cfg.maxPagine ?? 10, async p => (await getText(`${cfg.pagina}&pagina=${p + 1}`, LETTORE)).text, parseList))
    .filter(l => l.comune === 'Novara');
  const out = [];
  for (const it of items) out.push(await withDetail(it, ctx, async x => parseDetail((await getText(x.url, LETTORE)).text)));
  return out;
}
