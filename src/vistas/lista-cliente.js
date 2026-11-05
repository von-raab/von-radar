// S54 · La lista para el cliente, desde la propuesta abierta en Scouting (solo en B; docs/PRD-v3-tipo-lefty.md
// §2 fila 2).
//
//   * "Compartir con el cliente" abre el componente de S53 (ui/enlace-publico.js) para la propuesta: crea el enlace
//     /p/lista/<token>, lo copia y lo revoca.
//   * "Respuestas del cliente": por cada creador de la selección, la última respuesta (Sí / No / Duda y el
//     comentario) de cualquiera de sus enlaces, y si el cliente ya confirmó (la propuesta queda 'aprobada').
//     Se lee al abrir la propuesta, con "Actualizar" y en vivo por Realtime (datos/respuestas.js).
//
// La propuesta abierta toma el estado nuevo; si en la base solo cambió eso (lo hizo el cliente), también la
// versión, para que el autoguardado de Scouting no lo tome como un choque con otra persona del equipo.
import { esc } from '../ui/formato.js';
import { esB } from '../ui/version.js';
import { montarEnlacePublico } from '../ui/enlace-publico.js';
import { mismoBrief } from '../calculo/trabajo.js';
import { DECISION_TXT, resumenLista, respuestasPorCreador, textoResumen } from '../calculo/listas.js';
import { leerRespuestasLista, escucharRespuestasLista } from '../datos/respuestas.js';
import { PID } from '../estado.js';

const ESTADO_TXT = { borrador: 'Borrador', enviada: 'Enviada', aprobada: 'Aprobada por el cliente', descartada: 'Descartada' };
const fechaHora = iso => new Date(iso).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** @type {{x: any, el: HTMLElement | null, filas: any[], confirmada_en: string | null, error: string, cargando: boolean, compartir: boolean, apagar: () => void, pedido: number}} */
const S = { x: null, el: null, filas: [], confirmada_en: null, error: '', cargando: false, compartir: false, apagar: () => {}, pedido: 0 };

const pintar = () => {
  const { el, x } = S;
  if (!el || !x) return;
  const seleccion = Array.isArray(x.seleccion) ? x.seleccion : [];
  const filas = respuestasPorCreador(seleccion, S.filas);
  const r = resumenLista(filas);
  const hay = S.filas.length > 0 || S.confirmada_en;
  const estado = x.estado || 'borrador';
  const cont = /** @type {HTMLElement} */ (el.querySelector('[data-lc-cuerpo]'));
  el.querySelector('[data-lc-estado]')?.replaceChildren(document.createTextNode(ESTADO_TXT[estado] || estado));
  /** @type {HTMLElement} */ (el.querySelector('[data-lc-estado]')).dataset.estado = estado;
  const btn = /** @type {HTMLButtonElement} */ (el.querySelector('[data-lc="compartir"]'));
  btn.setAttribute('aria-expanded', String(S.compartir));
  /** @type {HTMLElement} */ (el.querySelector('[data-lc-enlace]')).hidden = !S.compartir;
  cont.innerHTML = `
    ${S.confirmada_en ? `<p class="lc-confirmada" role="status"><b>El cliente confirmó la selección</b> el ${esc(fechaHora(S.confirmada_en))}.</p>` : ''}
    ${S.error ? `<p class="lc-error" role="alert">${esc(S.error)}</p>` : ''}
    ${!hay ? `<p class="lc-vacio">${S.cargando ? 'Leyendo las respuestas…' : 'Todavía no hay respuestas. Comparte el enlace con el cliente: lo que marque aparece acá, en vivo.'}</p>`
      : `<p class="lc-resumen" data-lc-resumen>${esc(textoResumen(r))}</p>
      <ul class="lc-lista">${filas.map(f => {
        const p = PID.get(f.persona_id);
        return `<li class="lc-fila" data-lc-persona="${esc(f.persona_id)}" data-decision="${esc(f.decision || '')}">
          <span class="lc-quien">@${esc(p?.u || f.persona_id)}</span>
          <span class="lc-dec ${esc(f.decision || 'pendiente')}">${esc(f.decision ? DECISION_TXT[f.decision] || f.decision : 'Sin responder')}</span>
          ${f.comentario ? `<span class="lc-com">“${esc(f.comentario)}”</span>` : ''}
          ${f.updated_at ? `<span class="lc-cuando">${esc(fechaHora(f.updated_at))}</span>` : ''}
        </li>`;
      }).join('')}</ul>`}`;
};

const recargar = async () => {
  const x = S.x;
  if (!x?.id) return;
  const mio = ++S.pedido;
  S.cargando = true; pintar();
  try {
    const d = await leerRespuestasLista(x.id);
    if (mio !== S.pedido || S.x !== x) return;
    S.filas = d.respuestas; S.confirmada_en = d.confirmada_en; S.error = '';
    const f = d.propuesta;
    if (f) {
      // si en la base solo cambió el estado (lo cambió el cliente), se toma también la versión
      const igual = f.nombre === x.nombre && mismoBrief(f.brief, x.brief) && mismoBrief(f.seleccion, x.seleccion);
      x.estado = f.estado;
      if (igual) Object.assign(x, { version: f.version, updated_at: f.updated_at, updated_by: f.updated_by });
    }
  } catch {
    if (mio !== S.pedido) return;
    S.error = 'No se pudieron leer las respuestas. Revisa la conexión y aprieta Actualizar.';
  } finally {
    if (mio === S.pedido) { S.cargando = false; pintar(); }
  }
};

const armar = el => {
  if (el.dataset.lcListo) return;
  el.dataset.lcListo = '1';
  el.innerHTML = `
    <div class="lc-cab">
      <div class="lc-tit"><h3>Lista para el cliente</h3><span class="lc-estado" data-lc-estado></span></div>
      <div class="lc-botones">
        <button type="button" class="pbtn sec chico" data-lc="actualizar">Actualizar</button>
        <button type="button" class="pbtn chico" data-lc="compartir" aria-expanded="false" aria-controls="scClienteEnlace">Compartir con el cliente</button>
      </div>
    </div>
    <p class="lc-ayuda">El cliente abre el enlace en el celular, sin entrar al Radar: ve a los creadores sin contactos ni tarifas,
      marca Sí, No o Duda y confirma. Al confirmar, la propuesta queda aprobada.</p>
    <div id="scClienteEnlace" data-lc-enlace hidden></div>
    <div class="lc-cuerpo" data-lc-cuerpo></div>`;
  el.addEventListener('click', ev => {
    const b = /** @type {HTMLElement} */ (ev.target).closest('[data-lc]');
    if (!b || !S.x?.id) return;
    if (b.getAttribute('data-lc') === 'actualizar') { void recargar(); return; }
    S.compartir = !S.compartir;
    const caja = /** @type {HTMLElement} */ (el.querySelector('[data-lc-enlace]'));
    if (S.compartir && caja.dataset.propuesta !== String(S.x.id)) {
      caja.dataset.propuesta = String(S.x.id);
      void montarEnlacePublico(caja, { tipo: 'lista', propuestaId: S.x.id });
    }
    pintar();
  });
};

/**
 * Pinta (o esconde) el panel para la propuesta abierta. En A, o sin propuesta guardada, queda escondido y sin
 * escuchar nada. Volver a llamarlo con la misma propuesta no vuelve a suscribir.
 * @param {HTMLElement | null} el @param {any} x la propuesta abierta (SC_ACTUAL) o null
 */
export const pintarListaCliente = (el, x) => {
  if (!el) return;
  const ver = esB() && !!x?.id;
  el.classList.toggle('oculto', !ver);
  if (!ver) {
    if (S.x) { S.apagar(); S.apagar = () => {}; S.x = null; S.pedido++; }
    return;
  }
  armar(el);
  S.el = el;
  if (S.x === x) { pintar(); return; }
  S.apagar(); S.pedido++;
  S.x = x; S.filas = []; S.confirmada_en = null; S.error = ''; S.compartir = false;
  const caja = /** @type {HTMLElement} */ (el.querySelector('[data-lc-enlace]'));
  caja.innerHTML = ''; delete caja.dataset.propuesta;
  S.apagar = escucharRespuestasLista(x.id, () => { void recargar(); });
  void recargar();
};
