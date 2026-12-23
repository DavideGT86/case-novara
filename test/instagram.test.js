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
  assert.equal(parseCaption('Bilocale Novara, 2 bagni, 3° piano').skip, 'non è un annuncio');
});

test('scarta venduti, affitti, post non immobiliari e altri comuni', () => {
  assert.equal(parseCaption('VENDUTO! Bilocale a Novara').skip, 'venduto');
  assert.equal(parseCaption('Bilocale in affitto a Novara, canone 600 €').skip, 'affitto');
  assert.equal(parseCaption('Buone feste da tutto lo staff! 🎄').skip, 'non è un annuncio');
  assert.equal(mapMedia({ id: '2', caption: 'Bilocale a Trecate 80.000 €' }, 'x', { soloNovara: true }), null);
});

// Didascalie reali (dicembre 2026), accorciate.
test('Tempocasa Novara: emoji, NUOVO PREZZO, RIF', () => {
  const c = '📍 Novara\n🏢 Trilocale su due livelli al settimo piano \n🚗 Box auto incluso \n🔄 Totalmente ristrutturato e pronto da abitare\n⚡️NUOVO PREZZO 🔖€89.000\n📲 Vuoi saperne di più? Contattaci\ntempocasanovara\nRIF: nt706\n#Tempocasa #Novara';
  const p = parseCaption(c);
  assert.deepEqual([p.price, p.rooms, p.garage, p.state, p.rif, p.zona], [89000, 3, 1, 'ristrutturato', 'NT706', 'Novara']);
  const a = mapMedia({ id: '9', caption: c, timestamp: '2026-12-22T08:00:00+0000' }, 'tempocasanovara', { soloNovara: true });
  assert.equal(a.key, 'instagram:tempocasanovara:NT706');
});

test('apostrofo tipografico, "vicino al centro" non è una zona', () => {
  const p = parseCaption('📍 Novara – Zona Sant’Andrea\n✨ Bilocale ristrutturato\n💶 Prezzo: €129.000');
  assert.equal(p.zona, "Novara, Sant'Andrea");
  assert.equal(parseCaption('📍 Novara\nTrilocale 100 mq\n🏙️ Vicino al centro e ai servizi\n🔖€105.000').zona, 'Novara');
  assert.equal(parseCaption('Monolocale in pieno centro a Novara, €85.000').zona, 'Novara, Centro');
});

test('grassetto Unicode di SIM e post venduti', () => {
  const p = parseCaption('🏡 𝗕𝗶𝗹𝗼𝗰𝗮𝗹𝗲 𝗮 𝗡𝗼𝘃𝗮𝗿𝗮 con 𝗯𝗼𝘅 𝗮𝘂𝘁𝗼, € 𝟵𝟵.𝟬𝟬𝟬');
  assert.deepEqual([p.rooms, p.garage, p.price, p.comune], [2, 1, 99000, 'Novara']);
  assert.equal(parseCaption('𝗯𝗶𝗹𝗼𝗰𝗮𝗹𝗲 𝗮 𝗣𝗲𝗿𝗻𝗮𝘁𝗲 ❗️ 𝗩𝗘𝗡𝗗𝗨𝗧𝗢 𝗜𝗡 𝗦𝗢𝗟𝗜 𝟭𝟱 𝗚𝗜𝗢𝗥𝗡𝗜').skip, 'venduto');
});

test('giardino non è superficie, "richiesta di affitto" non è un affitto, post con più case', () => {
  assert.equal(parseCaption('Indipendente con 200mq di giardino a Novara, 109.000€').sqm, null);
  const inv = parseCaption('📍 San Paolo, Novara\n🏠 Bilocale\nZona ad alta richiesta di affitto\n💶 69.000€');
  assert.equal(inv.price, 69000);
  assert.equal(parseCaption('GLI IMMOBILI DELLA SETTIMANA – NOVARA\n🏡 1 — Quadrilocale in San Paolo\n💶 195.000€\n🏙️ 2 — Trilocale in San Martino\n💶 175.000€').skip, 'più annunci');
  assert.equal(parseCaption('Trilocale Novara San Paolo, box. Prezzo ribassato: 110.000€ (anziché 119.000€)').price, 110000);
  assert.equal(parseCaption('Budget? Quello di un bilocale, ovviamente 😂').skip, 'non è un annuncio');
});

test('"venduto completo di arredo" resta un annuncio, i mq del deposito non sono la casa', () => {
  const p = parseCaption('A Novara, Viale Giulio Cesare: trilocale ristrutturato e venduto completo di arredo. Box auto. 125.000 €');
  assert.equal(p.price, 125000);
  const q = parseCaption('Quadrilocale in centro storico a Novara con box. Ampio deposito di 43 mq con bagno. RIF. T4127');
  assert.deepEqual([q.rooms, q.sqm, q.rif, q.zona], [4, null, 'T4127', 'Novara, Centro Storico']);
});

test('zona dagli hashtag', () => {
  const p = parseCaption('🏡 Trilocale con box, 99.000 €\n#Tempocasa #Novara #SanPaolo #trilocale');
  assert.equal(p.zona, 'Novara, San Paolo');
  assert.equal(parseCaption('Bilocale 95.000 € #novara #santandrea').zona, "Novara, Sant'Andrea");
});
