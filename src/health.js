// Controllo di salute delle sorgenti: capisce quando un sito è cambiato e il lettore non funziona più.
// Un problema va confermato per FAIL_RUNS giri di fila prima di notificare (evita falsi allarmi).
export const FAIL_RUNS = 2;

export function checkSource(name, status, items, history) {
  if (!status?.ok) return `errore: ${status?.error ?? 'sconosciuto'}`;
  // Gli avvisi email possono essere zero per giorni: lì conta solo l'errore.
  if (name === 'avvisi') return null;
  if (!items.length) return 'nessun annuncio letto (pagina o API cambiata?)';
  const prevCounts = history.map(r => r.status?.[name]).filter(s => s?.ok && s.count > 0).map(s => s.count).slice(0, 10);
  if (prevCounts.length >= 3) {
    const median = prevCounts.sort((a, b) => a - b)[Math.floor(prevCounts.length / 2)];
    if (items.length < median * 0.4) return `annunci crollati: ${items.length} invece di circa ${median}`;
  }
  const noPrice = items.filter(i => i.price == null).length / items.length;
  // Su Instagram molte didascalie non scrivono il prezzo: lì non è un segnale di guasto.
  if (name !== 'instagram' && noPrice > 0.5) return `${Math.round(noPrice * 100)}% degli annunci senza prezzo (struttura cambiata?)`;
  const withDetail = items.filter(i => i.detailAt);
  const detailFails = items.filter(i => i.detailError).length;
  if (detailFails >= 3 && detailFails > withDetail.length) return `schede di dettaglio illeggibili (${detailFails})`;
  return null;
}

// Aggiorna lo stato e restituisce i messaggi da inviare (guasto confermato o ripristino).
export function updateHealth(prevHealth = {}, problems) {
  const health = {};
  const msgs = [];
  for (const [name, problem] of Object.entries(problems)) {
    const p = prevHealth[name] ?? { fails: 0, alerted: false };
    if (problem) {
      const fails = p.fails + 1;
      const alert = fails >= FAIL_RUNS && !p.alerted;
      if (alert) msgs.push({ title: `⚠️ Lettore ${name} non funziona`, body: `${problem}\nProbabilmente il sito è cambiato: va aggiornato il lettore src/sources/${name}.js.`, url: '' });
      health[name] = { fails, alerted: p.alerted || alert, problem, since: p.since ?? new Date().toISOString() };
    } else {
      if (p.alerted) msgs.push({ title: `✅ Lettore ${name} di nuovo ok`, body: 'Il sito si legge di nuovo correttamente.', url: '' });
      health[name] = { fails: 0, alerted: false };
    }
  }
  return { health, msgs };
}
