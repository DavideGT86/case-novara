// Un giro di raccolta: legge le agenzie, aggiorna docs/data.json, notifica le novità.
//   node src/collect.js             raccolta + notifiche
//   node src/collect.js --no-notify  raccolta, le notifiche vengono solo stampate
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

// Lettori disponibili. In config.json ogni sorgente usa il lettore col suo nome,
// oppure quello indicato in "tipo" (es. "artekasa": { "tipo": "gestim", ... }).
const READERS = Object.fromEntries([tecnocasa, sim, tempocasa, malquati, instagram, concliente, consorzio, gestim, getrix].map(m => [m.name, m]));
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
  const ctx = { prev, prefilter: prefilter(cfg.prefiltro), log };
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
    const t0 = Date.now();
    log(`… ${src.name}`);
    let items = [];
    try {
      items = await src.collect(sc, ctx);
      items.forEach(i => seenNow.set(i.key, i));
      status[src.name] = { ok: true, count: items.length, ms: Date.now() - t0 };
    } catch (e) {
      status[src.name] = { ok: false, error: e.message };
    }
    problems[src.name] = checkSource(src.name, status[src.name], items, db.runs ?? []);
    // Una sorgente con 0 annunci o dati rotti non deve far sparire i suoi annunci dalla pagina.
    if (problems[src.name] && status[src.name].ok) status[src.name] = { ...status[src.name], suspect: true };
    log(`${problems[src.name] ? '✗' : '✓'} ${src.name}: ${items.length} annunci${problems[src.name] ? ` — ${problems[src.name]}` : ''}`);
  }

  const { health, msgs: healthMsgs } = updateHealth(db.health, problems);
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
    listings.push(reliable ? { ...p, active: false } : p);
  }
  for (const l of listings) l.match = l.active ? matches(l, cfg.filtro).ok : false;

  // Novità da notificare: annunci che rispettano il filtro e non sono mai stati notificati,
  // oppure già notificati ma con un ribasso di prezzo.
  const notified = new Map((db.notified ?? []).map(n => [n.key, n.price]));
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
  await writeFile(DATA, JSON.stringify({ updatedAt: now, filtro: cfg.filtro, health, listings, notified: [...notified].map(([key, price]) => ({ key, price })), runs }, null, 1));
  return { listings, fresh, status, health };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('collect.js')) {
  run({ notify: !process.argv.includes('--no-notify') }).catch(e => { console.error(e); process.exit(1); });
}
