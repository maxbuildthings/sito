// Manda le mail ai contatti da ciao@maxbuildthings.com (servizio Resend, chiave nel Portachiavi).
// Uso: node strumenti/manda-mail.mjs <invii.json> [--prova] [--vai] [--risposta]
//   senza --vai: mostra cosa manderebbe e basta.
//   --prova: manda tutto alla casella del marchio (quella dell'account) invece che ai destinatari.
// invii.json: [{ "nome": "...", "email": "...", "oggetto": "...", "testo": "..." }]
// Registro: promo/contatti/inviati.md (chi è già lì non riceve una seconda mail).
// Con --vai le mail non partono tutte insieme: Resend le spedisce una alla volta, sparse nelle 3 ore dopo il lancio (scheduled_at),
// e mai più di 95 al giorno (il piano gratuito ne permette 100: 5 restano per le risposte con --risposta). Dopo le 15 non si lancia.
// Esclusi (esclusi.mjs): promo/contatti/esclusi.md e l'elenco riservato (impronte-riservate.json): nome, email, telefono, sito.
// Senza l'elenco riservato non manda niente.
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { motivoEsclusione, haImpronte } from './esclusi.mjs';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const registro = join(radice, 'promo/contatti/inviati.md');
const [file, ...opzioni] = process.argv.slice(2);
if (!file) { console.error('Uso: node strumenti/manda-mail.mjs <invii.json> [--prova] [--vai]'); process.exit(1); }
const prova = opzioni.includes('--prova');
const vai = opzioni.includes('--vai');
// --risposta: è la risposta a chi ci ha scritto, quindi non salta chi è già nel registro.
const risposta = opzioni.includes('--risposta');

const DA = 'Max · maxbuildthings <ciao@maxbuildthings.com>';
// La prova va alla casella con cui è registrato l'account (la voce del Portachiavi la conosce).
const PROVA_A = execFileSync('security', ['find-generic-password', '-s', 'Fabbrica · maxbuildthings · resend']).toString().match(/"acct"<blob>="([^"]+)"/)[1];
const chiave = execFileSync('security', ['find-generic-password', '-s', 'Fabbrica · maxbuildthings · resend-api', '-w']).toString().trim();

if (vai && !prova && !haImpronte()) { console.error('Manca l\'elenco riservato (promo/contatti/impronte-riservate.json): non mando niente.'); process.exit(1); }
const invii = JSON.parse(readFileSync(file, 'utf8'));
const giaFatti = existsSync(registro) ? readFileSync(registro, 'utf8').toLowerCase() : '';
const pausa = ms => new Promise(r => setTimeout(r, ms));
const TETTO = 95, FINESTRA_MIN = 180;
const giorno = new Date().toISOString().slice(0, 10);
const giaOggi = (giaFatti.match(new RegExp(`^- ${giorno} `, 'gm')) || []).length;
if (vai && !prova && !risposta && new Date().getHours() >= 15) { console.error('Dopo le 15 non mando: le mail si lanciano di mattina (arrivano sparse nelle 3 ore dopo).'); process.exit(1); }
const posto = risposta ? 100 - giaOggi : TETTO - giaOggi;
if (vai && !prova && posto <= 0) { console.error(`Oggi ne sono già partite ${giaOggi}: tetto raggiunto.`); process.exit(1); }
// L'ora di ognuna: da 2 minuti dopo il lancio, sparse in FINESTRA_MIN con un po' di caso.
const daMandare = invii.length;
const quando = i => { const passo = FINESTRA_MIN / Math.max(1, Math.min(daMandare, posto)); return new Date(Date.now() + (2 + i * passo + Math.random() * passo * 0.8) * 60e3).toISOString(); };
let fatte = 0;

for (const m of invii) {
  const email = m.email.trim().toLowerCase();
  const motivo = motivoEsclusione(m.nome, { email: m.email, tel: m.tel, web: m.web });
  if (motivo) { console.log(`SALTO (${motivo}) ${m.nome}`); continue; }
  if (!prova && !risposta && giaFatti.includes(`<${email}>`)) { console.log(`SALTO (già scritto) ${m.nome}`); continue; }
  if (!prova && fatte >= posto) { console.log(`FERMO: tetto di oggi raggiunto (${giaOggi + fatte})`); break; }
  const a = prova ? PROVA_A : email;
  if (!vai) { console.log(`--- a ${a} · ${m.oggetto}\n${m.testo}\n`); continue; }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chiave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: DA, to: [a], reply_to: 'ciao@maxbuildthings.com', subject: m.oggetto, text: m.testo,
      headers: { 'List-Unsubscribe': '<mailto:ciao@maxbuildthings.com?subject=cancellami>' },
      ...(prova || risposta ? {} : { scheduled_at: quando(fatte) }) }),
  });
  const j = await r.json();
  if (!r.ok) { console.log(`ERRORE ${m.nome}: ${j.message || r.status}`); continue; }
  fatte++;
  console.log(`${prova || risposta ? 'MANDATA' : 'PROGRAMMATA'} ${m.nome} → ${a} (${j.id})`);
  if (!prova) appendFileSync(registro, `- ${new Date().toISOString().slice(0, 16).replace('T', ' ')} · ${m.nome} <${email}> · ${m.oggetto} · id ${j.id}\n`);
  await pausa(prova || risposta ? 4000 : 700); // le programmate partono comunque sparse: qui basta non superare i limiti dell'API
}
