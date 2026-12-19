// Com'è andata la consegna delle mail mandate con manda-mail.mjs: chiede a Resend l'ultimo evento di ognuna.
// Uso: node strumenti/stato-mail.mjs [giorno AAAA-MM-GG, di base oggi]
// Legge gli id dal registro (promo/contatti/inviati.md); stampa il conto per stato e, una per riga, quelle non consegnate.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const giorno = process.argv[2] || new Date().toISOString().slice(0, 10);
const registro = join(dirname(fileURLToPath(import.meta.url)), '..', 'promo/contatti/inviati.md');
const chiave = execFileSync('security', ['find-generic-password', '-s', 'Fabbrica · maxbuildthings · resend-api', '-w']).toString().trim();
const pausa = ms => new Promise(r => setTimeout(r, ms));

const righe = readFileSync(registro, 'utf8').split('\n').filter(r => r.startsWith(`- ${giorno}`) && / · id [\w-]+$/.test(r));
if (!righe.length) { console.log(`nessuna mail con id nel registro il ${giorno}`); process.exit(0); }

const conto = {}, storte = [];
for (const r of righe) {
  const id = r.match(/ · id ([\w-]+)$/)[1];
  const chi = r.split(' · ')[1];
  let stato = 'sconosciuto';
  for (let tentativo = 0; tentativo < 3; tentativo++) {
    const risposta = await fetch(`https://api.resend.com/emails/${id}`, { headers: { Authorization: `Bearer ${chiave}` } });
    if (risposta.status === 429) { await pausa(1500); continue; }
    stato = risposta.ok ? (await risposta.json()).last_event || 'sconosciuto' : `errore ${risposta.status}`;
    break;
  }
  conto[stato] = (conto[stato] || 0) + 1;
  if (stato !== 'delivered' && stato !== 'opened' && stato !== 'clicked') storte.push(`${stato} · ${chi}`);
  await pausa(550); // Resend: al massimo 2 richieste al secondo
}
console.log(`${giorno}: ${righe.length} mail · ${Object.entries(conto).map(([s, n]) => `${s} ${n}`).join(' · ')}`);
for (const s of storte) console.log(s);
