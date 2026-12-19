// simimmobiliare.it: WordPress con tema Houzez, API pubblica /wp-json/wp/v2/properties.
// Tutti i dati sono già strutturati: niente pagine di dettaglio da aprire.
import { getJson, stripHtml, decodeEntities, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';

export const name = 'sim';

const FIELDS = 'id,date,modified,link,title,content,property_meta,class_list,yoast_head_json';
const m = (meta, k) => (Array.isArray(meta?.[k]) ? meta[k][0] : meta?.[k]) ?? null;

export function mapProperty(p, citta = 'novara') {
  const cls = p.class_list ?? [];
  if (!cls.includes('property_status-vendita')) return null;
  if (citta && !cls.includes(`property_city-${citta}`)) return null;
  const meta = p.property_meta ?? {};
  const description = stripHtml(p.content?.rendered).slice(0, 1500);
  const garageRaw = m(meta, 'fave_property_garage');
  const stato = m(meta, 'fave_stato-immobile');
  const area = cls.find(c => c.startsWith('property_area-'))?.slice('property_area-'.length).replace(/-/g, ' ');
  const type = cls.find(c => c.startsWith('property_type-'))?.slice('property_type-'.length);
  return {
    key: `sim:${p.id}`,
    source: name,
    agency: 'SIM Immobiliare',
    extId: m(meta, 'fave_property_id') ?? String(p.id),
    title: capitalize(decodeEntities(p.title?.rendered ?? '').toLowerCase().replace(/\s+in vendita.*$/, '')) || type,
    zona: area ? `Novara, ${capitalize(area)}` : 'Novara',
    address: m(meta, 'fave_property_map_address') ?? m(meta, 'fave_property_address'),
    price: toInt(m(meta, 'fave_property_price')),
    rooms: toInt(m(meta, 'fave_property_rooms')),
    sqm: toInt(m(meta, 'fave_property_size')),
    garage: simGarage(garageRaw, description),
    garageInfo: garageRaw || null,
    state: stato ? stato.toLowerCase().replace(/\s*stato$/, '') : stateFromText(description), // es. ottimo, buono, discreto, originale, da ristrutturare
    description,
    url: p.link,
    image: p.yoast_head_json?.og_image?.[0]?.url ?? null,
    publishedAt: p.date ?? null,
    floor: m(meta, 'fave_piano'),
    detailAt: p.modified ?? null,
  };
}

// Valori visti: Box Singolo/Doppio/Triplo, Posto auto coperto/scoperto/condominiale, Box a parte, Nessuno.
export function simGarage(raw, description) {
  if (!raw) return garageFromText(description);
  if (/nessun|^no$|assente/i.test(raw)) return 0;
  if (/a parte|scoperto|condominiale/i.test(raw)) return null; // da verificare: non è un box incluso
  return /box|coperto|garage/i.test(raw) ? 1 : null;
}

const capitalize = s => (s ? s[0].toUpperCase() + s.slice(1) : s);

export async function collect(cfg) {
  const out = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const { json, headers } = await getJson(`${cfg.base}/wp-json/wp/v2/properties?per_page=100&page=${page}&_fields=${FIELDS}`);
    pages = Number(headers.get('x-wp-totalpages') ?? 1);
    for (const p of json) {
      const l = mapProperty(p, cfg.citta);
      if (l) out.push(l);
    }
  }
  return out;
}
