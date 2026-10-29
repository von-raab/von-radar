// Campañas: la lista (activas, finalizadas y pools) y Crear campaña, que proyecta alcance y EMV de
// los creadores elegidos y deja armado el flujo de la campaña.
import { esc, nf, kf, pf, p0, clp, clpk } from '../ui/formato.js';
import { diaMas, isoMas } from '../ui/fechas.js';
import { copiarBtn } from '../ui/copiar.js';
import { cargar } from '../ui/cargar.js';
import { $ } from '../ui/dom.js';
import { RED, logo } from '../ui/redes.js';
import { SON, sfx } from '../ui/sonido.js';
import { irA } from '../ui/navegacion.js';
import { esB } from '../ui/version.js';
import { combobox } from '../ui/combobox.js';
import { TRAMO_ORDEN, TRAMO_LBL } from '../calculo/personas.js';
import { proyectar as proyectarCon } from '../calculo/proyeccion.js';
import { PLATAFORMAS, PLATAFORMAS_DEF, FORMATOS, validarFechas, agregarKeyword, keywordsUsadas,
  extraBrief } from '../calculo/brief.js';
import { M, B, P, PID, CFG, HOY, erRank, cpsAgregar, estadoCamp,
  todasCampanas } from '../estado.js';
import { registrar } from '../datos/actividad.js';
import { ciudadesTop } from './creadores.js';
import { formCalc } from './mas.js';
import { repCampana } from './reportes.js';
import { pintarCalendarioCamps } from './alertas.js';

/* ---------- crear campaña ---------- */
export const SEL = new Map();          // id -> piezas

/* ---------- el brief de la versión B (S36) ----------
   En B el paso 1 pide plataformas (chips, varias), formatos de publicación (chips), fecha de inicio y
   de término (obligatorias) y keywords (chips que se crean escribiendo; se sugieren las de otras
   campañas). El estado vive acá, no en el DOM: al cambiar A ↔ B la vista se vuelve a pintar (S30) y
   las chips se arman de nuevo con lo mismo. En A nada de esto se ve (los campos van hidden en
   index.html) y el brief sigue siendo "Red" + hoy y hoy + 30 días.
   Lo que se guarda: campanas.desde/hasta y, en campanas.extra, plataformas[], formatos[] y keywords[]
   (ver calculo/brief.js). A lo lee sin mirarlo: el adaptador vuelca `extra` en la campaña.
   S37 (a quién invitamos: pegar handles, filtros nuevos, piezas por formato) y S38 (el flujo tipo
   Lefty) vienen después sobre este mismo archivo: S37 lee BRIEF.formatos para las piezas por formato
   y puede reusar combobox() para sus filtros; S38 reemplaza lo que pinta $('flujo') en bCrear. */
export const BRIEF = { plataformas: new Set(PLATAFORMAS_DEF), formatos: new Set(), keywords: [] };
let kwCombo = null, ciudadCombo = null;
let briefPintado = '';   // 'a' o 'b': en qué versión quedó pintado el paso 1

// Las plataformas que filtran a quién sugerir y qué cuentas proyectar: en B, las chips del brief;
// en A, el select "Red" de siempre ('' son todas).
const redesBrief = () => esB() ? [...BRIEF.plataformas] : ($('cRed').value ? [$('cRed').value] : []);
// La ciudad del paso 2: en B la elige el desplegable buscable; en A, el select.
const ciudadBrief = () => (esB() && ciudadCombo) ? ciudadCombo.valor() : $('fCiudad').value;
// "Instagram, TikTok y YouTube" (o el texto de siempre en A sin red elegida)
const listaY = l => l.length < 2 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1];
const redesTxt = redes => redes.length ? listaY(redes.map(r => RED[r] || r)) : 'Instagram y TikTok';

// El aviso del brief (fechas o plataformas que faltan): bajo los campos, con el foco en el que falla.
const avisarBrief = (texto, campo) => {
  const a = $('briefAviso');
  a.hidden = !texto; a.textContent = texto || '';
  $('briefB').querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  if (campo) { campo.setAttribute('aria-invalid', 'true'); campo.focus(); }
};
// Las fechas de la campaña: en B, las del brief (validadas); en A, hoy y hoy + 30 días como siempre.
const fechasBrief = () => esB() ? validarFechas($('cDesde').value, $('cHasta').value)
  : { ok: true, desde: HOY, hasta: isoMas(30) };

const pintarChips = (cont, lista, set, nombre) => {
  cont.innerHTML = lista.map(v => `<button type="button" class="tag" data-chip="${esc(v)}"
    aria-pressed="${set.has(v)}">${esc(nombre(v))}</button>`).join('');
  cont.querySelectorAll('[data-chip]').forEach(b => b.onclick = () => {
    const v = b.dataset.chip;
    if (set.has(v)) set.delete(v); else set.add(v);
    b.setAttribute('aria-pressed', String(set.has(v)));
    sfx(set.has(v) ? 'mas' : 'menos');
    avisarBrief('');
    if (cont.id === 'cPlat') pintarSug();     // las plataformas filtran a quién sugerir
  });
};
const opcionesKw = () => keywordsUsadas(todasCampanas()).filter(k => !BRIEF.keywords.includes(k))
  .map(k => ({ v: k, l: k }));
const pintarKws = () => {
  $('cKwChips').innerHTML = BRIEF.keywords.map(k => `<span class="kw">${esc(k)}<button type="button"
    class="kwx" data-kw="${esc(k)}" aria-label="Quitar ${esc(k)}">×</button></span>`).join('');
  $('cKwChips').querySelectorAll('[data-kw]').forEach(b => b.onclick = () => quitarKw(b.dataset.kw));
  kwCombo?.opciones(opcionesKw());
};
const agregarKw = t => {
  const lista = agregarKeyword(BRIEF.keywords, t);
  if (lista.length !== BRIEF.keywords.length) { BRIEF.keywords = lista; sfx('mas'); }
  pintarKws();
};
const quitarKw = k => {
  if (!k) return;
  BRIEF.keywords = BRIEF.keywords.filter(x => x !== k); sfx('menos'); pintarKws();
  kwCombo?.input.focus();
};
// Pinta el paso 1 según la versión. Lo llama pintarSug (que corre al entrar a la vista y con cada
// filtro): en B arma las chips y los desplegables una sola vez por versión (rearmarlos en cada
// pasada les quitaría el foco) y en A no pinta nada. Al cambiar A ↔ B se vuelve a armar con el
// mismo estado (BRIEF, el select de ciudad y las fechas, que quedan en sus inputs ocultos).
export const pintarBrief = () => {
  const v = esB() ? 'b' : 'a';
  $('briefH').textContent = esB() ? 'Define qué campaña es: plataformas, formatos, fechas y keywords'
    : 'Define qué campaña es y en qué red';
  $('fCiudadLbl').htmlFor = esB() ? 'fCiudadIn' : 'fCiudad';
  if (briefPintado === v) { if (esB()) kwCombo?.opciones(opcionesKw()); return; }
  briefPintado = v;
  if (!esB()) return;
  pintarChips($('cPlat'), PLATAFORMAS, BRIEF.plataformas, r => RED[r]);
  pintarChips($('cFmt'), FORMATOS, BRIEF.formatos, f => f);
  if (!$('cDesde').value) $('cDesde').value = HOY;   // el inicio parte en hoy; el término lo pone el equipo
  $('cHasta').min = $('cDesde').value;
  kwCombo = combobox($('cKwCombo'), { id: 'cKwIn', opciones: opcionesKw(), libre: true,
    placeholder: 'Escribe una keyword', nada: 'Ninguna campaña usó keywords todavía',
    alElegir: agregarKw, alBorrarAtras: () => quitarKw(BRIEF.keywords[BRIEF.keywords.length - 1]) });
  pintarKws();
  // la ciudad: buscable, con todas las ciudades (el select de A solo trae las 12 más comunes)
  ciudadCombo = combobox($('fCiudadB'), { id: 'fCiudadIn', valor: $('fCiudad').value, placeholder: 'Todas',
    opciones: [{ v: '', l: 'Todas' }, ...ciudadesTop.map(c => ({ v: c, l: c }))],
    alElegir: () => pintarSug() });
};

const candidatos = () => {
  const redes = redesBrief(), tr = $('fTramo').value, ci = ciudadBrief();
  const muj = +$('fMuj').value/100, er = +$('fEr').value/100, est = $('fEstado').value;
  return P.filter(p => {
    if (redes.length && !redes.some(r => p.redes.includes(r))) return false;
    if (tr && p.tramo !== tr) return false;
    if (ci && p.ciudades?.[0]?.[0] !== ci) return false;
    if (muj && (p.muj||0) < muj) return false;
    if (er && (p.er||0) < er) return false;
    if (est === 'act' && !p.activado) return false;
    if (est === 'nuevo' && p.activado) return false;
    if (est === 'ficha' && !p.ficha_envio) return false;
    return true;
  }).sort((a,b) => erRank(b)-erRank(a));
};
export const pintarSug = () => {
  pintarBrief();     // el paso 1 según la versión (S36); antes de candidatos, que lee sus campos
  const c = candidatos(), ver = c.filter(p => !SEL.has(p.id)).slice(0,12);
  $('sugC').textContent = `${nf(c.length)} calzan · mostrando ${ver.length} ordenados por engagement`;
  $('sug').innerHTML = ver.length ? ver.map(p => `<div class="sugrow" data-accion="ficha" data-id="${esc(p.id)}">
      <span class="av trchip ${p.tier}">${esc(p.ini)}</span>
      <span class="nm"><b class="abrir">${esc(p.u)}</b><span>${p.cuentas.map(c2=>RED[c2.red]).join(' + ')} ·
        ${kf(p.seg)} seg · ${pf(p.er)} ER · ${p0(p.muj)} muj</span></span>
      <button class="addb" data-add="${esc(p.id)}" title="Agregar">+</button></div>`).join('')
    : '<div class="vacia">Nadie calza con esos filtros. Suelta alguno.</div>';
  $('sug').querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
    SEL.set(b.dataset.add, +$('cPiezas').value || 1); sfx('mas'); pintarSug(); pintarSel(); });
};
export const pintarSel = () => {
  const ids = [...SEL.keys()];
  $('selC').textContent = ids.length ? `${ids.length} creadores` : 'nadie todavía';
  if (!ids.length) {
    $('selBody').innerHTML = '<div class="vacia">Agrega creadores desde el paso 2 con el botón <b>+</b>.</div>';
    return;
  }
  $('selBody').innerHTML = `<div style="overflow-x:auto"><table class="htab" style="min-width:520px">
    <thead><tr><th>Creador</th><th>Redes</th><th class="r">Seguidores</th><th class="r">ER</th>
    <th class="r">Piezas</th><th></th></tr></thead><tbody>
    ${ids.map(id => { const p = PID.get(id); return `<tr data-accion="ficha" data-id="${esc(id)}">
      <td><b class="abrir">${esc(p.u)}</b></td><td>${p.cuentas.map(c=>logo(c.red)).join(' ')}</td>
      <td class="r">${nf(p.seg)}</td><td class="r">${pf(p.er)}</td>
      <td class="r"><input class="piezas" type="number" min="1" max="10" value="${SEL.get(id)}"
        data-pz="${esc(id)}"></td>
      <td class="r"><button class="addb quitar" data-del="${esc(id)}" title="Quitar">−</button></td>
      </tr>`; }).join('')}</tbody></table></div>`;
  $('selBody').querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    SEL.delete(b.dataset.del); sfx('menos'); pintarSug(); pintarSel(); });
  $('selBody').querySelectorAll('[data-pz]').forEach(i => i.onchange = () => {
    SEL.set(i.dataset.pz, Math.max(1, +i.value || 1)); });
};
// Los números de la campaña que se está armando: los creadores elegidos, las plataformas (en A, la
// red) y el costo del paso 1, la configuración y las fórmulas vigentes.
export const proyectar = () => proyectarCon(SEL, PID,
  {redes: redesBrief(), costo: +$('cCosto').value || 0}, CFG, formCalc);
const MSGS = [
  ['Leyendo la base de creadores', `${nf(P.length)} personas · ${nf(M.n_cuentas)} cuentas`],
  ['Cruzando audiencias por red', 'Instagram y TikTok se comportan distinto'],
  ['Aplicando el benchmark propio', `medido en ${M.bench.campana_base}`],
  ['Estimando impresiones', `IG ${p0(B.imp_seg_INSTA)} de los seguidores · TikTok ${p0(B.imp_seg_TIK_TOK)}`],
  ['Calculando EMV', `${clp(B.emv_imp)} por impresión`],
  ['Ajustando por activación real', `${p0(B.activacion)} de los invitados publica`],
];
const MSGS_CREAR = [
  ['Creando la campaña',        'nombre, cliente, periodo y redes'],
  ['Armando la lista de invitados', 'con sus cuentas y sus links'],
  ['Revisando fichas de envío', 'quién tiene RUT y dirección cargados'],
  ['Preparando la cola de WhatsApp','los que hay que contactar por ManyChat'],
  ['Dejando el seguimiento listo',  'para medir cada pieza'],
  ['Cerrando el brief',          'listo para pasar al equipo'],
];
// hoyISO, diaMas e isoMas (fechas locales, sin el salto de día de toISOString) viven en ui/fechas.js.
export const fecha = n => diaMas(n).toLocaleDateString('es-CL', {day:'numeric', month:'long'});
// una fecha AAAA-MM-DD como "2 de noviembre" (al mediodía, lejos de los cambios de hora)
export const fechaTxt = iso => new Date(iso + 'T12:00:00').toLocaleDateString('es-CL', {day:'numeric', month:'long'});
const slugCamp = t => (t||'campana').normalize('NFD').replace(/[̀-ͯ]/g,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,34);

/* ---------- la campaña queda lista: las plantillas entran volando ---------- */
// Movimiento con sentido: cada creador elegido "vuela" a su lugar en el equipo. Rápido (bajo
// medio segundo por carta, todas encimadas) y una sola vez, para que no canse. La animación es
// de CSS: se dispara y listo, nadie espera a que termine para ver la proyección.
const volarPlantillas = ids => {
  const cont = $('proyVuelo');
  const gente = ids.map(id => PID.get(id)).filter(Boolean).slice(0, 12);
  if (!gente.length) return;
  cont.classList.remove('oculto');
  cont.innerHTML = `<div class="vtit"><b>El equipo quedó así</b>
      <span>${gente.length} ${gente.length === 1 ? 'creador' : 'creadores'} en cancha</span></div>
    <div class="vpista">${gente.map((p,i) => `
      <div class="vcarta" style="--i:${i};--gi:${(i%2?1:-1)*(18+i*4)}deg">
        <span class="av trchip ${p.tier}">${esc(p.ini)}</span>
        <b>${esc(p.u)}</b>
        <em>${kf(p.seg)} · ${esc(TRAMO_LBL[p.tramo]||'')}</em>
      </div>`).join('')}</div>`;
  if (SON) gente.forEach((_,i) => setTimeout(() => sfx('tick'), i*70));
};


/* ---------- la lista de campañas ---------- */
const EST_LBL = {activa:'Activa', fin:'Finalizada', pool:'Pool de scouting'};
let cpsFiltro = '';
export const pintarCamps = () => {
  const todas = todasCampanas();
  const act = todas.filter(c => estadoCamp(c) === 'activa').length;
  const fin = todas.filter(c => estadoCamp(c) === 'fin').length;
  $('cpsSub').textContent = `${act} ${act===1?'activa':'activas'} · ${fin} ${fin===1?'finalizada':'finalizadas'} · ` +
    `${todas.filter(c => estadoCamp(c)==='pool').length} pools · ${todas.length} en total`;
  $('cpsFiltros').innerHTML = [['','Todas'],['activa','Activas'],['fin','Finalizadas'],['pool','Pools']]
    .map(([v,l]) => `<button class="tag" aria-pressed="${cpsFiltro===v}" data-f="${v}">${l}</button>`).join('');
  $('cpsFiltros').querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    cpsFiltro = b.dataset.f; pintarCamps(); });
  const ver = todas.filter(c => !cpsFiltro || estadoCamp(c) === cpsFiltro);
  $('cpsLista').innerHTML = ver.length ? ver.map((c,i) => {
    const e = estadoCamp(c);
    const num = (b,l) => `<div><b>${b}</b><span>${l}</span></div>`;
    return `<div class="cpcard" data-camp="${esc(c.id)}" style="--i:${i}" role="link" tabindex="0">
      <div class="cpizq">
        <span class="cpest ${e}">${EST_LBL[e]}</span>
        ${c.origen === 'radar' ? '<span class="cpest pool">armada en el Radar</span>' : ''}
        <h3>${esc(c.nombre)}</h3>
        <div class="meta">${c.cliente ? esc(c.cliente)+' · ' : ''}${
          c.desde ? esc(c.desde)+' al '+esc(c.hasta||'—') : 'sin periodo declarado'}${
          c.redes ? ' · '+esc(c.redes) : ''}</div>
      </div>
      <div class="cpnums">
        ${num(nf(c.influencers), 'creadores')}
        ${num(c.activos != null ? nf(c.activos) : '—', 'publicaron')}
        ${num(c.piezas ? nf(c.piezas) : '—', 'piezas')}
        ${num(c.impresiones ? kf(c.impresiones) : '—', 'impresiones')}
        ${num(c.emv ? clpk(c.emv) : '—', 'EMV')}
      </div></div>`;
  }).join('') : '<div class="vacia">No hay campañas con ese filtro.</div>';
  $('cpsLista').querySelectorAll('[data-camp]').forEach(el => el.onclick = () => {
    const c = todas.find(x => x.id === el.dataset.camp);
    if (c && c.tipo === 'campana' && c.piezas) { irA('rep'); setTimeout(() => repCampana(c.id), 60); }
    else irA('busca');
  });
  pintarCalendarioCamps();   // S32 (B): las pestañas Lista | Calendario; en A no cambia nada
};

// Los selectores y botones de Crear campaña y de la lista. main.js lo llama donde estaba este código.
export const montarCampanas = () => {
  $('fTramo').innerHTML = '<option value="">Todas</option>' +
    TRAMO_ORDEN.filter(k => P.some(p => p.tramo === k))
      .map(k => `<option value="${k}">${TRAMO_LBL[k]}</option>`).join('');
  $('fCiudad').innerHTML = '<option value="">Todas</option>' +
    ciudadesTop.slice(0,12).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  $('bArmar').onclick = async () => {
    if (!SEL.size) { $('proyVacia').innerHTML = 'Primero agrega creadores en el paso 2.'; return; }
    volarPlantillas([...SEL.keys()]);      // la animación corre sola; los números no la esperan
    const r = await cargar(MSGS, proyectar);
    $('proyVacia').classList.add('oculto');
    $('proyKpis').classList.remove('oculto');
    $('proyNota').classList.remove('oculto');
    $('proyKpis').innerHTML = `
      <div class="kpi big"><b>${clpk(r.emvR)}</b><span>EMV esperado</span></div>
      <div class="kpi"><b>${kf(r.impR)}</b><span>impresiones esperadas</span></div>
      <div class="kpi"><b>${kf(r.seg)}</b><span>seguidores alcanzables</span></div>
      <div class="kpi"><b>${r.n}</b><span>creadores invitados</span></div>
      <div class="kpi"><b>${Math.round(r.n*r.act)}</b><span>publicarían</span></div>
      ${r.costoTot ? `<div class="kpi"><b>${clpk(r.costoTot)}</b><span>costo total</span></div>
        <div class="kpi"><b>${r.roi ? r.roi.toLocaleString('es-CL',{maximumFractionDigits:1})+'x' : '—'}</b>
        <span>retorno en EMV</span></div>` : ''}`;
    $('proyNota').innerHTML = `<p class="nota" style="margin:0">
      <b>Cómo se calcula.</b> No es una promesa: es lo que dicen nuestros propios datos.
      Cada pieza de Instagram alcanzó el <b>${p0(B.imp_seg_INSTA)}</b> de los seguidores y cada
      pieza de TikTok el <b>${p0(B.imp_seg_TIK_TOK)}</b> (medianas de ${B.n_posts} publicaciones en
      ${esc(B.campana_base)}). El EMV sale de <b>${clp(B.emv_imp)} por impresión</b>, la tarifa que
      aplica la industria. Y el resultado se ajusta por la <b>tasa de activación real de
      ${p0(B.activacion)}</b>: de cada 10 invitados, ${Math.round(B.activacion*10)} publican.
      <br>Si todos publicaran: ${kf(r.imp)} impresiones y ${clpk(r.emv)} de EMV.
      <br><b>Ojo:</b> los seguidores alcanzables se suman entre cuentas, así que hay superposición —
      no son personas únicas.</p>`;
  };
  ['cRed','cPiezas','fTramo','fCiudad','fMuj','fEr','fEstado'].forEach(id =>
    $(id).addEventListener('change', pintarSug));
  // S36 (B): el término no puede quedar antes del inicio, y tocar cualquier campo del brief apaga el aviso
  $('cDesde').addEventListener('change', () => { $('cHasta').min = $('cDesde').value; });
  $('briefB').addEventListener('input', () => avisarBrief(''));
  $('bCrear').onclick = async () => {
    if (!SEL.size) {
      $('flujo').innerHTML = '<div class="vacia">Primero agrega creadores en el paso 2.</div>';
      return;
    }
    // S36: en B el brief tiene que estar completo antes de crear nada (en A estas dos siempre pasan)
    const fechas = fechasBrief();
    if (!fechas.ok) {
      avisarBrief(fechas.error, $(fechas.campo === 'desde' ? 'cDesde' : 'cHasta')); sfx('nada'); return;
    }
    if (esB() && !BRIEF.plataformas.size) {
      avisarBrief('Elige al menos una plataforma para la campaña.', $('cPlat').querySelector('button')); sfx('nada'); return;
    }
    const nom = $('cNom').value.trim() || 'Campaña sin nombre';
    const cli = $('cCli').value.trim() || 'Sin cliente';
    const cod = slugCamp(cli) + '-' + slugCamp(nom);
    // Si el código ya está tomado no se guarda nada: hay que avisarlo antes de armar el flujo,
    // o la pantalla diría que la campaña se creó cuando no se creó ninguna.
    if (todasCampanas().some(x => x.id === cod)) {
      $('flujo').innerHTML = `<div class="vacia">Ya existe una campaña con el código
        <b>${esc(cod)}</b>. Cambia el nombre o el cliente en el paso 1 y vuelve a apretar
        <b>Crear campaña</b>.</div>`;
      sfx('nada');
      return;
    }
    // El trabajo de verdad: proyectar, registrar la campaña y pintar el flujo. Ya no hay nada
    // que esperar — los datos están en memoria — así que esto corre de inmediato.
    // S38 reemplaza lo que se pinta en $('flujo') (la vista tipo Lefty); lo que se guarda queda igual.
    await cargar(MSGS_CREAR, () => {
      const r = proyectar();
      const gente = [...SEL.keys()].map(id => PID.get(id)).filter(Boolean);
      const piezas = [...SEL.values()].reduce((a,b) => a+b, 0);
      const conFicha  = gente.filter(p => p.ficha_envio).length;
      const sinFicha  = gente.length - conFicha;
      const conEmail  = gente.filter(p => p.tiene_email).length;
      const conAgente = gente.filter(p => p.tiene_agente).length;
      const yaTrabajo = gente.filter(p => p.activado).length;
      const nuevos    = gente.length - yaTrabajo;
      // las plataformas del brief (en A, la red elegida o todas) y, solo en B, lo que va a campanas.extra
      const redes = redesBrief(), enRedes = redesTxt(redes);
      const extra = esB() ? extraBrief(BRIEF) : null;
      const { desde, hasta } = fechas;
      const handles = gente.flatMap(p => p.cuentas
        .filter(c => !redes.length || redes.includes(c.red))
        .map(c => '@' + (c.u||'') + '  ' + (RED[c.red]||c.red)));
      // piezas comprometidas: el campo del paso 1 es solo el valor por defecto, cada creador puede
      // tener el suyo en la selección
      const pzs = [...SEL.values()];
      const pzIgual = pzs.every(p => p === pzs[0]) ? pzs[0] : null;

      // queda registrada para que aparezca en la vista Campañas, y se guarda en la base del equipo (S19).
      // Si la base no la acepta, sale de la lista y se dice acá arriba, además del indicador de guardado.
      // En B (S36) van además las fechas del brief y plataformas, formatos y keywords, que el guardado
      // deja en campanas.extra (todo lo que no es columna va ahí) y el adaptador devuelve a la campaña.
      cpsAgregar({id: cod, nombre: nom, cliente: cli, tipo: 'campana',
        desde, hasta,
        redes: redes.length ? redes.map(x => RED[x] || x).join(', ') : 'Instagram, TikTok', influencers: gente.length,
        perfiles: r.cuentas, activos: null, piezas: null, impresiones: null, emv: null,
        carga: HOY, ...(extra || {})}).then(g => {
        if (g.ok || !$('flujo')) return;
        $('flujo').insertAdjacentHTML('afterbegin', `<p class="nota aviso-guardado" role="alert">
          <b style="color:var(--bad)">La campaña no quedó guardada en la base.</b> ${esc(g.error?.message || '')}
          Revisa la conexión y vuelve a apretar <b>Crear campaña</b>.</p>`);
      });
      registrar('campana');
      const chip = (t,k) => `<span class="fchip ${k}">${t}</span>`;
      const num = (b,l) => `<div><b>${b}</b><span>${l}</span></div>`;
      const PASOS = [
        {n:'✓', st:'ok', tit:'Campaña creada en el Radar',
         chips: chip('hecho','ok'),
         cuerpo: `<div class="fnums">${num(gente.length,'creadores')}${num(piezas,'piezas comprometidas')}
           ${num(kf(r.seg),'seguidores alcanzables')}${num(clpk(r.emvR),'EMV esperado')}</div>
           <p>Queda registrada como <b>${esc(nom)}</b> para ${esc(cli)}, del ${fechaTxt(desde)} al ${fechaTxt(hasta)},
           en ${esc(enRedes)}.</p>
           ${extra ? `<p>${extra.formatos.length ? `Formatos: <b>${esc(extra.formatos.join(', '))}</b>` : 'Sin formatos definidos'}
           · ${extra.keywords.length ? `Keywords: <b>${esc(extra.keywords.join(', '))}</b>` : 'sin keywords'}.</p>` : ''}`,
         quien:'El Radar · automático'},

        {n:'2', st:'now', tit:'Dejar la campaña bajo seguimiento',
         chips: chip('a mano','mano') + chip('5 min','pend'),
         cuerpo: `<p>La campaña tiene que quedar bajo seguimiento antes de que la gente publique,
           allá con el mismo nombre y el mismo periodo. Copia la lista de cuentas y pégala al crear
           la campaña.</p>
           <button class="pbtn sec" id="fCopyH">Copiar las ${handles.length} cuentas</button>`,
         quien:'Community manager · en app.lefty.io'},

        {n:'3', st:'now', tit:'Contactar por WhatsApp',
         chips: chip('automático','auto'),
         cuerpo: `<div class="fnums">${num(gente.length,'a contactar')}${num(nuevos,'nunca trabajaron con nosotros')}
           ${num(yaTrabajo,'ya nos conocen')}${num(conAgente,'con agente de por medio')}</div>
           <p>Entran a la cola del agente de ManyChat + n8n: saludo, propuesta y confirmación de
           interés.${yaTrabajo ? ` A ${yaTrabajo === 1 ? 'la persona' : `las ${yaTrabajo} personas`} que
           ya ${yaTrabajo === 1 ? 'trabajó' : 'trabajaron'} con nosotros el mensaje le${yaTrabajo === 1 ? '' : 's'}
           llega distinto — no hay que presentarse de nuevo.` : ''}${conAgente ? ` ${conAgente === 1
           ? 'Hay uno' : `Hay ${conAgente}`} con agente: a ${conAgente === 1 ? 'ese' : 'esos'} se
           contacta por su representante, no directo.` : ''}</p>`,
         quien:'Agente de ManyChat · automático'},

        {n:'4', st:'now', tit:'Capturar los datos de despacho',
         chips: sinFicha ? chip(`faltan ${sinFicha} de ${gente.length}`,'pend') : chip('nadie pendiente','ok'),
         cuerpo: `<div class="fnums">${num(conFicha,'con ficha completa')}${num(sinFicha,'hay que pedirles datos')}
           ${num(conEmail,'con email registrado')}</div>
           <p>${conFicha ? `A los <b>${conFicha}</b> que ya tienen RUT y dirección cargados el agente
           se salta la captura completa: solo confirma que los datos siguen vigentes.` : ''}
           ${sinFicha ? `${conFicha ? ' A los' : 'A los'} <b>${sinFicha}</b> ${conFicha ? 'restantes' : 'invitados'}
           les pide nombre completo, RUT, dirección y comuna, uno por uno.` : ''}</p>
           <p class="quien">Ojo con lo de siempre: el RUT tiene que quedar normalizado a
           <b>12.345.678-9</b> antes de entrar a la planilla, y el teléfono como texto.</p>`,
         quien:'Agente de ManyChat → planilla · automático'},

        {n:'5', st:'pend', tit:'Despachar los productos',
         chips: chip('a mano','mano'),
         cuerpo: `<p>Con la ficha completa se arma la orden de despacho. ${conFicha
           ? `Hoy ya se podrían despachar <b>${conFicha}</b> de ${gente.length}; el resto entra a medida
              que van respondiendo.`
           : `Ninguno de los ${gente.length} tiene ficha todavía, así que el despacho arranca cuando
              empiecen a llegar los datos del paso anterior.`}</p>
           <p class="quien">Antes de despachar, revisar direcciones duplicadas — ya pasó una vez que
           dos personas distintas tenían el mismo teléfono y la misma dirección.</p>`,
         quien:'Operaciones'},

        {n:'6', st:'pend', tit:'Trackear y cerrar',
         chips: chip('automático al cargar el export','auto'),
         cuerpo: `<p>Las publicaciones se van registrando durante el periodo de seguimiento. Al cerrar,
           se descarga el export desde dentro de la campaña (pestaña Report → descargar) y se carga a
           la base con <b>ingesta.py</b>. Ahí mismo se recalculan los benchmarks y se puede comparar lo
           proyectado con lo real.</p>
           <p>Proyectado hoy: <b>${kf(r.impR)}</b> impresiones y <b>${clpk(r.emvR)}</b> de EMV, con
           ${Math.round(r.n*r.act)} de ${r.n} publicando.</p>`,
         quien:'El Radar · automático'},
      ];

      $('flujo').innerHTML = `
        <div class="fcab">
          <div><h4>${esc(nom)}</h4>
            <div class="sub">${esc(cli)} · ${fechaTxt(desde)} al ${fechaTxt(hasta)} ·
              ${esc(enRedes)} · ${gente.length} invitados</div></div>
          <span class="cod">${esc(cod)}</span>
        </div>
        <div class="flujo">
          ${PASOS.map(x => `<div class="fpaso">
            <span class="fbola ${x.st}">${x.n}</span>
            <div class="fcont">
              <h5>${esc(x.tit)} ${x.chips}</h5>
              ${x.cuerpo}
              <div class="quien">${esc(x.quien)}</div>
            </div></div>`).join('')}
        </div>
        <div style="display:flex;gap:8px;margin-top:22px;flex-wrap:wrap">
          <button class="pbtn" id="fCopyB">Copiar el brief completo</button>
          <button class="pbtn sec" data-accion="imprimir">Imprimir / PDF</button>
        </div>
        <p class="nota" style="margin:16px 0 0">Los pasos 2, 5 y parte del 4 hoy se disparan a mano.
          El Radar deja el material listo — la lista de cuentas, la cola de contacto, quién tiene ficha
          y quién no — para que nadie tenga que armarlo desde cero en una planilla.</p>`;

      const copiar = (btn, texto, ok) => copiarBtn(btn, texto, {ok, ms: 1700});
      $('flujo').querySelector('#fCopyH').onclick = ev =>
        copiar(ev.target, handles.join('\n'), '✓ Copiadas');
      $('flujo').querySelector('#fCopyB').onclick = ev => copiar(ev.target, [
        `CAMPAÑA: ${nom}`, `Cliente: ${cli}`, `Código: ${cod}`,
        `Periodo de tracking: ${fechaTxt(desde)} al ${fechaTxt(hasta)}${extra ? ` (${desde} al ${hasta})` : ''}`,
        // S36: en B el brief lleva las plataformas, los formatos y las keywords; en A, la red de siempre
        ...(extra ? [
          `Plataformas: ${enRedes}`,
          `Formatos: ${extra.formatos.length ? extra.formatos.join(', ') : 'sin definir'}`,
          `Keywords: ${extra.keywords.length ? extra.keywords.join(', ') : 'sin keywords'}`,
        ] : [`Red: ${enRedes}`]),
        `Piezas por creador: ${pzIgual != null ? pzIgual : 'distintas por creador (ver INVITADOS)'}`,
        '', `INVITADOS (${gente.length})`,
        ...gente.map(p => `  ${p.u} · ${TRAMO_LBL[p.tramo]} · ${nf(p.seg)} seg · ER ${pf(p.er)} · ` +
          `${p.ficha_envio ? 'ficha lista' : 'FALTA FICHA'}${p.activado ? ' · ya trabajó con nosotros' : ''}` +
          `${pzIgual != null ? '' : ` · ${SEL.get(p.id)} ${SEL.get(p.id) === 1 ? 'pieza' : 'piezas'}`}`),
        '', 'PROYECCIÓN (benchmarks de ' + B.campana_base + ')',
        `  Alcance sumado: ${nf(r.seg)} seguidores (con superposición)`,
        `  Impresiones esperadas: ${nf(r.impR)}`,
        `  EMV esperado: ${clp(r.emvR)}`,
        `  Publicarían ${Math.round(r.n*r.act)} de ${r.n} (activación ${p0(r.act)})`,
        '', 'FICHAS', `  ${conFicha} con RUT y dirección · ${sinFicha} por capturar`,
      ].join('\n'), '✓ Brief copiado');
    });
  };
  $('bNueva').onclick = () => irA('camp');
  $('bVolverCamps').onclick = () => irA('camps');
  $('pieCamps').innerHTML = `<b>Estado.</b> Una campaña está <b>activa</b> si su periodo de tracking
    todavía no terminó, y <b>finalizada</b> si ya pasó. Los <b>pools</b> son exports sin publicaciones:
    listas de candidatos, no campañas ejecutadas.
    <br>Clic en una campaña finalizada con resultados abre su reporte.`;
  $('pieCamp').innerHTML = `<b>Esto es un ejemplo funcional, no una maqueta.</b> Los creadores que
    sugiere salen de la base real y la proyección usa los números medidos en
    ${esc(B.campana_base)}: ${B.n_posts} publicaciones, alcance por pieza de
    ${p0(B.imp_seg_INSTA)} de los seguidores en Instagram y ${p0(B.imp_seg_TIK_TOK)} en TikTok,
    ${clp(B.emv_imp)} de EMV por impresión y una tasa de activación de ${p0(B.activacion)}.
    <br>Con más campañas cargadas, estos benchmarks se afinan solos: cada medición que
    entre a la base recalcula las medianas.`;
};
