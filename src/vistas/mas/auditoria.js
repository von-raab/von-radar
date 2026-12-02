// Auditoría (vistas/mas.js, solo admin): quién hace qué en el equipo (texto compartido, config_equipo.equipo), de
// dónde vienen los datos, la salud de la base y el uso de la plataforma por persona y período.
// La actividad de cada persona (S20) la registra datos/actividad.js, con su cola: acá se cuenta la sesión al
// arrancar y Auditoría la lee por persona y período (solo admin).
import { esc, nf, kpi } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { sfx } from '../../ui/sonido.js';
import { acciones } from '../../ui/acciones.js';
import { esqCifras, esqLineas, errorBloque, marcarBien } from '../../ui/esqueleto.js';
import { contarConDato, leerContactosVistos } from '../../datos/contactos.js';
import { editadosCon } from '../../calculo/contacto.js';
import { vaciarActividad, leerActividad, leerMiembros } from '../../datos/actividad.js';
import { resumirActividad, rangoPeriodo, PERIODOS, accionesAdmin } from '../../calculo/actividad.js';
import { M, P, T, YO, CONF, configGuardar } from '../../app/estado.js';
import { bar } from './despacho.js';

const EQUIPO_DEF = [
  {n:'Dirección', rol:'Dueño de la cuenta', acceso:'Total'},
  {n:'Equipo de campañas', rol:'Arma campañas y reportes', acceso:'Total menos ajustes'},
  {n:'Scouting', rol:'Carga y completa fichas', acceso:'Creadores y despacho'},
];
// Texto descriptivo de quién hace qué, del equipo (config_equipo.equipo, S20). No da acceso a nada: el acceso real
// es la lista de miembros. Mientras nadie la escriba, se muestra la de siempre.
let EQUIPO = CONF.equipo.length ? CONF.equipo : EQUIPO_DEF;
const equipoGuardar = nuevo => {
  const antes = EQUIPO;
  EQUIPO = nuevo; pintarAudit();
  configGuardar({ equipo: nuevo }, 'la lista del equipo').then(r => {
    if (!r.ok) { EQUIPO = antes; if ($('audKpis')) pintarAudit(); }
  });
};
const audKpis = () => {
  const conFicha = P.filter(p => p.ficha_envio).length;
  return [
    [nf(P.length), 'creadores en la base', `${nf(M.n_medidos || 0)} con métricas medidas`],
    [nf(conFicha), 'listos para despachar', `${Math.round(conFicha/P.length*100)}% de la base`],
    [nf(EQUIPO.length), 'perfiles descritos', 'definidos a mano'],
    [AUD_MIEMBROS ? nf(AUD_MIEMBROS.length) : '…', 'personas en el equipo', 'en la lista de miembros'],
  ].map(([v,l,s2],i) => kpi(v, l, s2, i)).join('');
};
// Mejoras después de la v4 (contactos a pedido): la carga no trae el teléfono, el RUT ni la dirección de nadie.
// La salud de la base los cuenta con la base al pintarse (contarConDato: count=exact, sin filas; lo editado por el
// equipo se suma una vez, editadosCon): "Contando…" mientras tanto y, si no contesta, lo dice (no pone ceros).
const CAMPOS_SALUD = ['telefono', 'rut', 'direccion'];
let AUD_CONTEO = 0;
const barEspera = (lbl, txt) => `<div class="barfila"><span>${esc(lbl)}</span><span class="via"><i style="--w:0%"></i></span>
  <span class="n">${esc(txt)}</span></div>`;
const saludHTML = cont => {
  const total = P.length || 1;
  const conFicha = P.filter(p => p.ficha_envio).length;
  const conMet = M.n_medidos || 0;
  const act = P.filter(p => p.activado).length;
  const conDato = (lbl, k, flojo) => (cont && typeof cont === 'object' ? bar(lbl, cont[k] ?? 0, total, flojo(cont[k] ?? 0))
    : barEspera(lbl, cont === 'error' ? 'No se pudo contar' : 'Contando…'));
  return bar('Con métricas medidas', conMet, total, conMet/total < .3) +
    conDato('Con teléfono', 'telefono', n => n/total < .3) +
    conDato('Con RUT', 'rut', () => true) +
    conDato('Con dirección', 'direccion', () => true) +
    bar('Ficha de envío completa', conFicha, total, conFicha/total < .3) +
    bar('Ya trabajó con nosotros', act, total) +
    bar('Con nicho declarado', P.filter(p => p.contacto?.nicho).length, total) +
    `<p class="nota" style="margin:14px 0 0"><b>Lo que hay que atacar.</b> La base tiene
     ${nf(P.length)} creadores pero solo <b>${nf(conFicha)}</b> se pueden despachar hoy. Completar
     RUT, teléfono y dirección de los que ya trabajaron con nosotros es el trabajo con mejor
     retorno: son gente que ya dijo que sí.</p>`;
};
const pintarSalud = () => {
  const yo = ++AUD_CONTEO;
  $('audSalud').innerHTML = saludHTML(null);
  const pintar = cont => { if (yo === AUD_CONTEO && $('audSalud')) $('audSalud').innerHTML = saludHTML(cont); };
  contarConDato(CAMPOS_SALUD, editadosCon(P, T.ediciones, CAMPOS_SALUD)).then(pintar, () => pintar('error'));
};
export const pintarAudit = () => {
  $('audKpis').innerHTML = audKpis();

  $('audCols').innerHTML = `
    <div class="hcard"><h4>Quién hace qué</h4>
      <div class="de">Descripción de los perfiles del equipo, compartida. No da acceso: el acceso es la
        lista de miembros (personas en el equipo, arriba)</div>
      <table class="lst" style="margin-top:6px"><thead><tr><th>Perfil</th><th>Qué hace</th>
        <th>Alcance</th><th></th></tr></thead><tbody>
      ${EQUIPO.map((e,i) => `<tr><td><b>${esc(e.n)}</b></td>
        <td style="font-size:12.5px;color:var(--ink2)">${esc(e.rol)}</td>
        <td><span class="e">${esc(e.acceso)}</span></td>
        <td><button class="pbtn sec chico" data-quitaeq="${i}">Quitar</button></td></tr>`).join('')}
      </tbody></table>
      <div class="campos" style="margin-top:10px">
        <label><span class="eyebrow">Perfil</span><input id="eqN" placeholder="Nombre o rol"></label>
        <label><span class="eyebrow">Qué hace</span><input id="eqR" placeholder="Arma campañas"></label>
        <label><span class="eyebrow">Alcance</span><input id="eqA" placeholder="Total"></label>
      </div>
      <button class="pbtn" id="eqAdd" style="margin-top:10px">Agregar acceso</button></div>
    <div class="hcard"><h4>De dónde vienen los datos</h4>
      <div class="de">Cada archivo que entró a la base, con lo que aportó</div>
      <table class="lst" style="margin-top:6px"><thead><tr><th>Archivo</th><th>Tipo</th>
        <th>Cargado</th></tr></thead><tbody>
      ${(M.fuentes||[]).map(f => `<tr><td style="font-size:12.5px"><b>${esc(f.archivo)}</b></td>
        <td style="font-size:12px;color:var(--ink2)">${esc(f.tipo||'')}</td>
        <td style="font-size:12px;color:var(--ink3)">${esc(f.fecha_carga||'')}</td></tr>`).join('')}
      </tbody></table></div>`;

  pintarSalud();

  $('audUso').innerHTML = `
    <div class="campos" style="margin-bottom:6px">
      <label><span class="eyebrow">Persona</span><select id="audQuien">${audOpciones()}</select></label>
      <label><span class="eyebrow">Período</span><select id="audPeriodo">
        ${PERIODOS.map(([k, l]) => `<option value="${k}"${k === AUD_PERIODO ? ' selected' : ''}>${esc(l)}</option>`).join('')}
      </select></label>
    </div>
    <div id="audCifras" role="status"></div>`;
  $('audQuien').onchange = e => { AUD_QUIEN = e.target.value; pintarUso(); };
  $('audPeriodo').onchange = e => { AUD_PERIODO = e.target.value; pintarUso(); };
  pintarUso();
  if (!AUD_MIEMBROS) leerMiembros().then(l => {
    AUD_MIEMBROS = l;
    if ($('audQuien')) $('audQuien').innerHTML = audOpciones();
    if ($('audKpis')) $('audKpis').innerHTML = audKpis();
  }, () => { if ($('audQuien')) $('audQuien').innerHTML = audOpciones('No se pudo leer el equipo'); });
  $('pieAudit').innerHTML = `<b>Para qué sirve esta zona.</b> Dos cosas distintas: medir la
    <b>salud de la base</b> —qué está completo y qué falta, que es trabajo de equipo— y medir el
    <b>uso de la plataforma</b> —si la herramienta se usa o se abandonó.
    <br>El uso se registra por persona, a nombre de quien entró: sesiones, vistas, plantillas abiertas,
    búsquedas, duelos, campañas, altas y ediciones, más el tiempo con la pestaña a la vista. Solo se guardan
    ids y tipos: nunca lo que se escribió en la búsqueda ni datos de contacto. Solo un admin lo ve.`;
  $('eqAdd').onclick = () => {
    const n = $('eqN').value.trim(); if (!n) return;
    sfx('mas');
    equipoGuardar([...EQUIPO, {n, rol: $('eqR').value.trim() || '—', acceso: $('eqA').value.trim() || 'Total'}]);
  };
};
// La actividad de una persona en un período. Se pide de nuevo cada vez que cambia la persona o el período; si
// llega una respuesta vieja (se cambió mientras tanto), no se pinta.
let AUD_MIEMBROS = null, AUD_QUIEN = null, AUD_PERIODO = '30', AUD_PEDIDO = 0;
const audOpciones = (falla = '') => {
  const quien = AUD_QUIEN || YO.id || '';
  const lista = AUD_MIEMBROS || [{user_id: YO.id, email: YO.email, nombre: YO.nombre}];
  return lista.map(m => `<option value="${esc(m.user_id || '')}"${m.user_id ? '' : ' disabled'}${m.user_id === quien ? ' selected' : ''}>
      ${esc(m.nombre || m.email)}${m.nombre ? ' · ' + esc(m.email) : ''}${m.user_id ? '' : ' (todavía sin cuenta)'}</option>`).join('')
    + (falla ? `<option disabled>${esc(falla)}</option>` : '');
};
const pintarUso = async () => {
  const pedido = ++AUD_PEDIDO;
  const quien = AUD_QUIEN || YO.id, periodo = AUD_PERIODO;
  const caja = $('audCifras'); if (!caja) return;
  caja.removeAttribute('data-quien');
  // S44: las ocho cifras con su etiqueta y una barra gris en el lugar del número
  caja.innerHTML = esqCifras({ que: 'Leyendo la actividad…', etiquetas: AUD_ETIQUETAS }) + esqLineas({ que: '', lineas: 3, alto: 12 });
  let r, adm, vistos;
  try {
    await vaciarActividad();               // lo de esta sesión también cuenta
    const { desde } = rangoPeriodo(periodo);
    const [filas, v] = await Promise.all([leerActividad(quien, desde), leerContactosVistos(quien, desde)]);
    r = resumirActividad(filas);
    adm = accionesAdmin(filas);   // S76: lo que hizo como admin en Usuarios
    vistos = v;                   // S119: las lecturas de contactos que anotó la base (contacto_de)
  } catch {
    if (pedido === AUD_PEDIDO && $('audCifras')) $('audCifras').innerHTML =
      errorBloque({ que: 'la actividad', clave: 'aud', accion: 'aud-reintentar' });
    return;
  }
  if (pedido !== AUD_PEDIDO || !$('audCifras')) return;
  marcarBien('aud');
  const mins = Math.round(r.seg / 60);
  const vistas = Object.entries(r.vistas).sort((a,b)=>b[1]-a[1]);
  const maxV = Math.max(...vistas.map(x=>x[1]), 1);
  $('audCifras').innerHTML = `
    <div class="cifras3" style="margin-bottom:14px">
      <div class="cf"><b>${nf(r.sesiones)}</b><span>sesiones</span></div>
      <div class="cf"><b>${mins < 60 ? mins+' min' : (mins/60).toFixed(1)+' h'}</b><span>tiempo de uso</span></div>
      <div class="cf"><b>${nf(r.fichas)}</b><span>plantillas abiertas</span></div>
      <div class="cf"><b>${nf(r.busquedas)}</b><span>búsquedas</span></div>
      <div class="cf"><b>${nf(r.duelos)}</b><span>duelos comparados</span></div>
      <div class="cf"><b>${nf(r.campanas)}</b><span>campañas creadas</span></div>
      <div class="cf"><b>${nf(r.altas)}</b><span>creadores agregados a mano</span></div>
      <div class="cf"><b>${nf(r.ediciones)}</b><span>ediciones</span></div>
    </div>
    ${vistas.length ? vistas.map(([k,n2]) => bar(VISTA_LBL[k] || k, n2, maxV)).join('')
      : '<p class="nota">Sin navegación registrada en este período.</p>'}
    ${r.ultima ? `<p class="nota" style="margin:12px 0 0">Último movimiento: ${esc(new Date(r.ultima).toLocaleString('es-CL'))}.</p>` : ''}
    ${vistosHTML(vistos)}
    ${adm.length ? `<div class="aud-admin" id="audAdmin"><h4>Acciones de admin</h4>
      <p class="nota">Lo que hizo en Ajustes → Usuarios: crear, cambiar contraseñas o roles, eliminar y quitar códigos.</p>
      <ul>${adm.slice(0, 100).map(a => `<li data-tipo="${esc(a.tipo)}"><span>${esc(a.texto)}</span>
        <time datetime="${esc(a.creado)}">${esc(new Date(a.creado).toLocaleString('es-CL'))}</time></li>`).join('')}</ul></div>` : ''}`;
  $('audCifras').dataset.quien = quien;
};
// S119: cuántos creadores distintos vio (ficha o editor), por día; la base guarda a quién, nunca el dato.
const vistosHTML = ({ total, dias }) => {
  const max = Math.max(...dias.map(([, n]) => n), 1);
  return `<div class="aud-admin" id="audVistos"><h4>Contactos vistos</h4>${total
    ? `<p class="nota"><b>${nf(total)}</b> creadores distintos en el período, contando la ficha y el editor. Se guarda de
        quién se vio el contacto, nunca el dato.</p>
      ${dias.slice(0, 14).map(([dia, n]) => bar(new Date(dia + 'T12:00:00').toLocaleDateString('es-CL',
        { weekday: 'short', day: 'numeric', month: 'short' }), n, max)).join('')}`
    : '<p class="nota">No abrió el contacto de ningún creador en este período.</p>'}</div>`;
};
const AUD_ETIQUETAS = ['sesiones', 'tiempo de uso', 'plantillas abiertas', 'búsquedas', 'duelos comparados',
  'campañas creadas', 'creadores agregados a mano', 'ediciones'];
acciones({ 'aud-reintentar': () => pintarUso() });
const VISTA_LBL = {home:'Home', busca:'Creadores', camps:'Campañas', camp:'Armar campaña',
  aud:'Audiencia', rep:'Reportes', est:'Estadística', cfg:'Ajustes', scout:'Scouting',
  desp:'Despacho', audit:'Auditoría'};

/** "Quitar" de una fila de "Quién hace qué". vistas/mas.js lo llama en su montarMas(). */
export const montarAuditoria = () => {
  document.body.addEventListener('click', e => {
    const b = e.target.closest('[data-quitaeq]');
    if (!b) return;
    sfx('menos');
    equipoGuardar(EQUIPO.filter((_,i) => i !== +b.dataset.quitaeq));
  });
};
