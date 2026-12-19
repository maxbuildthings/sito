// Lavagna per scegliere a chi scrivere: legge uno o più invii.json (lo stesso formato di manda-mail.mjs)
// e scrive una pagina con una casella per attività, divise per zona, già spuntate, con la mail da leggere.
// Toglie da sola chi è già nel registro (promo/contatti/inviati.md), negli esclusi e i doppioni.
// Uso: node strumenti/lavagna-contatti.mjs <uscita.html> <invii.json>...
import fs from 'node:fs';
import path from 'node:path';
import { escluso, norma } from './esclusi.mjs';

const [uscita, ...file] = process.argv.slice(2);
if (!uscita || !file.length) { console.error('Uso: node strumenti/lavagna-contatti.mjs <uscita.html> <invii.json>...'); process.exit(1); }

const cartella = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'promo', 'contatti');
const leggi = f => { try { return fs.readFileSync(path.join(cartella, f), 'utf8').toLowerCase(); } catch { return ''; } };
const registro = leggi('inviati.md');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const visti = new Set(), zone = new Map(), tolti = [];
for (const f of file) {
  for (const c of JSON.parse(fs.readFileSync(f, 'utf8'))) {
    const email = String(c.email || '').trim().toLowerCase();
    const nome = norma(c.nome);
    let motivo = '';
    if (!email || !c.oggetto || !c.testo) motivo = 'dati incompleti';
    else if (visti.has(email) || visti.has(nome)) motivo = 'doppione';
    else if (registro.includes(email)) motivo = 'già scritto';
    else if (nome && escluso(nome)) motivo = 'escluso';
    if (motivo) { tolti.push(`${c.nome} (${motivo})`); continue; }
    visti.add(email); visti.add(nome);
    const z = c.zona || path.basename(f, '.json');
    if (!zone.has(z)) zone.set(z, []);
    zone.get(z).push(c);
  }
}

const totale = [...zone.values()].reduce((n, l) => n + l.length, 0);
const dubbi = [...zone.values()].flat().filter(c => c.dubbio).length;
const spunta = dubbi
  ? `Sono spuntate le ${totale - dubbi} col difetto più chiaro; le ${dubbi} senza spunta sono più deboli (solo l'anno vecchio in fondo alla pagina, o il sito forse esiste altrove): spuntale se ti convincono.`
  : 'Sono spuntate tutte.';
const gruppi = [...zone].map(([z, lista]) => `<fieldset data-domanda="${esc(z)}"><legend>${esc(z)} · ${lista.length}</legend>${lista.map(c => `
<label class="voce"><input type="checkbox" value="${esc(c.nome)}"${c.dubbio ? '' : ' checked'}>
<span><b>${esc(c.nome)}</b> <i>· ${esc(c.tipo || '')}${c.comune ? ' · ' + esc(c.comune) : ''}</i><br>
<span class="motivo">${esc(c.motivo || '')}</span>
<details><summary>la mail</summary><p class="ogg">${esc(c.oggetto)}</p><p class="testo">${esc(c.testo)}</p>${c.fonte ? `<p class="fonte">email trovata su ${esc(c.fonte)}</p>` : ''}</details></span></label>`).join('')}</fieldset>`).join('\n');

fs.writeFileSync(uscita, `<!doctype html><html lang="it"><head><meta charset="utf-8"><!-- maxos:kit -->
<style>
.voce{display:flex;gap:10px;align-items:flex-start;padding:8px 2px;border-bottom:1px solid #8882}
.voce i{opacity:.7;font-style:normal}.motivo{font-size:.92em}
details{margin-top:4px}summary{cursor:pointer;font-size:.85em;opacity:.75}
.ogg{font-weight:600;margin:6px 0 2px}.testo{white-space:pre-wrap;font-size:.9em;margin:0}.fonte{font-size:.8em;opacity:.6}
fieldset{margin:14px 0;border:1px solid #8883;border-radius:10px;padding:6px 12px}legend{font-weight:700;padding:0 6px}
</style></head><body>
<h2>A chi scrivo: ${totale} attività nuove</h2>
<p class="kit-nota">Trovate in ${zone.size} zone. Ognuna ha un'email pubblica e un difetto del sito che il bot ha controllato (o nessun sito). ${spunta} <b>Togli chi non va contattato</b> o chi non ti convince. Apri «la mail» per leggere cosa riceve.</p>
<form class="kit-scelte" data-domanda="Scrivi a queste attività">${gruppi}
<textarea data-domanda="Note" placeholder="Es.: togli X, è cliente; manda lunedì mattina"></textarea></form>
${tolti.length ? `<p class="kit-nota">Tolti in automatico: ${esc(tolti.join(', '))}.</p>` : ''}
</body></html>`);
console.log(`fatto: ${uscita} · ${totale} attività in ${zone.size} zone${tolti.length ? ` · tolti ${tolti.length}: ${tolti.join(', ')}` : ''}`);
