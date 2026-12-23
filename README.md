# Case Novara

Il tuo "immobiliare.it personale": ogni 30 minuti legge gli annunci **direttamente dai siti delle agenzie** di Novara, li unisce, applica il tuo filtro e ti manda una **notifica sull'iPhone** quando compare una casa nuova (o c'è un ribasso). Se un sito cambia e il lettore smette di funzionare, ricevi una notifica ⚠️.

| Agenzia | Come si legge | Box / stato |
|---|---|---|
| Tecnocasa (+ Tecnorete, stessi annunci) | JSON dentro la pagina (`:estates`, `:estate`) | campi strutturati |
| SIM Immobiliare | API WordPress `/wp-json/wp/v2/properties` | campi strutturati |
| Tempocasa | elenco HTML `?page=N` + JSON-LD nella scheda | dalla descrizione |
| Malquati | elenco HTML `?pg=N` + tabella "Dettagli Principali" | condizioni strutturate, box dalla descrizione |
| Concliente (10 agenzie: Alfa, Bagnato, Icos, Marchio, Novara Immobiliare, Olivieri, Prospettive Casa, Provinelli, Vercelloni) | una pagina con tutti gli immobili | dall'inizio della descrizione |
| Consorzio Immobiliare | elenco AJAX con card complete | box strutturato, stato dalla descrizione |
| Artekasa | lettore **Gestim** (riusabile per altre agenzie Gestim) | campi "Box:", stato dalla descrizione |
| Arelli Real Estate | lettore **Getrix** (riusabile per altre agenzie Getrix) | "Condizioni", box dalla descrizione |
| Passarella, Savasta | lettore **Houzez** (API WordPress, riusabile) | box strutturato, stato dal testo |
| Novaria | elenco HTML `&pagina=N` + scheda | "Condizioni", box dalla descrizione |
| La Città Immobiliare | elenco HTML `?page=N` + scheda | "Stato Immobile", box dalla descrizione |
| Mondocasa | elenco HTML `?p=N` + scheda | "Stato conservazione", box dalla descrizione |
| RE/MAX (solo appartamenti a Novara) | dati dentro la pagina `?page=N` + scheda | dotazioni e stato della scheda |

Per aggiungere un'altra agenzia che usa Gestim, Getrix o WordPress con tema Houzez basta una riga in `config.json` con `"tipo": "gestim"`, `"getrix"` o `"houzez"`.

## 1. Provalo sul PC (5 minuti)

Serve Node.js 20 o più recente (`node --version`). Nessun `npm install`: non ci sono dipendenze.

```
npm test          # controlla i lettori su campioni
npm run dry       # un giro vero sui siti, le notifiche vengono solo stampate
npm run serve     # apri http://localhost:5173
```

Il primo giro dura qualche minuto (apre le schede di dettaglio con una pausa di 1,5 s tra una richiesta e l'altra). I giri successivi sono rapidi: le schede già lette restano in `docs/data.json`.

## 2. Notifiche sull'iPhone con ntfy (gratis, senza account)

1. Installa **ntfy** dall'App Store.
2. Inventa un nome lungo e segreto, per esempio `case-novara-` seguito da 12 lettere e numeri a caso. Chi conosce il nome può leggere le notifiche, quindi non usare parole facili.
3. Nell'app: **+** → scrivi il nome → Subscribe.
4. Prova dal PC (PowerShell): `$env:NTFY_TOPIC="il-tuo-nome"; node src/collect.js` → al primo giro non notifica le case già presenti, dal secondo sì.

## 3. Online con GitHub (gira anche a PC spento)

1. Su GitHub (account **personale**) crea un repository, per esempio `case-novara`. Deve essere **pubblico** per avere GitHub Pages gratis. Gli annunci sono già pubblici, ma il file dati mostra anche il tuo filtro di prezzo.
2. Dalla cartella del progetto:
   ```
   git init && git add . && git commit -m "Prima versione"
   git branch -M main
   git remote add origin https://github.com/<tuo-utente>/case-novara.git
   git push -u origin main
   ```
3. **Settings → Secrets and variables → Actions → New repository secret**: nome `NTFY_TOPIC`, valore = il nome del punto 2.
4. **Settings → Pages**: Source "Deploy from a branch", branch `main`, cartella `/docs`.
5. **Actions** → "Raccolta annunci" → **Run workflow** per il primo giro. Poi parte da solo ogni 30 minuti.
6. Sull'iPhone apri `https://<tuo-utente>.github.io/case-novara/` in Safari → Condividi → **Aggiungi alla schermata Home**.

Se il workflow stesso si rompe, GitHub ti manda una mail (Settings → Notifications → Actions).

### Se i siti bloccano GitHub

I server di GitHub hanno indirizzi da datacenter, e qualche sito potrebbe rifiutarli. Te ne accorgi dalla notifica ⚠️ "Lettore … non funziona". In quel caso fai girare la raccolta dal tuo PC con l'Utilità di pianificazione (PowerShell):

```
setx NTFY_TOPIC "il-tuo-nome"
schtasks /Create /SC MINUTE /MO 30 /TN "Case Novara" /TR "cmd /c cd /d C:\percorso\case-novara && node src\collect.js && git add docs/data.json && git commit -m dati && git push"
```

## Avvisi dei portali (Immobiliare.it, Idealista, Casa.it, Subito)

I portali non si leggono direttamente: i loro termini d'uso lo vietano e le protezioni anti-bot non vanno aggirate. Si usano invece le **ricerche salvate** con avviso email, che ogni portale offre gratis: gli avvisi arrivano in una casella Gmail dedicata, uno script Google li espone in modo privato e la raccolta li aggiunge all'app. Se la stessa casa c'è già dal sito dell'agenzia, viene mostrata una volta sola con l'etichetta "Su Immobiliare.it N giorni dopo": così si misura quanto anticipo hanno le agenzie.

1. Crea una casella Gmail apposta (es. `case.novara.avvisi@gmail.com`).
2. Su ogni portale, con quella email: fai la ricerca (Novara, prezzo, locali...), **Salva ricerca** e attiva gli avvisi **via email, immediati** se il portale lo permette.
3. Su <https://script.google.com>, collegato a quella casella: Nuovo progetto, incolla `apps-script/avvisi.gs` e cambia `CHIAVE` con una stringa lunga e casuale.
4. Esegui la funzione `prova` e concedi l'accesso a Gmail.
5. **Esegui il deploy → Nuovo deployment → App web**: Esegui come *Me*, Chi può accedere *Chiunque*. Copia l'URL.
6. Su GitHub, **Settings → Secrets → Actions**: nuovo segreto `ALERTS_URL` = l'URL dell'app web + `?key=LA_TUA_CHIAVE`.

Dal giro successivo gli annunci degli avvisi compaiono nell'app (filtro Agenzie → "Portali (avvisi)").

## Instagram (facoltativo, ma è dove alcune agenzie pubblicano in anteprima)

Si usa l'API ufficiale di Meta, **Business Discovery**: con il *tuo* account Instagram professionale puoi leggere i post pubblici di altri account professionali (le agenzie lo sono). Account già configurati: `tempocasa_novaraovest`, `tempocasanovara`, `sim_immobiliare`, `malquati_real_estate` (in `config.json` → `sorgenti.instagram.account`).

Configurazione una tantum (~20 minuti):

1. Nell'app Instagram: Impostazioni → Tipo di account → **passa a professionale** (Creator va bene, è gratis). Va bene anche un account secondario creato apposta.
2. Crea una **Pagina Facebook** (anche vuota) e collega l'account Instagram alla Pagina.
3. Su <https://developers.facebook.com> → **Crea app** → tipo *Business*. Aggiungi il prodotto **Instagram** (API con Facebook Login).
4. Apri **Graph API Explorer**, scegli la tua app, aggiungi i permessi `instagram_basic`, `pages_show_list`, `pages_read_engagement`, poi **Generate Access Token**.
5. Trova il tuo id Instagram: in Explorer esegui `me/accounts` (copi l'id della Pagina), poi `<id-pagina>?fields=instagram_business_account` → quel numero è `IG_USER_ID`.
6. Il token dell'Explorer dura poche ore: allungalo con lo strumento **Access Token Debugger → Extend Access Token** (60 giorni). Per un token senza scadenza crea un *System User* in Business Settings.
7. Su GitHub aggiungi i segreti `IG_USER_ID` e `IG_ACCESS_TOKEN`, poi in `config.json` metti `"attivo": true` sotto `instagram`.

Quando il token scade ricevi la notifica ⚠️ "Lettore instagram non funziona": basta rigenerarlo e aggiornare il segreto.

Le didascalie sono testo libero: prezzo, locali, mq, box, stato, zona e riferimento (es. `Rif: NT812`) si ricavano dal testo. Post "venduto", affitti, auguri e simili vengono scartati, e con `soloNovara: true` anche le case di altri comuni. Gli annunci senza prezzo non arrivano come notifica, ma li vedi nella pagina togliendo "Il mio filtro".

**Facebook**: le API di Meta per leggere i post di pagine altrui richiedono una revisione dell'app pensata per aziende, quindi per ora non è incluso. Di solito le agenzie pubblicano gli stessi post su Instagram e Facebook.

## Il tuo filtro

In `config.json` → `filtro` (vale per le notifiche). La pagina ha in più filtri suoi, che restano salvati sul telefono.

- `prezzoMin` / `prezzoMax`, `locali` (es. `[2]`)
- `garageObbligatorio`: solo case con box o posto auto coperto; `accettaGarageSconosciuto: true` include anche quelle in cui non si capisce
- `statiAccettati` + `paroleRistrutturato`: stato dichiarato o parole nella descrizione
- `zone`: es. `["sant'agabio", "centro", "veveri"]` (vuoto = tutta Novara)
- `prefiltro`: oltre questi limiti la scheda di dettaglio non viene nemmeno aperta (meno richieste ai siti)

## Aggiungere un'agenzia

Crea `src/sources/<nome>.js` con `export const name` e `export async function collect(cfg, ctx)` che restituisce annunci nel formato comune (`key, source, agency, title, zona, address, price, rooms, sqm, garage (1/0/null), state, description, url, image, publishedAt`). Aggiungila a `SOURCES` in `src/collect.js` e a `config.json`, poi scrivi un test in `test/`.

## Raccolta dal PC di casa (Tempocasa, SIM, Consorzio)

Questi tre siti bloccano i server di GitHub, quindi li legge il PC di casa ogni ora (mentre è acceso).
Serve Git e Node 20+ (`winget install Git.Git` e `winget install OpenJS.NodeJS.LTS`). Poi, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/DavideGT86/case-novara/main/pc/installa.ps1 | iex
```

Lo script scarica il progetto in `%USERPROFILE%\case-novara`, chiede l'argomento ntfy (finisce in `pc\pc.env`, non va su GitHub),
fa un giro di prova e crea l'attività pianificata **Case Novara**. Log: `pc\raccolta.log`.
Per toglierla: `Unregister-ScheduledTask -TaskName 'Case Novara'`.

## Preferiti e "Non mi interessa"

Su ogni casa ci sono la stella e l'occhio barrato. Le case segnate "Non mi interessa" spariscono dai risultati;
l'etichetta *Senza "Non mi interessa"* in alto le rimette tutte. I preferiti sono nella scheda **Preferiti**.
I segni restano sul telefono (nel browser), non su GitHub.
