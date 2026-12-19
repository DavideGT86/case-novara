// Richieste HTTP gentili (una alla volta, con pausa) e piccoli aiuti per leggere HTML.
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

let last = 0;
let delay = 1500;
export const setDelay = ms => { delay = ms; };
export const sleep = ms => new Promise(r => setTimeout(r, ms));

async function polite() {
  const wait = last + delay - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
}

export async function getText(url, init = {}) {
  await polite();
  const res = await fetch(url, {
    ...init,
    headers: { 'User-Agent': UA, 'Accept-Language': 'it-IT,it;q=0.9', ...(init.headers || {}) },
  });
  if (!res.ok) {
    const body = (await res.text().catch(() => '')).slice(0, 200).replace(/\s+/g, ' ');
    throw new Error(`HTTP ${res.status} su ${url.replace(/access_token=[^&]+/, 'access_token=***')}${body ? ` — ${body}` : ''}`);
  }
  return { text: await res.text(), headers: res.headers };
}

export async function getJson(url) {
  const { text, headers } = await getText(url, { headers: { Accept: 'application/json' } });
  return { json: JSON.parse(text), headers };
}

export function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;|&apos;/g, "'")
    .replace(/&#8217;|&#8216;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&euro;/g, '€')
    .replace(/&ndash;/g, '–')
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
}

// Valore JSON di un attributo Vue (es. :estates="...") nel tag di apertura indicato.
export function vueProp(html, tag, prop) {
  const start = html.indexOf('<' + tag);
  if (start < 0) return null;
  // Il valore è racchiuso tra virgolette e non ne contiene (sono codificate come &quot;):
  // si cerca dal tag in poi, senza fermarsi al primo ">" che può comparire nel JSON.
  const m = html.slice(start, start + 2_000_000).match(new RegExp('\\s' + prop.replace(':', '\\:') + '="([^"]*)"'));
  return m ? JSON.parse(decodeEntities(m[1])) : null;
}

// HTML -> righe di testo pulite.
export function htmlLines(html) {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h\d|tr|td|dt|dd|span|a|strong|section)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .split('\n')
    .map(s => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export const stripHtml = s => decodeEntities((s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export const toInt = s => {
  if (typeof s === 'number') return Math.round(s);
  const d = String(s ?? '').replace(/[^\d]/g, '');
  return d ? Number(d) : null;
};
