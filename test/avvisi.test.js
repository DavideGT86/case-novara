import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findListing, extractBlocks, listingFromBlock } from '../src/sources/avvisi.js';
import { sameHome } from '../src/collect.js';

test('riconosce gli annunci dei portali, anche dentro link di tracciamento', () => {
  assert.equal(findListing('https://www.immobiliare.it/annunci/123456789/').id, '123456789');
  assert.equal(findListing('https://www.idealista.it/immobile/33445566/').portale.id, 'idealista');
  assert.equal(findListing('https://www.casa.it/immobili/48123456/').portale.id, 'casa');
  assert.equal(findListing('https://www.subito.it/appartamenti/bilocale-novara-612345678.htm').id, '612345678');
  const wrapped = 'https://click.mail.example.com/r?url=' + encodeURIComponent('https://www.immobiliare.it/annunci/987654321/?utm_source=alert');
  assert.equal(findListing(wrapped).id, '987654321');
  const b64 = 'https://links.example.com/c/' + Buffer.from('https://www.idealista.it/immobile/11223344/').toString('base64url');
  assert.equal(findListing(b64).id, '11223344');
  assert.equal(findListing('https://www.immobiliare.it/info/privacy/'), null);
});

test('dal riquadro dell\'email ricava prezzo, locali, mq, box e zona', () => {
  const html = `<table><tr><td>
    <a href="https://www.immobiliare.it/annunci/123456789/"><img src="https://pwm.im-cdn.it/image/1/m-c.jpg"></a>
    <a href="https://www.immobiliare.it/annunci/123456789/">Bilocale via Perazzi, Sant'Agabio, Novara</a>
    <p>98.000 €</p><p>2 locali · 58 m² · 2 piano</p><p>Box auto incluso, ristrutturato</p>
  </td></tr><tr><td><a href="https://www.immobiliare.it/info/disiscriviti/">Disiscriviti</a></td></tr></table>`;
  const blocks = extractBlocks(html).filter(b => findListing(b.href));
  assert.equal(blocks.length, 2);
  const rich = blocks.sort((a, b) => b.text.length - a.text.length)[0];
  const l = listingFromBlock(rich, findListing(rich.href), { date: '2026-12-19T20:00:00Z' });
  assert.equal(l.key, 'avvisi:immobiliare:123456789');
  assert.equal(l.price, 98000);
  assert.equal(l.rooms, 2);
  assert.equal(l.sqm, 58);
  assert.equal(l.garage, 1);
  assert.equal(l.state, 'ristrutturato');
  assert.equal(l.comune, 'Novara');
  assert.equal(l.image, 'https://pwm.im-cdn.it/image/1/m-c.jpg');
});

test('doppione portale/agenzia', () => {
  assert.equal(sameHome({ price: 98000, sqm: 58, rooms: 2 }, { price: 98500, sqm: 60, rooms: 2 }), true);
  assert.equal(sameHome({ price: 98000, sqm: 58, rooms: 2 }, { price: 98000, sqm: 58, rooms: 3 }), false);
  assert.equal(sameHome({ price: 98000, sqm: 58 }, { price: 105000, sqm: 58 }), false);
});
