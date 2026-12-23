// Siti WordPress con tema Houzez (es. Passarella, Savasta): API pubblica /wp-json/wp/v2/properties,
// tutti i dati già strutturati, niente schede da aprire. SIM usa lo stesso tema ma ha campi suoi (sim.js).
import { LETTORE, getJson, stripHtml, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';

export const name = 'houzez';

const FIELDS = 'id,date,modified,link,title,content,property_meta,class_list,_links,_embedded';
const cap = s => s.replace(/(^|[\s'])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

export function mapProperty(p, cfg) {
  const sigla = cfg.sigla ?? name;
  // Alcuni siti ripetono il prefisso: "property_city-property_city-novara".
  const terms = tax => (p.class_list ?? []).filter(c => c.startsWith(`property_${tax}-`)).map(c => c.replace(new RegExp(`^(property_${tax}-)+`), ''));
  if (!terms('status').some(s => /^(vendita|for-sale)$/.test(s))) return null;
  if ([...terms('status'), ...terms('label')].some(s => /vendut|sold|affitt/.test(s))) return null;
  if (terms('type').some(t => /^terreno/.test(t))) return null;
  const comuni = cfg.comuni ?? ['novara'];
  const citta = terms('city').find(c => comuni.includes(c));
  if (!citta) return null;
  const meta = k => { const v = p.property_meta?.[k]; return (Array.isArray(v) ? v[0] : v) || null; };
  const description = stripHtml(p.content?.rendered);
  const title = stripHtml(p.title?.rendered);
  const text = `${title}. ${description}`;
  const area = terms('area')[0]?.replace(/-/g, ' ').replace(/^sant(?=a(gabio|ntonio|ndrea)$)/, "sant'") ?? (citta === 'novara' ? null : citta);
  const box = meta('fave_property_garage');
  const trattativa = terms('label').some(s => /trattativa/.test(s));
  return {
    key: `${sigla}:${p.id}`,
    source: sigla,
    agency: cfg.agenzia,
    extId: meta('fave_property_id') ?? String(p.id),
    title: title + (trattativa ? ' (in trattativa)' : ''),
    zona: area ? `Novara, ${cap(area)}` : 'Novara',
    address: meta('fave_property_address'),
    price: toInt(meta('fave_property_price')),
    rooms: toInt(meta('fave_property_rooms')),
    sqm: toInt(meta('fave_property_size')),
    garage: Number(box) > 0 ? 1 : garageFromText(text),
    state: stateFromText(text),
    description: description.slice(0, 1500),
    url: p.link,
    image: p._embedded?.['wp:featuredmedia']?.[0]?.source_url ?? null,
    publishedAt: p.date ?? null,
    detailAt: p.modified ?? null,
  };
}

export async function collect(cfg) {
  const out = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const { json, headers } = await getJson(`${cfg.base}/wp-json/wp/v2/properties?per_page=100&page=${page}&_embed=wp:featuredmedia&_fields=${FIELDS}`, LETTORE);
    pages = Number(headers.get('x-wp-totalpages') ?? 1);
    for (const p of json) { const l = mapProperty(p, cfg); if (l) out.push(l); }
  }
  return out;
}
