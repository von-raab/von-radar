// La ficha de un creador: el panel que se abre con un clic en su plantilla o en su fila, con sus
// números, su audiencia, sus publicaciones, su historial con nosotros y su contacto.
// En B (S35): la personalidad va al comienzo con un "+" para una etiqueta propia, las cifras son las de la
// plantilla v2 (sin publicaciones, tarifa declarada ni de dónde salió: el dato sigue en la base) y Contacto
// muestra nombre, celular, mail, Instagram y TikTok, con copiar. 2026-11-17: con solo B, Contacto suma lo que antes
// mostraba solo A (ficha de envío con RUT y dirección, y los demás datos): ui/contacto.js. A no cambia.
import { esc, urlSegura, nf, pf, p0, clp, clpk, erHtml, erCopia } from '../ui/formato.js';
import { esB } from '../ui/version.js';
import { ve } from '../ui/permisos.js';
import { engPor100, engPor1000 } from '../calculo/plantilla.js';
import { erImposible, porQueErImposible } from '../calculo/engagement.js';
import { copiarBtn } from '../ui/copiar.js';
import { RED, logo } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { tend, flecha } from '../ui/tendencias.js';
import { irA } from '../ui/navegacion.js';
import { acciones } from '../ui/acciones.js';
import { abrirCapa, cerrarCapa } from '../ui/capa.js';
import { EDADES, TRAMO_LBL } from '../calculo/personas.js';
import { PID, todasCampanas } from '../estado.js';
import { frescuraPerfil, fechaExport } from '../calculo/frescura.js';
import { hoyISO } from '../ui/fechas.js';
import { registrar } from '../datos/actividad.js';
import { CONT_CAMPOS, CONT_ENVIO } from '../calculo/contacto.js';
import { contactoBHTML, contactoBTexto } from '../ui/contacto.js';
import { normU0 } from '../calculo/personas.js';
import { origenSeguidores, tendenciaSeguidores, trazoLinea, fechaApify } from '../calculo/seguidores.js';
import { estadoCaptura } from '../datos/captura.js';
import { leerLecturas } from '../datos/seguidores.js';
import { montarHistorial, soltarHistorial, enfocarNota } from './historial.js';
import { botonRecordar, lineasRecordatorios } from './recordatorios.js';
import { botonFavorito, anotarReciente } from './favoritos.js';
import { carta, render } from './creadores.js';
import { CMP, cmpToggle, abrirDuelo } from './duelo.js';
import { persChips, persAgregar, PERS_LARGO, abrirEditor, pedirContacto, estadoContacto } from './alta-editor.js';

/* ================= FICHA ================= */
// Los campos (CONT_CAMPOS) y lo que hace falta para enviar (CONT_ENVIO) están en calculo/contacto.js, compartidos con B.
const contactoHTML = p => {
  const c = p.contacto || {};
  const hay = CONT_CAMPOS.filter(([k]) => c[k] != null && c[k] !== '');
  const faltan = CONT_ENVIO.filter(k => !c[k]);
  const val = (k, tipo) => {
    const v = c[k];
    if (tipo === 'mail') return `<a href="mailto:${esc(v)}">${esc(v)}</a>`;
    if (tipo === 'tel')  return `<a href="tel:${esc(String(v).replace(/[^0-9+]/g,''))}">${esc(v)}</a>`;
    if (tipo === 'url')  return `<a href="${esc(urlSegura(v))}" target="_blank" rel="noopener">${esc(v)}</a>`;
    if (tipo === 'clp')  return esc(clp(v));
    if (tipo === 'rut')  return `${esc(v)} ${c.rut_ok === false
      ? '<span class="e w" title="El dígito verificador no calza: hay un tipeo en la fuente">dígito verificador inválido</span>'
      : '<span class="e g">RUT válido</span>'}`;
    return esc(v);
  };
  return `
    <div class="cont">
      ${hay.length ? hay.map(([k,lbl,t]) => `<div class="cfil">
        <span class="k">${esc(lbl)}</span>
        <span class="v">${val(k,t)}</span></div>`).join('')
        : `<p class="nota" style="margin:0">De esta persona todavía no hay ningún dato de
           contacto cargado en la base.</p>`}
    </div>
    ${hay.length ? `<div class="fbtns" style="margin:12px 0 0">
      <button class="pbtn sec" data-accion="copiar-contacto" data-copcont="${esc(p.id)}">Copiar los datos de contacto</button>
    </div>` : ''}
    <p class="nota" style="margin:12px 0 0">
      ${faltan.length
        ? `<b>Para enviar producto falta:</b> ${faltan.map(k =>
            esc((CONT_CAMPOS.find(x => x[0] === k)||[undefined,k])[1].toLowerCase())).join(', ')}.
           Eso llega con la planilla de scouting (RUT, celular, dirección y comuna), que se carga
           al motor y aparece acá sola.`
        : '<b>✓ La ficha de envío está completa:</b> se puede despachar producto sin pedir nada más.'}
      <br>Todo esto sale de la base (pestaña <b>Influencers</b> del Excel maestro, MetaId
      <b>${esc(p.id)}</b>). Son datos personales: esta página se comparte solo dentro de la agencia.
    </p>`;
};

/* ---------- lo que B pinta distinto (S35) ---------- */
// Contacto en B (los cinco, la ficha de envío y los demás datos, y su texto para copiar): ui/contacto.js.
const d1 = n => n == null ? '—' : n.toLocaleString('es-CL', {minimumFractionDigits:1, maximumFractionDigits:1});
// Las cifras de A: las seis medidas y las seis de contexto (con tarifa declarada y de dónde salió).
const cifrasA = p => `
      <div class="stgrid">
        <div class="st"><b>${nf(p.seg)}</b><span>seguidores ${flecha(tend(p,'seg'))}</span></div>
        <div class="st"><b>${pf(p.er)}${p.er != null && !p.erOk ? '*' : ''}</b><span>engagement ${flecha(tend(p,'er'))}</span></div>
        <div class="st"><b>${nf(p.likes)}</b><span>likes prom.</span></div>
        <div class="st"><b>${nf(p.coms)}</b><span>coment. prom.</span></div>
        <div class="st"><b>${nf(p.posts_tot)}</b><span>publicaciones</span></div>
        <div class="st"><b>${clp(p.emv_hist)}</b><span>EMV con nosotros</span></div>
      </div>

      <div class="stgrid dos">
        <div class="st"><b>${p.comuna ? esc(p.comuna) : '—'}</b><span>vive en</span></div>
        <div class="st"><b>${p.contacto?.nicho ? esc(p.contacto.nicho) : '—'}</b><span>tipo de contenido</span></div>
        <div class="st"><b>${p.contacto?.tarifa ? clpk(p.contacto.tarifa) : '—'}</b><span>tarifa declarada</span></div>
        <div class="st"><b>${p.marcas?.length ? nf(p.marcas.length) : '—'}</b><span>marcas con las que publicó</span></div>
        <div class="st"><b>${(p.ciudades?.[0]?.[0]) ? esc(p.ciudades[0][0]) : '—'}</b><span>audiencia principal</span></div>
        <div class="st"><b>${p.contacto?.origen ? esc(p.contacto.origen) : '—'}</b><span>de dónde salió</span></div>
      </div>`;
// Las de B (S35): el engagement como en la plantilla v2 (Eng/100 y Eng/1000, calculo/plantilla.js) en el lugar
// de "engagement" y "publicaciones", y abajo cuatro de contexto: sin tarifa declarada ni de dónde salió.
const cifrasB = p => {
  const lupa = p.er != null && !p.erOk ? '*' : '';
  // mejoras (er-imposible-a-revisar): un engagement de 100 % o más no es una cifra; el porqué va arriba (avisoErB)
  const eng = f => erImposible(p.er) ? erHtml(p.er) : `${d1(f(p))}${lupa}`;
  return `
      <div class="stgrid">
        <div class="st"><b>${nf(p.seg)}</b><span>seguidores ${flecha(tend(p,'seg'))}</span></div>
        <div class="st"><b>${eng(engPor100)}</b><span>Eng/100${p.er_decl ? ' declarado' : ''} ${flecha(tend(p,'er'))}</span></div>
        <div class="st"><b>${eng(engPor1000)}</b><span>Eng/1000</span></div>
        <div class="st"><b>${nf(p.likes)}</b><span>likes prom.</span></div>
        <div class="st"><b>${nf(p.coms)}</b><span>coment. prom.</span></div>
        <div class="st"><b>${clp(p.emv_hist)}</b><span>EMV con nosotros</span></div>
      </div>
      <div class="fseg" id="fseg" hidden></div>

      <div class="stgrid dos cuatro">
        <div class="st"><b>${p.comuna ? esc(p.comuna) : '—'}</b><span>vive en</span></div>
        <div class="st"><b>${p.contacto?.nicho ? esc(p.contacto.nicho) : '—'}</b><span>tipo de contenido</span></div>
        <div class="st"><b>${p.marcas?.length ? nf(p.marcas.length) : '—'}</b><span>marcas con las que publicó</span></div>
        <div class="st"><b>${(p.ciudades?.[0]?.[0]) ? esc(p.ciudades[0][0]) : '—'}</b><span>audiencia principal</span></div>
      </div>`;
};
// Mejoras (er-imposible-a-revisar), en B: un engagement de 100 % o más se explica a la vista en la ficha (en la
// plantilla y en las tablas el porqué va en el title, que en el celular no se ve).
const avisoErB = p => erImposible(p.er)
  ? `<p class="aviso er-aviso" style="margin:0 0 14px"><b>Engagement a revisar.</b> ${esc(porQueErImposible(pf(p.er)))}</p>` : '';
// La personalidad en B (S35): va al comienzo (el CSS de B la ordena), con el "+" y el campo para una etiqueta propia.
const persB = p => `
      <div class="perswrap persb">
        <span class="eyebrow">Personalidad</span>
        <p class="nota" style="margin:4px 0 8px">Lo pone el equipo, que es quien conoce al creador: marca las que
          apliquen o agrega una propia con el +.</p>
        ${persChips(p, true, { propias: true })}
        <form class="persnueva" data-pers="${esc(p.id)}" hidden>
          <input class="persinput" type="text" maxlength="${PERS_LARGO}" placeholder="Otra etiqueta" aria-label="Etiqueta nueva" autocomplete="off">
          <button class="pbtn sec chico" type="submit">Agregar</button>
          <button class="pbtn sec chico" type="button" data-accion="personalidad-cerrar">Cancelar</button>
        </form>
      </div>`;

// S101 (B): de cuándo son los seguidores lo dice la línea de frescura de S94 ("Seguidores y ER al 17 nov (Apify)",
// frescuraHTML, con la lectura de Apify más nueva de sus cuentas). Acá va lo demás: si sus redes tienen orígenes
// distintos, cada una ("Instagram al 17 nov (Apify) · TikTok (export)") y, con más de una lectura de la captura, cómo
// cambiaron (una línea chica por cuenta, con su texto). Solo si alguna cuenta ya tiene una lectura de Apify o la
// captura está configurada: sin APIFY_TOKEN la ficha se ve como antes.
const LINEA = { ancho: 96, alto: 22 };
const lineaSegHTML = (p, lecturas) => {
  const origen = origenSeguidores(p.cuentas, { hoy: hoyISO(), nombres: RED, soloSiDifieren: true });
  const evol = p.cuentas.map(c => ({ c, t: tendenciaSeguidores(lecturas.filter(l => l.red === c.red && l.usuario === normU0(c.u))) }))
    .filter(x => x.t);
  const conRed = p.cuentas.length > 1;
  if (!origen && !evol.length) return '';
  return `${origen ? `<p class="fseg-linea">${esc(origen)}</p>` : ''}
    ${evol.length ? `<ul class="fseg-evol">${evol.map(({ c, t }) => {
      const alt = `${conRed ? `${RED[c.red] || c.red}: ` : ''}seguidores en las últimas ${t.puntos.length} lecturas, ${t.texto}`;
      return `<li>${conRed ? `<span class="fseg-red">${esc(RED[c.red] || c.red)}</span>` : ''}
        <svg class="fseg-sv" role="img" aria-label="${esc(alt)}" viewBox="0 0 ${LINEA.ancho} ${LINEA.alto}" width="${LINEA.ancho}"
          height="${LINEA.alto}"><polyline points="${trazoLinea(t.puntos.map(x => x.seguidores), LINEA)}"/></svg>
        <span class="fseg-txt" aria-hidden="true">${esc(t.texto)}</span></li>`;
    }).join('')}</ul>` : ''}`;
};
const pintarSeg = (id, lecturas) => {
  const p = PID.get(id), s = ficha.querySelector('#fseg');
  if (!p || !s || fichaAbierta() !== id) return;
  const html = lineaSegHTML(p, lecturas);
  s.innerHTML = html;
  s.hidden = !html;
};
const mostrarSeguidores = p => {
  const id = p.id;
  const seguir = () => {
    pintarSeg(id, []);
    const pids = [...new Set(p.cuentas.map(c => c.persona_id || id))];
    leerLecturas(pids).then(l => { if (l.length) pintarSeg(id, l); });
  };
  if (p.cuentas.some(c => c.seg_fuente === 'apify')) seguir();
  else estadoCaptura().then(e => { if (e?.configurado && fichaAbierta() === id) seguir(); });
};

const ficha = document.getElementById('ficha'), ovl = document.getElementById('ovl');
let ABIERTA = null;   // el id del creador que muestra la ficha mientras está abierta
/** El id del creador de la ficha abierta, o null si está cerrada (S30: para reabrirla al cambiar A ↔ B). */
export const fichaAbierta = () => ficha.classList.contains('on') ? ABIERTA : null;
const metro = (l,v,top) => `<div class="metro"><span class="lab">${esc(l)}</span>
  <span class="via"><i class="${top?'top':''}" style="width:${Math.min(100,(v||0)*100)}%"></i></span>
  <span class="val">${pf(v,1)}</span></div>`;
/**
 * Abre la ficha del creador `id`. Con `repintar` (S30, al cambiar A ↔ B) solo vuelve a pintar la que
 * ya está abierta: sin sonido, sin registrar actividad y sin mover su scroll.
 * @param {string} id
 * @param {{repintar?: boolean}} [opciones]
 */
// S94, en B: de qué fecha son los seguidores y el ER de la ficha: los del export (la última carga) o, si llegó a
// tener, los de la captura de perfiles (S101: la lectura de Apify más nueva de sus cuentas, `cuentas.extra.seg_fecha`).
// Una persona dada de alta a mano no tiene export.
const frescuraHTML = p => {
  const f = frescuraPerfil({ export: p.manual ? null : fechaExport(todasCampanas()),
    captura: fechaApify(p.cuentas) ?? p.captura?.fecha ?? null, hoy: hoyISO() });
  return f ? `<p class="ffresca${f.viejo ? ' vieja' : ''}">${esc(f.texto)}</p>` : '';
};
export const abrir = (id, { repintar = false } = {}) => {
  const p = PID.get(id); if (!p) return;
  ABIERTA = p.id;
  const b = esB();
  if (!repintar) anotarReciente({ tipo: 'persona', id: p.id });   // S91: para ⌘K (Recientes)
  // En B la carga no trae los datos de contacto: se pide la fila de esta persona al abrir (y se vuelve a leer cada vez
  // que se abre, por si cambió); al repintar, solo si todavía no llegó. Antes de pintar: si falta, dice "Cargando…".
  if (b && (!repintar || estadoContacto(p) === 'cargando')) leerContactoDe(p.id);
  const scroll = ficha.scrollTop;
  const e = p.edades || [], mx = Math.max(...e.map(v=>v||0), 0);
  const f = p.muj != null ? Math.round(p.muj*100) : null;
  ficha.innerHTML = `
  <button class="fcerrar" id="fc" aria-label="Cerrar">✕</button>
  <div class="fwrap">
    <div><div class="fcarta">${carta(p)}</div></div>
    <div class="fmeta">
      <h2>${esc(p.u || '—')}</h2>
      <div class="sub">${p.nom ? esc(p.nom)+' · ' : ''}${esc(TRAMO_LBL[p.tramo]||'')} ·
        ${nf(p.seg)} seguidores entre ${p.cuentas.length} ${p.cuentas.length === 1 ? 'cuenta':'cuentas'} ·
        MetaId ${esc(p.id)}</div>
      ${b ? frescuraHTML(p) : ''}
      <div class="fbtns">
        ${p.cuentas.filter(c => c.link).map(c => `<a class="pbtn" href="${esc(urlSegura(c.link))}"
          target="_blank" rel="noopener">${logo(c.red)} ${esc(RED[c.red]||c.red)} ↗</a>`).join('')}
        <button class="pbtn sec" id="fedit"><span class="gl">✎</span> Editar plantilla</button>
        <button class="pbtn sec" id="fcmp" data-id="${esc(p.id)}"><span class="gl">⇄</span> Comparar con otro</button>
        <button class="pbtn sec" id="fanal"${ve('aud') ? '' : ' hidden'}>Analizar audiencia</button>
        <button class="pbtn sec" id="fcopy">Copiar ficha</button>
        ${b ? botonFavorito({ tipo: 'persona', id: p.id }) + botonRecordar({ tipo: 'persona', id: p.id }) : ''}
      </div>
      ${b ? lineasRecordatorios({ tipo: 'persona', id: p.id }) : ''}
      ${p.sc ? `<p class="aviso" style="margin:0 0 14px">
        <b>Perfil de la planilla de scouting.</b> Tiene ficha y contacto, pero todavía no hay
        medición nuestra para él: no hay engagement medido, ni composición de audiencia, ni
        historial. Los seguidores y el engagement que se ven acá son los <b>declarados</b> en la
        planilla${!b && p.contacto?.origen ? ' ('+esc(p.contacto.origen)+')' : ''}. Por eso no entra en
        la estadística interna, que solo usa datos medidos.</p>` : ''}
      ${b ? avisoErB(p) : ''}
      <div class="etq">
        ${p.activado ? `<span class="e g">${p.n_camp > 1 ? p.n_camp+' campañas con nosotros' : 'ya trabajó con nosotros'}</span>`
          : p.invitada ? '<span class="e w">invitada, no publicó</span>'
          : '<span class="e">sin historial</span>'}
        ${p.ficha_envio ? '<span class="e k">ficha de envío lista</span>' : '<span class="e">ficha incompleta</span>'}
        ${p.tiene_email ? '<span class="e">con email</span>' : ''}
        ${p.tiene_agente ? '<span class="e">con agente</span>' : ''}
        ${p.ciudades?.[0]?.[0] ? `<span class="e">${esc(p.ciudades[0][0])}</span>` : ''}
        ${p.edad_top ? `<span class="e">${esc(p.edad_top)}</span>` : ''}
        ${f != null ? `<span class="e">${f}% mujeres</span>` : ''}
        ${p.er != null && !p.erOk ? '<span class="e w">engagement a revisar</span>' : ''}
        ${p.editado?.length ? `<span class="e k" title="${esc(p.editado.filter(x=>x!=='foto').join(', '))}">
          ${p.editado.length} ${p.editado.length === 1 ? 'dato' : 'datos'} del equipo</span>` : ''}
      </div>
      ${b ? persB(p) : `<div class="perswrap">
        <span class="eyebrow">Personalidad</span>
        <p class="nota" style="margin:4px 0 8px">Esto no viene en ningún export: lo pone el equipo,
          que es quien conoce al creador. Marca las que apliquen y quedan en su plantilla.</p>
        ${persChips(p, true)}
      </div>`}
      ${b ? cifrasB(p) : cifrasA(p)}
      <details class="sec" open><summary>Sus cuentas</summary><div class="secbody">
        <table class="htab"><thead><tr><th>Red</th><th>Usuario</th><th class="r">Seguidores</th>
          <th class="r">ER</th><th class="r">Likes</th><th></th></tr></thead><tbody>
        ${p.cuentas.map(c => `<tr><td>${logo(c.red)} ${esc(RED[c.red]||c.red)}</td>
          <td>${esc(c.u||'—')}</td><td class="r">${nf(c.seg)}</td><td class="r">${erHtml(c.er)}</td>
          <td class="r">${nf(c.likes)}</td>
          <td class="r">${c.link ? `<a class="pbtn sec" style="padding:3px 9px;font-size:11.5px"
            href="${esc(urlSegura(c.link))}" target="_blank" rel="noopener">abrir ↗</a>`:''}</td></tr>`).join('')}
        </tbody></table>
      </div></details>

      <details class="sec"><summary>Audiencia</summary><div class="secbody">
        ${p.cuentas.length > 1 ? '<p class="nota" style="margin:0 0 12px">Ponderada por seguidores entre sus '+p.cuentas.length+' cuentas.</p>':''}
        ${f != null ? `<div class="gen">
          <div class="genbar"><i style="width:${f}%;background:var(--negro)"></i>
            <i style="width:${100-f}%;background:var(--vr)"></i></div>
          <div class="genlab"><span>Mujeres ${f}%</span><span>Hombres ${100-f}%</span></div></div>`:''}
        ${e.some(v=>v) ? `<div class="metros">${EDADES.map((n,i) =>
          metro(n, e[i], (e[i]||0) === mx)).join('')}</div>`:''}
        ${(p.paises||[]).length ? `<div style="margin-top:14px" class="metros">
          ${p.paises.map((x,i) => metro(x[0], x[1], i===0)).join('')}</div>`:''}
        ${(p.ciudades||[]).length ? `<div style="margin-top:14px" class="metros">
          ${p.ciudades.map((x,i) => metro(x[0], x[1], i===0)).join('')}</div>`:''}
      </div></details>

      <details class="sec" ${(p.top_posts||[]).length ? 'open' : ''}>
        <summary>Sus publicaciones ${(p.top_posts||[]).length
          ? '<span class="cnt">'+p.top_posts.length+'</span>' : ''}</summary>
        <div class="secbody">
        ${(p.top_posts||[]).length ? (() => {
          const mx = Math.max(...p.top_posts.map(t => t.impresiones || 0), 1);
          return `<div class="posts">${p.top_posts.map(t => `<div class="post">
            <div class="ptop2">
              <span class="pred">${logo(t.network || p.cuentas[0].red)}</span>
              <span class="ptipo">${esc(t.tipo || '—')}</span>
              <span class="pfecha">${esc(t.fecha || '')}</span>
              ${t.likes_ocultos ? '<span class="e w" style="font-size:10px">likes ocultos</span>' : ''}
            </div>
            <div class="pbarra"><i style="width:${(t.impresiones||0)/mx*100}%"></i></div>
            <div class="pnums">
              <div><b>${nf(t.impresiones)}</b><span>impresiones</span></div>
              <div><b>${nf(t.likes)}</b><span>likes</span></div>
              <div><b>${nf(t.comentarios)}</b><span>coment.</span></div>
              <div><b>${pf(t.er)}</b><span>ER</span></div>
              <div><b>${clpk(t.emv_clp)}</b><span>EMV</span></div>
              ${t.shares ? `<div><b>${nf(t.shares)}</b><span>shares</span></div>` : ''}
            </div>
            ${t.caption ? `<p class="pcap">${esc(String(t.caption).slice(0,160))}${
              String(t.caption).length > 160 ? '…' : ''}</p>` : ''}
            ${t.menciones ? `<div class="petq">${String(t.menciones).split(',').slice(0,4)
              .map(m => `<span class="e">@${esc(m.trim())}</span>`).join('')}</div>` : ''}
            ${t.hashtags ? `<div class="petq">${String(t.hashtags).split(',').slice(0,5)
              .map(h => `<span class="e" style="opacity:.8">#${esc(h.trim().replace(/^#/,''))}</span>`).join('')}</div>` : ''}
            ${t.link ? `<a class="pbtn sec plink" href="${esc(urlSegura(t.link))}" target="_blank"
              rel="noopener">Ver la publicación ↗</a>` : ''}
          </div>`).join('')}</div>
          <p class="nota" style="margin:12px 0 0">Ordenadas por EMV. Son las publicaciones que
            estuvieron bajo seguimiento nuestro — las que hizo fuera de nuestras campañas no aparecen
            acá. <b>Las miniaturas no se pueden cargar</b> en esta página por seguridad del
            navegador; el botón abre la publicación original.</p>`;
        })() : `<p class="nota" style="margin:0">Todavía no tenemos ninguna publicación medida de
          ${esc(p.u)}. Aparecen acá en cuanto participe en una activación con tracking.</p>`}
      </div></details>

      <details class="sec"><summary>Historial con nosotros</summary><div class="secbody">
        ${(p.hist||[]).length ? `<table class="htab"><thead><tr><th>Campaña</th><th>Estado</th>
          <th class="r">Piezas</th><th class="r">Impresiones</th><th class="r">EMV</th></tr></thead><tbody>
          ${p.hist.map(h => `<tr><td>${esc(h.c)}${h.tipo === 'pool_scouting' ? ' <span class="e">pool</span>':''}</td>
            <td>${h.act ? '<span class="e g">publicó</span>' : b && h.estado === 'rechazo' ? '<span class="e">no aceptó</span>'
              : '<span class="e w">no publicó</span>'}</td>
            <td class="r">${nf(h.pub)}</td><td class="r">${nf(h.imp)}</td>
            <td class="r">${clp(h.emv)}</td></tr>`).join('')}</tbody></table>`
          : '<p class="nota" style="margin:0">Todavía no la hemos invitado a ninguna campaña.</p>'}
            </div></details>

      <details class="sec" open><summary>Contacto</summary><div class="secbody" id="fcontacto" tabindex="-1">
        ${b ? contactoBHTML(p, { estado: estadoContacto(p) }) : contactoHTML(p)}
      </div></details>
      ${b ? `<details class="sec" open id="fhistsec"><summary>Historial</summary>
        <div class="secbody" id="fhist"></div></details>` : ''}
    </div>
  </div>`;
  // S86 (B): las notas del equipo y los cambios de este creador (vistas/historial.js)
  if (b) montarHistorial(ficha.querySelector('#fhist'), { tipo: 'persona', id: p.id });
  if (b) mostrarSeguidores(p);
  ficha.classList.add('on'); ovl.classList.add('on');
  // 2026-11-17: en B, modal de verdad (ui/capa.js): el foco entra al nombre, Tab no sale y al cerrar vuelve a la carta
  abrirCapa(ficha, { cerrar });
  if (repintar) ficha.scrollTop = scroll;
  else { ficha.scrollTop = 0; sfx('abrir'); registrar('ficha', {persona_id: p.id}); }
  ficha.querySelector('#fc').onclick = cerrar;
  ficha.querySelector('#fanal').onclick = () => { cerrar(); irA('aud', p); };
  ficha.querySelector('#fedit').onclick = () => { cerrar(); abrirEditor(p.id); };
  ficha.querySelector('#fcmp').onclick = () => {
    cmpToggle(p.id);
    if (CMP.length >= 2) { cerrar(); abrirDuelo(); }
  };
  ficha.querySelector('#fcopy').onclick = async ev => {
    const t = [`${p.u}${p.nom ? ' ('+p.nom+')' : ''}`,
      `${TRAMO_LBL[p.tramo]} · ${nf(p.seg)} seguidores`,
      `Engagement ${erCopia(p.er)} · ${nf(p.likes)} likes prom · ${nf(p.coms)} comentarios prom`,
      `Audiencia ${p0(p.muj)} mujeres · ${p0(p.chl)} Chile · ${p.edad_top||''}`,
      `Ciudad ${p.ciudades?.[0]?.[0] || '—'}`,
      p.activado ? `Ya trabajó con nosotros (${p.n_camp}) · EMV ${clp(p.emv_hist)}` : 'Sin historial',
      ...p.cuentas.map(c => `${RED[c.red]||c.red}: ${c.link||'—'}`)].join('\n');
    await copiarBtn(ev.target, t, {ok: '✓ Copiada', vuelta: 'Copiar ficha'});
  };
};
// La sección Contacto de la ficha abierta, sin repintar lo demás (el foco y el scroll quedan donde estaban).
const pintarContacto = id => {
  const p = PID.get(id), s = ficha.querySelector('#fcontacto');
  if (p && s && fichaAbierta() === id) s.innerHTML = contactoBHTML(p, { estado: estadoContacto(p) });
};
// Mejoras después de la v4 (contactos a pedido): pide la fila de contactos de la persona y, al llegar, repinta su
// sección Contacto si la ficha sigue en ella y algo cambió (lo que se pintó con lo que ya había no se toca).
const leerContactoDe = id => {
  const firma = () => { const p = PID.get(id); return p ? estadoContacto(p) + JSON.stringify(p.contacto) : ''; };
  const pedido = pedirContacto(id);
  const antes = firma();   // después de pedir: ya dice "cargando" si no estaba
  return pedido.then(() => { if (firma() !== antes) pintarContacto(id); });
};
const cerrar = () => { if (ficha.classList.contains('on')) sfx('cerrar');
  ficha.classList.remove('on'); ovl.classList.remove('on'); cerrarCapa(ficha); soltarHistorial(ficha.querySelector('#fhist')); };
/**
 * S86: abre la ficha en su Historial, con el foco en la nota ("Escribe notas en el Historial", desde el editor).
 * @param {string} id
 */
export const abrirEnHistorial = id => {
  abrir(id);
  const sec = /** @type {HTMLDetailsElement | null} */ (ficha.querySelector('#fhistsec'));
  if (!sec) return;
  sec.open = true;
  enfocarNota(ficha.querySelector('#fhist'));
};
/** Cierra la ficha si está abierta (S41: el buscador global la cierra antes de ir a otra vista). */
export const cerrarFicha = () => cerrar();

// Abrir y cerrar la ficha con el mouse y el teclado. main.js lo monta al arrancar.
export const montarFicha = () => {
  ovl.onclick = cerrar;
  // Escape la cierra desde ui/capa.js (solo a la de más arriba: con el duelo encima, cierra el duelo)
  acciones({
    // data-accion="ficha" va en la plantilla, en las filas con data-id (lista, Home, campaña) y en
    // los botones con el nombre ("clic en el nombre para ver su plantilla"). En una plantilla o una
    // fila, lo que tiene su propio clic (un link, un botón, un campo) no abre la ficha.
    ficha: (el, e) => {
      if (el.matches('button.lnk')) { if (el.dataset.id) abrir(el.dataset.id); return; }
      if (e.target.closest('a, .addb, input, select, textarea, button')) return;
      abrir(el.dataset.id);
    },
    // "Copiar los datos de contacto", en la ficha
    'copiar-contacto': async (el, e) => {
      e.stopPropagation();
      const p = PID.get(el.dataset.copcont);
      if (p) { const c = p.contacto || {};
        const t = esB() ? contactoBTexto(p) : [`${p.u}${p.nom ? ' ('+p.nom+')' : ''}`]
          .concat(CONT_CAMPOS.filter(([k]) => c[k] != null && c[k] !== '')
            .map(([k,lbl]) => `${lbl}: ${k === 'tarifa' ? clp(c[k]) : c[k]}`)).join('\n');
        await copiarBtn(el, t, {vuelta: 'Copiar los datos de contacto'});
        sfx('tick'); }
    },
    // "Reintentar" cuando no se pudieron leer los datos de contacto: vuelve a "Cargando…" y el foco queda en la sección
    'contacto-reintentar': (el, e) => {
      e.stopPropagation();
      const id = el.dataset.id;
      const pedido = leerContactoDe(id);
      pintarContacto(id);
      ficha.querySelector('#fcontacto')?.focus();
      sfx('tick');
      return pedido;
    },
    // S35 (B): el "+" de la personalidad abre el campo para una etiqueta propia; Cancelar lo cierra
    'personalidad-mas': (el, e) => {
      e.stopPropagation();
      const f = ficha.querySelector('.persnueva'); if (!f) return;
      f.hidden = false; f.querySelector('.persinput').focus(); sfx('tick');
    },
    'personalidad-cerrar': (el, e) => {
      e.stopPropagation();
      const f = el.closest('.persnueva'); if (f) { f.hidden = true; f.reset(); }
    },
  });
  // S35 (B): Enter o "Agregar" guardan la etiqueta propia; la ficha se vuelve a pintar con ella (y la plantilla).
  // Si la base no la acepta, persAgregar la saca y acá se repinta sin ella.
  ficha.addEventListener('submit', e => {
    const f = e.target.closest && e.target.closest('.persnueva'); if (!f) return;
    e.preventDefault();
    const id = f.dataset.pers, texto = f.querySelector('.persinput').value;
    if (!String(texto).trim()) return;
    persAgregar(id, texto).then(r => { if (!r.ok && fichaAbierta() === id) abrir(id, {repintar: true}); });
    sfx('tick'); render();
    if (fichaAbierta() === id) abrir(id, {repintar: true});
  });
  document.body.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const c = e.target.closest && e.target.closest('.carta[data-id]');
    if (c) { e.preventDefault(); abrir(c.dataset.id); }
  });
};
