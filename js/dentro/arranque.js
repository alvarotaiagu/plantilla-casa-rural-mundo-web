/* ------------------------------------------------------------------
   Casa da Corga · «La casa por dentro» · ARRANQUE (ligero: no importa Three.js)
   El gesto: la hoja corta la casa. La casa del valle se hunde en el papel de la página y una segunda hoja la corta
   por arriba, planta a planta, como un plano (js/dentro/escena.js). Dos formas:
   - «pista»: la figura se alarga y el escenario se queda pegado mientras se baja por la página;
   - «quieto» (Sobria, movimiento reducido o si algún antepasado no deja usar sticky): cuatro botones.
   - Sin WebGL, con ?sin-3d o con ahorro de datos: la figura sigue escondida (queda la galería de estancias, que es
     el contenido) y se avisa con corga:sin-3d-dentro. Sin JS tampoco sale (la figura viene con `hidden`).
   - Three.js + data/dentro.json + js/dentro/escena.js se importan cuando la figura está a 600 px de entrar. Si en
     20 s no ha llegado, la figura se va.
   CASA FICTICIA: el reparto vive en data/dentro.json, con lo que es de la casa del mundo y lo que está inventado.
   ------------------------------------------------------------------ */
const VERSION = '1';
const figura = document.getElementById('dentro');
if (figura) iniciar();

function hayWebGL() {
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
    if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch (e) { return false; }
}

function avisar(motivo) {
  figura.hidden = true;
  figura.classList.remove('con-3d', 'dentro-pista', 'dentro-quieto');
  figura.style.height = '';
  figura.dataset.motivo = motivo;
  dispatchEvent(new CustomEvent('corga:sin-3d-dentro', { detail: { motivo } }));
}

/** ¿algún antepasado corta el sticky? (overflow hidden/auto/scroll; `clip` sí vale) */
function stickyPosible() {
  for (let el = figura.parentElement; el && el !== document.documentElement; el = el.parentElement) {
    const s = getComputedStyle(el);
    if (/(hidden|auto|scroll)/.test(s.overflowY + ' ' + s.overflowX)) return false;
  }
  return true;
}

export function elegirModo() {
  const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sobria = document.documentElement.classList.contains('sobria');
  return { modo: !reducido && !sobria && stickyPosible() ? 'pista' : 'quieto', reducido, sobria };
}

function iniciar() {
  const q = new URLSearchParams(location.search);
  if (q.has('sin-3d')) return avisar('parametro');
  if (navigator.connection && navigator.connection.saveData) return avisar('ahorro-de-datos');
  if (!hayWebGL()) return avisar('sin-webgl');

  const dom = montarDom();
  figura.hidden = false;
  dom.ponerModo(elegirModo().modo);
  const io = new IntersectionObserver(es => {
    if (!es.some(e => e.isIntersecting)) return;
    io.disconnect();
    const plazo = setTimeout(() => { if (!figura.classList.contains('con-3d')) avisar('plazo'); }, 20000);
    Promise.all([
      import('./escena.js?v=' + VERSION),
      fetch('data/dentro.json?v=' + VERSION).then(r => { if (!r.ok) throw new Error('data/dentro.json ' + r.status); return r.json(); }),
    ]).then(([m, D]) => { if (!figura.hidden) figura.__dentro = m.montar(figura, dom, D, { q, elegirModo }); })   // si venció el plazo, ya no
      .catch(err => { console.error('La casa por dentro no ha podido montarse; queda la galería.', err); dom.lienzo.querySelector('canvas')?.remove(); avisar('error'); })
      .finally(() => clearTimeout(plazo));
  }, { rootMargin: '600px 0px' });
  io.observe(figura);
}

/** lo que va dentro de la figura: las cuatro paradas, el lienzo con sus rótulos y el pie (la lista de qué es de la
    casa del valle y qué está inventado la completa escena.js con data/dentro.json) */
function montarDom() {
  const el = (tag, clase, html) => { const e = document.createElement(tag); if (clase) e.className = clase; if (html != null) e.innerHTML = html; return e; };
  const escenario = el('div', 'dentro-escenario');
  const cabeza = el('div', 'dentro-cabeza');
  const niveles = el('div', 'dentro-niveles');
  niveles.setAttribute('role', 'group');
  niveles.setAttribute('aria-label', 'Qué planta ver');
  const botones = ['Por fuera', 'O Faiado', 'Planta alta', 'Planta baja'].map((t, i) => {
    const b = el('button', 'dentro-nivel', `<span class="dentro-nivel-n" aria-hidden="true">${i}</span>${t}`);
    b.type = 'button'; b.dataset.nivel = String(i); b.setAttribute('aria-pressed', 'false');
    b.disabled = true;                                   // hasta que llegue el 3D
    niveles.append(b);
    return b;
  });
  const mira = el('p', 'dentro-mira');
  mira.setAttribute('aria-live', 'polite');
  cabeza.append(niveles, mira);

  const lienzo = el('div', 'dentro-lienzo');
  const rotulos = el('div', 'dentro-rotulos');
  const carga = el('p', 'dentro-carga', '<span class="dentro-carga-hoja" aria-hidden="true"></span>Dibujando la casa…');
  carga.setAttribute('role', 'status');
  lienzo.append(rotulos, carga);

  // (un div y no figcaption: figcaption tiene que ser hijo directo de la figura, y el pie va dentro del escenario pegado)
  const pie = el('div', 'dentro-pie',
    '<p class="dentro-aviso"><strong>Casa ficticia: el reparto es de ejemplo.</strong> Por fuera es la casa del valle; por dentro, inventada.</p>' +
    '<p class="dentro-gesto">Toca una estancia para ir a su ficha. Arrastra a los lados para girar la casa.</p>' +
    '<details class="dentro-que"><summary>Qué es de la casa del valle y qué no</summary><ul></ul></details>');
  escenario.append(cabeza, lienzo, pie);
  figura.replaceChildren(escenario);
  figura.setAttribute('aria-label', 'La casa por dentro, en 3D (reparto de ejemplo)');

  // alto de la pantalla: se mide al empezar y solo se rehace si cambia el ancho (la barra del móvil no cuenta)
  let altoPantalla = innerHeight, anchoPantalla = innerWidth, modo = null;
  const cabecera = () => { const c = document.getElementById('cabecera'); return c ? Math.round(c.getBoundingClientRect().height) : 0; };
  function medidas() {
    const arriba = cabecera() + 12;
    const alto = Math.max(440, altoPantalla - arriba - 12);
    figura.style.setProperty('--dentro-arriba', arriba + 'px');
    figura.style.setProperty('--dentro-alto', alto + 'px');
    if (modo === 'pista') figura.style.height = Math.round(alto * 4.4) + 'px';
    else figura.style.height = '';
  }
  function ponerModo(m) {
    modo = m;
    figura.classList.toggle('dentro-pista', m === 'pista');
    figura.classList.toggle('dentro-quieto', m !== 'pista');
    medidas();
  }
  addEventListener('resize', () => {
    if (innerWidth === anchoPantalla) return;
    anchoPantalla = innerWidth; altoPantalla = innerHeight;
    medidas();
  }, { passive: true });
  return { escenario, cabeza, botones, mira, lienzo, rotulos, carga, pie, ponerModo, modo: () => modo };
}
