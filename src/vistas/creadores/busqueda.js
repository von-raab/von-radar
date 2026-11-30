// Creadores (vistas/creadores.js): la búsqueda. El texto del buscador, las etiquetas de red, el rango de seguidores y
// el filtro (filtrar). También lo que comparten las partes de la vista: la página a la vista, los resultados de la
// última búsqueda y cómo pedir un repintado (repintar), sin que las partes se importen en círculo.
import { esc, sinAc } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { RED, logo } from '../../ui/redes.js';
import { TRAMO_ORDEN, TRAMO_LBL, rangoTramo, rangoDeTramos } from '../../calculo/personas.js';
import { P, F } from '../../app/estado.js';

/* ---------- lo que comparten las partes de Creadores ----------
   La página y los resultados viven acá y se leen y cambian con estas funciones: un módulo no puede reasignar la
   variable de otro. render vive en resultados.js, que importa este módulo y las demás partes; ellas repintan con
   repintar() y resultados.js entrega su render al cargarse (fijarRender), como irA en ui/navegacion.js. */
// PAG es la página a la vista (de a POR_PAGINA, resultados.js); ULT, los resultados de la última búsqueda, ya ordenados.
let PAG = 1, ULT = [];
export const pagina = () => PAG;
export const irAPagina = n => { PAG = n; };
// La primera página de resultados, para quien cambia los filtros desde otra vista (el alta, el
// inventario, Kal.AI): PAG es de este módulo y no se puede reasignar desde afuera.
export const primeraPagina = () => { PAG = 1; };
export const resultados = () => ULT;
export const anotarResultados = r => { ULT = r; };
let pintar = () => {};
/** @param {() => void} f el render de resultados.js */
export const fijarRender = f => { pintar = f; };
export const repintar = () => pintar();
// Pintar en cada tecla es filtrar, ordenar y dibujar la cartera entera cinco veces para
// escribir "maria". Se pinta cuando la persona deja de escribir; el que aprieta Enter o el
// botón no espera esa quinta de segundo: renderYa cancela lo pendiente y pinta al tiro.
let qPintar;
export const renderPronto = () => { clearTimeout(qPintar); qPintar = setTimeout(repintar, 200); };
export const renderYa = () => { clearTimeout(qPintar); repintar(); };

/* ================= BÚSQUEDA ================= */
// ciudadesTop, las etiquetas (ETQ) y los tramos se calculan al importar el módulo, con la base
// recién fundida: antes de que entren los manuales, como cuando todo estaba en main.js.
export const ciudadesTop = Object.entries(P.reduce((a,p) => {
  const c = p.ciudades?.[0]?.[0]; if (c) a[c] = (a[c]||0)+1; return a; }, {}))
  .sort((a,b) => b[1]-a[1]).map(x => x[0]);
// Las etiquetas a la vista son las de red (S34). Las de flag no están: el equipo no las usa acá (los mismos filtros
// siguen en Campañas y Despacho; "Listos para despachar" lo pone Kal.AI). Desde el 2026-11-17 tampoco las de tramo: la
// categoría es una sola fila, los atajos del rango de seguidores (Nano, Micro, Macro, Celebrity), con los mismos cortes
// de tramoDe. Las etiquetas se pintan una vez: así una tecla no las toca.
export const ETQ = Object.keys(RED).filter(r => P.some(p => p.redes.includes(r)));
// los tramos que tiene alguien, para aplicar un filtro guardado (fgOpciones)
export const TRAMOS = TRAMO_ORDEN.filter(k => P.some(p => p.tramo === k));
export const pintarTags = () => {
  const cont = $('tags');
  if (cont.dataset.pintadas) return;
  cont.dataset.pintadas = '1';
  if (F.flag.size) F.flag.clear();   // un flag activo no puede quedar filtrando sin su botón
  cont.innerHTML = ETQ.map(r => `<button class="tag" aria-pressed="false" data-t="red" data-v="${esc(r)}">
    ${logo(r)}${esc(RED[r])}</button>`).join('');
  cont.querySelectorAll('.tag').forEach(b => b.onclick = () => {
    const set = F[b.dataset.t], v = b.dataset.v, on = b.getAttribute('aria-pressed') === 'true';
    b.setAttribute('aria-pressed', String(!on)); on ? set.delete(v) : set.add(v);
    primeraPagina();
    repintar();
  });
  sincronizarTags();
};
// Deja los botones de etiqueta como están los filtros (los pone Kal con "Llévame ahí").
export const sincronizarTags = () => document.querySelectorAll('#tags .tag').forEach(b =>
  b.setAttribute('aria-pressed', String(!!(F[b.dataset.t] && F[b.dataset.t].has(b.dataset.v)))));
// El atajo del rango de seguidores queda apretado cuando el rango es justo el de su tramo.
export const pintarAtajos = () => document.querySelectorAll('#fSeg [data-tramo]').forEach(b => {
  const r = rangoTramo(/** @type {any} */ (b.dataset.tramo));
  b.setAttribute('aria-pressed', String(F.segDesde === r.desde && F.segHasta === r.hasta));
});
// La categoría es el rango (2026-11-17): un tramo que llegó a F por otro lado (el inventario de Estadística) se vuelve
// su rango, con los campos y el atajo a la vista. Si ya había un
// rango, manda ese. Nunca queda un tramo filtrando sin su botón.
export const tramoComoRango = () => {
  if (!F.tramo.size) return;
  const r = F.segDesde == null && F.segHasta == null ? rangoDeTramos(F.tramo) : null;
  F.tramo.clear();
  if (r) { F.segDesde = r.desde; F.segHasta = r.hasta; }
  $('fSegDesde').value = F.segDesde ?? ''; $('fSegHasta').value = F.segHasta ?? '';
  pintarAtajos();
};
// El texto donde busca el buscador se arma UNA vez por persona y queda guardado en p._txt:
// normalizar las 6.504 en cada tecla costaba más que pintar los resultados. Se borra cuando la
// plantilla cambia (el editor) y se vuelve a armar en la búsqueda siguiente.
const txtBusca = p => p._txt != null ? p._txt : (p._txt = sinAc([p.u, p.nom,
  p.cuentas.map(c=>c.u).join(' '),
  (p.ciudades||[]).map(c=>c&&c[0]).join(' '), (p.paises||[]).map(c=>c&&c[0]).join(' '),
  p.labels, p.id, TRAMO_LBL[p.tramo], p.redes.map(r=>RED[r]).join(' '),
  p.comuna, p.contacto?.nicho].join(' ')));
export const filtrar = () => {
  // la consulta se normaliza una vez por búsqueda, no una vez por persona
  const pal = F.q ? sinAc(F.q).split(/\s+/) : null;
  return P.filter(p => {
    if (pal) {
      const t = txtBusca(p);
      if (!pal.every(w => t.includes(w))) return false;
    }
    if (F.red.size    && !p.redes.some(r => F.red.has(r))) return false;
    if (F.tramo.size  && !F.tramo.has(p.tramo)) return false;
    if (F.comunaSel && p.comuna !== F.comunaSel) return false;
    if (F.nichoSel && (p.contacto?.nicho || '') !== F.nichoSel) return false;
    if (F.flag.has('ficha') && !p.ficha_envio) return false;
    // el rango de seguidores (S34, B): los dos topes van incluidos
    if (F.segDesde != null && (p.seg || 0) < F.segDesde) return false;
    if (F.segHasta != null && (p.seg || 0) > F.segHasta) return false;
    return true;
  });
};
