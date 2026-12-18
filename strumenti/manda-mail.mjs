// Manda le mail ai contatti da ciao@maxbuildthings.com (servizio Resend, chiave nel Portachiavi).
// Uso: node strumenti/manda-mail.mjs <invii.json> [--prova] [--vai] [--risposta]
//   senza --vai: mostra cosa manderebbe e basta.
//   --prova: manda tutto alla casella del marchio (quella dell'account) invece che ai destinatari.
// invii.json: [{ "nome": "...", "email": "...", "oggetto": "...", "testo": "..." }]
// Registro: promo/contatti/inviati.md (chi è già lì non riceve una seconda mail).
// Esclusi: promo/contatti/esclusi.md (se il nome compare lì, salta).
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const registro = join(radice, 'promo/contatti/inviati.md');
const fileEsclusi = join(radice, 'promo/contatti/esclusi.md');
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

const invii = JSON.parse(readFileSync(file, 'utf8'));
const giaFatti = existsSync(registro) ? readFileSync(registro, 'utf8').toLowerCase() : '';
const esclusi = existsSync(fileEsclusi) ? readFileSync(fileEsclusi, 'utf8').toLowerCase() : '';
const pausa = ms => new Promise(r => setTimeout(r, ms));

for (const m of invii) {
  const email = m.email.trim().toLowerCase();
  if (esclusi.includes(m.nome.toLowerCase())) { console.log(`SALTO (escluso) ${m.nome}`); continue; }
  if (!prova && !risposta && giaFatti.includes(`<${email}>`)) { console.log(`SALTO (già scritto) ${m.nome}`); continue; }
  const a = prova ? PROVA_A : email;
  if (!vai) { console.log(`--- a ${a} · ${m.oggetto}\n${m.testo}\n`); continue; }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chiave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: DA, to: [a], reply_to: 'ciao@maxbuildthings.com', subject: m.oggetto, text: m.testo }),
  });
  const j = await r.json();
  if (!r.ok) { console.log(`ERRORE ${m.nome}: ${j.message || r.status}`); continue; }
  console.log(`MANDATA ${m.nome} → ${a} (${j.id})`);
  if (!prova) appendFileSync(registro, `- ${new Date().toISOString().slice(0, 16).replace('T', ' ')} · ${m.nome} <${email}> · ${m.oggetto} · id ${j.id}\n`);
  await pausa(4000);
}
