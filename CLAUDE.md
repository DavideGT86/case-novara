# Case Novara: note per Claude

Aggregatore personale di annunci immobiliari di Novara. Node ≥20, ES modules, **nessuna dipendenza npm** (tenerlo così).

- `src/collect.js`: un giro (sorgenti → unione con `docs/data.json` → filtro → notifiche ntfy → salvataggio).
- `src/sources/*.js`: un lettore per sito, ognuno esporta `name` e `collect(cfg, ctx)`. `ctx.prev` = annunci del giro prima (per non riaprire i dettagli), `ctx.prefilter(item)` = se vale la pena aprire il dettaglio.
- `src/health.js`: un problema confermato per 2 giri di fila → notifica ⚠️; al ripristino → ✅. Una sorgente rotta o sospetta non disattiva i suoi annunci.
- Errori "temporanei" (`e.temporaneo` in `http.js`: rete, 202, 403, 429, 5xx) avvisano solo dopo 12 ore senza letture: Passarella, Savasta e Novaria rifiutano alcuni computer di GitHub (quasi sempre quelli in `us-west-2`) e al giro dopo tornano leggibili.
- `docs/index.html`: pagina Vue 3 (CDN), legge `docs/data.json`. Pubblicata con GitHub Pages da `/docs`.
- `.github/workflows/raccolta.yml`: cron ogni 30 min, commit di `docs/data.json`.

Struttura dei siti (verificata il 19/12/2026):
- Tecnocasa: `<estates-index :estates="…" :pagination="…">` (JSON con entità HTML), pagine `…/novara.html/pag-N`; dettaglio `<estate-show-v1 :estate="…">` con `features.box`, `features.car_places`, `energy_data.building_state`. Tecnorete.it ha gli stessi annunci: non aggiungerlo come sorgente.
- SIM: `/wp-json/wp/v2/properties` (tema Houzez), `property_meta.fave_*`, filtro con `class_list` `property_status-vendita` e `property_city-novara`.
- Tempocasa: `/it/vendita/novara/novara?page=N`, card `<div class="foto-card-container">`; dettaglio JSON-LD `RealEstateListing`. Box solo nella descrizione.
- Malquati: `/immobili/?pg=N`, link `/immobile/<id>-vendita-<Tipo>-<Comune>-<rif>`; dettaglio `.title-detail-immobile`, `.price`, `.content-text`, etichette "Superficie/Locali/Condizioni".

- Concliente (10 agenzie): una sola pagina `/vendita/` (~2,8 MB) con blocchi `.mk-text-block` (logo agenzia, "Comune | Zona", "Tipo - NNmq", `RIF.`, estratto, prezzo). Solo gli immobili in evidenza hanno una scheda: si usano i dati dell'elenco.
- Consorzio Immobiliare: POST `/ajax.html?azi=Archivio&lin=it&n=N` con i parametri di ricerca (`Src_Li_Tip=V`); card complete (prezzo, m², locali, box). Non inviare i campi anti-bot del form (`T_EField`, `H_UField`).
- Lettori generici in config con `"tipo"`: `gestim` (es. Artekasa: link `/i-<id>-vendita-<n>-locali-<comune>-…/`, pagine AJAX `immobili_elenco_dettaglio.php?p=N` con cookie di sessione, scheda "Etichetta: valore") e `getrix` (es. Arelli: `immobili.asp?...&num_page=N`, scheda "Prezzo € …", "Comune …", "Vani …", "Condizioni …").
- Sei agenzie aggiunte il 23/12/2026 (Passarella, Savasta, Novaria, La Città, Mondocasa, RE/MAX): si leggono con `LETTORE` di `http.js` (User-Agent `case-novara-reader/1.0`). Savasta e Novaria chiudono la connessione al finto Chrome predefinito.
- `houzez` (generico, `"tipo": "houzez"`): `class_list` con prefisso a volte ripetuto (`property_city-property_city-novara`), `property_label-in-trattativa` → "(in trattativa)" nel titolo, terreni e venduti esclusi. SIM resta in `sim.js` (campi suoi).
- RE/MAX: oggetti `"property":{…}` nelle stringhe `self.__next_f.push`, link abbinato dal codice. `/api/` è vietato da robots.txt. Il testo "Perché comprare…" della scheda è generato dall'AI: non usarlo per box/stato.
- Mondocasa: prima pagina senza parametro, poi `?p=1`, `?p=2`. Modello Gestim diverso da `gestim.js`.
- Avvisi dei portali: NON leggere Immobiliare/Idealista/Casa.it/Subito direttamente (termini d'uso + anti-bot). Si leggono le email delle ricerche salvate tramite `apps-script/avvisi.gs` (segreto `ALERTS_URL`); `src/sources/avvisi.js` estrae i link (anche di tracciamento, cache in `data.json` → `cache.avvisi`) e il testo vicino. I doppioni con le agenzie (`sameHome`) hanno `dupOf` e finiscono in `portali[]` dell'annuncio dell'agenzia.
- Instagram: Graph API `business_discovery.username(<account>){media{caption,permalink,timestamp,media_type,media_url,thumbnail_url}}` con `IG_USER_ID`/`IG_ACCESS_TOKEN` (segreti GitHub). Parsing delle didascalie in `parseCaption`. Mai stampare il token.

Quando un lettore si rompe: apri il sito, guarda cosa è cambiato, aggiorna parser e test in `test/sources.test.js`, poi `npm test`.
Regole: richieste lente (delayMs), niente login, niente aggiramento di blocchi.
