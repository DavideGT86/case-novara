// Campioni ricostruiti dalle pagine reali (23/12/2026) di Passarella, Savasta, Novaria, La Città, Mondocasa, RE/MAX.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as houzez from '../src/sources/houzez.js';
import * as novaria from '../src/sources/novaria.js';
import * as lacitta from '../src/sources/lacitta.js';
import * as mondocasa from '../src/sources/mondocasa.js';
import * as remax from '../src/sources/remax.js';
import { readPages } from '../src/sources/common.js';

const prop = (cls, extra = {}) => ({
  id: 7, link: 'https://x.it/property/a/', title: { rendered: 'Ampio trilocale ristrutturato' }, content: { rendered: '<p>Con autorimessa doppia.</p>' },
  class_list: cls, property_meta: { fave_property_price: ['120000'], fave_property_rooms: ['3'], fave_property_size: ['117'], fave_property_garage: ['1'] }, ...extra,
});

test('houzez: Passarella (for-sale), trattativa, esclusi terreni, venduti e altri comuni', () => {
  const cfg = { sigla: 'passarella', agenzia: 'Passarella Immobiliare' };
  const l = houzez.mapProperty(prop(['property_status-for-sale', 'property_label-in-trattativa', 'property_city-novara', 'property_area-santantonio']), cfg);
  assert.equal(l.key, 'passarella:7');
  assert.equal(l.zona, "Novara, Sant'Antonio");
  assert.deepEqual([l.price, l.rooms, l.sqm, l.garage, l.state], [120000, 3, 117, 1, 'ristrutturato']);
  assert.match(l.title, /in trattativa/);
  const no = c => assert.equal(houzez.mapProperty(prop(c), cfg), null);
  no(['property_status-for-sale', 'property_city-novara', 'property_type-terreno-edificabile-residenziale']);
  no(['property_status-for-sale', 'property_city-momo']);
  no(['property_status-for-rent', 'property_city-novara']);
  no(['property_status-for-sale', 'property_label-venduto', 'property_city-novara']);
});

test('houzez: Savasta ripete il prefisso e tratta Lumellogno come città', () => {
  const l = houzez.mapProperty(prop(['property_status-vendita', 'property_city-property_city-lumellogno']), { sigla: 'savasta', comuni: ['novara', 'lumellogno'] });
  assert.equal(l.zona, 'Novara, Lumellogno');
});

test('novaria: card e scheda', () => {
  const [l] = novaria.parseList(`<article class="nov-card"><a href="https://novariaimmobiliare.it/immobili/rif-n427-2-vani/"><img src="https://n.it/a.jpg"></a>
    <div class="nov-card__price"><span class="nov-price">125.000&nbsp;€</span></div><h3 class="nov-card__title"><a href="#">Rif. N427 2 vani arredato con cantina</a></h3>
    <p class="nov-card__loc"><svg></svg>San Paolo, Novara</p><ul><li>62 m²</li></ul></article>`);
  assert.deepEqual([l.price, l.rooms, l.sqm, l.comune, l.zona, l.extId, l.title], [125000, 2, 62, 'Novara', 'Novara, San Paolo', 'N427', '2 vani arredato con cantina']);
  assert.equal(novaria.roomsFromTitle('3V+DD.SS.+CANTINA'), 3);
  const d = novaria.parseDetail('<h1>Rif. N427 2 vani</h1><h2>Descrizione</h2><p>Bilocale con cantina.</p><h2>Dettagli</h2><dt>Indirizzo</dt><dd>Via Firenze, 13</dd><dt>Condizioni</dt><dd>Ristrutturato</dd>');
  assert.deepEqual([d.address, d.state, d.garage], ['Via Firenze, 13', 'ristrutturato', null]);
});

test('la città: solo vendite, locali dalla categoria', () => {
  const row = (id, testo, contratto) => `<div class="row row-annunci"><a href="https://www.lacittaimmobiliare.it/annuncio/${id}/x-novarano"><img src="a.jpg"></a>
    <h3><a href="#">${testo}</a></h3><div class="descrizione"><small>Bello [...]</small></div><div class="codice_annuncio"><a>V001</a></div>
    <div class="prezzo text-center">&euro; 110.000</div><div class="superficie text-center">Mq. 90</div><div class="contratto"><small><a>${contratto}</a></small></div></div>`;
  const l = lacitta.parseList(row(1, '3 locali/Appartamento - Novara(NO)', 'Vendite') + row(2, '2 locali - Novara(NO)', 'Affitti') + row(3, '4 o più locali - Galliate(NO)', 'Vendite'));
  assert.equal(l.length, 2);
  assert.deepEqual([l[0].price, l[0].rooms, l[0].sqm, l[0].comune], [110000, 3, 90, 'Novara']);
  assert.deepEqual([l[1].rooms, l[1].comune], [4, 'Galliate']);
  const d = lacitta.parseDetail('<p>Vendite</p><p>Appartamento con box auto.</p><p>Superficie</p><p>90 mq</p><p>Stato Immobile</p><p>Buono</p><p>Richiedi informazioni</p>');
  assert.deepEqual([d.garage, d.state], [1, 'buono']);
});

test('mondocasa: elenco e scheda', () => {
  const [l] = mondocasa.parseList(`<li class="listing realestate-lista"><a href="https://www.mondocasaitalia.it/i/73704654--vendita-appartamento-novara.html"><img src="https://cdn6.gestim.biz/a.jpg"></a>
    <div>Appartamento in Vendita</div><div>€ 108.000</div><div>Cod. AYAVE3</div><div>Appartamento</div><div>Novara - S.Agabio - S. Rocco</div><div>100 mq</div></li>`);
  assert.deepEqual([l.vendita, l.price, l.sqm, l.comune, l.zona, l.extId], [true, 108000, 100, 'Novara', 'Novara, S.Agabio - S. Rocco', 'AYAVE3']);
  const d = mondocasa.parseDetail('<p>Codice: AYAVE3</p><p>Trilocale, cantina e box auto compreso.</p><h2>Informazioni immobile</h2><dt>Locali</dt><dd>3</dd><dt>Stato conservazione</dt><dd>Buono</dd>');
  assert.deepEqual([d.rooms, d.garage, d.state], [3, 1, 'buono']);
});

test('remax: dati dentro la pagina Next.js; box dalle dotazioni, non dal testo AI', () => {
  const p = { id: 'u1', code: '34741054-2', contractType: 'vendita', price: 110000, totalArea: 90, rooms: 3, city: 'Novara', neighborhood: 'S. Rocco', address: 'Via "X" 7', isSold: false, agencyName: 'REMAX Supreme - Novara Via Andrea Costa' };
  const html = `<a href="https://supreme.remax.it/vendita-appartamento/novara/san-rocco-34741054-2">x</a><script>self.__next_f.push([1,${JSON.stringify('9:["$",{"property":' + JSON.stringify(p) + ',"locale":"it"}]')}])</script>`;
  const [l] = remax.parseList(html);
  assert.deepEqual([l.key, l.price, l.rooms, l.sqm, l.title, l.agency, l.address], ['remax:34741054-2', 110000, 3, 90, 'Trilocale', 'RE/MAX Supreme', 'Via "X" 7']);
  const page = box => `<h2>Descrizione</h2><p>L'immobile</p><p>Appartamento luminoso.</p><p>Perché comprare un trilocale</p><p>Il box offre comodità.</p><h2>Dotazioni</h2><p>Buono</p>${box}<h2>Mappa</h2>`;
  assert.deepEqual([remax.parseDetail(page('')).garage, remax.parseDetail(page('')).state], [null, 'buono']);
  assert.equal(remax.parseDetail(page('<p>Box</p>')).garage, 1);
});

test('readPages si ferma quando una pagina ripete gli stessi annunci', async () => {
  let n = 0;
  const l = await readPages(10, async p => { n++; return Math.min(p, 1); }, p => [{ key: `k${p}` }]);
  assert.equal(l.length, 2);
  assert.equal(n, 3);
});
