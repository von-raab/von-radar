// Publicaciones de una campaña (vistas/publicaciones.js): cambiar las cifras de una pieza (con su ER y EMV
// recalculados), borrar una pieza e importar las cifras desde un CSV o un Excel, cada uno con su "Deshacer".
import { nf, pf, clp } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { sfx } from '../../ui/sonido.js';
import { guardando } from '../../ui/guardado.js';
import { avisar } from '../../ui/avisos.js';
import { importarOAvisar, esVersionNueva, textoRecargar } from '../../ui/version-nueva.js';
import { CAMPOS_CIFRA, numeroCifra, leerCsv, filasImportacion, cruzarImportacion, derivadas } from '../../calculo/piezas.js';
import { enTandas, TANDA, resumenImportacion, restaurables } from '../../calculo/importar-cifras.js';
import { estadoDe } from '../../calculo/seguimiento.js';
import { crearPiezas, editarPieza, borrarPiezas } from '../../datos/piezas.js';
import { PZ, CTX, piezasDeCampana, sincronizar, alCambiar, quienTxt, personaDe, filaCreadorDe, seguidoresDe, emvDe } from './estado.js';
import { origenHTML, pieHTML, repintarTabla } from './tabla.js';

/* ---------- editar una cifra ---------- */
const piezaPorId = id => piezasDeCampana(CTX.campana()?.id).find(f => f.id === id);

/** Las cifras nuevas de una pieza con su ER y EMV recalculados. */
const conDerivadas = (pz, cambios) => {
  const sig = { ...pz, ...cambios };
  return { ...cambios, ...derivadas(sig, seguidoresDe(personaDe(pz.persona_id), pz.red), emvDe) };
};

const aplicar = (pz, valores) => {
  Object.assign(pz, valores);
  const tr = $('cvPzTabla')?.querySelector(`tr[data-pz="${pz.id}"]`);
  if (tr) {
    for (const k of CAMPOS_CIFRA) {
      const inp = /** @type {HTMLInputElement | null} */ (tr.querySelector(`input[data-campo="${k}"]`));
      if (inp && document.activeElement !== inp) inp.value = pz[k] != null ? nf(pz[k]) : '';
    }
    tr.querySelector('[data-er]').innerHTML = pz.er != null ? pf(pz.er) : '<span class="cv-nada">—</span>';
    tr.querySelector('[data-emv]').innerHTML = pz.emv != null ? clp(pz.emv) : '<span class="cv-nada">—</span>';
    const origen = tr.querySelector('.cv-pz-origen');
    if (origen) origen.outerHTML = origenHTML(pz);
  }
  const pie = $('cvPzTabla')?.querySelector('tfoot');
  if (pie) pie.innerHTML = pieHTML(piezasDeCampana(CTX.campana()?.id));
  alCambiar();
};

/**
 * Guarda valores en una pieza: {antes} (lo de antes, para Deshacer) o, si falla, {error} y la pieza vuelve a como
 * estaba. `o.id`: la pieza, para que el indicador cuente su falla aparte; la importación no lo pasa (sus fallas son
 * una sola "la cifra", más el resumen "parte de la importación…", y no una por pieza que cerrar de a una).
 * @param {any} pz @param {Record<string, number | null>} valores @param {{id?: number}} [o]
 */
const guardarCifrasR = async (pz, valores, o = {}) => {
  const antes = Object.fromEntries(Object.keys(valores).map(k => [k, pz[k] ?? null]));
  aplicar(pz, valores);
  const r = await guardando(editarPieza(pz.id, valores), 'la cifra', o);
  if (!r.ok) { aplicar(pz, antes); return { antes: null, error: r.error }; }
  if (r.valor?.updated_at) { pz.updated_at = r.valor.updated_at; aplicar(pz, {}); }   // S99: "a mano, hoy"
  return { antes, error: null };
};
/** Guarda valores en una pieza (con lo de antes para volver si falla): lo de antes, o null si falló. */
const guardarCifras = async (pz, valores) => (await guardarCifrasR(pz, valores, { id: pz.id })).antes;

export const editarCifra = async inp => {
  const pz = piezaPorId(Number(inp.dataset.pzId)); if (!pz) return;
  const campo = inp.dataset.campo;
  const crudo = inp.value.trim();
  const n = crudo ? numeroCifra(crudo) : null;
  if (crudo && n == null) {
    inp.setAttribute('aria-invalid', 'true');
    inp.value = pz[campo] != null ? nf(pz[campo]) : '';
    avisar(`"${crudo.slice(0, 20)}" no es un número: la cifra no cambió`);
    return;
  }
  inp.removeAttribute('aria-invalid');
  if ((pz[campo] ?? null) === n) { inp.value = n != null ? nf(n) : ''; return; }
  const antes = await guardarCifras(pz, conDerivadas(pz, { [campo]: n }));
  inp.value = pz[campo] != null ? nf(pz[campo]) : '';
  if (!antes) return;
  sfx('tick');
  avisar('Cifra guardada', { deshacer: async () => !!(await guardarCifras(pz, antes)) });
};

/* ---------- borrar ---------- */
export const borrar = async id => {
  const c = CTX.campana(); if (!c) return;
  const est = PZ.get(c.id); const pz = est?.filas.find(f => f.id === id); if (!pz) return;
  const pos = est.filas.indexOf(pz);
  const creador = filaCreadorDe(pz.persona_id);   // antes de esperar: después puede estar a la vista otra campaña
  est.filas = est.filas.filter(f => f !== pz);
  repintarTabla(); alCambiar();
  sfx('menos');
  const r = await guardando(borrarPiezas([id]), 'el borrado', { id });
  if (!r.ok) { est.filas.splice(pos, 0, pz); repintarTabla(); alCambiar(); return; }
  CTX.piezasCambiaron?.(c.id);
  // hv-5: sin piezas en la campaña, un "Publicó" puede ser falso (la pieza era de otro creador). No se cambia solo
  // (el estado también se pone a mano, por una historia sin link): se dice y se ofrece volver a "Aceptó".
  const esSuya = f => creador && (f.persona_id === creador.p.id || (Array.isArray(creador.p.ids) && creador.p.ids.includes(f.persona_id)));
  const sigue = !!creador && estadoDe(creador.h) === 'publico' && !piezasDeCampana(c.id).some(esSuya);
  let volvio = false;
  avisar(sigue ? `Publicación borrada. ${quienTxt(creador.p)} sigue como «Publicó»` : 'Publicación borrada', {
    que: 'publicación borrada',
    accion: sigue ? { texto: 'Volver a Aceptó', hacer: async () => {
      const e = /** @type {any} */ (await CTX.volverEstado(c.id, creador.p.id, 'acepto'));
      volvio = !!e?.ok && e.antes === 'publico';
    } } : null,
    deshacer: async () => {
      const fila = { ...pz }; delete fila.id; delete fila.updated_at;
      const r2 = await guardando(crearPiezas([fila]), 'la publicación', { id });
      if (!r2.ok || !r2.valor?.length) return false;
      const e2 = PZ.get(c.id); if (e2) e2.filas = [...e2.filas, ...r2.valor].sort((a, b) => a.id - b.id);
      sincronizar(c.id);
      if (CTX.campana()?.id === c.id) { repintarTabla(); alCambiar(); }
      CTX.piezasCambiaron?.(c.id);
      // si se usó "Volver a Aceptó", la pieza vuelve con su "Publicó"
      if (volvio) await CTX.volverEstado(c.id, creador.p.id, 'publico');
      return true;
    },
  });
};

/* ---------- importar CSV o Excel ---------- */
const celdasDe = async archivo => {
  if (/\.xlsx$/i.test(archivo.name)) {
    const { readSheet } = await importarOAvisar(() => import('read-excel-file/browser'));   // S106 (R7)
    return /** @type {unknown[][]} */ (await readSheet(archivo));
  }
  return leerCsv(await archivo.text());
};

/**
 * hv-2: "Deshacer" de una importación. Vuelve a sus cifras de antes las piezas de la campaña `cid` (aunque ya no esté
 * a la vista) que siguen con lo importado: lo que otra persona editó después no se pisa. De a TANDA a la vez; si
 * alguna no se guarda, dice cuántas. @param {string} cid
 * @param {{id: number, importado: Record<string, number | null>, antes: Record<string, number | null>}[]} buenos
 */
export const deshacerImportacion = async (cid, buenos) => {
  const volver = restaurables(buenos, piezasDeCampana(cid));
  const r = await enTandas(volver, TANDA, ({ pieza, antes }) => guardarCifrasR(pieza, antes));
  sincronizar(cid); CTX.repintarCifras();
  const malas = r.filter(x => !x.antes).length;
  return malas ? { ok: false, motivo: `${malas} de ${volver.length} publicaciones no volvieron a sus cifras de antes` } : true;
};

// El resultado de la última importación de cifras de cada campaña. La vista se repinta con cualquier cambio en vivo de un
// compañero (o la carga real): si el resultado solo viviera en el <p> de ese momento, se perdía o caía en uno que ya no
// está en la página (E2E s56 con la suite en paralelo). Se escribe en el que esté a la vista y se pinta con la sección.
const RES_CSV = new Map();
/** @param {string} cid @returns {string} */
export const resCsvDe = cid => RES_CSV.get(cid) || '';
const ponerResCsv = (cid, texto) => {
  RES_CSV.set(cid, texto);
  if (CTX.campana()?.id === cid) $('cvCsvRes').textContent = texto;
};

export const importar = async archivo => {
  const c = CTX.campana(); if (!c) return;
  const cid = c.id;
  let celdas;
  try { celdas = await celdasDe(archivo); } catch (e) {
    ponerResCsv(cid, esVersionNueva(e) ? textoRecargar('leer el Excel') : 'No se pudo leer el archivo: usa un CSV o un Excel (.xlsx).');
    return;
  }
  const imp = filasImportacion(celdas);
  const piezas = piezasDeCampana(cid);
  const linkDe = new Map(piezas.map(f => [f.id, f.link]));
  const x = cruzarImportacion(imp.filas, piezas);
  // de a TANDA, en orden: así se sabe cuáles fallaron (antes iban las 67 a la vez y las que fallaban no se decían)
  const resultados = await enTandas(x.actualizar, TANDA, async ({ id, cambios }) => {
    const pz = piezasDeCampana(cid).find(f => f.id === id);
    const r = pz ? await guardarCifrasR(pz, conDerivadas(pz, cambios)) : { antes: null, error: null };
    return { id, link: linkDe.get(id) || '', importado: cambios, ...r };
  });
  const buenos = resultados.filter(r => r.antes);
  const fallidas = resultados.filter(r => !r.antes);
  ponerResCsv(cid, resumenImportacion({ ok: buenos.length, fallidas, sinPieza: x.sinPieza, errores: imp.errores }));
  if (fallidas.length) {
    // El indicador termina en el error aunque la última respuesta haya sido buena (guardado.js borra "Sin conexión"
    // con el primer guardado bueno): se le pasa la falla de esta importación, de red si alguna fue de red.
    const error = (fallidas.find(f => f.error?.tipo === 'red') || fallidas.find(f => f.error))?.error
      || new Error('esas publicaciones ya no están en la campaña');
    void guardando(Promise.reject(error), `parte de la importación (${fallidas.length} ${fallidas.length === 1 ? 'publicación' : 'publicaciones'})`);
    sfx('nada');
  } else if (buenos.length) sfx('listo');
  if (!buenos.length && !fallidas.length) return;
  const n = fallidas.length;
  const texto = !n ? `Cifras importadas: ${buenos.length}`
    : buenos.length ? `Cifras importadas: ${buenos.length}; ${n} no se ${n === 1 ? 'guardó' : 'guardaron'} (vuelve a importar el mismo archivo)`
      : `No se ${n === 1 ? 'guardó la cifra de 1 publicación' : `guardaron las cifras de ${n} publicaciones`}: vuelve a importar el mismo archivo`;
  // un solo Deshacer para toda la importación (una entrada en el historial, no una por fila)
  avisar(texto, {
    que: `cifras importadas (${buenos.length})`,
    deshacer: buenos.length ? () => deshacerImportacion(cid, buenos.map(({ id, importado, antes }) => ({ id, importado, antes }))) : null,
    ...(n ? { duracion: 8000 } : {}),
  });
};
