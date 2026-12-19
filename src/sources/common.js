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
