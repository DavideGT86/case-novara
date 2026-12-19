// malquati.com: WordPress con tema proprio, elenco HTML con "?pg=N".
// Il link dice già contratto, tipologia e comune: /immobile/<id>-vendita-<Tipo>-<Comune>-<rif>.
// Il dettaglio ha una tabella "Dettagli Principali" (Superficie, Locali, Condizioni...).
import { getText, htmlLines, stripHtml, toInt } from '../http.js';
import { garageFromText, stateFromText } from '../text.js';
import { withDetail } from './common.js';

export const name = 'malquati';

const LINK = /href="(https:\/\/www\.malquati\.com\/immobile\/(\d+)-(vendita|affitto)-([A-Za-z]+)-([^"]+?)-([\w]+))"/g;

export function parseList(html, comune = 'Novara') {
  const items = new Map();
  for (const m of html.matchAll(LINK)) {
    const [, url, id, contratto, tipo, luogo] = m;
    if (contratto !== 'vendita') continue;
    if (comune && luogo.replace(/-/g, ' ').toLowerCase() !== comune.toLowerCase()) continue;
    if (!/appartamento|semindipendente|indipendente/i.test(tipo)) continue;
    items.set(id, {
      key: `malquati:${id}`,
      source: name,
      agency: 'Malquati Real Estate',
      extId: id,
      title: tipo,
      zona: luogo.replace(/-/g, ' '),
      url,
    });
  }
  return { items: [...items.values()], hasLinks: /\/immobile\/\d+-/.test(html) };
}

export function parseDetail(html) {
  const lines = htmlLines(html);
  const after = label => {
    const i = lines.findIndex(l => l.toLowerCase() === label.toLowerCase());
    return i >= 0 ? lines[i + 1] : null;
  };
  const block = cls => (html.match(new RegExp(`<(h1|h2|div)[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)</\\1>`)) ?? [])[2];
  const head = stripHtml(html.match(/<h2[^>]*class="title[^"]*"[^>]*>([\s\S]*?)<\/h2>/)?.[1]) || (lines.find(l => /^VENDITA\s*-/i.test(l)) ?? '');
  const titleLine = stripHtml(block('title-detail-immobile')) || (lines.find(l => /Rif\.\s*\S+$/.test(l) && /,/.test(l)) ?? '');
  const priceLine = stripHtml(block('price')) || lines.find(l => /^[\d.]+\s*€$/.test(l));
  const description = stripHtml(block('content-text')).split(/Vuoi saperne di più/i)[0].trim();
  const box = after('Box') ?? after('Box auto') ?? after('Posto auto');
  const condizioni = after('Condizioni');
  return {
    title: titleLine.replace(/\s*-\s*Rif\..*$/, '').split(',').pop()?.trim() || null,
    price: toInt(priceLine),
    sqm: toInt(after('Superficie')) ?? toInt((head.match(/(\d+)\s*MQ/i) ?? [])[1]),
    rooms: toInt(after('Locali')) ?? toInt((head.match(/(\d+)\s*vani/i) ?? [])[1]),
    garage: box ? 1 : garageFromText(description),
    garageInfo: box ? `Box ${box}` : null,
    state: condizioni ? condizioni.toLowerCase() : stateFromText(description),
    description: description.slice(0, 1500),
    floor: after('Piano'),
    address: (description.match(/\b(via|viale|corso|piazza|strada|largo)\s+[A-ZÀ-Ü][\w'À-ü ]+?\s*\d*\b/i) ?? [])[0] ?? null,
  };
}

export async function collect(cfg, ctx) {
  const items = new Map();
  for (let p = 1; p <= (cfg.maxPagine ?? 15); p++) {
    const url = p === 1 ? cfg.pagina : `${cfg.pagina}?pg=${p}`;
    const { items: page, hasLinks } = parseList((await getText(url)).text, cfg.comune);
    if (!hasLinks) break;
    page.forEach(i => items.set(i.key, i));
  }
  // L'elenco non dà prezzo e locali: il dettaglio si apre per tutti, una volta sola (poi resta in cache).
  const permissive = { ...ctx, prefilter: () => true };
  const out = [];
  for (const it of items.values()) {
    const prev = ctx.prev.get(it.key);
    const base = prev?.detailAt ? { ...it, price: prev.price } : it;
    out.push(await withDetail(base, permissive, async x => parseDetail((await getText(x.url)).text)));
  }
  return out;
}
