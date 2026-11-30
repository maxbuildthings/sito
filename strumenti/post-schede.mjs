// Caroselli di schede (4:5, 1080×1350) per i post di tutti i giorni (consigli, parole semplici, miti): la scena del sito dietro,
// la copertina con la scritta cromata, poi una finestra come quelle del sito per ogni scheda.
// Uso: node strumenti/post-schede.mjs <post.json> <cartella-uscita>
// post.json: { "sfondo": "promo/instagram/sfondo.jpg" (facoltativo), "serie": "PAROLE SEMPLICI",
//   "schede": [ { "titolo": "Riga 1/Riga 2", "sotto": "frase piccola" },            ← copertina
//               { "nome": "dominio.txt", "testo": "Testo con **grassetto**.\n\nAltro paragrafo." } ] }  ← finestre
// fa 1.jpg, 2.jpg…  (lo sfondo si rifà con post-lavoro.mjs, che lascia sfondo.jpg)
// Con «storia» come terzo argomento: storie 9:16 (1080×1920), scritta più in alto e il terzo in basso libero
//   per l'adesivo che Max mette dall'app (sondaggio, quiz, domande, link). Una scheda può avere "adesivo": "testo piccolo sopra lo spazio".
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const radice = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [file, cartella, formato] = process.argv.slice(2);
const storia = formato === 'storia', H = storia ? 1920 : 1350;
if (!file || !cartella) { console.error('Uso: node strumenti/post-schede.mjs <post.json> <cartella-uscita>'); process.exit(1); }
const post = JSON.parse(readFileSync(file, 'utf8'));
mkdirSync(cartella, { recursive: true });
const uri = (f, tipo) => `data:${tipo};base64,${readFileSync(f).toString('base64')}`;
const font = n => uri(path.join(radice, 'fonts', n), 'font/woff2');
const sfondo = uri(path.resolve(radice, post.sfondo || 'promo/instagram/sfondo.jpg'), 'image/jpeg');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const ricco = s => esc(s).split(/\n\n+/).map(p => `<p>${p.replace(/\n/g, '<br>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`).join('');
const css = `
@font-face{font-family:P;font-style:italic;font-weight:800;src:url(${font('playfair-display-800i-latin.woff2')}) format("woff2")}
@font-face{font-family:P;font-style:italic;font-weight:800;src:url(${font('playfair-display-800i-latin-ext.woff2')}) format("woff2");unicode-range:U+0100-024F}
@font-face{font-family:V;src:url(${font('vt323-latin.woff2')}) format("woff2")}
html,body{margin:0;width:1080px;height:${H}px;overflow:hidden;background:#140536}
body{position:relative;font-family:Verdana,Tahoma,sans-serif}
.sfondo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.velo{position:absolute;inset:0;background:radial-gradient(ellipse 70% 60% at 50% 50%,rgba(11,2,32,.6),rgba(11,2,32,.15) 80%)}
.serie{position:absolute;left:0;right:0;top:64px;text-align:center;font:400 44px/1 V;letter-spacing:.12em;color:#45f0ff;text-shadow:0 0 14px rgba(69,240,255,.8)}
.num{position:absolute;right:56px;bottom:52px;font:400 40px/1 V;color:#ffe27a;text-shadow:0 0 10px rgba(255,226,122,.6)}
.adesivo{position:absolute;left:0;right:0;top:1290px;text-align:center;font:400 46px/1 V;color:#ffe27a;text-shadow:0 0 12px rgba(255,95,193,.9)}
.st .serie{top:250px}
.st .cop,.st .win{top:${storia ? '40%' : '50%'}}
.giu{position:absolute;left:0;right:0;bottom:70px;text-align:center;font:400 46px/1 V;color:#fff;opacity:.9;text-shadow:0 0 12px rgba(255,95,193,.9)}
/* copertina: titolo e frase in colonna, su una fascia scura (così il nodo cromato non ci passa sotto) */
.cop{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;align-items:center;gap:34px;padding:60px 40px;
  background:linear-gradient(180deg,rgba(11,2,32,0),rgba(11,2,32,.78) 22%,rgba(11,2,32,.78) 78%,rgba(11,2,32,0))}
h1{margin:0;text-align:center;font:italic 800 124px/1.04 P;letter-spacing:-.02em;
  background:linear-gradient(180deg,#fff 0%,#e8ebff 30%,#8a94c8 48%,#fff 52%,#ffd4f1 70%,#fff 100%);-webkit-background-clip:text;color:transparent;
  filter:drop-shadow(0 0 18px rgba(255,95,193,.55)) drop-shadow(6px 7px 0 #2b1680)}
.sotto{max-width:860px;text-align:center;color:#fff;font:400 38px/1.35 Verdana,sans-serif;text-shadow:0 2px 12px rgba(0,0,0,.6)}
.win{position:absolute;left:70px;right:70px;top:50%;transform:translateY(-50%);border-radius:12px;background:rgba(232,228,242,.96);
  box-shadow:inset -2px -2px #6d6688,inset 2px 2px #fff,0 0 0 2px rgba(255,255,255,.35),0 0 70px rgba(255,95,193,.45),0 40px 80px rgba(0,0,0,.55)}
.bar{display:flex;align-items:center;gap:10px;padding:10px 12px 10px 22px;border-radius:10px 10px 0 0;background:linear-gradient(90deg,#2b1680,#6d3cf0);color:#fff;font:400 44px/1 V;letter-spacing:.02em}
.bar span{flex:1}.bar i{width:40px;height:34px;border-radius:6px;background:#d9d4e4;color:#221a33;font:bold 24px/34px Verdana;text-align:center;font-style:normal;
  box-shadow:inset -2px -2px #6d6688,inset 2px 2px #fff}
.corpo{padding:44px 54px 50px;color:#221a33;font:400 44px/1.42 Verdana,sans-serif;letter-spacing:-.01em}
.corpo p{margin:0 0 30px}.corpo p:last-child{margin:0}.corpo b{color:#6d1fbf}`;
const n = post.schede.length;
const p = await (await chromium.launch()).newPage({ viewport: { width: 1080, height: H } });
for (const [i, s] of post.schede.entries()) {
  const corpo = s.titolo
    ? `<div class="serie">${esc(post.serie || '')}</div><div class="cop"><h1>${s.titolo.split('/').map(esc).join('<br>')}</h1>${s.sotto ? `<div class="sotto">${esc(s.sotto)}</div>` : ''}</div>${storia ? (s.adesivo ? `<div class="adesivo">${esc(s.adesivo)}</div>` : '') : '<div class="giu">scorri →</div>'}`
    : `<div class="serie">${esc(post.serie || '')}</div><div class="win"><div class="bar"><span>${esc(s.nome)}</span><i>_</i><i>□</i><i>×</i></div><div class="corpo">${ricco(s.testo)}</div></div>${storia ? (s.adesivo ? `<div class="adesivo">${esc(s.adesivo)}</div>` : '') : `<div class="num">${i + 1}/${n}</div>`}`;
  await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body${storia ? ' class="st"' : ''}><img class="sfondo" src="${sfondo}"><div class="velo"></div>${corpo}</body></html>`, { waitUntil: 'load' });
  await p.evaluate(async () => {
    await document.fonts.ready;
    const h = document.querySelector('h1');
    if (h) { const r = document.createRange(); r.selectNodeContents(h); const w = Math.max(...[...r.getClientRects()].map(x => x.width)); if (w > 980) h.style.fontSize = parseFloat(getComputedStyle(h).fontSize) * 980 / w + 'px'; }
    const c = document.querySelector('.corpo'); // il testo resta dentro la foto: se la finestra è troppo alta, il carattere scende
    while (c && document.querySelector('.win').offsetHeight > 1060) c.style.fontSize = parseFloat(getComputedStyle(c).fontSize) - 2 + 'px';
  });
  await p.waitForTimeout(150);
  await p.screenshot({ path: path.join(cartella, `${i + 1}.jpg`), type: 'jpeg', quality: 92 });
  console.log('fatto:', path.join(cartella, `${i + 1}.jpg`));
}
await p.context().browser().close();
