// mondocasaitalia.it (Costruzioni Novaresi, gestionale Gestim ma con un modello diverso da gestim.js):
// elenco /p/gli-immobili.html, poi ?p=1, ?p=2...; link /i/<id>--vendita-<tipo>-<comune>.html;
// scheda con etichetta e valore su righe successive.
import { LETTORE, getText, htmlLines, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';
import { withDetail, readPages, valueAfter } from './common.js';

export const name = 'mondocasa';

const LOCALI = { 1: 'Monolocale', 2: 'Bilocale', 3: 'Trilocale', 4: 'Quadrilocale' };

export function parseList(html) {
  return html.split('<li class="listing').slice(1).map(c => {
    const url = c.match(/href="([^"]*\/i\/(\d+)--([a-z0-9-]+)\.html)"/);
    if (!url) return null;
    const lines = htmlLines(c);
    const cod = lines.findIndex(l => /^Cod\./.test(l));
    const luogo = lines[cod + 2] ?? ''; // "Novara - S.Agabio - S. Rocco"
    const [comune, ...zona] = luogo.split(' - ');
    return {
      key: `mondocasa:${url[2]}`, source: name, agency: 'Mondocasa Italia',
      vendita: url[3].startsWith('vendita-'),
      extId: (lines[cod] ?? '').replace(/^Cod\.\s*/, '') || url[2],
      title: lines[cod + 1] ?? 'Immobile', comune, zona: zona.length ? `${comune}, ${zona.join(' - ')}` : comune,
      price: toInt((lines.find(l => /^€\s*[\d.]+$/.test(l)) ?? '')),
      sqm: toInt((lines.find(l => /^\d+ mq$/.test(l)) ?? '')),
      url: url[1], image: (c.match(/https:\/\/cdn[^"'\s]+\.(?:jpe?g|png|webp)/i) ?? [])[0] ?? null,
    };
  }).filter(Boolean);
}

export function parseDetail(html) {
  const lines = htmlLines(html);
  const a = lines.findIndex(l => /^Codice:/.test(l));
  const b = lines.findIndex(l => l === 'Informazioni immobile');
  if (b < 0) throw new Error('scheda senza Informazioni immobile');
  const description = lines.slice(a + 1, b).join(' ');
  const info = lines.slice(b);
  const box = valueAfter(info, 'Box') ?? valueAfter(info, 'Garage');
  return {
    rooms: toInt(valueAfter(info, 'Locali')),
    garage: box && !/^(no|assente|0)$/i.test(box) ? 1 : garageFromText(description),
    state: valueAfter(info, 'Stato conservazione')?.toLowerCase() ?? stateFromText(description),
    floor: valueAfter(info, 'Piano'),
    description: description.slice(0, 1500),
  };
}

export async function collect(cfg, ctx) {
  const items = (await readPages(cfg.maxPagine ?? 10, async p => (await getText(p ? `${cfg.pagina}?p=${p}` : cfg.pagina, LETTORE)).text, parseList))
    .filter(l => l.vendita && l.comune === 'Novara');
  const out = [];
  for (const { vendita, ...it } of items) {
    const l = await withDetail(it, ctx, async x => parseDetail((await getText(x.url, LETTORE)).text));
    out.push({ ...l, title: l.title === 'Appartamento' && LOCALI[l.rooms] || l.title }); // "Trilocale" dice di più di "Appartamento"
  }
  return out;
}
