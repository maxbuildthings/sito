// Chi non va mai contattato: un solo controllo per la lavagna, per contatti-regione.mjs e per manda-mail.mjs.
// 1. promo/contatti/esclusi.md: il nome in testa alla riga «- Nome, paese: motivo». Basta anche una parola caratteristica
//    in comune («Elisir Estetica» = «Centro Estetico Elisir»): meglio un falso allarme che una mail a un cliente.
// 2. promo/contatti/impronte-riservate.json (fuori da git, fatto da uno strumento privato): un elenco riservato di anagrafiche
//    come impronte con sale: email, dominio, telefono, nome e parole del nome. Nessun dato in chiaro.
// Da riga di comando: node strumenti/esclusi.mjs "<nome>" [email] [telefono] [sito]  → dice se è escluso e perché.
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const cartella = join(dirname(fileURLToPath(import.meta.url)), '..', 'promo', 'contatti');
const file = join(cartella, 'esclusi.md');
const fileImpronte = join(cartella, 'impronte-riservate.json');

export const norma = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const comuni = new Set(('centro estetico estetica bistrot beauty nails villaggio pasticceria panetteria ristorante pizzeria agriturismo hotel albergo bottega studio cantina azienda agricola umbria perugia marsciano ' +
  'verde verdi umbra umbro colle colli casale villa borgo valle poggio podere tenuta fattoria locanda osteria trattoria ' +
  'residenza country house dolce bella antico antica vecchio vecchia piccolo piccola natura').split(' '));
const parole = s => s.split(' ').filter(p => p.length >= 5 && !comuni.has(p));
const nomi = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(r => r.startsWith('- '))
  .map(r => norma(r.slice(2).split(/[,(—:]/)[0])).filter(n => n.length > 3) : [];

// --- Impronte dell'elenco riservato ---
// Parole che non dicono chi è: forme societarie, tipi di struttura, articoli.
const forme = new Set('srl srls sas snc ss spa sapa scarl scrl soc societa semplice semplificata cooperativa coop agricola individuale ditta impresa privato privata'.split(' '));
const vuote = new Set([...comuni, ...('il lo la gli le un una uno di da del dello della dei degli delle dell al allo alla ai agli alle all ' +
  'con su sul sulla sui per tra fra de ed and the of bb bed breakfast affittacamere camere camera appartamenti appartamento ' +
  'vacanze vacanza casa case residence ostello campeggio camping hostel resort relais suites suite rooms room guest guesthouse ' +
  'locazione turistica turistico turistiche holiday home apartments apartment wine spa bar caffe cafe ristorante pizzeria ' +
  'albergo hotel country house agriturismo').split(' ')]);
// Nelle parole sciolte non contano i nomi di battesimo (le ditte individuali li hanno tutte) né i comuni dell'Umbria.
const battesimo = new Set(('maria anna giuseppe giovanni antonio francesco mario luigi angelo vincenzo pietro salvatore carlo franco domenico bruno paolo ' +
  'michele giorgio aldo sergio luciano alberto roberto marco stefano andrea massimo fabio enrico luca alessandro daniele davide ' +
  'simone matteo federico lorenzo riccardo emanuele filippo giacomo gabriele tommaso nicola maurizio mauro gianni giancarlo gianluca ' +
  'gianfranco giampiero pierluigi piero renato sandro alessio diego francesca federica giulia chiara sara laura paola elena silvia ' +
  'valentina martina alessandra cristina monica barbara patrizia roberta daniela stefania simona elisa serena manuela sabrina ' +
  'rita rosa rossella rosella loredana lorena lucia luisa marina marta michela nadia orietta raffaella romina sonia tiziana ' +
  'vanessa veronica antonella annalisa beatrice carla carlotta caterina cinzia donatella elisabetta emanuela erika ' +
  'fabiola fiorella gabriella giovanna giuliana graziella ilaria irene isabella letizia liliana maddalena mara margherita ' +
  'mariella marisa mirella nicoletta ornella pamela piera rosanna rossana silvana susanna teresa vittoria wanda angela ' +
  'concetta assunta carmela filomena giuseppina immacolata lucia nunzia agnese adriana alba alida amalia ' +
  'christian cristian manuel samuele mattia leonardo edoardo jacopo giorgia aurora alice ginevra emma noemi ' +
  'ivano ivana ilvio elio fausto fernando flavio gino guido ilario lino livio marcello mariano mirko nello oscar ottavio ' +
  'pasquale renzo rino sauro silvano silvio ugo umberto valerio vittorio walter umberto adriano alfredo armando arnaldo ' +
  'augusto benito carmine cesare dante dario dino egidio elvio enzo ermanno ettore ezio fabrizio ferdinando gilberto ' +
  'giulio giuliano gualtiero italo lamberto leonello lucio marino moreno nazzareno orlando primo raffaele remo romano rolando ' +
  'rodolfo sergio tullio valentino vasco').split(' '));
const luoghi = new Set(norma("attigliano alviano giove amelia assisi bastia cannara cascia norcia scheggino sant'anatolia narco preci monteleone spoleto " +
  "tuoro trasimeno castiglione lago passignano magione panicale paciano piegaro citta pieve castello pietralunga umbertide foligno trevi spello " +
  "nocera montefalco gualdo cattaneo bevagna montone monte santa tiberina giustino lisciano niccone citerna valtopina gubbio tadino fossato vico " +
  "scheggia pascelupo sigillo costacciaro valfabbrica orvieto montecchio allerona castel viscardo baschi venanzo giorgio ficulle fabro montegabbione " +
  "corciano torgiano deruta perugia terni acquasparta narni otricoli gemini stroncone polino montefranco campello clitunno giano umbria collazzone " +
  "todi massa martana marsciano fratta todina arrone calvi bettona avigliano ferentillo sellano montecastrilli vibio vallo nera parrano ritaldi " +
  "poggiodomo cerreto guardea lugnano teverina porano penna tevere valnerina italia").split(' '));
const generici = /^(gmail|googlemail|libero|virgilio|tiscali|alice|tin|hotmail|yahoo|ymail|outlook|live|msn|icloud|me|mac|fastwebnet|email|inwind|iol|teletu|katamail|interfree|poste|tim|gmx|aol|protonmail|proton|aruba|jumpy|supereva|excite|lycos|tele2|infinito|vodafone|wind|kataweb|ngi|tim)\.|pec|legalmail|cert|booking\.com$|airbnb/;

export const nucleo = s => norma(s).replace(/\bprivat[oa]\b/g, ' ').split(' ').filter(p => p.length >= 2 && !forme.has(p) && !vuote.has(p));
// I nomi di un'anagrafica: tutto il nome, e la parte prima di « di » (la ditta, senza il titolare).
export function nuclei(ragione) {
  const n = norma(ragione), out = new Set();
  const tutto = nucleo(n).join(' ');
  if (tutto.replace(/ /g, '').length >= 4) out.add(tutto);
  const i = ` ${n} `.indexOf(' di ');
  if (i > 0) { const prima = nucleo(n.slice(0, i - 1)).join(' '); if (prima.replace(/ /g, '').length >= 4) out.add(prima); }
  return [...out];
}
export const paroleSciolte = s => nucleo(s).filter(p => p.length >= 5 && !battesimo.has(p) && !luoghi.has(p) && !/^\d+$/.test(p));
export const dominio = s => { const d = String(s || '').trim().toLowerCase().replace(/^.*@/, '').replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[\/?#:\s]/)[0]; return d.includes('.') && !generici.test(d) ? d : ''; };
export const telefoni = s => String(s || '').split(/[;,/|]| - /).map(t => t.replace(/\D/g, '').replace(/^(0039|39)(?=\d{9,10}$)/, '')).filter(t => t.length >= 8).map(t => t.slice(-9));
export const emails = s => (String(s || '').toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || []);

const impronte = existsSync(fileImpronte) ? JSON.parse(readFileSync(fileImpronte, 'utf8')) : null;
const insieme = new Set(impronte?.impronte || []);
export const impronta = (sale, v) => createHash('sha256').update(sale + v).digest('hex').slice(0, 20);
const c = v => insieme.has(impronta(impronte.sale, v));
const ngrammi = t => { const o = []; for (let i = 0; i < t.length; i++) for (let j = i + 1; j <= Math.min(t.length, i + 6); j++) o.push(t.slice(i, j).join(' ')); return o; };

// Perché è nell'elenco riservato ('' se non lo è). email, tel e web possono essere più valori nella stessa stringa.
export function riservata({ nome, email, tel, web } = {}) {
  if (!impronte) return '';
  for (const e of emails(email)) { if (c('e:' + e)) return 'email in anagrafica'; const d = dominio(e); if (d && c('d:' + d)) return 'dominio dell\'email in anagrafica'; }
  const d = dominio(web); if (d && c('d:' + d)) return 'sito in anagrafica';
  for (const t of telefoni(tel)) if (c('t:' + t)) return 'telefono in anagrafica';
  if (nome) {
    for (const g of ngrammi(nucleo(nome))) if (g.replace(/ /g, '').length >= 4 && c('n:' + g)) return `nome in anagrafica («${g}»)`;
    for (const p of paroleSciolte(nome)) if (c('w:' + p)) return `parola del nome in anagrafica («${p}»)`;
  }
  return '';
}
export const haImpronte = () => !!impronte;

// Il motivo per non scrivere ('' = si può). escluso(nome) resta vero/falso come prima.
export function motivoEsclusione(nome, altro = {}) {
  const n = norma(nome);
  if (n && nomi.some(e => ` ${n} `.includes(` ${e} `) || ` ${e} `.includes(` ${n} `) || parole(e).some(p => parole(n).includes(p)))) return 'in esclusi.md';
  return riservata({ nome, ...altro });
}
export const escluso = (nome, altro) => !!motivoEsclusione(nome, altro);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [nome, email, tel, web] = process.argv.slice(2);
  if (!nome && !email) { console.log('Uso: node strumenti/esclusi.mjs "<nome>" [email] [telefono] [sito]'); process.exit(1); }
  if (!impronte) console.log('(attenzione: manca promo/contatti/impronte-riservate.json, controllo solo esclusi.md)');
  const m = motivoEsclusione(nome || '', { email, tel, web });
  console.log(m ? `ESCLUSO: ${m}` : 'si può scrivere');
}
