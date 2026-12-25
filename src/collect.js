// Un giro di raccolta: legge le agenzie, aggiorna docs/data.json, notifica le novità.
//   node src/collect.js             raccolta + notifiche
//   node src/collect.js --no-notify  raccolta, le notifiche vengono solo stampate
//   node src/collect.js --solo-pc    solo le agenzie che bloccano GitHub (soloPC): la usa l'attività pianificata del PC
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { setDelay, setVerbose } from './http.js';
import { matches, prefilter } from './match.js';
import { describe, send } from './notify.js';
import { checkSource, updateHealth } from './health.js';
import * as tecnocasa from './sources/tecnocasa.js';
import * as sim from './sources/sim.js';
import * as tempocasa from './sources/tempocasa.js';
import * as malquati from './sources/malquati.js';
import * as instagram from './sources/instagram.js';
import * as concliente from './sources/concliente.js';
import * as consorzio from './sources/consorzio.js';
import * as gestim from './sources/gestim.js';
import * as getrix from './sources/getrix.js';
import * as houzez from './sources/houzez.js';
import * as novaria from './sources/novaria.js';
import * as lacitta from './sources/lacitta.js';
import * as mondocasa from './sources/mondocasa.js';
import * as remax from './sources/remax.js';
import * as avvisi from './sources/avvisi.js';

// Lettori disponibili. In config.json ogni sorgente usa il lettore col suo nome,
// oppure quello indicato in "tipo" (es. "artekasa": { "tipo": "gestim", ... }).
const READERS = Object.fromEntries([tecnocasa, sim, tempocasa, malquati, instagram, concliente, consorzio, gestim, getrix, houzez, novaria, lacitta, mondocasa, remax, avvisi].map(m => [m.name, m]));
const KEEP_DAYS = Object.fromEntries(Object.values(READERS).filter(m => m.keepDays).map(m => [m.name, m.keepDays]));

// Stesso immobile su un portale e sul sito di un'agenzia: stessi locali, prezzo entro l'1%, mq entro 3.
export function sameHome(a, b) {
  if (!a.price || !b.price || !a.sqm || !b.sqm) return false;
  if (a.rooms && b.rooms && a.rooms !== b.rooms) return false;
  return Math.abs(a.price - b.price) <= a.price * 0.01 && Math.abs(a.sqm - b.sqm) <= 3;
}
// Quale sito corrisponde a un account Instagram (il nome della sorgente in config.json).
const IG_SITE = [[/^tempocasa/, 'tempocasa'], [/^sim_/, 'sim'], [/^malquati/, 'malquati'], [/^tecnocasa/, 'tecnocasa']];

// Il post Instagram e l'annuncio sul sito della stessa agenzia sono la stessa casa se coincidono
// prezzo (entro l'1%) e locali, e i mq quando ci sono tutti e due. Se i candidati sono più d'uno, nessuno.
export function siteTwin(ig, candidates) {
  const account = (ig.agency || '').replace(/^Instagram @/, '');
  const site = IG_SITE.find(([re]) => re.test(account))?.[1];
  if (!site || !ig.price) return null;
  const found = candidates.filter(x => x.source === site && x.price && Math.abs(x.price - ig.price) <= ig.price * 0.01
    && (!ig.rooms || !x.rooms || x.rooms === ig.rooms) && (!ig.sqm || !x.sqm || Math.abs(x.sqm - ig.sqm) <= 5)
    && (ig.rooms || ig.sqm));
  return found.length === 1 ? found[0] : null;
}
const DATA = new URL('../docs/data.json', import.meta.url);
const log = (...a) => console.log(...a);

const readJson = async (u, fallback) => { try { return JSON.parse(await readFile(u, 'utf8')); } catch { return fallback; } };

export async function run({ notify = true } = {}) {
  const cfg = await readJson(new URL('../config.json', import.meta.url));
  setDelay(cfg.delayMs ?? 1500);
  setVerbose(process.argv.includes('--verbose') || !!process.env.CI);
  const db = await readJson(DATA, { listings: [], notified: [], runs: [] });
  const firstRun = db.listings.length === 0;
  const prev = new Map(db.listings.map(l => [l.key, l]));
  const now = new Date().toISOString();
  const ctx = { prev, prefilter: prefilter(cfg.prefiltro), log, cache: db.cache ?? {} };
  const status = {};
  const seenNow = new Map();
  const problems = {};

  for (const [key, conf] of Object.entries(cfg.sorgenti)) {
    const reader = READERS[conf.tipo ?? key];
    if (!reader) { log(`? ${key}: lettore "${conf.tipo ?? key}" sconosciuto`); continue; }
    const src = { name: key, collect: reader.collect };
    const sc = { ...conf, sigla: key };
    if (!sc?.attivo) continue;
    if (sc.soloPC && process.env.CI) { log(`- ${src.name}: saltato su GitHub (solo dal PC)`); continue; }
    if (!sc.soloPC && process.argv.includes('--solo-pc')) continue; // le altre le legge già GitHub
    const t0 = Date.now();
    log(`… ${src.name}`);
    let items = [];
    try {
      items = await src.collect(sc, ctx);
      items.forEach(i => seenNow.set(i.key, i));
      status[src.name] = { ok: true, count: items.length, ms: Date.now() - t0 };
    } catch (e) {
      status[src.name] = { ok: false, error: e.message, ...(e.temporaneo ? { temporaneo: true } : {}) };
    }
    problems[src.name] = checkSource(src.name, status[src.name], items, db.runs ?? []);
    // Una sorgente con 0 annunci o dati rotti non deve far sparire i suoi annunci dalla pagina.
    if (problems[src.name] && status[src.name].ok) status[src.name] = { ...status[src.name], suspect: true };
    log(`${problems[src.name] ? '✗' : '✓'} ${src.name}: ${items.length} annunci${problems[src.name] ? ` — ${problems[src.name]}` : ''}`);
  }

  // Promemoria delle scadenze (es. token): notifica a 30, 7 e 1 giorno, una volta per soglia.
  const reminders = { ...(db.reminders ?? {}) };
  for (const s of cfg.scadenze ?? []) {
    const days = Math.ceil((Date.parse(s.data) - Date.now()) / 86400e3);
    const soglia = [1, 7, 30].find(t => days <= t);
    const key = `${s.nome}|${s.data}`;
    if (soglia && reminders[key] !== soglia) {
      reminders[key] = soglia;
      await send([{ title: `⏰ ${s.nome}: scade ${days <= 0 ? 'oggi' : `tra ${days} giorni`}`, body: s.cosa ?? '', url: '', tags: 'alarm_clock', priority: '4' }], { dry: !notify, log });
    }
  }

  const { health, msgs: healthMsgs } = updateHealth(db.health, problems, status);
  if (healthMsgs.length) await send(healthMsgs.map(m => ({ ...m, tags: 'warning', priority: '5' })), { dry: !notify, log });

  // Unisci: i nuovi prendono firstSeen = ora; quelli spariti restano, segnati come non attivi,
  // ma solo se la loro sorgente ha funzionato (un sito giù non deve "cancellare" i suoi annunci).
  const listings = [];
  for (const [key, l] of seenNow) {
    const p = prev.get(key);
    const priceDrop = p?.price && l.price && l.price < p.price ? p.price : p?.priceBefore ?? null;
    listings.push({ ...p, ...l, detailError: l.detailError ?? null, firstSeen: p?.firstSeen ?? now, lastSeen: now, active: true, priceBefore: priceDrop });
  }
  for (const [key, p] of prev) {
    if (seenNow.has(key)) continue;
    const reliable = status[p.source]?.ok && !status[p.source]?.suspect;
    const keep = KEEP_DAYS[READERS[cfg.sorgenti[p.source]?.tipo ?? p.source]?.name];
    if (keep) { listings.push({ ...p, active: Date.now() - Date.parse(p.firstSeen) < keep * 86400e3 }); continue; }
    listings.push(reliable ? { ...p, active: false } : p);
  }

  // Doppioni portale ↔ agenzia: l'annuncio dell'agenzia resta, quello del portale viene nascosto,
  // e sull'annuncio dell'agenzia si salva quando è comparso sul portale (per misurare l'anticipo).
  const agencyListings = listings.filter(l => l.source !== 'avvisi' && l.active);
  for (const a of listings.filter(l => l.source === 'avvisi')) {
    const twin = agencyListings.find(x => sameHome(a, x));
    a.dupOf = twin?.key ?? null;
    if (twin) {
      const sui = (twin.portali ??= []);
      if (!sui.some(s => s.key === a.key)) sui.push({ key: a.key, portale: a.portale, url: a.url, firstSeen: a.firstSeen });
    }
  }
  // Post Instagram ↔ annuncio sul sito della stessa agenzia: si tiene l'annuncio del sito (con via e zona),
  // il post viene nascosto e sull'annuncio resta il link al post e quando è uscito (spesso prima).
  const twins = [];
  for (const ig of listings.filter(l => l.source === 'instagram' && l.active)) {
    const twin = siteTwin(ig, agencyListings);
    ig.dupOf = twin?.key ?? null;
    if (!twin) continue;
    twins.push([ig, twin]);
    if (!twin.instagram || Date.parse(ig.publishedAt || ig.firstSeen) < Date.parse(twin.instagram.publishedAt || '9999')) {
      twin.instagram = { url: ig.url, publishedAt: ig.publishedAt || ig.firstSeen, account: ig.agency };
    }
  }
  for (const l of listings) l.match = l.active && !l.dupOf ? matches(l, cfg.filtro).ok : false;

  // Novità da notificare: annunci che rispettano il filtro e non sono mai stati notificati,
  // oppure già notificati ma con un ribasso di prezzo.
  const notified = new Map((db.notified ?? []).map(n => [n.key, n.price]));
  // Già notificata come post Instagram? Allora non è "nuova" quando compare sul sito.
  for (const [ig, twin] of twins) if (notified.has(ig.key) && !notified.has(twin.key)) notified.set(twin.key, notified.get(ig.key));
  // Una sorgente appena aggiunta: i suoi annunci sono già online da tempo, non "nuovi" → nessuna notifica al primo giro.
  const knownSources = new Set(db.listings.map(l => l.source));
  const fresh = [];
  for (const l of listings.filter(x => x.match)) {
    if (!notified.has(l.key) && !knownSources.has(l.source) && !firstRun) log(`  (prima volta per ${l.source}: ${l.key} non notificato)`);
    else if (!notified.has(l.key)) fresh.push([l, 'Nuova casa']);
    else if (l.price < notified.get(l.key)) fresh.push([l, 'Ribasso']);
    notified.set(l.key, l.price);
  }
  log(`→ ${listings.filter(l => l.active).length} attivi, ${listings.filter(l => l.match).length} nel filtro, ${fresh.length} novità`);

  if (fresh.length && !(firstRun && !cfg.notificaAlPrimoAvvio)) {
    const max = cfg.maxNotifichePerGiro ?? 8;
    const msgs = fresh.slice(0, max).map(([l, m]) => describe(l, m));
    if (fresh.length > max) msgs.push({ title: `Altre ${fresh.length - max} case nel filtro`, body: 'Aprile nella pagina.', url: process.env.PAGE_URL || 'https://ntfy.sh' });
    await send(msgs, { dry: !notify, log });
  } else if (fresh.length) {
    log('  (primo avvio: le case già presenti non vengono notificate)');
  }

  listings.sort((a, b) => (b.firstSeen || '').localeCompare(a.firstSeen || ''));
  const runs = [{ at: now, status }, ...(db.runs ?? [])].slice(0, 50);
  await mkdir(new URL('../docs/', import.meta.url), { recursive: true });
  // Cache dei link di tracciamento già risolti (si tengono gli ultimi 3000).
  for (const [k, v] of Object.entries(ctx.cache)) if (v && typeof v === 'object') ctx.cache[k] = Object.fromEntries(Object.entries(v).slice(-3000));
  await writeFile(DATA, JSON.stringify({ updatedAt: now, filtro: cfg.filtro, scadenze: cfg.scadenze ?? [], reminders, health, listings, notified: [...notified].map(([key, price]) => ({ key, price })), runs, cache: ctx.cache }, null, 1));
  return { listings, fresh, status, health };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('collect.js')) {
  run({ notify: !process.argv.includes('--no-notify') }).catch(e => { console.error(e); process.exit(1); });
}
