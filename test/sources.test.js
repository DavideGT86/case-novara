// Campioni costruiti sulla struttura reale dei siti osservata il 19/12/2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as tecnocasa from '../src/sources/tecnocasa.js';
import * as sim from '../src/sources/sim.js';
import * as tempocasa from '../src/sources/tempocasa.js';
import * as malquati from '../src/sources/malquati.js';
import { matches } from '../src/match.js';
import { garageFromText, stateFromText } from '../src/text.js';
import { checkSource, updateHealth } from '../src/health.js';

const enc = o => JSON.stringify(o).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

test('tecnocasa: elenco dal prop :estates', () => {
  const estates = [{ id: 61289952, title: 'Bilocale in vendita', subtitle: 'Novara, Via Papa Sarto', price: '€ 67.000', rooms: '2 locali', surface: '61 Mq',
    detail_url: 'https://www.tecnocasa.it/vendita/appartamenti/novara/novara/61289952.html', images: [{ url: { card: 'https://cdn/x/card.jpeg' } }] }];
  const html = `<div><estates-index\n :districts_list="[]" :estates="${enc(estates)}" :pagination="${enc({ total_pages: 5 })}"></estates-index>`;
  const r = tecnocasa.parseList(html);
  assert.equal(r.totalPages, 5);
  assert.deepEqual({ ...r.items[0], url: undefined, image: undefined }, { key: 'tecnocasa:61289952', source: 'tecnocasa', agency: 'Tecnocasa', extId: '61289952', title: 'Bilocale', zona: 'Novara, Via Papa Sarto', price: 67000, rooms: 2, sqm: 61, url: undefined, image: undefined });
});

test('tecnocasa: dettaglio con box e stato', () => {
  const estate = { numeric_price: 67000, numeric_surface: '61.00', address: 'Via Papa Sarto', description: '<p>Appartamento da personalizzare</p>',
    features: { box: 1, car_places: 0, floor: '1 di 1' }, energy_data: { building_state: 'Buono' }, agency: { address_light: 'CORSO RISORGIMENTO, 25/A' }, last_published_at: '2026-10-27 11:23:56' };
  const d = tecnocasa.parseDetail(`<estate-show-v1 :estate="${enc(estate)}" :config_estate="{}">`);
  assert.equal(d.garage, 1);
  assert.equal(d.garageInfo, '1 box');
  assert.equal(d.state, 'buono');
  assert.equal(d.sqm, 61);
  assert.equal(d.agency, 'Tecnocasa Corso Risorgimento, 25/A');
  assert.equal(d.publishedAt, '2026-10-27T11:23:56');
});

test('sim: mappa una property Houzez', () => {
  const p = { id: 388884, date: '2026-12-14T18:17:00', modified: '2026-12-17T21:35:03', link: 'https://simimmobiliare.it/property/x/',
    title: { rendered: 'TRILOCALE IN VENDITA A SANT&#8217;AGABIO A NOVARA' }, content: { rendered: '<p>Casa luminosa</p>' },
    class_list: ['property_type-appartamento', 'property_status-vendita', 'property_city-novara', 'property_area-santagabio'],
    property_meta: { fave_property_price: ['116000'], fave_property_rooms: ['3'], fave_property_size: ['101'], fave_property_garage: ['Box Singolo'], 'fave_stato-immobile': ['Ottimo Stato'], fave_property_map_address: ["Via della Riotta, 68, Sant'Agabio, Novara"], fave_property_id: ['T3311'] } };
  const l = sim.mapProperty(p);
  assert.equal(l.price, 116000);
  assert.equal(l.rooms, 3);
  assert.equal(l.garage, 1);
  assert.equal(l.state, 'ottimo');
  assert.equal(l.title, "Trilocale");
  assert.equal(sim.mapProperty({ ...p, class_list: ['property_status-affitto', 'property_city-novara'] }), null);
  assert.equal(sim.simGarage('Nessuno'), 0);
  assert.equal(sim.simGarage('Box a parte'), null);
  assert.equal(sim.simGarage('Posto auto coperto'), 1);
});

test('tempocasa: card elenco e JSON-LD dettaglio', () => {
  const card = `<div class="foto-card-container"> <a href="/it/vendita/novara/novara/bilocale/17447838"> <img class="foto-card" src="https://cdn.tempocasa.com/a/high.jpg"></a></div>
    <div class="card-body"><span>98.000 €</span><h3>Bilocale in Vendita a Novara</h3><span>62 mq</span><span>2 locali</span><span>1 bagni</span></div>
    <div class="foto-card-container"> <a href="/it/vendita/novara/castelletto/bilocale/1"></a></div>`;
  const items = tempocasa.parseList(card, 'https://tempocasa.it/it/vendita/novara/novara');
  assert.equal(items.length, 1);
  assert.equal(items[0].price, 98000);
  assert.equal(items[0].rooms, 2);
  assert.equal(items[0].sqm, 62);
  assert.equal(items[0].url, 'https://tempocasa.it/it/vendita/novara/novara/bilocale/17447838');
  const ld = { '@type': 'RealEstateListing', datePublished: '2026-12-17T14:23:38+01:00', description: 'Bilocale completamente ristrutturato. Completano la proprietà box auto e cantina. Chiamaci e fissa il tuo appuntamento! Tempocasa Novara - 0321 34314',
    mainEntity: { floorSize: { value: 62 }, numberOfRooms: 2 }, offers: { price: 98000 } };
  const d = tempocasa.parseDetail(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`);
  assert.equal(d.garage, 1);
  assert.equal(d.state, 'ristrutturato');
  assert.equal(d.price, 98000);
});

test('malquati: link elenco e tabella dettaglio', () => {
  const list = `<a href="https://www.malquati.com/immobile/4003-vendita-Appartamento-Novara-3890">x</a>
    <a href="https://www.malquati.com/immobile/4002-vendita-Appartamento-Bogogno-3889">x</a>
    <a href="https://www.malquati.com/immobile/3997-affitto-Ufficio-Novara-3884">x</a>`;
  const r = malquati.parseList(list, 'Novara');
  assert.deepEqual(r.items.map(i => i.extId), ['4003']);
  const html = `<h1 class="title text-center title-detail-immobile">Appartamento, Trilocale - Rif.3890</h1>
<h2 class="title text-center">
    VENDITA - 3 vani - 67MQ</h2>
<div class="luogo text-center">Novara</div>
<div class="price text-center">
    145.000 &euro;
</div>
    <div class="agente-content"><span class="name">Azzurra</span></div>
    <div class="content-text">VIALE GIULIO CESARE – TRILOCALE RISTRUTTURATO CON BOX E CANTINA<br />
A Novara, in viale Giulio Cesare 62, proponiamo un appartamento.<br />Completano la proprietà box auto singolo e cantina.<br />Vuoi saperne di più o fissare un appuntamento?<br />0321 697183</div>
    <div>Dettagli Principali</div><div>Superficie</div><div>67 mq</div><div>Locali</div><div>3</div><div>Condizioni</div><div>Ristrutturato</div>`;
  const d = malquati.parseDetail(html);
  assert.equal(d.price, 145000);
  assert.equal(d.rooms, 3);
  assert.equal(d.sqm, 67);
  assert.equal(d.state, 'ristrutturato');
  assert.equal(d.garage, 1);
  assert.equal(d.title, 'Trilocale');
});

test('testo: garage e stato', () => {
  assert.equal(garageFromText('Completano la proprietà box auto e cantina'), 1);
  assert.equal(garageFromText('Appartamento senza box'), 0);
  assert.equal(garageFromText('Possibilità di box nelle immediate vicinanze'), null);
  assert.equal(stateFromText('appartamento da ristrutturare'), 'da ristrutturare');
  assert.equal(stateFromText('parzialmente ristrutturato nel 2020'), 'ristrutturato');
});

test('filtro: bilocale ~100k con garage e stato buono', () => {
  const f = { prezzoMin: 85000, prezzoMax: 120000, locali: [2], garageObbligatorio: true, statoObbligatorio: true, statiAccettati: ['buono', 'ristrutturato'], paroleRistrutturato: ['ristrutturat'], zone: [] };
  assert.equal(matches({ price: 99000, rooms: 2, garage: 1, state: 'buono' }, f).ok, true);
  assert.deepEqual(matches({ price: 99000, rooms: 2, garage: null, state: 'buono' }, f).motivi, ['garage da verificare']);
  assert.deepEqual(matches({ price: 130000, rooms: 3, garage: 1, state: 'da ristrutturare' }, f).motivi, ['prezzo alto', 'locali', 'da ristrutturare']);
});

test('salute: guasto notificato dopo 2 giri e ripristino', () => {
  const history = [3, 4, 5].map(() => ({ status: { sim: { ok: true, count: 150 } } }));
  assert.match(checkSource('sim', { ok: true }, Array(20).fill({ price: 1 }), history), /crollati/);
  assert.match(checkSource('sim', { ok: false, error: 'HTTP 403' }, [], history), /403/);
  assert.equal(checkSource('sim', { ok: true }, Array(150).fill({ price: 1 }), history), null);
  let h = updateHealth({}, { sim: 'errore' });
  assert.equal(h.msgs.length, 0);
  h = updateHealth(h.health, { sim: 'errore' });
  assert.equal(h.msgs.length, 1);
  h = updateHealth(h.health, { sim: 'errore' });
  assert.equal(h.msgs.length, 0);
  h = updateHealth(h.health, { sim: null });
  assert.match(h.msgs[0].title, /di nuovo ok/);
});
