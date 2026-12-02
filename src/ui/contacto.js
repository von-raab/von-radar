// La sección Contacto de la ficha. S35: arriba, los cinco datos para escribirle (nombre, celular, mail, Instagram y
// TikTok; lo que falta es una raya). 2026-11-17: también la ficha de envío (RUT, dirección, comuna, ciudad…) y los
// demás datos de `contactos`, para todos los que ven la ficha (sin otro clic ni otro registro que abrir la ficha). Qué va en cada grupo lo decide calculo/contacto.js. Desde las mejoras
// después de la v4, la carga no trae esos datos de nadie: la ficha pide la fila de la persona al abrirse (`estado`
// 'cargando' mientras llega, 'error' si no se pudo, con "Reintentar"), y lo dice en vez de mostrar rayas.
// UX-17 (S117): "Más datos" termina con el id de Lefty (antes "MetaId …" en la cabecera); no va en lo que se copia.
import { esc, urlSegura, clp } from './formato.js';
import { fichaContacto, estadoRut, faltaTexto } from '../calculo/contacto.js';

/** Los cinco de arriba. Instagram y TikTok salen de sus cuentas. */
export const CAMPOS_CONTACTO = [['nombre', 'Nombre'], ['telefono', 'Celular'], ['email', 'Mail'], ['INSTA', 'Instagram'], ['TIK_TOK', 'TikTok']];
/** Lo de la ficha de envío que se completa con "Editar plantilla" (vistas/alta-editor.js). */
const EDITABLES = ['rut', 'telefono', 'direccion', 'comuna'];

const contactoValores = p => {
  const c = p.contacto || {};
  const cuenta = red => p.cuentas.find(x => x.red === red && x.u);
  return { nombre: p.nom || c.nombre_ficha || null, telefono: c.telefono || null, email: c.email || null,
    INSTA: cuenta('INSTA') || null, TIK_TOK: cuenta('TIK_TOK') || null };
};
const ficha = p => fichaContacto(p.contacto, { nombre: p.nom ?? null, comuna: p.comuna ?? null });

const RAYA = '<span class="svacio">—</span>';
// Un valor de `contactos`, según su tipo
const valor = (f, c) => {
  const v = f.valor;
  if (v == null) return RAYA;
  if (f.tipo === 'mail') return `<a href="mailto:${esc(v)}">${esc(v)}</a>`;
  if (f.tipo === 'tel') return `<a href="tel:${esc(String(v).replace(/[^0-9+]/g, ''))}">${esc(v)}</a>`;
  if (f.tipo === 'url') return `<a href="${esc(urlSegura(v))}" target="_blank" rel="noopener">${esc(v)}</a>`;
  if (f.tipo === 'clp') return esc(clp(v));
  if (f.tipo === 'rut') return `${esc(v)} ${estadoRut(v, c.rut_ok) === 'valido'
    ? '<span class="e g">RUT válido</span>'
    : '<span class="e w" title="El dígito verificador no calza: hay un tipeo en la fuente">dígito verificador inválido</span>'}`;
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  return esc(v);
};
const textoDe = f => (f.tipo === 'clp' ? clp(f.valor) : typeof f.valor === 'boolean' ? (f.valor ? 'Sí' : 'No') : String(f.valor));
const lista = (clase, filas, c) => `<div class="cont ${clase}">${filas.map(f =>
  `<div class="cfil"><span class="k">${esc(f.lbl)}</span><span class="v">${valor(f, c)}</span></div>`).join('')}</div>`;

// Mientras llega la fila, el celular y el mail no son una raya: todavía no se sabe si los tiene.
const ESPERA = '<span class="svacio" title="Cargando">…</span>';
const LOS_CUATRO = 'el celular, el mail, el RUT y la dirección';

/**
 * La sección Contacto. `estado`: 'listo' (la fila de la persona ya llegó), 'cargando' (se está pidiendo),
 * 'error' (no se pudo leer: "Reintentar") o 'tope' (S119: la base frenó, pasadas 2000 en la hora
 * fuera de sus campañas).
 * @param {any} p la persona
 * @param {{estado?: 'listo' | 'cargando' | 'error' | 'tope'}} [o]
 */
export const contactoHTML = (p, { estado = 'listo' } = {}) => {
  const c = p.contacto || {};
  const v = contactoValores(p);
  const listo = estado === 'listo';
  const pinta = (k, x) => {
    if (!x) return estado === 'cargando' && (k === 'telefono' || k === 'email') ? ESPERA : RAYA;
    if (k === 'email') return `<a href="mailto:${esc(x)}">${esc(x)}</a>`;
    if (k === 'telefono') return `<a href="tel:${esc(String(x).replace(/[^0-9+]/g,''))}">${esc(x)}</a>`;
    if (k === 'INSTA' || k === 'TIK_TOK') return x.link
      ? `<a href="${esc(urlSegura(x.link))}" target="_blank" rel="noopener">@${esc(x.u)}</a>` : '@' + esc(x.u);
    return esc(x);
  };
  const { envio, otros, faltan } = ficha(p);
  // sin la fila completa no se ofrece copiar: saldría a medias
  const hay = listo && (Object.values(v).some(Boolean) || envio.some(f => f.valor != null) || otros.length > 0);
  const editables = faltan.filter(k => EDITABLES.includes(k));
  const resto = estado === 'cargando'
    ? `<p class="nota contpend" role="status" style="margin:12px 0 0">Cargando ${LOS_CUATRO}…</p>`
    : estado === 'error' || estado === 'tope'
    ? `<div class="contpend" style="margin:12px 0 0"><p class="nota" role="status" style="margin:0">${estado === 'tope'
        ? 'Por seguridad, los contactos de creadores fuera de tus campañas quedaron en pausa: en la última hora se '
          + 'abrieron más de 2.000 con esta cuenta. Se reanudan solos antes de una hora y los de tus campañas siguen a '
          + 'la vista. Si no fuiste tú, avisa a un admin.'
        : `No se pudieron cargar ${LOS_CUATRO}. Revisa tu conexión y vuelve a intentarlo.`}</p>
      <div class="fbtns" style="margin:10px 0 0"><button class="pbtn sec" data-accion="contacto-reintentar"
        data-id="${esc(p.id)}">Reintentar</button></div></div>`
    : `<span class="eyebrow conttit">Ficha de envío</span>
    ${lista('contenvio', envio, c)}
    <p class="nota" style="margin:10px 0 0">${faltan.length
      ? `<b>Para enviar producto falta:</b> ${esc(faltaTexto(faltan))}.${editables.length
        ? ` ${esc(faltaTexto(editables)).replace(/^./, x => x.toUpperCase())} ${editables.length > 1 ? 'se completan' : 'se completa'} con <b>Editar plantilla</b>.` : ''}`
      : '<b>✓ La ficha de envío está completa:</b> se puede despachar producto sin pedir nada más.'}</p>
    <span class="eyebrow conttit">Más datos</span>
    ${lista('contmas', [...otros, { lbl: 'Id de Lefty', valor: p.id }], c)}`;
  return `
    <div class="cont contb">
      ${CAMPOS_CONTACTO.map(([k,lbl]) => `<div class="cfil"><span class="k">${lbl}</span><span class="v">${pinta(k, v[k])}</span></div>`).join('')}
    </div>
    ${resto}
    ${hay ? `<div class="fbtns" style="margin:12px 0 0">
      <button class="pbtn sec" data-accion="copiar-contacto" data-copcont="${esc(p.id)}">Copiar los datos de contacto</button>
    </div>` : ''}
    <p class="nota" style="margin:12px 0 0">Son datos personales: esta página se comparte solo dentro de la agencia.</p>`;
};

/**
 * El texto de "Copiar los datos de contacto": los cinco, la ficha de envío y los demás datos.
 * Solo lo que hay.
 * @param {any} p
 */
export const contactoTexto = p => {
  const v = contactoValores(p);
  const { envio, otros } = ficha(p);
  return [`${p.u}${p.nom ? ' ('+p.nom+')' : ''}`]
    .concat(CAMPOS_CONTACTO.filter(([k]) => v[k]).map(([k,lbl]) =>
      `${lbl}: ${k === 'INSTA' || k === 'TIK_TOK' ? '@' + v[k].u + (v[k].link ? ' · ' + v[k].link : '') : v[k]}`))
    .concat([...envio, ...otros].filter(f => f.valor != null).map(f => `${f.lbl}: ${textoDe(f)}`)).join('\n');
};
