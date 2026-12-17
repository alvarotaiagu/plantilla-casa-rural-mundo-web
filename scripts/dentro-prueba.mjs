// «La casa por dentro» de Casa da Corga en Node, SIN navegador ni WebGL (adaptada de la de Casa Nayala). Ejecuta de
// verdad js/dentro/arranque.js y js/dentro/escena.js (con Three.js de verdad: geometrías, cámara, rayos) cambiando solo
// WebGLRenderer por uno de mentira (gancho de módulos de Node) y poniendo un DOM mínimo. Comprueba:
//   1. el modelo (data/dentro.json): cada estancia con una ficha que existe en index.html, dentro de la casa, sin
//      pisarse; los muebles dentro de una estancia o un paso de su planta; las notas con su razón;
//   2. que CADA estancia responde al toque en su planta (en tres tamaños) y lleva a su ficha; los rótulos también;
//      que tocar lo rayado (sin ficha) no lleva a nada;
//   3. que arrastrar a los lados gira y no abre; los cuatro botones; la pista (scroll → parada);
//   4. Sobria, movimiento reducido, ?sin-3d, sin WebGL; y que nada da NaN.
// NO dice cómo se ve: eso, la vista previa por software (scripts/dentro-previa.mjs) y un Chrome con tarjeta gráfica.
// Uso: node scripts/dentro-prueba.mjs        (sale con código 1 si algo falla; --todo enseña también lo que va bien)
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tresURL = pathToFileURL(path.join(R, 'js/mundo/vendor/three.module.min.js')).href;
const D = JSON.parse(fs.readFileSync(path.join(R, 'data/dentro.json'), 'utf8'));
let fallos = 0, bien = 0;
const ok = (c, msg) => { if (c) { bien++; if (process.argv.includes('--todo')) console.log('  ok   ' + msg); } else { fallos++; console.log('  MAL  ' + msg); } return c; };
const titulo = t => console.log('\n· ' + t);

// ---- Three.js con un WebGLRenderer de mentira (solo para js/dentro/)
const falso = `export * from '${tresURL}';
export const pintados = { n: 0, sombras: 0 };
export class WebGLRenderer {
  constructor(o) { this.domElement = o.canvas; this.shadowMap = { enabled: false, autoUpdate: true, needsUpdate: false, type: 0 };
    this.capabilities = { getMaxAnisotropy: () => 8 }; this.info = { render: { calls: 0 } }; this.pr = 1; this.tam = [0, 0]; globalThis.__renderer = this; }
  setClearColor() {} setPixelRatio(p) { this.pr = p; } getPixelRatio() { return this.pr; } setSize(w, h) { this.tam = [w, h]; }
  compile(e, c) { e.updateMatrixWorld(); c.updateMatrixWorld(); }
  render(e, c) { pintados.n++; if (this.shadowMap.needsUpdate) { pintados.sombras++; this.shadowMap.needsUpdate = false; }
    e.updateMatrixWorld(); c.updateMatrixWorld(); globalThis.__camara = c; globalThis.__escena = e; globalThis.__pintados = pintados; }
  dispose() { this.muerto = true; }
}`;
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(esp, ctx, sig) {
  if (esp.endsWith('three.module.min.js') && ctx.parentURL && ctx.parentURL.includes('/js/dentro/')) return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(falso)}), shortCircuit: true };
  return sig(esp, ctx);
}`));
const THREE = await import(tresURL);

/* ================================================================== */
titulo('1 · el modelo (data/dentro.json)');
const { construir, etapa, geometria } = await import(pathToFileURL(path.join(R, 'js/dentro/modelo.js')).href);
const G = geometria(D), MODELO = construir(D), I = G.dentro;
const html = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
const ids = new Set([...html.matchAll(/<article class="estancia" id="([^"]+)"/g)].map(m => m[1]));
const rectsDe = e => e.rects || [e.rect];
for (const e of D.estancias) {
  ok(ids.has(e.ficha), `${e.id}: lleva a #${e.ficha}, una ficha de index.html`);
  ok(['baja', 'alta', 'faiado'].includes(e.planta), `${e.id}: planta ${e.planta}`);
  for (const r of rectsDe(e)) ok(r[0] >= I.x0 - 1e-6 && r[1] >= I.z0 - 1e-6 && r[2] <= I.x1 + 1e-6 && r[3] <= I.z1 + 1e-6 && r[2] > r[0] && r[3] > r[1], `${e.id}: ${JSON.stringify(r)} dentro de los muros`);
}
ok([...ids].every(id => D.estancias.some(e => e.ficha === id)), 'cada ficha de index.html tiene su estancia en el 3D');
for (const d of D.notas) ok((d.del || d.inventado) && d.razon, `nota «${d.que.slice(0, 40)}…» con su razón`);
const zonas = [
  ...D.estancias.flatMap(e => rectsDe(e).map(r => ({ id: e.id, planta: e.planta, r }))),
  ...(D.pasos || []).flatMap(z => rectsDe(z).map(r => ({ id: 'paso:' + z.que, planta: z.planta, r }))),
  ...(D.sinFicha || []).map(z => ({ id: 'sin:' + z.que, planta: z.planta, r: z.rect })),
];
{
  // sin pisarse: los rectángulos de una misma planta no se solapan
  const pisan = [];
  for (let i = 0; i < zonas.length; i++) for (let j = i + 1; j < zonas.length; j++) {
    const a = zonas[i], b = zonas[j];
    if (a.planta !== b.planta || a.id === b.id) continue;
    const w = Math.min(a.r[2], b.r[2]) - Math.max(a.r[0], b.r[0]), h = Math.min(a.r[3], b.r[3]) - Math.max(a.r[1], b.r[1]);
    if (w > 0.02 && h > 0.02) pisan.push(`${a.id}/${b.id}`);
  }
  ok(pisan.length === 0, 'estancias, pasos y zonas sin ficha no se pisan' + (pisan.length ? ': ' + pisan.join(', ') : ''));
}
{
  const dentroDe = (r, x, z) => x >= r[0] - 0.06 && x <= r[2] + 0.06 && z >= r[1] - 0.06 && z <= r[3] + 0.06;
  const fuera = [];
  for (const o of D.muebles) {
    const z = zonas.find(q => q.planta === o.planta && dentroDe(q.r, o.en[0], o.en[1]));
    if (!z) fuera.push(`${o.tipo} en ${o.en}`);
    else if (o.est === null && !z.id.startsWith('paso:')) fuera.push(`${o.tipo} (sin estancia) cae en ${z.id}`);
  }
  ok(fuera.length === 0, `los ${D.muebles.length} muebles caen dentro de una zona de su planta` + (fuera.length ? ': ' + fuera.join('; ') : ''));
}
{
  let nan = 0;
  for (const p of MODELO.piezas) for (const v of [...(p.c || []), ...(p.s || []), p.cx, p.cz, p.y0, p.y1, p.r, p.r1, p.rx, p.ry, p.d0, p.d1, ...(p.pol || []).flat()]) if (v !== undefined && !Number.isFinite(v)) nan++;
  ok(nan === 0, `${MODELO.piezas.length} piezas sin NaN`);
  for (const p of [0, 0.5, 1, 1.5, 2, 2.5, 3]) { const E = etapa(p, D); ok([E.corte, E.corteTejado, E.hoja, E.elev].every(Number.isFinite) && E.hoja < E.corte, `etapa ${p}: corte ${E.corte.toFixed(2)}, hoja ${E.hoja.toFixed(2)}`); }
  // en cada parada, el corte cae por encima de las camas y por debajo de los techos de su planta
  for (const [n, pl] of [[1, 'faiado'], [2, 'alta'], [3, 'baja']]) { const E = etapa(n, D); ok(E.corte > G.Y[pl] + 1 && E.hoja < G.Y[pl] - 0.01, `parada ${n}: la hoja (${E.hoja.toFixed(2)}) bajo el suelo de ${pl} y el corte a ${(E.corte - G.Y[pl]).toFixed(2)} m de él`); }
}

/* ================================================================== */
// ---- un DOM mínimo
class Lista { constructor(el) { this.s = new Set(); this.el = el; } add(...c) { c.forEach(x => this.s.add(x)); } remove(...c) { c.forEach(x => this.s.delete(x)); } contains(c) { return this.s.has(c); } toggle(c, f) { const v = f ?? !this.s.has(c); v ? this.s.add(c) : this.s.delete(c); return v; } }
class Estilo { constructor() { this.v = {}; } setProperty(k, v) { this.v[k] = v; } getPropertyValue(k) { return this.v[k] || ''; } }
class Emisor {
  constructor() { this.oy = {}; }
  addEventListener(t, f) { (this.oy[t] ||= []).push(f); } removeEventListener(t, f) { this.oy[t] = (this.oy[t] || []).filter(g => g !== f); }
  dispatchEvent(e) { for (const f of [...(this.oy[e.type] || [])]) f.call(this, e); return true; }
  emitir(t, e = {}) { this.dispatchEvent({ type: t, ...e }); }
}
let ENT;   // el entorno del caso en marcha
class El extends Emisor {
  constructor(tag) { super(); this.tagName = tag.toUpperCase(); this.children = []; this.classList = new Lista(this); this.style = new Estilo(); this.dataset = {}; this.attrs = {}; this.parentElement = null; this.nodeType = 1; this._html = ''; this.hidden = false; this.disabled = false; this.textContent = ''; this.consultas = {}; }
  set className(c) { this.classList = new Lista(this); c.split(/\s+/).filter(Boolean).forEach(x => this.classList.add(x)); } get className() { return [...this.classList.s].join(' '); }
  set innerHTML(h) { this._html = h; } get innerHTML() { return this._html; }
  setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return this.attrs[k] ?? null; }
  append(...n) { n.forEach(x => { x.parentElement = this; this.children.push(x); }); } prepend(...n) { n.forEach(x => { x.parentElement = this; this.children.unshift(x); }); }
  replaceChildren(...n) { this.children = []; this.append(...n); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this); this.parentElement = null; this.quitado = true; }
  querySelector(sel) { if (sel === 'canvas') return this.todos().find(e => e.tagName === 'CANVAS') || null; return (this.consultas[sel] ||= new El(sel.split(' ').pop().replace('.', '') || 'div')); }
  todos() { return this.children.flatMap(c => [c, ...c.todos()]); }
  getContext(t) { if (t === '2d') return ctx2d(); return ENT.webgl ? { getExtension: () => ({ loseContext() {} }) } : null; }
  getBoundingClientRect() { return ENT.caja(this); }
  setPointerCapture() {} click() { this.emitir('click'); }
  hasAttribute(k) { return k in this.attrs; } focus() { if (this.fichaDe) ENT.abiertas.push(this.fichaDe); }
}
function ctx2d() {
  const nada = () => {};
  return new Proxy({ createLinearGradient: () => ({ addColorStop: nada }), createRadialGradient: () => ({ addColorStop: nada }), getImageData: () => ({ data: [155, 59, 43, 255] }) }, { get: (o, k) => (k in o ? o[k] : nada), set: () => true });
}

/** monta un caso: tamaño de ventana, flags, ?query, y carga arranque.js como módulo nuevo */
let nCaso = 0;
async function montarCaso({ ancho = 1440, alto = 900, movil = false, reducido = false, sobria = false, search = '', webgl = true, overflow = 'visible' } = {}) {
  const abiertas = [], avisos = [], fichas = {};
  const raiz = new El('html'), body = new El('body'), seccion = new El('section'), figura = new El('figure'), cab = new El('header');
  raiz.append(body); body.append(cab, seccion); seccion.append(figura);
  figura.id = 'dentro'; figura.hidden = true;
  if (sobria) raiz.classList.add('sobria');
  const flags = { '(prefers-reduced-motion: reduce)': reducido, '(max-width: 700px)': movil, '(pointer: coarse)': movil, '(prefers-color-scheme: dark)': false };
  const mqs = {};
  const raf = [];
  const ventana = new Emisor();
  ENT = {
    webgl, raf, figura, ancho, alto, scrollY: 0, abiertas, quieto: false, scrolls: [],
    // la maqueta: la figura empieza a 1000 px; la cabecera mide 68
    caja(el) {
      const W = this.ancho, H = this.alto, figTop = 1000 - this.scrollY;
      const pista = figura.classList.contains('dentro-pista');
      const arriba = 68 + 12, altoEsc = Math.max(440, H - arriba - 12);
      const ancho = Math.min(W - 2 * Math.min(W * 0.03, 48), 1400), left = (W - ancho) / 2;
      const figH = pista ? parseFloat(figura.style.height) || altoEsc * 4.4 : 0;
      const escTop = pista ? Math.min(Math.max(arriba, figTop), figTop + figH - altoEsc) : figTop;
      const cabeza = movil ? 96 : 56, pie = movil ? 64 : 44;
      const lienzoH = pista ? altoEsc - cabeza - pie - 2 * 14 : ancho * (movil ? 5 / 4 : 10 / 16);
      const lienzo = { left, top: escTop + cabeza + 14, width: ancho, height: lienzoH };
      if (el === cab) return { left: 0, top: 0, width: W, height: 68 };
      if (el.fichaTop != null) return { left: 0, top: el.fichaTop - this.scrollY, width: W, height: 400 };
      if (el === figura) return { left, top: figTop, width: ancho, height: pista ? figH : cabeza + lienzoH + pie + 28 };
      if (el.classList.contains('dentro-escenario')) return { left, top: escTop, width: ancho, height: pista ? altoEsc : cabeza + lienzoH + pie + 28 };
      if (el.classList.contains('dentro-lienzo') || el.tagName === 'CANVAS') return { ...lienzo, right: left + ancho, bottom: lienzo.top + lienzoH };
      return { left: 0, top: 0, width: 0, height: 0 };
    },
  };
  const doc = new Emisor();
  Object.assign(doc, {
    documentElement: raiz, body, hidden: false,
    createElement: t => new El(t),
    getElementById: id => {
      if (id === 'dentro') return figura;
      if (id === 'cabecera') return cab;
      if (/^e-/.test(id)) {
        if (!fichas[id]) { const a = new El('article'); a.fichaTop = 9000 + Object.keys(fichas).length * 900; const h = new El('h3'); h.fichaDe = id; a.consultas.h3 = h; fichas[id] = a; }
        return fichas[id];
      }
      return null;
    },
  });
  const css = { '--papel': '#f3eee4', '--tinta': '#1d2023', '--acento': '#9b3b2b', '--linea': '#d6ccb9' };
  Object.assign(globalThis, {
    document: doc,
    window: globalThis,
    location: { search },
    innerWidth: ancho, innerHeight: alto, devicePixelRatio: 2,
    getComputedStyle: el => ({ overflowX: el === seccion ? overflow : 'visible', overflowY: el === seccion ? overflow : 'visible', backgroundColor: 'rgba(0, 0, 0, 0)', getPropertyValue: k => (el === raiz ? css[k] || '' : el.style.getPropertyValue(k)) }),
    matchMedia: q => (mqs[q] ||= Object.assign(new Emisor(), { matches: !!flags[q], media: q })),
    requestAnimationFrame: f => { raf.push(f); return raf.length; },
    ResizeObserver: class { constructor(f) { this.f = f; } observe() {} disconnect() {} },
    IntersectionObserver: class { constructor(f) { this.f = f; } observe(el) { queueMicrotask(() => this.f([{ isIntersecting: true, target: el }])); } disconnect() {} },
    fetch: async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(D)) }),
    // con ENT.quieto (los toques) se apunta adónde iría la página sin moverla: así la parada no cambia
    scrollTo: o => { if (ENT.quieto) { ENT.scrolls.push(o.top); return; } ENT.scrollY = o.top; globalThis.scrollY = o.top; ventana.emitir('scroll'); },
    scrollY: 0,
    addEventListener: (t, f) => ventana.addEventListener(t, f), removeEventListener: (t, f) => ventana.removeEventListener(t, f),
    dispatchEvent: e => ventana.dispatchEvent(e),
    CORGA: {},
  });
  Object.defineProperty(globalThis, 'navigator', { value: { connection: { saveData: false } }, configurable: true, writable: true });
  ventana.addEventListener('corga:sin-3d-dentro', e => avisos.push(e.detail));
  await import(pathToFileURL(path.join(R, 'js/dentro/arranque.js')).href + '?caso=' + (++nCaso));
  // esperar a que monte (o a que avise)
  for (let i = 0; i < 200 && !figura.__dentro && !avisos.length; i++) await new Promise(r => setTimeout(r, 5));
  const C = {
    figura, abiertas, avisos, raiz, mqs, ventana, api: figura.__dentro,
    canvas: () => figura.todos().find(e => e.tagName === 'CANVAS'),
    rotulos: () => figura.todos().filter(e => e.classList.contains('dentro-rotulo')),
    botones: () => figura.todos().filter(e => e.classList.contains('dentro-nivel')),
    /** pinta los fotogramas pendientes (16 ms cada uno) hasta que no queden */
    fotogramas(max = 900) { let t = 1000 + Math.random(), n = 0; while (raf.length && n < max) { const f = raf.shift(); t += 16; f(t); n++; } return n; },
    scroll(y) { globalThis.scrollTo({ top: y }); },
    proyectar(p) { const v = new THREE.Vector3(...p).project(globalThis.__camara), c = ENT.caja(C.canvas()); return { x: c.left + (v.x + 1) / 2 * c.width, y: c.top + (1 - v.y) / 2 * c.height, dentro: Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.98 && v.z < 1 }; },
    tocar(x, y, tipo = 'touch') { const cv = C.canvas(), e = { isPrimary: true, pointerType: tipo, button: 0, pointerId: 7, clientX: x, clientY: y }; ENT.quieto = true; cv.emitir('pointerdown', e); cv.emitir('pointerup', e); ENT.quieto = false; },
    pulsar(b) { ENT.quieto = true; b.click(); ENT.quieto = false; },
    arrastrar(x, y, dx) { const cv = C.canvas(), e = { isPrimary: true, pointerType: 'touch', button: 0, pointerId: 8 }; cv.emitir('pointerdown', { ...e, clientX: x, clientY: y }); for (let k = 1; k <= 6; k++) cv.emitir('pointermove', { ...e, clientX: x + dx * k / 6, clientY: y + 2 }); cv.emitir('pointerup', { ...e, clientX: x + dx, clientY: y + 2 }); },
  };
  return C;
}

const PLANTA_P = { faiado: 1, alta: 2, baja: 3 };
const sinNaN = C => {
  const cam = globalThis.__camara.position.toArray();
  const malos = C.rotulos().filter(b => !b.hidden && /NaN|Infinity/.test(b.style.transform || ''));
  return cam.every(Number.isFinite) && malos.length === 0;
};

/* ================================================================== */
for (const [nombre, tam] of [['1440 × 900, ratón', { ancho: 1440, alto: 900 }], ['1280 × 800', { ancho: 1280, alto: 800 }], ['390 × 844, móvil', { ancho: 390, alto: 844, movil: true }]]) {
  titulo(`2 · toques, ${nombre} (modo pista)`);
  const C = await montarCaso(tam);
  if (!ok(C.api && C.figura.classList.contains('con-3d') && !C.figura.hidden, 'monta: figura visible, con-3d, sin avisos ' + JSON.stringify(C.avisos))) continue;
  ok(C.figura.classList.contains('dentro-pista') && parseFloat(C.figura.style.height) > 1000, `pista: la figura se alarga (${C.figura.style.height})`);
  ok(C.canvas() && C.figura.todos().every(e => !e.classList.contains('dentro-carga') || e.quitado), 'quita el «Dibujando la casa…»');
  ok(C.botones().every(b => !b.disabled), 'los cuatro botones, activos');
  C.fotogramas();
  ok(sinNaN(C), 'cámara y rótulos sin NaN');
  const ul = C.figura.todos().find(e => e.classList.contains('dentro-pie'))?.consultas['.dentro-que ul'];
  ok(ul && ul.children.length === D.notas.length, `el pie lista las ${D.notas.length} notas`);

  for (const n of [0, 1, 2, 3]) {
    C.botones()[n].click();
    C.fotogramas();
    const st = C.api.estado();
    ok(Math.abs(st.p - n) < 1e-3, `botón ${n} (pista): la página baja y p = ${st.p.toFixed(3)}`);
    ok(C.botones()[n].getAttribute('aria-pressed') === 'true' && C.botones().filter(b => b.getAttribute('aria-pressed') === 'true').length === 1, `botón ${n}: aria-pressed`);
    ok(sinNaN(C), `etapa ${n}: sin NaN`);
    const deEsta = MODELO.estancias.filter(e => PLANTA_P[e.planta] === n);
    const visibles = st.rotulos;
    ok(deEsta.every(e => visibles.includes(e.id)) && visibles.every(id => deEsta.some(e => e.id === id)), `etapa ${n}: rótulos visibles = ${visibles.join(', ') || '(ninguno)'}`);
    // (2026-12-16, Álvaro en el móvil: «apenas se ve la casa y cada parte») los rótulos no se pisan ni se salen;
    // en un lienzo estrecho son números y los nombres van en la leyenda de encima, un botón por número
    {
      const lz = ENT.caja(C.canvas()), compacto = lz.width < 560;
      const cajas = C.rotulos().filter(b => !b.hidden).map(b => {
        const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(b.style.transform || ''), id = b.dataset.sala;
        const e = MODELO.estancias.find(x => x.id === id), [w, h] = compacto ? [28, 28] : [9 * e.rotulo.length + 40, 36];
        return { id, x: m ? +m[1] : NaN, y: m ? +m[2] : NaN, w, h };
      });
      const pisan = [];
      for (let i = 0; i < cajas.length; i++) for (let j = i + 1; j < cajas.length; j++) {
        const a = cajas[i], b = cajas[j];
        if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2) pisan.push(`${a.id}/${b.id}`);
      }
      const fuera = cajas.filter(c => !(c.x - c.w / 2 >= 0 && c.x + c.w / 2 <= lz.width && c.y - c.h / 2 >= 0 && c.y + c.h / 2 <= lz.height)).map(c => c.id);
      ok(pisan.length === 0 && fuera.length === 0, `etapa ${n}: ${cajas.length} rótulos${compacto ? ' (números)' : ''} sin pisarse y dentro del lienzo` + (pisan.length ? '; se pisan ' + pisan.join(' ') : '') + (fuera.length ? '; fuera ' + fuera.join(' ') : ''));
      const mira = C.figura.todos().find(e => e.classList.contains('dentro-mira'));
      const chips = mira ? mira.children.filter(c => c.classList.contains('dentro-chip')) : [];
      if (compacto && cajas.length) ok(mira.classList.contains('es-leyenda') && chips.length === cajas.length && chips.every(c => cajas.some(k => k.id === c.dataset.sala)), `etapa ${n}: leyenda con ${chips.length} nombres numerados`);
      else ok(!chips.length, `etapa ${n}: en ancho, la línea de encima es texto (sin leyenda)`);
      if (compacto && chips[0]) { C.abiertas.length = 0; C.pulsar(chips[0]); ok(C.abiertas.length === 1, `  la leyenda lleva a la ficha (${chips[0].dataset.sala})`); }
    }
    for (const e of deEsta) {
      // el toque en el suelo de la estancia, donde va su rótulo
      const y = G.Y[e.planta], r0 = rectsDe(e)[0], en = e.rotuloEn || [(r0[0] + r0[2]) / 2, (r0[1] + r0[3]) / 2];
      const P = C.proyectar([en[0], y + 0.02, en[1]]);
      C.abiertas.length = 0;
      C.tocar(P.x, P.y);
      ok(P.dentro && C.abiertas.length === 1 && C.abiertas[0] === e.ficha, `toque en ${e.id} → #${e.ficha}` + (C.abiertas.length ? '' : ` (nada; en pantalla ${P.x.toFixed(0)},${P.y.toFixed(0)})`) + (C.abiertas[0] && C.abiertas[0] !== e.ficha ? ` (fue a ${C.abiertas[0]})` : ''));
      // una rejilla dentro de la estancia: cuánto responde y, si lleva a otra, que sea porque esa otra cosa está
      // DELANTE (un mueble o un tabique que tapa ese trozo de suelo), no por un error del rayo
      let suyos = 0, otros = [], malos = [], total = 0;
      const camPos = globalThis.__camara.position;
      for (const r of rectsDe(e)) for (let i = 1; i < 5; i++) for (let j = 1; j < 5; j++) {
        const x = r[0] + (r[2] - r[0]) * i / 5, z = r[1] + (r[3] - r[1]) * j / 5, Q = C.proyectar([x, y + 0.02, z]);
        if (!Q.dentro) continue;
        total++; C.abiertas.length = 0; C.tocar(Q.x, Q.y);
        const suya = D.estancias.filter(s => s.ficha === e.ficha).map(s => s.id);
        if (C.abiertas.length && C.abiertas[0] === e.ficha) suyos++;
        else if (C.abiertas.length) {
          otros.push(C.abiertas[0]);
          const t = C.api.tocarEn(Q.x, Q.y), dSuelo = camPos.distanceTo(new THREE.Vector3(x, y + 0.02, z));
          if (!(t.dist < dSuelo - 0.03) && !suya.includes(t.id)) malos.push(`${x.toFixed(1)},${z.toFixed(1)}→${t.id}`);
        }
      }
      ok(total > 0 && suyos / total >= 0.5, `  rejilla de ${e.id}: ${suyos}/${total} llevan a su ficha` + (otros.length ? `; ${otros.length} caen en otra que está delante (${[...new Set(otros)].join(', ')})` : ''));
      ok(malos.length === 0, `  rejilla de ${e.id}: nunca lleva a otra estancia que no esté delante` + (malos.length ? ': ' + malos.join(' ') : ''));
      // el rótulo, como botón; y la página iría hacia la ficha
      const b = C.rotulos().find(r => r.dataset.sala === e.id);
      C.abiertas.length = 0; ENT.scrolls.length = 0; C.pulsar(b);
      ok(C.abiertas[0] === e.ficha && ENT.scrolls.length === 1 && ENT.scrolls[0] > 8000, `  rótulo «${e.rotulo}» → #${e.ficha} (la página iría a ${ENT.scrolls[0]})`);
    }
    for (const s of D.sinFicha.filter(z => PLANTA_P[z.planta] === n)) {
      const [x0, z0, x1, z1] = s.rect, P = C.proyectar([(x0 + x1) / 2, G.Y[s.planta] + 0.02, (z0 + z1) / 2]);
      C.abiertas.length = 0; C.tocar(P.x, P.y);
      ok(C.abiertas.length === 0, `toque en lo rayado (${s.que}) no lleva a nada`);
    }
    if (n === 1) {
      // en el faiado, la planta baja está bajo la hoja: tocar donde caería la cocina no lleva a ella
      const coc = D.estancias.find(e => e.id === 'cocina'), P = C.proyectar([(coc.rect[0] + coc.rect[2]) / 2, 0.02, (coc.rect[1] + coc.rect[3]) / 2]);
      C.abiertas.length = 0; C.tocar(P.x, P.y);
      ok(!C.abiertas.includes('e-cocina'), 'en el faiado la cocina (bajo la hoja) no responde');
    }
  }
  // arrastrar gira y no abre
  {
    const cv = ENT.caja(C.canvas()), g0 = C.api.estado().giroExtra;
    C.abiertas.length = 0;
    C.arrastrar(cv.left + cv.width / 2, cv.top + cv.height / 2, 120);
    C.fotogramas();
    const g1 = C.api.estado().giroExtra;
    ok(Math.abs(g1 - g0) > 5 && C.abiertas.length === 0, `arrastrar 120 px gira ${(g1 - g0).toFixed(1)}° y no abre nada`);
    C.arrastrar(cv.left + 10, cv.top + 10, 5000);
    ok(Math.abs(C.api.estado().giroExtra) <= D.vista.giroMax + 1e-6, `el giro se para en ±${D.vista.giroMax}°`);
  }
  // la pista: el scroll manda
  {
    const fig = ENT.caja(C.figura), esc = ENT.caja(C.figura.children[0]);
    const recorrido = fig.height - esc.height, inicio = 1000 - 80;
    for (const [q, pEsp] of [[0, 0], [0.19, 0.5], [0.35, 1], [0.51, 1.5], [0.67, 2], [0.82, 2.5], [1, 3]]) {
      C.scroll(inicio + q * recorrido); C.fotogramas();
      ok(Math.abs(C.api.estado().p - pEsp) < 0.02, `pista ${Math.round(q * 100)} % → p = ${C.api.estado().p.toFixed(3)} (espera ${pEsp})`);
    }
  }
  // las sombras se rehacen solo cuando cambia el corte
  {
    const P = globalThis.__pintados, s0 = P.sombras, r = globalThis.__renderer;
    if (r.shadowMap.enabled) {
      C.arrastrar(500, 500, 60); C.fotogramas();
      ok(P.sombras === s0, 'girar no rehace la sombra (la luz va con la casa)');
    }
  }
  C.api.destruir();
  ok(globalThis.__renderer.muerto, 'destruir() suelta el renderer');
}

/* ================================================================== */
titulo('3 · Sobria, movimiento reducido, sin 3D');
{
  const C = await montarCaso({ sobria: true });
  ok(C.api && C.figura.classList.contains('dentro-quieto') && !C.figura.style.height, 'Sobria: modo quieto (sin pista)');
  C.fotogramas();
  ok(Math.abs(C.api.estado().p - 2) < 1e-3, 'Sobria: empieza en la planta alta');
  ok(C.rotulos().filter(b => !b.hidden).length === 4, 'Sobria: los rótulos se quedan (son contenido)');
  ok(!globalThis.__renderer.shadowMap.enabled, 'Sobria: sin sombras');
  C.botones()[3].click(); C.fotogramas();
  ok(Math.abs(C.api.estado().p - 3) < 1e-3, 'Sobria: el botón 3 baja a la planta baja');
  C.raiz.classList.remove('sobria');
  C.ventana.emitir('corga:densidad', { detail: { sobria: false } });   // js/main.js lo manda a window
  C.fotogramas();
  ok(C.figura.classList.contains('dentro-pista'), 'corga:densidad → Rica vuelve a la pista');
  C.raiz.classList.add('sobria');
  C.ventana.emitir('corga:densidad', { detail: { sobria: true } });
  ok(C.figura.classList.contains('dentro-quieto'), 'corga:densidad → Sobria vuelve a quieto');
  C.api.destruir();
}
{
  const C = await montarCaso({ reducido: true });
  ok(C.api && C.figura.classList.contains('dentro-quieto'), 'movimiento reducido: quieto');
  ok(Math.abs(C.api.estado().p - 2) < 1e-6, 'movimiento reducido: la planta alta desde el principio, sin animar');
  C.fotogramas();
  C.botones()[1].click();
  ok(Math.abs(C.api.estado().p - 1) < 1e-6, 'movimiento reducido: el botón cambia de parada al momento');
  C.api.destruir();
}
{
  const C = await montarCaso({ overflow: 'hidden' });
  ok(C.api && C.figura.classList.contains('dentro-quieto'), 'un antepasado con overflow hidden: quieto (no hay sticky)');
  C.api.destruir();
}
{
  const C = await montarCaso({ search: '?sin-3d' });
  ok(C.figura.hidden && C.avisos[0]?.motivo === 'parametro', '?sin-3d: figura escondida y aviso corga:sin-3d-dentro');
}
{
  const C = await montarCaso({ webgl: false });
  ok(C.figura.hidden && C.avisos[0]?.motivo === 'sin-webgl', 'sin WebGL: figura escondida y aviso');
}

console.log(`\n${bien} bien, ${fallos} mal`);
process.exit(fallos ? 1 : 0);
