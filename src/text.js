// Regole comuni per capire garage e stato dal testo libero degli annunci.

const GARAGE_SI = /\b(box(\s+auto)?|garage|autorimessa|posto\s+auto(\s+coperto)?|posti\s+auto)\b/i;
const GARAGE_NO = /\b(senza|privo\s+di|non\s+(è\s+)?(presente|compreso|incluso))\s+(il\s+)?(box|garage|posto\s+auto)\b/i;
const GARAGE_OPZ = /(possibilit[aà]|eventuale|a\s+parte|acquistabile|disponibile\s+separatamente|in\s+aggiunta)[^.]{0,60}\b(box|garage|posto\s+auto)\b|\b(box|garage|posto\s+auto)\b[^.]{0,40}\b(a\s+parte|separatamente|in\s+aggiunta|facoltativ)/i;

// 1 = sì, 0 = no, null = non si capisce. "opzionale" conta come null: da verificare a mano.
export function garageFromText(text) {
  const t = text || '';
  if (GARAGE_NO.test(t)) return 0;
  if (GARAGE_OPZ.test(t)) return null;
  return GARAGE_SI.test(t) ? 1 : null;
}

const STATI = [
  ['da ristrutturare', /\bda\s+(ristrutturare|rimodernare|riattare|sistemare)|\b(necessita|richiede)\s+(di\s+)?(lavori|interventi|ristrutturazione)/i],
  ['ristrutturato', /\b(completamente|totalmente|interamente|recentemente|appena|parzialmente)?\s*(ristrutturat|rimodernat|rinnovat|riqualificat)[oaie]/i],
  ['nuovo', /\b(nuova\s+costruzione|di\s+nuova\s+realizzazione|mai\s+abitat)/i],
  ['ottimo', /\bottim[oe]\s+(stato|condizioni)/i],
  ['buono', /\bbuon[oe]?\s+(stato|condizioni)/i],
  ['abitabile', /\b(abitabile\s+da\s+subito|pronto\s+da\s+(vivere|abitare))/i],
];

export function stateFromText(text) {
  for (const [name, re] of STATI) if (re.test(text || '')) return name;
  return null;
}
