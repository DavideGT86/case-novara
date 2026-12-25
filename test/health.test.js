import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateHealth } from '../src/health.js';
import { getText, setDelay } from '../src/http.js';

const ORA = 3600e3;
// Ripete i giri ogni mezz'ora: 'T' rifiuto temporaneo, 'V' guasto vero, '.' tutto bene.
function giri(seq) {
  let health = {}; const out = [];
  [...seq].forEach((c, i) => {
    const r = updateHealth(health, { savasta: c === '.' ? null : 'errore' }, { savasta: { temporaneo: c === 'T' } }, 1e12 + i * ORA / 2);
    health = r.health; out.push(...r.msgs.map(m => `${i}${m.title.slice(0, 1)}`));
  });
  return out;
}

test('rifiuti a intermittenza: nessuna notifica', () => {
  assert.deepEqual(giri('TT.TTT.T.TT.'), []);
});

test('rifiuto continuo: un solo avviso dopo 12 ore, poi il ripristino', () => {
  assert.deepEqual(giri('T'.repeat(30) + '.'), ['24⚠', '30✅']);
});

test('sito cambiato: avviso al secondo giro, anche se in mezzo ci sono rifiuti', () => {
  assert.deepEqual(giri('VV.'), ['1⚠', '2✅']);
  assert.deepEqual(giri('TV'), []);
  assert.deepEqual(giri('VTV'), ['2⚠']);
});

test('http: 202, 403 e rete sono temporanei; 404 no', async t => {
  setDelay(0);
  t.after(() => setDelay(1500));
  const vero = globalThis.fetch;
  t.after(() => { globalThis.fetch = vero; });
  const prova = async f => { globalThis.fetch = f; try { await getText('https://x.it/'); return 'ok'; } catch (e) { return !!e.temporaneo; } };
  const st = n => async () => new Response('<html>', { status: n });
  assert.equal(await prova(st(200)), 'ok');
  assert.equal(await prova(st(202)), true);
  assert.equal(await prova(st(403)), true);
  assert.equal(await prova(st(503)), true);
  assert.equal(await prova(async () => { throw new TypeError('fetch failed', { cause: { code: 'ETIMEDOUT' } }); }), true);
  assert.equal(await prova(st(404)), false);
  const interrotta = new ReadableStream({ pull(c) { c.error(new Error('caduta')); } });
  assert.equal(await prova(async () => new Response(interrotta)), true);
});

test('il consiglio di rinnovare il token solo per il token Instagram', () => {
  const corpo = p => updateHealth(updateHealth({}, { x: p }).health, { x: p }).msgs[0].body;
  assert.match(corpo('errore: token Instagram non valido o scaduto: rigeneralo'), /rinnovato il token/);
  assert.match(corpo("errore: Unexpected token '<' is not valid JSON"), /sito è cambiato/);
});
