// Chi non va mai contattato (promo/contatti/esclusi.md): un solo controllo per la lavagna e per manda-mail.mjs.
// Il nome escluso è quello in testa alla riga «- Nome, paese: motivo». Basta anche una parola caratteristica
// in comune («Elisir Estetica» = «Centro Estetico Elisir»): meglio un falso allarme che una mail a un cliente.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'promo', 'contatti', 'esclusi.md');
export const norma = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const comuni = new Set(('centro estetico estetica bistrot beauty nails villaggio pasticceria panetteria ristorante pizzeria agriturismo hotel albergo bottega studio cantina azienda agricola umbria perugia marsciano ' +
  'verde verdi umbra umbro colle colli casale villa borgo valle poggio podere tenuta fattoria locanda osteria trattoria ' +
  'residenza country house dolce bella antico antica vecchio vecchia piccolo piccola natura').split(' '));
const parole = s => s.split(' ').filter(p => p.length >= 5 && !comuni.has(p));
const nomi = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(r => r.startsWith('- '))
  .map(r => norma(r.slice(2).split(/[,(—:]/)[0])).filter(n => n.length > 3) : [];

export function escluso(nome) {
  const n = norma(nome);
  if (!n) return false;
  return nomi.some(e => ` ${n} `.includes(` ${e} `) || ` ${e} `.includes(` ${n} `) || parole(e).some(p => parole(n).includes(p)));
}
