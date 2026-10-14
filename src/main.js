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
import { repCampana, repCartera, repCostos, tabla, montarReportes } from './vistas/reportes.js';
import { formCalc, pintarCfg, gloPintar, pintarDesp, pintarAudit, despTabla,
  abrirExportar, expPaquete, expTexto, expArchivo, expResumen, montarMas } from './vistas/mas.js';
import { PREG, tutAbrir, montarKalai } from './vistas/kalai.js';
import { SEL, pintarSug, pintarSel, proyectar, pintarCamps, montarCampanas } from './vistas/campanas.js';
import { SC_SEL, SC_TRAMOS, scBrief, scCandidatos, scCosto, scAlcance, scProponer, scPintar, scVerPropuesta,
  pintarScout, montarScouting } from './vistas/scouting.js';
import { A_ID, ER_BASE, erBase, erPercentil, invalidarCachesER, aRellenarRedes, aInforme,
  abrirAudiencia, montarAudiencia } from './vistas/audiencia.js';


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

/* ================= CAMPAÑAS ================= */
montarCampanas();

/* ================= AUDIENCIA ================= */
montarAudiencia();


/* ================= HOME ================= */
montarHome();


/* ================= ESTADÍSTICA ================= */
montarEstadistica();

/* ================= SCOUTING ================= */
montarScouting();

/* ================= REPORTES ================= */
montarReportes();

/* ================= MÁS ================= */
montarMas();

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
$('bExportar').onclick = e => { e.stopPropagation(); cerrarMas(); abrirExportar(); };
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

/* ================= CONTROLES ================= */
// Los de Creadores (buscador, orden, comuna, contenido, paginador, lista) están en
// vistas/creadores.js.
montarCreadores();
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

/* ================= KAL.AI ================= */
montarKalai();
$('bTutM').onclick = e => { e.stopPropagation(); cerrarMas(); tutAbrir('recorrido'); };
$('bIntro').onclick = e => { e.stopPropagation(); cerrarMas(); repetirIntro(); };
$('bIntroModo').onclick = e => {
  e.stopPropagation();
  INTRO_MODO = INTRO_MODOS[(INTRO_MODOS.indexOf(INTRO_MODO) + 1) % 3];
  store.setTexto('radar_intro_modo', INTRO_MODO);
  pintarIntroModo(); sfx('tick');
};
pintarIntroModo();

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
  teoriaHTML, zDe, dispersion, rangoPlot, tabla, repCartera, repCostos, repCampana, despTabla, expPaquete,
  expTexto, expArchivo, expResumen, pintarCfg, SEL, proyectar, PREG];
if (import.meta.env.MODE === 'test') window.__radar = src => eval(src);
