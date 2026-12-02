// La sección Contacto de la ficha en B. S35: arriba, los cinco datos para escribirle (nombre, celular, mail, Instagram y
// TikTok; lo que falta es una raya). 2026-11-17: con solo B, también lo que antes mostraba solo A —la ficha de envío
// (RUT, dirección, comuna, ciudad…) y los demás datos de `contactos`—, para todos los que ven la ficha, como en A (sin
// otro clic ni otro registro que abrir la ficha). Qué va en cada grupo lo decide calculo/contacto.js. Con la copia local
// abierta (S45, que nunca trae contactos) lo dice en vez de mostrar rayas: llegan con la carga de fondo.
import { esc, urlSegura, clp } from './formato.js';
import { fichaContacto, estadoRut, faltaTexto } from '../calculo/contacto.js';

/** Los cinco de arriba. Instagram y TikTok salen de sus cuentas. */
export const CONT_B = [['nombre', 'Nombre'], ['telefono', 'Celular'], ['email', 'Mail'], ['INSTA', 'Instagram'], ['TIK_TOK', 'TikTok']];
/** Lo de la ficha de envío que se completa con "Editar plantilla" (vistas/alta-editor.js). */
const EDITABLES = ['rut', 'telefono', 'direccion', 'comuna'];

const contactoBValores = p => {
  const c = p.contacto || {};
  const cuenta = red => p.cuentas.find(x => x.red === red && x.u);
  return { nombre: p.nom || c.nombre_ficha || null, telefono: c.telefono || null, email: c.email || null,
    INSTA: cuenta('INSTA') || null, TIK_TOK: cuenta('TIK_TOK') || null };
};
const ficha = p => fichaContacto(p.contacto, { nombre: p.nom ?? null, comuna: p.comuna ?? null });

const RAYA = '<span class="svacio">—</span>';
// Un valor de `contactos`, según su tipo (los mismos de A)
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

/**
 * La sección Contacto de B. `pendientes`: se abrió con la copia local y los contactos todavía no llegan.
 * @param {any} p la persona
 * @param {{pendientes?: boolean}} [o]
 */
export const contactoBHTML = (p, { pendientes = false } = {}) => {
  const c = p.contacto || {};
  const v = contactoBValores(p);
  const pinta = (k, x) => {
    if (!x) return RAYA;
    if (k === 'email') return `<a href="mailto:${esc(x)}">${esc(x)}</a>`;
    if (k === 'telefono') return `<a href="tel:${esc(String(x).replace(/[^0-9+]/g,''))}">${esc(x)}</a>`;
    if (k === 'INSTA' || k === 'TIK_TOK') return x.link
      ? `<a href="${esc(urlSegura(x.link))}" target="_blank" rel="noopener">@${esc(x.u)}</a>` : '@' + esc(x.u);
    return esc(x);
  };
  const { envio, otros, faltan } = ficha(p);
  const hay = Object.values(v).some(Boolean) || envio.some(f => f.valor != null) || otros.length > 0;
  const editables = faltan.filter(k => EDITABLES.includes(k));
  const resto = pendientes
    ? `<p class="nota contpend" style="margin:12px 0 0">Los datos de contacto (celular, mail, RUT y dirección) no se
        guardan en este aparato: aparecen apenas termine la actualización de abajo.</p>`
    : `<span class="eyebrow conttit">Ficha de envío</span>
    ${lista('contenvio', envio, c)}
    <p class="nota" style="margin:10px 0 0">${faltan.length
      ? `<b>Para enviar producto falta:</b> ${esc(faltaTexto(faltan))}.${editables.length
        ? ` ${esc(faltaTexto(editables)).replace(/^./, x => x.toUpperCase())} ${editables.length > 1 ? 'se completan' : 'se completa'} con <b>Editar plantilla</b>.` : ''}`
      : '<b>✓ La ficha de envío está completa:</b> se puede despachar producto sin pedir nada más.'}</p>
    ${otros.length ? `<span class="eyebrow conttit">Más datos</span>
    ${lista('contmas', otros, c)}` : ''}`;
  return `
    <div class="cont contb">
      ${CONT_B.map(([k,lbl]) => `<div class="cfil"><span class="k">${lbl}</span><span class="v">${pinta(k, v[k])}</span></div>`).join('')}
    </div>
    ${resto}
    ${hay ? `<div class="fbtns" style="margin:12px 0 0">
      <button class="pbtn sec" data-accion="copiar-contacto" data-copcont="${esc(p.id)}">Copiar los datos de contacto</button>
    </div>` : ''}
    <p class="nota" style="margin:12px 0 0">Son datos personales: esta página se comparte solo dentro de la agencia.</p>`;
};

/**
 * El texto de "Copiar los datos de contacto" en B: los cinco y, como copiaba A, la ficha de envío y los demás datos.
 * Solo lo que hay.
 * @param {any} p
 */
export const contactoBTexto = p => {
  const v = contactoBValores(p);
  const { envio, otros } = ficha(p);
  return [`${p.u}${p.nom ? ' ('+p.nom+')' : ''}`]
    .concat(CONT_B.filter(([k]) => v[k]).map(([k,lbl]) =>
      `${lbl}: ${k === 'INSTA' || k === 'TIK_TOK' ? '@' + v[k].u + (v[k].link ? ' · ' + v[k].link : '') : v[k]}`))
    .concat([...envio, ...otros].filter(f => f.valor != null).map(f => `${f.lbl}: ${textoDe(f)}`)).join('\n');
};
