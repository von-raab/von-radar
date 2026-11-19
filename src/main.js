// Radar Von-Raab. Desde S18 este módulo lo importa arranque.js después del login y de la carga de datos
// (los datos ya están en memoria cuando corre). Acá están el arranque de las vistas, la navegación (irA, el menú Más), las preferencias de tema y de
// entrada, y la entrada animada, en un módulo ES. La lógica pura está en calculo/, los helpers
// compartidos en ui/, el estado compartido (P, CFG, F…) en estado.js y cada pantalla en
// vistas/. Ver "Estructura" en CLAUDE.md.
// Lo que los E2E usan por el puente de pruebas (al final) se importa con su mismo nombre: un
// import con `as` no llega al eval con el nombre nuevo.

import { esc, urlSegura, sinAc, nf, pf, p0 } from './ui/formato.js';
import { hoyISO } from './ui/fechas.js';
import { store } from './ui/store.js';
import { montarAtajosB, montarBarraB, elegirDiseno } from './diseno.js';
import { $ } from './ui/dom.js';
import { SON, nota, sfx, montarSonido } from './ui/sonido.js';
import { cargar } from './ui/cargar.js';
import { fijarIrA } from './ui/navegacion.js';
import { montarAcciones, acciones } from './ui/acciones.js';
import { montarPaleta } from './ui/paleta.js';
import { montarAyuda } from './ui/ayuda.js';
import { montarAtajos, conAtajo, esMac } from './ui/atajos.js';
import { atajo, textoAtajo } from './calculo/atajos.js';
import { crearMenu } from './ui/menu.js';
import { montarCapas } from './ui/capa.js';
import { vistaQueAbre, vistasQueVe, modulosQueVe, marcarPermisos, rotularMenu } from './ui/permisos.js';
import { montarSinDato } from './ui/sindato.js';
import { montarAvisos, avisar, duracionAvisos, entradasDeshacer } from './ui/avisos.js';
import { montarBotonDeshacer } from './ui/deshacer.js';
import { montarCamposNum } from './ui/campos-num.js';
import { guardadosPendientes, montarGuardado } from './ui/guardado.js';
import { recargaAProposito } from './salida.js';
import { reintentarVista, vistaTrasRecarga } from './ui/recarga-vista.js';
import { tramoDe } from './calculo/personas.js';
import { erDesdePct, ER_BINS, erBin, percentilEmp } from './calculo/engagement.js';
import { Phi, mediana, logStats } from './calculo/estadistica.js';
import { SC_TOPE_CANJE } from './calculo/scouting.js';
import { vistaAfectada } from './calculo/vivo.js';
import { D, M, B, P, PID, CFG, F, recalcER, fitER, alcEsp, prepararPersona, agregarPersona,
  cpsLeer, todasCampanas, esAdmin, reemplazarDatos, actualizarVivo, invalidarFitER, YO, T } from './estado.js';
import { registrar, iniciarActividad, vaciarActividad, actividadDeSesion, actividadTiempo } from './datos/actividad.js';
import { contextoErrores, vaciarErrores } from './datos/errores.js';
import { alActualizarDatos, antesDeSalir } from './datos/memoria.js';
import { montarVivo, vivoPendiente, avisosRecientes, suscripcionVivo } from './vistas/vivo.js';
import { VERSION, esB } from './ui/version.js';
import { carta, filtrar, render, montarCreadores } from './vistas/creadores.js';
import { abrir, fichaAbierta, cerrarFicha, montarFicha } from './vistas/ficha.js';
import { CMP, abrirDuelo, montarDuelo } from './vistas/duelo.js';
import { manAPersona, abrirAlta, editLeer, EDITS, aplicarEdit, abrirEditor, montarAltaEditor } from './vistas/alta-editor.js';
import { pintarHome, montarHome } from './vistas/home.js';
import { cargarVista, vistaCargada, precargarEnReposo, VISTAS_PEREZOSAS } from './vistas/perezosas.js';
import { esqueleto, barra, errorBloque } from './ui/esqueleto.js';
import { KAL_CARA } from './ui/kal-cara.js';
import { montarMiClave, abrirMiClave } from './vistas/mi-clave.js';
import { montarMiCuenta, abrirMiCuenta } from './vistas/mi-cuenta.js';
import { SEL, pintarSug, pintarSel, proyectar, pintarCamps, montarCampanas, terminarEdicion } from './vistas/campanas.js';
import { pintarCampana, montarCampana, abrirCampanaVista, campanaVista } from './vistas/campana.js';
import { montarRecordatorios, abrirRecordar, fichaParaRecordar, nombreFicha } from './vistas/recordatorios.js';
import { montarResponsables } from './vistas/responsables.js';
import { montarHistoriales, enfocarNota } from './vistas/historial.js';
import { montarFavoritos, recientes } from './vistas/favoritos.js';
import { montarBandeja, avisosDeBandeja } from './vistas/bandeja.js';
import { VISTA_EQUIPO } from './calculo/responsables.js';
import { montarResumenMiDia } from './vistas/midia-resumen.js';
// S53: "Copiar enlace" y los enlaces públicos. Los montan S54, S55 y S57; acá llega para el puente de pruebas.
import { montarEnlacePublico } from './ui/enlace-publico.js';
import { SC_SEL, SC_TRAMOS, scPropuestas, scAbrirPropuesta, scBrief, scCandidatos, scCosto, scAlcance, scProponer, scPintar,
  scVerPropuesta, scGuardarYa, scGuardadoProgramado, scSinGuardar, pintarScout, montarScouting, scActual, scFundir } from './vistas/scouting.js';

/* ================= LAS VISTAS DE vistas/ =================
   Cada una engancha sus listeners y pinta lo fijo en su montar…(), igual que el sonido (en
   ui/sonido.js). Se montan en el orden que
   tenía su código acá: los manuales y las ediciones entran a P en montarAltaEditor, antes de
   que Crear campaña llene sus selectores, y el Home y Creadores se montan más abajo, donde
   estaban. */
montarSonido();
// El aviso al cerrar la pestaña (solo en B) pregunta también con un guardado de Scouting programado o con un cambio de
// la propuesta abierta que no se pudo guardar (mejoras, 2026-11-18), y no cuando recarga el propio Radar.
montarGuardado({ programado: scGuardadoProgramado, sinGuardar: scSinGuardar, aProposito: recargaAProposito, activo: esB });
montarAcciones();
montarSinDato();
montarAvisos();        // S44: los avisos breves de B
montarBotonDeshacer(); // 2026-11-17: "Deshacer" siempre a la vista en la barra de B (el historial de la sesión)
montarCamposNum();     // revisión 2026-11-16 #6: en B, los montos y cantidades se leen con punto de miles
montarFicha();
montarCapas();        // 2026-11-17: Escape y Tab de la ficha, #cmpw, #nfow y #propw (ui/capa.js)
montarDuelo();
montarAltaEditor();

/* ================= CAMPAÑAS ================= */
montarCampanas();
montarCampana();      // S38: la vista de una campaña, tipo Lefty (solo en B)
montarResponsables(); // S81: el selector "Responsables" de la campaña y de la propuesta (solo en B)
montarHistoriales();  // S86: los clics del Historial (notas y cambios) de cada ficha (solo en B)

/* ================= RECORDATORIOS (S89, solo en B) =================
   La ficha abierta, para la tecla H y "Recordarme sobre…" de ⌘K: la del creador (encima de todo), la campaña a la
   vista o la propuesta abierta en Scouting (ya guardada). */
montarRecordatorios({ fichaActual: () => {
  const p = fichaAbierta();
  if (p) return { tipo: 'persona', id: p };
  if (vistaActual === 'campana' && campanaVista()) return { tipo: 'campana', id: String(campanaVista()) };
  const x = vistaActual === 'scout' ? scActual() : null;
  return x && x.id != null ? { tipo: 'propuesta', id: x.id } : null;
} });

/* ================= FAVORITOS (S91, solo en B) =================
   La misma ficha abierta que usa H (fichaParaRecordar) para la tecla S; abrir uno de la barra o del menú; "Ver todos"
   abre ⌘K, donde van primero. abrirPaleta se declara más abajo (con ⌘K): se usa recién al apretar. */
/** Abre una ficha: un creador, una campaña o una propuesta (favoritos y, desde S92, un aviso de la bandeja). */
const irAFicha = async ({ tipo, id }) => {
  cerrarMas();
  if (tipo === 'persona') { abrir(id); return; }
  cerrarFicha();
  if (tipo === 'campana') { await abrirCampanaVista(id); return; }
  const x = scPropuestas().find(y => String(y.id) === String(id));
  await irA('scout');
  if (x) scAbrirPropuesta(x);
};
montarFavoritos({
  fichaActual: () => fichaParaRecordar(),
  ir: irAFicha,
  verTodos: () => { cerrarMas(); abrirPaleta(); },
});
// S92: la campana de avisos y su bandeja (solo en B)
montarBandeja({ ir: irAFicha });

/* ================= HOME ================= */
montarHome();
montarResumenMiDia();   // S88: el número de vencidos en la barra y la línea de Mi día del Home (solo en B)


/* ================= SCOUTING ================= */
montarScouting();
// Auditoría de fiabilidad (2026-11-18): "Salir" guarda ya lo programado de la propuesta y espera lo que se está
// guardando, mientras todavía hay sesión (arranque.js lo corre con tope, antes de signOut).
antesDeSalir(() => Promise.all([scGuardarYa(), guardadosPendientes()]));

/* ================= LAS VISTAS QUE CARGAN APARTE (S46) =================
   Audiencia, Estadística, Reportes, Más (Ajustes, Despacho, Auditoría), Eficiencia y Kal.AI no vienen con este
   archivo: irA pide su módulo la primera vez (vistas/perezosas.js) y ahí se monta. Lo que montarMas hacía al
   arrancar y no es de la pantalla (la sesión de actividad) se queda acá, en el mismo lugar. */
registrar('sesion');
iniciarActividad();
// Los "?" ([data-nfo]) abren la explicación de Estadística (abrirNfo), también los del Home.
document.body.addEventListener('click', e => {
  const n = e.target.closest('[data-nfo]');
  if (n) { e.stopPropagation(); cargarVista('est').then(m => m.abrirNfo(n.dataset.nfo)); }
});

/* Las poses de Kal.AI (KAL) viven en src/ui/kal.js y llegan con Kal.AI; la carita del botón, en ui/kal-cara.js. */

/* ---------- los números grandes suben en vez de aparecer ---------- */
// Medio segundo, una sola vez por render. Solo si el valor es numérico y no hay reduced-motion.
const CUENTA_RE = /^([^\d-]*)(-?[\d.,]+)([^\d]*)$/;
const animarNumeros = cont => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (document.documentElement.dataset.diseno === 'b') return;   // B no hace entradas animadas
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
// Cambiar de pestaña no carga nada: el dato ya está en memoria. Antes había un loader de 0,9 a
// 1,5 s por cambio, y con cinco personas navegando todo el día eran minutos de espera diarios.
const VISTAS = [['home','navHome','vHome'],['midia','navMiDia','vMiDia'],['camps','navCamps','vCamps'],
  ['camp','navCamps','vCamp'],['campana','navCamps','vCampana'],['busca','navBusca','vBusca'],['aud','navAud','vAud'],
  ['rep','navRep','vRep'],['est','navEst','vEst'],['cfg','navMas','vCfg'],
  ['scout','navScout','vScout'],['desp','navMas','vDesp'],['audit','navMas','vAudit'],
  ['efic','navMas','vEfic'],    // S33: Eficiencia (solo admin, solo en B)
  ['equipo','navMas','vEquipo'],    // S81: las responsabilidades de cada persona (solo admin, solo en B)
  ['clientes','navClientes','vClientes'],    // S58: el panel por cliente (solo en B)
  ['repfinal','navCamps','vRepFinal']];      // S57: el reporte final de una campaña (solo en B)
const mostrarVista = v => {
  VISTAS.forEach(([k,,vw]) => $(vw).classList.toggle('oculto', k !== v));
  // 2026-11-17: la barra es navegación (no pestañas): la sección que se ve lleva aria-current="page". "Más" no es una
  // sección: con una de las suyas abierta lleva data-actual (A lo marca; en B se marca el atajo de la barra)
  ['navHome','navMiDia','navCamps','navClientes','navBusca','navScout','navAud','navRep','navEst','navMas'].forEach(nb => {
    const mio = VISTAS.filter(x => x[1] === nb).some(x => x[0] === v);
    if (nb === 'navMas') $(nb).toggleAttribute('data-actual', mio);
    else if (mio) $(nb).setAttribute('aria-current', 'page');
    else $(nb).removeAttribute('aria-current');
  });
  document.querySelectorAll('[data-ir-b]').forEach(b => {
    if (b.dataset.irB === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('bLista').classList.toggle('oculto', v !== 'busca');
  $('masw').classList.toggle('oculto', v !== 'busca');
  window.scrollTo({top:0, behavior:'instant'});
};
// S46: qué módulo de vistas/cargadores.js necesita cada vista. Las que no están vienen con este archivo.
const VISTA_MODULO = { est: 'est', aud: 'aud', rep: 'rep', cfg: 'mas', desp: 'mas', audit: 'mas', efic: 'efic', equipo: 'equipo', clientes: 'clientes',
  midia: 'midia',   // S88
  repfinal: 'repfinal' };   // S57
// La primera vez que se abre una de esas vistas, se muestra y, mientras llega su código, en B lleva un esqueleto
// (S44). Si no llega (sin conexión, o un deploy nuevo borró el archivo viejo), en B lo dice ahí mismo con
// "Reintentar": con red recarga la página y vuelve a esta vista (ui/recarga-vista.js). Devuelve false si no se pudo.
const traerVista = async v => {
  const nombre = VISTA_MODULO[v];
  if (!nombre || vistaCargada(nombre)) return true;
  mostrarVista(v);
  const cont = $(VISTAS.find(x => x[0] === v)[2]);
  cont.querySelector(':scope > .vista-cargando')?.remove();
  const esq = esB() ? document.createElement('div') : null;
  if (esq) {
    esq.className = 'vista-cargando';
    esq.innerHTML = esqueleto('Cargando la vista…', [72, 48, 64, 40].map(a => `<div class="esq-linea">${barra(a + '%', 14)}</div>`).join(''));
    cont.prepend(esq);
  }
  try {
    await cargarVista(nombre);
    esq?.remove();
    return true;
  } catch (err) {
    console.error('No se pudo cargar la vista', v, err);
    if (esq) esq.innerHTML = errorBloque({ que: 'esta pantalla', clave: 'vista-' + nombre, accion: 'vista-reintentar' });
    return false;
  }
};
acciones({ 'vista-reintentar': () => reintentarVista(vistaActual, { irA }) });
let navegando = false;
let silencioso = false;     // S47: repintar por un cambio en vivo no cuenta como abrir la vista
let vistaActual = 'home';   // la vista que se ve: S30 la vuelve a pintar al cambiar A ↔ B
const irA = async (v, quien) => {
  if (navegando) return;
  if (v === 'clientes' && !esB()) v = 'home';   // S58: Clientes solo existe en B
  if (v === VISTA_EQUIPO.vista && !esB()) v = 'home';   // S81: Equipo solo existe en B (que sea de admin: permisos.js)
  if (v === 'midia' && !esB()) v = 'home';      // S88: Mi día solo existe en B
  if (v === 'repfinal' && !esB()) v = 'camps';  // S57: el reporte final solo existe en B
  v = vistaQueAbre(v);                          // S79: en B, una vista de admin manda al equipo al Home
  // S46: si es la primera vez que se abre una vista que carga aparte, se espera su código. Mientras tanto se puede
  // ir a otra: si cuando llega ya se está en otra vista, no se pinta. Con el código ya cargado, todo sigue igual
  // que antes, sin esperar nada.
  if (VISTA_MODULO[v] && !vistaCargada(VISTA_MODULO[v])) {
    vistaActual = v;
    if (!await traerVista(v) || vistaActual !== v || navegando) return;
  }
  const mod = VISTA_MODULO[v] ? vistaCargada(VISTA_MODULO[v]) : null;
  navegando = true;
  vistaActual = v;
  try {
  if (v !== 'camp') terminarEdicion();   // S68: salir de Crear campaña termina la edición de una campaña
  mostrarVista(v);
  if (v === 'home')  pintarHome();
  if (v === 'camps') pintarCamps();
  if (v === 'camp')  { pintarSug(); pintarSel(); }
  if (v === 'campana') pintarCampana();
  if (v === 'est')   mod.pintarEst();
  if (v === 'rep')   mod.repintarReporte();   // S39: el último reporte, con los botones de B o sin ellos
  if (v === 'cfg')   { mod.pintarCfg(); mod.gloPintar(); }
  if (v === 'desp')  mod.pintarDesp();
  if (v === 'audit') mod.pintarAudit();
  if (v === 'efic')  mod.pintarEficiencia();
  if (v === 'equipo') mod.pintarEquipo();
  if (v === 'midia') mod.pintarMiDia();
  if (v === 'clientes') mod.pintarClientes(quien);
  if (v === 'repfinal') mod.pintarReporteFinal();
  if (v === 'scout') pintarScout();
  if (!silencioso) registrar('vista', {vista: v});
  const cont = document.querySelector('#vHome:not(.oculto), #vDesp:not(.oculto), #vAudit:not(.oculto), #vEst:not(.oculto), #vCamp:not(.oculto)');
  if (cont) setTimeout(() => animarNumeros(cont), 60);
  if (v === 'aud') {
    mod.abrirAudiencia(quien);
  }
  } catch (err) { console.error('Error al abrir la vista', v, err); }
  finally { navegando = false; }
};
// Las vistas de vistas/ no importan main.js: cambian de vista con el irA de ui/navegacion.js,
// que llama a este.
fijarIrA(irA);
// 2026-11-17 (B): "Saltar al contenido", el primer Tab de la página, deja el foco en el título de la vista que se ve
// (o en su <main>): sin pasar por la barra lateral. Las vistas no se envuelven en nada (los E2E las buscan en el body).
const saltarAlContenido = () => {
  const vista = $(VISTAS.find(x => x[0] === vistaActual)?.[2] || 'vHome');
  const visible = el => el.getClientRects().length > 0;
  const destino = [...vista.querySelectorAll('h1, h2')].find(visible) || vista.querySelector('main') || vista;
  if (!destino.hasAttribute('tabindex')) destino.setAttribute('tabindex', '-1');
  destino.focus();
};
$('saltar').addEventListener('click', e => { e.preventDefault(); saltarAlContenido(); });
// S48: cada error que se registre lleva la vista que se veía y la versión (1.0-a o 1.0-b).
contextoErrores(() => ({ vista: vistaActual, version: `${VERSION}-${esB() ? 'b' : 'a'}` }));
// S79: lo que este rol no tiene queda marcado (el CSS de B lo esconde) y el botón del menú toma su nombre: "Más" o,
// para el equipo en B, "Mi cuenta". Antes de montarBarraB, que copia el nombre de cada sección a su título.
marcarPermisos();
rotularMenu();
document.addEventListener('radar:diseno', rotularMenu);
montarAtajosB(irA);
const alternarMenu = montarBarraB({ atajoMenu: textoAtajo(/** @type {any} */ (atajo('menu')), esMac()) });

/* ================= ATAJOS (S90, solo en B) =================
   Un solo keydown para los atajos de todo el Radar y de una ficha (ui/atajos.js, con las teclas de calculo/atajos.js).
   Acá, qué hace cada uno; "Recordarme" (H) lo registra vistas/recordatorios.js y "Buscar" (⌘ K), la paleta. Las
   secciones de la barra muestran su atajo en el tooltip. */
/** @param {string} v */
const irConAtajo = v => () => { sfx('nav'); cerrarFicha(); void irA(v); };
montarAtajos({
  menu: () => alternarMenu(),
  buscador: () => { cerrarFicha(); Promise.resolve(irA('busca')).then(() => $('q')?.focus()); },
  'ir-midia': irConAtajo('midia'),
  'ir-home': irConAtajo('home'),
  'ir-campanas': irConAtajo('camps'),
  'ir-scouting': irConAtajo('scout'),
  // N: la nota nueva del Historial de la ficha abierta (el creador, la campaña a la vista o la propuesta)
  nota: () => {
    const f = fichaParaRecordar();
    if (!f) return false;
    if (f.tipo === 'persona') {
      const sec = /** @type {HTMLDetailsElement | null} */ (document.getElementById('fhistsec'));
      if (sec) sec.open = true;
      enfocarNota($('fhist'));
    } else enfocarNota($(f.tipo === 'campana' ? 'cvHist' : 'scHist'));
  },
});
[['navHome', 'ir-home'], ['navMiDia', 'ir-midia'], ['navCamps', 'ir-campanas'], ['navScout', 'ir-scouting']]
  .forEach(([id, a]) => conAtajo($(id), a, $(id)?.querySelector('.lbl')?.textContent?.trim()));

// S30: al cambiar A ↔ B (src/diseno.js despacha `radar:diseno`) la vista visible se vuelve a pintar
// con el mismo irA, para que lo que el JS pinta distinto en B (esB(), ui/version.js) aparezca o
// desaparezca sin recargar. Creadores no se pinta en irA: se repinta aparte. Si la ficha estaba
// abierta se vuelve a abrir con el mismo creador, y el scroll de la página se queda donde estaba.
const repintarVista = async ({ registrarVista = true } = {}) => {
  const scroll = window.scrollY, ficha = fichaAbierta();
  silencioso = !registrarVista;
  try { await irA(vistaActual); } finally { silencioso = false; }
  if (vistaActual === 'busca') render();
  if (ficha && PID.has(ficha)) abrir(ficha, { repintar: true });
  window.scrollTo({ top: scroll, behavior: 'instant' });
};
document.addEventListener('radar:diseno', repintarVista);
// S45 (solo en B): el Radar abrió con la copia local y llegó la carga real. Se espera lo que se esté guardando,
// los datos se reemplazan por dentro (estado.js), se aplican las ediciones como al arrancar y la vista visible se
// vuelve a pintar igual que al cambiar A ↔ B, sin perder el lugar. `radar:datos` avisa que ya están al día.
// S47: los cambios en vivo de otra persona (solo en B) pasan por el mismo camino, sin contar la vista como abierta
// y, si hay un campo de esa campaña en foco, sin repintar (vistas/vivo.js).
// `nuevos` puede ser una función que los arma (S62): se llama recién después de esperar lo que se está guardando,
// que deja sus filas al día (datos/memoria.js, anotarFilas).
// 2026-11-17: un cambio en vivo de otra persona trae solo lo que cambió (`vivo`, adaptarVivo): se aplica sobre las
// mismas personas (actualizarVivo) y la vista abierta se repinta solo si muestra esas tablas (vistaAfectada); si no,
// queda como está (se pinta entera al volver a abrirla), salvo la ficha abierta de una persona a la que le cambió el
// historial.
const aplicarDatos = async (nuevos, { repintar = true, registrarVista = true } = {}) => {
  await guardadosPendientes();
  const abierta = scActual();
  const datos = typeof nuevos === 'function' ? nuevos() : nuevos;
  if (datos.vivo) {
    const tocadas = actualizarVivo(datos, new Set(abierta ? [abierta] : []));
    scFundir();
    if (repintar) await repintarSiToca(datos.tablas, tocadas);
    document.dispatchEvent(new CustomEvent('radar:datos'));
    return;
  }
  reemplazarDatos(datos, new Set(abierta ? [abierta] : []));
  P.forEach(aplicarEdit);
  scFundir();
  // S46: los cachés de Audiencia solo existen si ya se abrió; los de Estadística se botan solos (versionP).
  invalidarFitER();
  vistaCargada('aud')?.invalidarCachesER();
  if (repintar) await repintarVista({ registrarVista });
  document.dispatchEvent(new CustomEvent('radar:datos'));
};
/** @param {string[]} tablas @param {Set<string>} tocadas */
const repintarSiToca = async (tablas, tocadas) => {
  if (vistaAfectada(vistaActual, tablas)) { await repintarVista({ registrarVista: false }); return; }
  const ficha = fichaAbierta();
  if (ficha && tocadas.has(ficha) && PID.has(ficha)) abrir(ficha, { repintar: true });
};
alActualizarDatos(nuevos => aplicarDatos(nuevos));
montarVivo((nuevos, o = {}) => aplicarDatos(nuevos, { ...o, registrarVista: false }));
/* ---------- el buscador global de B (S41): Ctrl o ⌘ + K ----------
   ui/paleta.js pinta la paleta y maneja el teclado; acá está qué se busca y qué abre cada resultado. Las
   vistas y acciones son las secciones de la barra y los atajos del "+" del Home (Auditoría y Eficiencia,
   solo para admin). `claves`: otras palabras con que alguien las buscaría. S79: en B, cada quien ve las que su rol
   puede abrir (vistasQueVe). */
const vistasPaleta = () => vistasQueVe([
  // S89: con una ficha abierta, "Recordarme sobre…" esa ficha (va primero: es lo que se busca con ella a la vista)
  ...(fichaParaRecordar() ? [{ id: 'recordar', titulo: 'Recordarme sobre…', sub: nombreFicha(/** @type {any} */ (fichaParaRecordar())),
    claves: 'recordatorio recordar recuerdame despues luego mas tarde avisar', atajo: 'recordar' }] : []),
  { id: 'home', titulo: 'Home', sub: 'Tus campañas y las alertas', claves: 'inicio', atajo: 'ir-home' },
  ...(esB() ? [{ id: 'midia', titulo: 'Mi día', sub: 'Lo que te toca hoy', claves: 'mio tareas vencidas pendientes hoy semana', atajo: 'ir-midia' }] : []),
  { id: 'busca', titulo: 'Creadores', sub: 'Buscar y filtrar la base', claves: 'influencers perfiles buscar', atajo: 'buscador' },
  { id: 'camps', titulo: 'Campañas', sub: 'La lista y el calendario', claves: 'calendario', atajo: 'ir-campanas' },
  ...(esB() ? [{ id: 'clientes', titulo: 'Clientes', sub: 'Resultados por cliente o marca', claves: 'marcas marca cliente panel' }] : []),
  { id: 'camp', titulo: 'Crear campaña', sub: 'El brief y a quién invitamos', claves: 'nueva campana brief' },
  { id: 'scout', titulo: 'Scouting', sub: 'Las propuestas para clientes', claves: 'propuestas', atajo: 'ir-scouting' },
  { id: 'nueva-propuesta', titulo: 'Nueva propuesta', sub: 'Scouting para un cliente', claves: 'crear propuesta' },
  { id: 'alta', titulo: 'Agregar creador', sub: 'A mano, a la base del equipo', claves: 'nuevo creador alta' },
  { id: 'aud', titulo: 'Audiencia', sub: 'El informe de audiencia', claves: 'publico' },
  { id: 'est', titulo: 'Estadística', sub: 'Preguntas y rendimiento', claves: 'rendimiento graficos' },
  { id: 'rep', titulo: 'Reportes', sub: 'Campañas, cartera y costos', claves: 'informes' },
  { id: 'desp', titulo: 'Seguimiento de despacho', sub: 'Qué se envió y a quién', claves: 'envios' },
  { id: 'cfg', titulo: 'Ajustes y fórmulas', sub: 'Las constantes del cálculo', claves: 'configuracion' },
  ...(esAdmin() ? [
    { id: 'audit', titulo: 'Auditoría', sub: 'Quién usa la plataforma', claves: 'actividad uso' },
    { id: 'efic', titulo: 'Eficiencia', sub: 'El uso del equipo', claves: 'metricas' }] : []),
  // S90: la hoja de atajos (la misma de "?" y de "Atajos y ayuda" del menú)
  ...(esB() ? [{ id: 'atajos', titulo: 'Atajos de teclado', sub: 'Todos los atajos y el interruptor de los de una tecla',
    claves: 'teclado teclas atajos ayuda shortcuts', atajo: 'ayuda' }] : []),
  ...(esB() ? [{ id: VISTA_EQUIPO.vista, titulo: 'Equipo', sub: 'Qué tiene a cargo cada persona', claves: 'responsables responsabilidades asignados tareas personas' }] : []),
]);
const abrirPaleta = montarPaleta({
  // S91: con los favoritos (T.favoritos) y los recientes de este aparato, que van primero con la consulta vacía
  fuentes: () => ({ creadores: P, campanas: todasCampanas(), propuestas: scPropuestas(), vistas: vistasPaleta(),
    favoritos: esB() ? T.favoritos : [], recientes: esB() ? recientes() : [] }),
  alElegir: async e => {
    if (e.id === 'recordar') { const f = fichaParaRecordar(); if (f) abrirRecordar(f); return; }
    if (e.id === 'atajos') { abrirAyuda(); return; }
    sfx('nav');
    if (e.tipo === 'creador') { abrir(String(e.id)); return; }
    cerrarFicha();
    if (e.tipo === 'campana') { await abrirCampanaVista(String(e.id)); return; }
    if (e.tipo === 'propuesta') {
      const x = scPropuestas().find(y => y.id === e.id);
      await irA('scout');
      if (x) scAbrirPropuesta(x);
      return;
    }
    if (e.id === 'nueva-propuesta') { await irA('scout'); $('scCli')?.focus(); return; }
    if (e.id === 'alta') { await irA('busca'); abrirAlta(); return; }
    await irA(String(e.id));
  },
});
const navSfx = f => () => { sfx('nav'); f(); };
$('navHome').onclick  = navSfx(() => irA('home'));
$('navCamps').onclick = navSfx(() => irA('camps'));
$('navClientes').onclick = navSfx(() => irA('clientes', 'lista'));   // S58: solo se ve en B
$('navBusca').onclick = navSfx(() => irA('busca'));

$('navRep').onclick   = navSfx(() => irA('rep'));
$('navEst').onclick   = navSfx(() => irA('est'));
$('navScout').onclick = navSfx(() => irA('scout'));
$('navAud').onclick   = navSfx(() => irA('aud'));
// el menú "Más" agrupa lo secundario y las preferencias. Desde el 2026-11-17, con el teclado (ui/menu.js): cerrado es
// inert, al abrirlo el foco entra, Escape lo cierra y el foco vuelve a #navMas o a #quien (al que lo abrió). Una entrada
// que lo cierra con el foco adentro deja el foco en ese botón antes de abrir su diálogo: al cerrarlo, vuelve ahí.
const MENU = crearMenu({ doc: document, menu: $('menuMas'), botones: [$('navMas'), $('quien')], junto: [$('navPrincipal')] });
const cerrarMas = () => { if (MENU.abierto()) MENU.cerrar(); };
$('bExportar').onclick = e => { e.stopPropagation(); cerrarMas(); cargarVista('mas').then(m => m.abrirExportar()); };
// S65: "Cambiar mi contraseña" (en A y en B)
montarMiClave();
$('bClave').onclick = e => { e.stopPropagation(); cerrarMas(); abrirMiClave(); };
// S76: "Código y sesiones" (código de verificación y "Cerrar mis otras sesiones"), en A y en B
montarMiCuenta();
$('bCuenta').onclick = e => { e.stopPropagation(); cerrarMas(); abrirMiCuenta(YO.email); };
$('bImportar').onclick = e => { e.stopPropagation(); cerrarMas(); cargarVista('mas').then(m => m.abrirImportar()); };
$('quien').onclick = e => { e.stopPropagation(); if (!MENU.abierto()) { MENU.abrir($('quien')); sfx('nav'); } };
$('navMas').onclick = e => { e.stopPropagation();
  MENU.alternar($('navMas'));
  sfx(MENU.abierto() ? 'nav' : 'click'); };
document.addEventListener('click', e => {
  if (!e.target.closest('#menuMas') && !e.target.closest('#navMas') && !e.target.closest('#quien')) cerrarMas(); });
document.addEventListener('keydown', MENU.tecla);
$('menuMas').addEventListener('focusout', MENU.salida);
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
// S46: Kal.AI (vistas/kalai.js y sus poses) llega recién al abrirlo. Acá quedan el botón de la barra y su carita.
const abrirKal = modo => cargarVista('kalai').then(m => m.tutAbrir(modo));
$('bTut').onclick = () => abrirKal('pregunta');
$('bTut').querySelector('.pt').style.backgroundImage = `url("${KAL_CARA}")`;
$('bTut').querySelector('.pt').style.backgroundPosition = '50% 46%';
$('bTut').querySelector('.pt').style.backgroundSize = '100%';
$('bTutM').onclick = e => { e.stopPropagation(); cerrarMas(); abrirKal('recorrido'); };
const abrirAyuda = montarAyuda({ abrirTutorial: () => abrirKal('recorrido') });   // S66: el "?" de B, con su "Ver el tutorial guiado"
// S75: y desde el menú Más (en el celular, la única forma de abrirla)
$('bAyudaM').onclick = e => { e.stopPropagation(); cerrarMas(); abrirAyuda(); };
// S79: el manual también desde el menú (un enlace: se abre aparte y el menú se cierra)
$('bManualM').addEventListener('click', () => cerrarMas());
$('bIntro').onclick = e => { e.stopPropagation(); cerrarMas(); repetirIntro(); };
$('bIntroModo').onclick = e => {
  e.stopPropagation();
  INTRO_MODO = INTRO_MODOS[(INTRO_MODOS.indexOf(INTRO_MODO) + 1) % 3];
  store.setTexto('radar_intro_modo', INTRO_MODO);
  pintarIntroModo(); sfx('tick');
};
pintarIntroModo();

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
  // lista. Los datos ya llegaron (la carga real, con su progreso, la hace arranque.js), así que
  // acá no hay nada que esperar ni mensajes de carga de adorno.
  $('vHome').dataset.visto = '1'; pintarHome();
})();

// S46: con el Home pintado, las vistas más usadas se piden cuando el navegador queda libre (Kal.AI y Reportes
// no: esperan a que alguien las abra). En el build de test ya vienen en este archivo (cargadores-test.js) y se
// montan todas al tiro, como antes de S46, para que el puente de pruebas las encuentre listas.
if (import.meta.env.MODE === 'test') VISTAS_PEREZOSAS.forEach(cargarVista);
else {
  precargarEnReposo(modulosQueVe(['est', 'aud', 'mas']));   // S79: al equipo, en B, solo Audiencia (2026-11-16)
  if (esB()) precargarEnReposo(['midia']);                 // S88: Mi día es de todos los días
}
// "Reintentar" de una vista que no llegó recargó la página (ui/recarga-vista.js): se vuelve a esa vista.
const volverA = vistaTrasRecarga({ validas: Object.keys(VISTA_MODULO) });
if (volverA) void irA(volverA.vista, volverA.quien);

// Puente de pruebas: solo existe en el build de test (vite build --mode test). Es un eval
// directo, así que ve las variables de este módulo y lo que importa de estado.js, vistas/,
// calculo/ y ui/ (P, CFG, abrir, tramoDe, esc…); con minify: false el bundler no les cambia el
// nombre, y si dos chocan, conserva el que importa este módulo. En producción la condición es
// falsa en tiempo de build y la línea desaparece: un test revisa que dist/index.html no traiga
// __radar ni eval(. Ver "Cómo probar" en CLAUDE.md.
// Lo que usan los E2E y nadie más en este módulo también se importa, y se nombra en la línea de
// abajo para que ESLint no lo cuente como sin usar. En producción desaparece igual.
// scripts/puente-libres.test.js exige que cada nombre de esa línea lo use algún E2E, y scripts/puente-libres.mjs (en la
// CI) que cada nombre que usan los E2E esté declarado tal cual en el build de test.
if (import.meta.env.MODE === 'test') void [D, vaciarActividad, vaciarErrores, actividadDeSesion, actividadTiempo, carta, filtrar, CMP, abrirDuelo,
  manAPersona, guardadosPendientes, scGuardarYa, prepararPersona, agregarPersona, abrirAlta, editLeer, EDITS,
  aplicarEdit, abrirEditor, erDesdePct, SC_SEL, SC_TRAMOS, scBrief, scCandidatos, scCosto, scAlcance,
  scProponer, scPintar, scVerPropuesta, SEL, proyectar, urlSegura, sinAc, pf, p0, tramoDe, ER_BINS, erBin,
  percentilEmp, Phi, mediana, logStats, SC_TOPE_CANJE, P, PID, CFG, F, recalcER, fitER, alcEsp, cpsLeer, abrir,
  cargar, abrirCampanaVista, avisar, duracionAvisos, entradasDeshacer, suscripcionVivo, vivoPendiente,
  avisosRecientes, montarEnlacePublico, avisosDeBandeja];
if (import.meta.env.MODE === 'test') window.__radar = src => eval(src);
// 2026-11-16: sin el interruptor "Diseño clásico" de Ajustes, cambiarDiseno (pruebas/radar.mjs) cambia A ↔ B a mitad de
// un test con elegirDiseno, que vive en el archivo de entrada (con arranque.js). Nombrarla en el void de arriba no
// alcanza: el bundler no trae de otro archivo lo que nadie usa. Por eso va pegada al puente, también solo en el build
// de test (en producción la línea desaparece, como la de arriba).
if (import.meta.env.MODE === 'test') window.__radar.elegirDiseno = elegirDiseno;
