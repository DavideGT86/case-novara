// Instagram tramite l'API ufficiale di Meta (Business Discovery): legge i post pubblici
// di altri account professionali (Business/Creator). Servono:
//   IG_USER_ID       id del TUO account Instagram professionale (collegato a una Pagina Facebook)
//   IG_ACCESS_TOKEN  token dell'app Meta con permessi instagram_basic, instagram_manage_insights,
//                    pages_show_list, pages_read_engagement (Business Discovery li richiede)
// Le didascalie sono testo libero: prezzo, locali, mq, box, stato e zona si ricavano dal testo.
import { getJson } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';

export const name = 'instagram';

const ROOM_WORDS = { monolocale: 1, bilocale: 2, trilocale: 3, quadrilocale: 4, pentalocale: 5 };
export const ZONE_NOVARA = ["sant'agabio", 'porta mortara', 'san martino', 'sacro cuore', 'san paolo', 'bicocca', 'cittadella', 'villaggio dalmazia',
  'torrion quartara', 'veveri', 'vignale', "sant'andrea", 'san rocco', 'santa rita', "sant'antonio", 'pernate', 'olengo', 'lumellogno', 'pagliate', 'centro storico'];
// "centro" vale come zona solo se detto esplicitamente, non "vicino al centro" / "a pochi minuti dal centro".
const CENTRO = /\b(in\s+(pieno\s+)?centro|zona\s+centro|centralissim[oa])\b/;
const ALTRI_COMUNI = ['trecate', 'galliate', 'cameri', 'romentino', 'cerano', 'vespolate', 'bellinzago', 'oleggio', 'caltignaga', 'garbagna', 'nibbiola', 'granozzo', 'casalino', 'borgolavezzaro', 'momo', 'biandrate', 'briona', 'sozzago'];

const toNum = s => Number(String(s).replace(/\./g, '').replace(',', '.'));

// Testo "pulito": il grassetto/corsivo Unicode (𝗯𝗶𝗹𝗼𝗰𝗮𝗹𝗲) diventa testo normale, apostrofi tipografici diventano '.
export function cleanCaption(caption) {
  return (caption || '').normalize('NFKC').replace(/[\u2018\u2019\u02BC]/g, "'");
}

const PRICE_RE = /(?:€|euro)\s*([\d]{1,3}(?:[.\s]\d{3})+|\d{4,7})|([\d]{1,3}(?:[.]\d{3})+|\d{4,7})(?:,00)?\s*(?:€|euro)|\b(\d{2,3})\s*k\s*(?:€|euro)?\b|\b(\d{2,3})\.?000\b(?=\s*(?:€|euro))/g;

function prices(t) {
  const out = [];
  for (const m of t.matchAll(PRICE_RE)) {
    const v = m[1] ? toNum(m[1].replace(/\s/g, '')) : m[2] ? toNum(m[2]) : m[3] ? Number(m[3]) * 1000 : Number(m[4]) * 1000;
    if (v >= 15000 && v <= 5_000_000) out.push(v);
  }
  return out;
}

export function parseCaption(caption) {
  const raw = cleanCaption(caption);
  const t = raw.toLowerCase().replace(/\s+/g, ' ');
  // "venduto completo di arredo" descrive la vendita, non dice che la casa non c'è più.
  if (/\bvendut[oaie]\b(?!\s+(completo|completa|arredat|con\b|insieme|libero|libera))|\bsold\b|\baffittat[oa]\b/.test(t)) return { skip: 'venduto' };
  if (/\b(in affitto|affittasi|si affitta|in locazione|canone (mensile|di locazione)|al mese)\b|€\s*\/\s*mese/.test(t) && !/\bin vendita\b|\bvendesi\b/.test(t)) return { skip: 'affitto' };

  const ps = prices(t);
  // Post "gli immobili della settimana": più case numerate nello stesso post, non separabili in modo affidabile.
  if (new Set(ps).size >= 2 && /(^|\s)[1-3]\s*[—–-]\s/.test(t) && !/anzich[ée]|invece di|prima \d/.test(t)) return { skip: 'più annunci' };
  const price = ps[0] ?? null;

  // Tipologia: la prima che compare nel testo ("trilocale … trasformabile in quadrilocale" → trilocale).
  let word = null, at = Infinity;
  for (const w of Object.keys(ROOM_WORDS)) { const i = t.indexOf(w); if (i >= 0 && i < at) { at = i; word = w; } }
  const rooms = word ? ROOM_WORDS[word] : Number((t.match(/\b(\d)\s*(?:locali|vani)\b/) ?? [])[1]) || null;
  // Superficie della casa, non del giardino o del terreno.
  let sqm = null;
  for (const m of t.matchAll(/\b(\d{2,3})\s*(?:mq|m²|m2|metri quadr\w*)(?!\s*(?:di\s+)?(?:giardino|terreno|cortile|area verde))/g)) {
    // ...e nemmeno di deposito, cantina, box, terrazzo ("ampio deposito di 43 mq").
    if (/(deposit|cantin|magazzin|box|garage|terrazz|giardin|cortil|soffitt|mansard|tavern|portic|lastric)\w*[^.\n]{0,15}$/.test(t.slice(Math.max(0, m.index - 30), m.index))) continue;
    sqm = Number(m[1]); break;
  }
  // Zona: dal testo, poi dagli hashtag scritti attaccati (#SanPaolo, #SantAndrea), poi "in centro".
  const tags = new Set([...t.matchAll(/#([\p{L}\d_]+)/gu)].map(m => m[1].replace(/_/g, '')));
  const zonaNovara = ZONE_NOVARA.find(z => t.includes(z)) ?? ZONE_NOVARA.find(z => tags.has(z.replace(/[\s']/g, ''))) ?? (CENTRO.test(t) ? 'centro' : undefined);
  const comune = /\bnovara\b/.test(t) || zonaNovara ? 'Novara' : ALTRI_COMUNI.find(c => t.includes(c));
  const rif = (raw.match(/\brif\.?\s*:?\s*([A-Z]{1,3}\d{2,5})\b/i) ?? [])[1]?.toUpperCase() ?? null;
  // Un annuncio ha un prezzo, oppure almeno tipologia e (superficie o riferimento): così le battute ("budget di un bilocale") restano fuori.
  if (!price && !(rooms && (sqm || rif))) return { skip: 'non è un annuncio' };
  const comuneCap = comune ? comune[0].toUpperCase() + comune.slice(1) : null;
  return {
    title: word ? word[0].toUpperCase() + word.slice(1) : rooms ? `${rooms} locali` : 'Immobile',
    price, rooms, sqm, rif,
    comune: comuneCap,
    zona: [comuneCap, zonaNovara ? (zonaNovara === 'centro' ? 'Centro' : cap(zonaNovara)) : null].filter(Boolean).join(', ') || null,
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
    key: p.rif ? `instagram:${account}:${p.rif}` : `instagram:${m.id}`,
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

// Facebook spiega perché rifiuta il token: scaduto da solo o annullato (password, controllo di sicurezza) si risolvono in modo diverso.
// Si riportano solo frasi nostre, mai la risposta grezza.
export function motivoToken(msg) {
  const scaduto = msg.match(/session has expired on (.+?)\.? The current time/i) ?? msg.match(/session has expired on ([^."]+)/i);
  const perche = scaduto ? `scaduto (${scaduto[1].trim()}): se è durato poche ore non era quello esteso`
    : /checkpoint|confirm (your|their) identity|log in at www/i.test(msg) ? 'bloccato da Facebook: entra su facebook.com e conferma la tua identità'
      : /changed (their|your) password|session has been invalidated|security reasons|logged out/i.test(msg) ? 'annullato da Facebook (password cambiata, uscita o controllo di sicurezza)'
        : /not authorized|has not authorized/i.test(msg) ? "l'app Case Novara non è più autorizzata sull'account"
          : /request limit|too many calls/i.test(msg) ? null : 'non valido o scaduto';
  return perche ? `token Instagram ${perche}. Rigeneralo` : 'troppe richieste a Instagram, riprova più tardi';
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
      const seen = new Set();
      // I post arrivano dal più recente: se la stessa casa (stesso riferimento) è stata ripubblicata, vale l'ultimo post.
      for (const m of json.business_discovery?.media?.data ?? []) {
        if (m.timestamp && Date.parse(m.timestamp) < since) continue;
        const l = mapMedia(m, account, cfg);
        if (!l || seen.has(l.key)) continue;
        seen.add(l.key);
        out.push(l);
      }
    } catch (e) {
      // Non mostrare mai il token nei log o nelle notifiche.
      const msg = e.message.replace(token, '***');
      if (/HTTP 400|HTTP 401|HTTP 403/.test(msg) && /access_token|OAuth|190/.test(msg)) throw new Error(motivoToken(msg));
      errors.push(`@${account}: ${msg.replace(/access_token=[^&\s]+/, 'access_token=***')}`);
    }
  }
  if (errors.length === cfg.account.length) throw new Error(errors.join(' | '));
  return out;
}
