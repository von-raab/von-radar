// Alta y editor (vistas/alta-editor.js): lo editado a mano en la plantilla, en memoria. EDITS (lo vigente de cada
// persona), aplicarEdit (lo pone encima de lo que trae la base y recalcula lo que depende de eso), los contactos a
// pedido y volver una edición atrás ("Deshacer"). El formulario del editor está en editor.js.
import { guardando, guardadosPendientes } from '../../ui/guardado.js';
import { guardarEdiciones, leerEdiciones, guardarContacto } from '../../datos/trabajo.js';
import { filasEdicion, vigentesDe, cambiadosDesde } from '../../calculo/ediciones.js';
import { rutValido } from '../../calculo/rut.js';
import { tramoDe, TIER } from '../../calculo/personas.js';
import { erOkDe, erDesdePct } from '../../calculo/engagement.js';
import { pf } from '../../ui/formato.js';
import { PID, CFG, T, YO, personasCambiaron, invalidarFitER, ponerContactos } from '../../app/estado.js';
import { leerContactos } from '../../datos/contactos.js';
import { anotarContactos, contactoLeido } from '../../datos/memoria.js';
import { render } from '../creadores.js';
import { abrir, fichaAbierta } from '../ficha.js';

/* ================= LO EDITADO ================= */
// El equipo conoce cosas que ningún export trae: la foto, el nombre real, el celular, la tarifa.
// Acá puede completarlas o corregirlas sin tocar lo cargado. Lo editado a mano gana sobre lo cargado
// y queda marcado, para que después se pueda distinguir qué es medido y qué es de la casa.
// Desde S19 cada cambio es una fila de `ediciones` (historial, con autor y fecha); EDITS es lo vigente:
// la última edición de cada campo, por persona.
export const EDITS = T.ediciones;
// Lo que cambió entre dos versiones de lo editado (una fila por campo, null = "volver a lo de la base") es
// filasEdicion de calculo/ediciones.js.
const ED_CONTACTO = new Set(['telefono','email','rut','direccion','comuna','nicho','tarifa']);
// Lo que la edición pisa en la persona. Se guarda una copia la primera vez que se edita a
// alguien, porque después p ya trae lo editado encima y el original se pierde: lo necesitan
// el "en la base:" del editor y la vuelta atrás cuando se vacía un campo. erOk no va en la
// copia: depende del tope de la configuración, que puede cambiar después, y se recalcula.
const ED_PISA = ['nom','u','ini','seg','tramo','tier','er','er_decl',
  'comuna','ficha_envio','tiene_email'];
const edOriginales = p => {
  if (!p._orig) {
    const o = {};
    ED_PISA.forEach(k => o[k] = p[k]);
    o.contacto = Object.assign({}, p.contacto || {});
    o.seg_cuenta = p.cuentas[0] ? p.cuentas[0].seg : null;
    p._orig = o;
  }
  return p._orig;
};
// el valor que trae la base para un campo del editor, sin lo editado encima
export const edOrig = (p, k) => {
  const o = p._orig || p;
  if (k === 'nom') return o.nom;
  if (k === 'u') return o.u;
  if (k === 'seg') return o.seg;
  if (k === 'erpct') return o.er != null ? pf(o.er, 2) : null;
  if (k === 'comuna') return o.comuna;
  if (k === 'nota') return null;
  return (o.contacto || {})[k];
};

// aplica lo editado sobre la persona en memoria, y recalcula lo que dependa de eso
export const aplicarEdit = p => {
  const e = EDITS[p.id]; if (!e && !p._orig) return;
  personasCambiaron();
  p._txt = null;        // acá cambian el usuario, el nombre o la comuna: el texto de búsqueda se rearma
  // Se vuelve a la base y recién ahí se aplica lo editado: si el equipo vació un campo que
  // había editado, el valor cargado vuelve al tiro y no hay que recargar para verlo.
  const o = edOriginales(p);
  ED_PISA.forEach(k => p[k] = o[k]);
  p.contacto = Object.assign({}, o.contacto);
  if (p.cuentas[0] && o.seg_cuenta != null) p.cuentas[0].seg = o.seg_cuenta;
  p.erOk = erOkDe(p, CFG);   // con el tope vigente, no con el de cuando se sacó la copia
  if (!e) { delete p.editado; return; }
  p.editado = Object.keys(e).filter(k => k !== 'fecha');
  if (e.nom) { p.nom = e.nom; p.contacto.nombre_ficha = e.nom; }
  if (e.u) { p.u = e.u; p.ini = (e.u.replace(/[^a-z0-9]/gi,'').slice(0,2) || '?').toUpperCase(); }
  if (e.seg != null && e.seg !== '') {
    p.seg = +e.seg; p.tramo = tramoDe(p.seg);
    p.tier = TIER[p.tramo] || 'bronce';
    // Con una sola cuenta el valor editado es el de esa cuenta. Con varias redes sumadas no
    // hay cómo repartirlo, así que manda como total y cada red queda con lo que trae la base.
    if (p.cuentas.length === 1) p.cuentas[0].seg = +e.seg;
  }
  if (e.erpct != null && e.erpct !== '') {
    const er = erDesdePct(e.erpct);
    if (er != null) { p.er = er; p.erOk = erOkDe(p, CFG); p.er_decl = 1; }
  }
  if (e.comuna) p.comuna = e.comuna;
  ED_CONTACTO.forEach(k => { if (e[k]) p.contacto[k] = k === 'tarifa' ? +e[k] : e[k]; });
  if (e.rut) p.contacto.rut_ok = rutValido(e.rut);
  // S86: las notas van al Historial y `nota_equipo` es la "Nota de la planilla": una nota vieja del editor no la pisa
  p.ficha_envio = (p.contacto.rut && p.contacto.direccion && p.contacto.telefono) ? 1 : p.ficha_envio;
  if (e.email) p.tiene_email = 1;
};
/* ---------- los contactos a pedido (mejoras después de la v4) ----------
   La carga de B ya no trae de `contactos` el celular, el mail, el RUT, la dirección ni `extra` de nadie: solo la
   tarifa. La ficha y el editor piden la fila de la persona al abrirse (datos/contactos.js, un pedido; los ids de una
   fundida, juntos). Llega a las filas en memoria (anotarContactos) y a la persona (ponerContactos de estado.js), y
   aplicarEdit vuelve a poner encima lo que el equipo editó. Dos pedidos a la vez de la misma persona comparten uno. */
const CONT_PEDIDOS = new Map();   // los ids (juntos) → el pedido en vuelo
const CONT_FALLO = new Map();     // las personas cuya última lectura falló → 'error' o 'tope' (S119)
const idsContacto = p => (p.fundida > 1 && Array.isArray(p.ids) ? p.ids : [p.id]).map(String);
/**
 * 'listo' (ya está la fila de la persona), 'cargando', 'error' (la última lectura falló) o 'tope' (la base frenó:
 * más de 2000 personas en la hora fuera de sus campañas, S119).
 * @param {any} p @returns {'listo' | 'cargando' | 'error' | 'tope'}
 */
export const estadoContacto = p => (idsContacto(p).every(contactoLeido) ? 'listo'
  : CONT_FALLO.get(String(p.id)) || 'cargando');
/**
 * Lee la fila de contactos del creador `id` y la pone en la persona. true si llegó; false si falló (queda en 'error'
 * o 'tope').
 * @param {string} id @returns {Promise<boolean>}
 */
export const pedirContacto = id => {
  const p = PID.get(id); if (!p) return Promise.resolve(false);
  const ids = idsContacto(p), clave = ids.join('\u001f');
  if (CONT_PEDIDOS.has(clave)) return CONT_PEDIDOS.get(clave);
  CONT_FALLO.delete(String(p.id));
  // Primero lo que se está guardando: la ficha de un alta recién hecha se abre mientras el alta todavía se guarda, y la
  // fila leída antes de eso llega vacía y le borraba la tarifa (E2E alta-editor-b en la CI de v5).
  const pedido = guardadosPendientes().then(() => leerContactos(ids)).then(filas => {
    anotarContactos(ids, filas);
    ponerContactos(ids).forEach(aplicarEdit);
    return true;
  }, e => { CONT_FALLO.set(String(p.id), e?.motivo === 'tope-contactos' ? 'tope' : 'error'); return false; })
    .finally(() => CONT_PEDIDOS.delete(clave));
  CONT_PEDIDOS.set(clave, pedido);
  return pedido;
};

/* ---------- deshacer lo editado (2026-11-17) ----------
   Deshacer una edición de la plantilla o "Borrar todo lo editado" escribe de nuevo, en el historial de ediciones,
   cómo estaban los campos que tocó la acción. Antes mira la base (leerEdiciones): si alguien volvió a editar esos
   campos después, no se pisa y "No se pudo deshacer" dice por qué. La foto y las redes no van acá (Storage y
   `cuentas`): un guardado que las tocó no ofrece "Deshacer". */
const fotoLegada = v => typeof v === 'string' && v.startsWith('data:');
// Lo editado de una persona pasa a ser `nuevo` (lo que quedó en la base), en memoria y en pantalla, sin recargar:
// aplicarEdit vuelve cada dato a lo que trae la base y pone encima lo editado.
export const ponerEdicion = (id, nuevo, guardadas) => {
  const antes = EDITS[id] || {};
  if (Object.keys(nuevo).length) EDITS[id] = nuevo; else delete EDITS[id];
  const f = guardadas?.[guardadas.length - 1];
  T.firmas[id] = { autor: f?.autor ?? YO.id ?? null, fecha: f?.creado || new Date().toISOString() };
  const p = PID.get(id);
  if (p) {
    // la foto de antes de S21 (un data URL en las ediciones, adaptador.js) sale y vuelve con ellas
    if (fotoLegada(antes.foto) && p.foto === antes.foto && !fotoLegada(nuevo.foto)) delete p.foto;
    if (fotoLegada(nuevo.foto) && !p.foto) p.foto = nuevo.foto;
    aplicarEdit(p);
  }
  if (['seg', 'erpct'].some(k => String(antes[k] ?? '') !== String(nuevo[k] ?? ''))) invalidarFitER();
  render();
  if (fichaAbierta() === id) abrir(id, { repintar: true });
};
// Vuelve los campos que una acción cambió de `de` (cómo los dejó) a `a` (cómo estaban). Devuelve true, false (falló
// el guardado: el motivo lo da el indicador) o {ok: false, motivo}.
export const volverEdicion = async (id, de, a) => {
  const filas = filasEdicion(id, de, a);
  if (!filas.length) return true;
  const u = PID.get(id)?.u || '';
  const lei = await guardando(leerEdiciones(id), 'la plantilla de ' + u, { id });
  if (!lei.ok) return false;
  const base = vigentesDe(lei.valor);
  if (cambiadosDesde(base, de, filas.map(f => f.campo)).length)
    return { ok: false, motivo: `La plantilla de @${u} se volvió a editar después de este cambio.` };
  const r = await guardando(guardarEdiciones(filas), 'la plantilla de ' + u, { id });
  if (!r.ok) return false;
  const nuevo = { ...base };
  filas.forEach(f => { if (f.valor == null) delete nuevo[f.campo]; else nuevo[f.campo] = f.valor; });
  ponerEdicion(id, nuevo, r.valor);
  return true;
};
// S112 (SEG-1): Deshacer una corrección de contacto la vuelve a lo de antes en `contactos`, mandando cómo la dejó el
// guardado: si alguien la cambió después, la base no la pisa ({conflicto}) y "No se pudo deshacer" dice por qué.
/** @param {string} id @param {{antes: Record<string, string | null>, despues: Record<string, string>}} cambio */
export const volverContacto = async (id, { antes, despues }) => {
  const u = PID.get(id)?.u || '';
  const r = await guardando(guardarContacto(id, antes, despues), 'los datos de contacto de ' + u, { id });
  if (!r.ok) return false;
  if (r.valor?.conflicto)
    return { ok: false, motivo: `Los datos de contacto de @${u} se volvieron a editar después de este cambio.` };
  ponerContactos([id]).forEach(aplicarEdit);
  render();
  if (fichaAbierta() === id) abrir(id, { repintar: true });
  return true;
};
