// Campioni ricostruiti dall'HTML reale (19/12/2026) di Concliente, Consorzio, Artekasa (Gestim), Arelli (Getrix).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as concliente from '../src/sources/concliente.js';
import * as consorzio from '../src/sources/consorzio.js';
import * as gestim from '../src/sources/gestim.js';
import * as getrix from '../src/sources/getrix.js';

test('concliente: blocchi elenco, agenzia dal logo, dedup per RIF, link solo se in evidenza', () => {
  const block = (logo, loc, tipo, rif, txt, prezzo, link = '') => `
<figure class="wpb_wrapper vc_figure"><div class="vc_single_image-wrapper vc_box_border_grey"><a${link ? ` href="${link}"` : ''}>
</a></div></figure></div></div></div><div class="wpb_column"><div class="vc_column-inner"><div class="wpb_wrapper">
<div class="mk-text-block" id="text-block-5" style="padding: 10px 15px 5px">
<img alt="" class="wp-image-155" src="/wp-content/uploads/2016/05/${logo}" width="125"/>
<p style="margin-bottom: 0px"><em>
\t${loc}\t</em></p>
<h3 style="margin-bottom: 0px">${tipo}</h3>
<p style="margin-bottom: 0px;">
<strong>RIF. ${rif}</strong> -
${txt}</p>
<h3>${prezzo} €

</h3>
<div class="clearboth"></div>
</div>`;
  const html = block('agenzia-immobiliare-c-b-immobili-bagnato-novara-logo-1.webp', 'Novara | Porta Mortara', '4 o più locali - 88mq', 'B152', 'Vendesi alloggio con posto auto coperto...', '57.000', '/B152-vendita-4-o-più-locali-novara/')
    + block('agenzia-immobiliare-prospettive-casa-novara-logo-2.webp', 'Novara | Bicocca', '2 locali - 51mq', '226V', 'Bilocale ristrutturato con box auto...', '98.000')
    + block('agenzia-immobiliare-prospettive-casa-novara-logo-2.webp', 'Novara | Bicocca', '2 locali - 51mq', '226V', 'duplicato', '98.000')
    + block('agenzia-immobiliare-ICOS-novara-logo-1.webp', 'Cerano | Zona Residenziale', 'Villa - 262mq', '515V', 'Villa', '295.000');
  const items = concliente.parseList(html);
  assert.equal(items.length, 3);
  const b = items.find(i => i.extId === '226V');
  assert.equal(b.price, 98000);
  assert.equal(b.rooms, 2);
  assert.equal(b.sqm, 51);
  assert.equal(b.zona, 'Novara, Bicocca');
  assert.equal(b.agency, 'Prospettive Casa (Concliente)');
  assert.equal(b.garage, 1);
  assert.equal(b.state, 'ristrutturato');
  assert.equal(b.url, 'https://concliente.net/vendita/');
  const a = items.find(i => i.extId === 'B152');
  assert.equal(a.rooms, 4);
  assert.equal(a.agency, 'C.B. Immobili (Bagnato) (Concliente)');
  assert.match(a.url, /B152-vendita-4-o-pi/);
  assert.equal(items.find(i => i.extId === '515V').comune, 'Cerano');
});

test('consorzio: card con prezzo, locali, box e comune/zona', () => {
  const html = `<a class="col-md-3 col-sm-6 col-xs-12 annuncio " title="NOVARA - BICOCCA - TRE  LOCALI +  BOX" href ="/it/vendite/pispi-novara-bicocca-tre-locali-box-16318-1392">
\t<div class="s-annuncio"><div class="foto">
\t\t\t<img alt="x" src="/preview/imm_9329-720-405.jpg" class="img-responsive" />
\t\t\t<div class="informazioni"><div class="prezzo">
107.000 &euro;
\t\t\t\t</div><div class="more-info">
73 m<sup>2</sup> | 3 Locali | 2 Camere | 1 Bagni | 1 Box / 1 Posti auto
\t\t\t\t</div></div></div>
\t\t<div class="col-xs-12 dati"><div class="titolo">NOVARA - BICOCCA - TRE  LOCALI +  BOX</div>
\t\t\t<div class="categoria">3 locali in vendita a Novara (Bicocca)</div>
\t\t\t<div class="desc">Appartamento ristrutturato, situato al quarto piano [...]</div>
\t\t\t<div class="entra"><i class="icon16-enter"></i></div></div><div class="clearfix"></div></div>
</a>`;
  const [l] = consorzio.parseList(html, 'https://www.consorzioimmobiliare.com');
  assert.equal(l.price, 107000);
  assert.equal(l.rooms, 3);
  assert.equal(l.sqm, 73);
  assert.equal(l.garage, 1);
  assert.equal(l.garageInfo, '1 box, 1 posti auto');
  assert.equal(l.comune, 'Novara');
  assert.equal(l.zona, 'Novara, Bicocca');
  assert.equal(l.state, 'ristrutturato');
  assert.equal(l.url, 'https://www.consorzioimmobiliare.com/it/vendite/pispi-novara-bicocca-tre-locali-box-16318-1392');
});

test('gestim (Artekasa): link e scheda', () => {
  const links = gestim.parseLinks(`<a href="https://www.artekasaimmobiliare.it/i-1460-vendita-3-locali-novara-1---centro/">x</a>
    <a href="/i-1205-vendita-villa-bogogno/">y</a><a href="/i-1453-affitto-4-locali-novara-3---sacro-cuore/">z</a>`, 'https://www.artekasaimmobiliare.it', 'artekasa');
  assert.deepEqual(links.map(l => [l.extId, l.rooms, l.comune]), [['1460', 3, 'Novara'], ['1205', null, 'Bogogno']]);
  const html = `<meta property="og:title" content="3 LOCALI in vendita a Novara - 1 - Centro Cod. 12226" />
<meta property="og:image" content="https://cdn6.gestim.biz/custom/01942/foto/1.jpg" />
<h1>3 LOCALI in vendita a Novara</h1><div>1 - Centro - Baluardo Quintino Sella, 1</div><div>€ 780.000</div><div>Cod. 12226</div>
<h2>Descrizione</h2><p>A Novara, in Baluardo Quintino Sella 1, appartamento ristrutturato con autorimessa doppia.</p><p>DEVI VENDERE LA TUA CASA? chiama</p>
<h2>Caratteristiche Scopri le caratteristiche di questo immobile</h2>
<ul><li>Totale mq: 137</li><li>Camere: 2</li><li>Locali: 3</li><li>Piano: 3</li><li>Box: Doppio</li></ul>`;
  const d = gestim.parseDetail(html);
  assert.equal(d.price, 780000);
  assert.equal(d.sqm, 137);
  assert.equal(d.rooms, 3);
  assert.equal(d.garage, 1);
  assert.equal(d.garageInfo, 'Box doppio');
  assert.equal(d.zona, 'Novara, Centro');
  assert.equal(d.state, 'ristrutturato');
  assert.equal(d.extId, '12226');
});

test('getrix (Arelli): card e scheda', () => {
  const list = `<div class="span4 property-item"><a href="/web/immobile_dettaglio.asp?cod_annuncio=383055&language=ita"><span>Vendita</span><span>Appartamento</span><span>ottime condizioni</span><span>a Briona</span><span>62 Mq</span><span>- 2 Vani</span></a></div>`;
  const [c] = getrix.parseList(list, 'https://www.arellirealestate.com');
  assert.equal(c.extId, '383055');
  assert.equal(c.comune, 'Briona');
  assert.equal(c.rooms, 2);
  const html = `<title>Appartamento in vendita a Briona - rif. IMMO-133398754</title><meta property="og:image" content="https://psa.im-cdn.it/image/1/xxl.jpg">
<div>Rif: IMMO-133398754</div><div>BRIONA</div><div>Condividi</div><div>Bilocale con cantina e box auto, completamente ristrutturato.</div><div>Consistenze</div>
<div>Prezzo € 67.400</div><div>Provincia Novara</div><div>Comune Briona</div><div>Indirizzo Via Generale Solaroli 1</div><div>Superficie</div><div>62 mq</div>
<div>Vani 2</div><div>Condizioni ottime condizioni</div>`;
  const d = getrix.parseDetail(html);
  assert.equal(d.price, 67400);
  assert.equal(d.sqm, 62);
  assert.equal(d.rooms, 2);
  assert.equal(d.comune, 'Briona');
  assert.equal(d.address, 'Via Generale Solaroli 1');
  assert.equal(d.state, 'ottime');
  assert.equal(d.garage, 1);
  assert.equal(d.title, 'Appartamento');
  // Impaginazione reale: etichetta e valore su righe diverse, e un "2 Vani1 Camere" prima della scheda.
  const real = `<title>Appartamento in vendita a Briona (Novara) - rif. IMMO-133398754</title>
<div>Rif: IMMO-133398754</div><div>Bilocale con cantina.</div><div>Consistenze</div><span>62 Mq</span><span>2 Vani</span><span>1 Camere</span>
<div>Rif</div><div>IMMO-133398754</div><dt>Prezzo</dt><dd>€ 67.400</dd><dt>Provincia</dt><dd>Novara</dd><dt>Comune</dt><dd>Briona</dd>
<dt>Indirizzo</dt><dd>Via Generale Solaroli 1</dd><dt>Superficie</dt><dd>62 mq</dd><dt>Vani</dt><dd>2</dd><dt>Camere</dt><dd>1</dd>
<dt>Condizioni</dt><dd>ottime condizioni</dd><dt>Box</dt><dd>si</dd>`;
  const r = getrix.parseDetail(real);
  assert.deepEqual([r.price, r.sqm, r.rooms, r.comune, r.state, r.garage], [67400, 62, 2, 'Briona', 'ottime', 1]);
});
