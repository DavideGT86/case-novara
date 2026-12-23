// Giro completo con fetch simulato: niente rete, dati scritti in una copia temporanea del progetto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const enc = o => JSON.stringify(o).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const tcEstate = (id, price) => ({ id, title: 'Bilocale in vendita', subtitle: 'Novara, Via X', price: `€ ${price.toLocaleString('it-IT')}`, rooms: '2 locali', surface: '60 Mq', detail_url: `https://www.tecnocasa.it/vendita/appartamenti/novara/novara/${id}.html`, images: [] });

function makeFetch(state) {
  return async (url, init = {}) => {
    const u = String(url);
    const ok = (body, headers = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200, headers });
    if (u.startsWith('https://ntfy.sh/')) { state.sent.push({ title: init.headers.Title, click: init.headers.Click }); return ok('{}'); }
    if (u.includes('tecnocasa.it/annunci')) {
      if (state.tecnocasaBroken) return ok('<html>nuovo sito</html>');
      return ok(`<estates-index :estates="${enc(state.estates)}" :pagination="${enc({ total_pages: 1 })}">`);
    }
    if (u.includes('tecnocasa.it/vendita')) {
      const id = Number(u.match(/(\d+)\.html/)[1]);
      const e = state.estates.find(x => x.id === id);
      return ok(`<estate-show-v1 :estate="${enc({ numeric_price: Number(e.price.replace(/\D/g, '')), numeric_surface: '60', description: '<p>Ben tenuto</p>', features: { box: 1, car_places: 0 }, energy_data: { building_state: 'Buono' }, agency: {} })}">`);
    }
    if (u.includes('simimmobiliare.it')) return ok([], { 'x-wp-totalpages': '1' });
    if (u.includes('tempocasa.it')) return ok('<html></html>');
    if (u.includes('malquati.com')) return ok('<a href="https://www.malquati.com/immobile/1-affitto-Ufficio-Novara-1">x</a>');
    return new Response('not found', { status: 404 });
  };
}

test('giro completo: primo avvio muto, poi novità, poi guasto e ripristino', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'case-'));
  await cp(new URL('..', import.meta.url), dir, { recursive: true, filter: s => !/[\\/]docs[\\/]data\.json$/.test(s) && !s.includes('node_modules') });
  const state = { sent: [], estates: [tcEstate(1, 99000), tcEstate(2, 200000)] };
  globalThis.fetch = makeFetch(state);
  process.env.NTFY_TOPIC = 'test-topic';
  const cfgPath = join(dir, 'config.json');
  const cfg = JSON.parse(await readFile(cfgPath, 'utf8'));
  cfg.delayMs = 0;
  for (const k of Object.keys(cfg.sorgenti)) if (k !== 'tecnocasa') cfg.sorgenti[k].attivo = false;
  await (await import('node:fs/promises')).writeFile(cfgPath, JSON.stringify(cfg));
  const { run } = await import(pathToFileURL(join(dir, 'src/collect.js')));
  const quiet = { notify: true };
  const origLog = console.log; console.log = () => {};
  try {
    let r = await run(quiet);
    assert.equal(r.listings.filter(l => l.match).length, 1);
    assert.equal(state.sent.length, 0, 'primo avvio: nessuna notifica');

    state.estates.push(tcEstate(3, 105000));
    r = await run(quiet);
    assert.equal(state.sent.length, 1);
    assert.match(state.sent[0].click, /\/3\.html$/);

    state.estates[0] = tcEstate(1, 95000);
    await run(quiet);
    assert.equal(state.sent.length, 2, 'ribasso notificato');

    state.tecnocasaBroken = true;
    r = await run(quiet);
    assert.equal(state.sent.length, 2, 'al primo giro rotto non si notifica');
    assert.equal(r.listings.filter(l => l.active).length, 3, 'un sito rotto non cancella i suoi annunci');
    await run(quiet);
    assert.equal(state.sent.length, 3);
    assert.match(Buffer.from(state.sent[2].title.split('?')[3], 'base64').toString(), /tecnocasa non funziona/);

    state.tecnocasaBroken = false;
    r = await run(quiet);
    assert.equal(state.sent.length, 4);
    assert.match(Buffer.from(state.sent[3].title.split('?')[3], 'base64').toString(), /di nuovo ok/);
    const data = JSON.parse(await readFile(join(dir, 'docs/data.json'), 'utf8'));
    assert.equal(data.health.tecnocasa.alerted, false);
  } finally {
    console.log = origLog;
    await rm(dir, { recursive: true, force: true });
  }
});

import { siteTwin } from '../src/collect.js';
test('post Instagram abbinato all\'annuncio sul sito della stessa agenzia', () => {
  const ig = { source: 'instagram', agency: 'Instagram @tempocasanovara', price: 125000, rooms: 3, sqm: null };
  const site = [
    { key: 'tempocasa:1', source: 'tempocasa', price: 125000, rooms: 3, sqm: 90 },
    { key: 'tecnocasa:9', source: 'tecnocasa', price: 125000, rooms: 3, sqm: 90 },
  ];
  assert.equal(siteTwin(ig, site)?.key, 'tempocasa:1');
  // due candidati uguali: non si sceglie a caso
  assert.equal(siteTwin(ig, [...site, { key: 'tempocasa:2', source: 'tempocasa', price: 124000, rooms: 3 }]), null);
  // senza locali né mq il solo prezzo non basta
  assert.equal(siteTwin({ ...ig, rooms: null }, site), null);
});
