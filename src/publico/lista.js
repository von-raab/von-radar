// S54 · La lista para el cliente: /p/lista/<token> (docs/historia/PRD-v3-tipo-lefty.md §2 fila 2).
//
// main.js ya validó el enlace y pintó el título; acá va el contenido en #pubContenido. El cliente ve los creadores
// elegidos (iniciales, usuario, red, seguidores, ER, tramo, audiencia y el porqué del equipo) —nunca contacto ni tarifas:
// la RPC lista_publica no los devuelve— y marca Sí / No / Duda con un comentario. Cada cambio se guarda al tiro
// (responder_lista) y la tarjeta dice "Guardando…", "Guardado" o "No se guardó · Reintentar". Arriba, el resumen; abajo,
// "Confirmar selección" (confirmar_lista) cuando ya respondió a todos. Si el enlace deja de servir mientras está
// abierto (lo revocaron, venció), la página lo dice y deja de aceptar cambios.
// S77: si la base frena una respuesta (demasiadas_respuestas, "Vas muy rápido"), la tarjeta vuelve a lo que sí está
// guardado y "Reintentar" vuelve a mandar lo que se tocó; con una respuesta sin guardar no se confirma.
// Si el equipo saca a un creador de la propuesta con la lista abierta (persona_ajena), su tarjeta lo dice, se apaga y
// deja de contar para confirmar. El pie se vuelve a pintar después de cada guardado.
// S105: el resumen de arriba no es región viva (se leería entero en cada toque); "Selección confirmada" se anuncia en
// #plVivo (role="status", vacío desde que se pinta). Tras "Volver" el foco va a "Confirmar selección" y tras
// confirmar, al aviso de confirmada.
import '../estilos/publico-lista.css';
import { rpcPublica } from '../datos/cliente-publico.js';
import {
  DECISIONES, DECISION_TXT, COMENTARIO_MAX, normalizarComentario, resumenLista, puedeConfirmar, textoResumen,
  textoAudiencia, cifraCorta, erTexto, inicialesDe, redesDe,
} from '../calculo/listas.js';
import { esc } from '../ui/escape.js';

const RED = { INSTA: 'Instagram', TIK_TOK: 'TikTok', YOUTUBE: 'YouTube', TWEET: 'X' };
// una fecha sola ('2026-11-05') se lee a mediodía local: a medianoche UTC, en Chile caería el día anterior
const fechaLarga = iso => new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso)
  .toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
const ESPERA_COMENTARIO = 700;

/**
 * @typedef {{id: string, usuario: string, red: string|null, redes?: string[], seguidores: number|null, er: number|null,
 *   tramo: string|null, audiencia: any, porque: string|null, decision: string|null, comentario: string|null}} Creador
 */

/** S77: lo que dice la tarjeta si la base frena las respuestas (más de 60 por minuto en este enlace). */
export const VAS_MUY_RAPIDO = 'Vas muy rápido: espera un momento';

/** S77: lo que dice el pie si alguna respuesta quedó sin guardar ("Vas muy rápido" o "No se guardó"). */
export const SIN_GUARDAR = 'Hay respuestas sin guardar: espera un momento y vuelve a intentarlo antes de confirmar.';

/** Lo que dice la tarjeta de un creador que el equipo sacó de la propuesta con la lista abierta (persona_ajena). */
export const FUERA_DE_LA_SELECCION = 'Este creador ya no está en la selección: no hace falta responder.';

/** S75: lo que dice la página si el equipo descartó la propuesta. */
export const NO_DISPONIBLE = 'Esta selección ya no está disponible. Si la necesitas, pídesela a tu contacto en Von Raab.';

// Abierta con la propuesta ya descartada: la página queda como los demás estados malos del enlace (título apagado).
const noDisponible = el => {
  const pub = /** @type {HTMLElement|null} */ (el.closest('#pub'));
  const tit = pub?.querySelector('.pub-tit'); const txt = pub?.querySelector('.pub-txt');
  if (pub) pub.dataset.estado = 'no_disponible';
  if (tit) tit.textContent = 'Esta selección ya no está disponible';
  if (txt) txt.textContent = 'Si la necesitas, pídesela a tu contacto en Von Raab.';
  document.title = 'Esta selección ya no está disponible · Von Raab';
  el.innerHTML = '';
};

/** @param {HTMLElement} el @param {{token: string}} d */
export const pintar = async (el, { token }) => {
  /** @type {{disponible?: boolean, nombre: string, fecha: string|null, confirmada_en: string|null, creadores: Creador[]}} */
  let lista;
  el.innerHTML = '<div class="pl-cargando" aria-hidden="true"><span></span><span></span></div>';
  try {
    lista = await rpcPublica('lista_publica', { p_token: token });
  } catch {
    el.innerHTML = `<p class="pl-aviso" role="alert">No pudimos cargar la lista. Vuelve a intentarlo en un momento.</p>
      <button type="button" class="pub-btn" id="plReintentar">Reintentar</button>`;
    el.querySelector('#plReintentar')?.addEventListener('click', () => { void pintar(el, { token }); });
    return;
  }

  // S75: la propuesta se descartó: la RPC no trae la selección y la página lo dice
  if (lista?.disponible === false) {
    noDisponible(el);
    return;
  }

  const creadores = lista.creadores || [];
  /**
   * Por creador: el estado de su guardado, la fila de guardados, el reloj del comentario, la decisión que la base
   * tiene guardada y, si una respuesta no entró, la decisión que se quiso mandar (S77). 'fuera': el equipo lo sacó
   * de la propuesta con la lista abierta; ya no se guarda ni cuenta para confirmar.
   * @type {Map<string, {estado: ''|'guardando'|'guardado'|'error'|'rapido'|'fuera', cadena: Promise<unknown>, reloj: any, guardada: string|null, pendiente: string|null}>}
   */
  const guardado = new Map(creadores.map(c => [c.id, { estado: '', cadena: Promise.resolve(), reloj: null, guardada: c.decision, pendiente: null }]));
  let cerrado = !!lista.confirmada_en;   // confirmada o enlace inactivo: ya no se cambia nada
  let confirmando = false;               // se está mostrando "¿Confirmas la selección?"
  let enviando = false;                  // S77: se está confirmando en la base (el botón queda quieto mientras tanto)
  // S77: alguna tarjeta quedó sin guardar ("Vas muy rápido" o "No se guardó")
  const sinGuardar = () => [...guardado.values()].some(g => g.estado === 'rapido' || g.estado === 'error');
  // Los que siguen en la selección: el resumen y "Confirmar" no cuentan a los que el equipo sacó
  const vigentes = () => creadores.filter(c => guardado.get(c.id)?.estado !== 'fuera');

  el.innerHTML = `
    <div class="pl-cab">
      <h2 class="pl-nombre">${esc(lista.nombre || 'Propuesta')}</h2>
      ${lista.fecha ? `<p class="pl-fecha">Propuesta del ${esc(fechaLarga(lista.fecha))} · ${creadores.length} ${creadores.length === 1 ? 'creador' : 'creadores'}</p>` : ''}
      <p class="pl-ayuda">Marca <b>Sí</b>, <b>No</b> o <b>Duda</b> en cada creador y, si quieres, déjanos un comentario. Se guarda solo.</p>
    </div>
    <div class="pl-resumen" id="plResumen"></div>
    <p class="pl-sr" id="plVivo" role="status"></p>
    <div class="pl-bloqueo" id="plBloqueo" role="alert" hidden></div>
    <ol class="pl-lista">${creadores.map(tarjeta).join('')}</ol>
    <div class="pl-pie" id="plPie"></div>`;

  const $ = sel => /** @type {HTMLElement} */ (el.querySelector(sel));
  const porId = id => creadores.find(c => c.id === id);
  const tarjetaDe = id => /** @type {HTMLElement|null} */ (el.querySelector(`[data-creador="${CSS.escape(id)}"]`));

  const pintarResumen = () => {
    const r = resumenLista(vigentes());
    const hechos = r.total - r.pendientes;
    $('#plResumen').innerHTML = `
      <div class="pl-cifras">
        <span class="pl-c si"><b>${r.si}</b> sí</span>
        <span class="pl-c no"><b>${r.no}</b> no</span>
        <span class="pl-c duda"><b>${r.duda}</b> duda</span>
        <span class="pl-c falta">${r.pendientes ? `${r.pendientes === 1 ? 'falta 1' : `faltan ${r.pendientes}`}` : 'todos respondidos'}</span>
      </div>
      <div class="pl-barra" role="progressbar" aria-label="Respondidos" aria-valuemin="0" aria-valuemax="${r.total}" aria-valuenow="${hechos}">
        <span style="width:${r.total ? (hechos / r.total) * 100 : 0}%"></span></div>`;
    $('#plResumen').dataset.resumen = textoResumen(r);
    pintarPie();
  };

  const pintarPie = () => {
    const pie = $('#plPie');
    if (lista.confirmada_en) {
      pie.innerHTML = `<div class="pl-confirmada" tabindex="-1"><b>Selección confirmada</b>
        <span>el ${esc(fechaLarga(lista.confirmada_en))}. Gracias: el equipo de Von Raab ya tiene tus respuestas.</span></div>`;
      return;
    }
    if (cerrado) { pie.innerHTML = ''; return; }
    const r = resumenLista(vigentes());
    if (!r.total) { pie.innerHTML = '<p class="pl-nota">Esta propuesta todavía no tiene creadores. Te avisaremos cuando esté lista.</p>'; return; }
    const pendientes = sinGuardar();
    const listo = puedeConfirmar(r) && !pendientes;
    pie.innerHTML = confirmando
      ? `<p class="pl-pregunta">¿Confirmas la selección? Después ya no se pueden cambiar las respuestas.</p>
         <div class="pl-botones">
           <button type="button" class="pub-btn" data-pl="confirmar-si" ${enviando ? 'disabled' : ''}>${enviando ? 'Confirmando…' : 'Sí, confirmar'}</button>
           <button type="button" class="pl-sec" data-pl="confirmar-no" ${enviando ? 'disabled' : ''}>Volver</button>
         </div>`
      : `<button type="button" class="pub-btn pl-confirmar" data-pl="confirmar" ${listo ? '' : 'disabled'}>Confirmar selección</button>
         <p class="pl-nota">${listo ? 'Le avisamos al equipo apenas confirmes.'
           : pendientes ? SIN_GUARDAR
           : `Responde a todos para confirmar (${r.pendientes === 1 ? 'falta 1' : `faltan ${r.pendientes}`}).`}</p>`;
  };
  // Un aviso encima del pie (no se pudo confirmar, hay respuestas sin guardar)
  const avisoPie = texto => {
    const n = document.createElement('p'); n.className = 'pl-aviso'; n.setAttribute('role', 'alert');
    n.textContent = texto;
    $('#plPie').prepend(n);
  };

  const pintarEstado = id => {
    const t = tarjetaDe(id); const g = guardado.get(id);
    if (!t || !g) return;
    const s = /** @type {HTMLElement} */ (t.querySelector('.pl-estado'));
    s.dataset.estado = g.estado;
    s.innerHTML = g.estado === 'guardando' ? 'Guardando…'
      : g.estado === 'guardado' ? 'Guardado'
      : g.estado === 'error' ? 'No se guardó · <button type="button" class="pl-link" data-pl="reintentar">Reintentar</button>'
      : g.estado === 'rapido' ? `${VAS_MUY_RAPIDO} · <button type="button" class="pl-link" data-pl="reintentar">Reintentar</button>`
      : g.estado === 'fuera' ? FUERA_DE_LA_SELECCION
      : '';
  };

  const pintarDecision = id => {
    const t = tarjetaDe(id); const c = porId(id);
    if (!t || !c) return;
    t.dataset.decision = c.decision || '';
    t.querySelectorAll('[data-decision]').forEach(b =>
      b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.decision === c.decision)));
  };

  // El enlace dejó de servir (o ya se confirmó en otra pestaña): se dice y no se aceptan más cambios.
  const bloquear = texto => {
    cerrado = true;
    el.querySelectorAll('.pl-tarjeta button, .pl-tarjeta textarea').forEach(x => { /** @type {any} */ (x).disabled = true; });
    const b = $('#plBloqueo'); b.hidden = !texto; b.textContent = texto;
    pintarPie();
  };
  const revisarEnlace = async () => {
    try {
      const e = await rpcPublica('enlace_publico_estado', { p_token: token, p_tipo: 'lista' });
      if (!e?.valido) { bloquear('Este enlace ya no está activo, así que no podemos guardar más respuestas. Pídele uno nuevo a tu contacto en Von Raab.'); return; }
      const fresca = await rpcPublica('lista_publica', { p_token: token });
      if (fresca?.disponible === false) { bloquear(NO_DISPONIBLE); return; }
      if (fresca?.confirmada_en) { lista.confirmada_en = fresca.confirmada_en; bloquear('Esta selección ya se confirmó.'); }
    } catch { /* sin red: queda el "No se guardó · Reintentar" de la tarjeta */ }
  };

  // El equipo sacó a este creador de la propuesta mientras el cliente tenía la lista abierta: la tarjeta lo dice, deja
  // de aceptar cambios y ya no cuenta para confirmar (si no, "Reintentar" fallaría siempre y no se podría confirmar).
  const sacar = id => {
    const t = tarjetaDe(id); const g = guardado.get(id);
    if (!g) return;
    clearTimeout(g.reloj); g.reloj = null;
    g.estado = 'fuera'; g.pendiente = null;
    if (t) {
      t.dataset.fuera = '1';
      t.querySelectorAll('button, textarea').forEach(x => { /** @type {any} */ (x).disabled = true; });
    }
    pintarResumen();
  };

  // Guarda lo que está en pantalla para ese creador. En fila por creador: dos toques seguidos no se cruzan.
  const guardar = id => {
    const g = guardado.get(id); const c = porId(id);
    if (!g || !c || cerrado || g.estado === 'fuera') return;
    clearTimeout(g.reloj); g.reloj = null;
    g.estado = 'guardando'; pintarEstado(id);
    g.cadena = g.cadena.then(async () => {
      if (g.estado === 'fuera') return;
      const enviada = c.decision;
      try {
        const r = await rpcPublica('responder_lista', {
          p_token: token, p_persona_id: id, p_decision: enviada, p_comentario: normalizarComentario(c.comentario),
        });
        g.estado = 'guardado'; g.pendiente = null;
        // Lo que quedó en la base es lo que se mandó (la respuesta lo confirma). Si mientras viajaba el cliente tocó
        // otra cosa, la pantalla no vuelve atrás: el guardado que sigue en la fila lee c.decision y manda lo nuevo.
        g.guardada = r && typeof r === 'object' && r.decision !== undefined ? r.decision : enviada;
        if (c.decision === enviada) c.decision = g.guardada;
      } catch (e) {
        // S77: la base frena más de 60 respuestas por minuto: el enlace sigue sirviendo, solo hay que esperar. Lo que
        // se tocó no quedó guardado: la tarjeta vuelve a lo guardado (y así no cuenta como respondida) y "Reintentar"
        // lo vuelve a mandar.
        if (/** @type {any} */ (e)?.codigo === 'demasiadas_respuestas') {
          g.estado = 'rapido';
          g.pendiente = enviada;
          if (c.decision === enviada && enviada !== g.guardada) { c.decision = g.guardada; pintarDecision(id); pintarResumen(); }
        } else if (/** @type {any} */ (e)?.codigo === 'persona_ajena') { sacar(id); }
        else { g.estado = 'error'; void revisarEnlace(); }
      }
      pintarEstado(id);
      // el pie depende de si quedó algo sin guardar (con la pregunta de confirmar abierta, la decide "Sí, confirmar")
      if (!confirmando) pintarPie();
    });
  };

  el.addEventListener('click', async ev => {
    const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('button'));
    if (!b || /** @type {HTMLButtonElement} */ (b).disabled) return;
    const id = /** @type {HTMLElement|null} */ (b.closest('[data-creador]'))?.dataset.creador;
    if (b.dataset.decision && id) {
      const c = porId(id); if (!c || cerrado || guardado.get(id)?.estado === 'fuera') return;
      c.decision = b.dataset.decision;
      pintarDecision(id); pintarResumen(); guardar(id);
      return;
    }
    const accion = b.dataset.pl;
    if (accion === 'reintentar' && id) {
      // S77: si lo que se tocó no entró, se vuelve a mandar eso (la tarjeta había vuelto a lo guardado)
      const g = guardado.get(id); const c = porId(id);
      if (g?.pendiente != null && c && !cerrado && c.decision !== g.pendiente) { c.decision = g.pendiente; pintarDecision(id); pintarResumen(); }
      guardar(id); return;
    }
    if (accion === 'confirmar') { confirmando = true; pintarPie(); $('[data-pl="confirmar-si"]')?.focus(); return; }
    if (accion === 'confirmar-no') { confirmando = false; pintarPie(); $('[data-pl="confirmar"]')?.focus(); return; }
    if (accion === 'confirmar-si') {
      enviando = true; pintarPie();
      // primero, que no quede nada guardándose
      await Promise.all([...guardado.entries()].map(([pid, g]) => { if (g.reloj) guardar(pid); return g.cadena; }));
      // S77: con una respuesta sin guardar no se confirma: la base no la tiene y después de confirmar ya no entra
      if (sinGuardar()) {
        enviando = false; confirmando = false; pintarPie();
        avisoPie(`${SIN_GUARDAR} Toca Reintentar en cada tarjeta que lo diga.`);
        /** @type {HTMLElement|null} */ (el.querySelector('.pl-estado [data-pl="reintentar"]'))?.focus();
        return;
      }
      try {
        const r = await rpcPublica('confirmar_lista', { p_token: token });
        lista.confirmada_en = r?.confirmada_en || new Date().toISOString();
        enviando = false; confirmando = false;
        bloquear('');
        $('#plVivo').textContent = 'Selección confirmada';
        $('#plPie').scrollIntoView({ block: 'center', behavior: 'smooth' });
        $('.pl-confirmada')?.focus({ preventScroll: true });
      } catch {
        enviando = false; confirmando = false; pintarPie();
        avisoPie('No se pudo confirmar. Revisa la conexión y vuelve a intentarlo.');
        $('[data-pl="confirmar"]')?.focus();
        void revisarEnlace();
      }
    }
  });

  el.addEventListener('input', ev => {
    const t = /** @type {HTMLTextAreaElement} */ (ev.target);
    if (!t.matches('textarea[data-comentario]')) return;
    const id = /** @type {HTMLElement} */ (t.closest('[data-creador]')).dataset.creador || '';
    const c = porId(id); const g = guardado.get(id);
    if (!c || !g || cerrado || g.estado === 'fuera') return;
    c.comentario = t.value;
    const cuenta = /** @type {HTMLElement|null} */ (t.parentElement?.querySelector('.pl-cuenta'));
    if (cuenta) cuenta.textContent = `${t.value.length}/${COMENTARIO_MAX}`;
    clearTimeout(g.reloj);
    g.reloj = setTimeout(() => guardar(id), ESPERA_COMENTARIO);
  });
  // al salir del comentario se guarda ya, sin esperar
  el.addEventListener('focusout', ev => {
    const t = /** @type {HTMLElement} */ (ev.target);
    if (!t.matches?.('textarea[data-comentario]')) return;
    const id = /** @type {HTMLElement} */ (t.closest('[data-creador]')).dataset.creador || '';
    if (guardado.get(id)?.reloj) guardar(id);
  });

  creadores.forEach(c => pintarDecision(c.id));
  pintarResumen();
  if (lista.confirmada_en) bloquear('');
};

/** La tarjeta de un creador. @param {Creador} c @param {number} i */
const tarjeta = (c, i) => {
  // S64: sin foto (lista_publica no la entrega): siempre las iniciales.
  const ini = esc(inicialesDe(c.usuario));
  const aud = textoAudiencia(c.audiencia);
  // todas sus redes (una persona fundida, con una fila por red, trae varias), la principal primero
  const red = redesDe(c).map(r => RED[r] || r).join(', ');
  return `<li class="pl-tarjeta" data-creador="${esc(c.id)}" style="--i:${Math.min(i, 8)}">
    <div class="pl-quien">
      <span class="pl-foto"><span aria-hidden="true">${ini}</span></span>
      <div class="pl-id">
        <h3 class="pl-usuario">@${esc(c.usuario)}</h3>
        <p class="pl-red">${esc(red)}${c.tramo ? ` · <span class="pl-tramo">${esc(c.tramo)}</span>` : ''}</p>
      </div>
    </div>
    <dl class="pl-datos">
      <div><dt>Seguidores</dt><dd>${esc(cifraCorta(c.seguidores))}</dd></div>
      <div><dt>Engagement</dt><dd>${esc(erTexto(c.er))}</dd></div>
      ${aud ? `<div class="pl-aud"><dt>Audiencia</dt><dd>${esc(aud)}</dd></div>` : ''}
    </dl>
    ${c.porque ? `<p class="pl-porque"><span>Por qué lo elegimos</span>${esc(c.porque)}</p>` : ''}
    <div class="pl-decide" role="group" aria-label="¿Lo quieres para la campaña?">
      ${DECISIONES.map(d => `<button type="button" class="pl-op ${d}" data-decision="${d}" aria-pressed="false">${DECISION_TXT[d]}</button>`).join('')}
    </div>
    <label class="pl-coment">
      <span>Comentario <em>(opcional)</em></span>
      <textarea data-comentario rows="2" maxlength="${COMENTARIO_MAX}" placeholder="Algo que quieras decirnos de este creador">${esc(c.comentario || '')}</textarea>
      <span class="pl-cuenta" aria-hidden="true">${(c.comentario || '').length}/${COMENTARIO_MAX}</span>
    </label>
    <p class="pl-estado" aria-live="polite"></p>
  </li>`;
};
