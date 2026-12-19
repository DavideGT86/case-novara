/**
 * Case Novara – lettore degli avvisi email dei portali.
 *
 * Da installare nella casella Gmail dedicata che riceve gli avvisi delle ricerche salvate
 * (Immobiliare.it, Idealista, Casa.it, Subito...). Restituisce in JSON le email degli ultimi 7 giorni
 * di quei mittenti, solo a chi conosce la CHIAVE.
 *
 * Installazione (vedi README, sezione "Avvisi dei portali"):
 *  1. https://script.google.com → Nuovo progetto → incolla questo file.
 *  2. Sostituisci CHIAVE con una stringa lunga e casuale.
 *  3. Esegui una volta la funzione `prova` e concedi l'accesso a Gmail.
 *  4. Esegui il deploy → Nuovo deployment → tipo "App web" → Esegui come: Me → Chi può accedere: Chiunque.
 *  5. Copia l'URL dell'app web, aggiungi in fondo ?key=LA_TUA_CHIAVE e salvalo su GitHub come segreto ALERTS_URL.
 */
const CHIAVE = 'CAMBIAMI-con-una-chiave-lunga-e-casuale';
const RICERCA = 'newer_than:7d from:(immobiliare.it OR idealista.it OR idealista.com OR casa.it OR subito.it OR trovacasa.it OR wikicasa.it)';

function leggiAvvisi() {
  const threads = GmailApp.search(RICERCA, 0, 60);
  const limite = Date.now() - 7 * 86400000;
  const messages = [];
  threads.forEach(t => t.getMessages().forEach(m => {
    if (m.getDate().getTime() < limite) return;
    messages.push({
      id: m.getId(),
      from: m.getFrom(),
      subject: m.getSubject(),
      date: m.getDate().toISOString(),
      html: m.getBody().slice(0, 250000),
    });
  }));
  return messages;
}

function doGet(e) {
  const ok = e && e.parameter && e.parameter.key === CHIAVE && CHIAVE.indexOf('CAMBIAMI') !== 0;
  const body = ok ? { messages: leggiAvvisi() } : { error: 'chiave non valida' };
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

// Da eseguire a mano la prima volta: chiede l'autorizzazione e mostra quante email trova.
function prova() {
  const msgs = leggiAvvisi();
  Logger.log(msgs.length + ' avvisi negli ultimi 7 giorni');
  msgs.slice(0, 5).forEach(m => Logger.log(m.date + ' | ' + m.from + ' | ' + m.subject));
}
