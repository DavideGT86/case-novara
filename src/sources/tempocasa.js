// tempocasa.it: elenco HTML con "?page=N", dettaglio con JSON-LD RealEstateListing.
// Il box non è un campo: si ricava dalla descrizione.
import { getText, htmlLines, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';
import { withDetail } from './common.js';

export const name = 'tempocasa';

export function parseList(html, pageUrl) {
  const origin = new URL(pageUrl).origin;
  const path = new URL(pageUrl).pathname.replace(/\/$/, '');
  const chunks = html.split('<div class="foto-card-container">').slice(1);
  const items = [];
  for (const c of chunks) {
    const href = c.match(/href="([^"]+\/(\d+))"/);
    if (!href || !href[1].startsWith(path)) continue;
    const text = htmlLines(c.split('foto-card-container')[0]).join(' ');
    const img = c.match(/<img[^>]+class="foto-card"[^>]+src="([^"]+)"/) ?? c.match(/src="(https:\/\/cdn\.tempocasa[^"]+)"/);
    const title = (text.match(/([A-ZÀ-Ü][\wÀ-ü\s/-]+?) in Vendita a ([\wÀ-ü' -]+?)(?=\s+\d|$)/) ?? [])[1];
    items.push({
      key: `tempocasa:${href[2]}`,
      source: name,
      agency: 'Tempocasa',
      extId: href[2],
      title: title ?? href[1].split('/').at(-2).replace(/-/g, ' '),
      zona: 'Novara',
      price: toInt((text.match(/([\d.]+)\s*€/) ?? [])[1]),
      rooms: toInt((text.match(/(\d+)\s*locali/i) ?? [])[1]),
      sqm: toInt((text.match(/(\d+)\s*mq/i) ?? [])[1]),
      url: origin + href[1],
      image: img?.[1] ?? null,
    });
  }
  return items;
}

export function parseDetail(html) {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => {
    try { return JSON.parse(m[1]); } catch { return null; }
  });
  const ld = blocks.find(b => b?.['@type'] === 'RealEstateListing');
  if (!ld) throw new Error('pagina senza RealEstateListing');
  const me = ld.mainEntity ?? {};
  const description = (ld.description ?? '').replace(/\s+/g, ' ').trim();
  const desc = description.split(/Chiamaci e fissa|LE NOSTRE CASE SONO/i)[0];
  const office = (description.match(/Tempocasa ([A-Z][\w ]+?) -/) ?? [])[1];
  return {
    price: toInt(ld.offers?.price),
    sqm: toInt(me.floorSize?.value),
    rooms: toInt(me.numberOfRooms),
    garage: garageFromText(desc),
    state: stateFromText(desc),
    description: desc.slice(0, 1500),
    agency: office ? `Tempocasa ${office}` : 'Tempocasa',
    publishedAt: ld.datePublished ?? null,
  };
}

export async function collect(cfg, ctx) {
  const seen = new Set();
  const items = [];
  for (let p = 1; p <= (cfg.maxPagine ?? 20); p++) {
    const url = p === 1 ? cfg.pagina : `${cfg.pagina}?page=${p}`;
    const page = parseList((await getText(url)).text, cfg.pagina).filter(i => !seen.has(i.key));
    if (!page.length) break;
    page.forEach(i => { seen.add(i.key); items.push(i); });
  }
  const out = [];
  for (const it of items) out.push(await withDetail(it, ctx, async x => parseDetail((await getText(x.url)).text)));
  return out;
}
