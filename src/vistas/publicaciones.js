// "Publicaciones" de una campaña (S56): la sección de la vista tipo Lefty (vistas/campana.js) donde el
// equipo registra lo que publicó cada creador.
//   * Pegar uno o varios links → se reconoce la red y, si el link lo trae, el usuario (calculo/links.js); cada link
//     va a un creador de la campaña (calculo/piezas.js: candidatosPieza; en Instagram se elige, con el único
//     candidato preseleccionado) → Guardar crea las filas de `piezas` con la campaña (datos/piezas.js).
//   * La primera pieza de un creador lo deja en "Publicó" (el mismo guardado del estado que la tabla de creadores).
//   * La tabla de piezas con sus cifras editables en línea (ER y EMV se recalculan: el EMV con la fórmula del
//     equipo) e "Importar CSV" (o .xlsx) con link, impresiones, alcance, likes, comentarios, compartidos.
//   * Las cifras de la campaña suman estas piezas (cifrasConPiezas).
// Sin la captura automática encendida no se llama a nada externo: las cifras se escriben a mano o se importan.
//   * S99: con la captura automática configurada (APIFY_TOKEN en Supabase) y encendida, "Actualizar cifras" le pide a
//     la función `captura` las cifras de las piezas de la campaña (datos/captura.js), espera sus filas de `capturas` en
//     vivo, relee las piezas y dice cuánto costó, con un solo "Deshacer". Sin token, el botón no existe. Cada pieza dice
//     de dónde y de cuándo es su cifra (calculo/captura.js: origenCifra).
//   * S109: si el pedido se corta (60 s) no se ofrece reintentarlo: "Las cifras pueden estar en camino" y se mira si su
//     corrida ya existe (capturasEnCurso); si no hay ninguna, el pedido no llegó y el botón vuelve.
import { esc, nf, pf, clp, urlSegura } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { RED, logo } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { hoyISO } from '../ui/fechas.js';
import { guardando } from '../ui/guardado.js';
import { avisar } from '../ui/avisos.js';
import { importarOAvisar, esVersionNueva, textoRecargar } from '../ui/version-nueva.js';
import { barra, esqueleto, errorBloque } from '../ui/esqueleto.js';
import { partirLinks } from '../calculo/links.js';
import {
  CAMPOS_CIFRA, candidatosPieza, numeroCifra, leerCsv, filasImportacion, cruzarImportacion, derivadas,
  totalesPiezas, filaNueva,
} from '../calculo/piezas.js';
import { enTandas, TANDA, resumenImportacion, restaurables } from '../calculo/importar-cifras.js';
import { estadoDe } from '../calculo/seguimiento.js';
import { capturaVisible, textoCosto, textoMotivo, origenCifra, finDeCorridas, cambiosDeCaptura } from '../calculo/captura.js';
import { estadoCaptura, estadoCapturaGuardado, actualizarCifras, leerCapturas, escucharCapturas, capturasEnCurso }
  from '../datos/captura.js';
import { capturaCampanaHTML, repintarCapturaCampana } from './captura-campana.js';
import { leerPiezas, crearPiezas, registrarPiezas, soltarPiezas, editarPieza, borrarPiezas } from '../datos/piezas.js';
import { formCalc } from './formulas.js';
import { CFG, P, PID, todasCampanas } from '../app/estado.js';
import { filasActuales } from '../datos/memoria.js';
import { piezaDe } from '../datos/adaptador.js';
import { revisionDe, chipsChequeo } from '../calculo/cruce.js';

/** Las piezas leídas por campaña: {estado: 'leyendo' | 'ok' | 'error', filas}. */
const PZ = new Map();
/** S94: las publicaciones resaltadas por el resumen del cruce (vistas/cruce.js): {cid, ids}. */
let RESALTE = { cid: null, ids: new Set() };
/** Lo pegado (por campaña): el texto y, por link, a quién va. */
const PEGADO = new Map();
/** S99: "Actualizar cifras" por campaña: {pidiendo: boolean, texto: string}. */
const PIDE = new Map();
/** Cada cuánto se miran las corridas si no llega el aviso en vivo, y cuándo se deja de esperar. */
const SONDEO_MS = 20000;
const ESPERA_MAX_MS = 30 * 60 * 1000;
const CAMPO_LBL = { impresiones: 'Impresiones', alcance: 'Alcance', likes: 'Likes', comentarios: 'Comentarios', compartidos: 'Compartidos' };
const TIPO_LBL = { post: 'Publicación', reel: 'Reel', igtv: 'IGTV', story: 'Historia', video: 'Video', foto: 'Fotos', short: 'Short', link: 'Link' };

/**
 * Lo que la vista de la campaña le pasa a esta sección. `marcarPublico` y `volverEstado` reciben la campaña: lo que
 * llega tarde (la respuesta del guardado, "Deshacer") va a la campaña donde se guardó, no a la que está a la vista.
 * @type {{campana: () => any, creadores: () => {p: any, h: any}[],
 *   marcarPublico: (cid: string, pid: string) => Promise<{ok: boolean, antes?: string} | null>,
 *   volverEstado: (cid: string, pid: string, estado: string) => Promise<unknown>, repintarCifras: () => void,
 *   piezasCambiaron?: (cid: string) => void}} `piezasCambiaron` (S87): se registraron o borraron piezas de esa campaña
 */
let CTX;

/** Las piezas ya leídas de una campaña (vacío mientras se leen). @param {string} cid */
export const piezasDeCampana = cid => (PZ.get(cid)?.estado === 'ok' ? PZ.get(cid).filas : []);

/**
 * Deja en memoria las piezas de la campaña tal como están en la base: en `p.top_posts` de cada creador (de ahí salen
 * las cifras de la lista de Campañas, de la vista y del panel de Clientes: cifrasDeCampana) y en las filas crudas de
 * la carga (S47: si el estado se rearma desde ellas, las piezas siguen ahí). Así nada pide recargar.
 * Una pieza que el importador trajo sin campaña y que se le asignó (S61) ya estaba en memoria con `campana_id` null:
 * sale de ahí (en las filas, por id; en `top_posts`, por el link, único por creador en la base) para no quedar doble.
 * `sueltas`: las que "Deshacer" devolvió a sin campaña, que vuelven a memoria así.
 * @param {string} cid @param {any[]} [sueltas]
 */
const sincronizar = (cid, sueltas = []) => {
  if (PZ.get(cid)?.estado !== 'ok') return;
  const filas = [...PZ.get(cid).filas, ...sueltas];
  const ids = new Set(filas.map(f => f.id));
  const crudas = filasActuales();
  if (crudas?.piezas) crudas.piezas = [...crudas.piezas.filter(f => f.campana_id !== cid && !ids.has(f.id)), ...filas];
  const personaDeFila = f => PID.get(f.persona_id) || P.find(x => Array.isArray(x.ids) && x.ids.includes(f.persona_id));
  const links = new Map();   // persona → los links que vuelven abajo
  for (const f of filas) {
    const p = personaDeFila(f);
    if (p) links.set(p, (links.get(p) || new Set()).add(f.link));
  }
  for (const p of P) {
    const suyos = links.get(p);
    if (!p.top_posts?.some(t => t.cid === cid || suyos?.has(t.link))) continue;
    p.top_posts = p.top_posts.filter(t => t.cid !== cid && !suyos?.has(t.link));   // vuelven abajo, como están en la base
    if (!p.top_posts.length) delete p.top_posts;
  }
  for (const f of filas) {
    const p = personaDeFila(f);
    if (p) (p.top_posts ||= []).push(piezaDe(f));
  }
};
/** Tras leer o cambiar piezas: la memoria al día y las cifras de la campaña repintadas. */
const alCambiar = (cid = CTX.campana()?.id) => { if (cid) sincronizar(cid); CTX.repintarCifras(); };

const leer = async cid => {
  const prev = PZ.get(cid);   // al releer, lo que ya se veía sigue a la vista
  PZ.set(cid, { estado: prev?.estado === 'ok' ? 'ok' : 'leyendo', filas: prev?.filas || [] });
  try {
    const filas = await leerPiezas(cid);
    PZ.set(cid, { estado: 'ok', filas });
  } catch {
    PZ.set(cid, { estado: 'error', filas: PZ.get(cid)?.filas || [] });
  }
  sincronizar(cid);
  if (CTX?.campana()?.id === cid) { repintarTabla(); alCambiar(); }
};

const linkCorto = l => l.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
const quienTxt = p => '@' + (p?.u || '—');
const personaDe = pid => CTX.creadores().find(f => f.p.id === pid)?.p || null;
/** La fila {p, h} del creador de una pieza en la campaña a la vista (también si la pieza es de un id fundido). */
const filaCreadorDe = pid => CTX.creadores().find(f => f.p.id === pid || (Array.isArray(f.p.ids) && f.p.ids.includes(pid))) || null;
const seguidoresDe = (p, red) => {
  const k = (p?.cuentas || []).find(x => x.red === red);
  return Number(k?.seg) || Number(p?.seg) || null;
};
const emvDe = imp => formCalc('emv', { impresiones: imp, emv_imp: CFG.emv_imp || 0 });

/* ---------- pegar links ---------- */
const pegadoDe = cid => PEGADO.get(cid) || { texto: '', links: [], ignorados: [], repetidos: 0 };
// El resultado de la última importación de cifras de cada campaña. La vista se repinta con cualquier cambio en vivo de un
// compañero (o la carga real): si el resultado solo viviera en el <p> de ese momento, se perdía o caía en uno que ya no
// está en la página (E2E s56 con la suite en paralelo). Se escribe en el que esté a la vista y se pinta con la sección.
const RES_CSV = new Map();
const ponerResCsv = (cid, texto) => {
  RES_CSV.set(cid, texto);
  if (CTX.campana()?.id === cid) $('cvCsvRes').textContent = texto;
};

/** Recalcula lo pegado y a quién va cada link (conserva lo que el equipo ya eligió para un link). */
const reconocer = texto => {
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

const prevHTML = () => {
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

/* ---------- la tabla ---------- */
const celdaCifra = (pz, campo, quien) => `<td class="r"><input class="cv-pz-in" type="text" inputmode="decimal" autocomplete="off"
  data-pz-id="${pz.id}" data-campo="${campo}" value="${pz[campo] != null ? esc(nf(pz[campo])) : ''}" placeholder="—"
  aria-label="${CAMPO_LBL[campo]} de la publicación de ${esc(quien)}"></td>`;

/**
 * S99: de dónde y de cuándo es la cifra ("Apify, hoy", "a mano, 3 nov", "export, 12 nov"). Solo con la captura
 * configurada (aunque esté apagada: puede haber cifras de Apify de antes); sin APIFY_TOKEN la tabla queda como antes.
 */
const origenHTML = pz => {
  if (!estadoCapturaGuardado()?.configurado) return '';
  const o = origenCifra(pz, hoyISO());
  return `<span class="cv-pz-origen">${o ? ` · ${esc(o)}` : ''}</span>`;
};

// S94: lo que le falta a la publicación según el cruce (Sin #ad, Sin hashtag, Sin mención), en texto
const chipsHTML = pz => {
  const l = chipsChequeo(revisionDe(pz, CTX.campana(), CFG));
  return l.length ? `<span class="cv-pz-chk">${l.map(t => `<span class="cv-pz-falta">${esc(t)}</span>`).join('')}</span>` : '';
};

const filaPzHTML = pz => {
  const p = personaDe(pz.persona_id);
  const quien = quienTxt(p);
  const resaltada = RESALTE.cid === pz.campana_id && RESALTE.ids.has(pz.id);
  return `<tr data-pz="${pz.id}"${resaltada ? ' class="cv-pz-resalte"' : ''}>
    <td class="nombre"><b>${esc(quien)}</b>
      <span class="dato">${pz.red && RED[pz.red] ? `<span class="cv-red">${logo(pz.red)}${esc(RED[pz.red])}</span> · ` : ''}<a
        class="cv-pz-link" href="${esc(urlSegura(pz.link))}" target="_blank" rel="noopener noreferrer">${esc(TIPO_LBL[pz.tipo] || pz.tipo || 'Link')}</a>${
        origenHTML(pz)}</span>${chipsHTML(pz)}</td>
    ${CAMPOS_CIFRA.map(k => celdaCifra(pz, k, quien)).join('')}
    <td class="r" data-er>${pz.er != null ? pf(pz.er) : '<span class="cv-nada">—</span>'}</td>
    <td class="r" data-emv>${pz.emv != null ? clp(pz.emv) : '<span class="cv-nada">—</span>'}</td>
    <td class="cv-pz-borrar"><button type="button" class="cv-pz-x" data-accion="cv-pz-borrar" data-id="${pz.id}"
      aria-label="Borrar la publicación de ${esc(quien)}">×</button></td></tr>`;
};

const pieHTML = filas => {
  const t = totalesPiezas(filas);
  const v = (x, f = nf) => x != null ? f(x) : '—';
  return `<tr><th scope="row">Total · ${nf(t.piezas)} ${t.piezas === 1 ? 'pieza' : 'piezas'}</th>
    <td class="r">${v(t.impresiones)}</td><td class="r">${v(t.alcance)}</td>
    <td class="r" colspan="3">${t.interacciones != null ? `${nf(t.interacciones)} interacciones` : '—'}</td>
    <td></td><td class="r">${v(t.emv, clp)}</td><td></td></tr>`;
};

const tablaHTML = () => {
  const c = CTX.campana(); if (!c) return '';
  const est = PZ.get(c.id)?.estado;
  const filas = piezasDeCampana(c.id);
  if (est === 'error') return errorBloque({ que: 'las publicaciones', clave: 'piezas', accion: 'cv-pz-reintentar' });
  if (est !== 'ok') return esqueleto('Leyendo las publicaciones…', `<div class="cv-tabla">${[1, 2].map(() =>
    `<p class="cv-pz-esq">${barra(180, 14)}${barra(90, 14)}${barra(90, 14)}</p>`).join('')}</div>`);
  if (!filas.length) return '<p class="cv-vacia">Todavía no hay publicaciones registradas. Pega arriba los links de lo que publicó cada creador.</p>';
  return `<div class="cv-tabla"><table class="htab cv-pzt" id="cvPiezas">
    <thead><tr><th>Publicación</th>${CAMPOS_CIFRA.map(k => `<th class="r">${CAMPO_LBL[k]}</th>`).join('')}
      <th class="r">ER</th><th class="r">EMV</th><th><span class="cv-sr">Borrar</span></th></tr></thead>
    <tbody>${filas.map(filaPzHTML).join('')}</tbody>
    <tfoot>${pieHTML(filas)}</tfoot></table></div>`;
};

const repintarTabla = () => {
  const el = $('cvPzTabla'); if (!el) return;
  el.innerHTML = tablaHTML();
  const n = piezasDeCampana(CTX.campana()?.id).length;
  if ($('cvPubN')) $('cvPubN').textContent = `${n} ${n === 1 ? 'registrada' : 'registradas'}`;
};

/**
 * S94: resalta en la tabla las publicaciones de un grupo del resumen del cruce (las sin #ad, sin hashtag o sin mención).
 * @param {string} cid @param {number[]} ids
 */
export const resaltarPiezas = (cid, ids) => { RESALTE = { cid, ids: new Set(ids) }; repintarTabla(); };

/** Al volver a abrir una campaña ya leída, relee sus piezas (otro miembro pudo registrar alguna). @param {string} cid */
export const releerPiezas = cid => { if (PZ.has(cid)) leer(cid); };

/** La sección entera (vistas/campana.js la pinta en la vista de la campaña). */
export const publicacionesHTML = () => {
  const c = CTX.campana(); if (!c) return '';
  if (!PZ.has(c.id)) leer(c.id);
  const n = piezasDeCampana(c.id).length;
  // S99: el estado de la captura se pregunta una vez (queda 10 min); cuando llega, se pinta el botón si corresponde y,
  // si cambió (de no configurada a configurada), la tabla con el origen de cada cifra
  const antes = !!estadoCapturaGuardado()?.configurado;
  estadoCaptura().then(e => {
    if (CTX.campana()?.id !== c.id) return;
    repintarCaptura();
    if (!!e?.configurado !== antes) repintarTablaSiNoSeEdita();
  }, () => {});
  return `<div class="cv-bcab"><h2 id="cvPubTit">Publicaciones</h2><span id="cvPubN">${n} ${n === 1 ? 'registrada' : 'registradas'}</span></div>
    <div class="cv-pz-pegar">
      <label for="cvLinks">Pega uno o varios links de lo que publicaron (Instagram, TikTok, YouTube u otros)</label>
      <textarea id="cvLinks" rows="2" spellcheck="false" placeholder="https://www.tiktok.com/@usuario/video/…">${esc(pegadoDe(c.id).texto)}</textarea>
      <div id="cvPrev" aria-live="polite">${prevHTML()}</div>
    </div>
    <div class="cv-pz-csv">
      <label class="pbtn sec" for="cvCsv">Importar cifras (CSV o Excel)</label>
      <input type="file" id="cvCsv" class="cv-sr" accept=".csv,.txt,.xlsx,text/csv">
      <span id="cvCsvNota">${notaCsv()}</span>
    </div>
    <div class="cv-pz-auto" id="cvPzAuto">${capturaHTML(c)}</div>
    <div id="cvCapCampana">${capturaCampanaHTML(c)}</div>
    <p class="cv-pz-res" id="cvCsvRes" role="status">${esc(RES_CSV.get(c.id) || '')}</p>
    <div id="cvPzTabla">${tablaHTML()}</div>`;
};

/* ---------- S99: "Actualizar cifras" (captura automática con Apify) ---------- */
const notaCsv = () => `Columnas: link, impresiones, alcance, likes, comentarios, compartidos.${!capturaVisible(estadoCapturaGuardado())
  ? ' Las cifras se escriben a mano: no hay captura automática activada.' : ''}`;

/** El botón y lo que pasó con el último pedido. Sin la captura configurada y encendida, nada. */
const capturaHTML = c => {
  if (!capturaVisible(estadoCapturaGuardado())) return '';
  const p = PIDE.get(c.id);
  return `<button type="button" class="pbtn sec" id="cvPzActualizar" data-accion="cv-pz-actualizar"${
    p?.pidiendo ? ' disabled aria-busy="true"' : ''}>Actualizar cifras</button>
    <span class="cv-pz-captura" id="cvPzCapturaTxt" role="status">${esc(p?.texto || '')}</span>`;
};
/** Repinta la tabla, salvo que alguien esté escribiendo una cifra en ella (no le quita el foco). */
const repintarTablaSiNoSeEdita = () => {
  const el = $('cvPzTabla');
  const foco = typeof document !== 'undefined' ? document.activeElement : null;
  if (el && !(foco && typeof el.contains === 'function' && el.contains(foco))) repintarTabla();
};
const repintarCaptura = () => {
  const c = CTX.campana(); if (!c) return;
  const el = $('cvPzAuto'); if (el) el.innerHTML = capturaHTML(c);
  const nota = $('cvCsvNota'); if (nota) nota.textContent = notaCsv();
  repintarCapturaCampana();   // S102: lo gastado y el tope propio (solo admin, con la captura configurada)
};
/** @param {string} cid @param {{pidiendo: boolean, texto: string}} estado */
const ponerPide = (cid, estado) => { PIDE.set(cid, estado); if (CTX.campana()?.id === cid) repintarCaptura(); };

/**
 * Pide las cifras de la campaña `cid`. Lo que llega después va a esa campaña aunque ya no esté a la vista.
 * @param {string} cid
 */
const pedirCifras = async cid => {
  if (!cid || PIDE.get(cid)?.pidiendo) return;
  // cómo estaban las piezas: lo que "Deshacer" devuelve
  const antes = piezasDeCampana(cid).map(p => ({ ...p, extra: { ...(p.extra || {}) } }));
  ponerPide(cid, { pidiendo: true, texto: 'Pidiendo cifras… (tarda unos minutos)' });
  // S109 (R5): el corte (60 s sin respuesta, o la red que se cae a mitad) no dice si el pedido llegó: no va a la barra
  // con "Reintentar" (otro pedido podría ser otra corrida pagada); se mira si su corrida ya existe
  const pedido = actualizarCifras(cid).catch(e => (e?.tipo === 'red' ? { ok: false, motivo: EN_CAMINO } : Promise.reject(e)));
  const r = await guardando(pedido, 'el pedido de cifras', { id: cid, reintentar: () => pedirCifras(cid) });
  if (!r.ok) { ponerPide(cid, { pidiendo: false, texto: '' }); return; }
  const v = r.valor || {};
  if (v.motivo === EN_CAMINO) { await buscarPedido(cid, antes); return; }
  if (!v.ok) {
    if (v.motivo === 'apagada' || v.motivo === 'no_configurado') await estadoCaptura({ forzar: true });
    const e = estadoCapturaGuardado();
    ponerPide(cid, { pidiendo: false, texto: textoMotivo(v, { enfriarHoras: Number(e?.enfriar_horas) || 6, ahora: new Date() }) });
    sfx('nada');
    return;
  }
  esperarCorridas(cid, (v.capturas || []).map(Number), antes);
};

/** El motivo (solo del Radar) de un pedido que se cortó sin saber si llegó. */
const EN_CAMINO = 'en_camino';

/**
 * S109 (R5): tras el corte, ¿llegó el pedido? Si su corrida está en vuelo, la espera como siempre; si no hay ninguna,
 * no llegó y se puede volver a pedir.
 * @param {string} cid @param {any[]} antes
 */
const buscarPedido = async (cid, antes) => {
  ponerPide(cid, { pidiendo: true, texto: 'Las cifras pueden estar en camino…' });
  let filas;
  try { filas = await capturasEnCurso(cid); } catch {
    ponerPide(cid, { pidiendo: false, texto: 'Las cifras pueden estar en camino: vuelve a abrir la campaña en un rato' });
    return;
  }
  const ids = (filas || []).map((/** @type {any} */ f) => Number(f.id)).filter(Number.isFinite);
  if (!ids.length) {
    ponerPide(cid, { pidiendo: false, texto: 'El pedido no llegó. Vuelve a intentar' });
    sfx('nada');
    return;
  }
  esperarCorridas(cid, ids, antes);
};

/**
 * Espera las corridas en vivo (y, por si el aviso no llega, las mira cada SONDEO_MS). Al terminar todas, termina.
 * @param {string} cid @param {number[]} ids @param {any[]} antes
 */
const esperarCorridas = (cid, ids, antes) => {
  const filas = new Map(ids.map(id => [id, { id, estado: 'pendiente' }]));
  let listo = false;
  const inicio = Date.now();
  /** @type {() => void} */
  let parar = () => {};
  let sondeo = 0;
  const cerrar = () => { listo = true; parar(); window.clearInterval(sondeo); };
  const revisar = () => {
    if (listo) return;
    const fin = finDeCorridas([...filas.values()]);
    if (fin) { cerrar(); void terminarPedido(cid, fin, antes, ids); return; }
    if (Date.now() - inicio > ESPERA_MAX_MS) {
      cerrar();
      ponerPide(cid, { pidiendo: false, texto: 'Las cifras siguen en camino: vuelve a abrir la campaña en un rato' });
    }
  };
  parar = escucharCapturas(ids, f => { if (filas.has(f.id)) { filas.set(f.id, { ...filas.get(f.id), ...f }); revisar(); } });
  sondeo = window.setInterval(async () => {
    try { for (const f of await leerCapturas(ids)) if (filas.has(f.id)) filas.set(f.id, f); } catch { /* el próximo */ }
    revisar();
  }, SONDEO_MS);
  if (!ids.length) revisar();
};

/**
 * @param {string} cid @param {{resultado: string, costo: number}} fin @param {any[]} antes @param {number[]} ids
 */
const terminarPedido = async (cid, fin, antes, ids) => {
  await leer(cid);
  const cambios = fin.resultado === 'fallida' ? [] : cambiosDeCaptura(antes, piezasDeCampana(cid), ids);
  const texto = fin.resultado === 'fallida' ? 'No se pudieron traer las cifras. Vuelve a intentar más tarde'
    : `${fin.resultado === 'parcial' ? 'Parte de las cifras actualizadas' : 'Cifras actualizadas'} · ${textoCosto(fin.costo)}`;
  ponerPide(cid, { pidiendo: false, texto });
  sfx(fin.resultado === 'fallida' ? 'nada' : 'listo');
  const nombre = todasCampanas().find(x => String(x.id) === String(cid))?.nombre;
  avisar(CTX.campana()?.id === cid || !nombre ? texto : `${texto} («${nombre}»)`, {
    que: `cifras de Apify (${cambios.length})`,
    deshacer: cambios.length ? () => deshacerImportacion(cid, cambios) : null,
  });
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

const guardarPegado = async () => {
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

const editarCifra = async inp => {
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
const borrar = async id => {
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
const deshacerImportacion = async (cid, buenos) => {
  const volver = restaurables(buenos, piezasDeCampana(cid));
  const r = await enTandas(volver, TANDA, ({ pieza, antes }) => guardarCifrasR(pieza, antes));
  sincronizar(cid); CTX.repintarCifras();
  const malas = r.filter(x => !x.antes).length;
  return malas ? { ok: false, motivo: `${malas} de ${volver.length} publicaciones no volvieron a sus cifras de antes` } : true;
};

const importar = async archivo => {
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

/** Los clics y cambios de la sección. vistas/campana.js lo llama en su montarCampana(). */
export const montarPublicaciones = ctx => {
  CTX = ctx;
  let espera = 0;
  acciones({
    'cv-pz-guardar': () => guardarPegado(),
    'cv-pz-borrar': el => borrar(Number(el.dataset.id)),
    'cv-pz-reintentar': () => { const c = CTX.campana(); if (c) { leer(c.id); repintarTabla(); } },
    'cv-pz-actualizar': () => pedirCifras(CTX.campana()?.id),
  });
  const vista = $('vCampana');
  vista.addEventListener('input', e => {
    const t = e.target;
    if (!(t instanceof HTMLTextAreaElement) || t.id !== 'cvLinks') return;
    clearTimeout(espera);
    espera = window.setTimeout(() => reconocer(t.value), 120);
  });
  vista.addEventListener('change', e => {
    const t = e.target;
    if (t instanceof HTMLSelectElement && t.matches('select[data-prev-i]')) {
      const c = CTX.campana(); if (!c) return;
      const x = pegadoDe(c.id).links[Number(t.dataset.prevI)]; if (!x) return;
      x.elegido = t.value || null;
      const foco = t.dataset.prevI;
      $('cvPrev').innerHTML = prevHTML();
      /** @type {HTMLElement | null} */ ($('cvPrev').querySelector(`[data-prev-i="${foco}"]`))?.focus();
    } else if (t instanceof HTMLInputElement && t.matches('input[data-pz-id]')) editarCifra(t);
    else if (t instanceof HTMLInputElement && t.id === 'cvCsv' && t.files?.[0]) {
      const f = t.files[0]; t.value = '';
      importar(f);
    }
  });
  // Enter en una cifra la guarda (como salir del campo)
  vista.addEventListener('keydown', e => {
    const t = e.target;
    if (e.key === 'Enter' && t instanceof HTMLInputElement && t.matches('input[data-pz-id]')) t.blur();
  });
};
