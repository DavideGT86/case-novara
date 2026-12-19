// Notifiche push con ntfy.sh: sull'iPhone basta l'app "ntfy" iscritta allo stesso argomento.
// L'argomento è la "password" del canale: tienilo lungo e segreto (variabile NTFY_TOPIC).
const fmt = n => (n == null ? '?' : n.toLocaleString('it-IT'));

export function describe(l, motivo = 'Nuova casa') {
  return {
    title: `${motivo}: ${l.title || 'immobile'} ${fmt(l.price)} €`,
    body: [
      [l.zona, l.address].filter(Boolean).join(' – '),
      [l.rooms && `${l.rooms} locali`, l.sqm && `${l.sqm} m²`, l.garage === 1 && (l.garageInfo || 'garage'), l.state].filter(Boolean).join(' · '),
      l.agency,
    ].filter(Boolean).join('\n'),
    url: l.url,
  };
}

export async function send(msgs, { topic = process.env.NTFY_TOPIC, server = process.env.NTFY_SERVER || 'https://ntfy.sh', dry = false, log = console.log } = {}) {
  for (const m of msgs) {
    if (dry || !topic) { log(`  [notifica${topic ? '' : ' (NTFY_TOPIC non impostato)'}] ${m.title} → ${m.url}`); continue; }
    const res = await fetch(`${server}/${encodeURIComponent(topic)}`, {
      method: 'POST',
      body: m.body,
      headers: { Title: encodeHeader(m.title), ...(m.url ? { Click: m.url } : {}), Tags: m.tags ?? 'house', Priority: m.priority ?? '4' },
    });
    if (!res.ok) log(`  ! ntfy ${res.status}: ${await res.text()}`);
  }
}

// Le intestazioni HTTP accettano solo ASCII: ntfy capisce la codifica RFC 2047.
const encodeHeader = s => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`);
