// Il tuo filtro. Restituisce { ok, motivi } così si capisce perché un annuncio è escluso.
export function matches(l, f) {
  const no = [];
  if (l.price == null) no.push('prezzo sconosciuto');
  else {
    if (f.prezzoMin != null && l.price < f.prezzoMin) no.push('prezzo basso');
    if (f.prezzoMax != null && l.price > f.prezzoMax) no.push('prezzo alto');
  }
  if (f.locali?.length && !f.locali.includes(l.rooms)) no.push('locali');
  if (f.garageObbligatorio) {
    if (l.garage === 0) no.push('senza garage');
    else if (l.garage == null && !f.accettaGarageSconosciuto) no.push('garage da verificare');
  }
  if (f.statoObbligatorio) {
    const s = (l.state || '').toLowerCase();
    const okState = f.statiAccettati?.some(x => s.includes(x.toLowerCase()));
    const okWords = f.paroleRistrutturato?.some(w => (l.description || '').toLowerCase().includes(w));
    if (/da ristrutturare|da rimodernare/.test(s)) no.push('da ristrutturare');
    else if (!okState && !okWords) no.push('stato');
  }
  if (f.zone?.length) {
    const where = `${l.zona || ''} ${l.address || ''} ${l.description || ''}`.toLowerCase();
    if (!f.zone.some(z => where.includes(z.toLowerCase()))) no.push('zona');
  }
  return { ok: no.length === 0, motivi: no };
}

export const prefilter = p => l =>
  (l.price == null || l.price <= p.prezzoMax) && (l.rooms == null || l.rooms <= p.localiMax);
