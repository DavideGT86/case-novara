// Instagram tramite l'API ufficiale di Meta (Business Discovery): legge i post pubblici
// di altri account professionali (Business/Creator). Servono:
//   IG_USER_ID       id del TUO account Instagram professionale (collegato a una Pagina Facebook)
//   IG_ACCESS_TOKEN  token dell'app Meta con permessi instagram_basic e pages_show_list
// Le didascalie sono testo libero: prezzo, locali, mq, box, stato e zona si ricavano dal testo.
import { getJson } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';

export const name = 'instagram';

const ROOM_WORDS = { monolocale: 1, bilocale: 2, trilocale: 3, quadrilocale: 4, pentalocale: 5 };
export const ZONE_NOVARA = ["sant'agabio", 'porta mortara', 'san martino', 'sacro cuore', 'san paolo', 'bicocca', 'cittadella', 'villaggio dalmazia',
  'torrion quartara', 'veveri', 'vignale', "sant'andrea", 'san rocco', 'santa rita', "sant'antonio", 'pernate', 'olengo', 'lumellogno', 'pagliate', 'centro storico', 'centro'];
const ALTRI_COMUNI = ['trecate', 'galliate', 'cameri', 'romentino', 'cerano', 'vespolate', 'bellinzago', 'oleggio', 'caltignaga', 'garbagna', 'nibbiola', 'granozzo', 'casalino', 'borgolavezzaro', 'momo', 'biandrate', 'briona', 'sozzago'];

const toNum = s => Number(String(s).replace(/\./g, '').replace(',', '.'));

export function parseCaption(caption) {
  const raw = caption || '';
  const t = raw.toLowerCase().replace(/\s+/g, ' ');
  if (/\bvendut[oaie]\b|\bsold\b|\baffittat[oa]\b/.test(t)) return { skip: 'venduto' };
  if (/\b(affitto|in locazione|canone)\b/.test(t) && !/\bvendita\b|\bin vendita\b/.test(t)) return { skip: 'affitto' };

  let price = null;
  for (const m of t.matchAll(/(?:€|euro)\s*([\d]{1,3}(?:[.\s]\d{3})+|\d{4,7})|([\d]{1,3}(?:[.]\d{3})+|\d{4,7})(?:,00)?\s*(?:€|euro)|\b(\d{2,3})\s*k\s*(?:€|euro)?\b|\b(\d{2,3})\.?000\b(?=\s*(?:€|euro))/g)) {
    const v = m[1] ? toNum(m[1].replace(/\s/g, '')) : m[2] ? toNum(m[2]) : m[3] ? Number(m[3]) * 1000 : Number(m[4]) * 1000;
    if (v >= 15000 && v <= 5_000_000) { price = v; break; }
  }
  const word = Object.keys(ROOM_WORDS).find(w => t.includes(w));
  const rooms = word ? ROOM_WORDS[word] : Number((t.match(/\b(\d)\s*(?:locali|vani)\b/) ?? [])[1]) || null;
  const sqm = Number((t.match(/\b(\d{2,3})\s*(?:mq|m²|m2|metri quadr)/) ?? [])[1]) || null;
  const zonaNovara = ZONE_NOVARA.find(z => t.includes(z));
  const comune = /\bnovara\b/.test(t) || zonaNovara ? 'Novara' : ALTRI_COMUNI.find(c => t.includes(c));
  const rif = (raw.match(/\brif\.?\s*:?\s*([A-Z]{1,3}\d{2,5})\b/i) ?? [])[1]?.toUpperCase() ?? null;
  const looksLikeListing = price || rooms || sqm;
  if (!looksLikeListing) return { skip: 'non è un annuncio' };
  return {
    title: word ? word[0].toUpperCase() + word.slice(1) : rooms ? `${rooms} locali` : 'Immobile',
    price, rooms, sqm, rif,
    comune: comune ? comune[0].toUpperCase() + comune.slice(1) : null,
    zona: [comune ? comune[0].toUpperCase() + comune.slice(1) : null, zonaNovara && zonaNovara !== 'centro' ? cap(zonaNovara) : zonaNovara].filter(Boolean).join(', ') || null,
    garage: garageFromText(raw),
    state: stateFromText(raw),
    description: raw.replace(/\s+/g, ' ').slice(0, 1500),
  };
}

const cap = s => s.replace(/(^|[\s'])\S/g, c => c.toUpperCase());

export function mapMedia(m, account, opts = {}) {
  const p = parseCaption(m.caption);
  if (p.skip) return null;
  if (opts.soloNovara && p.comune !== 'Novara') return null;
  return {
    key: `instagram:${m.id}`,
    source: name,
    agency: `Instagram @${account}`,
    extId: p.rif ?? m.id,
    title: p.title,
    zona: p.zona,
    price: p.price,
    rooms: p.rooms,
    sqm: p.sqm,
    garage: p.garage,
    state: p.state,
    description: p.description,
    url: m.permalink,
    image: m.media_type === 'VIDEO' ? m.thumbnail_url ?? null : m.media_url ?? null,
    publishedAt: m.timestamp ?? null,
    detailAt: m.timestamp ?? null,
  };
}

export async function collect(cfg) {
  const userId = process.env.IG_USER_ID;
  const token = process.env.IG_ACCESS_TOKEN;
  if (!userId || !token) throw new Error('mancano IG_USER_ID / IG_ACCESS_TOKEN (vedi README, sezione Instagram)');
  const version = cfg.versioneApi ?? 'v27.0';
  const since = Date.now() - (cfg.giorni ?? 45) * 86400e3;
  const out = [];
  const errors = [];
  for (const account of cfg.account) {
    const fields = `business_discovery.username(${account}){username,media.limit(${cfg.postPerAccount ?? 30}){id,caption,permalink,timestamp,media_type,media_url,thumbnail_url}}`;
    const url = `https://graph.facebook.com/${version}/${userId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`;
    try {
      const { json } = await getJson(url);
      for (const m of json.business_discovery?.media?.data ?? []) {
        if (m.timestamp && Date.parse(m.timestamp) < since) continue;
        const l = mapMedia(m, account, cfg);
        if (l) out.push(l);
      }
    } catch (e) {
      // Non mostrare mai il token nei log o nelle notifiche.
      const msg = e.message.replace(token, '***');
      if (/HTTP 400|HTTP 401|HTTP 403/.test(msg) && /access_token|OAuth|190/.test(msg)) throw new Error('token Instagram non valido o scaduto: rigeneralo');
      errors.push(`@${account}: ${msg.replace(/access_token=[^&\s]+/, 'access_token=***')}`);
    }
  }
  if (errors.length === cfg.account.length) throw new Error(errors.join(' | '));
  return out;
}
