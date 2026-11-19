// "Copiar enlace" (S53, solo en B): el componente que comparte un recurso con alguien de afuera por una página
// pública (/p/<tipo>/<token>). Lo usan S54 (la lista de una propuesta), S55 (el formulario de un creador), S97 (la
// revisión de contenido de una campaña) y S57
// (el reporte final): cada uno lo monta en su contenedor con el recurso.
//
//   montarEnlacePublico(el, {tipo: 'lista', propuestaId: 12})
//
// Pinta "Crear enlace"; al crearlo muestra el link UNA vez (la base guarda solo el hash) con "Copiar" y cuándo
// vence. Mientras la página siga abierta, el link sigue a la vista aunque el componente se vuelva a montar (RECIENTES):
// el reporte final se repinta con cada cambio en vivo y antes lo perdía antes de copiarlo. Debajo, los enlaces de ese recurso: los activos con "Revocar" (dos toques: "Revocar" → "Sí, desactivar el
// enlace", con la consecuencia al lado, S66), los
// demás con por qué ya no sirven. La RLS deja revocar solo a quien lo creó o a un admin: si no, el aviso lo dice.
// S77: la lista y el reporte eligen cuánto dura el enlace (7, 14, 30 o 90 días; 14 marcado) y el reporte nace con 200
// usos (pedidoEnlace); el formulario sigue con la fecha de la campaña. Un enlace activo de lista o reporte al que le
// quedan menos de 3 días dice "Vence pronto" con "Renovar": corre la fecha del MISMO enlace (renovar_enlace, con los
// días elegidos): el link que ya tiene el cliente sigue sirviendo y conserva sus respuestas. El formulario no se
// renueva: vence con la campaña.
// 2026-11-18: "Renovar" y "Revocar" se ofrecen solo a quien creó el enlace o a un admin (puedeGestionarEnlace): desde
// S81 el responsable de una propuesta no suele ser su creador, y la base se lo rechazaría con dos avisos a la vez. Al
// resto, una nota dice quién lo creó (su nombre, si la lista del equipo ya se leyó: no se pide solo para esto) y quién
// puede. Los avisos de permiso de renovar y revocar quedan de respaldo.
// Los clics van por data-accion (ui/acciones.js); el estado de cada contenedor, en ESTADO.
import { acciones } from './acciones.js';
import { esc } from './formato.js';
import { copiarBtn } from './copiar.js';
import { guardando } from './guardado.js';
import { avisar } from './avisos.js';
import { esB } from './version.js';
import {
  urlEnlace, filasEnlaces, venceTexto, confirmarRevocar, pedidoEnlace, DIAS_ENLACE, DIAS_POR_DEFECTO,
  puedeGestionarEnlace, notaEnlaceAjeno,
} from '../calculo/enlaces.js';
import { crearEnlace, listarEnlaces, revocarEnlace, renovarEnlace } from '../datos/enlaces.js';
import { miembroActual } from '../datos/memoria.js';
import { equipoYaLeido } from '../datos/responsables.js';

/** @typedef {{tipo: 'lista'|'formulario'|'reporte'|'revision', propuestaId?: number, campanaId?: string, personaId?: string, expiraEn?: string, maxUsos?: number}} Recurso */

/** @type {WeakMap<HTMLElement, {recurso: Recurso, nuevo: {id: number, url: string, vence: string} | null, enlaces: any[], error: string, confirmar: number|null, origen: string, dias: number}>} */
const ESTADO = new WeakMap();

// El link recién creado de cada recurso, mientras la página siga abierta. Si la vista que lo muestra se vuelve a pintar
// (el reporte final se repinta con cada cambio en vivo de un compañero y monta el componente en un contenedor nuevo),
// el link sigue a la vista en vez de perderse antes de copiarlo. Solo en memoria: al recargar ya no está (la base
// guarda solo el hash). Se olvida al crear otro, al revocarlo o si la lista dice que ya no está activo.
/** @type {Map<string, {id: number, url: string, vence: string}>} */
const RECIENTES = new Map();
/** @param {Recurso} r */
const claveRecurso = r => [r.tipo, r.propuestaId ?? '', r.campanaId ?? '', r.personaId ?? ''].join('|');
/**
 * S88: el link recién creado de un recurso en esta sesión (Mi día lo ofrece con "Copiar enlace"), o null. La base
 * guarda solo el hash: un link de antes de recargar no se puede volver a mostrar.
 * @param {Recurso} recurso
 * @returns {string | null}
 */
export const enlaceReciente = recurso => RECIENTES.get(claveRecurso(recurso))?.url ?? null;
const olvidarNuevo = s => { s.nuevo = null; RECIENTES.delete(claveRecurso(s.recurso)); };

const contenedor = el => /** @type {HTMLElement|null} */ (el.closest('[data-enlace-pub]'));

// S77: el formulario vence con la campaña; la lista y el reporte, a los días que se elijan
const eligeDias = recurso => recurso.tipo !== 'formulario';

const fechaCorta = iso => new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });

// El nombre de quien creó un enlace, si la lista del equipo ya llegó (equipo_asignable); si no, null.
const nombreCreador = id => (id && equipoYaLeido()?.find(m => m.user_id === id)?.nombre) || null;

const pintar = el => {
  const s = ESTADO.get(el);
  if (!s) return;
  const filas = filasEnlaces(s.enlaces, new Date());
  const confirma = confirmarRevocar(s.recurso.tipo);
  const yo = miembroActual();
  el.innerHTML = `
    <div class="ep-cab">
      <h3 class="ep-tit">Enlace para compartir</h3>
      <div class="ep-crear">
        ${eligeDias(s.recurso) ? `<label class="ep-dias">Vence en
          <select data-enlace-dias aria-label="Cuántos días dura el enlace">${DIAS_ENLACE.map(d =>
            `<option value="${d}"${d === s.dias ? ' selected' : ''}>${d} días</option>`).join('')}</select></label>` : ''}
        <button type="button" class="pbtn chico" data-accion="enlace-crear">${s.nuevo ? 'Crear otro' : 'Crear enlace'}</button>
      </div>
    </div>
    ${s.nuevo ? `<div class="ep-nuevo" data-enlace-nuevo>
      <div class="ep-fila">
        <input class="ep-url" type="text" readonly value="${esc(s.nuevo.url)}" aria-label="Enlace para compartir" data-enlace-url>
        <button type="button" class="pbtn sec chico" data-accion="enlace-copiar">Copiar</button>
      </div>
      <p class="ep-nota">Cópialo ahora: por seguridad no se vuelve a mostrar. ${esc(s.nuevo.vence)}.</p>
    </div>` : `<p class="ep-nota">Quien lo abra ve solo esto, sin entrar al Radar. ${s.recurso.expiraEn
      ? `Vence el ${esc(fechaCorta(s.recurso.expiraEn))}` : `Vence a los ${s.dias} días`} y se puede revocar.</p>`}
    ${s.error ? `<p class="ep-error" role="alert">${esc(s.error)}</p>` : ''}
    ${filas.length ? `<ul class="ep-lista">${filas.map(f => {
      const puede = puedeGestionarEnlace(f, yo);
      return `
      <li class="ep-item${f.activo ? '' : ' inactivo'}" data-enlace-id="${f.id}">
        <span>Creado el ${esc(fechaCorta(f.creado))}</span>
        <span class="ep-estado">${esc(f.estado)}</span>
        ${f.pronto ? '<span class="ep-pronto" data-vence-pronto>Vence pronto</span>' : ''}
        ${f.pronto && puede ? `<button type="button" class="pbtn chico" data-accion="enlace-renovar" data-id="${f.id}">Renovar</button>` : ''}
        ${f.activo && !puede ? `<p class="ep-otro" data-enlace-otro>${esc(notaEnlaceAjeno(nombreCreador(f.creadoPor), f.pronto))}</p>` : ''}
        ${f.activo && puede ? `<button type="button" class="pbtn sec chico${s.confirmar === f.id ? ' peligro' : ''}" data-accion="enlace-revocar" data-id="${f.id}"${
          s.confirmar === f.id ? ` aria-describedby="epRevocar${f.id}"` : ''}>${s.confirmar === f.id ? esc(confirma.boton) : 'Revocar'}</button>` : ''}
        ${s.confirmar === f.id ? `<p class="ep-consecuencia" id="epRevocar${f.id}" role="status">${esc(confirma.consecuencia)}</p>` : ''}
      </li>`;
    }).join('')}</ul>` : ''}`;
};

const recargar = async el => {
  const s = ESTADO.get(el);
  try {
    s.enlaces = await listarEnlaces(s.recurso); s.error = '';
    // el link que se está mostrando ya no sirve (lo revocó otra persona, venció): no se ofrece para copiar
    if (s.nuevo && !filasEnlaces(s.enlaces, new Date()).some(f => f.id === s.nuevo?.id && f.activo)) olvidarNuevo(s);
  } catch { s.error = 'No se pudieron leer los enlaces. Revisa la conexión.'; }
  pintar(el);
};

// Crea el enlace del recurso (con los días elegidos) y deja el link a la vista. false si no se pudo.
const crearNuevo = async (el, s) => {
  const r = await guardando(crearEnlace(pedidoEnlace(s.recurso, s.dias, new Date())), 'el enlace', { id: claveRecurso(s.recurso) });
  if (!r.ok) { s.error = 'No se pudo crear el enlace.'; pintar(el); return false; }
  const { id, token, expira_en } = r.valor;
  s.nuevo = { id, url: urlEnlace(s.origen, s.recurso.tipo, token), vence: venceTexto(expira_en, new Date()) };
  RECIENTES.set(claveRecurso(s.recurso), s.nuevo);
  s.error = '';
  return true;
};

// S77: el selector de días (un change, no un clic: va aparte de ui/acciones.js), una vez por contenedor
const conSelector = new WeakSet();
const escucharDias = el => {
  if (conSelector.has(el)) return;
  conSelector.add(el);
  el.addEventListener('change', ev => {
    const sel = /** @type {HTMLSelectElement} */ (ev.target);
    const s = ESTADO.get(el);
    if (!s || !sel.matches?.('[data-enlace-dias]')) return;
    s.dias = Number(sel.value) || DIAS_POR_DEFECTO;
    // repintar cambia la nota ("Vence a los N días") y reemplaza el select: el foco vuelve a él, para que con
    // teclado la siguiente flecha siga cambiando los días y no mueva la página
    if (!s.nuevo) { pintar(el); el.querySelector('[data-enlace-dias]')?.focus(); }
  });
};

let montado = false;
const registrarAcciones = () => {
  if (montado) return;
  montado = true;
  acciones({
    'enlace-crear': async btn => {
      const el = contenedor(btn); const s = el && ESTADO.get(el);
      if (!s) return;
      btn.disabled = true;
      if (!(await crearNuevo(el, s))) return;
      await recargar(el);
      el.querySelector('[data-enlace-url]')?.select();
    },
    // S77: "Renovar" un enlace que vence pronto: la base corre la fecha del mismo enlace (con los días elegidos).
    // Nada que copiar ni reenviar. Si falla, el error se pinta sin recargar (recargar lo borraría).
    'enlace-renovar': async btn => {
      const el = contenedor(btn); const s = el && ESTADO.get(el);
      if (!s) return;
      const id = Number(btn.dataset.id);
      btn.disabled = true;
      const r = await guardando(renovarEnlace(id, s.dias), 'la renovación', { id });
      if (!r.ok) {
        s.error = r.error?.tipo === 'permiso' ? 'Solo quien lo creó o un admin puede renovarlo.' : 'No se pudo renovar el enlace.';
        pintar(el); return;
      }
      avisar(`Enlace renovado: el mismo link sigue sirviendo. ${venceTexto(r.valor.expira_en, new Date())}`);
      await recargar(el);
    },
    'enlace-copiar': btn => {
      const s = ESTADO.get(contenedor(btn));
      if (s?.nuevo) void copiarBtn(btn, s.nuevo.url);
    },
    'enlace-revocar': async btn => {
      const el = contenedor(btn); const s = el && ESTADO.get(el);
      if (!s) return;
      const id = Number(btn.dataset.id);
      // Primer toque: pide confirmación por 6 s (hay que alcanzar a leer la consecuencia). Segundo: revoca.
      if (s.confirmar !== id) {
        s.confirmar = id; pintar(el);
        setTimeout(() => { if (s.confirmar === id) { s.confirmar = null; pintar(el); } }, 6000);
        return;
      }
      s.confirmar = null;
      btn.disabled = true;
      const r = await guardando(revocarEnlace(id), 'la revocación', { id });
      if (!r.ok) {
        s.error = r.error?.tipo === 'permiso' ? 'Solo quien lo creó o un admin puede revocarlo.' : 'No se pudo revocar el enlace.';
        pintar(el); return;
      }
      if (s.nuevo?.id === id) olvidarNuevo(s);
      avisar('Enlace revocado: ya no abre');
      await recargar(el);
    },
  });
};

/**
 * Monta "Copiar enlace" en `el` para un recurso. Solo en B: en A deja el contenedor vacío.
 * @param {HTMLElement} el @param {Recurso} recurso
 * @param {{origen?: string}} [opciones] origen del link (por defecto, el de la página)
 * @returns {Promise<void>}
 */
export const montarEnlacePublico = async (el, recurso, { origen = location.origin } = {}) => {
  if (!esB()) { el.innerHTML = ''; el.removeAttribute('data-enlace-pub'); ESTADO.delete(el); return; }
  registrarAcciones();
  el.dataset.enlacePub = recurso.tipo;
  el.classList.add('enlace-pub');
  ESTADO.set(el, { recurso, nuevo: RECIENTES.get(claveRecurso(recurso)) ?? null, enlaces: [], error: '', confirmar: null,
    origen, dias: DIAS_POR_DEFECTO });
  escucharDias(el);
  pintar(el);
  await recargar(el);
};
