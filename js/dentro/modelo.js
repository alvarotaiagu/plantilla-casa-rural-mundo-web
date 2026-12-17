/* ------------------------------------------------------------------
   Casa da Corga · «La casa por dentro» · MODELO (puro: sin DOM ni Three.js)
   De data/dentro.json (el reparto) y de js/mundo/casa-modelo.js (las medidas y los huecos de la casa del mundo) a
   una lista de piezas sencillas, en las MISMAS coordenadas que el mundo: metros, origen en el centro del solar a la
   cota del patio, x al este, y arriba, z al sur.
     caja   { t:'caja', c:[x,y,z], s:[ancho,alto,fondo], rx?, ry?, m, caras? }   (rx: inclinación de los faldones y
            las zancas; ry: giro de los muebles; nunca las dos. caras: material por cara en ejes LOCALES px nx py ny pz nz)
     prisma { t:'prisma', d0, d1, pol:[[z,y]…], huecos?, m, mc? }   (extruido a lo largo de x, de x=d0 a x=d1)
     cil    { t:'cil', cx, cz, y0, y1, r, r1? }      (vertical; r1 = radio de arriba)
   Cada pieza dice si la corta la hoja de arriba (`corte`: 'casa' | 'tejado' | null), si al cortarla sale su tapa
   en tinta (`tapa`), en qué planta está (`planta`: 'baja' | 'alta' | 'faiado' | 'tejado') y de qué estancia es
   (`est`). Lo usan js/dentro/escena.js (Three) y scripts/dentro-previa.mjs / dentro-prueba.mjs (Node, sin WebGL):
   las comprobaciones miran la misma casa que se pinta.
   ------------------------------------------------------------------ */
import { MEDIDAS, HUECOS } from '../mundo/casa-modelo.js?v=dentro1';   // con versión: que nadie se quede con el de antes de HUECOS en la caché

const R = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const suave = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const T30 = Math.tan(Math.PI / 6);

/** medidas derivadas de la casa del mundo */
export function geometria(D) {
  const M = MEDIDAS, T = M.muro;
  const techo = z => M.cumbre - Math.abs(z - M.cumbreZ) * T30;      // cara de abajo del tejado
  const Y = { baja: D.plantas.baja.y, alta: D.plantas.alta.y, faiado: D.plantas.faiado.y };
  return {
    M, T, Y, techo,
    dentro: { x0: M.x0 + T, x1: M.x1 - T, z0: M.zN + T, z1: M.zS - T },
    topeTejado: M.cumbre + 0.35,
    topeChimenea: D.chimenea.tope + 0.25,
  };
}

/** tramos macizos de una pared de a a b con huecos [{desde, hasta, y0, y1}] (y de 0 a alto) */
export function tramos(a, b, alto, huecos) {
  const out = []; let u = a;
  for (const h of [...huecos].sort((p, q) => p.desde - q.desde)) {
    if (h.hasta <= a || h.desde >= b) continue;
    const d = Math.max(a, h.desde), e = Math.min(b, h.hasta);
    if (d > u) out.push([u, d, 0, alto]);
    if (h.y0 > 0) out.push([Math.max(u, d), e, 0, Math.min(alto, h.y0)]);
    if (h.y1 < alto) out.push([Math.max(u, d), e, Math.max(0, h.y1), alto]);
    u = Math.max(u, e);
  }
  if (b > u) out.push([u, b, 0, alto]);
  return out.filter(([u0, u1, y0, y1]) => u1 - u0 > 1e-3 && y1 - y0 > 1e-3);
}

/* ================================================================== */
export function construir(D) {
  const G = geometria(D), { M, T, Y, techo } = G, I = G.dentro;
  const TB = D.medidas.tabique, FJ = D.medidas.forjado;
  const piezas = [];
  const pon = p => { piezas.push(p); return p; };
  const base = { corte: 'casa', tapa: true, planta: 'baja' };
  /** caja por sus límites (sin giro) */
  const caja = (m, x0, x1, y0, y1, z0, z1, o = {}) => {
    const a = Math.min(x0, x1), b = Math.max(x0, x1), c = Math.min(y0, y1), d = Math.max(y0, y1), e = Math.min(z0, z1), f = Math.max(z0, z1);
    if (b - a < 1e-3 || d - c < 1e-3 || f - e < 1e-3) return null;
    return pon({ t: 'caja', c: [(a + b) / 2, (c + d) / 2, (e + f) / 2], s: [b - a, d - c, f - e], m, ...base, ...o });
  };
  const prisma = (m, d0, d1, pol, o = {}) => pon({ t: 'prisma', m, d0, d1, pol, ...base, ...o });
  const cil = (m, cx, cz, y0, y1, r, o = {}) => pon({ t: 'cil', m, cx, cz, y0, y1, r, ...base, tapa: false, ...o });
  const plantaDe = y => (y >= Y.faiado - 0.01 ? 'faiado' : y >= Y.alta - 0.21 ? 'alta' : 'baja');
  const rects = e => e.rects || [e.rect];

  /* ---------- suelos: uno por estancia (se resaltan y se tocan), los pasos y lo que no tiene ficha ---------- */
  const suelo = (est, m, planta, [x0, z0, x1, z1], o = {}) => caja(m, x0, x1, Y[planta] - 0.04, Y[planta], z0, z1, { planta, est, suelo: true, tapa: false, sombra: false, ...o });
  for (const e of D.estancias) for (const r of rects(e)) suelo(e.id, e.suelo, e.planta, r);
  for (const z of D.pasos || []) for (const r of rects(z)) suelo(null, z.suelo, z.planta, r);
  for (const s of D.sinFicha || []) for (const r of rects(s)) suelo(null, 'rayado', s.planta, r, { sinFicha: true });

  /* ---------- losa y forjados (con el hueco de cada escalera) ---------- */
  caja('forjado', M.x0, M.x1, -0.35, -0.04, M.zN, M.zS, { corte: null, tapa: false, sombra: false });
  for (const pl of ['alta', 'faiado']) {
    const y1 = Y[pl] - 0.04, y0 = Y[pl] - FJ;
    const E = D.escaleras.find(s => s.llega === pl);
    const hx0 = E.x0, hx1 = E.x1, hz0 = Math.min(E.zPie, E.zCabeza), hz1 = Math.max(E.zPie, E.zCabeza);
    const o = { planta: pl, tapa: false };
    // sin tapa: cuando la hoja pasa por el forjado, la planta de abajo aparece por debajo
    caja('forjado', I.x0, hx0, y0, y1, I.z0, I.z1, o);
    caja('forjado', hx1, I.x1, y0, y1, I.z0, I.z1, o);
    caja('forjado', hx0, hx1, y0, y1, I.z0, hz0, o);
    caja('forjado', hx0, hx1, y0, y1, hz1, I.z1, o);
  }

  /* ---------- muros de fuera, con los huecos de la casa del mundo ---------- */
  // cada cara: de u (metros desde su esquina, como en casa-modelo.js) a una caja del mundo
  const CARAS = {
    S: { caja: (u0, u1, y0, y1, o) => caja('piedra', M.x0 + u0, M.x0 + u1, y0, y1, M.zS - T, M.zS, o), fuera: 'pz', dentro: 'nz', L: M.x1 - M.x0 },
    N: { caja: (u0, u1, y0, y1, o) => caja('piedra', M.x1 - u1, M.x1 - u0, y0, y1, M.zN, M.zN + T, o), fuera: 'nz', dentro: 'pz', L: M.x1 - M.x0 },
    E: { caja: (u0, u1, y0, y1, o) => caja('piedra', M.x1 - T, M.x1, y0, y1, M.zS - u1, M.zS - u0, o), fuera: 'px', dentro: 'nx', L: M.zS - M.zN },
    O: { caja: (u0, u1, y0, y1, o) => caja('piedra', M.x0, M.x0 + T, y0, y1, M.zN + u0, M.zN + u1, o), fuera: 'nx', dentro: 'px', L: M.zS - M.zN },
  };
  /** el hueco con su marco de granito: lo que se quita del muro */
  const conMarco = h => ({ desde: h.u0 - 0.2, hasta: h.u1 + 0.2, y0: h.tipo === 'puerta' ? 0 : h.tipo === 'balcon' ? h.y0 - 0.05 : h.y0 - 0.15, y1: h.y1 + 0.25 });
  const BANDAS = [[0, Y.alta, 'baja'], [Y.alta, M.alero, 'alta']];
  for (const [id, C] of Object.entries(CARAS)) {
    // las caras largas (S, N) van de esquina a esquina; las cortas (E, O), entre ellas
    const [ua, ub] = id === 'S' || id === 'N' ? [0, C.L] : [T, C.L - T];
    const huecos = HUECOS[id].filter(h => h.y1 <= M.alero);
    // cortes de la cara de dentro (piedra vista donde lo dice el reparto)
    const vista = (D.piedraVista || []).filter(v => v.cara === id);
    for (const [b0, b1, pl] of BANDAS) {
      const hs = huecos.map(conMarco).map(h => ({ ...h, y0: h.y0 - b0, y1: h.y1 - b0 }));
      const cortes = [ua, ub, ...vista.filter(v => v.planta === pl).flatMap(v => [v.desde, v.hasta])].filter(u => u >= ua && u <= ub).sort((a, b) => a - b);
      for (let i = 0; i < cortes.length - 1; i++) {
        const a = cortes[i], b = cortes[i + 1];
        if (b - a < 1e-3) continue;
        const piedra = vista.some(v => v.planta === pl && v.desde <= a + 1e-3 && v.hasta >= b - 1e-3);
        for (const [u0, u1, y0, y1] of tramos(a, b, b1 - b0, hs)) C.caja(u0, u1, b0 + y0, b0 + y1, { planta: pl, caras: { [C.fuera]: 'piedra', [C.dentro]: piedra ? 'piedraDentro' : 'yeso' } });
      }
    }
    // marcos de granito, carpintería y vidrio
    for (const h of huecos) {
      const E = conMarco(h), pl = plantaDe(h.y0 + 0.01), o = { planta: pl, caras: null };
      const gr = (u0, u1, y0, y1) => C.caja(u0, u1, y0, y1, { ...o, m: 'granito' });
      gr(E.desde, h.u0, E.y0, h.y1); gr(h.u1, E.hasta, E.y0, h.y1); gr(E.desde, E.hasta, h.y1, E.y1);
      if (E.y0 < h.y0 - 1e-3) gr(E.desde, E.hasta, E.y0, h.y0);
      carpinteria(id, h, pl);
    }
  }
  /** puerta o ventana en el hueco, a 30 cm de la cara de fuera (como en el mundo) */
  function carpinteria(id, h, pl) {
    const hondo = 0.3, g = 0.06, fr = 0.06;
    // a coordenadas del mundo: u a lo largo de la cara, w hacia dentro desde la cara de fuera
    const box = (m, u0, u1, y0, y1, w0, w1, o = {}) => {
      if (id === 'S') return caja(m, M.x0 + u0, M.x0 + u1, y0, y1, M.zS - w1, M.zS - w0, { planta: pl, ...o });
      if (id === 'N') return caja(m, M.x1 - u1, M.x1 - u0, y0, y1, M.zN + w0, M.zN + w1, { planta: pl, ...o });
      if (id === 'E') return caja(m, M.x1 - w1, M.x1 - w0, y0, y1, M.zS - u1, M.zS - u0, { planta: pl, ...o });
      return caja(m, M.x0 + w0, M.x0 + w1, y0, y1, M.zN + u0, M.zN + u1, { planta: pl, ...o });
    };
    if (h.tipo === 'puerta') { box('maderaOscura', h.u0, h.u1, h.y0, h.y1, hondo - 0.04, hondo + 0.04); return; }
    const w0 = hondo - g / 2, w1 = hondo + g / 2;
    box('marco', h.u0, h.u1, h.y1 - fr, h.y1, w0, w1);
    box('marco', h.u0, h.u1, h.y0, h.y0 + fr, w0, w1);
    box('marco', h.u0, h.u0 + fr, h.y0, h.y1, w0, w1);
    box('marco', h.u1 - fr, h.u1, h.y0, h.y1, w0, w1);
    box('marco', (h.u0 + h.u1) / 2 - 0.025, (h.u0 + h.u1) / 2 + 0.025, h.y0, h.y1, w0, w1);
    box('marco', h.u0, h.u1, h.y0 + (h.y1 - h.y0) * (h.tipo === 'balcon' ? 0.62 : 0.5) - 0.025, h.y0 + (h.y1 - h.y0) * (h.tipo === 'balcon' ? 0.62 : 0.5) + 0.025, w0, w1);
    box('vidrio', h.u0 + fr, h.u1 - fr, h.y0 + fr, h.y1 - fr, hondo - 0.006, hondo + 0.006, { sombra: false, tapa: false });
  }

  /* ---------- los gabletes (de piedra, sobre los muros E y O) y el relleno bajo el alero ---------- */
  const polGablete = [[M.zN, M.alero], [M.zS, M.alero], [M.cumbreZ, M.cumbre]];
  for (const id of ['E', 'O']) {
    const [d0, d1] = id === 'E' ? [M.x1 - T, M.x1] : [M.x0, M.x0 + T];
    const huecos = HUECOS[id].filter(h => h.y0 >= M.alero).map(h => {
      const z = id === 'E' ? [M.zS - h.u1, M.zS - h.u0] : [M.zN + h.u0, M.zN + h.u1];
      return { z, h };
    });
    prisma('piedra', d0, d1, polGablete, { planta: 'faiado', mc: 'piedra', huecos: huecos.map(({ z, h }) => [[z[0], h.y0], [z[1], h.y0], [z[1], h.y1], [z[0], h.y1]]) });
    // la piedra vista por dentro (un forro fino) y el ventanuco
    const f = 0.015, [e0, e1] = id === 'E' ? [d0 - f, d0] : [d1, d1 + f];
    prisma('piedraDentro', e0, e1, polGablete, { planta: 'faiado', mc: 'piedraDentro', tapa: false, huecos: huecos.map(({ z, h }) => [[z[0], h.y0], [z[1], h.y0], [z[1], h.y1], [z[0], h.y1]]) });
    for (const { z, h } of huecos) {
      const xm = (d0 + d1) / 2, o = { planta: 'faiado' };
      caja('vidrio', xm - 0.006, xm + 0.006, h.y0, h.y1, z[0], z[1], { ...o, sombra: false, tapa: false });
      caja('marco', xm - 0.03, xm + 0.03, h.y0, h.y0 + 0.05, z[0], z[1], o);
      caja('marco', xm - 0.03, xm + 0.03, h.y1 - 0.05, h.y1, z[0], z[1], o);
    }
  }
  // entre la cabeza de los muros largos y el tejado queda una cuña: se rellena (si no, se ve el cielo desde el faiado)
  for (const [za, zb] of [[M.zS - T, M.zS], [M.zN + T, M.zN]]) {
    prisma('piedra', I.x0, I.x1, [[za, M.alero], [zb, M.alero], [za, techo(za)]], { planta: 'faiado', mc: 'yeso' });
  }

  /* ---------- tejado de pizarra a dos aguas, con su tablazón por dentro ---------- */
  const tj = D.medidas.tejado, X0 = M.x0 - M.vuelo, X1 = M.x1 + M.vuelo;
  for (const [za, zb] of [[M.cumbreZ, M.aleroSur], [M.cumbreZ, M.aleroNorte]]) {
    const ya = techo(za), yb = techo(zb), dz = zb - za, dy = yb - ya, largo = Math.hypot(dz, dy);
    // rx gira el eje z local hasta la pendiente sin dar la vuelta a la caja: su cara +y (la pizarra) queda arriba
    const rx = -Math.atan2(dy, Math.abs(dz)) * Math.sign(dz);
    const c = [(X0 + X1) / 2, (ya + yb) / 2 + Math.cos(rx) * tj / 2, (za + zb) / 2 + Math.sin(rx) * tj / 2];
    pon({ t: 'caja', c, s: [X1 - X0, tj, largo], rx, m: 'pizarra', caras: { py: 'pizarra', ny: 'maderaTecho', px: 'madera', nx: 'madera', pz: 'madera', nz: 'madera' }, corte: 'tejado', tapa: true, planta: 'tejado' });
  }
  caja('cumbrera', X0 - 0.05, X1 + 0.05, M.cumbre + tj / Math.cos(Math.PI / 6) - 0.06, M.cumbre + tj / Math.cos(Math.PI / 6) + 0.1, M.cumbreZ - 0.22, M.cumbreZ + 0.22, { corte: 'tejado', planta: 'tejado' });

  /* ---------- la lareira (bajo la chimenea del mundo), el tiro por el faiado y la chimenea ---------- */
  {
    const L = D.chimenea, [cx, cz] = L.en, ya = Y.alta, o = { est: L.est, planta: 'alta' };
    const h = L.lareira / 2;
    caja('granito', cx - h, cx + h, ya, ya + 0.32, cz - h, cz + h, o);                       // el lar, de granito
    caja('brasa', cx - 0.32, cx + 0.32, ya + 0.32, ya + 0.36, cz - 0.32, cz + 0.32, { ...o, tapa: false });
    for (const [dx, dz, ry] of [[-0.1, 0.05, 0.3], [0.08, -0.06, -0.5], [0, 0.12, 1.2]]) pon({ t: 'caja', c: [cx + dx, ya + 0.42, cz + dz], s: [0.5, 0.09, 0.09], ry, m: 'lena', ...base, ...o, tapa: false });
    cil('yeso', cx, cz, ya + 1.75, Y.faiado - FJ, h * 0.95, { ...o, r1: 0.32, tapa: false });     // la campana
    caja('piedraDentro', cx - 0.3, cx + 0.3, Y.faiado - FJ, techo(cz) - 0.05, cz - 0.3, cz + 0.3, { planta: 'faiado' });   // el tiro, por el faiado
    const yb = techo(cz) - 0.4, s = 0.46;
    caja('piedra', cx - s, cx + s, yb, L.tope, cz - s, cz + s, { corte: 'tejado', planta: 'tejado' });
    caja('pizarra', cx - 0.58, cx + 0.58, L.tope, L.tope + 0.07, cz - 0.58, cz + 0.58, { corte: 'tejado', planta: 'tejado' });
    // la leña cortada, junto al lar
    const [lx, lz] = L.lena;
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3 - (i > 1 ? 1 : 0); k++) cil('lena', lx - 0.3 + k * 0.2 + (i % 2) * 0.1, lz, ya + 0.08 * i, ya + 0.08 * i + 0.075, 0.045, o);
  }

  /* ---------- el corredor de madera al sur (el mismo del mundo) ---------- */
  {
    const C = D.corredor, o = { planta: 'alta' }, y = Y.alta;
    caja('tarimaCorredor', C.x0, C.x1, y - 0.06, y + 0.06, M.zS, C.z1, { ...o, tapa: true });
    for (const x of C.vigas) caja('maderaOscura', x - 0.08, x + 0.08, y - 0.22, y - 0.06, M.zS - 0.1, C.z1 + 0.1, { ...o, tapa: false });
    const zp = C.z1 - 0.07;
    for (const x of C.postes) caja('madera', x - 0.07, x + 0.07, y + 0.06, techo(zp) - 0.02, zp - 0.07, zp + 0.07, o);
    for (const yy of [0.18, 0.96]) caja('madera', C.x0, C.x1, y + yy - 0.035, y + yy + 0.035, zp - 0.045, zp + 0.045, { ...o, tapa: false });
    for (let x = C.x0 + 0.1; x <= C.x1 - 0.1; x += 0.15) caja('madera', x - 0.017, x + 0.017, y + 0.21, y + 0.93, zp - 0.017, zp + 0.017, { ...o, tapa: false, sombra: false });
  }

  /* ---------- tabiques ---------- */
  for (const tq of D.tabiques) {
    const pl = tq.planta, y0 = Y[pl], alto = pl === 'baja' ? Y.alta - FJ : pl === 'alta' ? Y.faiado - FJ - y0 : null;
    const o = { planta: pl };
    if (pl === 'faiado') {
      // de lado a lado del faiado, con la forma del tejado y su puerta (a lo largo de z, en x = en)
      const pol = [[I.z0, y0], [I.z1, y0], [I.z1, techo(I.z1) - 0.002], [M.cumbreZ, techo(M.cumbreZ) - 0.002], [I.z0, techo(I.z0) - 0.002]];
      const huecos = (tq.puertas || []).map(([a, b]) => [[a, y0], [b, y0], [b, y0 + 1.9], [a, y0 + 1.9]]);
      prisma('yeso', tq.en - TB / 2, tq.en + TB / 2, pol, { ...o, mc: 'yeso', huecos });
      for (const [a, b] of tq.puertas || []) {
        caja('marco', tq.en - TB / 2 - 0.01, tq.en + TB / 2 + 0.01, y0, y0 + 1.9, a, a + 0.05, o);
        caja('marco', tq.en - TB / 2 - 0.01, tq.en + TB / 2 + 0.01, y0, y0 + 1.9, b - 0.05, b, o);
      }
      continue;
    }
    // eje 'x': el tabique está en x = en y corre a lo largo de z; eje 'z': en z = en, a lo largo de x
    const pared = (u0, u1, a, b, m, g = TB) => (tq.eje === 'x'
      ? caja(m, tq.en - g / 2, tq.en + g / 2, y0 + a, y0 + b, u0, u1, o)
      : caja(m, u0, u1, y0 + a, y0 + b, tq.en - g / 2, tq.en + g / 2, o));
    const huecos = (tq.puertas || []).map(([a, b]) => ({ desde: a, hasta: b, y0: 0, y1: 2.05 }));
    for (const [u0, u1, a, b] of tramos(tq.desde, tq.hasta, alto, huecos)) pared(u0, u1, a, b, 'yeso');
    for (const h of huecos) {
      pared(h.desde - 0.05, h.desde, 0, h.y1, 'marco', TB + 0.02);
      pared(h.hasta, h.hasta + 0.05, 0, h.y1, 'marco', TB + 0.02);
      pared(h.desde - 0.05, h.hasta + 0.05, h.y1, h.y1 + 0.06, 'marco', TB + 0.02);
    }
  }

  /* ---------- escaleras: la de piedra y madera de abajo y la de molinero del salón al faiado ---------- */
  for (const E of D.escaleras) {
    const yA = Y[E.sale], yB = Y[E.llega], n = E.peldanos, sg = Math.sign(E.zCabeza - E.zPie);
    // la maciza no la corta la hoja de arriba: cortada sería un bloque de tinta; entera se lee la escalera
    const paso = Math.abs(E.zCabeza - E.zPie) / n, sube = (yB - yA) / n, o = { est: E.est || null, planta: E.sale, ...(E.maciza ? { corte: null } : {}) };
    for (let i = 0; i < n; i++) {
      const za = E.zPie + sg * paso * i, zb = za + sg * paso, top = yA + sube * (i + 1);
      if (E.maciza) caja(E.m, E.x0, E.x1, yA, top, za, zb, o);                         // escalera maciza: cada peldaño hasta el suelo
      else caja(E.m, E.x0 + 0.06, E.x1 - 0.06, top - 0.05, top, za - sg * 0.03, zb, o);  // de molinero: huellas sueltas
    }
    if (!E.maciza) {
      // las dos zancas, inclinadas (rx: el eje z local sigue la pendiente)
      const L = Math.hypot(E.zCabeza - E.zPie, yB - yA), rx = -Math.atan2(yB - yA, Math.abs(E.zCabeza - E.zPie)) * sg;
      for (const x of [E.x0 + 0.03, E.x1 - 0.03]) pon({ t: 'caja', c: [x, (yA + yB) / 2 - 0.08, (E.zPie + E.zCabeza) / 2], s: [0.05, 0.26, L], rx, m: 'madera', ...base, ...o });
    }
    // la barandilla alrededor del hueco, arriba: por los lados abiertos
    const ob = { planta: E.llega, est: null }, yr = yB + 0.95;
    for (const b of E.barandilla) {
      const [x0, z0, x1, z1] = b;
      caja('madera', x0 - 0.03, x1 + 0.03, yr, yr + 0.05, z0 - 0.03, z1 + 0.03, { ...ob, tapa: false });
      const largo = Math.hypot(x1 - x0, z1 - z0), k = Math.max(1, Math.round(largo / 0.14));
      for (let i = 0; i <= k; i++) cil('madera', x0 + (x1 - x0) * i / k, z0 + (z1 - z0) * i / k, yB, yr, i === 0 || i === k ? 0.035 : 0.016, ob);
    }
  }

  /* ---------- los muebles ---------- */
  const enGiro = (o, planta, est, y) => {
    const g = (o.giro || 0) * R, cx = o.en[0], cz = o.en[1], c = Math.cos(g), s = Math.sin(g);
    const at = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    const comun = { ...base, planta, est };
    return {
      caja(m, lx, ly, lz, w, h, d, extra = {}) { const [x, z] = at(lx, lz); return pon({ t: 'caja', c: [x, y + ly, z], s: [w, h, d], ry: g || undefined, m, ...comun, ...extra }); },
      cil(m, lx, lz, y0, y1, r, extra = {}) { const [x, z] = at(lx, lz); return pon({ t: 'cil', cx: x, cz: z, y0: y + y0, y1: y + y1, r, m, ...comun, tapa: false, ...extra }); },
    };
  };
  for (const o of D.muebles) {
    const f = MUEBLE[o.tipo];
    if (!f) continue;
    const planta = o.planta, est = o.est !== undefined ? o.est : estanciaEn(D, planta, o.en[0], o.en[1]);
    f(enGiro(o, planta, est, Y[planta]), o);
  }

  const estancias = D.estancias.map(e => {
    const r0 = rects(e)[0], en = e.rotuloEn || [(r0[0] + r0[2]) / 2, (r0[1] + r0[3]) / 2];
    return { ...e, ancla: [en[0], Y[e.planta] + (e.planta === 'faiado' ? 0.8 : 1.0), en[1]] };
  });
  return { piezas, estancias, G };
}

/* ---------- los muebles (en ejes locales: la espalda hacia −z; giro en grados, positivo hacia el oeste) ---------- */
export const MUEBLE = {
  mesaLarga(P, o) {
    const A = o.ancho, Lg = o.largo;
    P.caja('madera', 0, 0.74, 0, A, 0.05, Lg);
    for (const lx of [-A / 2 + 0.07, A / 2 - 0.07]) for (const lz of [-Lg / 2 + 0.07, Lg / 2 - 0.07]) P.caja('madera', lx, 0.36, lz, 0.08, 0.72, 0.08);
    P.caja('lino', 0, 0.772, 0, 0.36, 0.008, Lg - 0.3);                     // el camino de lino
  },
  silla(P) {
    P.caja('madera', 0, 0.45, 0, 0.42, 0.04, 0.42);
    for (const lx of [-0.18, 0.18]) { P.caja('madera', lx, 0.22, 0.18, 0.035, 0.44, 0.035); P.caja('madera', lx, 0.5, -0.19, 0.04, 1.0, 0.04); }
    for (const ly of [0.72, 0.86]) P.caja('madera', 0, ly, -0.19, 0.4, 0.05, 0.025);
  },
  banco(P, o) {
    P.caja('madera', 0, 0.44, 0, o.largo, 0.05, 0.36);
    for (const lx of [-o.largo / 2 + 0.12, o.largo / 2 - 0.12]) P.caja('madera', lx, 0.21, 0, 0.06, 0.42, 0.3);
  },
  sofa(P, o) {
    const Lg = o.largo;
    P.caja('sofa', 0, 0.22, 0.03, Lg, 0.3, 0.82);
    P.caja('sofa', 0, 0.58, -0.32, Lg, 0.46, 0.2);
    P.caja('sofa', -Lg / 2 + 0.09, 0.45, 0.03, 0.18, 0.24, 0.82);
    P.caja('sofa', Lg / 2 - 0.09, 0.45, 0.03, 0.18, 0.24, 0.82);
    P.caja('lana', -Lg / 2 + 0.45, 0.6, -0.15, 0.42, 0.32, 0.12);
    P.caja('acento', Lg / 2 - 0.45, 0.6, -0.15, 0.42, 0.32, 0.12);
  },
  butaca(P) {
    P.caja('madera', 0, 0.3, 0, 0.66, 0.05, 0.72);
    P.caja('lana', 0, 0.37, 0.03, 0.58, 0.1, 0.64);
    P.caja('lana', 0, 0.72, -0.3, 0.58, 0.62, 0.12);
    for (const lx of [-0.31, 0.31]) P.caja('madera', lx, 0.27, 0, 0.05, 0.54, 0.72);
  },
  estanteria(P, o) {
    const Lg = o.largo, H = o.alto;
    P.caja('madera', 0, H / 2, 0, Lg, H, 0.32, { caras: { pz: 'libros', px: 'madera', nx: 'madera', py: 'madera', ny: 'madera', nz: 'madera' } });
  },
  lamparaPie(P) {
    P.cil('metal', 0, 0, 0, 0.03, 0.15);
    P.cil('metal', 0, 0, 0, 1.4, 0.012);
    P.cil('pantalla', 0, 0, 1.3, 1.62, 0.2, { r1: 0.15 });
  },
  cama(P, o) {
    const A = o.ancho || 1.5;
    P.caja('madera', 0, 0.2, 0.02, A + 0.06, 0.2, 2.04);
    P.caja('sabana', 0, 0.42, 0.02, A, 0.22, 1.98);
    P.caja(o.colcha || 'colcha', 0, 0.54, 0.4, A + 0.08, 0.04, 1.1);
    for (const lx of [-A / 4, A / 4]) P.caja('sabana', lx, 0.6, -0.74, A / 2 - 0.1, 0.13, 0.34);
    P.caja('madera', 0, 0.55, -1.0, A + 0.08, 1.1, 0.06);                    // el cabecero de madera
  },
  camaSola(P, o) {
    P.caja('madera', 0, 0.2, 0, 0.96, 0.18, 2.0);
    P.caja(o.colcha || 'colchaCuadros', 0, 0.38, 0.02, 0.92, 0.2, 1.94);
    P.caja('sabana', 0, 0.53, -0.74, 0.66, 0.12, 0.34);
    P.caja('madera', 0, 0.45, -1.0, 0.98, 0.9, 0.05);
  },
  mesilla(P) { P.caja('madera', 0, 0.28, 0, 0.44, 0.56, 0.38); P.cil('pantalla', 0, 0, 0.56, 0.78, 0.09, { r1: 0.07 }); },
  armario(P, o) { const Lg = o.largo || 1.6; P.caja('maderaOscura', 0, 1.05, 0, Lg, 2.1, 0.6); P.caja('marco', 0, 1.05, 0.301, 0.02, 2.0, 0.01); },
  mesaEscribir(P) {
    P.caja('madera', 0, 0.74, 0, 1.1, 0.04, 0.55);
    for (const lx of [-0.5, 0.5]) P.caja('madera', lx, 0.36, 0, 0.05, 0.72, 0.5);
    P.cil('pantalla', 0.38, -0.12, 0.76, 1.1, 0.1, { r1: 0.07 });
  },
  encimera(P, o) {
    P.caja('blanco', 0, 0.43, 0, o.largo, 0.8, 0.6);
    P.caja('madera', 0, 0.86, 0.01, o.largo, 0.05, 0.64);                     // la encimera de madera
    P.caja('madera', 0, 1.75, -0.2, o.largo, 0.04, 0.25);                     // el estante de los tarros
    if (o.horno != null) { P.caja('negro', o.horno, 0.45, 0.301, 0.56, 0.42, 0.01); P.caja('negro', o.horno, 0.89, 0, 0.6, 0.012, 0.56); }
    if (o.fregadero != null) { P.caja('metal', o.fregadero, 0.89, 0.03, 0.55, 0.008, 0.42); P.cil('metal', o.fregadero, -0.22, 0.88, 1.15, 0.012); }
    for (let lx = -o.largo / 2 + 0.3; lx < o.largo / 2; lx += 0.6) P.caja('marco', lx, 0.7, 0.302, 0.14, 0.012, 0.008);
  },
  nevera(P) { P.caja('blanco', 0, 0.9, 0, 0.6, 1.8, 0.62); P.caja('metal', -0.24, 1.1, 0.315, 0.02, 0.35, 0.02); },
  inodoro(P) { P.cil('blanco', 0, 0.12, 0, 0.42, 0.18); P.caja('blanco', 0, 0.6, -0.2, 0.38, 0.34, 0.16); },
  lavabo(P) { P.caja('madera', 0, 0.42, 0, 0.7, 0.84, 0.45); P.caja('blanco', 0, 0.86, 0.01, 0.72, 0.04, 0.47); P.caja('vidrio', 0, 1.5, -0.21, 0.6, 0.7, 0.01, { sombra: false, tapa: false }); },
  lavaboPie(P) { P.cil('blanco', 0, 0, 0, 0.8, 0.09); P.caja('blanco', 0, 0.83, 0.03, 0.52, 0.12, 0.42); P.caja('vidrio', 0, 1.45, -0.2, 0.46, 0.5, 0.01, { sombra: false, tapa: false }); },
  ducha(P, o) {
    const l = o.lado || 0.9;
    P.caja('blanco', 0, 0.03, 0, l, 0.06, l);
    P.caja('vidrio', 0, 1.0, l / 2, l, 1.9, 0.012, { sombra: false });
    P.caja('azulejo', 0, 1.0, -l / 2 + 0.006, l, 1.9, 0.012);
  },
  banera(P) {
    // la bañera de patas, a lo largo de z
    P.caja('blanco', 0, 0.38, 0, 0.76, 0.44, 1.65);
    P.caja('agua', 0, 0.55, 0, 0.62, 0.02, 1.48, { tapa: false });
    for (const lx of [-0.28, 0.28]) for (const lz of [-0.68, 0.68]) P.cil('metal', lx, lz, 0, 0.16, 0.04);
  },
  alfombra(P, o) { P.caja('lana', 0, 0.006, 0, o.ancho || 1.4, 0.012, o.largo || 2.0, { tapa: false, sombra: false }); },
  felpudo(P) { P.caja('negro', 0, 0.006, 0, 0.9, 0.012, 0.6, { tapa: false, sombra: false }); },
  perchero(P) {
    P.caja('madera', 0, 1.6, 0, 1.0, 0.1, 0.04);
    for (const lx of [-0.35, 0, 0.35]) P.caja('maderaOscura', lx, 1.5, 0.06, 0.04, 0.04, 0.12);
    P.caja('madera', 0, 0.45, 0.05, 1.0, 0.04, 0.36);                        // el banco de descalzarse
    for (const lx of [-0.46, 0.46]) P.caja('madera', lx, 0.22, 0.05, 0.04, 0.44, 0.34);
  },
};

/* ================================================================== */
/** la coreografía: p de 0 (por fuera) a 1 (faiado) a 2 (planta alta) a 3 (planta baja).
    La hoja (el papel de la página, en 3D) sube y la casa se hunde en ella hasta el suelo del faiado; luego la hoja baja
    planta a planta. Por arriba, otra hoja corta la casa a 1,3 m de cada suelo: los cortes salen en tinta, como en un
    plano. */
export function etapa(p, D) {
  const G = geometria(D), { Y } = G, M = D.medidas;
  const q = clamp(p, 0, 3), k = Math.min(2, Math.floor(q)), f = q - k;
  const cortes = [G.topeChimenea + 0.4, Y.faiado + M.corte, Y.alta + M.corte, Y.baja + M.corte];
  const corte = lerp(cortes[k], cortes[k + 1], suave(0, 1, f));
  // el tejado baja más deprisa que el corte: en el faiado solo queda el arranque de los faldones (la pendiente se lee
  // en los gabletes y en el tabique); al bajar a la planta alta se va del todo
  const tejadoFaiado = MEDIDAS.alero + 0.3;
  const corteTejado = q <= 1 ? lerp(cortes[0], tejadoFaiado, suave(0, 1, q)) : lerp(tejadoFaiado, MEDIDAS.alero - 1.2, suave(0, 0.8, q - 1));
  // la hoja: el suelo de la planta que se mira, un poco por debajo (dentro del forjado)
  const hojas = [-0.02, Y.faiado - 0.1, Y.alta - 0.1, -0.02];
  // al bajar, la hoja se va antes que el corte: cuando se corta una planta, debajo ya está la siguiente
  const hoja = k === 0 ? lerp(hojas[0], hojas[1], suave(0, 1, f)) : lerp(hojas[k], hojas[k + 1], suave(0, 0.42, f));
  const V = D.vista.etapas;
  const elev = lerp(V[k].elev, V[k + 1].elev, suave(0, 1, f));
  // qué se ve (de 0 a 1) de cada planta: para los rótulos, los toques y el encuadre
  const vis = {
    tejado: 1 - suave(0.45, 0.8, q),
    fuera: 1 - suave(0.25, 0.6, q),
    faiado: q <= 1 ? suave(0.6, 0.95, q) : 1 - suave(1.05, 1.4, q),
    alta: q <= 2 ? suave(1.6, 1.95, q) : 1 - suave(2.05, 2.4, q),
    baja: suave(2.6, 2.95, q),
  };
  return { p: q, corte, corteTejado, hoja, elev, vis };
}

/** la caja que hay que encuadrar con la casa en p (sigue al corte; el corredor, en la planta alta y por fuera) */
export function cajaVista(p, D) {
  const G = geometria(D), E = etapa(p, D), M = MEDIDAS;
  const fuera = E.vis.fuera, conCorredor = Math.max(fuera, E.vis.alta);
  const x0 = lerp(M.x0 - 0.1, M.x0 - M.vuelo - 0.1, fuera), x1 = -x0;
  const z0 = lerp(M.zN - 0.1, M.aleroNorte - 0.1, fuera), z1 = lerp(M.zS + 0.1, M.aleroSur + 0.1, conCorredor);
  const y1 = Math.min(E.corte, G.topeChimenea);
  return { x0, x1, y0: E.hoja, y1: Math.max(E.hoja + 1, y1), z0, z1 };
}

/* ---------- tapas del corte ---------- */
/** intervalos de u donde la recta v = h corta el polígono (menos sus huecos) */
export function cortarPoligono(pol, huecos, h) {
  const cruces = poly => {
    const xs = [];
    for (let i = 0; i < poly.length; i++) {
      const [u0, v0] = poly[i], [u1, v1] = poly[(i + 1) % poly.length];
      if ((v0 <= h && v1 > h) || (v1 <= h && v0 > h)) xs.push(u0 + (h - v0) / (v1 - v0) * (u1 - u0));
    }
    xs.sort((a, b) => a - b);
    const iv = []; for (let i = 0; i + 1 < xs.length; i += 2) iv.push([xs[i], xs[i + 1]]);
    return iv;
  };
  let iv = cruces(pol);
  for (const hu of huecos || []) for (const [a, b] of cruces(hu)) iv = iv.flatMap(([c, d]) => (b <= c || a >= d ? [[c, d]] : [[c, a], [b, d]].filter(([p, q]) => q - p > 1e-3)));
  return iv;
}
/** la sección (z, y) de una caja inclinada (rx) */
function seccionRx(p) {
  const [, cy, cz] = p.c, hy = p.s[1] / 2, hz = p.s[2] / 2, c = Math.cos(p.rx), s = Math.sin(p.rx);
  // punto local (ly, lz) → (z, y), rotación sobre x: y = ly·cos − lz·sin ; z = ly·sin + lz·cos
  return [[-hy, -hz], [-hy, hz], [hy, hz], [hy, -hz]].map(([ly, lz]) => [cz + ly * s + lz * c, cy + ly * c - lz * s]);
}
/** las tapas en tinta donde la hoja de arriba corta: [{c, s, ry}] (cajas finas a la altura del corte) */
export function tapasEn(piezas, corte, corteTejado) {
  const out = [], g = 0.014;
  for (const p of piezas) {
    if (!p.tapa || !p.corte || p.m === 'vidrio') continue;
    const h = p.corte === 'tejado' ? corteTejado : corte;
    if (p.t === 'caja') {
      if (p.rx) {
        for (const [a, b] of cortarPoligono(seccionRx(p), [], h)) out.push({ c: [p.c[0], h - g / 2 + 0.002, (a + b) / 2], s: [p.s[0], g, b - a] });
      } else if (p.c[1] - p.s[1] / 2 < h && p.c[1] + p.s[1] / 2 > h + 1e-3) {
        out.push({ c: [p.c[0], h - g / 2 + 0.002, p.c[2]], s: [p.s[0], g, p.s[2]], ry: p.ry || 0 });
      }
    } else if (p.t === 'prisma') {
      for (const [a, b] of cortarPoligono(p.pol, p.huecos || [], h)) out.push({ c: [(p.d0 + p.d1) / 2, h - g / 2 + 0.002, (a + b) / 2], s: [p.d1 - p.d0, g, b - a] });
    }
  }
  return out;
}
/** ¿esta pieza queda cortada (invisible) en este punto? Por arriba corta la hoja que baja (solo a lo que tiene
    `corte`); por abajo, la hoja de papel (a todo: la planta que se mira se queda encima del papel) */
export function cortado(p, y, corte, corteTejado, hoja = -1) {
  if (y < hoja) return true;
  if (!p.corte) return false;
  return y > (p.corte === 'tejado' ? corteTejado : corte);
}

/* ---------- la cámara ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** encuadre: la cámara mira al centro de la caja desde (elev, giro) y se aleja hasta que todo cabe con margen.
    giro 0 = desde el sur (el río), mirando al norte; positivo = desde el este. */
export function encuadre(B, elev, giro, fov, aspecto, margen = 0.88) {
  const c = [(B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, (B.z0 + B.z1) / 2];
  const atras = [Math.cos(elev) * Math.sin(giro), Math.sin(elev), Math.cos(elev) * Math.cos(giro)];
  const frente = atras.map(v => -v);
  const derecha = unit(cruz(frente, [0, 1, 0])), arriba = cruz(derecha, frente);
  const tv = Math.tan(fov * Math.PI / 360) * margen, th = tv * aspecto;
  let dist = 0;
  for (const x of [B.x0, B.x1]) for (const y of [B.y0, B.y1]) for (const z of [B.z0, B.z1]) {
    const rel = sub([x, y, z], c), f = dot(rel, frente);
    dist = Math.max(dist, Math.abs(dot(rel, derecha)) / th - f, Math.abs(dot(rel, arriba)) / tv - f);
  }
  return { pos: c.map((v, i) => v + atras[i] * dist), mira: c, dist };
}

/** la estancia que hay en (x, z) de esa planta (o null) */
export function estanciaEn(D, planta, x, z) {
  const e = D.estancias.find(s => s.planta === planta && (s.rects || [s.rect]).some(r => x >= r[0] - 0.06 && x <= r[2] + 0.06 && z >= r[1] - 0.06 && z <= r[3] + 0.06));
  return e ? e.id : null;
}
