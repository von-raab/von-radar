// Publicaciones de una campaña (vistas/publicaciones.js): la tabla de piezas con sus cifras editables, el total, lo
// resaltado por el cruce y leer (o releer) las piezas de la base.
import { esc, nf, pf, clp, urlSegura } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { RED, logo } from '../../ui/redes.js';
import { hoyISO } from '../../ui/fechas.js';
import { barra, esqueleto, errorBloque } from '../../ui/esqueleto.js';
import { CAMPOS_CIFRA, totalesPiezas } from '../../calculo/piezas.js';
import { origenCifra } from '../../calculo/captura.js';
import { estadoCapturaGuardado } from '../../datos/captura.js';
import { leerPiezas } from '../../datos/piezas.js';
import { CFG } from '../../app/estado.js';
import { revisionDe, chipsChequeo } from '../../calculo/cruce.js';
import { PZ, TIPO_LBL, CTX, piezasDeCampana, sincronizar, alCambiar, quienTxt, personaDe } from './estado.js';

/** S94: las publicaciones resaltadas por el resumen del cruce (vistas/cruce.js): {cid, ids}. */
let RESALTE = { cid: null, ids: new Set() };
const CAMPO_LBL = { impresiones: 'Impresiones', alcance: 'Alcance', likes: 'Likes', comentarios: 'Comentarios', compartidos: 'Compartidos' };

export const leer = async cid => {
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

/* ---------- la tabla ---------- */
const celdaCifra = (pz, campo, quien) => `<td class="r"><input class="cv-pz-in" type="text" inputmode="decimal" autocomplete="off"
  data-pz-id="${pz.id}" data-campo="${campo}" value="${pz[campo] != null ? esc(nf(pz[campo])) : ''}" placeholder="—"
  aria-label="${CAMPO_LBL[campo]} de la publicación de ${esc(quien)}"></td>`;

/**
 * S99: de dónde y de cuándo es la cifra ("Apify, hoy", "a mano, 3 nov", "export, 12 nov"). Solo con la captura
 * configurada (aunque esté apagada: puede haber cifras de Apify de antes); sin APIFY_TOKEN la tabla queda como antes.
 */
export const origenHTML = pz => {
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

export const pieHTML = filas => {
  const t = totalesPiezas(filas);
  const v = (x, f = nf) => x != null ? f(x) : '—';
  return `<tr><th scope="row">Total · ${nf(t.piezas)} ${t.piezas === 1 ? 'pieza' : 'piezas'}</th>
    <td class="r">${v(t.impresiones)}</td><td class="r">${v(t.alcance)}</td>
    <td class="r" colspan="3">${t.interacciones != null ? `${nf(t.interacciones)} interacciones` : '—'}</td>
    <td></td><td class="r">${v(t.emv, clp)}</td><td></td></tr>`;
};

export const tablaHTML = () => {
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

export const repintarTabla = () => {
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

/** Repinta la tabla, salvo que alguien esté escribiendo una cifra en ella (no le quita el foco). */
export const repintarTablaSiNoSeEdita = () => {
  const el = $('cvPzTabla');
  const foco = typeof document !== 'undefined' ? document.activeElement : null;
  if (el && !(foco && typeof el.contains === 'function' && el.contains(foco))) repintarTabla();
};
