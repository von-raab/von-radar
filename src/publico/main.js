// S53 · La entrada de las páginas públicas (publico.html): /p/<tipo>/<token>.
//
// No carga la app del Radar ni la sesión del equipo: solo el cliente anónimo (datos/cliente-publico.js, con la
// publishable key y sin guardar sesión), la lógica pura de calculo/enlaces.js y los textos de estados.js. Pregunta
// a la base si el enlace sirve (la RPC pública enlace_publico_estado) y pinta: cargando, válido, venció, ya se usó
// o no válido. Si es válido y el tipo tiene página propia (PAGINAS: S54, S55, S57 y S97), le pasa el token y
// el contenedor; si no, queda la página base. Si el archivo de esa página no llega o falla al pintar, queda "No pudimos
// abrir el enlace" con "Reintentar" (que recarga).
// S105: #pub no es una región viva (el lector leería de corrido la lista o el reporte que se pinta adentro); el cambio
// de estado se anuncia en #pubEstado (role="status", fuera de #pub y vacío desde el principio).
import { leerRutaPublica, estadoPublico, venceTexto } from '../calculo/enlaces.js';
import { rpcPublica } from '../datos/cliente-publico.js';
import { contenidoEstado } from './estados.js';
// Lo que se escribe en la página sale de textos propios (estados.js) y de fechas: igual se escapa.
import { esc } from '../ui/escape.js';

/**
 * La página de cada tipo: una función que devuelve el módulo con `pintar(contenedor, {token, vence})`. Un tipo sin
 * página queda en la página base. S54: lista, S55: formulario (/p/form/…), S57: reporte, S97: revisión.
 * @type {Record<string, () => Promise<{pintar: (el: HTMLElement, d: {token: string, vence: string|null}) => unknown}>>}
 */
const PAGINAS = {
  lista: () => import('./lista.js'),
  formulario: () => import('./formulario.js'),
  reporte: () => import('./reporte.js'),
  revision: () => import('./revision.js'),
};

const raiz = /** @type {HTMLElement} */ (document.getElementById('pub'));

/** Lo que se anuncia al cambiar de estado: "Enlace abierto" o el título del estado malo. */
const anunciar = (estado, titulo) => {
  const vivo = document.getElementById('pubEstado');
  if (vivo) vivo.textContent = estado === 'valido' ? 'Enlace abierto' : titulo;
};

/**
 * @param {string} estado @param {{titulo: string, texto: string, reintentar: boolean}} c
 * @param {() => unknown} [alReintentar] lo que hace "Reintentar" (por defecto, volver a abrir el enlace)
 */
const pintar = (estado, c, alReintentar = abrir) => {
  raiz.dataset.estado = estado;
  raiz.innerHTML = `<h1 class="pub-tit">${esc(c.titulo)}</h1>
    <p class="pub-txt">${esc(c.texto)}</p>
    ${c.reintentar ? '<button class="pub-btn" type="button" id="pubReintentar">Reintentar</button>' : ''}
    ${estado === 'valido' ? '<section class="pub-contenido" id="pubContenido"></section>' : ''}`;
  document.title = `${c.titulo} · Von Raab`;
  anunciar(estado, c.titulo);
  const btn = document.getElementById('pubReintentar');
  if (btn) btn.addEventListener('click', () => { void alReintentar(); });
};

const cargando = () => {
  raiz.dataset.estado = 'cargando';
  raiz.innerHTML = '<h1 class="pub-tit">Abriendo el enlace…</h1><div class="pub-esq" aria-hidden="true"><span></span><span></span><span></span></div>';
};

const abrir = async () => {
  const ruta = leerRutaPublica(location.pathname);
  if (!ruta) return pintar('no_valido', contenidoEstado({ estado: 'no_valido' }));
  cargando();
  // S115 (CAR-3): el trozo de la página se pide junto con el estado, no después (eran tres pasos en cadena). Si no
  // llega, se sabe recién si el enlace sirve: la falla queda guardada, sin escaparse.
  const trozo = PAGINAS[ruta.tipo]?.().then(mod => ({ mod }), falla => ({ falla }));
  let e;
  try {
    e = estadoPublico(await rpcPublica('enlace_publico_estado', { p_token: ruta.token, p_tipo: ruta.tipo }));
  } catch {
    return pintar('error', contenidoEstado({ estado: 'error' }));
  }
  // S77: el tipo va aparte: en los estados malos la RPC no lo devuelve, y "agotado" se dice distinto en el reporte
  pintar(e.estado, contenidoEstado(e, e.estado === 'valido' ? venceTexto(e.vence, new Date()) : '', ruta.tipo));
  if (e.estado === 'valido' && trozo) {
    try {
      const { mod, falla } = await trozo;
      if (falla) throw falla;
      await mod.pintar(/** @type {HTMLElement} */ (document.getElementById('pubContenido')), { token: ruta.token, vence: e.vence ?? null });
    } catch {
      // El archivo de la página no llegó (mala red en el celular) o falló al pintar: sin esto quedaba el título solo.
      // "Reintentar" recarga: un import() que falló puede quedar fallado en el navegador hasta recargar.
      pintar('error', contenidoEstado({ estado: 'error' }), () => location.reload());
    }
  }
};

void abrir();
