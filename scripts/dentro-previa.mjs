#!/usr/bin/env node
/* ------------------------------------------------------------------
   Casa da Corga · vista previa por software de «La casa por dentro» (sin navegador ni WebGL).
   Trazado de rayos sobre las MISMAS piezas que monta js/dentro/escena.js (las saca js/dentro/modelo.js de
   data/dentro.json), con la misma luz (Lambert de Three r155+: luz × albedo / π), el mismo corte de arriba con sus
   tapas en tinta y la hoja de papel de abajo. No da el aspecto final (texturas aproximadas, sin brillos ni rótulos):
   sirve para la cámara, el encuadre, el reparto y para ver qué tapa a qué en cada etapa.
   (Adaptada de la de Casa Nayala.)

   node scripts/dentro-previa.mjs --p 2 --ancho 640 --alto 400 --salida "$TEMP/dentro/p2.png"
   node scripts/dentro-previa.mjs --hoja "$TEMP/dentro/hoja.png"     (las etapas 0 · 0,5 · 1 · 1,5 · 2 · 2,5 · 3 y en vertical)
   Opciones: --giro <grados extra>, --fondo '#f3eee4' (el papel de la hoja)
   ------------------------------------------------------------------ */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { construir, etapa, cajaVista, encuadre, tapasEn, cortado } from '../js/dentro/modelo.js';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const D = JSON.parse(readFileSync(resolve(RAIZ, 'data/dentro.json'), 'utf8'));
const MODELO = construir(D);

// ---------- color ----------
const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const hex = h => [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16) / 255));
const MAT = {};
for (const [k, v] of Object.entries(D.materiales)) MAT[k] = { ...v, c: hex(v.color) };
MAT.tapa = { c: hex(D.materiales.corte.color), plano: true };
const LZ = D.luz, CIELO = hex(LZ.cielo), SUELO = hex(LZ.suelo), SOL = hex(LZ.sol);
const HACIA_SOL = (() => { const v = LZ.haciaElSol, l = Math.hypot(...v); return v.map(x => x / l); })();
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** prepara una lista de piezas (con tapas) para trazar */
function preparar(piezas) {
  for (const p of piezas) {
    if (p.bb) continue;
    if (p.t === 'caja') {
      const [cx, cy, cz] = p.c, [hx, hy, hz] = p.s.map(v => v / 2);
      if (p.rx) {
        p.cs = Math.cos(p.rx); p.sn = Math.sin(p.rx);
        const ey = Math.abs(hy * p.cs) + Math.abs(hz * p.sn), ez = Math.abs(hy * p.sn) + Math.abs(hz * p.cs);
        p.bb = [cx - hx, cy - ey, cz - ez, cx + hx, cy + ey, cz + ez];
      } else if (p.ry) {
        p.cs = Math.cos(p.ry); p.sn = Math.sin(p.ry);
        const ex = Math.abs(hx * p.cs) + Math.abs(hz * p.sn), ez = Math.abs(hx * p.sn) + Math.abs(hz * p.cs);
        p.bb = [cx - ex, cy - hy, cz - ez, cx + ex, cy + hy, cz + ez];
      } else p.bb = [cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz];
      p.h = [hx, hy, hz];
    } else if (p.t === 'cil') {
      const r = Math.max(p.r, p.r1 ?? p.r);
      p.bb = [p.cx - r, p.y0, p.cz - r, p.cx + r, p.y1, p.cz + r];
    } else if (p.t === 'tubo') {
      p.bb = [p.x0, p.cy - p.r, p.cz - p.r, p.x1, p.cy + p.r, p.cz + p.r];
    } else {
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [u, v] of p.pol) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      p.bb = [p.d0, v0, u0, p.d1, v1, u1];
      const area = poly => poly.reduce((a, [u, v], i) => { const [u2, v2] = poly[(i + 1) % poly.length]; return a + u * v2 - u2 * v; }, 0);
      p.lados = [];
      const lazo = (poly, fuera) => {
        const sg = (area(poly) > 0 ? 1 : -1) * (fuera ? 1 : -1);
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], b = poly[(i + 1) % poly.length], du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv);
          p.lados.push({ a, b, n: [sg * dv / l, -sg * du / l] });
        }
      };
      lazo(p.pol, true); for (const h of p.huecos || []) lazo(h, false);
    }
  }
  return piezas;
}
function dentroPol(p, u, v) {
  let c = false;
  for (const poly of [p.pol, ...(p.huecos || [])]) for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ui, vi] = poly[i], [uj, vj] = poly[j];
    if ((vi > v) !== (vj > v) && u < (uj - ui) * (v - vi) / (vj - vi) + ui) c = !c;
  }
  return c;
}
/** choques de un rayo con una pieza, ordenados: [{t, n, cara}] (cara local de las cajas, para los materiales) */
function choques(p, o, d) {
  const bb = p.bb; let t0 = 1e-4, t1 = 1e9;
  for (let k = 0; k < 3; k++) {
    const inv = 1 / d[k]; let a = (bb[k] - o[k]) * inv, b = (bb[k + 3] - o[k]) * inv;
    if (a > b) { const x = a; a = b; b = x; }
    if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return null;
  }
  if (p.t === 'caja') {
    // a ejes locales: las cajas giradas (ry, muebles) o inclinadas (rx, faldones)
    let lo = [o[0] - p.c[0], o[1] - p.c[1], o[2] - p.c[2]], ld = [d[0], d[1], d[2]];
    const aLocal = v => (p.ry ? [v[0] * p.cs - v[2] * p.sn, v[1], v[0] * p.sn + v[2] * p.cs] : p.rx ? [v[0], v[1] * p.cs + v[2] * p.sn, -v[1] * p.sn + v[2] * p.cs] : v);
    const aMundo = v => (p.ry ? [v[0] * p.cs + v[2] * p.sn, v[1], -v[0] * p.sn + v[2] * p.cs] : p.rx ? [v[0], v[1] * p.cs - v[2] * p.sn, v[1] * p.sn + v[2] * p.cs] : v);
    lo = aLocal(lo); ld = aLocal(ld);
    let tn = -1e9, tf = 1e9, kn = -1;
    for (let k = 0; k < 3; k++) {
      const inv = 1 / ld[k], a = (-p.h[k] - lo[k]) * inv, b = (p.h[k] - lo[k]) * inv;
      const mn = Math.min(a, b), mx = Math.max(a, b);
      if (mn > tn) { tn = mn; kn = k; } if (mx < tf) tf = mx;
    }
    if (tn > tf || tn < 1e-4) return null;
    const nl = [0, 0, 0]; nl[kn] = ld[kn] > 0 ? -1 : 1;
    const cara = (nl[kn] > 0 ? 'p' : 'n') + 'xyz'[kn];
    return [{ t: tn, n: aMundo(nl), cara, lp: [lo[0] + tn * ld[0], lo[1] + tn * ld[1], lo[2] + tn * ld[2]] }];
  }
  if (p.t === 'cil' || p.t === 'tubo') {
    // el tubo es un cilindro tumbado a lo largo de x: se cambian y por x
    const sw = p.t === 'tubo';
    const O = sw ? [o[1] - p.cy, o[0], o[2] - p.cz] : [o[0] - p.cx, o[1], o[2] - p.cz], Dd = sw ? [d[1], d[0], d[2]] : d;
    const [ya, yb] = sw ? [p.x0, p.x1] : [p.y0, p.y1], r = sw ? p.r : ((p.r1 ?? p.r) + p.r) / 2;
    const out = [];
    const A = Dd[0] * Dd[0] + Dd[2] * Dd[2], B = 2 * (O[0] * Dd[0] + O[2] * Dd[2]), C = O[0] * O[0] + O[2] * O[2] - r * r, disc = B * B - 4 * A * C;
    if (disc >= 0 && A > 1e-12) {
      const tt = (-B - Math.sqrt(disc)) / (2 * A), y = O[1] + tt * Dd[1];
      if (tt > 1e-4 && y >= ya && y <= yb) { const n = [(O[0] + tt * Dd[0]) / r, 0, (O[2] + tt * Dd[2]) / r]; out.push({ t: tt, n: sw ? [0, n[0], n[2]] : n }); }
    }
    for (const [yc, ny] of [[yb, 1], [ya, -1]]) {
      if (Math.abs(Dd[1]) < 1e-12 || Dd[1] * ny > 0) continue;
      const tt = (yc - O[1]) / Dd[1], x = O[0] + tt * Dd[0], z = O[2] + tt * Dd[2];
      if (tt > 1e-4 && x * x + z * z <= r * r) out.push({ t: tt, n: sw ? [ny, 0, 0] : [0, ny, 0] });
    }
    return out.sort((a, b) => a.t - b.t);
  }
  // prisma a lo largo de x: (u, v) = (z, y)
  const out = [];
  for (const [w, nw] of [[p.d0, -1], [p.d1, 1]]) {
    if (Math.abs(d[0]) < 1e-12 || d[0] * nw > 0) continue;
    const tt = (w - o[0]) / d[0];
    if (tt > 1e-4 && dentroPol(p, o[2] + tt * d[2], o[1] + tt * d[1])) out.push({ t: tt, n: [nw, 0, 0], tapaPrisma: true });
  }
  const du = d[2], dv = d[1];
  for (const Ld of p.lados) {
    if (Ld.n[0] * du + Ld.n[1] * dv >= 0) continue;
    const eu = Ld.b[0] - Ld.a[0], ev = Ld.b[1] - Ld.a[1], den = du * ev - dv * eu;
    if (Math.abs(den) < 1e-12) continue;
    const ou = Ld.a[0] - o[2], ov = Ld.a[1] - o[1];
    const tt = (ou * ev - ov * eu) / den, k = (ou * dv - ov * du) / den;
    if (tt <= 1e-4 || k < 0 || k > 1) continue;
    const w = o[0] + tt * d[0];
    if (w < p.d0 || w > p.d1) continue;
    out.push({ t: tt, n: [0, Ld.n[1], Ld.n[0]] });
  }
  return out.sort((a, b) => a.t - b.t);
}

/* ---------- textura aproximada (la misma idea que los lienzos de escena.js, en metros) ---------- */
function textura(m, P, n, lp) {
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]);
  const [u, v] = lp ? (Math.abs(n[1]) > 0.5 ? [lp[0], lp[2]] : [lp[0] + lp[2], lp[1]]) : ax > 0.5 ? [P[2], P[1]] : ay > 0.5 ? [P[0], P[2]] : [P[0], P[1]];
  const fr = q => q - Math.floor(q), h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  switch (m.textura) {
    case 'tablas': { const f = Math.floor(v / 0.19); return (fr(v / 0.19) < 0.05 || fr(u / 1.2 + h(f, 1)) < 0.012 ? 0.78 : 0.92 + 0.12 * h(f, Math.floor(u / 1.2 + h(f, 1)))); }
    case 'tablasV': return fr(u / 0.14) < 0.08 ? 0.7 : 0.9 + 0.15 * h(Math.floor(u / 0.14), 3);
    case 'pizarra': return fr(v / 0.165) < 0.12 ? 0.62 : fr(u / 0.4 + (Math.floor(v / 0.165) % 2) * 0.5) < 0.04 ? 0.7 : 0.9 + 0.15 * h(Math.floor(u / 0.4), Math.floor(v / 0.165));
    case 'sillar': return fr(v / 0.45) < 0.04 ? 0.8 : 0.95 + 0.05 * h(Math.floor(v / 0.45), 2);
    case 'libros': return fr(u / 0.04) < 0.15 ? 0.4 : fr(v / 0.38) < 0.12 ? 0.5 : 0.35 + 0.6 * h(Math.floor(u / 0.04), Math.floor(v / 0.38));
    case 'teja': return fr(u / 0.24) < 0.18 ? 0.72 : fr(v / 0.4) < 0.08 ? 0.8 : 0.95 + 0.1 * h(Math.floor(u / 0.24), Math.floor(v / 0.4));
    case 'piedra': case 'roca': { const f = Math.floor(v / 0.22); const k = Math.floor(u / 0.45 + h(f, 9) * 2); return fr(v / 0.22) < 0.1 || fr(u / 0.45 + h(f, 9) * 2) < 0.06 ? 0.62 : 0.78 + 0.4 * h(f, k); }
    case 'losas': { const k = Math.floor(u / 0.6), f = Math.floor(v / 0.5 + h(k, 2)); return fr(u / 0.6) < 0.03 || fr(v / 0.5 + h(k, 2)) < 0.03 ? 0.55 : 0.85 + 0.25 * h(k, f); }
    case 'baldosa': return fr(u / 0.33) < 0.04 || fr(v / 0.33) < 0.04 ? 0.7 : 0.95;
    case 'rayado': return fr((u + v) / 0.18) < 0.22 ? 0.72 : 1;
    case 'cuadros': return (fr(u / 0.45) < 0.1 || fr(v / 0.45) < 0.1) ? 0.8 : 1;
    default: return 1;
  }
}

/* ---------- una imagen ---------- */
export function pintar({ p = 1, ancho = 640, alto = 400, giroExtra = 0, fondo = '#f3eee4' }) {
  const E = etapa(p, D), V = D.vista;
  const retrato = alto > ancho;
  const giro = ((retrato && V.retrato ? V.retrato.giro : V.giro) + giroExtra) * Math.PI / 180;
  const B = cajaVista(p, D), cam = encuadre(B, E.elev * Math.PI / 180, giro, V.fov, ancho / alto);
  const FONDO = hex(fondo);
  // las piezas que se ven en esta etapa (las de una planta que la niebla ya tapa del todo, fuera) y las tapas
  const tapas = tapasEn(MODELO.piezas, E.corte, E.corteTejado).map(q => ({ t: 'caja', c: q.c, s: q.s, ry: q.ry || undefined, m: 'tapa', esTapa: true, sombra: false }));
  const piezas = preparar([...MODELO.piezas.filter(q => !(q.corte === 'tejado' && q.bb && q.bb[1] > E.corteTejado)), ...tapas]);

  function trazar(o, d, sombra) {
    let mejor = null;
    for (const q of piezas) {
      if (sombra && (q.sombra === false || MAT[q.m]?.opacidad)) continue;
    if (q.bb && q.bb[4] < E.hoja) continue;
      const bb = q.bb;
      // descarte rápido por la caja
      const hs = choques(q, o, d); if (!hs) continue;
      for (const h of hs) {
        if (mejor && h.t >= mejor.t) break;
        const y = o[1] + h.t * d[1];
        if (!q.esTapa && cortado(q, y, E.corte, E.corteTejado, E.hoja)) continue;
        mejor = { t: h.t, n: h.n, q, cara: h.cara, lp: h.lp }; break;
      }
    }
    return mejor;
  }
  function color(o, d, prof = 0) {
    const h = trazar(o, d, false);
    // la hoja de papel: un plano opaco del color de la página a la altura E.hoja (con la sombra de la casa)
    const tHoja = Math.abs(d[1]) > 1e-9 ? (E.hoja - o[1]) / d[1] : -1;
    if (tHoja > 1e-4 && (!h || tHoja < h.t)) {
      const P = [o[0] + tHoja * d[0], E.hoja + 1e-3, o[2] + tHoja * d[2]];
      const sombra = !!trazar(P, HACIA_SOL, true);
      return sombra ? FONDO.map(v => v * 0.78) : FONDO;
    }
    if (!h) return FONDO;
    const P = [o[0] + h.t * d[0], o[1] + h.t * d[1], o[2] + h.t * d[2]];
    let n = h.n; if (dot(n, d) > 0) n = n.map(v => -v);
    const q = h.q, mk = q.caras && h.cara ? (q.caras[h.cara] || q.m) : q.m, m = MAT[mk] || MAT.blanco;
    if (m.plano) return m.c;
    const ndl = Math.max(0, dot(n, HACIA_SOL));
    const enSombra = ndl > 0 ? !!trazar(P.map((v, i) => v + n[i] * 2e-3), HACIA_SOL, true) : true;
    const w = 0.5 + 0.5 * n[1], tx = textura(m, P, n, q.rx || q.ry ? h.lp : null);
    let col = m.c.map((a, i) => a * tx * ((CIELO[i] * w + SUELO[i] * (1 - w)) * LZ.intensidadCielo + (enSombra ? 0 : SOL[i] * LZ.intensidadSol * ndl)) / Math.PI);
    if (m.opacidad && prof < 3) { const det = color(P.map((v, i) => v + d[i] * 2e-3), d, prof + 1); col = col.map((c, i) => c * m.opacidad + det[i] * (1 - m.opacidad)); }
    return col;
  }

  const fw = norm([cam.mira[0] - cam.pos[0], cam.mira[1] - cam.pos[1], cam.mira[2] - cam.pos[2]]);
  const rt = norm(cruz(fw, [0, 1, 0])), up = cruz(rt, fw);
  const tv = Math.tan(V.fov * Math.PI / 360), th = tv * ancho / alto;
  const px = Buffer.alloc(ancho * alto * 3);
  for (let j = 0; j < alto; j++) for (let i = 0; i < ancho; i++) {
    const x = (2 * (i + 0.5) / ancho - 1) * th, y = (1 - 2 * (j + 0.5) / alto) * tv;
    const d = norm([fw[0] + x * rt[0] + y * up[0], fw[1] + x * rt[1] + y * up[1], fw[2] + x * rt[2] + y * up[2]]);
    const c = color(cam.pos, d);
    const k = (j * ancho + i) * 3;
    for (let q = 0; q < 3; q++) px[k + q] = Math.round(255 * Math.min(1, Math.max(0, srgb(c[q]))));
  }
  // los rótulos: un punto fucsia donde caería cada uno (si su planta se ve)
  const proy = P => {
    const rel = [P[0] - cam.pos[0], P[1] - cam.pos[1], P[2] - cam.pos[2]], f = dot(rel, fw);
    return [((dot(rel, rt) / f) / th + 1) / 2 * ancho, (1 - (dot(rel, up) / f) / tv) / 2 * alto];
  };
  const visibles = [];
  for (const e of MODELO.estancias) {
    if ((E.vis[e.planta] ?? 0) < 0.5) continue;
    const [sx, sy] = proy(e.ancla); visibles.push({ id: e.id, x: sx, y: sy });
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const X = Math.round(sx + dx), Y = Math.round(sy + dy);
      if (X < 0 || Y < 0 || X >= ancho || Y >= alto || dx * dx + dy * dy > 9) continue;
      const k = (Y * ancho + X) * 3; px[k] = 155; px[k + 1] = 59; px[k + 2] = 43;
    }
  }
  return { px, ancho, alto, cam, visibles };
}

// ---------- PNG sin dependencias ----------
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const trozo = (tipo, datos) => { const l = Buffer.alloc(4); l.writeUInt32BE(datos.length); const td = Buffer.concat([Buffer.from(tipo), datos]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
export function escribirPng(ruta, datos, W, Hh) {
  const filas = Buffer.alloc((W * 3 + 1) * Hh);
  for (let j = 0; j < Hh; j++) datos.copy(filas, j * (W * 3 + 1) + 1, j * W * 3, (j + 1) * W * 3);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(Hh, 4); ihdr[8] = 8; ihdr[9] = 2;
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr), trozo('IDAT', deflateSync(filas)), trozo('IEND', Buffer.alloc(0))]));
}

// ---------- línea de órdenes ----------
const esMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esMain) {
  const t0 = Date.now(), fondo = arg('fondo', '#f3eee4'), giroExtra = +arg('giro', 0);
  const hoja = arg('hoja');
  if (hoja) {
    // hoja de contactos: 7 etapas en apaisado (arriba) y las 4 paradas en vertical (abajo)
    const ps = [0, 0.5, 1, 1.5, 2, 2.5, 3], wA = 320, hA = 200, wV = 200, hV = 300, gap = 6;
    const W = Math.max(ps.length * (wA + gap), 4 * (wV + gap)), Hh = hA + gap + hV;
    const lienzo = Buffer.alloc(W * Hh * 3, 255);
    const pegar = (img, ox, oy) => { for (let j = 0; j < img.alto; j++) img.px.copy(lienzo, ((oy + j) * W + ox) * 3, j * img.ancho * 3, (j + 1) * img.ancho * 3); };
    ps.forEach((p, k) => pegar(pintar({ p, ancho: wA, alto: hA, fondo, giroExtra }), k * (wA + gap), 0));
    [0, 1, 2, 3].forEach((p, k) => pegar(pintar({ p, ancho: wV, alto: hV, fondo, giroExtra }), k * (wV + gap), hA + gap));
    escribirPng(resolve(hoja), lienzo, W, Hh);
    console.log(`${hoja} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  } else {
    const p = +arg('p', 2), ancho = +arg('ancho', 640), alto = +arg('alto', 400);
    const salida = resolve(arg('salida', `previa-p${p}.png`));
    const r = pintar({ p, ancho, alto, fondo, giroExtra });
    escribirPng(salida, r.px, ancho, alto);
    console.log(`${salida} · p=${p} · ${MODELO.piezas.length} piezas · ${((Date.now() - t0) / 1000).toFixed(1)} s · rótulos: ${r.visibles.map(v => `${v.id}@${v.x.toFixed(0)},${v.y.toFixed(0)}`).join(' ')}`);
  }
}
