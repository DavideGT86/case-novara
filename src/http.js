// Richieste HTTP gentili (una alla volta, con pausa) e piccoli aiuti per leggere HTML.
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
// Per i siti nuovi ci si presenta per quello che si è. Savasta e Novaria chiudono la connessione a un finto Chrome.
export const LETTORE = { headers: { 'User-Agent': 'case-novara-reader/1.0' } };

let last = 0;
let delay = 1500;
export const setDelay = ms => { delay = ms; };
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// Rifiuto o guasto di rete: di solito passa al giro dopo (GitHub cambia computer ogni volta), non vuol dire che il sito è cambiato.
const temporaneo = msg => Object.assign(new Error(msg), { temporaneo: true });

async function polite() {
  const wait = last + delay - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
}

const TIMEOUT_MS = 20000;
let verbose = false;
export const setVerbose = v => { verbose = v; };
const safe = u => u.replace(/access_token=[^&]+/, 'access_token=***');

// Cookie minimi per i siti che tengono la ricerca in sessione (es. Gestim): passare { jar: new Map() }.
const cookieHeader = jar => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
function storeCookies(jar, headers) {
  const list = headers.getSetCookie?.() ?? [headers.get('set-cookie')].filter(Boolean);
  for (const c of list) {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
}

export async function getText(url, init = {}, attempt = 1) {
  await polite();
  const t0 = Date.now();
  const { jar, ...rest } = init;
  let res;
  try {
    res = await fetch(url, {
      ...rest,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'User-Agent': UA, 'Accept-Language': 'it-IT,it;q=0.9',
        ...(jar?.size ? { Cookie: cookieHeader(jar) } : {}),
        ...(rest.headers || {}),
      },
    });
    if (jar) storeCookies(jar, res.headers);
  } catch (e) {
    const why = e.name === 'TimeoutError' ? `nessuna risposta in ${TIMEOUT_MS / 1000}s` : e.cause?.code || e.message;
    if (attempt < 2) return getText(url, init, attempt + 1);
    throw temporaneo(`${why} su ${safe(url)}`);
  }
  if (verbose) console.log(`    ${res.status} ${Date.now() - t0}ms ${safe(url)}`);
  if (res.status >= 500 && attempt < 2) return getText(url, init, attempt + 1);
  // 202 = pagina di controllo anti-bot al posto del contenuto (Savasta, Novaria): non si aggira, si riprova al giro dopo.
  if (res.status === 202) throw temporaneo(`il sito ha rifiutato la lettura (HTTP 202) su ${safe(url)}`);
  if (!res.ok) {
    const body = (await res.text().catch(() => '')).slice(0, 200).replace(/\s+/g, ' ');
    const msg = `HTTP ${res.status} su ${safe(url)}${body ? ` — ${body}` : ''}`;
    throw res.status === 403 || res.status === 429 || res.status >= 500 ? temporaneo(msg) : new Error(msg);
  }
  const text = await res.text().catch(e => { throw temporaneo(`risposta interrotta (${e.cause?.code || e.name}) su ${safe(url)}`); });
  return { text, headers: res.headers };
}

export async function getJson(url, init = {}) {
  const { text, headers } = await getText(url, { ...init, headers: { Accept: 'application/json', ...init.headers } });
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
