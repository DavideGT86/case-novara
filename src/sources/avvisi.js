// Avvisi email dei portali (Immobiliare.it, Idealista, Casa.it, Subito...).
// Le ricerche salvate sui portali mandano email a una casella Gmail dedicata; uno script Google Apps Script
// (apps-script/avvisi.gs) espone le email recenti come JSON a un indirizzo segreto (segreto GitHub ALERTS_URL).
// Qui si estraggono i link agli annunci e, dal testo vicino al link, prezzo, locali, mq, box e zona.
import { getText, getJson, htmlLines, decodeEntities, sleep } from '../http.js';
import { parseCaption } from './instagram.js';

export const name = 'avvisi';
export const keepDays = 30; // gli annunci restano "online" 30 giorni dall'avviso (l'email non dice quando spariscono)

export const PORTALI = [
  { id: 'immobiliare', nome: 'Immobiliare.it', re: /https?:\/\/(?:www\.)?immobiliare\.it\/annunci\/(\d+)/i },
  { id: 'idealista', nome: 'Idealista', re: /https?:\/\/(?:www\.)?idealista\.it\/immobile\/(\d+)/i },
  { id: 'casa', nome: 'Casa.it', re: /https?:\/\/(?:www\.)?casa\.it\/immobili\/(\d+)/i },
  { id: 'subito', nome: 'Subito', re: /https?:\/\/(?:www\.)?subito\.it\/[^\s"'<>]*?-(\d{6,})\.htm/i },
  { id: 'trovacasa', nome: 'Trovacasa', re: /https?:\/\/(?:www\.)?trovacasa\.it\/[^\s"'<>]*?annuncio[^\s"'<>]*?(\d{5,})/i },
  { id: 'wikicasa', nome: 'Wikicasa', re: /https?:\/\/(?:www\.)?wikicasa\.it\/[^\s"'<>]*?(\d{6,})/i },
];
const SENDER_DOMAINS = /immobiliare|idealista|casa\.it|subito|trovacasa|wikicasa|indomio|mioaffitto/i;

// Riconosce un annuncio in un URL, anche dentro un link di tracciamento (?url=..., /redirect/<base64>...).
export function findListing(href) {
  const candidates = [href];
  try { candidates.push(decodeURIComponent(href)); candidates.push(decodeURIComponent(decodeURIComponent(href))); } catch {}
  for (const m of [...href.matchAll(/[A-Za-z0-9_-]{40,}={0,2}/g), ...href.matchAll(/[A-Za-z0-9+]{8,}[A-Za-z0-9+/]{32,}={0,2}/g)]) {
    try { candidates.push(Buffer.from(m[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')); } catch {}
  }
  for (const c of candidates) for (const p of PORTALI) {
    const m = c.match(p.re);
    if (m) return { portale: p, id: m[1], url: m[0] };
  }
  return null;
}

// Segue un link di tracciamento fino all'annuncio (max 4 salti), senza scaricare la pagina finale.
async function resolve(href, cache) {
  if (cache[href] !== undefined) return cache[href];
  let url = href;
  for (let i = 0; i < 4; i++) {
    const hit = findListing(url);
    if (hit) { cache[href] = hit.url; return hit.url; }
    let res;
    try { res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) }); } catch { break; }
    const loc = res.headers.get('location');
    if (!loc) break;
    url = new URL(loc, url).href;
    await sleep(300);
  }
  cache[href] = null;
  return null;
}

// Blocchi dell'email: per ogni link, il testo del "riquadro" che lo contiene (cella di tabella o div).
export function extractBlocks(html) {
  const out = [];
  const re = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(re)) {
    const href = decodeEntities(m[1]);
    if (!/^https?:/.test(href)) continue;
    const at = m.index;
    // Riquadro: dalla cella/div che apre prima del link alla chiusura dopo, entro 2500 caratteri.
    const startCell = Math.max(html.lastIndexOf('<td', at), html.lastIndexOf('<table', at) + 1, at - 2500);
    let end = html.indexOf('</td>', at + m[0].length);
    if (end < 0 || end - at > 2500) end = at + 2500;
    const chunk = html.slice(startCell, end);
    const img = (chunk.match(/<img[^>]+src="(https:[^"]+)"/i) ?? [])[1] ?? null;
    out.push({ href, anchorText: htmlLines(m[2]).join(' '), text: htmlLines(chunk).join(' · '), image: img });
  }
  return out;
}

export function listingFromBlock(block, hit, msg) {
  const p = parseCaption(`${block.anchorText} · ${block.text}`);
  if (p.skip === 'venduto' || p.skip === 'affitto') return null;
  return {
    key: `avvisi:${hit.portale.id}:${hit.id}`,
    source: name,
    portale: hit.portale.nome,
    agency: `${hit.portale.nome} (avviso)`,
    extId: hit.id,
    title: p.title ?? 'Immobile',
    zona: p.zona ?? null,
    comune: p.comune ?? null,
    price: p.price ?? null,
    rooms: p.rooms ?? null,
    sqm: p.sqm ?? null,
    garage: p.garage ?? null,
    state: p.state ?? null,
    description: (block.anchorText + ' · ' + block.text).slice(0, 800),
    url: hit.url,
    image: block.image && !/logo|icon|pixel|spacer|track/i.test(block.image) ? block.image : null,
    publishedAt: msg.date ?? null,
    detailAt: msg.date ?? null,
  };
}

export async function collect(cfg, ctx) {
  const url = process.env.ALERTS_URL;
  if (!url) { ctx.log('  avvisi: ALERTS_URL non impostato, salto (vedi README, sezione Avvisi dei portali)'); return []; }
  const { json } = await getJson(url).catch(e => { throw new Error(e.message.replace(/key=[^&\s]+/, 'key=***')); });
  if (json.error) throw new Error(`script Gmail: ${json.error}`);
  const cache = (ctx.cache.avvisi ??= {});
  const out = new Map();
  for (const msg of json.messages ?? []) {
    if (!SENDER_DOMAINS.test(msg.from || '')) continue;
    for (const b of extractBlocks(msg.html || '')) {
      let hit = findListing(b.href);
      if (!hit && /click|track|link|redirect|email|mail|r\./i.test(new URL(b.href).host + new URL(b.href).pathname)) {
        const final = await resolve(b.href, cache);
        if (final) hit = findListing(final);
      }
      if (!hit) continue;
      const l = listingFromBlock(b, hit, msg);
      if (!l) continue;
      if (cfg.soloNovara && l.comune && l.comune !== 'Novara') continue;
      const prev = out.get(l.key);
      // Lo stesso annuncio compare più volte (foto, titolo, "vedi annuncio"): si tiene il blocco più ricco.
      if (!prev || (l.description.length > prev.description.length && l.price)) out.set(l.key, { ...prev, ...l, image: l.image ?? prev?.image ?? null });
    }
  }
  return [...out.values()];
}
