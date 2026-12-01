// Crear campaña (vistas/campanas.js): el brief, que es el paso 1. Lo que se elige (BRIEF), el aviso bajo los campos,
// lo que va a campanas.extra y editar una campaña ya creada con este mismo brief (S68).
import { listaY, esc } from '../../ui/formato.js';
import { avisarCampo } from '../../ui/aviso-campo.js';
import { $ } from '../../ui/dom.js';
import { RED } from '../../ui/redes.js';
import { sfx } from '../../ui/sonido.js';
import { irA } from '../../ui/navegacion.js';
import { avisar } from '../../ui/avisos.js';
import { textoAviso } from '../../calculo/avisos.js';
import { PLATAFORMAS_DEF, validarFechas, extraBrief, validarQue, textoQue, validarVariantes, textoVariantes } from '../../calculo/brief.js';
import { validarCuentasMarca, textoCuentasMarca } from '../../calculo/cruce.js';
import { cpsCambiar } from '../../app/estado.js';
import { editarCampana } from '../../datos/trabajo.js';
import { guardando } from '../../ui/guardado.js';
import { abrirCampanaVista } from '../campana.js';

/* ---------- el brief (S36) ----------
   El paso 1 pide plataformas (chips, varias), formatos de publicación (chips), fecha de inicio y
   de término (obligatorias) y keywords (chips que se crean escribiendo; se sugieren las de otras
   campañas). El estado vive acá, no en el DOM.
   Lo que se guarda: campanas.desde/hasta y, en campanas.extra, plataformas[], formatos[] y keywords[]
   (ver calculo/brief.js): el adaptador vuelca `extra` en la campaña.
   S37 (a quién invitamos: pegar handles, filtros nuevos, piezas por formato) y S38 (el flujo tipo
   Lefty) vienen después sobre este mismo archivo: S37 lee BRIEF.formatos para las piezas por formato
   y puede reusar combobox() para sus filtros; S38: bCrear no pinta un flujo en $('flujo'):
   pone en marcha la campaña (crearYPonerEnMarcha) y abre su vista tipo Lefty (vistas/campana.js). */
export const BRIEF = { plataformas: new Set(PLATAFORMAS_DEF), formatos: new Set(), keywords: [] };
/** Lo que comparten el paso 1, los invitados y la edición de una campaña. */
export const CREAR = {
  briefPintado: false,   // si el paso 1 ya quedó armado
  // El inicio que se puso solo (S62): si la vista sigue abierta pasada la medianoche y nadie lo cambió, pasa a hoy.
  desdeSolo: '',
  editando: null,        // {id, version, nombre} de la campaña que se edita (S68)
};

// Las plataformas que filtran a quién sugerir y qué cuentas proyectar: las chips del brief.
export const redesBrief = () => [...BRIEF.plataformas];
// "Instagram, TikTok y YouTube" (o "Instagram y TikTok" sin red elegida); listaY y fechaTxt viven en ui/formato.js
export const redesTxt = redes => redes.length ? listaY(redes.map(r => RED[r] || r)) : 'Instagram y TikTok';

// El aviso del brief (el nombre, las fechas o las plataformas que faltan): bajo los campos, con el foco en el que falla.
// COD-6 (S117): con avisarCampo (ui/aviso-campo.js), como el editor: además, el campo apunta al aviso
// (aria-describedby) y la marca anterior se limpia.
export const avisarBrief = (texto, campo) => {
  const a = $('briefAviso');
  a.hidden = !texto;
  avisarCampo({ aviso: a, html: esc(texto || ''), campo: campo || null, en: $('briefCampana') });
};
// S95: lo que va a campanas.extra desde el brief de B, con las variantes ya validadas y "Requiere aprobación".
export const extraDeBrief = variantes => extraBrief({ ...BRIEF, variantes,
  aprobacion: /** @type {HTMLInputElement} */ ($('cAprob')).checked });

/* ---------- editar una campaña (S68, U4) ----------
   "Editar campaña" (vista de la campaña) reabre este mismo brief (BRIEF, pintarBrief) con lo que tiene la campaña;
   #vCamp lleva data-editando y el CSS de B deja solo el brief, con Guardar cambios / Cancelar. Lo que la persona
   tenía a medio armar en Crear campaña se guarda aparte (BORRADOR) y vuelve al terminar. Se guarda con la versión
   leída (editarCampana): si alguien guardó antes, no se pisa y el aviso lo dice. Salir hacia cualquier otra vista
   termina la edición (main.js llama a terminarEdicion en irA). */
let BORRADOR = null;      // lo que había en Crear campaña antes de editar
const CAMPOS_BRIEF = ['cNom', 'cCli', 'cDesde', 'cHasta', 'cDos', 'cDonts', 'cMarca', 'cVar'];
const tomarBrief = () => ({ campos: Object.fromEntries(CAMPOS_BRIEF.map(id => [id, $(id).value])),
  plataformas: [...BRIEF.plataformas], formatos: [...BRIEF.formatos], keywords: [...BRIEF.keywords], desdeSolo: CREAR.desdeSolo,
  aprobacion: /** @type {HTMLInputElement} */ ($('cAprob')).checked });
const ponerBrief = b => {
  CAMPOS_BRIEF.forEach(id => { $(id).value = b.campos[id] ?? ''; });
  /** @type {HTMLInputElement} */ ($('cAprob')).checked = b.aprobacion === true;
  BRIEF.plataformas.clear(); b.plataformas.forEach(x => BRIEF.plataformas.add(x));
  BRIEF.formatos.clear(); b.formatos.forEach(x => BRIEF.formatos.add(x));
  BRIEF.keywords = [...b.keywords];
  CREAR.desdeSolo = b.desdeSolo || '';
  $('cHasta').min = $('cDesde').value;
  CREAR.briefPintado = false;    // las chips y las keywords se vuelven a armar con lo nuevo
};
const marcarEdicion = on => {
  $('vCamp').toggleAttribute('data-editando', on);
  $('cTit').textContent = on ? 'Editar campaña' : 'Crear campaña';
  $('briefEditar').hidden = !on;
  $('bVolverCamps').textContent = on ? '← Volver a la campaña' : '← Volver a campañas';
};
/** Abre el brief con lo que tiene la campaña. @param {any} c */
export const editarBriefDeCampana = async c => {
  if (!c) return;
  if (!CREAR.editando) BORRADOR = tomarBrief();
  CREAR.editando = { id: c.id, version: c.version, nombre: c.nombre };
  const lista = v => Array.isArray(v) ? v : [];
  ponerBrief({ campos: { cNom: c.nombre || '', cCli: c.cliente || '', cDesde: c.desde || '', cHasta: c.hasta || '',
    cDos: textoQue(c.dos), cDonts: textoQue(c.donts), cMarca: textoCuentasMarca(c.cuentas_marca),
    cVar: textoVariantes(c.variantes) },
    plataformas: lista(c.plataformas), formatos: lista(c.formatos), keywords: lista(c.keywords), desdeSolo: '',
    aprobacion: c.aprobacion === true });
  avisarBrief('');
  marcarEdicion(true);
  sfx('abrir');
  await irA('camp');
  $('cNom').focus({ preventScroll: true });
};
/** Deja Crear campaña como estaba antes de editar (si se estaba editando). */
export const terminarEdicion = () => {
  if (!CREAR.editando) return;
  CREAR.editando = null;
  if (BORRADOR) ponerBrief(BORRADOR);
  BORRADOR = null;
  marcarEdicion(false);
  avisarBrief('');
};
/**
 * @typedef {{ok: true, nombre: string, cliente: string, desde: string, hasta: string, que: {dos: string[], donts: string[]},
 *   cuentas: string[], variantes: any[]} | {ok: false, error: string, campo: HTMLElement | null}} Brief
 */
/**
 * COD-6 (S117): el brief leído y validado en un solo lugar, para crear (crearCampana) y para editar (guardarEdicion):
 * el nombre (obligatorio en los dos: antes, al crear, uno vacío pasaba a "Campaña sin nombre"), las fechas, al menos
 * una plataforma, Qué sí / Qué no, las cuentas de la marca y las variantes. Sin cliente, "Sin cliente". Con un error,
 * el primero y el campo que lo muestra (avisarDelBrief).
 * @returns {Brief}
 */
export const leerBrief = () => {
  const mal = (error, campo) => ({ ok: /** @type {false} */ (false), error, campo });
  const nombre = $('cNom').value.trim();
  if (!nombre) return mal('Escribe el nombre de la campaña.', $('cNom'));
  const fechas = validarFechas($('cDesde').value, $('cHasta').value);
  if (!fechas.ok) return mal(fechas.error, $(fechas.campo === 'desde' ? 'cDesde' : 'cHasta'));
  if (!BRIEF.plataformas.size) return mal('Elige al menos una plataforma para la campaña.', $('cPlat').querySelector('button'));
  // S68: Qué sí / Qué no, hasta 10 líneas de 120 caracteres cada una
  const que = validarQue($('cDos').value, $('cDonts').value);
  if (!que.ok) return mal(que.error, $(que.campo === 'dos' ? 'cDos' : 'cDonts'));
  // S94: las cuentas de la marca, hasta 5
  const marca = validarCuentasMarca($('cMarca').value);
  if (!marca.ok) return mal(marca.error, $('cMarca'));
  // S95: las variantes del producto, hasta 3
  const vars = validarVariantes($('cVar').value);
  if (!vars.ok) return mal(vars.error, $('cVar'));
  return { ok: true, nombre, cliente: $('cCli').value.trim() || 'Sin cliente', desde: fechas.desde, hasta: fechas.hasta,
    que: { dos: que.dos, donts: que.donts }, cuentas: marca.cuentas, variantes: vars.variantes };
};
/** El error de leerBrief bajo el brief, con el foco en su campo. @param {{error: string, campo: HTMLElement | null}} r */
export const avisarDelBrief = r => { avisarBrief(r.error, r.campo); sfx('nada'); };

export const guardarEdicion = async () => {
  const e = CREAR.editando; if (!e) return;
  const btn = /** @type {HTMLButtonElement} */ ($('bGuardarCamp'));
  if (btn.getAttribute('aria-busy') === 'true') return;
  const b = leerBrief();
  if (!b.ok) { avisarDelBrief(b); return; }
  const { nombre } = b;
  const redes = [...BRIEF.plataformas];
  const cambios = { nombre, cliente: b.cliente, desde: b.desde, hasta: b.hasta,
    redes: redes.map(x => RED[x] || x).join(', '),
    extra: { ...extraDeBrief(b.variantes), dos: b.que.dos, donts: b.que.donts, cuentas_marca: b.cuentas } };
  btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Guardando…';
  const r = await guardando(editarCampana(e.id, cambios, e.version), 'la campaña', { id: e.id });
  btn.removeAttribute('aria-busy'); btn.textContent = 'Guardar cambios';
  if (r.ok) cpsCambiar(r.valor);
  if (CREAR.editando !== e) return;        // se fue a otra vista mientras guardaba: lo guardado igual queda en memoria
  if (!r.ok) { avisarBrief(r.error?.message || 'La campaña no quedó guardada.'); btn.focus(); sfx('nada'); return; }
  terminarEdicion();
  sfx('listo');
  await abrirCampanaVista(e.id);
  avisar(textoAviso('editar-campana', nombre));
};
