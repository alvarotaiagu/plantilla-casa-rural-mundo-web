/* ------------------------------------------------------------------
   Casa da Corga · «La casa por dentro» · ESCENA (Three.js, el mismo vendor del mundo)
   El gesto, propio de esta web de hojas de papel: LA HOJA CORTA LA CASA. Primero la casa entera, la del valle, de pie
   sobre el papel de la página; al bajar por la página se hunde en la hoja hasta el suelo del faiado, y una segunda
   hoja la corta por arriba: los muros cortados quedan en tinta, como en un plano. Luego la hoja baja planta a planta
   (planta alta, planta baja). Cuatro botones llevan a cada parada; tocar una estancia lleva a su ficha.
   Las piezas salen de js/dentro/modelo.js, el mismo que usan scripts/dentro-previa.mjs (vista previa por software)
   y scripts/dentro-prueba.mjs (comprobaciones en Node). Adaptada de la de Casa Nayala (la niebla del valle).
   - Se pinta solo cuando algo cambia. La luz va fija respecto a la casa (gira la cámara, no la casa) y la sombra se
     rehace solo en el fotograma en que cambia el corte: no hay parpadeo.
   - DPR ≤ 1,5 (1,25 en el móvil), Lambert, sin transmission ni bloom; ?ligera (sin sombras, DPR 1), ?fps, y baja
     sola la calidad si la máquina no llega.
   - Con movimiento reducido: la planta alta, quieta; los botones cambian de parada sin animar.
   - En «Sobria»: sin la pista (botones) y sin sombras; los rótulos se quedan (son contenido).
   ------------------------------------------------------------------ */
import * as THREE_REAL from '../mundo/vendor/three.module.min.js';
import { construir, etapa, cajaVista, encuadre, tapasEn, geometria } from './modelo.js?v=1';

const R = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** de la pista (0…1 del recorrido) a p (0 fuera · 1 faiado · 2 planta alta · 3 planta baja), con descansos */
export function pDeLaPista(q) {
  const T = [[0, 0.08, 0], [0.08, 0.3, null], [0.3, 0.4, 1], [0.4, 0.62, null], [0.62, 0.72, 2], [0.72, 0.92, null], [0.92, 1.01, 3]];
  for (let i = 0; i < T.length; i++) {
    const [a, b, fijo] = T[i];
    if (q <= b) return fijo != null ? fijo : T[i - 1][2] + (q - a) / (b - a);
  }
  return 3;
}
export const PISTA_DE_P = [0.04, 0.35, 0.67, 0.96];     // dónde se para cada botón en la pista
export const NIVELES = 4;

const TEXTO_NIVEL = [
  'Por fuera: la misma casa del valle, de lousa y granito, con el corredor al sur.',
  'O Faiado: el desván bajo la pizarra, con el ventanuco al este.',
  'Planta alta: el salón de la lareira, A Lousa, A Solaina al corredor y el baño con bañera.',
  'Planta baja: la entrada, la cocina, O Bacelo con su baño y el otro baño.',
];

export function montar(figura, dom, D, opciones = {}) {
  const THREE = opciones.THREE || THREE_REAL;
  const q = opciones.q || new URLSearchParams(location.search);
  const raiz = document.documentElement;
  const reducidoMQ = matchMedia('(prefers-reduced-motion: reduce)');
  const movil = matchMedia('(max-width: 700px)').matches || matchMedia('(pointer: coarse)').matches;
  const G = geometria(D), MODELO = construir(D);
  const esSobria = () => raiz.classList.contains('sobria');

  const estado = {
    modo: dom.modo ? dom.modo() : 'quieto',
    sobria: esSobria(),
    reducido: reducidoMQ.matches,
    p: 0, pObj: 0,
    giroExtra: 0,
    ligera: q.has('ligera'),
    visible: true,
    hover: null,
    corte: null, corteTejado: null, hoja: null,
  };
  const pQuieto = () => 2;
  if (estado.modo !== 'pista') estado.p = estado.pObj = pQuieto();

  // ---------- renderer ----------
  const canvas = document.createElement('canvas');
  canvas.className = 'dentro-canvas';
  canvas.setAttribute('aria-hidden', 'true');   // lo que dice el dibujo está en los rótulos (botones) y en el pie
  dom.lienzo.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !movil, alpha: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = !estado.ligera && !estado.sobria;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  let dprMax = estado.ligera ? 1 : movil ? 1.25 : 1.5;
  const ponerDpr = () => renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprMax));
  ponerDpr();
  const alPerderContexto = e => {
    e.preventDefault();
    figura.hidden = true;
    dispatchEvent(new CustomEvent('corga:sin-3d-dentro', { detail: { motivo: 'contexto-perdido' } }));
  };
  canvas.addEventListener('webglcontextlost', alPerderContexto);

  const scene = new THREE.Scene();
  const camara = new THREE.PerspectiveCamera(D.vista.fov, 1, 0.3, 300);

  // ---------- luz: fija respecto a la casa ----------
  const LZ = D.luz;
  scene.add(new THREE.HemisphereLight(LZ.cielo, LZ.suelo, LZ.intensidadCielo));
  const sol = new THREE.DirectionalLight(LZ.sol, LZ.intensidadSol);
  sol.castShadow = renderer.shadowMap.enabled;
  {
    const c = new THREE.Vector3(0, 3, -1.5), dir = new THREE.Vector3(...LZ.haciaElSol).normalize();
    sol.position.copy(c).addScaledVector(dir, 40);
    sol.target.position.copy(c);
    const rr = 11;
    sol.shadow.mapSize.set(movil ? 1024 : 2048, movil ? 1024 : 2048);
    Object.assign(sol.shadow.camera, { left: -rr, right: rr, top: rr, bottom: -rr, near: 20, far: 70 });
    sol.shadow.camera.updateProjectionMatrix();
    sol.shadow.bias = -0.0005;
    sol.shadow.normalBias = 0.025;
  }
  scene.add(sol, sol.target);

  // ---------- los cortes: arriba baja la hoja que corta (la casa y, antes, el tejado); abajo, la hoja de papel ----------
  const arriba = new THREE.Plane(new THREE.Vector3(0, -1, 0), 99);
  const arribaTejado = new THREE.Plane(new THREE.Vector3(0, -1, 0), 99);
  const abajo = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1);

  // ---------- texturas pintadas en un lienzo (casi blancas: el color lo pone el material) ----------
  const texturas = {};
  function semilla(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const gris = v => `rgb(${v},${v},${v})`;
  // lo que mide (en metros) una baldosa de cada textura
  const TAM = { piedra: [1.8, 1.2], sillar: [0.9, 0.9], pizarra: [1.6, 1.32], tablas: [2.4, 0.95], losas: [2.4, 2.0], baldosa: [0.66, 0.66], rayado: [0.6, 0.6], cuadros: [0.9, 0.9], libros: [1.2, 0.76] };
  function textura(tipo) {
    if (texturas[tipo]) return texturas[tipo];
    const c = document.createElement('canvas'), x = c.getContext('2d'), r = semilla(tipo.length * 977 + 13);
    const W = 256, H = 256; c.width = W; c.height = H;
    if (x) {
      x.fillStyle = gris(238); x.fillRect(0, 0, W, H);
      if (tipo === 'piedra') {
        // hiladas irregulares de lousa (esquisto pardo), como las de la casa del mundo
        x.fillStyle = gris(110); x.fillRect(0, 0, W, H);
        let y = 0;
        while (y < H) {
          const h = 14 + r() * 20; let px = -r() * 40;
          while (px < W) {
            const w = 26 + r() * 60, v = 150 + Math.round(r() * 100);
            x.fillStyle = gris(v);
            x.beginPath();
            x.moveTo(px + 2, y + 2 + r() * 3); x.lineTo(px + w - 2, y + 2 + r() * 3); x.lineTo(px + w - 3 - r() * 3, y + h - 2); x.lineTo(px + 3, y + h - 2 - r() * 3);
            x.closePath(); x.fill();
            px += w;
          }
          y += h;
        }
      } else if (tipo === 'sillar') {
        x.fillStyle = gris(232); x.fillRect(0, 0, W, H);
        for (let i = 0; i < 900; i++) { x.fillStyle = gris(180 + Math.round(r() * 70)); x.fillRect(r() * W, r() * H, 2, 2); }
        x.fillStyle = gris(170); x.fillRect(0, 0, W, 3); x.fillRect(0, H / 2, W, 3); x.fillRect(W / 2, 0, 3, H / 2); x.fillRect(0, H / 2, 3, H / 2);
      } else if (tipo === 'pizarra') {
        // losas de pizarra en hiladas al tresbolillo
        const filas = 8, col = 4, ah = H / filas, aw = W / col;
        for (let f = 0; f < filas; f++) for (let k = -1; k < col + 1; k++) {
          const px = k * aw + (f % 2) * aw / 2;
          x.fillStyle = gris(185 + Math.round(r() * 60)); x.fillRect(px + 1, f * ah, aw - 2, ah);
          x.fillStyle = gris(120); x.fillRect(px, f * ah + ah - 3, aw, 3);
        }
      } else if (tipo === 'tablas') {
        const n = 5, alto = H / n;
        for (let i = 0; i < n; i++) {
          let px = -r() * 120;
          while (px < W) {
            const largo = 90 + r() * 140, v = 205 + Math.round(r() * 45);
            x.fillStyle = gris(v); x.fillRect(px, i * alto, largo, alto); x.fillStyle = gris(150); x.fillRect(px, i * alto, 2, alto);
            x.globalAlpha = 0.08;
            for (let k = 0; k < 6; k++) { x.fillStyle = r() > 0.5 ? '#000' : '#fff'; x.fillRect(px, i * alto + r() * alto, largo, 1); }
            x.globalAlpha = 1;
            px += largo;
          }
          x.fillStyle = gris(140); x.fillRect(0, i * alto, W, 2);
        }
      } else if (tipo === 'losas') {
        let y = 0;
        while (y < H) {
          const h = 40 + r() * 50; let px = -r() * 50;
          while (px < W) { const w = 50 + r() * 80; x.fillStyle = gris(170 + Math.round(r() * 70)); x.fillRect(px + 2, y + 2, w - 4, h - 4); px += w; }
          y += h;
        }
      } else if (tipo === 'baldosa') {
        x.fillStyle = gris(160); x.fillRect(0, 0, W, 4); x.fillRect(0, 0, 4, H); x.fillRect(0, H / 2, W, 3); x.fillRect(W / 2, 0, 3, H);
      } else if (tipo === 'rayado') {
        // lo que no tiene ficha: rayado, como en un plano
        x.strokeStyle = gris(150); x.lineWidth = 6;
        for (let k = -H; k < W; k += 32) { x.beginPath(); x.moveTo(k, H); x.lineTo(k + H, 0); x.stroke(); }
      } else if (tipo === 'cuadros') {
        x.fillStyle = '#efe8dc'; x.fillRect(0, 0, W, H);
        for (const [col, pos, g] of [['#9b3b2b', 40, 26], ['#6f7a56', 120, 14], ['#3f4a5a', 180, 8], ['#c9a24e', 210, 6]]) {
          x.fillStyle = col; x.globalAlpha = 0.75; x.fillRect(pos, 0, g, H); x.fillRect(0, pos, W, g); x.globalAlpha = 1;
        }
      } else if (tipo === 'libros') {
        // dos baldas de lomos de colores
        x.fillStyle = '#5a3f2c'; x.fillRect(0, 0, W, H);
        const cols = ['#9b3b2b', '#3f4a5a', '#c9a24e', '#6f7a56', '#e7dfcf', '#7d5c3e', '#2b2a29'];
        for (let f = 0; f < 2; f++) {
          let px = 6;
          while (px < W - 6) { const w = 6 + r() * 10, h = 70 + r() * 40; x.fillStyle = cols[Math.floor(r() * cols.length)]; x.fillRect(px, f * H / 2 + H / 2 - 8 - h, w - 1, h); px += w; }
          x.fillStyle = '#4a3324'; x.fillRect(0, f * H / 2 + H / 2 - 8, W, 8);
        }
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return (texturas[tipo] = t);
  }

  // ---------- materiales: uno por (material, tipo de corte) porque el corte va en el material ----------
  const materiales = new Map();
  const acento = colorCss('--acento', '#9b3b2b');
  function mat(clave, corte, est) {
    const k = clave + '|' + corte + '|' + (est || '');
    if (materiales.has(k)) return materiales.get(k);
    const def = D.materiales[clave] || { color: '#999999' };
    const o = { color: def.color };
    if (def.textura) {
      const t = textura(def.textura).clone(), [tu, tv] = TAM[def.textura] || [1, 1];
      t.needsUpdate = true; t.repeat.set(1 / tu, 1 / tv);
      o.map = t;
    }
    if (def.opacidad != null) Object.assign(o, { transparent: true, opacity: def.opacidad, depthWrite: false });
    const planos = corte === 'casa' ? [arriba, abajo] : corte === 'tejado' ? [arribaTejado, abajo] : [abajo];
    Object.assign(o, { clippingPlanes: planos, clipShadows: true });
    if (est) o.emissive = new THREE.Color(acento);
    const m = new THREE.MeshLambertMaterial(o);
    if (est) m.emissiveIntensity = 0;
    m.userData = { vidrio: def.opacidad != null, est: est || null };
    materiales.set(k, m);
    return m;
  }

  // ---------- de las piezas del modelo a mallas ----------
  const CARAS = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
  const mallas = [];
  const casa = new THREE.Group();
  scene.add(casa);
  for (const p of MODELO.piezas) {
    const corte = p.corte || 'libre';
    const M = clave => mat(clave, corte, p.suelo && p.est && clave === p.m ? p.est : null);
    let geo, mesh;
    if (p.t === 'caja') {
      geo = new THREE.BoxGeometry(...p.s);
      const material = p.caras ? CARAS.map(c => M(p.caras[c] || p.m)) : M(p.m);
      if (p.rx || p.ry) {
        uvEnMetros(THREE, geo);
        mesh = new THREE.Mesh(geo, material);
        mesh.position.set(...p.c);
        mesh.rotation.set(p.rx || 0, p.ry || 0, 0);
      } else {
        geo.translate(...p.c);
        uvEnMetros(THREE, geo);
        mesh = new THREE.Mesh(geo, material);
      }
    } else if (p.t === 'cil') {
      geo = new THREE.CylinderGeometry(p.r1 ?? p.r, p.r, p.y1 - p.y0, 16, 1);
      geo.translate(p.cx, (p.y0 + p.y1) / 2, p.cz);
      mesh = new THREE.Mesh(geo, M(p.m));
    } else {
      geo = prismaGeo(THREE, p);
      mesh = new THREE.Mesh(geo, [M(p.m), M(p.mc || p.m)]);
    }
    mesh.castShadow = p.sombra !== false;
    mesh.receiveShadow = true;
    mesh.userData = { pieza: p };
    if (D.materiales[p.m] && D.materiales[p.m].opacidad != null) mesh.renderOrder = 2;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mallas.push(mesh);
    casa.add(mesh);
  }

  // ---------- las tapas del corte: cajas finas en tinta, en una sola malla instanciada ----------
  const maxTapas = MODELO.piezas.filter(p => p.tapa && p.corte).length * 2 + 8;
  const tapas = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: colorCss('--tinta', D.materiales.corte.color), toneMapped: false, clippingPlanes: [abajo] }), maxTapas);
  tapas.frustumCulled = false;
  tapas.count = 0;
  scene.add(tapas);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);
  function ponerTapas() {
    const lista = tapasEn(MODELO.piezas, estado.corte, estado.corteTejado);
    tapas.count = Math.min(lista.length, maxTapas);
    for (let i = 0; i < tapas.count; i++) {
      const t = lista[i];
      _q.setFromAxisAngle(_y, t.ry || 0);
      _m.compose(_p.set(...t.c), _q, _s.set(...t.s));
      tapas.setMatrixAt(i, _m);
    }
    tapas.instanceMatrix.needsUpdate = true;
  }

  // ---------- la hoja: el papel de la página en 3D (opaco, del mismo color), su sombra y una cuadrícula de lápiz ----------
  const TAM_HOJA = 400;
  const papel = new THREE.Color(colorCss('--papel', '#f3eee4'));
  const hoja = new THREE.Mesh(new THREE.PlaneGeometry(TAM_HOJA, TAM_HOJA).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: papel, toneMapped: false, fog: false }));
  hoja.renderOrder = -1;
  const sombraHoja = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: colorCss('--tinta', '#1d2023'), opacity: 0.16, depthWrite: false }));
  sombraHoja.receiveShadow = true;
  // la cuadrícula de 1 m, en el color de las líneas de la hoja, que se deshace hacia fuera
  const cuadricula = (() => {
    const N = 1024, METROS = 26, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d');
    if (x) {
      x.strokeStyle = colorCss('--linea', '#d6ccb9'); x.lineWidth = 2;
      for (let i = 0; i <= METROS; i++) { const v = i / METROS * N; x.beginPath(); x.moveTo(v, 0); x.lineTo(v, N); x.moveTo(0, v); x.lineTo(N, v); x.stroke(); }
      x.globalCompositeOperation = 'destination-in';
      const g = x.createRadialGradient(N / 2, N / 2, N * 0.18, N / 2, N / 2, N / 2);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, N, N);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 });
    const malla = new THREE.Mesh(new THREE.PlaneGeometry(METROS, METROS).rotateX(-Math.PI / 2), m);
    malla.position.set(0, 0, -2);
    return malla;
  })();
  scene.add(hoja, sombraHoja, cuadricula);
  function ponerHoja(E) {
    hoja.position.y = E.hoja - 0.002;
    sombraHoja.position.y = E.hoja + 0.002;
    cuadricula.position.y = E.hoja + 0.001;
    cuadricula.material.opacity = (1 - E.vis.fuera) * 0.9;
    cuadricula.visible = cuadricula.material.opacity > 0.01;
  }

  // ---------- rótulos: botones de verdad encima del lienzo ----------
  const rotulos = MODELO.estancias.map(e => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dentro-rotulo';
    b.innerHTML = `<span class="dentro-rotulo-punto" aria-hidden="true"></span><span class="dentro-rotulo-n" aria-hidden="true"></span><span class="dentro-rotulo-txt">${e.rotulo}</span>`;
    b.setAttribute('aria-label', `${e.nombre}: ir a su ficha`);
    b.dataset.sala = e.id;
    b.hidden = true;
    const r = { e, b, ancla: new THREE.Vector3(...e.ancla), ver: false, n: 0 };
    b.addEventListener('click', () => abrir(e));
    b.addEventListener('pointerenter', () => resaltar(e.id));
    b.addEventListener('pointerleave', () => resaltar(null));
    b.addEventListener('focus', () => resaltar(e.id));
    b.addEventListener('blur', () => resaltar(null));
    dom.rotulos.append(b);
    return r;
  });
  const v3 = new THREE.Vector3();
  /* En un lienzo estrecho (el móvil) la casa mide unos 300 px y los nombres no caben: cada rótulo es un número sobre
     su estancia y los nombres van en la línea de encima (dom.mira), como botones con el mismo número. */
  let compacto = false, firmaVisibles = '';
  const ANCHO_COMPACTO = 560;
  function ponerCompacto() {
    const c = ancho < ANCHO_COMPACTO;
    if (c === compacto) return;
    compacto = c;
    dom.rotulos.classList.toggle('es-compacto', c);
    for (const r of rotulos) r.caja = null;
    firmaVisibles = '';
  }
  function colocarRotulos(E) {
    const vis = [];
    for (const r of rotulos) {
      v3.copy(r.ancla).project(camara);
      const fuera = v3.z > 1 || Math.abs(v3.x) > 1.02 || Math.abs(v3.y) > 1.02;
      const ver = (E.vis[r.e.planta] ?? 0) >= 0.5 && !fuera;
      if (ver !== r.ver) { r.ver = ver; r.b.hidden = !ver; }
      if (ver) { r.x = (v3.x + 1) / 2 * ancho; r.y = (1 - v3.y) / 2 * alto; vis.push(r); }
    }
    const firma = vis.map(r => r.e.id).join();
    if (firma !== firmaVisibles) { firmaVisibles = firma; vis.forEach((r, i) => { r.n = i + 1; r.b.querySelector('.dentro-rotulo-n').textContent = String(r.n); }); ponerMira(); }
    separar(vis);
    for (const r of vis) r.b.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px) translate(-50%, -50%)`;
  }
  /** aparta los rótulos que se pisan (unas pocas pasadas, empujando por el eje que menos hay que mover) y los deja
      dentro del lienzo; el tamaño se mide una vez por rótulo y modo */
  function separar(vis) {
    for (const r of vis) if (!r.caja) {
      const w = r.b.offsetWidth, h = r.b.offsetHeight;
      r.caja = w > 0 && h > 0 ? [w, h] : compacto ? [28, 28] : [9 * r.e.rotulo.length + 40, 36];
    }
    const hueco = 4;
    for (let pasada = 0; pasada < 8; pasada++) {
      let movido = false;
      for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
        const a = vis[i], b = vis[j];
        const sx = (a.caja[0] + b.caja[0]) / 2 + hueco - Math.abs(a.x - b.x), sy = (a.caja[1] + b.caja[1]) / 2 + hueco - Math.abs(a.y - b.y);
        if (sx <= 0 || sy <= 0) continue;
        movido = true;
        if (sx < sy) { const d = (a.x <= b.x ? -1 : 1) * sx / 2; a.x += d; b.x -= d; }
        else { const d = (a.y <= b.y ? -1 : 1) * sy / 2; a.y += d; b.y -= d; }
      }
      for (const r of vis) {
        r.x = Math.min(Math.max(r.x, r.caja[0] / 2 + 2), ancho - r.caja[0] / 2 - 2);
        r.y = Math.min(Math.max(r.y, r.caja[1] / 2 + 2), alto - r.caja[1] / 2 - 2);
      }
      if (!movido) break;
    }
  }
  /** la línea de encima: el texto de la parada o, en el móvil, los nombres numerados como botones */
  function ponerMira() {
    const n = Math.round(estado.pObj);
    const vis = rotulos.filter(r => r.ver);
    if (!compacto || !vis.length) { dom.mira.classList.remove('es-leyenda'); dom.mira.textContent = TEXTO_NIVEL[n]; return; }
    dom.mira.classList.add('es-leyenda');
    dom.mira.replaceChildren(...vis.map(r => {
      const c = document.createElement('button');
      c.type = 'button'; c.className = 'dentro-chip'; c.dataset.sala = r.e.id;
      c.innerHTML = `<b aria-hidden="true">${r.n}</b>${r.e.rotulo}`;
      c.setAttribute('aria-label', `${r.e.nombre}: ir a su ficha`);
      c.addEventListener('click', () => abrir(r.e));
      c.addEventListener('pointerenter', () => resaltar(r.e.id));
      c.addEventListener('pointerleave', () => resaltar(null));
      return c;
    }));
  }
  /** tocar una estancia: a su ficha, debajo (con Lenis si lo hay) y el foco en su título */
  function abrir(e) {
    const t = document.getElementById(e.ficha);
    if (!t) return;
    const y = t.getBoundingClientRect().top + scrollY - (innerWidth < 760 ? 120 : 90);
    const lenis = window.CORGA && window.CORGA.lenis;
    if (lenis && !estado.reducido) lenis.scrollTo(y, { duration: 1.2 });
    else scrollTo({ top: y, behavior: estado.reducido ? 'auto' : 'smooth' });
    const h = t.querySelector('h3') || t;
    if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
    h.focus({ preventScroll: true });
  }
  function resaltar(id) {
    if (estado.hover === id) return;
    estado.hover = id;
    for (const m of materiales.values()) if (m.userData.est) m.emissiveIntensity = m.userData.est === id ? 0.28 : 0;
    for (const r of rotulos) r.b.classList.toggle('es-activo', r.e.id === id);
    pedir();
  }

  // ---------- el pie: qué sale de la casa del mundo y qué está inventado ----------
  {
    const ul = dom.pie.querySelector('.dentro-que ul');
    if (ul) for (const d of D.notas || []) {
      const li = document.createElement('li');
      li.innerHTML = `<b>${d.inventado ? 'Inventado' : 'De la casa del valle'}</b> ${d.que}. <span>${d.razon}</span>`;
      li.className = d.inventado ? 'es-supuesto' : 'es-mundo';
      ul.append(li);
    }
  }

  // ---------- niveles (los cuatro botones) ----------
  let nivelMostrado = -1;
  function pintarNiveles() {
    const n = Math.round(estado.pObj);
    if (n === nivelMostrado) return;
    nivelMostrado = n;
    dom.botones.forEach((b, i) => b.setAttribute('aria-pressed', String(i === n)));
    ponerMira();
  }
  function irA(n) {
    if (estado.modo === 'pista') {
      // en la pista los botones mueven la página y el scroll sigue mandando: la hoja pasa por las plantas de en medio
      const { top, recorrido } = pista();
      const y = window.scrollY + top - arribaPx() + PISTA_DE_P[n] * recorrido;
      const lenis = window.CORGA && window.CORGA.lenis;
      if (lenis) lenis.scrollTo(y, { duration: 1.2 }); else window.scrollTo({ top: y, behavior: 'smooth' });
      return;
    }
    estado.pObj = n;
    if (estado.reducido) estado.p = n;
    pintarNiveles();
    pedir();
  }
  dom.botones.forEach((b, i) => { b.disabled = false; b.addEventListener('click', () => irA(i)); });

  // ---------- cámara ----------
  let ancho = 1, alto = 1;
  function encuadrar() {
    const V = D.vista, aspecto = ancho / alto, E = etapa(estado.p, D);
    const base = aspecto < 0.9 && V.retrato ? V.retrato.giro : V.giro;
    const giro = (base + estado.giroExtra) * R;
    camara.aspect = aspecto;
    const C = encuadre(cajaVista(estado.p, D), E.elev * R, giro, V.fov, aspecto, ancho < ANCHO_COMPACTO ? 0.98 : aspecto < 0.9 ? 0.92 : 0.86);
    camara.position.set(...C.pos);
    camara.lookAt(...C.mira);
    camara.near = Math.max(0.3, C.dist - 30); camara.far = C.dist + 400;
    camara.updateProjectionMatrix();
    return E;
  }

  // ---------- la etapa: cortes, hoja, sombras ----------
  function aplicarEtapa() {
    const E = etapa(estado.p, D);
    const cambia = E.corte !== estado.corte || E.corteTejado !== estado.corteTejado || E.hoja !== estado.hoja;
    if (cambia) {
      estado.corte = E.corte; estado.corteTejado = E.corteTejado; estado.hoja = E.hoja;
      arriba.constant = E.corte; arribaTejado.constant = E.corteTejado; abajo.constant = -E.hoja;
      ponerTapas();
      ponerHoja(E);
      // la sombra, en el mismo fotograma del corte (la luz no se mueve)
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
    }
    return E;
  }

  // ---------- pintar bajo demanda ----------
  let pendiente = false, ultimo = 0, lentos = 0, cuenta = 0;
  const fps = q.has('fps') ? Object.assign(document.createElement('output'), { className: 'dentro-fps' }) : null;
  if (fps) dom.lienzo.append(fps);
  function pedir() { if (!pendiente && estado.visible) { pendiente = true; requestAnimationFrame(fotograma); } }
  function fotograma(ahora) {
    pendiente = false;
    const dt = ultimo ? Math.min(0.1, (ahora - ultimo) / 1000) : 1 / 60;
    let sigue = false;
    const d = estado.pObj - estado.p;
    if (Math.abs(d) > 1e-4) {
      estado.p = estado.reducido ? estado.pObj : estado.p + d * (1 - Math.exp(-dt * 6));
      sigue = Math.abs(estado.pObj - estado.p) > 1e-4;
      if (!sigue) estado.p = estado.pObj;
    }
    aplicarEtapa();
    const E = encuadrar();
    renderer.render(scene, camara);
    colocarRotulos(E);
    pintarNiveles();
    if (sigue && ultimo) {
      lentos = dt > 0.045 ? lentos + 1 : Math.max(0, lentos - 1);
      if (lentos > 24 && dprMax > 1) bajarCalidad();
    }
    cuenta++;
    if (fps) fps.textContent = `${Math.round(1 / dt)} fps · ${cuenta} pintados · DPR ${renderer.getPixelRatio()} · ${renderer.info.render.calls} llamadas`;
    ultimo = sigue ? ahora : 0;
    if (sigue) pedir();
  }
  function bajarCalidad() {
    dprMax = 1; ponerDpr(); renderer.setSize(ancho, alto, false);
    renderer.shadowMap.enabled = false; sol.castShadow = false;
    for (const m of materiales.values()) m.needsUpdate = true;
  }

  // ---------- tamaño ----------
  const ro = new ResizeObserver(() => {
    const r = dom.lienzo.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (w === ancho && h === alto) return;
    ancho = w; alto = h;
    ponerCompacto();
    renderer.setSize(ancho, alto, false);
    pedir();
  });

  // ---------- scroll (modo pista) y visibilidad ----------
  // la pista: la figura mide varias pantallas y el escenario se queda pegado a --dentro-arriba mientras se recorre
  const arribaPx = () => parseFloat(figura.style.getPropertyValue('--dentro-arriba')) || 0;
  function pista() {
    const r = figura.getBoundingClientRect(), esc = dom.escenario.getBoundingClientRect();
    return { top: r.top, recorrido: Math.max(1, r.height - esc.height) };
  }
  function alScroll() {
    if (!estado.visible || estado.modo !== 'pista') return;
    const { top, recorrido } = pista();
    const p = pDeLaPista(clamp(arribaPx() - top, 0, recorrido) / recorrido);
    if (p !== estado.pObj) { estado.pObj = p; pedir(); }
  }
  addEventListener('scroll', alScroll, { passive: true });
  const io = new IntersectionObserver(es => {
    estado.visible = es.some(e => e.isIntersecting);
    if (estado.visible) { alScroll(); pedir(); }
  }, { rootMargin: '120px 0px' });
  io.observe(figura);
  const alVisibilidad = () => { if (!document.hidden) pedir(); };
  document.addEventListener('visibilitychange', alVisibilidad);

  // ---------- densidad y movimiento reducido ----------
  function rehacerModo() {
    const m = opciones.elegirModo ? opciones.elegirModo().modo : (estado.reducido || estado.sobria ? 'quieto' : 'pista');
    estado.modo = m;
    if (dom.ponerModo) dom.ponerModo(m);
    figura.classList.toggle('dentro-sobria', estado.sobria);
    const conSombra = !estado.ligera && !estado.sobria && dprMax > 1;
    if (renderer.shadowMap.enabled !== conSombra) { renderer.shadowMap.enabled = conSombra; sol.castShadow = conSombra; renderer.shadowMap.needsUpdate = true; for (const mm of materiales.values()) mm.needsUpdate = true; }
    sombraHoja.visible = conSombra;
    if (m === 'pista') alScroll(); else { estado.pObj = pQuieto(); if (estado.reducido) estado.p = estado.pObj; }
    estado.hoja = null;   // fuerza rehacer cortes y hoja
    nivelMostrado = -1;
    pintarNiveles(); pedir();
  }
  const alDensidad = e => {
    const d = e.detail;
    estado.sobria = !!(d && d.sobria) || esSobria();
    rehacerModo();
  };
  addEventListener('corga:densidad', alDensidad);          // lo manda js/main.js a window
  const alReducido = e => { estado.reducido = e.matches; rehacerModo(); };
  reducidoMQ.addEventListener?.('change', alReducido);
  figura.classList.toggle('dentro-sobria', estado.sobria);
  sombraHoja.visible = renderer.shadowMap.enabled;

  // ---------- tocar y arrastrar (a los lados gira; en vertical, la página: touch-action pan-y) ----------
  const rayo = new THREE.Raycaster(), puntero = new THREE.Vector2();
  function estanciaEnPantalla(cx, cy) {
    const r = canvas.getBoundingClientRect();
    puntero.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    rayo.setFromCamera(puntero, camara);
    const E = etapa(estado.p, D);
    for (const h of rayo.intersectObjects(mallas, false)) {
      const p = h.object.userData.pieza, y = h.point.y;
      if (y < estado.hoja - 1e-3) continue;                                  // bajo la hoja de papel
      if (p.corte && y > (p.corte === 'tejado' ? estado.corteTejado : estado.corte) + 1e-3) continue;   // ya cortado
      const m = Array.isArray(h.object.material) ? h.object.material[h.face.materialIndex] : h.object.material;
      if (m.userData && m.userData.vidrio) continue;
      if (!p.est) {
        // un muro o un tabique: si es de una planta que se ve, ahí se para (no se abre nada); si no, se mira detrás
        if ((E.vis[p.planta] ?? 0) >= 0.5) return { e: null, dist: h.distance };
        continue;
      }
      const e = MODELO.estancias.find(s => s.id === p.est);
      if (e && (E.vis[e.planta] ?? 0) >= 0.5) return { e, dist: h.distance };
    }
    return { e: null, dist: Infinity };
  }
  let arrastre = null;
  const alBajar = e => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    arrastre = { id: e.pointerId, x: e.clientX, y: e.clientY, base: estado.giroExtra, girando: false };
  };
  const alMover = e => {
    if (arrastre && arrastre.id === e.pointerId) {
      const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
      if (!arrastre.girando && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
        arrastre.girando = true;
        canvas.setPointerCapture?.(e.pointerId);
        figura.classList.add('girando');
      }
      if (arrastre.girando) {
        const max = D.vista.giroMax;
        estado.giroExtra = clamp(arrastre.base - dx / Math.max(320, ancho) * 140, -max, max);
        pedir();
      }
      return;
    }
    if (e.pointerType === 'mouse') {
      // el rayo recorre todas las piezas: como mucho uno por fotograma
      sitioRaton = [e.clientX, e.clientY];
      if (!raton) raton = requestAnimationFrame(() => {
        raton = 0;
        const est = estanciaEnPantalla(sitioRaton[0], sitioRaton[1]).e;
        resaltar(est ? est.id : null);
        canvas.style.cursor = est ? 'pointer' : '';
      });
    }
  };
  let raton = 0, sitioRaton = [0, 0];
  const alSoltar = e => {
    if (!arrastre || arrastre.id !== e.pointerId) return;
    const girado = arrastre.girando;
    arrastre = null;
    figura.classList.remove('girando');
    if (!girado && e.type === 'pointerup') {
      const est = estanciaEnPantalla(e.clientX, e.clientY).e;
      if (est) abrir(est);
    }
  };
  const alSalir = e => { if (e.pointerType === 'mouse' && !arrastre) { if (raton) { cancelAnimationFrame(raton); raton = 0; } resaltar(null); canvas.style.cursor = ''; } };
  canvas.addEventListener('pointerdown', alBajar);
  canvas.addEventListener('pointermove', alMover);
  canvas.addEventListener('pointerup', alSoltar);
  canvas.addEventListener('pointercancel', alSoltar);
  canvas.addEventListener('pointerleave', alSalir);

  // ---------- arranque ----------
  if (estado.modo === 'pista') { alScroll(); estado.p = estado.pObj; }
  aplicarEtapa();
  {
    const r = dom.lienzo.getBoundingClientRect();
    ancho = Math.max(1, Math.round(r.width)); alto = Math.max(1, Math.round(r.height));
    ponerCompacto();
    renderer.setSize(ancho, alto, false);
  }
  ro.observe(dom.lienzo);
  renderer.compile(scene, camara);
  dom.carga.remove();
  figura.classList.add('con-3d');
  pintarNiveles();
  pedir();

  return {
    estado: () => ({ ...estado, ancho, alto, rotulos: rotulos.filter(r => r.ver).map(r => r.e.id), tapas: tapas.count, camara: camara.position.toArray() }),
    irA,
    /** qué abriría un toque en (x, y) de pantalla y a qué distancia de la cámara está lo tocado; para las pruebas */
    tocarEn: (x, y) => { const r = estanciaEnPantalla(x, y); return { id: r.e ? r.e.id : null, dist: r.dist }; },
    pintarAhora() { pendiente = false; fotograma(performance.now()); },
    destruir() {
      removeEventListener('scroll', alScroll);
      document.removeEventListener('visibilitychange', alVisibilidad);
      removeEventListener('corga:densidad', alDensidad);
      reducidoMQ.removeEventListener?.('change', alReducido);
      io.disconnect(); ro.disconnect();
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      for (const m of materiales.values()) { m.map?.dispose(); m.dispose(); }
      cuadricula.material.map?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

/* ---------- geometría (fuera de montar para poder comprobarla en Node) ---------- */
/** uv en metros según la normal dominante: las texturas tienen el mismo tamaño en todas las piezas */
export function uvEnMetros(THREE, geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ax >= ay && ax >= az ? [z, y] : ay >= az ? [x, z] : [x, y];
    uv[2 * i] = u; uv[2 * i + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
/** prisma del modelo → ExtrudeGeometry colocada (grupo 0: las dos caras del polígono, material m; grupo 1: los
    lados, material mc). El polígono va en (z, y) y se extruye a lo largo de x, de d0 a d1. */
export function prismaGeo(THREE, p) {
  const forma = new THREE.Shape(p.pol.map(([u, v]) => new THREE.Vector2(u, v)));
  for (const h of p.huecos || []) forma.holes.push(new THREE.Path(h.map(([u, v]) => new THREE.Vector2(u, v))));
  const geo = new THREE.ExtrudeGeometry(forma, { depth: p.d1 - p.d0, bevelEnabled: false, curveSegments: 1 });
  // (u, v, w) = (x, y, z) de la forma → (z, y, x) del mundo: girar −90° en y lleva x→z y z→−x
  geo.rotateY(-Math.PI / 2);
  geo.translate(p.d1, 0, 0);
  uvEnMetros(THREE, geo);
  return geo;
}

/** un color de la hoja de estilos en hex (las variables pueden venir en oklch: se pasa por un lienzo de 1 px) */
function colorCss(nombre, reserva) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
  if (!v) return reserva;
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 1;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = reserva; x.fillStyle = v; x.fillRect(0, 0, 1, 1);
    const [r, g, b] = x.getImageData(0, 0, 1, 1).data;
    return '#' + [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('');
  } catch (e) { return reserva; }
}
