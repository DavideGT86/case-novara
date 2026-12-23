// Completa un annuncio dell'elenco con i dati del dettaglio, senza riaprire pagine già lette.
export async function withDetail(item, ctx, fetchDetail) {
  const prev = ctx.prev.get(item.key);
  const fresh = prev?.detailAt && Date.now() - Date.parse(prev.detailAt) < 3 * 86400e3;
  const unchanged = fresh && prev.price === item.price;
  if (unchanged) {
    return { ...pickDetail(prev), ...stripNull(item), detailAt: prev.detailAt };
  }
  if (!ctx.prefilter(item)) return item;
  try {
    const d = await fetchDetail(item);
    return { ...item, ...stripNull(d), detailAt: new Date().toISOString() };
  } catch (e) {
    ctx.log(`  ! dettaglio non letto (${item.url}): ${e.message}`);
    return { ...(prev ? pickDetail(prev) : {}), ...stripNull(item), detailError: e.message };
  }
}

const DETAIL_KEYS = ['address', 'garage', 'garageInfo', 'state', 'description', 'publishedAt', 'floor', 'agency', 'sqm', 'rooms'];
const pickDetail = l => Object.fromEntries(DETAIL_KEYS.filter(k => l[k] != null).map(k => [k, l[k]]));
const stripNull = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));

// Schede con l'etichetta su una riga e il valore su quella dopo ("Locali" / "3").
export const valueAfter = (lines, label) => {
  const i = lines.findIndex(l => l.toLowerCase() === label.toLowerCase());
  return i >= 0 ? lines[i + 1] ?? null : null;
};

// Legge le pagine di un elenco finché ne arrivano di nuove. parse(html) → annunci con "key".
export async function readPages(max, load, parse) {
  const found = new Map();
  for (let p = 0; p < max; p++) {
    const fresh = parse(await load(p)).filter(l => !found.has(l.key));
    if (!fresh.length) break;
    fresh.forEach(l => found.set(l.key, l));
  }
  return [...found.values()];
}
