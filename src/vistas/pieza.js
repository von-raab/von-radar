// S96 · El panel de una pieza comprometida: la aprobación de contenido. Se abre desde el chip de estado de
// "Piezas comprometidas" (vistas/plan.js) en una campaña que pide aprobación, y desde "Para revisar" y "Cambios
// pedidos" de Mi día. Es un <dialog> modal lateral (#piezaPanel, en index.html): atrapa el foco, Esc cierra y el foco
// vuelve a lo que lo abrió.
//   * Link del borrador (Drive, WeTransfer, Frame.io…): se guarda en la pieza y se abre con urlSegura en otra pestaña.
//   * Las acciones del estado (calculo/aprobacion.js: Enviar a revisión, Pedir cambios, Aprobar, Reabrir). La que no
//     puede avanzar lo dice al lado (sin borrador; sin comentario al pedir cambios o reabrir).
//   * Los comentarios en dos pestañas, "Con el cliente" e "Internos" (por defecto, Internos): lo que se escribe queda en
//     la pestaña que se ve, y cada comentario dice dónde quedó. S103 (P8): un borrador por pestaña, así lo escrito en
//     Internos nunca termina en el enlace del cliente; en la del cliente, junto a los botones, "Lo verá el cliente".
//     "Copiar para el creador" copia el último pedido de cambios con el link del borrador.
//   * S103 (C4): cambiar el link de una pieza aprobada la vuelve a Por revisar (lo hace la base y el panel lo dice antes);
//     Deshacer devuelve el link y el estado.
// Cada cambio pasa por el indicador (ui/guardado.js) y avisa con Deshacer (una entrada): un cambio de estado vuelve al
// anterior si nadie la movió después (la base lo revisa: volver_estado_pieza) y se lleva su comentario; borrar un
// comentario suelto propio lo vuelve a escribir. La base decide
// qué transición vale (cambiar_estado_pieza); acá se avisa antes lo que se sabe que no va a pasar.
import { esc, fechaTxt, fechaHora, urlSegura } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { copiarBtn } from '../ui/copiar.js';
import { guardando } from '../ui/guardado.js';
import { avisar } from '../ui/avisos.js';
import { T, PID, YO, todasCampanas } from '../app/estado.js';
import { textoAviso } from '../calculo/avisos.js';
import { accionesPosibles, textoEstado, sinAprobar, comentariosDe, dondeQuedo, paraElCreador, queEstadoPieza,
  borradorValido, COMENTARIO_MAX, BORRADOR_MAX, hayQueReleer } from '../calculo/aprobacion.js';
import { cambiarEstadoPieza, volverEstadoPieza, ponerBorrador, leerComentarios, comentar, borrarComentario } from '../datos/aprobacion.js';
import { leerEquipo, equipoYaLeido } from '../datos/responsables.js';
import { recordarFoco, volverFoco } from '../ui/foco.js';

/** @typedef {import('../calculo/aprobacion.js').ComentarioPieza} ComentarioPieza */

/** La pieza abierta (su id en T.plan) o null. @type {number | null} */ let ABIERTA = null;
/** Los comentarios de la pieza abierta. @type {ComentarioPieza[]} */ let COMENTARIOS = [];
let estadoCom = /** @type {'leyendo' | 'ok' | 'error'} */ ('leyendo');
let PESTANA = /** @type {'internos' | 'cliente'} */ ('internos');
/** S103 (P8): lo escrito y no enviado, por pestaña. @type {{internos: string, cliente: string}} */
let BORRADOR = { internos: '', cliente: '' };
/** La pestaña cuyo campo está pintado ahora (de quién es lo que tiene escrito). @type {'internos' | 'cliente' | null} */
let PINTADA = null;
/** La pieza cuyo panel está pintado ahora (de cuál es el link escrito en #pzBorrador). @type {number | null} */
let PINTADA_ID = null;
let OCUPADO = false;
/** S97: cómo estaba la pieza abierta la última vez que se leyeron sus comentarios. @type {any} */ let VISTA = null;
/** @type {ReturnType<typeof recordarFoco>} */ let volver = null;

const NO_COMENTARIO = { cambios: 'Escribe qué hay que cambiar para pedir cambios.', reabrir: 'Escribe por qué la reabres.' };
/** El aviso de cada transición. */
const ACCION_DE = { por_revisar: 'pieza-a-revision', cambios: 'pieza-cambios', aprobada: 'pieza-aprobada' };

/* ---------- lo que hay en memoria ---------- */
/** @param {number} id */
const filaDe = id => /** @type {any} */ (T.plan.find(f => f.id === id) || null);
/** @param {any} fila */
const ponerFila = fila => { const x = filaDe(fila.id); if (x) Object.assign(x, fila); else T.plan.push({ ...fila }); };
const arroba = (/** @type {any} */ f) => {
  const p = PID.get(f?.persona_id);
  return '@' + String(p?.u ?? '').trim().replace(/^@+/, '');
};
const nombreDe = (/** @type {any} */ f) => `${f.formato || 'Pieza'} de ${arroba(f)}`;
const campanaDe = (/** @type {any} */ f) => todasCampanas().find(c => c.id === f?.campana_id) || null;
const avisarCambio = () => {
  document.dispatchEvent(new CustomEvent('radar:pieza'));   // vistas/plan.js repinta la sección
  document.dispatchEvent(new CustomEvent('radar:plan'));    // Mi día y el número de la barra
};
const quien = (/** @type {ComentarioPieza} */ c) => {
  if (c.origen === 'cliente') return 'El cliente';
  if (c.autor && c.autor === YO.id) return 'Tú';
  return (equipoYaLeido() || []).find(m => m.user_id === c.autor)?.nombre || 'Alguien del equipo';
};
const nombreUsuario = (/** @type {string | null | undefined} */ uid) => (!uid ? '' : uid === YO.id ? 'ti'
  : (equipoYaLeido() || []).find(m => m.user_id === uid)?.nombre || 'alguien del equipo');

/* ---------- el HTML ---------- */
const comentarioHTML = (/** @type {ComentarioPieza} */ c) => `<li class="pz-com${c.interno ? ' interno' : ''}">
    <div class="pz-com-cab"><b>${esc(quien(c))}</b>${c.creado ? ` <span class="pz-cuando">${esc(fechaHora(c.creado))}</span>` : ''}
      <span class="pz-donde">${esc(dondeQuedo(c))}</span>${c.accion === 'cambios' ? '<span class="pz-acc cambios">Pidió cambios</span>'
        : c.accion === 'aprobada' ? '<span class="pz-acc aprobada">Aprobó</span>' : ''}</div>
    <p class="pz-com-txt">${esc(c.texto)}</p>
    ${c.autor && c.autor === YO.id && c.origen !== 'cliente' && !c.accion ? `<button type="button" class="lnk pz-borrar" data-accion="pieza-borrar-com"
      data-id="${c.id}" aria-label="Borrar tu comentario del ${esc(c.creado ? fechaHora(c.creado) : '')}">Borrar</button>` : ''}
  </li>`;

const tabHTML = (/** @type {'cliente' | 'internos'} */ clave, rotulo, n) => `<button type="button" role="tab" id="pzTab-${clave}"
    aria-controls="pzLista" aria-selected="${PESTANA === clave}" tabindex="${PESTANA === clave ? 0 : -1}" data-accion="pieza-pestana"
    data-pestana="${clave}">${rotulo}${n ? ` <span class="pz-n">${n}</span>` : ''}</button>`;

const revisadoTxt = (/** @type {any} */ f) => {
  if (!f.revisado_en || !['cambios', 'aprobada'].includes(f.estado)) return '';
  const quienFue = nombreUsuario(f.revisado_por);
  return `${f.estado === 'aprobada' ? 'Aprobada' : 'Cambios pedidos'}${quienFue ? ` por ${quienFue}` : ''} el ${fechaHora(f.revisado_en)}`;
};

/**
 * El panel de una pieza: estado, borrador, acciones y comentarios. Puro respecto de la base (lo que lee está en memoria).
 * @param {any} f la fila de piezas_plan @param {readonly ComentarioPieza[]} comentarios
 */
export const panelHTML = (f, comentarios) => {
  const c = campanaDe(f);
  const lista = comentariosDe(comentarios, PESTANA);
  const nCli = comentariosDe(comentarios, 'cliente').length, nInt = comentariosDe(comentarios, 'internos').length;
  const posibles = accionesPosibles(f.estado || 'pendiente', { tieneBorrador: !!f.borrador_link });
  const copiar = paraElCreador(f, comentarios);
  const rev = revisadoTxt(f);
  const vacio = estadoCom === 'leyendo' ? 'Leyendo los comentarios…'
    : estadoCom === 'error' ? '' : PESTANA === 'internos' ? 'Sin comentarios internos. Lo que escribas acá lo ve solo el equipo.'
      : 'Sin comentarios con el cliente. Lo que escribas acá lo verá el cliente en su enlace.';
  return `<div class="pz-cab">
      <div class="pz-tits"><h2 id="piezaTit" tabindex="-1">${esc(nombreDe(f))}</h2>
        <p class="pz-sub">${esc([c?.nombre || 'Campaña', f.fecha ? fechaTxt(f.fecha) : 'sin fecha'].join(' · '))}</p></div>
      <button type="button" class="pz-x" data-accion="pieza-cerrar" aria-label="Cerrar">✕</button>
    </div>
    <div class="pz-cuerpo">
      <p class="pz-estado"><span class="pz-chip e-${esc(sinAprobar(f) ? 'sin_aprobar' : f.estado || 'pendiente')}">${esc(textoEstado(f))}</span>${
        rev ? `<span class="pz-rev">${esc(rev)}</span>` : ''}</p>
      <section class="pz-sec" aria-labelledby="pzBorTit">
        <h3 id="pzBorTit">Link del borrador</h3>
        <form class="pz-borrador" data-pieza-borrador novalidate>
          <label for="pzBorrador" class="pz-et">Drive, WeTransfer, Frame.io o el link que abra el borrador</label>
          <div class="pz-fila">
            <input id="pzBorrador" class="pz-campo" type="url" name="link" inputmode="url" autocomplete="off" maxlength="${BORRADOR_MAX}"
              placeholder="https://…" value="${esc(f.borrador_link || '')}"${f.estado === 'publicada' ? ' readonly' : ''}${
                f.estado === 'aprobada' ? ' aria-describedby="pzBorNota"' : ''}>
            ${f.estado === 'publicada' ? '' : `<button type="submit" class="pbtn sec chico">${f.borrador_link ? 'Cambiar link' : 'Guardar link'}</button>`}
          </div>
          ${f.estado === 'aprobada' ? '<p class="pz-nota" id="pzBorNota">Cambiar el link la vuelve a Por revisar.</p>' : ''}
          <p class="pz-err" id="pzBorErr"></p>
        </form>
        ${f.borrador_link ? `<a class="pz-abrir" href="${esc(urlSegura(f.borrador_link))}" target="_blank" rel="noopener noreferrer">Abrir el borrador<span aria-hidden="true"> ↗</span></a>` : ''}
      </section>
      <section class="pz-sec" aria-labelledby="pzComTit">
        <h3 id="pzComTit">Comentarios</h3>
        <div class="pz-tabs" role="tablist" aria-label="Comentarios">${tabHTML('cliente', 'Con el cliente', nCli)}${tabHTML('internos', 'Internos', nInt)}</div>
        <div class="pz-panel" role="tabpanel" id="pzLista" aria-labelledby="pzTab-${PESTANA}" tabindex="0">
          ${estadoCom === 'error' ? `<p class="pz-nada" role="alert">No se pudieron leer los comentarios.
            <button type="button" class="lnk" data-accion="pieza-releer">Reintentar</button></p>`
            : lista.length ? `<ul class="pz-coms">${lista.map(comentarioHTML).join('')}</ul>` : `<p class="pz-nada">${vacio}</p>`}
        </div>
        <form class="pz-escribir" data-pieza-escribir novalidate>
          <label for="pzTexto" class="pz-et">${PESTANA === 'internos' ? 'Comentario interno (solo el equipo)' : 'Comentario para el cliente'}</label>
          <textarea id="pzTexto" class="pz-campo" name="texto" rows="3" maxlength="${COMENTARIO_MAX}"></textarea>
          <p class="pz-err" id="pzTextoErr"></p>
          <div class="pz-acciones">
            ${posibles.map(a => {
              const reabrir = f.estado === 'aprobada';
              const pide = a.comentario === 'obligatorio';
              const clave = reabrir ? 'reabrir' : a.a;
              return `<button type="button" class="pbtn chico${a.a === 'cambios' ? ' sec' : ''}" data-accion="pieza-pasar"
                data-estado="${a.a}" data-pide="${pide ? clave : ''}"${!a.listo || pide ? ' aria-disabled="true"' : ''}
                aria-describedby="pzPorQue-${esc(a.a)}"${OCUPADO ? ' disabled' : ''}>${esc(a.rotulo)}</button>`;
            }).join('')}
            <button type="submit" class="pbtn sec chico" data-pieza-comentar${OCUPADO ? ' disabled' : ''}>Solo comentar</button>
            ${PESTANA === 'cliente' ? '<span class="pz-ve-cliente">Lo verá el cliente</span>' : ''}
          </div>
          ${posibles.map(a => {
            const pide = a.comentario === 'obligatorio';
            const motivo = !a.listo ? a.motivo : pide ? NO_COMENTARIO[f.estado === 'aprobada' ? 'reabrir' : 'cambios'] : '';
            return `<p class="pz-porque" id="pzPorQue-${esc(a.a)}" data-porque="${esc(a.a)}"${motivo ? '' : ' hidden'}>${esc(motivo)}</p>`;
          }).join('')}
        </form>
        ${copiar ? `<button type="button" class="pbtn sec chico pz-copiar" data-accion="pieza-copiar">Copiar para el creador</button>` : ''}
      </section>
    </div>`;
};

const dialogo = () => /** @type {HTMLDialogElement | null} */ ($('piezaPanel'));
const abierto = () => !!dialogo()?.open && ABIERTA != null;

/**
 * Lo escrito en el campo del link del borrador y todavía sin guardar (distinto de lo que se pintó), o null. Un
 * repintado del panel (llegan los comentarios, un cambio en vivo) no lo pisa con el link de la base: si no, "Guardar
 * link" no guardaba nada y no avisaba (falla 4 de la tercera corrida de la CI de v5).
 * @param {{value: string, defaultValue: string, readOnly?: boolean} | null | undefined} campo
 * @returns {string | null}
 */
export const borradorEscrito = campo => (campo && !campo.readOnly && campo.value !== campo.defaultValue ? campo.value : null);

/** Repinta el panel y deja el foco donde estaba (o en `foco`). */
const pintar = (foco = null) => {
  const dlg = dialogo(), cuerpo = $('piezaCuerpo');
  if (!dlg || !cuerpo || ABIERTA == null) return;
  const f = filaDe(ABIERTA);
  if (!f) { cerrarPieza(); return; }
  const a = document.activeElement;
  // S103 (P8): lo escrito queda en la pestaña donde se escribió; el campo nuevo muestra el de la pestaña que se ve
  const previo = /** @type {HTMLTextAreaElement | null} */ (cuerpo.querySelector('#pzTexto'));
  if (previo && PINTADA) BORRADOR[PINTADA] = previo.value;
  // el link que se está escribiendo, solo en la misma pieza (al abrir otra, el campo parte con el suyo)
  const link = PINTADA_ID === ABIERTA ? borradorEscrito(/** @type {HTMLInputElement | null} */ (cuerpo.querySelector('#pzBorrador'))) : null;
  const sel = foco || (a instanceof HTMLElement && cuerpo.contains(a) ? (a.id ? `#${CSS.escape(a.id)}`
    : a.dataset.accion ? `[data-accion="${a.dataset.accion}"]${a.dataset.estado ? `[data-estado="${a.dataset.estado}"]` : ''}` : null) : null);
  cuerpo.innerHTML = panelHTML(f, COMENTARIOS);
  PINTADA_ID = ABIERTA;
  const bor = /** @type {HTMLInputElement | null} */ (cuerpo.querySelector('#pzBorrador'));
  if (bor && link != null && !bor.readOnly) bor.value = link;
  const ta = /** @type {HTMLTextAreaElement | null} */ (cuerpo.querySelector('#pzTexto'));
  PINTADA = ta ? PESTANA : null;
  if (ta && BORRADOR[PESTANA]) { ta.value = BORRADOR[PESTANA]; marcarListos(); }
  if (sel) /** @type {HTMLElement | null} */ (cuerpo.querySelector(sel) || cuerpo.querySelector('#piezaTit'))?.focus({ preventScroll: true });
};

/** Con texto escrito, Pedir cambios y Reabrir dejan de estar trabados (y su porqué se va). */
const marcarListos = () => {
  const cuerpo = $('piezaCuerpo'); if (!cuerpo) return;
  const hay = !!/** @type {HTMLTextAreaElement | null} */ (cuerpo.querySelector('#pzTexto'))?.value.trim();
  cuerpo.querySelectorAll('[data-accion="pieza-pasar"][data-pide]').forEach(b => {
    const btn = /** @type {HTMLButtonElement} */ (b);
    if (!btn.dataset.pide) return;
    if (hay) btn.removeAttribute('aria-disabled'); else btn.setAttribute('aria-disabled', 'true');
    const p = /** @type {HTMLElement | null} */ (cuerpo.querySelector(`[data-porque="${btn.dataset.estado}"]`));
    if (p) p.hidden = hay;
  });
};

/* ---------- leer ---------- */
const leer = async (id) => {
  estadoCom = 'leyendo';
  const f = filaDe(id); VISTA = f ? { estado: f.estado, revisado_en: f.revisado_en, updated_at: f.updated_at } : null;
  try {
    const l = await leerComentarios(id);
    if (ABIERTA !== id) return;
    COMENTARIOS = l; estadoCom = 'ok';
  } catch { if (ABIERTA === id) estadoCom = 'error'; }
  if (ABIERTA === id) pintar();
};

/**
 * Abre el panel de una pieza.
 * @param {number} id la pieza comprometida (piezas_plan.id)
 */
export const abrirPieza = id => {
  const dlg = dialogo();
  if (!dlg || !filaDe(id)) return;
  if (ABIERTA !== id) { COMENTARIOS = []; PESTANA = 'internos'; BORRADOR = { internos: '', cliente: '' }; PINTADA = null; }
  ABIERTA = id;
  if (!dlg.open) { volver = recordarFoco(document.activeElement); dlg.showModal(); }
  sfx('click');
  pintar('#piezaTit');
  if (!equipoYaLeido()) leerEquipo().then(() => { if (abierto()) pintar(); }, () => {});
  void leer(id);
};
/** Cierra el panel; el foco vuelve a lo que lo abrió. */
export const cerrarPieza = () => { const dlg = dialogo(); if (dlg?.open) dlg.close(); };

/* ---------- cambiar el estado ---------- */
/**
 * Pasa una pieza a otro estado, con el comentario que lo acompaña (en la pestaña que se ve). Lo que se sabe que la base
 * no va a aceptar (sin borrador; sin comentario al pedir cambios o reabrir) no se manda: devuelve el porqué. Si se
 * guarda, avisa con Deshacer.
 * @param {number} id @param {'por_revisar' | 'cambios' | 'aprobada'} estado @param {{texto: string, interno: boolean}} o
 * @returns {Promise<{ok: boolean, motivo?: string}>}
 */
export const pasarA = async (id, estado, { texto, interno }) => {
  const f = filaDe(id); if (!f) return { ok: false, motivo: 'Esa pieza ya no está.' };
  const antes = f.estado || 'pendiente';
  const accion = accionesPosibles(antes, { tieneBorrador: !!f.borrador_link }).find(a => a.a === estado);
  if (!accion) return { ok: false, motivo: 'La pieza cambió de estado mientras tanto.' };
  if (!accion.listo) return { ok: false, motivo: accion.motivo };
  const t = String(texto ?? '').trim();
  if (accion.comentario === 'obligatorio' && !t) return { ok: false, motivo: NO_COMENTARIO[antes === 'aprobada' ? 'reabrir' : 'cambios'] };
  const r = await guardando(cambiarEstadoPieza(id, estado, t || null, interno), 'la pieza', { id });
  if (!r.ok) { sfx('nada'); return { ok: false, motivo: r.error?.message }; }
  ponerFila(r.valor.pieza);
  if (r.valor.comentario && ABIERTA === id) COMENTARIOS = [...COMENTARIOS, r.valor.comentario];
  avisarCambio();
  sfx(estado === 'aprobada' ? 'listo' : 'tick');
  const comentarioId = r.valor.comentario?.id ?? null;
  const que = queEstadoPieza(PID.get(f.persona_id)?.u, f.formato, estado);
  avisar(textoAviso(antes === 'aprobada' ? 'pieza-reabierta' : ACCION_DE[estado], nombreDe(f)), { que, deshacer: async () => {
    const x = filaDe(id);
    if (!x) return { ok: false, motivo: 'Esa pieza ya no está.' };
    if (x.estado !== estado) return { ok: false, motivo: 'Alguien la movió después: queda como esa persona la dejó.' };
    const r2 = await guardando(volverEstadoPieza(id, estado, antes, comentarioId), 'la pieza', { id });
    if (!r2.ok) return r2.error?.motivo ? { ok: false, motivo: r2.error.message } : false;
    ponerFila(r2.valor);
    if (comentarioId != null) COMENTARIOS = COMENTARIOS.filter(c => c.id !== comentarioId);
    avisarCambio();
    if (abierto() && ABIERTA === id) pintar();
    return true;
  } });
  return { ok: true };
};

/* ---------- el borrador ---------- */
/**
 * Guarda el link del borrador de la pieza abierta. S103 (C4): en una aprobada, la base la vuelve a Por revisar (la
 * aprobación era del link de antes) y el aviso lo dice; Deshacer devuelve el link y la deja aprobada otra vez (si nadie
 * la movió después). Una sola entrada de Deshacer.
 * @param {HTMLFormElement} form
 */
export const guardarBorradorPieza = async form => {
  const id = ABIERTA; if (id == null) return;
  const f = filaDe(id); if (!f) return;
  const inp = /** @type {HTMLInputElement} */ (form.elements.namedItem('link'));
  const err = /** @type {HTMLElement | null} */ (form.querySelector('#pzBorErr'));
  const nota = f.estado === 'aprobada' ? 'pzBorNota' : '';
  const link = inp.value.trim();
  // Revisión v5.1: por revisar o aprobada, la pieza no se queda sin borrador (la base tampoco lo deja: falta_borrador)
  const sinLink = !link && ['por_revisar', 'aprobada'].includes(f.estado);
  const mal = sinLink ? 'Una pieza por revisar o aprobada necesita su link: pega el nuevo en vez de borrarlo.'
    : link && !borradorValido(link) ? 'El link tiene que empezar con https:// (o http://) y no llevar espacios.' : '';
  if (err) err.textContent = mal;
  if (mal) {
    inp.setAttribute('aria-invalid', 'true'); inp.setAttribute('aria-describedby', `pzBorErr${nota ? ` ${nota}` : ''}`);
    inp.focus(); sfx('nada'); return;
  }
  inp.removeAttribute('aria-invalid');
  if (nota) inp.setAttribute('aria-describedby', nota); else inp.removeAttribute('aria-describedby');
  const antes = f.borrador_link ?? null;
  const estadoAntes = f.estado;
  if ((link || null) === antes) return;
  const r = await guardando(ponerBorrador(id, link || null), 'el link del borrador', { id, reintentar: () => { void guardarBorradorPieza(form); } });
  if (!r.ok) { sfx('nada'); return; }
  ponerFila(r.valor);
  const reabrio = estadoAntes === 'aprobada' && r.valor?.estado === 'por_revisar';
  avisarCambio();
  sfx('tick');
  if (abierto() && ABIERTA === id) pintar('#pzBorrador');
  avisar(textoAviso(reabrio ? 'borrador-a-revision' : 'borrador-pieza', nombreDe(f)), { que: `borrador del ${nombreDe(f)}`, deshacer: async () => {
    const x = filaDe(id);
    if (!x) return { ok: false, motivo: 'Esa pieza ya no está.' };
    if ((x.borrador_link ?? null) !== (link || null)) return { ok: false, motivo: 'Alguien cambió el link después: queda como esa persona lo dejó.' };
    if (reabrio && x.estado !== 'por_revisar') return { ok: false, motivo: 'Alguien la movió después: queda como esa persona la dejó.' };
    const r2 = await guardando(ponerBorrador(id, antes), 'el link del borrador', { id });
    if (!r2.ok) return false;
    ponerFila(r2.valor);
    if (reabrio) {   // primero el link (así no vuelve a revisión) y después el estado
      const r3 = await guardando(volverEstadoPieza(id, 'por_revisar', 'aprobada', null), 'la pieza', { id });
      if (!r3.ok) { avisarCambio(); return r3.error?.motivo ? { ok: false, motivo: r3.error.message } : false; }
      ponerFila(r3.valor);
    }
    avisarCambio();
    if (abierto() && ABIERTA === id) pintar();
    return true;
  } });
};

/* ---------- comentar ---------- */
const errorTexto = (/** @type {string} */ t) => {
  const cuerpo = $('piezaCuerpo'); if (!cuerpo) return;
  const ta = /** @type {HTMLTextAreaElement | null} */ (cuerpo.querySelector('#pzTexto'));
  const err = cuerpo.querySelector('#pzTextoErr');
  if (err) err.textContent = t;
  if (!ta) return;
  if (t) { ta.setAttribute('aria-invalid', 'true'); ta.setAttribute('aria-describedby', 'pzTextoErr'); ta.focus(); }
  else { ta.removeAttribute('aria-invalid'); ta.removeAttribute('aria-describedby'); }
};
const soloComentar = async () => {
  const id = ABIERTA; if (id == null || OCUPADO) return;
  const ta = /** @type {HTMLTextAreaElement | null} */ ($('piezaCuerpo')?.querySelector('#pzTexto') || null);
  const texto = ta?.value.trim() || '';
  if (!texto) { errorTexto('Escribe el comentario antes de guardarlo.'); sfx('nada'); return; }
  errorTexto('');
  OCUPADO = true;
  const interno = PESTANA === 'internos';
  const r = await guardando(comentar(id, texto, interno), 'el comentario', { id });
  OCUPADO = false;
  if (!r.ok) { sfx('nada'); if (abierto()) pintar('#pzTexto'); return; }
  const nuevo = r.valor;
  if (ABIERTA === id) COMENTARIOS = [...COMENTARIOS, nuevo];
  if (ta) ta.value = '';
  sfx('mas');
  if (abierto() && ABIERTA === id) pintar('#pzTexto');
  const f = filaDe(id);
  avisar(textoAviso('comentar-pieza', interno ? 'interno' : 'con el cliente'), { que: `comentario en el ${f ? nombreDe(f) : 'la pieza'}`,
    deshacer: async () => {
      const r2 = await guardando(borrarComentario(nuevo.id), 'el comentario', { id: nuevo.id });
      if (!r2.ok) return r2.error?.tipo === 'permiso' ? { ok: false, motivo: 'Ese comentario ya no está.' } : false;
      COMENTARIOS = COMENTARIOS.filter(c => c.id !== nuevo.id);
      if (abierto() && ABIERTA === id) pintar();
      return true;
    } });
};

/**
 * Borra un comentario suelto propio. Avisa con Deshacer (una entrada), que lo vuelve a escribir con el mismo texto en
 * la misma pestaña (queda con la hora de ahora). Los que vinieron con un cambio de estado no se borran sueltos: los
 * saca el Deshacer de ese cambio (el trigger de la base no deja volver a crearlos fuera del flujo).
 * @param {number} cid
 */
export const borrarComentarioPieza = async cid => {
  const id = ABIERTA; if (id == null) return;
  const c = COMENTARIOS.find(x => x.id === cid); if (!c || c.accion) return;
  COMENTARIOS = COMENTARIOS.filter(x => x.id !== cid);
  pintar('#pzTexto');
  const r = await guardando(borrarComentario(cid), 'el comentario', { id: cid });
  if (!r.ok) { sfx('nada'); COMENTARIOS = [...COMENTARIOS, c]; if (abierto()) pintar(); return; }
  sfx('menos');
  const f = filaDe(id);
  avisar(textoAviso('borrar-comentario-pieza', c.interno ? 'interno' : 'con el cliente'), {
    que: `borrar el comentario en el ${f ? nombreDe(f) : 'la pieza'}`,
    deshacer: async () => {
      if (!filaDe(id)) return { ok: false, motivo: 'Esa pieza ya no está.' };
      const r2 = await guardando(comentar(id, c.texto, !!c.interno), 'el comentario', { id });
      if (!r2.ok) return false;
      if (ABIERTA === id) COMENTARIOS = [...COMENTARIOS, r2.valor];
      if (abierto() && ABIERTA === id) pintar();
      return true;
    } });
};

/* ---------- montar ---------- */
/** Los clics y teclas del panel. vistas/plan.js lo llama en su montarPlan(). */
export const montarPieza = () => {
  acciones({
    'pieza-abrir': el => abrirPieza(Number(el.dataset.id)),
    'pieza-cerrar': () => { sfx('menos'); cerrarPieza(); },
    'pieza-pestana': el => {
      const p = el.dataset.pestana === 'cliente' ? 'cliente' : 'internos';
      if (p === PESTANA) return;
      PESTANA = p; sfx('tick'); pintar(`#pzTab-${p}`);
    },
    'pieza-pasar': async el => {
      const id = ABIERTA; if (id == null || OCUPADO) return;
      const ta = /** @type {HTMLTextAreaElement | null} */ ($('piezaCuerpo')?.querySelector('#pzTexto') || null);
      const estado = /** @type {'por_revisar' | 'cambios' | 'aprobada'} */ (el.dataset.estado);
      OCUPADO = true;
      const r = await pasarA(id, estado, { texto: ta?.value || '', interno: PESTANA === 'internos' });
      OCUPADO = false;
      if (!r.ok) {
        if (r.motivo && el.dataset.pide && !ta?.value.trim()) errorTexto(r.motivo);
        else { const p = /** @type {HTMLElement | null} */ ($('piezaCuerpo')?.querySelector(`[data-porque="${estado}"]`) || null);
          if (p && r.motivo) { p.textContent = r.motivo; p.hidden = false; } }
        sfx('nada');
        return;
      }
      if (ta) ta.value = '';
      if (abierto() && ABIERTA === id) pintar('#piezaTit');
    },
    'pieza-copiar': el => {
      const f = ABIERTA != null ? filaDe(ABIERTA) : null; if (!f) return;
      sfx('tick');
      void copiarBtn(el, paraElCreador(f, COMENTARIOS), { ok: '✓ Copiado para el creador' });
    },
    'pieza-borrar-com': el => { void borrarComentarioPieza(Number(el.dataset.id)); },
    'pieza-releer': () => { if (ABIERTA != null) { estadoCom = 'leyendo'; pintar(); void leer(ABIERTA); } },
  });
  const dlg = dialogo();
  if (!dlg) return;
  dlg.addEventListener('close', () => {
    ABIERTA = null; COMENTARIOS = []; OCUPADO = false; VISTA = null; BORRADOR = { internos: '', cliente: '' }; PINTADA = null;
    PINTADA_ID = null;
    // el chip que lo abrió, o el que lo reemplazó si la campaña se repintó mientras tanto (ui/foco.js)
    volverFoco(volver);
    volver = null;
  });
  dlg.addEventListener('click', e => { if (e.target === dlg) cerrarPieza(); });
  dlg.addEventListener('input', e => {
    const t = e.target;
    if (t instanceof HTMLTextAreaElement && t.id === 'pzTexto') { marcarListos(); if (t.value.trim()) errorTexto(''); }
  });
  dlg.addEventListener('submit', e => {
    const t = e.target;
    if (!(t instanceof HTMLFormElement)) return;
    e.preventDefault();
    if (t.matches('[data-pieza-borrador]')) void guardarBorradorPieza(t);
    else if (t.matches('[data-pieza-escribir]')) void soloComentar();
  });
  // las pestañas con las flechas (el patrón de tablist)
  dlg.addEventListener('keydown', e => {
    const t = e.target;
    if (!(t instanceof HTMLElement) || t.getAttribute('role') !== 'tab' || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    PESTANA = e.key === 'Home' ? 'cliente' : e.key === 'End' ? 'internos' : PESTANA === 'internos' ? 'cliente' : 'internos';
    pintar(`#pzTab-${PESTANA}`);
  });
  // lo que cambia en vivo (otra persona movió la pieza)
  document.addEventListener('radar:datos', () => {
    if (!abierto()) return;
    pintar();
    // S97: si la pieza cambió en la base (el cliente aprobó o pidió cambios desde su enlace), sus comentarios también
    if (ABIERTA != null && hayQueReleer(VISTA, filaDe(ABIERTA))) void leer(ABIERTA);
  });
};
