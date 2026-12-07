// Publicaciones de una campaña (vistas/publicaciones.js): pegar links, reconocer a qué creador va cada uno y guardarlos
// (la primera pieza de un creador lo deja en "Publicó"), con un solo "Deshacer".
import { esc, urlSegura } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { RED, logo } from '../../ui/redes.js';
import { sfx } from '../../ui/sonido.js';
import { hoyISO } from '../../ui/fechas.js';
import { guardando } from '../../ui/guardado.js';
import { avisar } from '../../ui/avisos.js';
import { partirLinks } from '../../calculo/links.js';
import { candidatosPieza, filaNueva } from '../../calculo/piezas.js';
import { enTandas, TANDA } from '../../calculo/importar-cifras.js';
import { registrarPiezas, soltarPiezas, borrarPiezas } from '../../datos/piezas.js';
import { todasCampanas } from '../../app/estado.js';
import { PZ, TIPO_LBL, CTX, piezasDeCampana, sincronizar, alCambiar, linkCorto, quienTxt } from './estado.js';
import { leer, repintarTabla } from './tabla.js';

/** Lo pegado (por campaña): el texto y, por link, a quién va. */
const PEGADO = new Map();

/* ---------- pegar links ---------- */
export const pegadoDe = cid => PEGADO.get(cid) || { texto: '', links: [], ignorados: [], repetidos: 0 };

/** Recalcula lo pegado y a quién va cada link (conserva lo que el equipo ya eligió para un link). */
export const reconocer = texto => {
  const c = CTX.campana(); if (!c) return;
  const antes = pegadoDe(c.id);
  const elegidos = new Map(antes.links.map(x => [x.link.linkNormalizado, x.elegido]));
  const r = partirLinks(texto);
  const creadores = CTX.creadores().map(f => f.p);
  const ya = new Set(piezasDeCampana(c.id).map(p => p.link));
  PEGADO.set(c.id, {
    texto, ignorados: r.ignorados, repetidos: r.repetidos,
    links: r.links.map(link => {
      const k = candidatosPieza(link, creadores);
      const previo = elegidos.get(link.linkNormalizado);
      return { link, ...k, elegido: previo !== undefined ? previo : k.elegido, ya: ya.has(link.linkNormalizado) };
    }),
  });
  $('cvPrev').innerHTML = prevHTML();
};

const opcionesCreador = (x, i, creadores) => {
  const cand = new Set(x.candidatos);
  const op = p => `<option value="${esc(p.id)}"${p.id === x.elegido ? ' selected' : ''}>${esc(quienTxt(p))}</option>`;
  const primeros = creadores.filter(p => cand.has(p.id)), otros = creadores.filter(p => !cand.has(p.id));
  return `<select class="cv-pz-quien" data-prev-i="${i}" aria-label="Creador de la publicación ${i + 1}">
    <option value=""${x.elegido ? '' : ' selected'}>Elegir creador…</option>${primeros.map(op).join('')}${
    otros.length ? `<optgroup label="Sin cuenta en ${esc(RED[x.link.red] || 'esa red')}">${otros.map(op).join('')}</optgroup>` : ''}</select>`;
};

export const prevHTML = () => {
  const c = CTX.campana(); if (!c) return '';
  const g = pegadoDe(c.id);
  if (!g.links.length && !g.ignorados.length) return g.texto.trim()
    ? '<p class="cv-pz-nota">No se encontró ningún link en lo pegado.</p>' : '';
  const creadores = CTX.creadores().map(f => f.p);
  const listos = g.links.filter(x => x.elegido && !x.ya).length;
  const filas = g.links.map((x, i) => `<li data-prev="${i}"${x.ya ? ' class="ya"' : ''}>
      <span class="cv-red">${RED[x.link.red] ? logo(x.link.red) + esc(RED[x.link.red]) : 'Otra página'}</span>
      <span class="cv-pz-tipo">${esc(TIPO_LBL[x.link.tipo] || x.link.tipo)}</span>
      <a class="cv-pz-link" href="${esc(urlSegura(x.link.linkNormalizado))}" target="_blank" rel="noopener noreferrer">${esc(linkCorto(x.link.linkNormalizado))}</a>
      ${x.ya ? '<span class="cv-pz-ya">Ya registrada</span>'
        : `${x.link.usuario ? `<span class="cv-pz-u${x.porUsuario ? ' ok' : ''}">@${esc(x.link.usuario)}${x.porUsuario ? '' : ' · no está en la campaña'}</span>` : ''}
           ${opcionesCreador(x, i, creadores)}`}
    </li>`).join('');
  const notas = [
    g.repetidos ? `${g.repetidos} ${g.repetidos === 1 ? 'link repetido' : 'links repetidos'} se ${g.repetidos === 1 ? 'contó' : 'contaron'} una vez.` : '',
    g.ignorados.length ? `${g.ignorados.length === 1 ? 'Este link no es una publicación' : 'Estos links no son publicaciones'} (un perfil o un canal): ${g.ignorados.map(esc).join(', ')}` : '',
  ].filter(Boolean);
  return `<ul class="cv-pz-prev" aria-label="Links reconocidos">${filas}</ul>
    ${notas.map(n => `<p class="cv-pz-nota">${n}</p>`).join('')}
    <div class="cv-pz-acc"><button type="button" class="pbtn" id="cvPzGuardar" data-accion="cv-pz-guardar"${listos ? '' : ' disabled'}>${
      listos ? `Guardar ${listos} ${listos === 1 ? 'publicación' : 'publicaciones'}` : 'Elige el creador de cada link'}</button></div>`;
};

/* ---------- guardar lo pegado ---------- */
/**
 * Deja en "Publicó" a los creadores de piezas recién registradas en la campaña `cid` (aunque ya no esté a la vista):
 * de a TANDA a la vez, con el guardado del estado de la tabla de creadores (ponerEstado de vistas/campana.js, que
 * lleva VERSIONES, GUARDANDO, los ids fundidos y el estado de antes). Devuelve [pid, antes] de los que cambiaron,
 * para "Deshacer". @param {string} cid @param {string[]} pids
 */
const marcarPublicados = async (cid, pids) => {
  const unicos = [...new Set(pids)];
  const r = await enTandas(unicos, TANDA, pid => CTX.marcarPublico(cid, pid));
  return unicos.flatMap((pid, i) => (r[i]?.ok && r[i].antes && r[i].antes !== 'publico' ? [[pid, r[i].antes]] : []));
};

/**
 * hv-1: registrarPiezas no es atómico. Si falló a mitad (después del upsert), lo creado ya está en la base: se relee
 * la campaña para que la tabla lo muestre, lo pegado que ya quedó pasa a "Ya registrada" (el botón ofrece guardar
 * solo lo que falta) y sus creadores pasan a "Publicó". @param {{id: string}} c @param {any[]} listos
 */
const rescatar = async (c, listos) => {
  await leer(c.id);
  const clave = (pid, link) => `${pid}\u001f${link}`;
  const quedaron = new Set(piezasDeCampana(c.id).map(f => clave(f.persona_id, f.link)));
  const links = new Set(piezasDeCampana(c.id).map(f => f.link));
  const g = PEGADO.get(c.id);
  if (g) for (const x of g.links) if (links.has(x.link.linkNormalizado)) x.ya = true;
  if (CTX.campana()?.id === c.id && $('cvPrev')) $('cvPrev').innerHTML = prevHTML();
  await marcarPublicados(c.id, listos.filter(x => quedaron.has(clave(x.elegido, x.link.linkNormalizado))).map(x => x.elegido));
};

export const guardarPegado = async () => {
  const c = CTX.campana(); if (!c) return;
  const g = pegadoDe(c.id);
  const listos = g.links.filter(x => x.elegido && !x.ya);
  if (!listos.length) return;
  const btn = $('cvPzGuardar'); if (btn) { btn.setAttribute('disabled', ''); btn.textContent = 'Guardando…'; }
  const hoy = hoyISO();
  // S61: un link que ya estaba sin campaña (lo trajo el importador) se asigna a esta; uno de otra campaña, no.
  const r = await guardando(registrarPiezas(listos.map(x => filaNueva(x.link, x.elegido, c.id, hoy)), c.id), 'las publicaciones', { id: c.id });
  // Mientras la red contesta se pudo abrir otra campaña: la pantalla se toca solo si sigue siendo esta.
  const aLaVista = () => CTX.campana()?.id === c.id;
  if (!r.ok) { await rescatar(c, listos); return; }
  const { creadas, asignadas, previas, enOtra, yaAqui, aqui = [], ocultas } = r.valor;
  const nuevas = [...creadas, ...asignadas];
  const est = PZ.get(c.id) || { estado: 'ok', filas: [] };
  // hv-1: las que ya estaban en la campaña y esta pantalla no conocía (un intento anterior que falló a mitad, otra
  // persona) se agregan; las que ya se veían no vuelven a marcar a su creador.
  const conocidas = new Set(est.filas.map(f => f.id));
  const desconocidas = aqui.filter(f => !conocidas.has(f.id));
  est.filas = [...est.filas, ...nuevas, ...desconocidas].sort((a, b) => a.id - b.id);
  PZ.set(c.id, est);
  PEGADO.delete(c.id);
  if (aLaVista()) {
    if ($('cvLinks')) /** @type {HTMLTextAreaElement} */ ($('cvLinks')).value = '';
    $('cvPrev').innerHTML = '';
    repintarTabla();
  }
  alCambiar(c.id);
  CTX.piezasCambiaron?.(c.id);
  // la primera pieza de un creador lo deja en "Publicó" (en esta campaña, aunque ya no esté a la vista). Los estados
  // van en paralelo y el aviso no los espera: "Deshacer" sí. Cada estado que cambia suena (ponerEstado); este
  // sonido, solo si no hay estados que cambiar.
  const marcar = [...nuevas, ...desconocidas].map(f => f.persona_id);
  if (!marcar.length) sfx('tick');
  const cambiados = marcarPublicados(c.id, marcar);
  avisar(textoRegistro(nuevas.length, yaAqui, enOtra, ocultas), { deshacer: marcar.length ? async () => {
    const r2 = nuevas.length ? await guardando((async () => {
      await borrarPiezas(creadas.map(f => f.id));
      await soltarPiezas(previas, c.id);
    })(), 'las publicaciones', { id: c.id }) : { ok: true };
    if (!r2.ok) return false;
    const ids = new Set(nuevas.map(f => f.id));
    const e2 = PZ.get(c.id); if (e2) e2.filas = e2.filas.filter(f => !ids.has(f.id));
    for (const [pid, antes] of await cambiados) await CTX.volverEstado(c.id, pid, antes);
    // las asignadas vuelven a memoria sin campaña y con el extra que tenían, como quedaron en la base
    const extraDe = new Map(previas.map(x => [x.id, x.extra]));
    sincronizar(c.id, asignadas.map(f => ({ ...f, campana_id: null, extra: extraDe.get(f.id) ?? f.extra })));
    if (CTX.campana()?.id === c.id) { repintarTabla(); alCambiar(); }
    CTX.piezasCambiaron?.(c.id);
    return true;
  } : null });
  await cambiados;
};

/**
 * Lo que dice el aviso al guardar: cuántas quedaron en la campaña, cuántas ya estaban y (S61) en qué otra campaña
 * está un link que no se movió.
 * @param {number} guardadas @param {number} yaAqui @param {{campana_id: string}[]} enOtra
 * @param {number} [ocultas] S81: las que ya están en una campaña que esta persona no ve
 */
const textoRegistro = (guardadas, yaAqui, enOtra, ocultas = 0) => {
  let t = `${guardadas} ${guardadas === 1 ? 'publicación guardada' : 'publicaciones guardadas'}`;
  if (yaAqui) t += ` (${yaAqui} ya ${yaAqui === 1 ? 'estaba registrada' : 'estaban registradas'})`;
  if (enOtra.length) {
    const nombre = id => todasCampanas().find(x => String(x.id) === String(id))?.nombre || id;
    const nombres = [...new Set(enOtra.map(x => x.campana_id))].map(id => `«${nombre(id)}»`).join(', ');
    t += `. ${enOtra.length} ${enOtra.length === 1 ? 'ya está' : 'ya están'} en otra campaña: ${nombres}`;
  }
  if (ocultas) t += `. ${ocultas} ${ocultas === 1 ? 'ya está registrada' : 'ya están registradas'} en una campaña de otra persona`;
  return t;
};
