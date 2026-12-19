import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCaption, mapMedia } from '../src/sources/instagram.js';
import { matches } from '../src/match.js';

const F = { prezzoMin: 85000, prezzoMax: 120000, locali: [2], garageObbligatorio: true, statoObbligatorio: true, statiAccettati: ['buono', 'ristrutturato'], paroleRistrutturato: ['ristrutturat'], zone: [] };

test('didascalia tipica Tempocasa', () => {
  const c = `🏡 ANTEPRIMA! Rif: NT812\nA Novara, zona Sant'Agabio, proponiamo in vendita BILOCALE completamente ristrutturato di 58 mq al 2° piano con ascensore. Completano la proprietà box auto e cantina.\nPrezzo: 99.000 €\n📞 0321 34314 #novara #casa`;
  const p = parseCaption(c);
  assert.equal(p.price, 99000);
  assert.equal(p.rooms, 2);
  assert.equal(p.sqm, 58);
  assert.equal(p.garage, 1);
  assert.equal(p.state, 'ristrutturato');
  assert.equal(p.comune, 'Novara');
  assert.equal(p.zona, "Novara, Sant'Agabio");
  assert.equal(p.rif, 'NT812');
  const l = mapMedia({ id: '1', caption: c, permalink: 'https://www.instagram.com/p/x/', media_type: 'IMAGE', media_url: 'https://cdn/x.jpg', timestamp: '2026-12-18T10:00:00+0000' }, 'tempocasanovara', { soloNovara: true });
  assert.equal(matches(l, F).ok, true);
});

test('formati di prezzo diversi', () => {
  assert.equal(parseCaption('Trilocale a Novara € 135.000').price, 135000);
  assert.equal(parseCaption('Bilocale Novara 89k').price, 89000);
  assert.equal(parseCaption('Bilocale Novara prezzo 105000 euro').price, 105000);
  assert.equal(parseCaption('Bilocale Novara, 2 bagni, 3° piano').price, null);
});

test('scarta venduti, affitti, post non immobiliari e altri comuni', () => {
  assert.equal(parseCaption('VENDUTO! Bilocale a Novara').skip, 'venduto');
  assert.equal(parseCaption('Bilocale in affitto a Novara, canone 600 €').skip, 'affitto');
  assert.equal(parseCaption('Buone feste da tutto lo staff! 🎄').skip, 'non è un annuncio');
  assert.equal(mapMedia({ id: '2', caption: 'Bilocale a Trecate 80.000 €' }, 'x', { soloNovara: true }), null);
});
