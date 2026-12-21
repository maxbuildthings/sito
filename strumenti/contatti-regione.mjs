// Le strutture ricettive dell'Umbria (open data della Regione) → una mail ciascuna su un difetto vero del loro sito, visto adesso.
// Uso: node strumenti/contatti-regione.mjs <quante> <uscita.json> [--csv file]
//   Scarica l'elenco della Regione, toglie chi ha già avuto una mail (inviati.md), gli esclusi e l'elenco riservato
//   (esclusi.mjs), poi controlla dal vivo i siti partendo dai più vicini a Marsciano finché non ha <quante> mail.
//   Ogni frase della mail è un fatto controllato in questo giro: «non si apre» ed «errore» sono riprovati e poi confermati
//   con un browser vero (Chromium); a chi nell'elenco non ha un sito si cerca prima il dominio col suo nome (nome.it, nome.com).
//   Le mail le manda manda-mail.mjs (prima senza --vai). Il riepilogo dei difetti trovati va su stderr.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { motivoEsclusione, haImpronte, norma, nucleo, dominio, emails, telefoni } from './esclusi.mjs';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const CSV_URL = 'https://dati.regione.umbria.it/dataset/fe851d0b-e735-482b-9828-de81c9818b4b/resource/062d7bd6-f9c6-424e-9003-0b7cb3744cab/download/dati_strutture_ricettive.csv';
const FONTE = 'https://dati.regione.umbria.it/dataset/strutture-ricettive';
const MARSCIANO = [42.9095, 12.3378];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PARALLELI = 24;

const arg = process.argv.slice(2);
const quante = +arg[0], uscita = arg[1];
if (!quante || !uscita) { console.error('Uso: node strumenti/contatti-regione.mjs <quante> <uscita.json> [--csv file]'); process.exit(1); }
if (!haImpronte()) { console.error('Manca l\'elenco riservato (promo/contatti/impronte-riservate.json).'); process.exit(1); }
const log = (...a) => console.error(...a);
const pausa = ms => new Promise(r => setTimeout(r, ms));

// --- L'elenco della Regione (una copia al giorno in promo/contatti/regione/, fuori da git) ---
const oggi = new Date().toISOString().slice(0, 10);
const cartella = join(radice, 'promo/contatti/regione');
mkdirSync(cartella, { recursive: true });
let fileCsv = arg.includes('--csv') ? arg[arg.indexOf('--csv') + 1] : join(cartella, `strutture-${oggi}.csv`);
if (!existsSync(fileCsv)) {
  const r = await fetch(CSV_URL, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) { console.error(`CSV della Regione: ${r.status}`); process.exit(1); }
  writeFileSync(fileCsv, Buffer.from(await r.arrayBuffer()));
}
function leggiCsv(t) {
  const righe = []; let riga = [], campo = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else q = false; } else campo += ch; }
    else if (ch === '"') q = true;
    else if (ch === ';') { riga.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; riga.push(campo); righe.push(riga); riga = []; campo = ''; }
    else campo += ch;
  }
  if (campo || riga.length) { riga.push(campo); righe.push(riga); }
  const [h, ...resto] = righe.filter(r => r.length > 1);
  return resto.map(r => Object.fromEntries(h.map((k, i) => [k.trim(), (r[i] || '').trim()])));
}
const strutture = leggiCsv(readFileSync(fileCsv, 'utf8'));

// --- Chi si può scrivere ---
const tipiAmmessi = new Set(['Albergo', 'Affittacamere', 'Agriturismo', 'Case e appartamenti per vacanze', 'Country house', 'Bed & Breakfast',
  "Residenza d'epoca", 'Campeggio', 'Camping village', 'Villaggio-Albergo', 'Albergo diffuso', 'Villaggio turistico', 'Fattoria didattica con pernottamento']);
const registro = existsSync(join(radice, 'promo/contatti/inviati.md')) ? readFileSync(join(radice, 'promo/contatti/inviati.md'), 'utf8') : '';
const giaEmail = new Set(), giaNomi = new Set(), giaDomini = new Set();
for (const r of registro.split('\n').filter(r => r.startsWith('- '))) {
  const m = r.match(/^- [\d-]+ [\d:]+ · (.*?) <([^>]+)>/); if (!m) continue;
  giaEmail.add(m[2].toLowerCase()); giaNomi.add(nucleo(m[1]).join(' ')); const d = dominio(m[2]); if (d) giaDomini.add(d);
}
const distanza = (lat, lon) => {
  if (!lat || !lon) return 9999;
  const r = Math.PI / 180, dLat = (lat - MARSCIANO[0]) * r, dLon = (lon - MARSCIANO[1]) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(MARSCIANO[0] * r) * Math.cos(lat * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
};
const scarti = {};
const scarta = motivo => { scarti[motivo] = (scarti[motivo] || 0) + 1; };
// Telefoni ed email delle voci che un sito ce l'hanno: la stessa struttura a volte è nell'elenco due volte, una sola col sito.
const conSito = { tel: new Set(), email: new Set() };
for (const s of strutture) if ((s.WEB || '').trim()) {
  for (const t of telefoni([s.TELEFONO, s.TELEFONO2, s.FAX].filter(Boolean).join(';'))) conSito.tel.add(t);
  for (const e of emails(s.EMAIL)) conSito.email.add(e);
}
// Chi ha un telefono o un'email straniera riceverebbe una mail in italiano che non fa per lui.
const estero = (tel, email) => /(^|;)\s*(\+|00)(?!39)\d/.test(tel) || !/\.(it|com|net|org|eu|info|biz)$/.test(email.split('@')[1]) || /@(gmx|web|t-online|freenet|orange|wanadoo|free|laposte|btinternet|ziggo|bluewin)\./.test(email);
const visti = new Set();
const candidati = [];
for (const s of strutture.map(s => ({ ...s, km: distanza(+String(s.COORDY).replace(',', '.'), +String(s.COORDX).replace(',', '.')) })).sort((a, b) => a.km - b.km)) {
  const email = emails(s.EMAIL)[0];
  if (!email) { scarta('senza email'); continue; }
  if (!tipiAmmessi.has(s.TIPOLOGIA)) { scarta(`tipo ${s.TIPOLOGIA}`); continue; }
  if (visti.has(email)) { scarta('email doppia'); continue; }
  visti.add(email);
  const tel = [s.TELEFONO, s.TELEFONO2, s.FAX].filter(Boolean).join(';');
  if (giaEmail.has(email) || giaNomi.has(nucleo(s.DENOMINAZIONE).join(' ')) || (dominio(email) && giaDomini.has(dominio(email))) || (dominio(s.WEB) && giaDomini.has(dominio(s.WEB)))) { scarta('già scritto'); continue; }
  const motivo = motivoEsclusione(s.DENOMINAZIONE, { email, tel, web: s.WEB });
  if (motivo) { scarta(motivo.startsWith('in esclusi') ? 'esclusi.md' : `riservato: ${motivo.replace(/ \(.*/, '')}`); continue; }
  if (estero(tel, email)) { scarta('recapiti esteri'); continue; }
  if (!(s.WEB || '').trim() && (conSito.email.has(email) || telefoni(tel).some(t => conSito.tel.has(t)))) { scarta('stessi recapiti di una voce col sito'); continue; }
  candidati.push({ ...s, email, tel });
}
log(`${strutture.length} strutture → ${candidati.length} da controllare · scartate: ${Object.entries(scarti).map(([k, v]) => `${k} ${v}`).join(' · ')}`);

// --- Rete ---
async function dns(nome, tipo) {
  for (let i = 0; i < 2; i++) {
    try { const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(nome)}&type=${tipo}`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(8000) }); if (r.ok) return await r.json(); } catch {}
    await pausa(500);
  }
  return null;
}
async function apri(url) {
  try {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'accept-language': 'it-IT,it;q=0.9' } });
    const corpo = Buffer.from(await r.arrayBuffer()).subarray(0, 3e6);
    return { ok: true, stato: r.status, finale: r.url, html: corpo.toString('latin1'), server: r.headers.get('server') || '' };
  } catch (e) {
    let c = e.cause; while (c?.cause && !c.code) c = c.cause;
    return { ok: false, errore: c?.code || e.name || 'errore' };
  }
}
const CERT_ROTTO = /CERT_HAS_EXPIRED|ERR_TLS_CERT_ALTNAME_INVALID|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN/;
// Una mail con un dominio morto rimbalza: si controlla prima che il dominio riceva posta.
async function riceve(email) {
  const d = email.split('@')[1];
  if (!dominio(email)) return true; // provider di posta (gmail, libero…): riceve
  const mx = await dns(d, 'MX');
  if (!mx) return true; // DNS non raggiungibile: non si decide su un guasto nostro
  if (mx.Status === 3) return false;
  if ((mx.Answer || []).some(a => a.type === 15)) return true;
  const a = await dns(d, 'A');
  return !!(a && (a.Answer || []).some(x => x.type === 1));
}

// --- Cosa dice la pagina ---
const PORTALI = [[/facebook\.com|fb\.me/, 'Facebook'], [/instagram\.com/, 'Instagram'], [/booking\.com/, 'Booking'], [/airbnb\./, 'Airbnb'], [/tripadvisor\./, 'Tripadvisor'],
  [/expedia\.|(^|[\/.])hotels\.com|trivago\./, 'un portale di prenotazioni'], [/agriturismo\.it|agriturismi\.it|bed-and-breakfast\.it|bedandbreakfast\.it|umbriatourism\.it|casevacanza\.it|subito\.it|google\.[a-z.]+\/maps|g\.page|maps\.app\.goo\.gl/, 'un portale']];
const GRATUITI = [[/altervista\.org$/, 'Altervista'], [/wordpress\.com$/, 'WordPress.com'], [/wixsite\.com$/, 'Wix'], [/jimdo(site|free)?\.com$|jimdosite\.com$/, 'Jimdo'],
  [/blogspot\.[a-z.]+$/, 'Blogspot'], [/weebly\.com$/, 'Weebly'], [/webnode\.[a-z.]+$/, 'Webnode'], [/sitew\.[a-z.]+$/, 'SiteW'], [/business\.site$/, 'Google'], [/godaddysites\.com$/, 'GoDaddy'], [/xoom\.it$|interfree\.it$|supereva\.it$/, 'un hosting gratuito']];
function visibile(html) {
  return html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&copy;|&#169;|&#xa9;/gi, '©').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}
function leggiPagina(p) {
  const html = p.html, testo = visibile(html), basso = testo.toLowerCase();
  const fatti = {};
  const trova = (re) => { const m = testo.match(re); return m ? m[0].trim().slice(0, 80) : ''; };
  // Lo stanno già rifacendo: scriverglielo non serve.
  if (/stiamo aggiornando|stiamo rinnovando|nuovo sito|new website|nuova versione del sito|sito rinnovato|presto online|torneremo online/i.test(basso)) return { aggiorna: true };
  const contatti = /[\w.-]+@[\w-]+\.[a-z]{2,}|\b0\d{1,3}[\s.\/-]?\d{5,8}\b|\b3\d{2}[\s.\/-]?\d{6,7}\b/i.test(testo);
  if (/domain (is )?for sale|questo dominio è in vendita|dominio in vendita|buy this domain|this domain may be for sale|il dominio [^.]{0,40} è in vendita|hugedomains|sedo\.com\/search|dan\.com\/|afternic/i.test(html) && testo.length < 6000) fatti.vendita = true;
  else if (/(account|sito|website|site) (has been |è stato |è )?sospes|account (has been )?suspended|this account has been suspended/i.test(basso) && testo.length < 4000) fatti.sospeso = true;
  else if (/error establishing a database connection|errore nello stabilire una connessione al database|sqlstate\[|mysqli?_connect|database error/i.test(basso) && testo.length < 4000) fatti.database = trova(/error establishing a database connection|errore nello stabilire una connessione al database|sqlstate\[[^\]]*\][^.]{0,40}|database error/i);
  else if (testo.length < 2500 && (/apache2? (ubuntu |debian )?default page|it works!|welcome to nginx|index of \/|default web site page|questo dominio è stato registrato|dominio registrato (su|con|tramite)|the domain [^ ]+ has been registered|this domain (has been )?registered|parked (free|domain)|domain parking|pagina di cortesia|future home of|site not configured|hosting attivo|spazio web attivo/i.test(testo))) fatti.vuoto = true;
  else if (testo.length < 3000 && !contatti && /sito in costruzione|in costruzione|lavori in corso|coming soon|under construction|stiamo lavorando|work in progress|site is under maintenance|sito in manutenzione|in manutenzione|maintenance mode/i.test(basso)) fatti.costruzione = trova(/sito in costruzione|in costruzione|lavori in corso|coming soon|under construction|stiamo lavorando[^.!]{0,40}|work in progress|sito in manutenzione|in manutenzione|maintenance mode/i);
  else if (/ciao mondo!|hello world!/i.test(testo) && /benvenuto in wordpress|welcome to wordpress|un nuovo sito targato wordpress|just another wordpress site/i.test(testo)) fatti.wordpressVuoto = true;
  if (!Object.keys(fatti).length && /wp-content\/plugins\/maintenance\/|mtnc_front_options|content=["']Maintenance["']/i.test(html)) fatti.manutenzione = true;
  if (fatti.vendita || fatti.manutenzione || fatti.sospeso || fatti.database || fatti.vuoto || fatti.costruzione || fatti.wordpressVuoto) return fatti;

  // Quasi niente da leggere e nessuno script, frame o rinvio (una pagina fatta col JavaScript sembra vuota a un programma).
  if (testo.length < 200 && !/<frameset|<iframe|<script|http-equiv=["']?refresh/i.test(html)) { fatti.quasiVuoto = true; return fatti; }
  if (testo.length < 200) return { illeggibile: true };
  if (/<(embed|object|param)\b[^>]+\.swf\b|<object\b[^>]+x-shockwave-flash/i.test(html)) fatti.flash = true;
  const rinvio = /<meta[^>]+http-equiv=["']?refresh|location\.(href|replace)|window\.location/i.test(html) && testo.length < 1500;
  if (!rinvio && !/<meta[^>]+name\s*=\s*["']?viewport/i.test(html) && html.length > 800) fatti.telefono = /<frameset/i.test(html) ? 'frame' : true;
  if (!/getFullYear|new Date\(\)/.test(html)) {
    const meta = testo.slice(Math.floor(testo.length * 0.7));
    const anni = [...meta.matchAll(/(?:©|copyright|\(c\))\s*(?:by\s*)?(?:[a-z.&' ]{0,40}?\s)?((?:19|20)\d\d)(?:\s*[-–—\/]\s*((?:19|20)\d\d))?/gi)].map(m => Math.max(+m[1], +(m[2] || 0)));
    if (anni.length && Math.max(...anni) <= 2019 && Math.max(...anni) >= 1996) fatti.anno = Math.max(...anni);
  }
  return fatti;
}

// --- Chi nell'elenco non ha il sito: c'è un dominio col suo nome? (nome.it, nome.com) ---
const TIPO_IN_TESTA = /^(agriturismo|agri turismo|b ?& ?b|bb|bed (and|&) breakfast|casa (per )?vacanz[ae]|case (per )?vacanz[ae]|country house|affittacamere|hotel|albergo|residence|appartament[oi]( per vacanze)?|locazione turistica)\s+/i;
const senzaTitolare = n => n.replace(/\s+di\s+[A-ZÀ-Ù][^\s]*(\s+[A-ZÀ-Ù][^\s]*){0,3}$/, '');
function nomiDominio(denominazione) {
  const n = bello(denominazione), out = new Set();
  for (const s of [n, senzaTitolare(n), n.replace(TIPO_IN_TESTA, ''), senzaTitolare(n).replace(TIPO_IN_TESTA, '')]) {
    const x = norma(s).replace(/ /g, '');
    if (x.length >= 6 && x.length <= 40) out.add(x);
  }
  return [...out];
}
// Il primo dominio col nome che porta a un sito vero ('' = nessuno). Prudente: un dominio che c'è ma non si legge conta come sito.
async function sitoColNome(c) {
  for (const x of nomiDominio(c.DENOMINAZIONE)) for (const tld of ['it', 'com']) {
    const d = `${x}.${tld}`;
    const a = await dns(d, 'A');
    if (!a || a.Status === 3 || !(a.Answer || []).some(r => r.type === 1 || r.type === 5)) continue;
    const p = await apri(`http://${d}/`);
    if (!p.ok) return `${d} (non si legge)`;
    if (p.stato >= 400) continue;
    if (PORTALI.some(([re]) => re.test(p.finale.toLowerCase()))) continue;
    const f = leggiPagina(p);
    if (f.vendita || f.vuoto || f.sospeso) continue; // dominio parcheggiato o in vendita: non è un sito loro
    return d;
  }
  return '';
}

// --- Il controllo di una struttura: il difetto più forte, con le parole della mail ---
async function controlla(c) {
  if (!(await riceve(c.email))) return { scarto: 'email senza posta' };
  const web = c.WEB.trim().split(/[\s;,]+/)[0] || ''; // a volte ci sono due siti di fila
  const portale = PORTALI.find(([re]) => re.test(web.toLowerCase()));
  if (portale) {
    const suo = await sitoColNome(c);
    if (suo) return { scarto: 'ha un sito col suo nome' };
    return { classe: 'portale', portale: portale[1] === 'un portale' ? dominio(web) : portale[1], motivo: `come sito nell'elenco: ${web}; nessun dominio col nome` };
  }
  let host = dominio(web), daEmail = false;
  if (!host && web && /\./.test(web)) return { scarto: 'sito strano' };
  if (!host) {
    const suo = await sitoColNome(c);
    if (suo) return { scarto: 'ha un sito col suo nome' };
    const d = dominio(c.email);
    if (!d) return { classe: 'nessun-sito', motivo: 'nell\'elenco il sito è vuoto, l\'email è di un provider, nessun dominio col nome' };
    host = d; daEmail = true;
  }
  const percorso = (web.match(/^(?:[a-z]+:\/\/)?[^\/]+(\/[^\s]*)?$/i)?.[1] || '/');
  const prova = async h => {
    const s = await apri(`https://${h}${daEmail ? '/' : percorso}`);
    if (s.ok && s.stato < 400) return { pagina: s, https: s.finale.startsWith('https:'), certHttps: '' };
    const h2 = await apri(`http://${h}${daEmail ? '/' : percorso}`);
    const certHttps = !s.ok && CERT_ROTTO.test(s.errore) ? s.errore : '';
    if (h2.ok && h2.stato < 400) return { pagina: h2, https: h2.finale.startsWith('https:'), certHttps, httpsErrore: s.ok ? `stato ${s.stato}` : s.errore };
    return { fallito: true, s, h2 };
  };
  let r = await prova(host);
  if (r.fallito) {
    const altro = host.startsWith('www.') ? host.slice(4) : `www.${host}`;
    const r2 = await prova(altro);
    if (!r2.fallito) { if (daEmail) { r = r2; host = altro; } else return { scarto: 'si apre solo con o senza www' }; }
  }
  if (r.fallito) {
    // Sul dominio dell'email non si apre niente: nella mail resta solo il fatto dell'elenco (può essere un hosting che respinge i programmi).
    if (daEmail) return { classe: 'nessun-sito', motivo: `elenco senza sito; ${host} (dominio dell'email) non si apre: ${r.s.errore || r.s.stato}` };
    const a = await dns(host, 'A');
    if (a?.Status === 3) return { classe: 'inesistente', host, motivo: `${host}: NXDOMAIN`, riprova: true };
    const stato = r.h2.ok ? r.h2.stato : r.s.ok ? r.s.stato : 0;
    const indirizzo = `${host}${percorso === '/' ? '' : percorso.replace(/\/$/, '')}`;
    // Errore e «non si apre» li conferma poi un browser vero, sull'indirizzo e sulla pagina principale (urls).
    const urls = [`https://${host}${percorso}`, `http://${host}/`, `http://www.${host.replace(/^www\./, '')}/`];
    if (stato && [404, 410, 500, 502, 504, 520, 521, 522, 523, 525, 526, 530].includes(stato)) return { classe: 'errore', host: indirizzo, codice: stato, motivo: `${indirizzo}: HTTP ${stato}`, riprova: true, urls };
    if (stato) return { scarto: `risponde ${stato}` }; // 401, 403, 429, 503: può essere una protezione dai programmi, non un difetto
    if (a && !(a.Answer || []).some(x => x.type === 1 || x.type === 5)) return { classe: 'senza-server', host, motivo: `${host}: nessun indirizzo nel DNS`, riprova: true };
    // Connessione chiusa o azzerata (UND_ERR_SOCKET, ECONNRESET): è come certi hosting (SiteGround) respingono i programmi, il browser apre. Vale solo il rifiuto netto.
    if (/ECONNREFUSED/.test(r.s.errore) && /ECONNREFUSED/.test(r.h2.errore)) return { classe: 'non-si-apre', host, motivo: `${host}: ${r.s.errore} / ${r.h2.errore}`, riprova: true, urls };
    return { scarto: `non si legge (${r.s.errore})` };
  }
  // Un sito trovato sul dominio dell'email può essere di un'agenzia o di un'altra attività: non si giudica.
  if (daEmail) return { scarto: 'sito sul dominio dell\'email' };
  const finale = new URL(r.pagina.finale).hostname.replace(/^www\./, '');
  const portaleFinale = PORTALI.find(([re]) => re.test(r.pagina.finale.toLowerCase()));
  if (portaleFinale) return { classe: 'rimanda', host, portale: portaleFinale[1] === 'un portale' ? finale : portaleFinale[1], motivo: `${host} rimanda a ${r.pagina.finale}` };
  const fatti = leggiPagina(r.pagina);
  if (fatti.aggiorna) return { scarto: 'stanno già rifacendo il sito' };
  // Certificato sbagliato senza www: se con www il lucchetto c'è, il sito non è «Non sicuro».
  if (!r.https && r.certHttps && !host.startsWith('www.')) {
    const w = await apri(`https://www.${host}/`);
    if (w.ok && w.stato < 400) return { scarto: 'lucchetto a posto col www' };
  }
  const gratuito = GRATUITI.find(([re]) => re.test(finale));
  const mostrato = gratuito ? `${finale}${new URL(r.pagina.finale).pathname.replace(/\/$/, '')}` : finale.length > 40 ? host : finale;
  const base = { host: mostrato, daEmail, motivo: `${r.pagina.finale} · ${Object.entries(fatti).map(([k, v]) => `${k}=${v}`).join(' ')}${r.https ? '' : ` · senza https (${r.certHttps || r.httpsErrore})`}` };
  if (fatti.illeggibile) return { scarto: 'pagina fatta col JavaScript' };
  for (const k of ['vendita', 'manutenzione', 'sospeso', 'database', 'vuoto', 'costruzione', 'wordpressVuoto', 'quasiVuoto']) if (fatti[k]) return { ...base, classe: k, frase: fatti[k] };
  const minori = [];
  if (fatti.flash) minori.push('flash');
  if (!r.https && r.certHttps) minori.push('certificato');
  if (fatti.telefono) minori.push('telefono');
  if (fatti.anno) minori.push('anno');
  if (!r.https && !r.certHttps && /ECONNREFUSED|stato|ERR_SSL|EPROTO|UND_ERR_SOCKET|ECONNRESET|HPE/.test(r.httpsErrore || '')) minori.push('lucchetto');
  if (gratuito) minori.push('gratuito');
  if (!minori.length) return { scarto: 'sito a posto' };
  return { ...base, classe: minori[0], minori, anno: fatti.anno, cert: r.certHttps, gratuito: gratuito?.[1], frame: fatti.telefono === 'frame' };
}

// --- Le parole ---
const piccole = new Set('di da del dello della dei degli delle dell e ed il lo la i gli le l in a al allo alla ai agli alle all su sul sulla con per tra fra de d un una'.split(' '));
const forme = /\b(s\.?r\.?l\.?s?|s\.?n\.?c\.?|s\.?a\.?s\.?|s\.?s\.?|s\.?p\.?a\.?|soc\.? agr\.?|societa'? agricola|società agricola|ditta individuale)\s*$/i;
// intero: tutta la denominazione dell'elenco (per citarla), altrimenti solo il nome («ALICE IN WONDERLAND - duplex…» → il nome).
function bello(s, intero = false) {
  let t = s.replace(/\s+/g, ' ').trim();
  if (!intero) t = t.split(/\s+[-–—|]\s+|\s*\(/)[0].trim();
  for (let i = 0; i < 2; i++) t = t.replace(forme, '').replace(/[\s,.-]+$/, '');
  // «OSPITALITA'» → «OSPITALITÀ» (maiuscola, se no la parola sembra già scritta a mano); «Casale l Alba» → «Casale l'Alba».
  const accento = { A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù', a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù' };
  t = t.replace(/([AEIOUaeiou])'(?=\s|$)/g, (_, v) => accento[v]).replace(/(^|\s)([lL]) (?=[aeiouhAEIOUH])/g, "$1$2'");
  let r;
  // Ha già le sue maiuscole: si sistemano solo le parole tutte maiuscole («LA CASACCIA di Nicoletta» → «La Casaccia di Nicoletta»)
  // e le parole piccole in mezzo («Le Terrazze DI San Fortunato» → «di»).
  if (t !== t.toUpperCase() && t !== t.toLowerCase()) r = t.split(' ').map((p, i) => i > 0 && piccole.has(p.toLowerCase()) ? p.toLowerCase()
    : /^[A-ZÀ-Ù']{3,}$/.test(p) || (i === 0 && /^[A-Z]{2}$/.test(p) && p !== 'BB') ? p.charAt(0) + p.slice(1).toLowerCase() : p).join(' ');
  else r = t.toLowerCase().split(' ').map((p, i) => {
    if (/^b&b$|^bb$/.test(p)) return 'B&B';
    return p.split(/(?<=')/).map((pezzo, j) => {
      const nudo = pezzo.replace(/'$/, '');
      if ((i > 0 || j > 0) && piccole.has(nudo)) return pezzo;
      if (j > 0 && pezzo === 's') return pezzo; // «Consi's House»
      return pezzo.charAt(0).toUpperCase() + pezzo.slice(1);
    }).join('');
  }).join(' ').replace(/^(L|D|Dell|Dall|All|Nell|Sull)'(\w)/, (_, a, b) => `${a}'${b.toUpperCase()}`);
  // Dopo il tipo l'articolo fa parte del nome: «Agriturismo la Torraccia» → «Agriturismo La Torraccia».
  return r.replace(/^((?:Agriturismo|Agri Turismo|B&B|Bed (?:&|and) Breakfast|Hotel|Albergo|Affittacamere|Residence|Country House|Cas[ae] (?:per )?[Vv]acanz[ae]|Locanda)(?: Biologico)? )(il|lo|la|i|gli|le|l'(?=\w))/,
    (_, a, b) => a + b.charAt(0).toUpperCase() + b.slice(1));
}
const PAROLE_STRUTTURA = /\b(agriturismo|hotel|albergo|b ?& ?b|bed|casa|case|villa|podere|locanda|residenza|residence|country|relais|borgo|castello|tenuta|casale|camping|campeggio|ostello|appartament|affittacamere|camere|fattoria|torre|palazzo|rifugio|villaggio|resort|cottage|dimora|il |la |lo |le |i |gli |l')/i;
const BATTESIMO = /\b(maria|anna|giuseppe|giovanni|antonio|francesco|mario|luigi|angelo|vincenzo|pietro|carlo|franco|paolo|marco|stefano|andrea|massimo|fabio|luca|alessandro|roberto|giorgio|sergio|bruno|sandro|mauro|daniele|simone|matteo|federico|lorenzo|giulia|francesca|federica|chiara|sara|laura|paola|elena|silvia|valentina|cristina|monica|barbara|patrizia|roberta|daniela|rita|rosa|lucia|marina|tiziana|antonella|carla|giovanna|teresa|angela|ilvio|elio|fausto|gino|guido|renato|piero|enzo|nadia|loredana|graziella|gabriella|mirella|rosanna|silvana|luciana|anna maria)\b/i;
function chi(c) {
  const nome = bello(c.DENOMINAZIONE);
  // breve: il nome senza «di Nome Cognome» in coda, per l'oggetto; se resta solo il tipo («Bed & Breakfast») si scrive come a una persona.
  const breve = senzaTitolare(nome);
  const soloTipo = !norma(`${breve} `.replace(TIPO_IN_TESTA, ''));
  const persona = soloTipo || (!PAROLE_STRUTTURA.test(` ${c.DENOMINAZIONE.toLowerCase()} `) && BATTESIMO.test(c.DENOMINAZIONE) && c.DENOMINAZIONE.split(/\s+/).length <= 4);
  const comune = bello(c.COMUNE);
  const a = /^[aeiou]/i.test(comune) ? 'ad' : 'a';
  const t = c.TIPOLOGIA;
  const tipo = t === 'Bed & Breakfast' ? ['il vostro B&B', 'il B&B'] : t === 'Country house' ? ['la vostra country house', 'la country house'] : t === "Residenza d'epoca" ? ["la vostra residenza d'epoca", "la residenza d'epoca"]
    : t === 'Case e appartamenti per vacanze' ? ['i vostri appartamenti per vacanze', 'gli appartamenti'] : t === 'Fattoria didattica con pernottamento' ? ['la vostra fattoria didattica', 'la fattoria']
    : t === 'Camping village' ? ['il vostro camping', 'il camping'] : t === 'Villaggio-Albergo' ? ['il vostro villaggio albergo', 'il villaggio'] : [`il vostro ${t.toLowerCase()}`, `l'${t.toLowerCase()}`];
  return { nome, breve, intero: bello(c.DENOMINAZIONE, true), persona, comune, a, tipo: tipo[0], dove: `${tipo[0]} ${a} ${comune}` };
}
function cosaMettere(t) {
  const foto = t === 'Case e appartamenti per vacanze' ? 'le foto degli appartamenti' : /Campeggio|Camping|Villaggio/.test(t) ? 'le foto delle piazzole e dei servizi' : 'le foto delle camere';
  return `${foto}, i dintorni e un modulo per chiedere disponibilità, con le richieste che vi arrivano per email`;
}
const PROVA = 'Ne ho già fatto uno per un affittacamere, La Mora: lo vedete su lamoraaffittacamere.it, e gli altri miei lavori su maxbuildthings.com.';
const FONTE_MAIL = 'L\'indirizzo l\'ho preso dall\'elenco pubblico delle strutture ricettive della Regione Umbria. Se non volete altre mail, rispondete «no» e lo cancello.';
const VANTAGGIO = 'Con un sito vostro, chi vi cerca su Google vi chiede disponibilità direttamente, senza passare dai portali e dalle loro commissioni.';
// Oggetto corto (al massimo ~45 caratteri), senza toni da pubblicità.
function oggettoDi(w, d, nuovo) {
  if (nuovo) return w.persona ? `Un sito per ${w.tipo}?` : `${w.breve}: un sito vostro?`;
  const dom = String(d.host || '').split('/')[0];
  const o = w.persona ? `Il vostro sito, ${dom}` : `${w.breve}: il vostro sito`;
  return o.length <= 48 ? o : `Il vostro sito, ${dom}`;
}
function scrivi(c, d) {
  const w = chi(c);
  const elenco = w.persona ? `Ho trovato ${w.dove} nell'elenco delle strutture ricettive della Regione Umbria` : `Ho trovato «${w.intero}» nell'elenco delle strutture ricettive della Regione Umbria`;
  const sito = `il vostro sito, ${d.host},`;
  const minore = {
    certificato: d.cert === 'CERT_HAS_EXPIRED' ? 'il certificato del lucchetto è scaduto, quindi Chrome lo segna come «Non sicuro»' : 'il certificato del lucchetto non è quello del vostro indirizzo, quindi Chrome lo segna come «Non sicuro»',
    lucchetto: 'si apre senza il lucchetto, e Chrome accanto all\'indirizzo scrive «Non sicuro»',
    telefono: d.frame ? 'è fatto a riquadri, alla vecchia maniera, e sul telefono si vede in piccolo: per leggere bisogna ingrandire con le dita' : 'non è fatto per il telefono: si apre in piccolo, come sul computer, e per leggere bisogna ingrandire con le dita',
    anno: `in fondo alla pagina c'è ancora «© ${d.anno}»`,
    flash: 'una parte è fatta in Flash, che i browser non aprono più dal 2021, e lì al posto del contenuto c\'è un buco',
    gratuito: `sta su un indirizzo gratuito di ${d.gratuito}, non su un dominio vostro`,
  };
  const nuovo = ['nessun-sito', 'portale', 'rimanda'].includes(d.classe);
  let fatto;
  switch (d.classe) {
    case 'nessun-sito': fatto = `${elenco}: c'è la vostra email, ma manca l'indirizzo di un sito.`; break;
    case 'portale': fatto = `${elenco}: come sito c'è la pagina di ${d.portale}.`; break;
    case 'rimanda': fatto = `${elenco}: come sito c'è ${d.host}, che però porta a ${d.portale}.`; break;
    case 'inesistente': fatto = `${elenco}: come sito c'è ${d.host}, ma quel dominio non esiste più, quindi chi lo apre non trova niente.`; break;
    case 'senza-server': fatto = `${elenco}: come sito c'è ${d.host}, ma quell'indirizzo non porta a nessun sito, quindi chi lo apre non trova niente.`; break;
    case 'vendita': fatto = `${elenco}: come sito c'è ${d.host}, ma aprendolo compare una pagina che mette il dominio in vendita.`; break;
    case 'non-si-apre': fatto = `Ho provato ad aprire ${sito} che è anche nell'elenco delle strutture della Regione Umbria, ma non si apre, nemmeno dal browser e riprovando.`; break;
    case 'errore': {
      const cosa = d.codice === 404 ? '«pagina non trovata» (errore 404)' : d.codice === 410 ? '«pagina rimossa» (errore 410)' : `un errore del server (${d.codice})`;
      fatto = `Ho aperto ${sito} che è anche nell'elenco delle strutture della Regione Umbria, e al posto della pagina compare ${cosa}, anche dal browser e riprovando.`;
      break;
    }
    case 'sospeso': fatto = `Ho aperto ${sito} e compare la pagina del fornitore che dice che il sito è sospeso.`; break;
    case 'database': fatto = `Ho aperto ${sito} e al posto della pagina c'è solo un messaggio di errore del database («${d.frase}»).`; break;
    case 'vuoto': fatto = `Ho aperto ${sito} e compare solo la pagina standard del fornitore, senza niente di vostro.`; break;
    case 'quasiVuoto': fatto = `Ho aperto ${sito} e la pagina è praticamente vuota.`; break;
    case 'manutenzione': fatto = `Ho aperto ${sito} e c'è solo una pagina di manutenzione.`; break;
    case 'costruzione': fatto = `Ho aperto ${sito} e c'è solo la scritta «${d.frase}».`; break;
    case 'wordpressVuoto': fatto = `Ho aperto ${sito} e c'è solo il sito di prova di WordPress, con l'articolo «Ciao mondo!».`; break;
    default: {
      const due = d.minori.slice(0, 2).map(k => minore[k]);
      fatto = `Ho aperto ${sito} ${due.length > 1 ? `e ${due[0]}; poi ${due[1]}.` : `e ${due[0]}.`}`;
      if (d.minori.length === 1 && d.classe === 'anno') fatto = `Ho aperto ${sito} e ${minore.anno}: a chi cerca dove dormire sembra un sito fermo da anni.`;
    }
  }
  const offerta = nuovo
    ? `${VANTAGGIO} Lo faccio io, comodo da guardare dal telefono: ${cosaMettere(c.TIPOLOGIA)}.${d.classe === 'nessun-sito' ? '' : ` Si tiene accanto a ${d.portale}, non al suo posto.`}`
    : `Posso farvene uno nuovo, comodo da guardare dal telefono e facile da aggiornare: ${cosaMettere(c.TIPOLOGIA)}.`;
  const domanda = c.km < 35 ? 'Vi interessa? Basta rispondere «sì» e vi mando una proposta; se preferite, passo da voi.' : 'Vi interessa? Basta rispondere «sì» e vi mando una proposta.';
  let oggetto = oggettoDi(w, d, nuovo);
  oggetto = oggetto.charAt(0).toUpperCase() + oggetto.slice(1);
  return { oggetto, testo: `Buongiorno,\nsono Max, sviluppatore web di Marsciano. ${fatto}\n\n${offerta} ${PROVA}\n\n${domanda}\n\nMax\nmaxbuildthings.com · ciao@maxbuildthings.com\n\n${FONTE_MAIL}` };
}

// --- Il giro: dai più vicini, finché non ci sono le mail che servono ---
const risultati = new Array(candidati.length);
let prossimo = 0, buoni = 0;
const classi = {};
async function lavoratore() {
  while (prossimo < candidati.length && buoni < quante * 1.2) {
    const i = prossimo++;
    const c = candidati[i];
    let d;
    try { d = await controlla(c); } catch (e) { d = { scarto: `guasto ${e.message}` }; }
    risultati[i] = d;
    if (d.classe) { buoni++; classi[d.classe] = (classi[d.classe] || 0) + 1; } else scarta(d.scarto);
    if ((i + 1) % 50 === 0) log(`  ${i + 1} controllati, ${buoni} con un difetto`);
  }
}
await Promise.all(Array.from({ length: PARALLELI }, lavoratore));
// Seconda prova per chi «non si apre» o dà errore: dopo una pausa, deve dare lo stesso risultato.
const daRiprovare = risultati.map((d, i) => [d, i]).filter(([d]) => d?.riprova);
if (daRiprovare.length) {
  log(`riprovo ${daRiprovare.length} siti che non si aprivano…`);
  await pausa(20000);
  await Promise.all(daRiprovare.map(async ([d, i]) => {
    const d2 = await controlla(candidati[i]).catch(() => ({ scarto: 'guasto' }));
    if (d2.classe !== d.classe) { risultati[i] = { scarto: `seconda prova diversa (${d.classe} → ${d2.classe || d2.scarto})` }; classi[d.classe]--; buoni--; }
  }));
}
// «Errore» e «non si apre» li conferma un browser vero: se l'indirizzo o la pagina principale si aprono, non si scrive.
const daBrowser = risultati.map((d, i) => [d, i]).filter(([d]) => d?.urls && ['errore', 'non-si-apre'].includes(d.classe));
if (daBrowser.length) {
  log(`confermo col browser ${daBrowser.length} siti rotti…`);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ userAgent: UA, locale: 'it-IT', ignoreHTTPSErrors: true });
  for (const [d, i] of daBrowser) {
    let va = '';
    for (const u of d.urls) {
      const pg = await ctx.newPage();
      try { const r = await pg.goto(u, { timeout: 20000, waitUntil: 'domcontentloaded' }); if (r && r.status() < 400) va = `${u} ${r.status()}`; } catch {}
      await pg.close();
      if (va) break;
    }
    if (va) { risultati[i] = { scarto: `nel browser si apre (${d.classe})` }; scarta(`nel browser si apre (${d.classe})`); }
    else d.motivo += ' · confermato col browser';
  }
  await browser.close();
}
const invii = [];
for (let i = 0; i < candidati.length && invii.length < quante; i++) {
  const d = risultati[i]; if (!d?.classe) continue;
  const c = candidati[i];
  const { oggetto, testo } = scrivi(c, d);
  invii.push({ nome: chi(c).nome, email: c.email, oggetto, testo, comune: bello(c.COMUNE), tipo: c.TIPOLOGIA, km: Math.round(c.km), classe: d.classe,
    motivo: d.motivo, fonte: `${FONTE} (CIR ${c.CIR})`, web: c.WEB, tel: c.tel });
}
writeFileSync(uscita, JSON.stringify(invii, null, 1) + '\n');
const conta = {}; for (const m of invii) conta[m.classe] = (conta[m.classe] || 0) + 1;
log(`${invii.length} mail in ${uscita} · ${Object.entries(conta).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
log(`scarti del controllo: ${Object.entries(scarti).filter(([k]) => !/^(tipo|senza email|email doppia|già scritto|esclusi|riservato)/.test(k)).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
