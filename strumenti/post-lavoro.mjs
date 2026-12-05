// Post di un lavoro (4:5, 1080×1350): una scritta in alto e il sito del lavoro dentro un telefono, sulla scena 3D del sito.
// Stesso stile della foto «Col titolo» del primo post (post-telefono.mjs). Più foto = un carosello.
// Uso: node strumenti/post-lavoro.mjs <cartella-uscita> <dominio-nella-barra> "<url>|<riga 1>/<riga 2>" ["<url>|..."]
// es.: node strumenti/post-lavoro.mjs promo/instagram/lamora lamoraaffittacamere.it \
//        "https://www.lamoraaffittacamere.it/|Prima si prenotava/su WhatsApp." "https://www.lamoraaffittacamere.it/prenota|Adesso si prenota/dal sito."
// fa: 1.jpg, 2.jpg… (le foto del post), sfondo.jpg e schermo-N.png (i pezzi)
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const radice = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [cartella, dominio, ...foto] = process.argv.slice(2);
if (!cartella || !dominio || !foto.length) { console.error('Uso: node strumenti/post-lavoro.mjs <cartella> <dominio> "<url>|<riga 1>/<riga 2>" ...'); process.exit(1); }
mkdirSync(cartella, { recursive: true });
const dentro = n => path.join(cartella, n);
const uri = (file, tipo) => `data:${tipo};base64,${readFileSync(file).toString('base64')}`;
const f = n => uri(path.join(radice, 'fonts', n), 'font/woff2');
const browser = await chromium.launch();

// 1. lo sfondo: la scena del sito senza finestre né scritte, con le forme ai lati allineate (come in post-telefono.mjs)
{
  const ctx = await browser.newContext({ viewport: { width: 1350, height: 1350 }, locale: 'it-IT' });
  await ctx.addInitScript(() => { sessionStorage.setItem('booted', '1'); sessionStorage.setItem('dlg', '1'); });
  await ctx.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    if (!window.THREE) return;
    const aggiungi = THREE.Object3D.prototype.add;
    THREE.Object3D.prototype.add = function (...o) { (window.__oggetti ||= []).push(...o); return aggiungi.apply(this, o); };
  }));
  const p = await ctx.newPage();
  await p.goto('https://maxbuildthings.com/?lang=it&gl=forza', { waitUntil: 'networkidle' });
  await p.addStyleTag({ content: 'body>*:not(#scene){visibility:hidden!important}' });
  await p.waitForTimeout(4000);
  await p.evaluate(() => {
    const trova = tipo => (window.__oggetti || []).find(o => o.geometry && o.geometry.type === tipo);
    const nodo = trova('TorusKnotGeometry'), ico = trova('IcosahedronGeometry');
    if (nodo && ico) { const x = (nodo.position.x - ico.position.x) / 2, y = (nodo.position.y + ico.position.y) / 2; nodo.position.set(x, y, 0); ico.position.set(-x, y, 0); }
    const c = document.getElementById('fg'); if (!c) return;
    const g = c.getContext('2d'), W = c.width, H = c.height, copia = document.createElement('canvas');
    copia.width = W; copia.height = H; copia.getContext('2d').drawImage(c, 0, 0);
    g.clearRect(W / 2, 0, W / 2, H); g.save(); g.translate(W, 0); g.scale(-1, 1); g.drawImage(copia, 0, 0, W / 2, H, 0, 0, W / 2, H); g.restore();
  });
  await p.waitForTimeout(300);
  await p.screenshot({ path: dentro('sfondo.jpg'), type: 'jpeg', quality: 92, clip: { x: 135, y: 0, width: 1080, height: 1350 } });
  await ctx.close();
}

// 2. le schermate del lavoro, come su un iPhone (390 px, tra la barra in alto e quella di Safari)
const ALTO = 47, SAFARI = 80, W = 390, H = 844;
{
  const ctx = await browser.newContext({ viewport: { width: W, height: H - ALTO - SAFARI }, deviceScaleFactor: 3, locale: 'it-IT', isMobile: true, hasTouch: true });
  for (const [i, voce] of foto.entries()) {
    const p = await ctx.newPage();
    await p.goto(voce.split('|')[0], { waitUntil: 'networkidle' });
    await p.waitForTimeout(2500);
    // banner dei cookie: si rifiuta, così non copre il sito nella foto
    const rifiuta = p.getByRole('button', { name: /^(rifiuta|rifiuto|reject|decline)/i }).first();
    if (await rifiuta.isVisible().catch(() => false)) { await rifiuta.click().catch(() => {}); await p.waitForTimeout(800); }
    await p.screenshot({ path: dentro(`schermo-${i + 1}.png`) });
    await p.close();
  }
  await ctx.close();
}

// 3. la foto: scritta in alto (lo stile del titolo del sito) e il telefono sotto, che esce dal bordo
const K = 1.32, TOP = 318;
const telefono = n => `<div class="tel"><div class="vetro">
  <div class="stato"><b>9:41</b><span class="isola"></span><svg viewBox="0 0 70 14" width="70" height="14"><g fill="#fff"><rect x="0" y="9" width="3" height="5" rx="1"/><rect x="5" y="6" width="3" height="8" rx="1"/><rect x="10" y="3" width="3" height="11" rx="1"/><rect x="15" y="0" width="3" height="14" rx="1"/>
    <path d="M30 4.5a10 10 0 0 1 13 0l-1.6 1.7a7.6 7.6 0 0 0-9.8 0z M33 8a5.5 5.5 0 0 1 7 0l-1.6 1.7a3.2 3.2 0 0 0-3.8 0z M35.3 11.3a2 2 0 0 1 2.4 0L36.5 13z"/>
    <rect x="49" y="1" width="18" height="12" rx="3.5" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.2"/><rect x="51" y="3" width="13" height="8" rx="2"/><rect x="68" y="5" width="1.6" height="4" rx=".8" fill-opacity=".5"/></g></svg></div>
  <img src="${uri(dentro(`schermo-${n}.png`), 'image/png')}">
  <div class="safari"><div class="pillola"><span>aA</span><b>${dominio}</b><span>↻</span></div><i></i></div>
</div></div>`;
const css = `
@font-face{font-family:P;font-style:italic;font-weight:800;src:url(${f('playfair-display-800i-latin.woff2')}) format("woff2")}
html,body{margin:0;width:1080px;height:1350px;overflow:hidden;background:#140536}
body{position:relative;font-family:-apple-system,"SF Pro Text","Helvetica Neue",sans-serif}
.sfondo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.velo{position:absolute;inset:0;background:radial-gradient(ellipse 60% 55% at 50% 52%,rgba(11,2,32,.55),rgba(11,2,32,0) 75%)}
.posto{position:absolute;left:50%;top:${TOP}px;transform:translateX(-50%) scale(${K});transform-origin:50% 0}
.tel{width:${W + 28}px;height:${H + 28}px;box-sizing:border-box;padding:14px;border-radius:66px;position:relative;
  background:linear-gradient(135deg,#4a4560,#1b1826 30%,#0d0b14 70%,#3b3650);
  box-shadow:0 0 0 2px #6d6688 inset,0 0 70px rgba(255,95,193,.55),0 0 140px rgba(69,240,255,.25),0 50px 90px rgba(0,0,0,.6)}
.tel::before,.tel::after{content:"";position:absolute;width:5px;border-radius:3px;background:#2a2638}
.tel::before{left:-4px;top:190px;height:64px;box-shadow:0 84px 0 #2a2638}.tel::after{right:-4px;top:230px;height:100px}
.vetro{position:relative;width:${W}px;height:${H}px;border-radius:52px;overflow:hidden;background:#140536}
.vetro>img{position:absolute;left:0;top:${ALTO}px;width:${W}px;height:${H - ALTO - SAFARI}px}
.stato{position:absolute;left:0;right:0;top:0;height:${ALTO}px;display:flex;align-items:center;justify-content:space-between;padding:4px 30px 0 46px;box-sizing:border-box;color:#fff;font-size:17px}
.isola{position:absolute;left:50%;top:11px;width:124px;height:36px;margin-left:-62px;border-radius:20px;background:#000}
.safari{position:absolute;left:0;right:0;bottom:0;height:${SAFARI}px;background:rgba(28,22,44,.96);border-top:1px solid rgba(255,255,255,.08)}
.pillola{margin:9px 12px 0;height:44px;border-radius:13px;background:rgba(255,255,255,.13);display:flex;align-items:center;justify-content:space-between;padding:0 14px;color:#fff;font-size:17px}
.pillola span{opacity:.75;font-size:16px}.pillola b{font-weight:500}
.safari i{position:absolute;left:50%;bottom:8px;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:#fff}
h1{position:absolute;left:0;right:0;top:62px;margin:0;text-align:center;white-space:nowrap;font:italic 800 92px/1.02 P;letter-spacing:-.02em;
  background:linear-gradient(180deg,#fff 0%,#e8ebff 30%,#8a94c8 48%,#fff 52%,#ffd4f1 70%,#fff 100%);-webkit-background-clip:text;color:transparent;
  filter:drop-shadow(0 0 18px rgba(255,95,193,.55)) drop-shadow(5px 6px 0 #2b1680)}`;
const p = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
for (const [i, voce] of foto.entries()) {
  const righe = voce.split('|')[1].split('/').map(r => r.replace(/&/g, '&amp;').replace(/</g, '&lt;')).join('<br>');
  await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
<img class="sfondo" src="${uri(dentro('sfondo.jpg'), 'image/jpeg')}"><div class="velo"></div><h1>${righe}</h1><div class="posto">${telefono(i + 1)}</div></body></html>`, { waitUntil: 'load' });
  await p.evaluate(async () => {
    await document.fonts.ready;
    const h = document.querySelector('h1'), r = document.createRange(); r.selectNodeContents(h);
    const largo = Math.max(...[...r.getClientRects()].map(x => x.width));
    if (largo > 960) h.style.fontSize = parseFloat(getComputedStyle(h).fontSize) * 960 / largo + 'px';
  });
  await p.waitForTimeout(200);
  await p.screenshot({ path: dentro(`${i + 1}.jpg`), type: 'jpeg', quality: 92 });
  console.log('fatto:', dentro(`${i + 1}.jpg`));
}
await browser.close();
