// Creadores: el buscador, las etiquetas y los filtros, la grilla de plantillas (o la lista) y el
// paginador.
// Este es el archivo de entrada de la vista (main.js y las otras vistas importan de acá): engancha sus controles
// (montarCreadores); cada parte vive en vistas/creadores/:
//   * busqueda.js: el texto, las etiquetas, el rango de seguidores, filtrar y lo que comparten las partes;
//   * resultados.js: la plantilla (carta, badges, d1), render y el paginador;
//   * seleccion.js: armar una campaña desde la búsqueda y la selección en lote con su barra;
//   * guardados.js: los filtros guardados.
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { cargar } from '../ui/cargar.js';
import { acciones } from '../ui/acciones.js';
import { leerCampoNum } from '../ui/campos-num.js';
import { rangoTramo } from '../calculo/personas.js';
import { F } from '../app/estado.js';
import { registrar } from '../datos/actividad.js';
import { abrir } from './ficha.js';
import { opcionesConConteo } from './scouting.js';
import { abrirCampanaVista } from './campana.js';
import { irAPagina, primeraPagina, resultados, renderPronto, renderYa, pintarTags, pintarAtajos } from './creadores/busqueda.js';
import { render } from './creadores/resultados.js';
import { elegir, armarCrear, armarSalir, armarToggle, destinoCamp, montarLote } from './creadores/seleccion.js';
import { montarGuardados } from './creadores/guardados.js';

export { carta, badges, d1, render } from './creadores/resultados.js';
export { ciudadesTop, filtrar, sincronizarTags, primeraPagina } from './creadores/busqueda.js';
export { armarEnCampana } from './creadores/seleccion.js';

/* ================= CONTROLES ================= */
const q = $('q');
// Una búsqueda es una consulta, no una tecla: se cuenta cuando pasa un segundo sin escribir o
// cuando el campo pierde el foco, y solo si el texto no está vacío y cambió desde la última vez.
// Además alguien tiene que haber escrito desde la última vez que se miró la caja: el alta
// manual, por ejemplo, deja ahí el usuario nuevo, y entrar y salir después no es una búsqueda.
let qEspera, qContada = '', qEscrita = false;
const contarBusqueda = () => {
  const t = q.value.trim(), escrita = qEscrita;
  qEscrita = false;
  if (!escrita || !t || t === qContada) return;
  qContada = t;
  registrar('busqueda');          // sin el texto: lo que se busca puede ser un nombre
};

// Las etiquetas, el buscador y los controles de la vista. main.js lo monta donde estaban los
// controles: los selectores de comuna y de contenido cuentan a los manuales y las ediciones.
export const montarCreadores = () => {
  acciones({
    // Los íconos de las redes en la plantilla abren la red en otra pestaña y nada más: ni la ficha
    // ni, por ejemplo, el cierre del menú "Más". Lo hacía un onclick en línea.
    red: (el, e) => e.stopPropagation(),
    // armar una campaña desde la búsqueda (S34)
    elegir: (el, e) => { e.stopPropagation(); elegir(el.dataset.id); },
    armarCancelar: () => { sfx('menos'); const id = armarSalir(); if (id) abrirCampanaVista(id); },
    armarCrear,
    // los atajos del rango de seguidores: los cortes de tramoDe
    segAtajo: el => { const r = rangoTramo(/** @type {any} */ (el.dataset.tramo)); ponerRango(r.desde, r.hasta); },
    segLimpiar: () => ponerRango(null, null),
  });
  pintarTags();
  montarGuardados();
  montarLote();
  // S84: "Ocultar los que ya están en esta campaña" al agregar creadores a una campaña
  $('armarBarra').addEventListener('change', e => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.hasAttribute('data-armar-ocultar')) return;
    const dest = destinoCamp();
    F.ocultarEn = t.checked && dest ? { tipo: 'campana', id: String(dest.id), nombre: dest.nombre || '' } : null;
    primeraPagina(); sfx(t.checked ? 'tick' : 'menos'); render();
    /** @type {HTMLElement | null} */ ($('armarBarra').querySelector('[data-armar-ocultar]'))?.focus({ preventScroll: true });
  });
  $('bArmarCamp').onclick = armarToggle;
  // El rango de seguidores (S34): desde / hasta, con los atajos Nano, Micro, Macro y Celebrity.
  const leerRango = () => {
    // "50.000" son cincuenta mil (leerCampoNum, revisión 2026-11-16 #6)
    const n = el => { const v = Math.floor(leerCampoNum(el)); return Number.isFinite(v) && v >= 0 ? v : null; };
    F.segDesde = n($('fSegDesde')); F.segHasta = n($('fSegHasta'));
    primeraPagina(); pintarAtajos(); render();
  };
  const ponerRango = (desde, hasta) => {
    $('fSegDesde').value = desde ?? ''; $('fSegHasta').value = hasta ?? '';
    sfx('tick'); leerRango();
  };
  ['fSegDesde', 'fSegHasta'].forEach(id => {
    $(id).addEventListener('change', leerRango);
    $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); leerRango(); } });
  });
  q.addEventListener('input', () => { F.q = q.value.trim(); primeraPagina(); renderPronto(); qEscrita = true;
    // con la caja vacía se terminó esa consulta: volver a buscar lo mismo es otra
    if (!F.q) qContada = '';
    clearTimeout(qEspera); qEspera = setTimeout(contarBusqueda, 1000); });
  q.addEventListener('blur', () => { clearTimeout(qEspera); contarBusqueda(); });
  // UX-7 (S117): en el celular (bajo 700 px) los filtros ocupan la pantalla y los resultados quedaban abajo, tapados por
  // el teclado: Buscar (o Enter, la tecla "Ir" del teclado) lleva al título de los resultados, con el foco ahí, y así
  // el teclado se cierra. En el computador el foco sigue en la caja, para seguir escribiendo.
  const irAResultados = () => {
    if (!matchMedia('(max-width:699.98px)').matches) return false;
    const t = $('rtit');
    // la barra de arriba es sticky en el celular: el título queda justo debajo de ella, no tapado
    const arriba = document.querySelector('header')?.getBoundingClientRect().bottom || 0;
    window.scrollTo({ top: window.scrollY + t.getBoundingClientRect().top - arriba - 12 });
    t.focus({ preventScroll: true });
    return true;
  };
  q.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    renderYa();
    // S40: Enter busca; abre la ficha solo si hay un único resultado
    if (resultados().length === 1) abrir(resultados()[0].id); else irAResultados();
  });
  $('bBuscar').onclick = async () => {
    F.q = q.value.trim(); primeraPagina();
    await cargar([['Buscando en la base', F.q ? '"'+F.q+'"' : 'toda la cartera']], renderYa);
    if (F.q && resultados().length === 1) abrir(resultados()[0].id); else if (!irAResultados()) q.focus();
  };
  $('orden').onchange = e => { F.orden = e.target.value; primeraPagina(); render(); };
  // Comuna (dónde vive) y tipo de contenido (nicho declarado): son listas largas, así que van
  // como selector y no como etiqueta.
  (() => {
    const porNombre = (a, b) => a.localeCompare(b, 'es');
    $('fComuna').innerHTML = opcionesConConteo(p => p.comuna, 'Todas las comunas', porNombre);
    $('fNicho').innerHTML = opcionesConConteo(p => p.contacto?.nicho, 'Todo el contenido', porNombre);
    $('fComuna').onchange = e => { F.comunaSel = e.target.value; primeraPagina(); render(); sfx('tick'); };
    $('fNicho').onchange  = e => { F.nichoSel  = e.target.value; primeraPagina(); render(); sfx('tick'); };
  })();
  $('masw').addEventListener('click', e => {
    const b = e.target.closest('[data-pg]'); if (!b || b.disabled) return;
    irAPagina(+b.dataset.pg); sfx('click'); render();
    const r = $('rtit').getBoundingClientRect();
    if (r.top < 0 || r.top > innerHeight*0.5)
      $('rtit').scrollIntoView({block:'start', behavior:'smooth'});
  });
  $('bLista').onclick = e => {
    const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? 'Vista plantillas' : 'Vista lista';
    render();
  };
  document.querySelectorAll('table.lst th[data-s]').forEach(th => th.onclick = () => {
    F.orden = th.dataset.s; $('orden').value = F.orden; primeraPagina(); render(); });
};
