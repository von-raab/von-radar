// "Copiar enlace" (S53, solo en B): el componente que comparte un recurso con alguien de afuera por una página
// pública (/p/<tipo>/<token>). Lo usan S54 (la lista de una propuesta), S55 (el formulario de un creador) y S57
// (el reporte final): cada uno lo monta en su contenedor con el recurso.
//
//   montarEnlacePublico(el, {tipo: 'lista', propuestaId: 12})
//
// Pinta "Crear enlace"; al crearlo muestra el link UNA vez (la base guarda solo el hash) con "Copiar" y cuándo
// vence. Debajo, los enlaces de ese recurso: los activos con "Revocar" (dos toques: "Revocar" → "Sí, desactivar el
// enlace", con la consecuencia al lado, S66), los
// demás con por qué ya no sirven. La RLS deja revocar solo a quien lo creó o a un admin: si no, el aviso lo dice.
// Los clics van por data-accion (ui/acciones.js); el estado de cada contenedor, en ESTADO.
import { acciones } from './acciones.js';
import { esc } from './formato.js';
import { copiarBtn } from './copiar.js';
import { guardando } from './guardado.js';
import { avisar } from './avisos.js';
import { esB } from './version.js';
import { urlEnlace, filasEnlaces, venceTexto, confirmarRevocar } from '../calculo/enlaces.js';
import { crearEnlace, listarEnlaces, revocarEnlace } from '../datos/enlaces.js';

/** @typedef {{tipo: 'lista'|'formulario'|'reporte', propuestaId?: number, campanaId?: string, personaId?: string, expiraEn?: string, maxUsos?: number}} Recurso */

/** @type {WeakMap<HTMLElement, {recurso: Recurso, nuevo: {id: number, url: string, vence: string} | null, enlaces: any[], error: string, confirmar: number|null, origen: string}>} */
const ESTADO = new WeakMap();

const contenedor = el => /** @type {HTMLElement|null} */ (el.closest('[data-enlace-pub]'));

const fechaCorta = iso => new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });

const pintar = el => {
  const s = ESTADO.get(el);
  if (!s) return;
  const filas = filasEnlaces(s.enlaces, new Date());
  const confirma = confirmarRevocar(s.recurso.tipo);
  el.innerHTML = `
    <div class="ep-cab">
      <h3 class="ep-tit">Enlace para compartir</h3>
      <button type="button" class="pbtn chico" data-accion="enlace-crear">${s.nuevo ? 'Crear otro' : 'Crear enlace'}</button>
    </div>
    ${s.nuevo ? `<div class="ep-nuevo" data-enlace-nuevo>
      <div class="ep-fila">
        <input class="ep-url" type="text" readonly value="${esc(s.nuevo.url)}" aria-label="Enlace para compartir" data-enlace-url>
        <button type="button" class="pbtn sec chico" data-accion="enlace-copiar">Copiar</button>
      </div>
      <p class="ep-nota">Cópialo ahora: por seguridad no se vuelve a mostrar. ${esc(s.nuevo.vence)}.</p>
    </div>` : `<p class="ep-nota">Quien lo abra ve solo esto, sin entrar al Radar. ${s.recurso.expiraEn
      ? `Vence el ${esc(fechaCorta(s.recurso.expiraEn))}` : 'Vence a los 30 días'} y se puede revocar.</p>`}
    ${s.error ? `<p class="ep-error" role="alert">${esc(s.error)}</p>` : ''}
    ${filas.length ? `<ul class="ep-lista">${filas.map(f => `
      <li class="ep-item${f.activo ? '' : ' inactivo'}" data-enlace-id="${f.id}">
        <span>Creado el ${esc(fechaCorta(f.creado))}</span>
        <span class="ep-estado">${esc(f.estado)}</span>
        ${f.activo ? `<button type="button" class="pbtn sec chico${s.confirmar === f.id ? ' peligro' : ''}" data-accion="enlace-revocar" data-id="${f.id}"${
          s.confirmar === f.id ? ` aria-describedby="epRevocar${f.id}"` : ''}>${s.confirmar === f.id ? esc(confirma.boton) : 'Revocar'}</button>` : ''}
        ${s.confirmar === f.id ? `<p class="ep-consecuencia" id="epRevocar${f.id}" role="status">${esc(confirma.consecuencia)}</p>` : ''}
      </li>`).join('')}</ul>` : ''}`;
};

const recargar = async el => {
  const s = ESTADO.get(el);
  try { s.enlaces = await listarEnlaces(s.recurso); s.error = ''; }
  catch { s.error = 'No se pudieron leer los enlaces. Revisa la conexión.'; }
  pintar(el);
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
      const r = await guardando(crearEnlace(s.recurso), 'el enlace');
      if (!r.ok) { s.error = 'No se pudo crear el enlace.'; pintar(el); return; }
      const { id, token, expira_en } = r.valor;
      s.nuevo = { id, url: urlEnlace(s.origen, s.recurso.tipo, token), vence: venceTexto(expira_en, new Date()) };
      s.error = '';
      await recargar(el);
      el.querySelector('[data-enlace-url]')?.select();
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
      const r = await guardando(revocarEnlace(id), 'la revocación');
      if (!r.ok) {
        s.error = r.error?.tipo === 'permiso' ? 'Solo quien lo creó o un admin puede revocarlo.' : 'No se pudo revocar el enlace.';
        pintar(el); return;
      }
      if (s.nuevo?.id === id) s.nuevo = null;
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
  ESTADO.set(el, { recurso, nuevo: null, enlaces: [], error: '', confirmar: null, origen });
  pintar(el);
  await recargar(el);
};
