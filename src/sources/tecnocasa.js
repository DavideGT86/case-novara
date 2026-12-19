// tecnocasa.it (copre anche tecnorete.it: stessi annunci).
// Elenco: <estates-index :estates="[...]" :pagination="{...}">, pagine successive con "/pag-N".
// Dettaglio: <estate-show-v1 :estate="{...}"> con box, posti auto e stato dell'immobile.
import { getText, vueProp, stripHtml, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';
import { withDetail } from './common.js';

export const name = 'tecnocasa';

export function parseList(html) {
  const estates = vueProp(html, 'estates-index', ':estates') ?? [];
  const pagination = vueProp(html, 'estates-index', ':pagination') ?? {};
  return {
    totalPages: pagination.total_pages ?? 1,
    items: estates.map(e => ({
      key: `tecnocasa:${e.id}`,
      source: name,
      agency: 'Tecnocasa',
      extId: String(e.id),
      title: (e.title || '').replace(/\s+in vendita$/i, ''),
      zona: e.subtitle ?? null,
      price: toInt(e.price),
      rooms: toInt(e.rooms),
      sqm: toInt(e.surface),
      url: e.detail_url,
      image: e.images?.[0]?.url?.card ?? null,
    })),
  };
}

export function parseDetail(html) {
  const e = vueProp(html, 'estate-show-v1', ':estate');
  if (!e) throw new Error('pagina senza :estate');
  const f = e.features ?? {};
  const box = Number(f.box ?? 0);
  const posti = Number(f.car_places ?? 0);
  const description = stripHtml(e.description);
  const building = e.energy_data?.building_state ?? null;
  return {
    price: e.numeric_price ?? toInt(e.price),
    sqm: e.numeric_surface ? Math.round(Number(e.numeric_surface)) : toInt(e.surface),
    address: e.address ?? null,
    garage: box > 0 || posti > 0 ? 1 : garageFromText(description),
    garageInfo: [box ? `${box} box` : null, posti ? `${posti} posto auto` : null].filter(Boolean).join(', ') || null,
    state: building ? building.toLowerCase() : stateFromText(description),
    description: description.slice(0, 1500),
    agency: e.agency?.address_light ? `Tecnocasa ${titleCase(e.agency.address_light)}` : 'Tecnocasa',
    publishedAt: e.last_published_at ? e.last_published_at.replace(' ', 'T') : null,
    floor: f.floor ?? null,
  };
}

const titleCase = s => s.toLowerCase().replace(/\b\p{L}/gu, c => c.toUpperCase());

export async function collect(cfg, ctx) {
  const out = [];
  for (const base of cfg.pagine) {
    const first = parseList((await getText(base)).text);
    const items = [...first.items];
    for (let p = 2; p <= first.totalPages; p++) items.push(...parseList((await getText(`${base}/pag-${p}`)).text).items);
    for (const it of items) out.push(await withDetail(it, ctx, async x => parseDetail((await getText(x.url)).text)));
  }
  return out;
}
