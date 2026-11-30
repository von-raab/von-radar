// La vista de una campaña (vistas/campana.js): lo que comparten sus partes. Qué campaña está a la vista y qué tiene
// abierto (EN_VISTA), sus creadores, las filas que se están guardando y las cuentas para Lefty.
import { listaY } from '../../ui/formato.js';
import { RED } from '../../ui/redes.js';
import { creadoresDeCampana, noAcepto } from '../../calculo/seguimiento.js';
import { P, todasCampanas } from '../../app/estado.js';

/**
 * La campaña a la vista y lo que tiene abierto. Lo cambian la entrada (abrir otra campaña), la tabla (Quitar) y la
 * gestión (Archivar).
 */
export const EN_VISTA = {
  id: null,             // el id de la campaña a la vista
  aviso: '',            // lo que no se alcanzó a guardar al ponerla en marcha (se dice arriba)
  confirmar: false,     // S68: la confirmación de "Archivar" está abierta
  quitar: null,         // 2026-11-17: el id del creador con la confirmación de "Quitar" abierta
  quitarMotivo: null,   // y por qué la base no lo dejó quitar ('publicaciones'), si ya lo intentó
};

// Los creadores de la campaña: por el id de la campaña en el historial (calculo/seguimiento.js).
export const creadoresDe = c => creadoresDeCampana(P, c);
export const campanaPorId = id => todasCampanas().find(x => x.id === id) || null;
export const campanaActual = () => campanaPorId(EN_VISTA.id);
/** Las filas con su estado guardándose (`campaña|persona`) y cuántos cambios lleva cada una. */
export const GUARDANDO = new Set(), VERSIONES = new Map();
export const claveFila = (cid, pid) => `${cid}|${pid}`;
const plataformasDe = c => Array.isArray(c.plataformas) && c.plataformas.length ? c.plataformas : null;
export const plataformasTxt = c => plataformasDe(c) ? listaY(plataformasDe(c).map(r => RED[r] || r)) : (c.redes || '');

// Las cuentas para pegar al crear la campaña en Lefty: las que se siguen de cada invitado (S37) o, si no se
// eligieron, sus cuentas en las plataformas de la campaña. Quien no aceptó no va: no hay nada que seguirle.
export const cuentasLefty = c => creadoresDe(c).filter(({ h }) => !noAcepto(h)).flatMap(({ p, h }) => {
  const redes = Array.isArray(h.redes_seguir) && h.redes_seguir.length ? h.redes_seguir : plataformasDe(c);
  return p.cuentas.filter(k => !redes || redes.includes(k.red)).map(k => '@' + (k.u || '') + '  ' + (RED[k.red] || k.red));
});

export const cuentasTxt = n => `Copiar las ${n} cuentas para Lefty`;
