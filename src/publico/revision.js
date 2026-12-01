// S97 · La revisión del cliente: /p/revision/<token> (docs/historia/slices/S97-aprobacion-enlace-cliente.md, decisión U11).
//
// main.js ya validó el enlace y pintó el título; acá va el contenido en #pubContenido. El cliente, sin cuenta y casi
// siempre en el celular, ve las piezas de una campaña que el equipo le mandó a revisar (revision_publica): creador,
// formato, fecha, "Ver el borrador" (en otra pestaña, solo http/https) y los comentarios que no son internos, con el
// equipo firmando como "Von Raab". En las que están Por revisar elige Aprobar o Pedir cambios (el campo aparece y es
// obligatorio); cada decisión se guarda al tiro (revisar_pieza) y la tarjeta dice "Guardando…", "Guardado", "No se
// guardó · Reintentar" o "Vas muy rápido". Arriba, el resumen ("3 por revisar · 2 aprobadas").
// Si la pieza cambió mientras la miraba (el equipo la movió) o salió de la revisión, la página se pone al día con la
// base; si el enlace dejó de servir, lo dice y deja de aceptar decisiones.
// S105: cada tarjeta tiene dos partes: lo que se repinta (.rv-cuerpo) y el estado del guardado (.rv-estado,
// role="status"), que es siempre el mismo nodo: así "Guardando…" y "No se guardó" se anuncian. Si falla, el foco va a
// "Reintentar".
import '../estilos/publico-revision.css';
import { rpcPublica } from '../datos/cliente-publico.js';
import {
  ROTULO_REVISION, COMENTARIO_MAX_CLIENTE, resumenRevision, textoResumenRevision, ordenarParaRevisar, quienDijo,
  linkBorrador, motivoDecision, textoErrorRevision, lineaPieza,
} from '../calculo/revision.js';
import { inicialesDe } from '../calculo/listas.js';
import { esc } from '../ui/escape.js';

/** @typedef {import('../calculo/revision.js').PiezaRevision} Pieza */
/**
 * Lo que está pasando en cada tarjeta: el campo de "Pedir cambios" abierto, lo escrito, el guardado y su porqué.
 * @typedef {{abierto: boolean, texto: string, estado: ''|'guardando'|'guardado'|'error'|'rapido'|'aviso',
 *   aviso: string, falta: string, ultima: null | {decision: 'aprobada'|'cambios', comentario: string|null}}} Tarjeta
 */

const NO_ACTIVO = 'Este enlace ya no está activo, así que no podemos guardar más decisiones. Pídele uno nuevo a tu contacto en Von Raab.';

const fechaCorta = iso => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });
};

// Abierta con la campaña ya archivada: queda como los demás estados malos del enlace (título apagado).
const noDisponible = el => {
  const pub = /** @type {HTMLElement|null} */ (el.closest('#pub'));
  const tit = pub?.querySelector('.pub-tit'); const txt = pub?.querySelector('.pub-txt');
  if (pub) pub.dataset.estado = 'no_disponible';
  if (tit) tit.textContent = 'Esta revisión ya no está disponible';
  if (txt) txt.textContent = 'Si la necesitas, pídesela a tu contacto en Von Raab.';
  document.title = 'Esta revisión ya no está disponible · Von Raab';
  el.innerHTML = '';
};

/** @param {HTMLElement} el @param {{token: string}} d */
export const pintar = async (el, { token }) => {
  /** @type {{disponible?: boolean, campana?: {nombre?: string, cliente?: string|null}, piezas?: Pieza[]}} */
  let datos;
  el.innerHTML = '<div class="rv-cargando" aria-hidden="true"><span></span><span></span></div>';
  try {
    datos = await rpcPublica('revision_publica', { p_token: token });
  } catch {
    el.innerHTML = `<p class="rv-aviso" role="alert">No pudimos cargar las piezas. Revisa la conexión y vuelve a intentarlo.</p>
      <button type="button" class="pub-btn" id="rvReintentar">Reintentar</button>`;
    el.querySelector('#rvReintentar')?.addEventListener('click', () => { void pintar(el, { token }); });
    return;
  }
  if (datos?.disponible === false) { noDisponible(el); return; }

  /** @type {Pieza[]} */
  const piezas = ordenarParaRevisar(datos?.piezas || []);
  /** @type {Map<number, Tarjeta>} */
  const tarjetas = new Map(piezas.map(p => [p.id, { abierto: false, texto: '', estado: '', aviso: '', falta: '', ultima: null }]));
  let cerrado = false;   // el enlace dejó de servir: ya no se guarda nada

  el.innerHTML = `
    <div class="rv-cab">
      <h2 class="rv-nombre">${esc(datos?.campana?.nombre || 'Campaña')}</h2>
      ${datos?.campana?.cliente ? `<p class="rv-cliente">${esc(datos.campana.cliente)}</p>` : ''}
      <p class="rv-ayuda">Abre cada borrador y dinos si lo apruebas o qué hay que cambiar. Se guarda al tiro.</p>
    </div>
    <p class="rv-resumen" id="rvResumen" aria-live="polite"></p>
    <div class="rv-bloqueo" id="rvBloqueo" role="alert" hidden></div>
    ${piezas.length ? `<ol class="rv-lista">${piezas.map((p, i) =>
      `<li class="rv-tarjeta" data-pieza="${p.id}" data-estado="${esc(p.estado)}" style="--i:${Math.min(i, 8)}"><div class="rv-cuerpo"></div><p class="rv-estado" role="status"></p></li>`).join('')}</ol>`
      : '<p class="rv-vacia">Todavía no hay piezas para revisar. Cuando el equipo te mande una, aparece acá.</p>'}`;

  const $ = sel => /** @type {HTMLElement} */ (el.querySelector(sel));
  const porId = id => piezas.find(p => p.id === id);
  const tarjetaDe = id => /** @type {HTMLElement|null} */ (el.querySelector(`[data-pieza="${CSS.escape(String(id))}"]`));

  const pintarResumen = () => { $('#rvResumen').textContent = textoResumenRevision(resumenRevision(piezas)); };

  const estadoHTML = t => {
    const reintentar = ' · <button type="button" class="rv-link" data-rv="reintentar">Reintentar</button>';
    if (t.estado === 'guardando') return 'Guardando…';
    if (t.estado === 'guardado') return 'Guardado';
    if (t.estado === 'error') return `No se guardó${reintentar}`;
    if (t.estado === 'rapido') return `${esc(textoErrorRevision('demasiadas_respuestas'))}${reintentar}`;
    if (t.estado === 'aviso') return esc(t.aviso);
    return '';
  };

  const cuerpo = (p, t) => {
    const link = linkBorrador(p.borrador_link);
    const usuario = String(p.creador?.usuario || '').replace(/^@+/, '');
    const coms = p.comentarios || [];
    const ocupado = t.estado === 'guardando' || cerrado;
    const decide = p.estado === 'por_revisar' && !t.abierto ? `
      <div class="rv-decide" role="group" aria-label="¿Qué te parece esta pieza?">
        <button type="button" class="rv-op aprobar" data-rv="aprobar"${ocupado ? ' disabled' : ''}>Aprobar</button>
        <button type="button" class="rv-op cambios" data-rv="cambios" aria-expanded="false"${ocupado ? ' disabled' : ''}>Pedir cambios</button>
      </div>` : '';
    const formulario = p.estado === 'por_revisar' && t.abierto ? `
      <form class="rv-form" data-rv-form novalidate>
        <label class="rv-etq" for="rvTexto${p.id}">¿Qué hay que cambiar?</label>
        <textarea id="rvTexto${p.id}" data-rv-texto rows="3" maxlength="${COMENTARIO_MAX_CLIENTE}"
          aria-describedby="rvCuenta${p.id}${t.falta ? ` rvFalta${p.id}` : ''}"${t.falta ? ' aria-invalid="true"' : ''}
          placeholder="Por ejemplo: que se vea el logo al inicio">${esc(t.texto)}</textarea>
        <span class="rv-cuenta" id="rvCuenta${p.id}">${t.texto.length}/${COMENTARIO_MAX_CLIENTE}</span>
        ${t.falta ? `<p class="rv-falta" id="rvFalta${p.id}" role="alert">${esc(t.falta)}</p>` : ''}
        <div class="rv-botones">
          <button type="submit" class="pub-btn"${ocupado ? ' disabled' : ''}>Enviar los cambios</button>
          <button type="button" class="rv-sec" data-rv="cancelar"${t.estado === 'guardando' ? ' disabled' : ''}>Cancelar</button>
        </div>
      </form>` : '';
    const listo = p.estado === 'aprobada' ? '<p class="rv-listo aprobada">Aprobada. Gracias: el creador ya puede publicarla.</p>'
      : p.estado === 'cambios' ? '<p class="rv-listo cambios">Cambios pedidos. Te mandaremos el borrador nuevo para que lo revises.</p>' : '';
    return `
      <div class="rv-quien">
        <span class="rv-ini" aria-hidden="true">${esc(inicialesDe(usuario))}</span>
        <div class="rv-id">
          <h3 class="rv-usuario" tabindex="-1">@${esc(usuario || 'creador')}</h3>
          <p class="rv-linea">${esc(lineaPieza(p))}</p>
        </div>
        <span class="rv-chip ${esc(p.estado)}">${esc(ROTULO_REVISION[p.estado] || p.estado)}</span>
      </div>
      ${link ? `<a class="rv-borrador" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Ver el borrador<span class="rv-sr"> de @${esc(usuario)} (se abre en otra pestaña)</span></a>`
        : '<p class="rv-sinborrador">El borrador todavía no tiene link. Pídeselo a tu contacto en Von Raab.</p>'}
      ${coms.length ? `<ul class="rv-coms" aria-label="Comentarios">${coms.map(c => `
        <li class="rv-com ${c.origen === 'cliente' ? 'tuyo' : ''}"><p class="rv-com-de"><b>${esc(quienDijo(c.origen))}</b>${
          fechaCorta(c.creado) ? ` · ${esc(fechaCorta(c.creado))}` : ''}</p><p class="rv-com-txt">${esc(c.texto)}</p></li>`).join('')}</ul>` : ''}
      ${listo}${decide}${formulario}`;
  };

  /** Lo último que se escribió en el estado de cada tarjeta: si no cambió, no se reescribe (no se vuelve a anunciar). */
  const ultimoEstado = new Map();
  const pintarTarjeta = (id, foco = '') => {
    const nodo = tarjetaDe(id); const p = porId(id); const t = tarjetas.get(id);
    if (!nodo || !p || !t) return;
    nodo.dataset.estado = p.estado;
    /** @type {HTMLElement} */ (nodo.querySelector('.rv-cuerpo')).innerHTML = cuerpo(p, t);
    const estado = /** @type {HTMLElement} */ (nodo.querySelector('.rv-estado'));
    const html = estadoHTML(t);
    estado.dataset.estado = t.estado;
    if (ultimoEstado.get(id) !== html) { estado.innerHTML = html; ultimoEstado.set(id, html); }
    if (foco) /** @type {HTMLElement|null} */ (nodo.querySelector(foco))?.focus();
  };
  // si el guardado falló, el foco va a "Reintentar" (el botón que se tocó ya no está)
  const enfocarReintentar = id => /** @type {HTMLElement|null} */ (
    tarjetaDe(id)?.querySelector('.rv-estado')?.querySelector('[data-rv="reintentar"]') ?? null)?.focus();

  const bloquear = texto => {
    cerrado = true;
    const b = $('#rvBloqueo'); b.hidden = false; b.textContent = texto;
    piezas.forEach(p => pintarTarjeta(p.id));
  };
  const revisarEnlace = async () => {
    try {
      const e = await rpcPublica('enlace_publico_estado', { p_token: token, p_tipo: 'revision' });
      if (!e?.valido) bloquear(NO_ACTIVO);
    } catch { /* sin red: queda el "No se guardó · Reintentar" de la tarjeta */ }
  };
  // La base tiene otra cosa (el equipo movió la pieza o la sacó de la revisión): se trae lo de ahora.
  const ponerAlDia = async (id, aviso) => {
    try {
      const r = await rpcPublica('revision_publica', { p_token: token });
      if (r?.disponible === false) { noDisponible(el); return; }
      const fresca = (r?.piezas || []).find(x => x.id === id);
      const p = porId(id); const t = tarjetas.get(id);
      if (p && t) {
        if (fresca) Object.assign(p, fresca); else p.estado = 'fuera';
        t.abierto = false; t.estado = 'aviso'; t.aviso = aviso;
      }
    } catch { const t = tarjetas.get(id); if (t) { t.estado = 'error'; } }
    pintarTarjeta(id); pintarResumen();
  };

  const decidir = async (id, decision, comentario) => {
    const p = porId(id); const t = tarjetas.get(id);
    if (!p || !t || cerrado || t.estado === 'guardando' || p.estado !== 'por_revisar') return;
    t.estado = 'guardando'; t.ultima = { decision, comentario };
    pintarTarjeta(id);
    try {
      // S111 (BUG-2): con el link que pintó, así la base decide sobre el borrador que el cliente vio
      const r = await rpcPublica('revisar_pieza', { p_token: token, p_pieza: id, p_decision: decision,
        p_borrador: p.borrador_link ?? null, p_comentario: comentario });
      p.estado = r?.estado || decision;
      if (r?.comentario) p.comentarios = [...(p.comentarios || []), r.comentario];
      t.estado = 'guardado'; t.abierto = false; t.texto = ''; t.falta = ''; t.ultima = null;
      pintarTarjeta(id, '.rv-usuario');
      pintarResumen();
    } catch (e) {
      const codigo = /** @type {any} */ (e)?.codigo;
      if (codigo === 'demasiadas_respuestas') { t.estado = 'rapido'; pintarTarjeta(id); enfocarReintentar(id); return; }
      if (codigo === 'pieza_no_por_revisar' || codigo === 'pieza_ajena' || codigo === 'borrador_cambio') {
        await ponerAlDia(id, textoErrorRevision(codigo)); return;
      }
      if (codigo === 'revision_no_disponible') { noDisponible(el); return; }
      if (codigo === 'enlace_no_valido') { t.estado = 'error'; bloquear(NO_ACTIVO); return; }
      t.estado = 'error'; pintarTarjeta(id); enfocarReintentar(id);
      void revisarEnlace();
    }
  };

  const idDe = target => Number(/** @type {HTMLElement|null} */ (target.closest('[data-pieza]'))?.dataset.pieza);

  el.addEventListener('click', ev => {
    const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('button'));
    if (!b || /** @type {HTMLButtonElement} */ (b).disabled || !b.dataset.rv) return;
    const id = idDe(b); const t = tarjetas.get(id);
    if (!t) return;
    const accion = b.dataset.rv;
    if (accion === 'aprobar') { void decidir(id, 'aprobada', null); return; }
    if (accion === 'cambios') { t.abierto = true; t.falta = ''; t.estado = t.estado === 'guardado' ? '' : t.estado; pintarTarjeta(id, 'textarea'); return; }
    if (accion === 'cancelar') { t.abierto = false; t.falta = ''; pintarTarjeta(id, '[data-rv="cambios"]'); return; }
    if (accion === 'reintentar' && t.ultima) { const u = t.ultima; void decidir(id, u.decision, u.comentario); }
  });

  el.addEventListener('submit', ev => {
    const f = /** @type {HTMLElement} */ (ev.target);
    if (!f.matches?.('form[data-rv-form]')) return;
    ev.preventDefault();
    const id = idDe(f); const t = tarjetas.get(id);
    if (!t) return;
    const motivo = motivoDecision('cambios', t.texto);
    if (motivo) { t.falta = motivo; pintarTarjeta(id, 'textarea'); return; }
    void decidir(id, 'cambios', t.texto.trim());
  });

  el.addEventListener('input', ev => {
    const ta = /** @type {HTMLTextAreaElement} */ (ev.target);
    if (!ta.matches?.('textarea[data-rv-texto]')) return;
    const t = tarjetas.get(idDe(ta));
    if (!t) return;
    t.texto = ta.value;
    const cuenta = /** @type {HTMLElement|null} */ (ta.parentElement?.querySelector('.rv-cuenta') ?? null);
    if (cuenta) cuenta.textContent = `${ta.value.length}/${COMENTARIO_MAX_CLIENTE}`;
  });

  piezas.forEach(p => pintarTarjeta(p.id));
  pintarResumen();
};
