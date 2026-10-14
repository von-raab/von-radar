// Radar Von-Raab: el arranque y las vistas que todavía viven acá, en un módulo ES. La lógica pura
// está en calculo/, los helpers compartidos en ui/ y el estado compartido (P, CFG, F, USO…) en
// estado.js. Desde S14, home, creadores, ficha, duelo y el alta y el editor están en vistas/; las
// demás se separan en S15. Ver "Estructura" en CLAUDE.md.
// Lo que los E2E usan por el puente de pruebas (al final) se importa con su mismo nombre: un
// import con `as` no llega al eval con el nombre nuevo.
import { KAL } from './ui/kal.js';
import { esc, urlSegura, sinAc, nf, kf, pf, p0, clp, clpk, numCL } from './ui/formato.js';
import { hoyISO, diaMas, isoMas } from './ui/fechas.js';
import { store } from './ui/store.js';
import { copiarBtn } from './ui/copiar.js';
import { cabeceraModal } from './ui/modal.js';
import { $ } from './ui/dom.js';
import { RED, logo } from './ui/redes.js';
import { SON, nota, sfx, montarSonido } from './ui/sonido.js';
import { tend, flecha } from './ui/tendencias.js';
import { cargar } from './ui/cargar.js';
import { fijarIrA } from './ui/navegacion.js';
import { montarAcciones } from './ui/acciones.js';
import { tramoDe, EDADES, TRAMO_ORDEN, TRAMO_LBL } from './calculo/personas.js';
import { erDesdePct, ER_BINS, erBin, percentilEmp } from './calculo/engagement.js';
import { Phi, mediana, logStats, ajusteLineal } from './calculo/estadistica.js';
// proyectar se importa con otro nombre: acá proyectar() es la de Crear campaña, que lee la pantalla.
import { segFactor, proyectar as proyectarCon } from './calculo/proyeccion.js';
import { costoDe, seleccionar, SC_TOPE_CANJE } from './calculo/scouting.js';
import { FORMULAS, evaluar } from './calculo/formulas.js';
import { D, M, B, P, PID, CFG, CFG_DEF, F, USO, cfgGuardar, cfgEnRango, cfgRestablecer, recalcER,
  erRank, fitER, invalidarFitER, erEsperado, alcEsp, prepararPersona, agregarPersona, usoGuardar,
  cpsLeer, cpsGuardar, HOY, estadoCamp, todasCampanas } from './estado.js';
import { carta, ciudadesTop, sincronizarTags, filtrar, render, primeraPagina,
  montarCreadores } from './vistas/creadores.js';
import { abrir, montarFicha } from './vistas/ficha.js';
import { CMP, abrirDuelo, cerrarDuelo, montarDuelo } from './vistas/duelo.js';
import { persDe, manLeer, manAPersona, abrirAlta, editLeer, EDITS, aplicarEdit,
  abrirEditor, montarAltaEditor } from './vistas/alta-editor.js';
import { homeTot, pintarHome, inventarioHTML, montarHome } from './vistas/home.js';
import { VARS, N_BASE, Z, dispersion, rangoPlot, EST_ST, GRAF_N, NFO, grafico, engancharGraficos, teoriaHTML, zDe, pintarEst,
  montarEstadistica } from './vistas/estadistica.js';
import { SC_SEL, SC_TRAMOS, scBrief, scCandidatos, scCosto, scAlcance, scProponer, scPintar, scVerPropuesta,
  pintarScout, montarScouting } from './vistas/scouting.js';
import { A_ID, ER_BASE, erBase, erPercentil, invalidarCachesER, aRellenarRedes, aInforme,
  abrirAudiencia, montarAudiencia } from './vistas/audiencia.js';

// Cómo se muestra cada valor en Configuración. CFG y sus valores medidos están en estado.js.
const CFG_META = {
  emv_imp:        ['EMV por impresión', 'CLP', `medido en ${B.campana_base}: constante en las ${B.n_posts} piezas. Es la tarifa estándar de la industria para EMV.`],
  imp_seg_INSTA:  ['Alcance por pieza · Instagram', 'del total de seguidores', `mediana de las piezas de Instagram en ${B.campana_base}`],
  imp_seg_TIK_TOK:['Alcance por pieza · TikTok', 'del total de seguidores', `mediana de las piezas de TikTok en ${B.campana_base}`],
  activacion:     ['Tasa de activación', 'de los invitados publica', 'perfiles que publicaron sobre invitados, en las campañas cargadas'],
  costo_creador:  ['Costo por creador', 'CLP', 'lo que se paga en promedio por creador. En cero si es canje puro.'],
  costo_producto: ['Costo del producto enviado', 'CLP', 'lo que cuesta el producto + envío. Se usa para calcular lo que se pierde con quien no publica.'],
  er_tope:        ['Tope de engagement confiable', 'sobre esto se marca con *', 'el engagement combinado se dispara cuando una pieza se viraliza'],
};
const CFG_PCT = new Set(['imp_seg_INSTA','imp_seg_TIK_TOK','activacion','er_tope']);

/* ================= LAS VISTAS DE vistas/ =================
   Cada una engancha sus listeners y pinta lo fijo en su montar…(), igual que el sonido (en
   ui/sonido.js). Se montan en el orden que
   tenía su código acá: los manuales y las ediciones entran a P en montarAltaEditor, antes de
   que Crear campaña llene sus selectores, y el Home y Creadores se montan más abajo, donde
   estaban. */
montarSonido();
montarAcciones();
montarFicha();
montarDuelo();
montarAltaEditor();

/* ================= CREAR CAMPAÑA ================= */
const SEL = new Map();          // id -> piezas
$('fTramo').innerHTML = '<option value="">Todas</option>' +
  TRAMO_ORDEN.filter(k => P.some(p => p.tramo === k))
    .map(k => `<option value="${k}">${TRAMO_LBL[k]}</option>`).join('');
$('fCiudad').innerHTML = '<option value="">Todas</option>' +
  ciudadesTop.slice(0,12).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');

const candidatos = () => {
  const red = $('cRed').value, tr = $('fTramo').value, ci = $('fCiudad').value;
  const muj = +$('fMuj').value/100, er = +$('fEr').value/100, est = $('fEstado').value;
  return P.filter(p => {
    if (red && !p.redes.includes(red)) return false;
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
const pintarSug = () => {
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
const pintarSel = () => {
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
// Los números de la campaña que se está armando: los creadores elegidos, la red y el costo del
// paso 1, la configuración y las fórmulas vigentes.
const proyectar = () => proyectarCon(SEL, PID,
  {red: $('cRed').value, costo: +$('cCosto').value || 0}, CFG, formCalc);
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

// hoyISO, diaMas e isoMas (fechas locales, sin el salto de día de toISOString) viven en ui/fechas.js.
const fecha = n => diaMas(n).toLocaleDateString('es-CL', {day:'numeric', month:'long'});
const slugCamp = t => (t||'campana').normalize('NFD').replace(/[̀-ͯ]/g,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,34);

$('bCrear').onclick = async () => {
  if (!SEL.size) {
    $('flujo').innerHTML = '<div class="vacia">Primero agrega creadores en el paso 2.</div>';
    return;
  }
  const nom = $('cNom').value.trim() || 'Campaña sin nombre';
  const cli = $('cCli').value.trim() || 'Sin cliente';
  const cod = slugCamp(cli) + '-' + slugCamp(nom);
  // Si el código ya está tomado no se guarda nada: hay que avisarlo antes de armar el flujo,
  // o la pantalla diría que la campaña se creó cuando no se creó ninguna.
  if (cpsLeer().some(x => x.id === cod)) {
    $('flujo').innerHTML = `<div class="vacia">Ya existe una campaña con el código
      <b>${esc(cod)}</b>. Cambia el nombre o el cliente en el paso 1 y vuelve a apretar
      <b>Crear campaña</b>.</div>`;
    sfx('nada');
    return;
  }
  // El trabajo de verdad: proyectar, registrar la campaña y pintar el flujo. Ya no hay nada
  // que esperar — los datos están en memoria — así que esto corre de inmediato.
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
    const red = $('cRed').value;
    const handles = gente.flatMap(p => p.cuentas
      .filter(c => !red || c.red === red)
      .map(c => '@' + (c.u||'') + '  ' + (RED[c.red]||c.red)));
    // piezas comprometidas: el campo del paso 1 es solo el valor por defecto, cada creador puede
    // tener el suyo en la selección
    const pzs = [...SEL.values()];
    const pzIgual = pzs.every(p => p === pzs[0]) ? pzs[0] : null;

    // queda registrada para que aparezca en la vista Campañas
    const guardadas = cpsLeer();
    guardadas.unshift({id: cod, nombre: nom, cliente: cli, tipo: 'campana',
      desde: HOY, hasta: isoMas(30),
      redes: red ? RED[red] : 'Instagram, TikTok', influencers: gente.length,
      perfiles: r.cuentas, activos: null, piezas: null, impresiones: null, emv: null,
      carga: HOY});
    cpsGuardar(guardadas);
    USO.campanas = (USO.campanas || 0) + 1; usoGuardar();
    const chip = (t,k) => `<span class="fchip ${k}">${t}</span>`;
    const num = (b,l) => `<div><b>${b}</b><span>${l}</span></div>`;
    const PASOS = [
      {n:'✓', st:'ok', tit:'Campaña creada en el Radar',
       chips: chip('hecho','ok'),
       cuerpo: `<div class="fnums">${num(gente.length,'creadores')}${num(piezas,'piezas comprometidas')}
         ${num(kf(r.seg),'seguidores alcanzables')}${num(clpk(r.emvR),'EMV esperado')}</div>
         <p>Queda registrada como <b>${esc(nom)}</b> para ${esc(cli)}, del ${fecha(0)} al ${fecha(30)},
         en ${red ? esc(RED[red]) : 'Instagram y TikTok'}.</p>`,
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
          <div class="sub">${esc(cli)} · ${fecha(0)} al ${fecha(30)} ·
            ${red ? esc(RED[red]) : 'Instagram y TikTok'} · ${gente.length} invitados</div></div>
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
      `Periodo de tracking: ${fecha(0)} al ${fecha(30)}`,
      `Red: ${red ? RED[red] : 'Instagram y TikTok'}`,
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

/* ================= AUDIENCIA ================= */
montarAudiencia();


/* ================= HOME ================= */
montarHome();


/* ================= ESTADÍSTICA ================= */
montarEstadistica();

/* ================= SCOUTING ================= */
montarScouting();

/* ================= CAMPAÑAS ================= */
const EST_LBL = {activa:'Activa', fin:'Finalizada', pool:'Pool de scouting'};
let cpsFiltro = '';
const pintarCamps = () => {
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
    return `<div class="cpcard" data-camp="${esc(c.id)}" style="--i:${i}">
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
};
$('bNueva').onclick = () => irA('camp');
$('bVolverCamps').onclick = () => irA('camps');

/* ================= REPORTES ================= */
const REPS = [
  ['cli','Reporte de campaña','Totales, activación, top creadores y mejores piezas de una campaña cargada. Es la versión rápida para mandar al cliente.'],
  ['car','Reporte de cartera','Estado de la base: cuántos creadores, qué categorías, quién rinde, qué fichas faltan. Para uso interno.'],
  ['cos','Costos y eficiencia','Dónde rinde mejor cada peso: EMV por seguidor por categoría, activación y lo que se pierde con quien no publica.'],
];
$('repCards').innerHTML = REPS.map(([k,t,d]) => `<div class="repcard">
  <h4>${esc(t)}</h4><p>${esc(d)}</p>
  ${k === 'cli' ? `<select id="repSel" style="margin-bottom:8px">${
      M.campanas.filter(c => c.tipo === 'campana' && c.piezas)
        .map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')
      || '<option value="">sin campañas con resultados</option>'}</select>` : ''}
  <button class="pbtn" data-rep="${k}">Generar</button></div>`).join('');

const docHead = (t, sub) => `<h2>${esc(t)}</h2><div class="sub">${esc(sub)}</div>`;
const docBtns = () => `<div style="display:flex;gap:8px;margin-top:26px;flex-wrap:wrap">
  <button class="pbtn sec" data-accion="imprimir">Imprimir / PDF</button></div>`;
const tabla = (cols, filas) => `<div style="overflow-x:auto"><table class="htab">
  <thead><tr>${cols.map(c => `<th${c[1]?' class="r"':''}>${esc(c[0])}</th>`).join('')}</tr></thead>
  <tbody>${filas.map(f => `<tr>${f.map((v,i) => `<td${cols[i][1]?' class="r"':''}>${v}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>`;

const repCampana = id => {
  const c = M.campanas.find(x => x.id === id) || M.campanas.find(x => x.tipo==='campana' && x.piezas);
  if (!c) { $('repSalida').innerHTML = '<div class="doc"><p>No hay campañas con resultados cargados.</p></div>'; return; }
  const gente = P.filter(p => (p.hist||[]).some(h => h.c === c.nombre));
  const conH = gente.map(p => ({p, h: p.hist.find(h => h.c === c.nombre)}));
  const pub = conH.filter(x => x.h.act);
  const topEmv = [...pub].sort((a,b) => (b.h.emv||0)-(a.h.emv||0)).slice(0,5);
  // Las piezas son de ESTA campaña: solo de quienes participaron y, si la campaña declara
  // periodo, publicadas dentro de él (inclusive). Las piezas no traen el nombre de la campaña.
  const enPeriodo = t => { const f = (t.fecha||'').slice(0,10);
    return (!c.desde || f >= c.desde) && (!c.hasta || f <= c.hasta); };
  const posts = gente.flatMap(p => (p.top_posts||[]).map(t => ({...t, u:p.u})))
    .filter(enPeriodo)
    .sort((a,b) => (b.emv_clp||0)-(a.emv_clp||0)).slice(0,5);
  const cpm = c.impresiones ? c.emv/c.impresiones*1000 : null;
  $('repSalida').innerHTML = `<div class="doc">
    ${docHead(c.nombre, `${c.cliente || 'Sin cliente'} · tracking ${c.desde||'—'} al ${c.hasta||'—'} · ${c.redes||''}`)}
    <div class="cifras3">
      <div class="cf"><b>${nf(c.influencers)}</b><span>creadores invitados</span></div>
      <div class="cf"><b>${nf(c.activos)}</b><span>publicaron</span></div>
      <div class="cf"><b>${p0((c.activos||0)/(c.perfiles||1))}</b>
        <span>activación · ${nf(c.activos)} de ${nf(c.perfiles)} perfiles</span></div>
      <div class="cf"><b>${nf(c.piezas)}</b><span>piezas</span></div>
      <div class="cf"><b>${nf(c.impresiones)}</b><span>impresiones</span></div>
      <div class="cf"><b>${clp(c.emv)}</b><span>EMV</span></div>
    </div>
    <h3>Qué pasó</h3>
    <p>De <b>${nf(c.perfiles)}</b> perfiles invitados (<b>${nf(c.influencers)}</b> creadores)
      publicaron <b>${nf(c.activos)}</b>
      (${p0((c.activos||0)/(c.perfiles||1))}), con <b>${nf(c.piezas)}</b> piezas que sumaron
      <b>${nf(c.impresiones)}</b> impresiones y <b>${clp(c.emv)}</b> de EMV.
      ${cpm ? `Eso deja el EMV en <b>${clp(cpm)}</b> por mil impresiones.` : ''}</p>
    <p>Los <b>${nf((c.perfiles||0)-(c.activos||0))}</b> perfiles que no publicaron son el costo
      invisible de la campaña: recibieron la invitación y, si hubo envío, el producto.</p>
    <h3>Top 5 por EMV</h3>
    ${tabla([['Creador'],['Red'],['Seguidores',1],['Piezas',1],['Impresiones',1],['EMV',1]],
      topEmv.map(x => [`<b>${esc(x.p.u)}</b>`, x.p.cuentas.map(cc=>logo(cc.red)).join(' '),
        nf(x.p.seg), nf(x.h.pub), nf(x.h.imp), clp(x.h.emv)]))}
    <h3>Mejores piezas</h3>
    ${tabla([['Creador'],['Tipo'],['Fecha'],['Impresiones',1],['ER',1],['EMV',1]],
      posts.map(t => [esc(t.u), esc(t.tipo||''), esc((t.fecha||'').slice(0,10)),
        nf(t.impresiones), pf(t.er), clp(t.emv_clp)]))}
    <h3>Cómo se leen estas cifras</h3>
    <p>Las impresiones son idénticas a las views en el 100% de las piezas medidas: no son dos
      métricas distintas. El alcance es acumulado, no personas únicas — quien vio dos piezas cuenta
      dos veces. El EMV se calcula a <b>${clp(CFG.emv_imp)}</b> por impresión.</p>
    ${docBtns()}</div>`;
};

const repCartera = () => {
  const T = homeTot();
  const porTramo = [...TRAMO_ORDEN].reverse().map(k => [k, P.filter(p => p.tramo === k)]);
  const sinFicha = P.filter(p => !p.ficha_envio).length;
  const sinEmail = P.filter(p => !p.tiene_email).length;
  $('repSalida').innerHTML = `<div class="doc">
    ${docHead('Estado de la cartera', `${nf(M.n_personas)} creadores · ${nf(M.n_cuentas)} cuentas · última carga ${M.generado}`)}
    <div class="cifras3">
      <div class="cf"><b>${nf(M.n_personas)}</b><span>creadores</span></div>
      <div class="cf"><b>${nf(M.n_cuentas)}</b><span>cuentas</span></div>
      <div class="cf"><b>${nf(T.act)}</b><span>ya trabajaron con nosotros</span></div>
      <div class="cf"><b>${nf(T.conFicha)}</b><span>fichas de envío listas</span></div>
    </div>
    <h3>Por categoría</h3>
    ${tabla([['Categoría'],['Creadores',1],['Seguidores sumados',1],['ER mediano',1],['Ya activados',1]],
      porTramo.filter(x => x[1].length).map(([k,g]) => {
        const ers = g.filter(p => p.erOk).map(p => p.er);
        return [esc(TRAMO_LBL[k]), nf(g.length), nf(g.reduce((a,p)=>a+(p.seg||0),0)),
          ers.length ? pf(mediana(ers)) : '—',
          nf(g.filter(p => p.activado).length)];
      }))}
    <h3>Por red</h3>
    ${tabla([['Red'],['Cuentas',1],['Seguidores',1]],
      Object.keys(RED).map(r => [r, P.filter(p => p.redes.includes(r)).length,
        P.reduce((a,p) => a + p.cuentas.filter(c => c.red === r)
          .reduce((b,c) => b + (c.seg||0)*segFactor(p), 0), 0)])
        .filter(x => x[1]).map(x => [logo(x[0])+' '+esc(RED[x[0]]), nf(x[1]), nf(x[2])]))}
    <h3>Huecos de la base</h3>
    <p><b>${nf(sinFicha)}</b> creadores sin ficha de envío completa (falta RUT o dirección) y
      <b>${nf(sinEmail)}</b> sin email. Cada uno de esos es una conversación de WhatsApp que el
      agente tiene que tener antes de poder despachar.</p>
    <p>Fuentes cargadas: ${M.fuentes.map(f => esc(f.archivo)).join(' · ')}.</p>
    ${docBtns()}</div>`;
};

const repCostos = () => {
  const E = (M.eficiencia||[]).slice().sort((a,b) =>
    (b.emv/(b.seguidores||1)) - (a.emv/(a.seguidores||1)));
  const ER = M.eficiencia_red || [];
  const noPub = M.sin_publicar || 0;
  const perdida = noPub * (CFG.costo_producto || 0);
  const totEmv = E.reduce((a,x)=>a+(x.emv||0),0);
  const totCosto = E.reduce((a,x)=>a+(x.invitados||0),0) * (CFG.costo_creador||0);
  // Si la categoría de abajo no generó EMV, la razón entre las dos se va al infinito y no hay
  // comparación que mostrar: mismo criterio que el Home.
  const razon = E.length >= 2
    ? (E[0].emv/(E[0].seguidores||1)) / (E[E.length-1].emv/(E[E.length-1].seguidores||1))
    : null;
  $('repSalida').innerHTML = `<div class="doc">
    ${docHead('Costos y eficiencia', `Medido sobre las campañas cargadas · costos según la configuración actual`)}
    ${!CFG.costo_creador && !CFG.costo_producto ? `<p style="background:var(--warn-bg);
      color:var(--warn);padding:11px 13px;border-radius:9px;font-size:12.5px">
      <b>Los costos están en cero.</b> Ponlos en Configuración de valores (costo por creador y costo
      del producto enviado) y este reporte pasa de hablar de EMV a hablar de plata. Lo de abajo ya es
      real: sale de las campañas cargadas.</p>` : ''}
    <h3>Dónde rinde mejor cada seguidor</h3>
    ${tabla([['Categoría'],['Invitados',1],['Publicaron',1],['Activación',1],['Impresiones',1],['EMV',1],['EMV por seguidor',1]],
      E.map(x => [esc(TRAMO_LBL[x.tramo]||x.tramo), nf(x.invitados), nf(x.publicaron),
        p0(x.publicaron/x.invitados), nf(x.impresiones), clp(x.emv),
        '<b>$'+(x.emv/(x.seguidores||1)).toLocaleString('es-CL',{maximumFractionDigits:2})+'</b>']))}
    ${Number.isFinite(razon) && razon > 0 ? `<p><b>El hallazgo.</b> ${esc(TRAMO_LBL[E[0].tramo]||E[0].tramo)} genera
      <b>$${(E[0].emv/(E[0].seguidores||1)).toLocaleString('es-CL',{maximumFractionDigits:2})}</b>
      de EMV por seguidor, contra
      <b>$${(E[E.length-1].emv/(E[E.length-1].seguidores||1)).toLocaleString('es-CL',{maximumFractionDigits:2})}</b>
      de ${esc(TRAMO_LBL[E[E.length-1].tramo]||E[E.length-1].tramo)}:
      <b>${razon.toLocaleString('es-CL',{maximumFractionDigits:1})}×</b> más.
      Por cada peso de audiencia pagada, conviene la categoría de arriba.</p>` : ''}
    <h3>Por red</h3>
    ${tabla([['Red'],['Piezas',1],['Impresiones',1],['EMV',1],['EMV por pieza',1],['Alcance por seguidor',1]],
      ER.map(x => [logo(x.red)+' '+esc(RED[x.red]||x.red), nf(x.piezas), nf(x.impresiones),
        clp(x.emv), clp(x.emv/(x.piezas||1)),
        pf(x.impresiones/(x.seguidores||1),0)]))}
    <h3>El costo invisible</h3>
    <p><b>${nf(noPub)}</b> perfiles invitados no publicaron nunca. Si a cada uno se le mandó
      producto, eso es
      ${CFG.costo_producto ? `<b>${clp(perdida)}</b> que salieron y no volvieron`
        : 'plata que salió y no volvió — pon el costo del producto en Configuración para verlo en pesos'}.
      Subir la activación del ${p0(CFG.activacion)} al ${p0(Math.min(0.95,CFG.activacion+0.15))}
      ${CFG.costo_producto ? `recuperaría alrededor de <b>${clp(perdida*0.29)}</b>` : 'es la palanca más barata que hay'}:
      no requiere pagar más, requiere elegir mejor y hacer mejor seguimiento.</p>
    ${totCosto ? `<h3>Retorno</h3>
      <p>Con ${clp(CFG.costo_creador)} por creador, la inversión fue <b>${clp(totCosto)}</b> y el EMV
      generado <b>${clp(totEmv)}</b>: <b>${(totEmv/totCosto).toLocaleString('es-CL',{maximumFractionDigits:2})}x</b>.
      El EMV no es facturación — es el equivalente publicitario de lo que se publicó.</p>` : ''}
    <h3>Advertencia de método</h3>
    <p>Todo esto sale de <b>${B.n_posts} piezas</b> de una campaña. Sirve para ordenar decisiones,
      no para prometer resultados. La vista de Estadística interna muestra qué tan ancha es la
      incertidumbre de cada número.</p>
    ${docBtns()}</div>`;
};
$('repCards').querySelectorAll('[data-rep]').forEach(b => b.onclick = async () => {
  await cargar([['Armando el reporte','con lo que hay en la base'],
                ['Cruzando campañas y creadores','']], () => {
    if (b.dataset.rep === 'cli') repCampana(($('repSel')||{}).value);
    if (b.dataset.rep === 'car') repCartera();
    if (b.dataset.rep === 'cos') repCostos();
  });
  $('repSalida').scrollIntoView({behavior:'smooth', block:'start'});
});

/* ================= FÓRMULAS EDITABLES ================= */
// Las fórmulas se guardan como texto y se evalúan con un intérprete propio (evaluar, en
// calculo/formulas.js) que no compila código: solo números, paréntesis, operadores, las variables
// declaradas y unas pocas funciones. Cualquier otra cosa se rechaza antes de calcular.
const FORM_DEF = {
  impresiones: {lbl:'Impresiones esperadas de una cuenta',
    expr:FORMULAS.impresiones,
    vars:{seguidores:'los seguidores de esa cuenta', alcance:'el alcance por pieza de su red',
          piezas:'piezas comprometidas'},
    ej:{seguidores:50000, alcance:0.23, piezas:1}, fmt:nf, un:'impresiones'},
  emv: {lbl:'EMV bruto',
    expr:FORMULAS.emv,
    vars:{impresiones:'las impresiones calculadas arriba', emv_imp:'EMV por impresión (config)'},
    ej:{impresiones:11500, emv_imp:48.4867}, fmt:clp, un:'CLP'},
  emv_esperado: {lbl:'EMV esperado',
    expr:FORMULAS.emv_esperado,
    vars:{emv:'el EMV bruto', activacion:'tasa de activación (config)'},
    ej:{emv:557597, activacion:0.5185}, fmt:clp, un:'CLP'},
  costo_total: {lbl:'Costo total de la campaña',
    expr:FORMULAS.costo_total,
    vars:{costo_creador:'costo por creador (config)', costo_producto:'costo del producto (config)',
          creadores:'cuántos creadores se invitan'},
    ej:{costo_creador:80000, costo_producto:15000, creadores:10}, fmt:clp, un:'CLP'},
  roi: {lbl:'Retorno en EMV',
    expr:FORMULAS.roi,
    vars:{emv_esperado:'el EMV esperado', costo_total:'el costo total'},
    ej:{emv_esperado:2891832, costo_total:950000},
    fmt:v => v.toLocaleString('es-CL',{maximumFractionDigits:2})+'x', un:'veces'},
  cpm: {lbl:'Costo por mil impresiones',
    expr:FORMULAS.cpm,
    vars:{costo_total:'el costo total', impresiones:'las impresiones esperadas'},
    ej:{costo_total:950000, impresiones:115000}, fmt:clp, un:'CLP'},
};
const formLeer = () => store.get('radar_form', {});
let FORM = {};
Object.keys(FORM_DEF).forEach(k => FORM[k] = (formLeer()[k] ?? FORM_DEF[k].expr));
const formGuardar = () => { store.set('radar_form', FORM); };

const formEval = (k, vals) => evaluar(FORM[k] ?? FORM_DEF[k].expr, vals);
// evalúa con tolerancia: si la fórmula está mal, usa la original y avisa en consola
const formCalc = (k, vals) => {
  try { return formEval(k, vals); }
  catch(e) { const g = FORM[k]; FORM[k] = FORM_DEF[k].expr;
    try { return formEval(k, vals); } finally { FORM[k] = g; } }
};

/* ================= CONFIGURACIÓN ================= */
const pintarCfg = () => {
  $('cfgSalida').innerHTML = `<div class="cfgrid">
    ${Object.keys(CFG_DEF).map(k => {
      const [lbl, un, de] = CFG_META[k];
      const pct = CFG_PCT.has(k);
      const val = pct ? (CFG[k]*100).toLocaleString('es-CL',{maximumFractionDigits:2})
                      : (CFG[k] ?? 0).toLocaleString('es-CL',{maximumFractionDigits:4});
      const cambiado = Math.abs((CFG[k]??0) - (CFG_DEF[k]??0)) > 1e-9;
      return `<div class="cfitem ${cambiado?'cambiado':''}">
        <label for="cfg_${k}">${esc(lbl)}</label>
        <div class="de">${esc(de)}</div>
        <div class="fila">
          <input id="cfg_${k}" data-cfg="${k}" value="${esc(val)}" inputmode="decimal">
          <span class="un">${pct ? '%' : esc(un)}</span>
        </div>
        <div class="orig">Valor de referencia: <b>${pct
          ? (CFG_DEF[k]*100).toLocaleString('es-CL',{maximumFractionDigits:2})+'%'
          : esc(String(CFG_DEF[k]))}</b>${cambiado ? ' · <b>modificado</b>' : ''}</div>
      </div>`;
    }).join('')}
  </div>
  <div style="display:flex;gap:8px;margin-top:20px;flex-wrap:wrap">
    <button class="pbtn" id="cfgSave">Guardar y aplicar</button>
    <button class="pbtn sec" id="cfgReset">Volver a los valores medidos</button>
  </div>

  <div class="titfila" style="padding:38px 0 14px">
    <div><h2 style="font-family:'Barlow Condensed',sans-serif;font-weight:700;font-size:26px;
      margin:0;text-transform:uppercase;letter-spacing:.02em">Fórmulas</h2>
      <p class="tit2">Acá se edita <b>cómo</b> se calcula, no solo con qué números. Escribe la
        fórmula con los nombres de variable que aparecen bajo cada campo.</p></div>
  </div>
  <div class="cfgrid">
    ${Object.entries(FORM_DEF).map(([k,F]) => {
      const expr = FORM[k];
      const cambiada = expr !== F.expr;
      let prev = '', err = '';
      try { prev = F.fmt(formEval(k, F.ej)); }
      catch(e) { err = e.message; }
      return `<div class="cfitem ${cambiada?'cambiado':''} ${err?'malo':''}">
        <label for="f_${k}">${esc(F.lbl)}</label>
        <div class="de">Variables: ${Object.entries(F.vars).map(([v,d]) =>
          `<code class="vchip" title="${esc(d)}">${v}</code>`).join(' ')}</div>
        <div class="fila"><input id="f_${k}" data-form="${k}" value="${esc(expr)}"
          spellcheck="false"></div>
        <div class="orig">${err
          ? `<span class="ferr">✕ ${esc(err)}</span>`
          : `Con el ejemplo ${Object.entries(F.ej).map(([v,n]) =>
              `${v}=${typeof n === 'number' ? n.toLocaleString('es-CL',{maximumFractionDigits:4}) : n}`).join(', ')}
             → <b>${esc(prev)}</b> ${esc(F.un)}`}
          ${cambiada ? ` · <b>modificada</b> (original: <code>${esc(F.expr)}</code>)` : ''}</div>
      </div>`;
    }).join('')}
  </div>
  <div style="display:flex;gap:8px;margin-top:20px;flex-wrap:wrap">
    <button class="pbtn" id="formSave">Guardar fórmulas</button>
    <button class="pbtn sec" id="formReset">Volver a las fórmulas originales</button>
  </div>
  <p class="nota" style="margin:16px 0 0;max-width:70ch">
    <b>Qué se puede escribir.</b> Números, las variables listadas, los operadores
    <code>+ - * / ( )</code> y las funciones <code>min max abs sqrt pow log round floor ceil</code>.
    Cualquier otra cosa se rechaza antes de calcular — no se ejecuta código arbitrario.
    <br><b>Si una fórmula queda mal escrita</b>, el campo se marca en rojo y el sistema sigue usando
    la original hasta que la corrijas. Nunca deja de calcular.</p>`;
  $('cfgSalida').querySelectorAll('[data-form]').forEach(el => {
    el.addEventListener('input', () => { FORM[el.dataset.form] = el.value; });
  });
  $('formSave').onclick = async () => {
    $('cfgSalida').querySelectorAll('[data-form]').forEach(el => FORM[el.dataset.form] = el.value);
    await cargar([['Guardando las fórmulas','se aplican a proyecciones y reportes'],
                  ['Verificando que calculen','']], () => { formGuardar(); pintarCfg(); });
  };
  $('formReset').onclick = () => {
    Object.keys(FORM_DEF).forEach(k => FORM[k] = FORM_DEF[k].expr);
    formGuardar(); sfx('click'); pintarCfg();
  };
  $('cfgSave').onclick = async () => {
    $('cfgSalida').querySelectorAll('[data-cfg]').forEach(el => {
      const k = el.dataset.cfg;
      let v = numCL(el.value);
      if (!isFinite(v)) return;
      v = CFG_PCT.has(k) ? v/100 : v;
      if (!cfgEnRango(k, v)) return;            // un valor absurdo no se guarda
      CFG[k] = v;
    });
    await cargar([['Aplicando los valores nuevos','proyecciones, reportes y estadística'],
                  ['Recalculando','']], () => {
      cfgGuardar(); recalcER(); invalidarCachesER();
      pintarCfg(); render(); pintarHome();
    });
  };
  $('cfgReset').onclick = () => { cfgRestablecer(); cfgGuardar(); recalcER();
    invalidarCachesER(); pintarCfg(); render(); pintarHome(); };
};
$('pieCfg').innerHTML = `<b>Qué es "valor de referencia".</b> Es el número que sale medido de las
  campañas cargadas — no una suposición. Si lo cambias, el campo queda marcado en amarillo para que
  se sepa que ahí hay una decisión humana y no un dato.
  <br><b>Se guarda en este navegador.</b> No viaja al archivo ni a la base: cada persona del equipo
  puede tener sus propios supuestos sin pisarle los del resto. Si quieren un valor común para todos,
  se fija en <code>datos_web.py</code> y queda en el archivo.
  <br><b>Los porcentajes se escriben como número:</b> 49 para 49%.
  <br><b>El sonido</b> se prende con el altavoz de la barra de arriba. Está sintetizado en el
  navegador — no hay archivos de audio — y también se recuerda acá.`;
$('pieRep').innerHTML = `<b>De dónde sale cada reporte.</b> El de campaña lee la campaña cargada en
  la base. El de cartera lee el estado actual de los ${nf(M.n_personas)} creadores. El de costos usa
  las constantes de Configuración de valores.
  <br><b>Se imprimen a PDF</b> con el botón de abajo de cada reporte: el navegador guarda solo el
  documento, sin el menú ni los formularios.`;
$('pieCamps').innerHTML = `<b>Estado.</b> Una campaña está <b>activa</b> si su periodo de tracking
  todavía no terminó, y <b>finalizada</b> si ya pasó. Los <b>pools</b> son exports sin publicaciones:
  listas de candidatos, no campañas ejecutadas.
  <br>Clic en una campaña finalizada con resultados abre su reporte.`;

/* ================= USO, AUDITORÍA, DESPACHO Y SCOUTING ================= */
// USO y usoGuardar están en estado.js: acá se cuentan la sesión y el tiempo de uso.
USO.sesiones = (USO.sesiones || 0) + 1;
USO.ultima = hoyISO();
// Solo cuenta si la pestaña está a la vista: una dejada abierta de fondo no es tiempo de uso.
const sumarTiempoDeUso = () => {
  if (document.visibilityState !== 'visible') return;
  USO.seg = (USO.seg || 0) + 30; usoGuardar();
};
setInterval(sumarTiempoDeUso, 30000);
usoGuardar();

const bar = (lbl, v, tot, flojo) => `<div class="barfila">
  <span>${esc(lbl)}</span>
  <span class="via"><i class="${flojo ? 'flojo' : ''}" style="--w:${Math.min(100, tot ? v/tot*100 : 0)}%"></i></span>
  <span class="n">${nf(v)} · ${tot ? Math.round(v/tot*100) : 0}%</span></div>`;

/* ---------------- despacho ---------------- */
const DESP = M.despachos || {filas: [], n: 0};
const pintarDesp = () => {
  const D = DESP;
  $('despKpis').innerHTML = [
    [nf(D.n), 'envíos cargados', ''],
    [nf(D.bultos), 'bultos', ''],
    [nf(D.cruzados), 'cruzados con la base', D.n ? Math.round(D.cruzados/D.n*100)+'% del total' : ''],
    [nf((D.por_comuna||[]).length), 'comunas distintas', (D.por_comuna||[])[0] ? 'la que más: '+D.por_comuna[0][0] : ''],
  ].map(([v,l,s2],i) => `<div class="kpi" style="--i:${i}"><b>${v}</b><span>${esc(l)}</span>
      ${s2 ? `<em>${esc(s2)}</em>` : ''}</div>`).join('');

  const maxC = Math.max(...(D.por_comuna||[]).map(x=>x[1]), 1);
  const maxP = Math.max(...(D.por_producto||[]).map(x=>x[1]), 1);
  $('despCols').innerHTML = `
    <div class="hcard"><h4>A qué comunas despachamos</h4>
      <div class="de">Concentración logística: dónde vive la gente a la que le mandamos producto</div>
      ${(D.por_comuna||[]).map(([c,n2]) => bar(c, n2, maxC)).join('')}</div>
    <div class="hcard"><h4>Qué producto sale</h4>
      <div class="de">Tal como viene escrito en la planilla del courier</div>
      ${(D.por_producto||[]).map(([c,n2]) => bar(c.length>34 ? c.slice(0,33)+'…' : c, n2, maxP)).join('')}</div>`;

  const hojas = [...new Set(D.filas.map(f => f.hoja))];
  const comunas = [...new Set(D.filas.map(f => f.comuna).filter(Boolean))].sort();
  if (!$('despHoja').dataset.listo) {
    $('despHoja').innerHTML = '<option value="">Todas</option>' +
      hojas.map(h => `<option>${esc(h)}</option>`).join('');
    $('despComuna').innerHTML = '<option value="">Todas</option>' +
      comunas.map(h => `<option>${esc(h)}</option>`).join('');
    $('despHoja').dataset.listo = '1';
    ['despQ','despHoja','despComuna'].forEach(id => $(id).addEventListener('input', despTabla));
  }
  $('despDe').innerHTML = `${nf(D.n)} filas de ${ (D.archivos||[]).length } planillas ·
    <b>${nf(D.cruzados)}</b> personas reconocidas en la base
    ${D.rut_malos ? `· <b>${D.rut_malos}</b> con RUT que no valida` : ''}`;
  despTabla();
  $('pieDesp').innerHTML = `<b>De dónde sale esto.</b> Son las planillas de despacho que la
    agencia le entrega al courier: ${(D.archivos||[]).map(esc).join(' · ')}.
    <br>El cruce con la base se hace por <b>RUT</b> y, si no hay, por nombre exacto. Por eso
    ${nf(D.n - D.cruzados)} filas todavía figuran como personas sueltas: o no tienen RUT en la
    planilla, o su nombre está escrito distinto que en la base.
    <br><b>Lo que falta para que esto sea seguimiento de verdad:</b> el estado del envío, la fecha
    de entrega y el número de seguimiento del courier. Con eso la plataforma puede cerrar el
    círculo y avisar quién recibió producto y no publicó.`;
};
const despTabla = () => {
  const q = sinAc($('despQ').value.trim()), h = $('despHoja').value, c = $('despComuna').value;
  const r = DESP.filas.filter(f =>
    (!h || f.hoja === h) && (!c || f.comuna === c) &&
    (!q || sinAc([f.nombre, f.comuna, f.producto, f.lote].join(' ')).includes(q)));
  $('despBody').innerHTML = r.slice(0, 120).map((f,i) => `<tr style="--i:${Math.min(i,12)}">
    <td><b>${esc(f.nombre||'—')}</b>${f.lote ? `<br><span style="color:var(--ink3);font-size:11.5px">${esc(f.lote)}</span>`:''}</td>
    <td>${esc(f.comuna||'—')}</td>
    <td style="font-size:12px;color:var(--ink2)">${esc(f.producto||'—')}</td>
    <td class="r">${nf(f.bultos)}</td>
    <td style="font-size:12px;color:var(--ink3)">${esc(f.hoja||'')}</td>
    <td>${f.metaid || f.handle
      ? `<span class="e g">${esc(f.handle || 'sí')}</span>`
      : '<span class="e">no reconocida</span>'}</td></tr>`).join('');
  $('despDe').dataset.n = r.length;
  const cab = $('despDe');
  // El encabezado se reemplaza mientras hay filtro, así que la primera vez se guarda el texto
  // de pintarDesp para poder devolverlo cuando el filtro se limpia.
  if (cab) {
    if (cab.dataset.orig === undefined) cab.dataset.orig = cab.innerHTML;
    cab.innerHTML = (q || h || c)
      ? `${nf(r.length)} filas con este filtro
         ${r.length > 120 ? '· mostrando las primeras 120' : ''}`
      : cab.dataset.orig;
  }
};

/* ---------------- auditoría ---------------- */
const EQUIPO_DEF = [
  {n:'Dirección', rol:'Dueño de la cuenta', acceso:'Total'},
  {n:'Equipo de campañas', rol:'Arma campañas y reportes', acceso:'Total menos ajustes'},
  {n:'Scouting', rol:'Carga y completa fichas', acceso:'Creadores y despacho'},
];
const equipoLeer = () => store.get('radar_equipo', EQUIPO_DEF) || EQUIPO_DEF;
let EQUIPO = equipoLeer();
const pintarAudit = () => {
  const conFicha = P.filter(p => p.ficha_envio).length;
  const conTel = P.filter(p => p.contacto?.telefono).length;
  const conMet = M.n_medidos || 0;
  const act = P.filter(p => p.activado).length;
  $('audKpis').innerHTML = [
    [nf(P.length), 'creadores en la base', `${nf(conMet)} con métricas medidas`],
    [nf(conFicha), 'listos para despachar', `${Math.round(conFicha/P.length*100)}% de la base`],
    [nf(EQUIPO.length), 'perfiles con acceso', 'definidos a mano'],
    [nf(USO.sesiones), 'sesiones en este equipo', `desde ${esc(USO.desde)}`],
  ].map(([v,l,s2],i) => `<div class="kpi" style="--i:${i}"><b>${v}</b><span>${esc(l)}</span>
      ${s2 ? `<em>${esc(s2)}</em>` : ''}</div>`).join('');

  $('audCols').innerHTML = `
    <div class="hcard"><h4>Quién tiene acceso</h4>
      <div class="de">Hasta que haya login por persona, esta lista se mantiene a mano</div>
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

  const T = P.length || 1;
  $('audSalud').innerHTML =
    bar('Con métricas medidas', conMet, T, conMet/T < .3) +
    bar('Con teléfono', conTel, T, conTel/T < .3) +
    bar('Con RUT', P.filter(p => p.contacto?.rut).length, T, true) +
    bar('Con dirección', P.filter(p => p.contacto?.direccion).length, T, true) +
    bar('Ficha de envío completa', conFicha, T, conFicha/T < .3) +
    bar('Ya trabajó con nosotros', act, T) +
    bar('Con nicho declarado', P.filter(p => p.contacto?.nicho).length, T) +
    `<p class="nota" style="margin:14px 0 0"><b>Lo que hay que atacar.</b> La base tiene
     ${nf(P.length)} creadores pero solo <b>${nf(conFicha)}</b> se pueden despachar hoy. Completar
     RUT, teléfono y dirección de los que ya trabajaron con nosotros es el trabajo con mejor
     retorno: son gente que ya dijo que sí.</p>`;

  const mins = Math.round((USO.seg||0)/60);
  const vistas = Object.entries(USO.vistas||{}).sort((a,b)=>b[1]-a[1]);
  const maxV = Math.max(...vistas.map(x=>x[1]), 1);
  $('audUso').innerHTML = `
    <div class="cifras3" style="margin-bottom:14px">
      <div class="cf"><b>${nf(USO.sesiones)}</b><span>sesiones</span></div>
      <div class="cf"><b>${mins < 60 ? mins+' min' : (mins/60).toFixed(1)+' h'}</b><span>tiempo de uso</span></div>
      <div class="cf"><b>${nf(USO.fichas)}</b><span>plantillas abiertas</span></div>
      <div class="cf"><b>${nf(USO.busquedas)}</b><span>búsquedas</span></div>
      <div class="cf"><b>${nf(USO.duelos)}</b><span>duelos comparados</span></div>
      <div class="cf"><b>${nf(USO.campanas)}</b><span>campañas creadas</span></div>
      <div class="cf"><b>${nf(USO.altas)}</b><span>creadores agregados a mano</span></div>
    </div>
    ${vistas.length ? vistas.map(([k,n2]) => bar(VISTA_LBL[k] || k, n2, maxV)).join('')
      : '<p class="nota">Todavía no hay navegación registrada en esta sesión.</p>'}`;
  $('pieAudit').innerHTML = `<b>Para qué sirve esta zona.</b> Dos cosas distintas: medir la
    <b>salud de la base</b> —qué está completo y qué falta, que es trabajo de equipo— y medir el
    <b>uso de la plataforma</b> —si la herramienta se usa o se abandonó.
    <br>El uso se registra en este navegador. No hay login todavía, así que no distingue personas:
    cuando lo haya, cada quien tendrá su propio registro y esta tabla se llena sola.`;
  $('eqAdd').onclick = () => {
    const n = $('eqN').value.trim(); if (!n) return;
    EQUIPO = [...EQUIPO, {n, rol: $('eqR').value.trim() || '—', acceso: $('eqA').value.trim() || 'Total'}];
    store.set('radar_equipo', EQUIPO);
    sfx('mas'); pintarAudit();
  };
};
const VISTA_LBL = {home:'Home', busca:'Creadores', camps:'Campañas', camp:'Armar campaña',
  aud:'Audiencia', rep:'Reportes', est:'Estadística', cfg:'Ajustes', scout:'Scouting',
  desp:'Despacho', audit:'Auditoría'};
// Las etiquetas de personalidad de la ficha van por data-accion (vistas/alta-editor.js).
document.body.addEventListener('click', e => {
  const b = e.target.closest('[data-quitaeq]');
  if (!b) return;
  EQUIPO = EQUIPO.filter((_,i) => i !== +b.dataset.quitaeq);
  store.set('radar_equipo', EQUIPO);
  sfx('menos'); pintarAudit();
});

/* Las poses de Kal.AI (KAL) viven en src/ui/kal.js. */

/* ---------- los números grandes suben en vez de aparecer ---------- */
// Medio segundo, una sola vez por render. Solo si el valor es numérico y no hay reduced-motion.
const CUENTA_RE = /^([^\d-]*)(-?[\d.,]+)([^\d]*)$/;
const animarNumeros = cont => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  cont.querySelectorAll('.kpi b, .cf b, .st b').forEach(el => {
    const m = CUENTA_RE.exec(el.textContent.trim());
    if (!m) return;
    const crudo = m[2].replace(/\./g,'').replace(',','.');
    const fin = parseFloat(crudo);
    if (!isFinite(fin) || Math.abs(fin) < 2) return;
    const dec = (m[2].split(',')[1] || '').length;
    const t0 = performance.now(), dur = 480;
    const paso = t => {
      const k = Math.min(1, (t - t0)/dur);
      const e = 1 - Math.pow(1 - k, 3);
      el.textContent = m[1] + (fin*e).toLocaleString('es-CL',
        {minimumFractionDigits:dec, maximumFractionDigits:dec}) + m[3];
      if (k < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  });
};

/* ================= GLOSARIO DE MÉTRICAS ================= */
// Una entrada por número que la plataforma muestra: qué es, cómo se calcula, de dónde sale el
// dato y qué cuidado hay que tener. Si alguien discute una cifra, se abre acá y se termina.
const GLOSARIO = [
  {n:'Seguidores totales', g:'tamaño',
   f:'Suma de los seguidores de <b>todas</b> las cuentas de la persona.',
   d:'De la medición de cada cuenta, o de la columna Followers de la planilla.',
   ojo:'No es alcance. Es cuánta gente lo sigue, no cuánta ve una publicación.'},
  {n:'Categoría', g:'tamaño',
   f:'Se decide por los seguidores totales: <b>Nano</b> hasta 10 mil · <b>Micro</b> 10 mil a 100 mil · <b>Macro</b> 100 mil a 1 millón · <b>Celebrity</b> sobre 1 millón.',
   d:'Los cortes son los de la agencia, verificados contra la planilla maestra.',
   ojo:'Una persona con dos cuentas puede subir de categoría por la suma, aunque ninguna cuenta sola llegue.'},
  {n:'Engagement rate medido', g:'rendimiento',
   f:'<code>(likes + comentarios) ÷ alcance</code> de cada publicación, promediado y ponderado por seguidores cuando hay varias cuentas.',
   d:'De las publicaciones que estuvieron bajo seguimiento nuestro.',
   ojo:'Es un <i>blended rate</i>: cuando una pieza se viraliza el alcance supera a los seguidores y el número se dispara. Sobre {TOPE} se marca y no encabeza rankings.'},
  {n:'Engagement declarado', g:'rendimiento',
   f:'Se toma tal cual viene en la columna Engagement de la planilla de scouting.',
   d:'Lo declara quien armó la lista, no lo medimos nosotros.',
   ojo:'No entra en ninguna estadística. Hay valores imposibles en la fuente, así que se lee como referencia y nada más.'},
  {n:'Likes y comentarios promedio', g:'rendimiento',
   f:'Promedio por publicación de la cuenta, ponderado por seguidores si hay varias.',
   d:'De la medición de cada cuenta.',
   ojo:'En la plantilla también aparecen por cada mil seguidores, que es la forma justa de comparar tamaños distintos.'},
  {n:'Audiencia femenina y Chile', g:'audiencia',
   f:'Porcentaje de la audiencia, ponderado por seguidores entre las cuentas de la persona.',
   d:'De la composición de audiencia medida.',
   ojo:'Solo existe para los perfiles medidos. Los de scouting van en blanco.'},
  {n:'Alcance esperado por pieza', g:'proyección',
   f:'<code>seguidores de cada red × alcance por pieza de esa red</code>, sumado.',
   d:'El alcance por pieza sale de nuestras campañas: {IG} de los seguidores en Instagram y {TT} en TikTok.',
   ojo:'Es una expectativa, no una promesa. Se puede cambiar arriba y todo se recalcula.'},
  {n:'EMV', g:'plata',
   f:'<code>impresiones × {EMVIMP}</code>.',
   d:'Ese valor por impresión salió constante en las {NP} piezas que tenemos medidas.',
   ojo:'EMV es valor equivalente en publicidad, no plata que entra a la caja. Sirve para comparar, no para facturar.'},
  {n:'EMV por seguidor', g:'plata',
   f:'<code>EMV generado ÷ seguidores de quienes participaron</code>, por categoría.',
   d:'De las campañas cargadas.',
   ojo:'Responde "cuánto rinde cada seguidor que contrato". Por eso un nano le gana a un celebrity aunque genere menos EMV total.'},
  {n:'Impresiones por seguidor', g:'proyección',
   f:'<code>impresiones de la pieza ÷ seguidores de la cuenta</code>.',
   d:'Una fila por publicación medida.',
   ojo:'Es la variable con la que se arma la campana: es lo único incierto, porque el EMV por impresión es constante.'},
  {n:'Tasa de activación', g:'operación',
   f:'<code>perfiles que publicaron ÷ perfiles invitados</code>.',
   d:'De las campañas cargadas: hoy {ACT}.',
   ojo:'Es la palanca más barata que tiene la agencia: subirla no cuesta plata, cuesta elegir mejor y hacer seguimiento.'},
  {n:'Rinde vs lo esperado para su tamaño', g:'rendimiento',
   f:'Se ajusta una recta entre <code>ln(seguidores)</code> y <code>ln(engagement)</code> de toda la base medida, y se divide el engagement real por el que esa recta predice.',
   d:'Las cuentas medidas con engagement confiable.',
   ojo:'×1 es "rinde lo normal para su tamaño". Es el indicador que decide el duelo, porque no premia al más grande.'},
  {n:'Centro y factor de dispersión', g:'estadística',
   f:'Se toma el <b>logaritmo</b> de los datos, se calculan su media (μ) y su desviación (σ), y se vuelve: centro = <code>e^μ</code>, factor = <code>e^σ</code>.',
   d:'El corte de datos que estés mirando en Estadística.',
   ojo:'Se usa el logaritmo porque los datos están torcidos a la derecha: una media normal daría un límite inferior negativo, que es imposible.'},
  {n:'68% del universo', g:'estadística',
   f:'<code>centro ÷ factor</code> hasta <code>centro × factor</code>. En logaritmos es μ±1σ.',
   d:'El mismo corte.',
   ojo:'En escala logarítmica las bandas se multiplican y se dividen, no se suman y se restan.'},
  {n:'Tarifario sugerido', g:'plata',
   f:'Se invierte la distribución: <code>alcance = e^(μ − z·σ)</code> con la z de la confianza elegida, y ese alcance se pasa a pesos con el EMV por impresión.',
   d:'Las piezas medidas de esa categoría.',
   ojo:'Subir la confianza baja el precio máximo. Eso es el precio de la certeza, no un error.'},
  {n:'Punto de equilibrio', g:'plata',
   f:'<code>costo ÷ (seguidores × piezas × {EMVIMP})</code>: el alcance mínimo, sobre los seguidores, para que el EMV cubra lo pagado.',
   d:'Lo que escribas como costo, más el benchmark.',
   ojo:'El percentil que aparece al lado es, directamente, la probabilidad de no recuperar el costo.'},
  {n:'Retorno esperado (ROI en EMV)', g:'plata',
   f:'<code>EMV esperado ÷ costo</code>.',
   d:'Proyección con el benchmark y el costo que escribas.',
   ojo:'Está en EMV, no en ventas. Un ×3 en EMV no es un ×3 en facturación.'},
  {n:'Ficha de envío lista', g:'operación',
   f:'Tiene <b>RUT y dirección</b> cargados.',
   d:'De la planilla de scouting o de lo que complete el equipo.',
   ojo:'Es el número que decide si podemos despachar sin escribirle a la persona. Hoy es el cuello de botella real.'},
];
const gloPintar = () => {
  const q = sinAc(($('gloQ')?.value || '').trim());
  const T = {tope: pf(CFG.er_tope,0), ig: p0(CFG.imp_seg_INSTA), tt: p0(CFG.imp_seg_TIK_TOK),
    emvimp: clp(CFG.emv_imp), np: B.n_posts, act: p0(CFG.activacion)};
  const rell = t => t.replace('{TOPE}', T.tope).replace('{IG}', T.ig).replace('{TT}', T.tt)
    .replace(/\{EMVIMP\}/g, T.emvimp).replace('{NP}', T.np).replace('{ACT}', T.act);
  const ver = GLOSARIO.filter(g => !q ||
    sinAc([g.n, g.g, g.f, g.d, g.ojo].join(' ')).includes(q));
  $('gloSalida').innerHTML = ver.length ? `<div class="glo">
    ${ver.map((g,i) => `<div class="gloit" style="--i:${Math.min(i,10)}">
      <div class="glocab"><b>${esc(g.n)}</b><span class="e">${esc(g.g)}</span></div>
      <div class="glof">${rell(g.f)}</div>
      <div class="glod"><span>De dónde sale</span>${rell(g.d)}</div>
      <div class="gloojo"><span>Ojo</span>${rell(g.ojo)}</div>
    </div>`).join('')}</div>`
    : '<p class="nota" style="margin:8px 0 0">Ninguna métrica calza con eso.</p>';
};

/* ================= NAVEGACIÓN ================= */
let navegando = false;
const irA = async (v, quien) => {
  if (navegando) return;
  navegando = true;
  try {
  // Cambiar de pestaña no carga nada: el dato ya está en memoria. Antes había un loader de 0,9 a
  // 1,5 s por cambio, y con cinco personas navegando todo el día eran minutos de espera diarios.
  const VISTAS = [['home','navHome','vHome'],['camps','navCamps','vCamps'],
    ['camp','navCamps','vCamp'],['busca','navBusca','vBusca'],['aud','navAud','vAud'],
    ['rep','navRep','vRep'],['est','navEst','vEst'],['cfg','navMas','vCfg'],
    ['scout','navScout','vScout'],['desp','navMas','vDesp'],['audit','navMas','vAudit']];
  VISTAS.forEach(([k,,vw]) => $(vw).classList.toggle('oculto', k !== v));
  ['navHome','navCamps','navBusca','navScout','navAud','navRep','navEst','navMas'].forEach(nb => {
    const mio = VISTAS.filter(x => x[1] === nb).some(x => x[0] === v);
    $(nb).setAttribute('aria-selected', String(mio));
  });

  $('bLista').classList.toggle('oculto', v !== 'busca');
  $('masw').classList.toggle('oculto', v !== 'busca');
  window.scrollTo({top:0, behavior:'instant'});
  if (v === 'home')  pintarHome();
  if (v === 'camps') pintarCamps();
  if (v === 'camp')  { pintarSug(); pintarSel(); }
  if (v === 'est')   pintarEst();
  if (v === 'cfg')   { pintarCfg(); gloPintar(); }
  if (v === 'desp')  pintarDesp();
  if (v === 'audit') pintarAudit();
  if (v === 'scout') pintarScout();
  USO.vistas = USO.vistas || {}; USO.vistas[v] = (USO.vistas[v] || 0) + 1; usoGuardar();
  const cont = document.querySelector('#vHome:not(.oculto), #vDesp:not(.oculto), #vAudit:not(.oculto), #vEst:not(.oculto), #vCamp:not(.oculto)');
  if (cont) setTimeout(() => animarNumeros(cont), 60);
  if (v === 'aud') {
    abrirAudiencia(quien);
  }
  } catch (err) { console.error('Error al abrir la vista', v, err); }
  finally { navegando = false; }
};
// Las vistas de vistas/ no importan main.js: cambian de vista con el irA de ui/navegacion.js,
// que llama a este.
fijarIrA(irA);
const navSfx = f => () => { sfx('nav'); f(); };
$('navHome').onclick  = navSfx(() => irA('home'));
$('navCamps').onclick = navSfx(() => irA('camps'));
$('navBusca').onclick = navSfx(() => irA('busca'));

$('navRep').onclick   = navSfx(() => irA('rep'));
$('navEst').onclick   = navSfx(() => irA('est'));
$('navScout').onclick = navSfx(() => irA('scout'));
$('navAud').onclick   = navSfx(() => irA('aud'));
// el menú "Más" agrupa lo secundario y las preferencias
const cerrarMas = () => { $('menuMas').classList.remove('on');
  $('navMas').setAttribute('aria-expanded','false'); };
$('navMas').onclick = e => { e.stopPropagation();
  const on = !$('menuMas').classList.contains('on');
  $('menuMas').classList.toggle('on', on);
  $('navMas').setAttribute('aria-expanded', String(on));
  sfx(on ? 'nav' : 'click'); };
document.addEventListener('click', e => {
  if (!e.target.closest('#menuMas') && !e.target.closest('#navMas')) cerrarMas(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarMas(); });
$('menuMas').addEventListener('click', e => {
  const b = e.target.closest('[data-ir]');
  if (!b) return;
  cerrarMas(); sfx('nav'); irA(b.dataset.ir);
});

/* ================= EXPORTAR MIS DATOS =================
   Todo lo que el equipo trabaja —ediciones de la plantilla, altas a mano, campañas, propuestas de
   scouting, análisis de audiencia— vive en el localStorage del navegador, y el localStorage está
   atado al dominio desde el que se abre el Radar. El día que el Radar cambie de dirección ese
   trabajo no viaja solo: acá sale en un JSON versionado para volver a entrarlo del otro lado. */
const EXP_FORMATO = 'radar-datos-locales';
const EXP_VERSION = 1;
// Lo único que no viaja: las preferencias de este aparato. El tema, el sonido y la entrada son de
// quien está sentado acá, no del trabajo, y cada navegador las vuelve a elegir.
const EXP_DISPOSITIVO = ['radar_tema', 'radar_son', 'radar_intro', 'radar_intro_modo'];

// Las claves de trabajo que hay guardadas ahora mismo. La regla es el prefijo y no una lista
// escrita a mano: así entran solas las dinámicas (radar_aud_<id>|<red>) y las que se agreguen
// después, que es justo lo que no hay que olvidarse de exportar.
const expClaves = () => {
  try { return Object.keys(localStorage)
    .filter(k => k.startsWith('radar_') && !EXP_DISPOSITIVO.includes(k)).sort(); }
  catch(e) { return []; }
};

// El valor va crudo, el string tal cual como está guardado: nada de JSON.parse acá. Si una clave
// quedó corrupta se exporta corrupta igual —perderla sería peor— y del otro lado se decide.
const expPaquete = () => {
  const claves = {};
  expClaves().forEach(k => {
    const v = store.getTexto(k); if (v !== null) claves[k] = v;
  });
  return {formato: EXP_FORMATO, version: EXP_VERSION, exportado: new Date().toISOString(), claves};
};
const expTexto = () => JSON.stringify(expPaquete(), null, 2);
const expArchivo = () => `radar-mis-datos-${hoyISO()}.json`;

// Cuántas cosas hay de cada tipo, para mostrarlo antes de exportar. Lo que no se puede leer cuenta
// cero —el resumen es orientativo—, pero igual viaja entero en el paquete.
const expCuenta = k => { const v = store.get(k, null);
  return v && typeof v === 'object' ? Object.keys(v).length : 0; };
const expResumen = () => ({
  ediciones:  expCuenta('radar_edits'),
  altas:      expCuenta('radar_manuales'),
  campanas:   expCuenta('radar_campanas'),
  propuestas: expCuenta('radar_propuestas'),
  audiencias: expClaves().filter(k => k.startsWith('radar_aud_')).length,
  claves:     expClaves().length,
});

// Las cuatro cifras que cuentan el trabajo. Son cuatro y no cinco a propósito: la grilla las
// acomoda en una fila o en dos pares, y una quinta dejaría siempre un hueco. Los análisis de
// audiencia se cuentan igual, pero en la línea de abajo.
const EXP_FILAS = [
  ['ediciones',  'Ediciones a la plantilla'],
  ['altas',      'Creadores dados de alta a mano'],
  ['campanas',   'Campañas armadas acá'],
  ['propuestas', 'Propuestas de scouting'],
];

const abrirExportar = () => {
  const R = expResumen();
  $('cmpbox').innerHTML = `${cabeceraModal('Exportar mis datos',
      'Lo que guardaste en este navegador, en un archivo', {ancho: false})}
    <div class="nfobody">
      <p class="nota">Tu trabajo se guarda en este navegador y en esta dirección: no está en un
        servidor. Si el Radar cambia de dirección, o si cambias de computador, no viaja solo.
        Bájalo acá y lo volvemos a entrar del otro lado.</p>
      ${R.claves === 0
        ? `<p class="nota" style="margin-top:14px"><b>No hay nada guardado en este navegador
             todavía.</b> El archivo se genera igual, pero sale vacío.</p>`
        : `<div class="params">${EXP_FILAS.map(([k, lbl]) =>
             `<div class="pr"><b>${nf(R[k])}</b><span>${esc(lbl)}</span></div>`).join('')}</div>
           <p class="nota" id="expMas" style="margin-top:10px">Van también los
             <b>${nf(R.audiencias)} análisis de audiencia</b> que cargaste y todo lo demás que
             ajustaste acá: <b>${nf(R.claves)} claves</b> en total.</p>`}
      <p class="nota" style="margin-top:14px"><b>El archivo puede incluir datos de contacto que
        editaste: guárdalo en un lugar seguro y no lo compartas.</b></p>
      <div class="fbtns" style="margin-top:16px;margin-bottom:0">
        <button class="pbtn" id="expBajar">Descargar el archivo</button>
        <button class="pbtn sec" id="expCopiar">Copiar al portapapeles</button>
      </div>
      <p class="nota" style="margin-top:10px">Si la descarga no llega —hay lugares donde está
        bloqueada— copia el contenido y pégalo en un archivo de texto con ese mismo nombre.</p>
    </div>`;
  $('cmpw').classList.add('on'); sfx('abrir');
  $('cmpbox').scrollTop = 0;
  $('cmpX').onclick = cerrarDuelo;
  $('expBajar').onclick = ev => {
    const b = ev.target;
    try {
      const url = URL.createObjectURL(new Blob([expTexto()], {type: 'application/json'}));
      const a = document.createElement('a');
      a.href = url; a.download = expArchivo();
      document.body.appendChild(a); a.click(); a.remove();
      // soltar el objeto en el mismo tic cancela la descarga en algunos navegadores
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      b.textContent = '✓ Descargado'; sfx('listo');
      setTimeout(() => b.textContent = 'Descargar el archivo', 1600);
    } catch(e) { b.textContent = 'No se pudo descargar'; }
  };
  // sin sonido, como el resto de los botones de copiar del Radar
  $('expCopiar').onclick = ev => copiarBtn(ev.target, expTexto, {vuelta: 'Copiar al portapapeles'});
};
$('bExportar').onclick = e => { e.stopPropagation(); cerrarMas(); abrirExportar(); };

/* ================= CONTROLES ================= */
// Los de Creadores (buscador, orden, comuna, contenido, paginador, lista) están en
// vistas/creadores.js.
montarCreadores();
$('gloQ').addEventListener('input', gloPintar);
// Tema con tres estados: sigue al sistema, o se fija claro/oscuro. Se recuerda.
const TEMAS = ['auto','light','dark'];
const TEMA_LBL = {auto:'Automático', light:'Claro', dark:'Oscuro'};
let TEMA = store.getTexto('radar_tema') || 'auto';
const pintarTema = () => {
  const r = document.documentElement;
  if (TEMA === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', TEMA);
  const e = $('temaVal'); if (e) e.textContent = TEMA_LBL[TEMA];
};
$('bTema').onclick = e => {
  e.stopPropagation();
  TEMA = TEMAS[(TEMAS.indexOf(TEMA) + 1) % 3];
  store.setTexto('radar_tema', TEMA);
  pintarTema(); sfx('tick');
};
pintarTema();
/* La preferencia de la entrada se declara antes del tutorial porque el menú la usa. */
const INTRO_MODOS = ['siempre','dia','nunca'];
const INTRO_LBL = {siempre:'Siempre', dia:'Una vez al día', nunca:'Nunca'};
let INTRO_MODO = store.getTexto('radar_intro_modo') || 'dia';
const pintarIntroModo = () => { const e = $('introVal');
  if (e) e.textContent = INTRO_LBL[INTRO_MODO] || INTRO_LBL.dia; };

/* ================= TUTORIAL CON KAL.AI: RECORRIDO GUIADO ================= */
// Kal habla en primera persona y va SEÑALANDO: cada paso ilumina el elemento del que habla y
// oscurece el resto. La tarjeta se acomoda al lado, nunca encima.
/* ---------- Kal.AI también responde preguntas ---------- */
// No es un chat: son las preguntas que el equipo hace de verdad, respondidas con los datos que
// hay cargados en este momento. Cada respuesta se calcula al abrirla, así que nunca queda vieja.
const PREG = [

  // ---------- cómo se usa la plataforma ----------
  {q:'¿Dónde veo mis campañas?', t:'uso', pose:'senala', ir:'camps',
   r: () => { const n = (M.campanas||[]).length;
     return `En <b>Campañas</b>, en la barra de arriba. Ahí está todo lo que la agencia ya midió:
       ${n ? `<b>${nf(n)}</b> ${n===1?'campaña cargada':'campañas cargadas'}` : 'por ahora está vacío'},
       con cliente, fechas, cuántos creadores participaron, cuántas piezas salieron y el EMV que
       generó cada una.
       <br><br>Al abrir una campaña ves el detalle por creador: sus publicaciones, el engagement
       que tuvo <b>en esa campaña</b> —no el de su perfil— y quién rindió sobre y bajo lo esperado.
       <br><br>Si una campaña no aparece, es que su export de Lefty todavía no se cargó a la base.`; }},

  {q:'¿Cómo creo una campaña?', t:'uso', pose:'pantalla', ir:'camps',
   r: () => `En <b>Campañas</b> → <b>+ Crear campaña</b>. Son cuatro pasos y te los voy mostrando:
     <br><br><b>1 · El brief.</b> Nombre, cliente, red y cuántas piezas por creador. Si tienes el
     costo por creador, ponlo: con eso puedo calcularte el CPM y decirte si el precio conviene.
     <br><b>2 · A quién invitamos.</b> Filtras por categoría, comuna, tipo de contenido y si tiene
     ficha de envío, y vas eligiendo. Te sugiero candidatos según el brief.
     <br><b>3 · La campaña armada.</b> Aprieto <b>Calcular proyección</b> y te devuelvo alcance,
     impresiones, EMV estimado y el costo por mil.
     <br><b>4 · Poner en marcha.</b> Queda guardada con su lista de invitados y su proyección.
     <br><br>Ojo con una cosa: acá <b>proyectas</b>. Los resultados reales entran después, cuando se
     carga el export de Lefty de esa campaña a la base.`},

  {q:'¿Cómo busco un creador?', t:'uso', pose:'lupa', ir:'busca',
   r: () => `En <b>Creadores</b>. El buscador de arriba encuentra por <b>@usuario o nombre</b>, sin
     importar los acentos ni las mayúsculas, y responde mientras escribes.
     <br><br>Debajo están las <b>etiquetas</b> —red, categoría, si ya trabajó con nosotros, si tiene
     ficha de envío— y dos selectores para <b>comuna</b> y <b>tipo de contenido</b>. Se combinan:
     puedes pedir micro de TikTok en Providencia con dirección cargada.
     <br><br>Muestro <b>40 plantillas por página</b> para que no se te ponga lento el computador. El
     orden lo cambias arriba a la derecha, y con <b>Ver como lista</b> pasas a tabla si prefieres
     comparar en columnas.`},

  {q:'¿Cómo comparo dos creadores?', t:'uso', pose:'idea', ir:'busca',
   r: () => `En cada plantilla hay un botón <b>Comparar</b>. Aprietas el de uno, después el del
     otro, y abajo se arma el <b>duelo</b>: seguidores, engagement, alcance por publicación,
     impresiones, EMV proyectado, costo por mil y si tienen ficha de envío, lado a lado.
     <br><br>Marco quién gana cada fila. Al final te digo quién rinde mejor <b>por peso</b>, que no
     siempre es el más grande: un micro con buen engagement suele dejar más EMV por peso que un
     macro caro.
     <br><br>Para salir del duelo, aprieta la ✕ del panel de abajo.`},

  {q:'¿Cómo saco un reporte para el cliente?', t:'uso', pose:'pantalla', ir:'rep',
   r: () => `En <b>Reportes</b>. Eliges el tipo y lo armo con lo que hay en la base <b>en ese
     momento</b>.
     <br><br>Sale en pantalla listo para <b>copiar y pegar</b> en un correo o una presentación, o
     para <b>imprimir a PDF</b> desde el navegador (Ctrl+P / Cmd+P). No hay que maquetar nada.
     <br><br>Un aviso: los reportes de cartera traen nombres y cifras internas. Antes de mandarlo,
     revisa que no vaya nada que el cliente no deba ver —tarifas de otros, contactos, notas del
     equipo.`},

  {q:'¿Dónde está el seguimiento de los despachos?', t:'uso', pose:'dato', ir:'desp',
   r: () => { const d = M.despachos || {};
     const nc = (d.por_comuna || []).length;
     return `En el menú <b>Más</b> → <b>Seguimiento de despacho</b>. Ahí cargué las planillas que le
       pasamos al courier: <b>${nf(d.n||0)}</b> envíos, ${nf(d.bultos||0)} bultos, repartidos en
       ${nf(nc)} comunas.
       <br><br>Cruzo cada envío contra la base por <b>RUT</b> y, si no hay, por nombre exacto:
       <b>${nf(d.cruzados||0)}</b> quedaron reconocidos como creadores nuestros. El resto no lo puedo
       amarrar porque las planillas no traen el <b>@usuario</b> — si se agrega esa columna, el cruce
       sube de golpe.
       <br><br>Lo que todavía no tengo es el <b>estado</b> del envío ni el número de seguimiento. Eso
       lo tiene el courier; cuando llegue en la planilla, lo muestro acá.`; }},

  {q:'¿Cómo veo la audiencia de alguien?', t:'uso', pose:'explica', ir:'aud',
   r: () => `En <b>Audiencia</b>, en la barra de arriba. Buscas la persona y te muestro lo que
     tenemos de <b>su público</b>: reparto por género, por edad y las ciudades donde está.
     <br><br>Es el dato que decide si calza con el brief. Un creador de 300K con audiencia fuera de
     Chile sirve menos que uno de 40K con el 80% en Santiago, si la campaña es de retail local.
     <br><br>Esto solo existe para quien tenga un <b>informe de audiencia cargado</b>. Si no
     aparece, es que todavía no lo tenemos: hay que pedírselo o sacarlo de Lefty.`},

  {q:'¿Dónde veo qué datos nos faltan?', t:'uso', pose:'alerta', ir:'audit',
   r: () => `En el menú <b>Más</b> → <b>Auditoría</b>. Te muestro campo por campo qué porcentaje de
     la base está completo: email, teléfono, RUT, dirección, comuna, tarifa, informe de audiencia.
     <br><br>Sirve para saber en qué vale la pena que el equipo invierta media hora. Hoy lo más
     urgente es el <b>contacto</b>: sin RUT ni dirección no se puede despachar, y eso frena
     campañas de verdad.
     <br><br>En la misma pantalla está el <b>uso de la plataforma</b> —sesiones, búsquedas,
     plantillas abiertas— y la lista de quién tiene acceso.`},

  {q:'¿Se guarda lo que hago acá?', t:'uso', pose:'piensa', ir:'cfg',
   r: () => `Depende de qué. Los <b>datos de la base</b> —creadores, campañas, despachos— vienen
     dentro de esta página: son fijos hasta que se regenere con una carga nueva.
     <br><br>Lo que <b>tú</b> agregas —fotos, datos editados, creadores nuevos, propuestas de
     scouting, noticias, cambios de fórmulas— se guarda en <b>este navegador</b>, en este computador.
     No viaja: si tu compañera abre el mismo link, no ve tus ediciones.
     <br><br>Por eso conviene que una sola persona haga la limpieza de datos, o que cada uno
     complete su parte y después se consolide. Cuando exista login, esto se comparte de verdad.`},

  {q:'¿Cómo cambio a modo claro u oscuro?', t:'uso', pose:'pulgar',
   r: () => `En el menú <b>Más</b>, arriba a la derecha. Ahí está <b>Tema</b> —claro, oscuro o el
     del sistema—, el <b>sonido</b> de la interfaz, este <b>tutorial</b> y la <b>animación de
     entrada</b>, por si quieres verla otra vez o apagarla.
     <br><br>Si lo dejas en "del sistema", sigo lo que tenga configurado tu computador y cambio solo
     cuando anochece.
     <br><br>Tu elección queda guardada en este navegador, así que la próxima vez abre como la
     dejaste.`},

  {q:'¿Qué significan Nano, Micro, Macro y Celebrity?', t:'uso', pose:'dato', ir:'cfg',
   r: () => { const c = {};
     // Las claves son las de corteTramo tal cual: Nano, Micro, Macro, Celebrity.
     P.forEach(p => { c[p.tramo] = (c[p.tramo]||0)+1; });
     return `Son los cuatro tramos con los que trabaja la agencia, por seguidores:
       <br><br><b>Nano</b> — menos de 10K · ${nf(c.Nano||0)} creadores
       <br><b>Micro</b> — 10K a 100K · ${nf(c.Micro||0)}
       <br><b>Macro</b> — 100K a 1M · ${nf(c.Macro||0)}
       <br><b>Celebrity</b> — 1M o más · ${nf(c.Celebrity||0)}
       <br><br>El corte importa porque el <b>engagement baja con el tamaño</b>: un 6% en un nano es
       normal y en un macro es excelente. Cada vez que comparo, comparo dentro del tramo.
       <br><br>Están definidos en <b>Ajustes y fórmulas</b>, junto al glosario con el cálculo de
       cada métrica.`; }},

  {q:'¿A quién le puedo mandar producto hoy?', pose:'pantalla', ir:'busca', accion:'ficha',
   r: () => { const l = P.filter(p => p.ficha_envio);
     return `Hoy puedes despachar a <b>${nf(l.length)}</b> de ${nf(P.length)} creadores: son los
       que tienen RUT, dirección y teléfono cargados. El resto hay que contactarlos primero.
       <br><br>Los primeros por alcance:
       ${l.sort((a,b)=>(b.seg||0)-(a.seg||0)).slice(0,5).map(p => `<b>@${esc(p.u)}</b> (${kf(p.seg)})`).join(' · ')}.
       <br><br>Te dejo el filtro puesto en Creadores.`; }},

  {q:'¿Quién rinde más de lo que su tamaño anticipa?', pose:'idea', ir:'est',
   r: () => { const f = fitER();
     if (!f) return 'Todavía no hay suficientes cuentas medidas para trazar la comparación.';
     const l = [];
     P.filter(p => !p.sc).forEach(p => { const e = erEsperado(p);
       if (e && p.er && p.erOk) l.push({p, r: p.er/e}); });
     l.sort((a,b) => b.r - a.r);
     return `El tamaño explica poco: la recta que ajusté sobre la base medida solo da cuenta del
       <b>${pf(f.r2,0)}</b> de la variación del engagement. O sea que <b>ser grande no predice
       rendir</b>.
       <br><br>Los que más rinden sobre lo esperado para su tamaño:
       ${l.slice(0,5).map(x => `<b>@${esc(x.p.u)}</b> ×${x.r.toFixed(1)}`).join(' · ')}.
       <br><br>Los que menos:
       ${l.slice(-3).reverse().map(x => `<b>@${esc(x.p.u)}</b> ×${x.r.toFixed(2)}`).join(' · ')} —
       a esos hay que mirarlos con lupa antes de proponerlos.`; }},

  {q:'¿Cuánto puedo pagarle a un micro?', pose:'lupa', ir:'est',
   r: () => { const st = logStats(VARS.piezas.imp_seg.f().filter(x => x.tramo === 'Micro').map(x => x.v));
     if (st.corto) return `No tengo suficientes piezas medidas de micro-influencers para darte un
       número honesto. Con las que hay, cualquier precio sería una apuesta.`;
     const z = Z[0.75] ?? 0.6745, alc = Math.exp(st.mu - z*st.sg);
     return `Con las <b>${st.n} piezas de micro</b> que tenemos medidas: el alcance típico es
       <b>${pf(st.gm)}</b> de sus seguidores por pieza, y en el <b>75% de los casos</b> alcanza al
       menos ${pf(alc)}.
       <br><br>A ${clp(CFG.emv_imp)} de EMV por impresión, eso significa que puedes pagar hasta
       <b>${clp(1000*alc*CFG.emv_imp)} por cada mil seguidores</b> y el EMV cubre el costo tres de
       cada cuatro veces.
       <br><br>Para 30 mil seguidores serían <b>${clp(30000*alc*CFG.emv_imp)}</b>. Subir la
       exigencia de certeza baja ese techo: eso es el precio de estar seguro.`; }},

  {q:'¿Por qué un perfil dice 3.000% de engagement?', pose:'alerta',
   r: () => { // El texto habla del engagement declarado, así que el conteo deja fuera a los
     // medidos por nosotros que se viralizaron.
     const mal = P.filter(p => p.er && p.er > 0.5 && p.er_decl).length;
     return `Porque ese dato lo <b>declaró quien armó la planilla</b>, no lo medimos nosotros. Hay
       <b>${nf(mal)}</b> perfiles con engagement declarado sobre 50%, y algunos llegan a cuatro
       cifras: son errores de la fuente, no de la plataforma.
       <br><br>Por eso los perfiles de scouting <b>no entran en ninguna estadística</b> y su
       engagement aparece marcado como declarado. El que sí medimos nosotros lleva un asterisco
       cuando pasa de ${pf(CFG.er_tope,0)}, que es el punto donde una viralización lo distorsiona.
       <br><br>Si ves uno absurdo, edita la plantilla y corrígelo: queda marcado como dato del
       equipo.`; }},

  {q:'¿Qué es exactamente el EMV?', t:'uso', pose:'explica', ir:'cfg',
   r: () => `<b>Earned Media Value</b>: cuánto habría costado comprar en publicidad el alcance que
     un creador consiguió gratis. Se calcula <code>impresiones × ${clp(CFG.emv_imp)}</code>.
     <br><br>Ese valor por impresión no lo inventé: salió <b>constante</b> en las ${B.n_posts}
     piezas que tenemos medidas, y se puede cambiar en Ajustes si la agencia decide otra tarifa.
     <br><br><b>Cuidado con una cosa:</b> el EMV no es plata que entra a la caja. Sirve para
     comparar creadores y campañas entre sí, y para justificarle a un cliente el valor de lo que
     recibió. No para facturar.`},

  {q:'¿Cuántos creadores tenemos y de qué tipo?', pose:'dato', ir:'est',
   r: () => `Tengo <b>${nf(P.length)}</b> personas en la base:
     ${TRAMO_ORDEN.map(t => `<b>${nf(P.filter(p => p.tramo === t).length)}</b> ${esc(TRAMO_LBL[t].toLowerCase())}`).join(' · ')}.
     <br><br>De todos ellos, solo <b>${nf(M.n_medidos)}</b> tienen métricas medidas por nosotros;
     los otros <b>${nf(M.n_scouting)}</b> tienen ficha de scouting con datos declarados. Sirven
     para buscar y para despachar, pero no para calcular.
     <br><br>La audiencia sumada de toda la cartera es
     <b>${kf(P.reduce((a,p)=>a+(p.seg||0),0))}</b> de seguidores.`},

  {q:'¿A quién le mandamos producto y no publicó?', pose:'alerta', ir:'rep',
   r: () => `De las campañas cargadas, <b>${nf(M.sin_publicar||0)}</b> personas fueron invitadas y
     no publicaron. La tasa de activación real es <b>${p0(CFG.activacion)}</b>: de cada diez
     invitados, ${Math.round((1-CFG.activacion)*10)} no publican.
     <br><br>Si a cada uno se le mandó producto, esa plata salió y no volvió. Pon el
     <b>costo del producto</b> en Ajustes y te lo muestro en pesos.
     <br><br>Subir la activación no cuesta plata: cuesta elegir mejor a quién invitar y hacer
     seguimiento. Es la palanca más barata que tiene la agencia.`},

  {q:'¿Qué me falta para poder despachar?', pose:'piensa', ir:'audit',
   r: () => { const T = P.length || 1;
     const c = k => P.filter(p => p.contacto?.[k]).length;
     return `Sobre ${nf(T)} creadores: <b>${nf(c('telefono'))}</b> con teléfono,
       <b>${nf(c('rut'))}</b> con RUT y <b>${nf(c('direccion'))}</b> con dirección. Con los tres
       juntos quedan <b>${nf(P.filter(p=>p.ficha_envio).length)}</b> despachables.
       <br><br>El trabajo con mejor retorno son los <b>${nf(P.filter(p=>p.activado).length)}</b>
       que ya trabajaron con nosotros: gente que ya dijo que sí y a la que hoy no le podemos
       enviar sin escribirle otra vez.
       <br><br>Cada plantilla dice exactamente qué le falta, y se completa desde
       <b>✎ Editar plantilla</b>.`; }},

  {q:'¿De dónde salen todos estos números?', t:'uso', pose:'lupa', ir:'audit',
   r: () => `De <b>${(M.fuentes||[]).length} archivos</b> cargados a la base, ninguno escrito a
     mano:<br><br>${(M.fuentes||[]).map(f => `· ${esc(f.archivo)}`).join('<br>')}
     <br><br>Los benchmarks con los que proyecto —alcance por pieza, EMV por impresión, tasa de
     activación— salen de <b>${B.n_posts} publicaciones medidas</b> en ${esc(B.campana_base)}.
     Es poco, y lo digo en pantalla: con más campañas cargadas se afinan solos.
     <br><br>Cada gráfico tiene un <b>?</b> que muestra la fórmula y las filas exactas que hay
     detrás.`},

  {q:'¿Cómo agrego un creador que no está?', t:'uso', pose:'senala', ir:'busca',
   r: () => `En <b>Creadores</b>, arriba a la derecha, está <b>＋ Agregar creador</b>. Con el usuario
     y los seguidores basta para que exista; el resto se completa después.
     <br><br>Queda guardado en este navegador y aparece marcado como <b>solo ficha</b>, igual que
     los de scouting: sirve para buscarlo, proponerlo y despacharle, pero no entra en la
     estadística hasta que tengamos una medición suya.
     <br><br>Si la persona ya existe, no la dupliques: búscala y usa
     <b>✎ Editar plantilla</b> para completarle lo que falte.`},

  {q:'¿Cómo armo una propuesta para un cliente?', t:'uso', pose:'pantalla', ir:'scout',
   r: () => `En <b>Scouting</b>. Llenas el brief —cliente, categoría, comuna, tipo de contenido,
     presupuesto— y aprieto <b>Proponer creadores</b>: ordeno a los que calzan por alcance por peso
     y lleno hasta agotar la plata.
     <br><br>Después puedes agregar y quitar a mano, y de ahí sale la propuesta lista para
     <b>imprimir a PDF</b> o copiar y pegar en la plantilla de PowerPoint.
     <br><br>Un consejo: carga las <b>tarifas</b> de los creadores que uses seguido. Sin tarifa no
     puedo optimizar por presupuesto, solo por alcance.`},

  {q:'¿Quién ya trabajó con nosotros y rindió?', pose:'pulgar', ir:'home',
   r: () => { const l = P.filter(p => p.emv_hist).sort((a,b)=>b.emv_hist-a.emv_hist);
     if (!l.length) return 'Todavía no hay campañas cargadas con resultados.';
     return `<b>${nf(l.length)}</b> creadores tienen historial medido con la agencia. Los que más
       EMV generaron:<br><br>
       ${l.slice(0,6).map((p,i) => `${i+1}. <b>@${esc(p.u)}</b> — ${clp(p.emv_hist)} en
         ${p.n_camp} ${p.n_camp===1?'campaña':'campañas'}`).join('<br>')}
       <br><br>Son los primeros nombres que hay que poner sobre la mesa cuando el brief calza con
       su audiencia: ya sabemos que responden.`; }},

  {q:'¿Puedo cambiar las fórmulas?', t:'uso', pose:'explica', ir:'cfg',
   r: () => `Sí, en <b>Ajustes y fórmulas</b>. Ahí viven las constantes con las que calculo todo:
     el EMV por impresión, el alcance por pieza de cada red, la tasa de activación, el costo por
     creador y el tope de engagement confiable.
     <br><br>Cambiar una recalcula al instante las proyecciones, el tarifario, los reportes y la
     estadística. Siempre te muestro al lado el <b>valor medido</b>, para que sepas cuánto te
     estás alejando de lo que dicen los datos.
     <br><br>En la misma pantalla dejé un <b>glosario</b> con cómo se calcula cada métrica de la
     plataforma. Si alguien discute una cifra, se abre ahí y se termina la discusión.`},

  {q:'¿Cómo le cambio la foto o los datos a alguien?', t:'uso', pose:'sorpresa', ir:'busca',
   r: () => `Abre su plantilla y aprieta <b>✎ Editar plantilla</b>. Puedes subirle una foto —la
     recorto y la comprimo sola—, corregirle el nombre, los seguidores, el engagement, la comuna,
     el tipo de contenido, la tarifa y todo el contacto.
     <br><br>Lo que escriba el equipo <b>manda sobre lo que trae la base</b>, y queda marcado en la
     plantilla como dato del equipo, para que después se sepa qué es medido y qué es de la casa.
     <br><br>El RUT lo valido en el momento: si el dígito verificador no calza, no te dejo
     guardarlo.`},
];
let PREG_I = -1;

const TUT = [
  {pose:'saluda', ir:'home', tit:'Hola, soy Kal.AI',
   txt:`Vivo acá adentro y me sé esta plataforma de memoria. Dame un minuto: te voy a ir
        <b>iluminando</b> cada parte mientras te la explico.`},
  {pose:'explica', ir:'home', sel:'#hKpis', tit:'La foto del día',
   txt:`Estos seis números son el estado de la agencia hoy: cuánta gente hay en la base, cuántos ya
        trabajaron con nosotros y cuántos tienen la ficha lista para despachar.`},
  {pose:'pulgar', ir:'home', sel:'.hcard.noti', tit:'Y esto lo escriben ustedes',
   txt:`Acá van las <b>noticias</b>: que a alguien lo están funando, que se le viralizó algo, que
        cambió de agencia. Cosas que deciden una campaña y no salen en ningún dato. Las tres
        primeras las saco yo de la base.`},
  {pose:'pantalla', ir:'busca', sel:'#vBusca .sbox', tit:'El buscador',
   txt:`Escribe un nombre, un @usuario, una comuna o un tipo de contenido. Tengo
        <b>{N}</b> creadores y te los filtro mientras escribes.`},
  {pose:'senala', ir:'busca', sel:'#tags', tit:'O usa las etiquetas',
   txt:`Red, categoría y si ya trabajó con nosotros. Dejamos solo las diez que se usan de verdad;
        comuna y tipo de contenido están en los selectores de más abajo, porque son cientos.`},
  {pose:'dato', ir:'busca', sel:'#grid .item', tit:'Esta es una plantilla',
   txt:`Una por <b>persona</b>, no por cuenta: si tiene Instagram y TikTok, los dos logos van
        arriba y el número grande es la suma. Haz clic y se abre expandida, con su contacto,
        su personalidad y sus publicaciones. <b>Ojo:</b> ahí adentro hay RUT y dirección, datos
        personales de verdad.`},
  {pose:'idea', ir:'busca', sel:'#bCmp', tit:'Mi truco favorito: el duelo',
   txt:`Marca dos creadores con su chip <b>⇄ comparar</b> y te los pongo frente a frente. El
        veredicto lo decido con los indicadores <b>por seguidor</b>: tener más audiencia no es
        rendir mejor.`},
  {pose:'lupa', ir:'est', sel:'#ePreg', tit:'La estadística, en tres preguntas',
   txt:`Cómo se reparte la cartera, cuánto alcance puedes prometer y si te conviene un precio.
        Eliges una y yo escondo todos los controles que no aplican.`},
  {pose:'piensa', ir:'est', sel:'#estSalida .nfo', tit:'Si algo no se entiende, aprieta el "?"',
   txt:`Ahí te muestro la fórmula, de dónde salió cada número y <b>las filas exactas</b> que están
        detrás. Nada de creerme porque sí.`},
  {pose:'celebra', ir:'home', sel:'#navMas', tit:'Lo demás vive acá, y listo',
   txt:`Scouting, despacho, auditoría, ajustes, el tema claro/oscuro y los sonidos. Vuelve a
        abrirme cuando quieras con el botón <b>Tutorial</b>. ¡A trabajar!`},
];
let TUT_I = 0, TUT_MODO = 'recorrido';
const tutTabs = () => `<div class="tuttabs">
  <button class="ttab${TUT_MODO==='recorrido'?' on':''}" data-tutmodo="recorrido">Tutorial</button>
  <button class="ttab${TUT_MODO==='pregunta'?' on':''}" data-tutmodo="pregunta">Pregúntame</button>
  <button class="tutcerrar" id="tutX" aria-label="Cerrar">✕</button></div>`;
const tutPintar = () => {
  if (TUT_MODO === 'pregunta') return pregPintar();
  const p = TUT[TUT_I];
  $('tutCard').innerHTML = `
    <div class="tutprog"><i style="width:${(TUT_I+1)/TUT.length*100}%"></i></div>
    <div class="tutin">
      <div class="tutkal"><img src="${KAL[p.pose] || KAL.saluda}" alt="Kal.AI" class="kalimg"></div>
      <div class="tutcont">
        ${tutTabs()}
        <span class="eyebrow" style="display:block;margin:2px 0 6px">Paso ${TUT_I+1} de ${TUT.length}</span>
        <h3>${p.tit}</h3>
        <p>${p.txt.replace('{N}', nf(P.length))}</p>
        <div class="tutpies">
          <div class="tutpts">${TUT.map((_,i) =>
            `<button class="pt${i===TUT_I?' on':''}${i<TUT_I?' hecho':''}" data-tutir="${i}"
              aria-label="Paso ${i+1}"></button>`).join('')}</div>
          <div class="tutbtns">
            ${TUT_I > 0 ? '<button class="pbtn sec" id="tutAtras">Atrás</button>' : ''}
            <button class="pbtn" id="tutSig">${TUT_I === TUT.length-1 ? 'Listo' : 'Siguiente'}</button>
          </div>
        </div>
      </div>
    </div>`;
  $('tutX').onclick = tutCerrar;
  $('tutSig').onclick = () => { if (TUT_I === TUT.length-1) { tutCerrar(); sfx('listo'); }
                                else tutIr(TUT_I+1); };
  const a = $('tutAtras'); if (a) a.onclick = () => tutIr(TUT_I-1);
};
// ---------- modo asistente ----------
// La lista de preguntas filtrada, sola: se vuelve a pintar en cada tecla sin tocar el <input>.
// Antes se repintaba el panel completo y el cursor volvía al inicio: "campa" quedaba "apmac".
const pregListaHTML = (filtro = '') => {
  const q = sinAc(String(filtro).trim());
  const lista = PREG.map((x,i) => ({...x, i}))
    .filter(x => !q || sinAc(x.q).includes(q));
  return lista.length ? `<div class="preglw">${
    [['uso','Cómo se usa la plataforma'],['datos','Preguntas sobre los datos']]
    .map(([k,tit]) => { const g = lista.filter(x => (x.t||'datos') === k);
      return g.length ? `<div class="pregg">${esc(tit)}</div>
        <div class="pregl">${g.map(x =>
          `<button class="pregq" data-preg="${x.i}">${esc(x.q)}</button>`).join('')}</div>` : ''; }).join('')
    }</div>`
    : '<p class="nota" style="margin:0">No tengo una respuesta armada para eso. Prueba con otras palabras, o mira el glosario en Ajustes.</p>';
};
const pregPintar = (filtro = '') => {
  const el = PREG_I >= 0 ? PREG[PREG_I] : null;
  $('tutCard').innerHTML = `
    <div class="tutprog"><i style="width:100%"></i></div>
    <div class="tutin ancho">
      <div class="tutkal"><img src="${KAL[el ? el.pose : 'piensa']}" alt="Kal.AI" class="kalimg"></div>
      <div class="tutcont">
        ${tutTabs()}
        ${el ? `
          <h3>${esc(el.q)}</h3>
          <div class="pregr">${el.r()}</div>
          <div class="tutpies">
            <button class="pbtn sec" id="pregVolver">← Otras preguntas</button>
            ${el.ir ? `<button class="pbtn" id="pregIr">Llévame ahí</button>` : ''}
          </div>`
        : `<h3>¿Qué quieres saber?</h3>
          <p>Las de <b>plataforma</b> te explico cómo funciona y te llevo ahí. Las de <b>datos</b>
            las calculo en el momento, con lo que hay cargado ahora.</p>
          <input id="pregQ" placeholder="Buscar entre las preguntas…" value="${esc(filtro)}"
            aria-label="Buscar entre las preguntas" autocomplete="off"
            style="width:100%;margin:12px 0 10px">
          <div id="pregRes">${pregListaHTML(filtro)}</div>`}
      </div>
    </div>`;
  $('tutX').onclick = tutCerrar;
  const v = $('pregVolver'); if (v) v.onclick = () => { PREG_I = -1; pregPintar(); sfx('click'); };
  const ir = $('pregIr');
  if (ir) ir.onclick = async () => {
    const x = PREG[PREG_I]; tutCerrar();
    if (x.accion === 'ficha') { F.flag = new Set(['ficha']); primeraPagina(); sincronizarTags(); render(); }
    await irA(x.ir); sfx('nav');
  };
  const bq = $('pregQ');
  if (bq) { bq.oninput = () => { const r = $('pregRes'); if (r) r.innerHTML = pregListaHTML(bq.value); }; }
  // el asistente no ilumina nada: la tarjeta va al centro
  $('tutDim').classList.add('full'); $('tutRing').style.opacity = '0';
  const c = $('tutCard');
  c.style.left = '50%'; c.style.top = '50%'; c.style.transform = 'translate(-50%,-50%)';
};
// coloca el foco y la tarjeta: la tarjeta va debajo del elemento y, si no cabe, arriba
const tutUbicar = () => {
  const p = TUT[TUT_I], dim = $('tutDim'), ring = $('tutRing'), card = $('tutCard');
  const el = p.sel ? document.querySelector(p.sel) : null;
  if (!el || !el.getClientRects().length) {
    dim.classList.add('full'); ring.style.opacity = '0';
    card.style.left = '50%'; card.style.top = '50%'; card.style.transform = 'translate(-50%,-50%)';
    return;
  }
  const r = el.getBoundingClientRect(), pad = 8;
  const W = innerWidth, H = innerHeight, cw = card.offsetWidth, ch = card.offsetHeight;
  dim.classList.remove('full');
  const caja = {left: r.left-pad, top: r.top-pad, w: r.width+pad*2, h: r.height+pad*2};
  [dim, ring].forEach(e => {
    e.style.left = caja.left + 'px'; e.style.top = caja.top + 'px';
    e.style.width = caja.w + 'px'; e.style.height = caja.h + 'px';
  });
  ring.style.opacity = '1';
  // Primero se intenta debajo, después arriba; si el elemento es alto y no cabe en ninguna,
  // la tarjeta se va al costado con más espacio para no taparlo nunca.
  const cabeAbajo = r.bottom + 16 + ch <= H - 12;
  const cabeArriba = r.top - 16 - ch >= 12;
  let top, left;
  if (cabeAbajo || cabeArriba) {
    top = cabeAbajo ? r.bottom + 16 : r.top - ch - 16;
    left = Math.max(12, Math.min(W - cw - 12, r.left + r.width/2 - cw/2));
  } else {
    const derecha = W - r.right, izquierda = r.left;
    left = derecha >= izquierda ? Math.min(W - cw - 12, r.right + 16)
                                : Math.max(12, r.left - cw - 16);
    top = Math.max(12, Math.min(H - ch - 12, r.top + r.height/2 - ch/2));
  }
  card.style.transform = 'none';
  card.style.left = left + 'px'; card.style.top = top + 'px';
};
const tutIr = async i => {
  TUT_I = Math.max(0, Math.min(TUT.length-1, i));
  const p = TUT[TUT_I];
  tutPintar(); sfx('tick');
  if (p.ir) {
    const yaEsta = !document.getElementById('v' + p.ir[0].toUpperCase() + p.ir.slice(1))
      ?.classList.contains('oculto');
    if (!yaEsta) { $('tutw').classList.add('esperando'); await irA(p.ir);
                   $('tutw').classList.remove('esperando'); }
  }
  const el = p.sel ? document.querySelector(p.sel) : null;
  if (el) { el.scrollIntoView({block:'center', behavior:'smooth'});
            await new Promise(r => setTimeout(r, 340)); }
  tutUbicar();
};
const tutAbrir = async (modo) => {
  TUT_MODO = modo || 'pregunta'; PREG_I = -1;
  $('tutw').classList.add('on'); sfx('abrir');
  if (TUT_MODO === 'recorrido') { TUT_I = -1; await tutIr(0); } else pregPintar();
  store.setTexto('radar_tut', '1'); };
const tutCerrar = () => { $('tutw').classList.remove('on'); sfx('cerrar'); };
$('tutw').addEventListener('click', e => {
  const m = e.target.closest('[data-tutmodo]');
  if (m) { TUT_MODO = m.dataset.tutmodo; PREG_I = -1; sfx('tick');
    if (TUT_MODO === 'recorrido') tutIr(TUT_I); else pregPintar();
    return; }
  const p = e.target.closest('[data-preg]');
  if (p) { PREG_I = +p.dataset.preg; sfx('abrir'); pregPintar(); return; }
  const b = e.target.closest('[data-tutir]');
  if (b) { tutIr(+b.dataset.tutir); return; }
  if (e.target.id === 'tutDim') tutCerrar();
});
addEventListener('resize', () => { if ($('tutw').classList.contains('on')) tutUbicar(); });
addEventListener('scroll', () => { if ($('tutw').classList.contains('on')) tutUbicar(); }, true);
document.addEventListener('keydown', e => {
  if (!$('tutw').classList.contains('on')) return;
  if (e.key === 'Escape') { tutCerrar(); return; }
  // las flechas mueven el recorrido, nunca el cursor de un campo de texto
  if (TUT_MODO !== 'recorrido') return;
  if (e.target && e.target.matches && e.target.matches('input, textarea, select')) return;
  if (e.key === 'ArrowRight') tutIr(TUT_I+1);
  if (e.key === 'ArrowLeft') tutIr(TUT_I-1);
});
$('bTut').onclick = () => tutAbrir('pregunta');
$('bTutM').onclick = e => { e.stopPropagation(); cerrarMas(); tutAbrir('recorrido'); };
$('bIntro').onclick = e => { e.stopPropagation(); cerrarMas(); repetirIntro(); };
$('bIntroModo').onclick = e => {
  e.stopPropagation();
  INTRO_MODO = INTRO_MODOS[(INTRO_MODOS.indexOf(INTRO_MODO) + 1) % 3];
  store.setTexto('radar_intro_modo', INTRO_MODO);
  pintarIntroModo(); sfx('tick');
};
pintarIntroModo();
// la carita de Kal en el botón del header
$('bTut').querySelector('.pt').style.backgroundImage = `url("${KAL.cara}")`;
$('bTut').querySelector('.pt').style.backgroundPosition = '50% 46%';
$('bTut').querySelector('.pt').style.backgroundSize = '100%';

const MSGS_BOOT = [
  ['Conectando con la base',     'influencers.db'],
  ['Cargando creadores',         `${nf(M.n_personas)} personas · ${nf(M.n_cuentas)} cuentas`],
  ['Leyendo campañas y piezas',  `${M.bench.n_posts} publicaciones registradas`],
  ['Calculando benchmarks',      `medidos en ${M.bench.campana_base}`],
  ['Preparando las plantillas',  'una por creador'],
];
$('fuentes').innerHTML = '<br><b>Base:</b> ' + nf(M.n_personas) + ' creadores · ' +
  nf(M.n_cuentas) + ' cuentas' +
  (M.n_scouting ? ' — ' + nf(M.n_medidos) + ' con métricas medidas y ' +
    nf(M.n_scouting) + ' que por ahora solo tienen ficha de scouting' : '') +
  ' · fuentes: ' + M.fuentes.map(f => esc(f.archivo)).join(' · ') +
  '. Última carga ' + esc(M.generado) + '.';
$('pieCamp').innerHTML = `<b>Esto es un ejemplo funcional, no una maqueta.</b> Los creadores que
  sugiere salen de la base real y la proyección usa los números medidos en
  ${esc(B.campana_base)}: ${B.n_posts} publicaciones, alcance por pieza de
  ${p0(B.imp_seg_INSTA)} de los seguidores en Instagram y ${p0(B.imp_seg_TIK_TOK)} en TikTok,
  ${clp(B.emv_imp)} de EMV por impresión y una tasa de activación de ${p0(B.activacion)}.
  <br>Con más campañas cargadas, estos benchmarks se afinan solos: cada medición que
  entre a la base recalcula las medianas.`;
render();

/* ================= LA ENTRADA ================= */
// Secuencia tipo keynote: la marca entra desenfocada y se enfoca, el nombre cierra su tracking,
// y las líneas suben una tras otra. Las cifras son las de la base, no adorno.
const introTexto = () => {
  $('iL1').innerHTML = `Bienvenido a <b>Von-Radar</b>, la plataforma oficial de Von-Raab para el
    seguimiento de influencers.`;
  $('iL1').style.animationDelay = '2.05s';
  $('iL2').innerHTML = `Una plantilla por creador, con sus números reales. Nada estimado a ojo:
    todo lo que ves acá sale de la base.`;
  $('iL2').style.animationDelay = '2.75s';
  const cif = [
    [nf(M.n_personas), 'creadores'],
    [nf(M.n_cuentas), 'cuentas'],
    [nf(B.n_posts), 'piezas medidas'],
    [(M.campanas || []).filter(c => c.tipo === 'campana').length, 'campañas'],
  ];
  $('iCif').innerHTML = cif.map(([v, l], i) =>
    `<div style="animation-delay:${3.35 + i*0.13}s"><b>${esc(String(v))}</b>
      <span>${esc(l)}</span></div>`).join('');
};
const INTRO_HTML = `  <div class="ibox">
    <div class="imarca">VR</div>
    <div class="iwm">Von<em>·</em>Radar</div>
    <div class="irule"></div>
    <p class="ilin" id="iL1"></p>
    <p class="ilin dos" id="iL2"></p>
    <div class="icifras" id="iCif"></div>
  </div>
  <button class="isaltar" id="iSaltar">Entrar ahora</button>`;
const repetirIntro = () => {
  const vieja = $('intro'); if (vieja) vieja.remove();
  const d = document.createElement('div');
  d.className = 'intro'; d.id = 'intro'; d.setAttribute('role','dialog');
  d.innerHTML = INTRO_HTML;
  document.body.appendChild(d);
  introTexto();
  const cerrar = () => { d.classList.add('fuera'); setTimeout(() => d.remove(), 1000); };
  $('iSaltar').onclick = cerrar;
  d.addEventListener('click', cerrar);
  if (SON) [523,659,784].forEach((f,k) => nota(f, k*0.13, 1.1, 0.035, 'sine'));
  setTimeout(cerrar, 4300);
};
// La intro ya no detiene nada: el Home se pinta detrás desde el primer momento, así que salir
// de ella es solo sacar el telón. Cualquier tecla o cualquier clic la cierra — quien ya la vio
// no tiene por qué buscar el botón.
const salirIntro = (() => { let hecho = false; return () => {
  if (hecho) return; hecho = true;
  document.removeEventListener('keydown', salirIntro);
  const i = $('intro'); if (!i) return;
  i.classList.add('fuera');
  setTimeout(() => i.remove(), 1000);
}; })();

(() => {
  // Por defecto la entrada se ve una vez al día: es la primera impresión, pero verla en cada
  // recarga cansa. Quien la quiera siempre, o no quiera verla nunca, lo elige desde el menú.
  const hoy = hoyISO();
  const vistoHoy = store.getTexto('radar_intro') === hoy;
  const vistoYa = INTRO_MODO === 'nunca' || (INTRO_MODO === 'dia' && vistoHoy);
  if (vistoYa) { const i = $('intro'); if (i) { i.style.transition = 'none'; i.remove(); } }
  else {
    introTexto();
    store.setTexto('radar_intro', hoy);
    if (SON) { [523,659,784].forEach((f,k) => nota(f, k*0.13, 1.1, 0.035, 'sine')); }
    $('iSaltar').onclick = salirIntro;
    $('intro').addEventListener('click', salirIntro);
    document.addEventListener('keydown', salirIntro);
    setTimeout(salirIntro, 4300);          // se va sola cuando termina la animación
  }
  // El Home se pinta YA, detrás de la intro: cuando se levanta el telón la plataforma está
  // lista. Antes el arranque esperaba los 4,3 s de la intro y recién después pintaba.
  cargar(MSGS_BOOT, () => { $('vHome').dataset.visto = '1'; pintarHome(); });
})();

// Puente de pruebas: solo existe en el build de test (vite build --mode test). Es un eval
// directo, así que ve las variables de este módulo y lo que importa de estado.js, vistas/,
// calculo/ y ui/ (P, CFG, abrir, tramoDe, esc…); con minify: false el bundler no les cambia el
// nombre, y si dos chocan, conserva el que importa este módulo. En producción la condición es
// falsa en tiempo de build y la línea desaparece: un test revisa que dist/index.html no traiga
// __radar ni eval(. Ver "Cómo probar" en CLAUDE.md.
// Lo que usan los E2E y nadie más en este módulo también se importa, y se nombra en la línea de
// abajo para que ESLint no lo cuente como sin usar. En producción desaparece igual.
if (import.meta.env.MODE === 'test') void [D, carta, filtrar, CMP, abrirDuelo, manLeer, manAPersona,
  prepararPersona, agregarPersona, abrirAlta, editLeer, EDITS, aplicarEdit, abrirEditor, erDesdePct, A_ID,
  ER_BASE, erBase, erPercentil, aRellenarRedes, aInforme, SC_SEL, SC_TRAMOS, scBrief, scCandidatos, scCosto,
  scAlcance, scProponer, scPintar, scVerPropuesta, EST_ST, GRAF_N, NFO, grafico, engancharGraficos,
  teoriaHTML, zDe, dispersion, rangoPlot];
if (import.meta.env.MODE === 'test') window.__radar = src => eval(src);
