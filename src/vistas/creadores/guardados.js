// Creadores (vistas/creadores.js): los filtros guardados (S42). El panel "Filtros guardados" de la barra de filtros,
// con aplicar, guardar, renombrar y borrar, cada uno con su "Deshacer". Lo puro (qué se guarda de F, cómo se vuelve a
// poner, el nombre) está en calculo/filtros.js; la red, en datos/filtros.js.
import { esc } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { RED } from '../../ui/redes.js';
import { sfx } from '../../ui/sonido.js';
import { acciones } from '../../ui/acciones.js';
import { TRAMO_LBL } from '../../calculo/personas.js';
import { serializarFiltros, aplicarFiltros, hayFiltros, mismosFiltros, validarNombre, resumenFiltros, categoriaComoRango,
  ordenarGuardados, NOMBRE_MAX } from '../../calculo/filtros.js';
import { F } from '../../app/estado.js';
import { leerFiltrosGuardados, guardarFiltro, renombrarFiltro, borrarFiltro } from '../../datos/filtros.js';
import { guardando } from '../../ui/guardado.js';
import { barra, esqueleto, errorBloque, marcarBien } from '../../ui/esqueleto.js';
import { avisar } from '../../ui/avisos.js';
import { textoAviso } from '../../calculo/avisos.js';
import { ETQ, TRAMOS, sincronizarTags, pintarAtajos, primeraPagina, renderYa } from './busqueda.js';

/* ---------- los filtros guardados (S42) ----------
   "Filtros guardados" en la barra de filtros abre un panel con los de quien entró (la RLS deja ver solo los
   propios): aplicar uno pinta la búsqueda al tiro, y cada uno se renombra o se borra ahí mismo. Al pie,
   "Guardar estos filtros…" pide un nombre. Se leen de la base la primera vez que se abre el panel. Lo puro
   (qué se guarda de F, cómo se vuelve a poner, el nombre) está en calculo/filtros.js. */
const FG = {
  /** @type {import('../../datos/filtros.js').FiltroGuardado[] | null} */ lista: null,
  cargando: false, errorLeer: false,
  /** @type {null | {que: 'guardar'} | {que: 'renombrar', id: number} | {que: 'borrar', id: number}} */ modo: null,
  error: '', ocupado: false,
  /** @type {string | null} */ borrador: null,   // lo escrito en el nombre, para no perderlo si la base dice que no
};
const fgAbierto = () => $('fGuardBtn').getAttribute('aria-expanded') === 'true';
// lo que existe hoy en la barra: lo guardado que ya no está (una comuna sin creadores) no se aplica
const fgOpciones = () => {
  const vals = id => [...$(id).options].map(o => o.value).filter(Boolean);
  return { redes: ETQ, tramos: TRAMOS, comunas: vals('fComuna'), nichos: vals('fNicho') };
};
const fgEtiquetas = { red: RED, tramo: TRAMO_LBL };
// lo guardado con la categoría como rango: un filtro de antes con tramos se aplica y se reconoce con su rango (2026-11-17)
const fgFiltros = f => categoriaComoRango(f.filtros);
const fgActivo = () => (FG.lista || []).find(f => mismosFiltros(F, fgFiltros(f)));
const fgCampo = (valor, etiqueta) => `<form class="fgform" data-fg-form novalidate>
    <input class="fginput" type="text" maxlength="${NOMBRE_MAX}" value="${esc(valor)}" aria-label="${esc(etiqueta)}"
      placeholder="Por ejemplo: Micro de Providencia" autocomplete="off" ${FG.error ? 'aria-invalid="true"' : ''}>
    <button class="pbtn" type="submit" ${FG.ocupado ? 'disabled' : ''}>${FG.ocupado ? 'Guardando…' : 'Guardar'}</button>
    <button class="pbtn sec" type="button" data-accion="fg-cancelar">Cancelar</button>
    ${FG.error ? `<p class="fgerror" role="alert">${esc(FG.error)}</p>` : ''}
  </form>`;
const fgFila = f => {
  const m = FG.modo;
  if (m && m.que === 'renombrar' && m.id === f.id)
    return `<li class="fgfila editando" data-id="${f.id}">${fgCampo(FG.borrador ?? f.nombre, `Nuevo nombre para ${f.nombre}`)}</li>`;
  if (m && m.que === 'borrar' && m.id === f.id)
    return `<li class="fgfila borrando" data-id="${f.id}"><span class="fgpregunta">¿Borrar <b>${esc(f.nombre)}</b>? Solo se borra el
      filtro, no los creadores.</span>
      <button class="pbtn peligro" type="button" data-accion="fg-borrar-si" data-id="${f.id}">Borrar</button>
      <button class="pbtn sec" type="button" data-accion="fg-cancelar">Cancelar</button></li>`;
  const activo = mismosFiltros(F, fgFiltros(f));
  return `<li class="fgfila" data-id="${f.id}">
    <button class="fgaplicar" type="button" data-accion="fg-aplicar" data-id="${f.id}" aria-current="${activo}">
      <b>${esc(f.nombre)}</b><span>${esc(resumenFiltros(f.filtros, fgEtiquetas))}</span></button>
    <button class="fgmini" type="button" data-accion="fg-renombrar" data-id="${f.id}" aria-label="Renombrar ${esc(f.nombre)}">Renombrar</button>
    <button class="fgmini" type="button" data-accion="fg-borrar" data-id="${f.id}" aria-label="Borrar ${esc(f.nombre)}">Borrar</button>
  </li>`;
};
export const pintarGuardados = () => {
  const caja = $('fGuard');
  const act = fgActivo();
  $('fGuardActivo').textContent = act ? `Aplicado: ${act.nombre}` : '';
  $('fGuardN').textContent = FG.lista && FG.lista.length ? String(FG.lista.length) : '';
  caja.classList.toggle('con-activo', !!act);
  if (!fgAbierto()) return;
  const menu = $('fGuardMenu');
  let cuerpo;
  // S44: mientras se leen, tres filas grises del alto de las de verdad; si falla, la frase con "Reintentar"
  if (FG.cargando) cuerpo = esqueleto('Cargando tus filtros…', `<ul class="fglista">${[['46%', '70%'], ['38%', '58%'], ['52%', '64%']]
    .map(([a, b]) => `<li class="fgfila"><span class="fgaplicar"><b>${barra(a, 13)}</b><span>${barra(b, 11)}</span></span></li>`).join('')}</ul>`, 'fgvacio fgesq');
  else if (FG.errorLeer) cuerpo = errorBloque({ que: 'tus filtros', clave: 'filtros', accion: 'fg-reintentar', clase: 'fgvacio' });
  else if (!FG.lista?.length) cuerpo = `<p class="fgvacio">Todavía no guardas filtros. Elige redes, categoría, comuna o
    rango de seguidores y guárdalos acá para volver a ellos con un clic.</p>`;
  else cuerpo = `<ul class="fglista">${FG.lista.map(fgFila).join('')}</ul>`;
  const hay = hayFiltros(F);
  const pie = FG.modo?.que === 'guardar'
    ? `<div class="fgpie guardando"><span class="fgtit">Guardar estos filtros</span>
        <span class="fgres">${esc(resumenFiltros(serializarFiltros(F), fgEtiquetas))}</span>${fgCampo(FG.borrador ?? '', 'Nombre del filtro')}</div>`
    : `<div class="fgpie"><button class="pbtn sec" type="button" data-accion="fg-nuevo" ${hay && !FG.cargando && !FG.errorLeer ? '' : 'disabled'}>Guardar estos filtros…</button>
        ${hay ? '' : '<span class="fgayuda">Elige algún filtro primero.</span>'}</div>`;
  menu.innerHTML = `<div class="fgcab"><b id="fGuardTit">Tus filtros guardados</b><span>Solo los ves tú.</span></div>${cuerpo}${pie}`;
  const input = /** @type {HTMLInputElement | null} */ (menu.querySelector('.fginput'));
  if (input && document.activeElement !== input) { input.focus(); input.select(); }
};
const fgCargar = async () => {
  FG.cargando = true; FG.errorLeer = false; pintarGuardados();
  try { FG.lista = ordenarGuardados(await leerFiltrosGuardados()); marcarBien('filtros'); }
  catch { FG.errorLeer = true; }
  FG.cargando = false; pintarGuardados();
};
const fgMostrar = abrir => {
  $('fGuardBtn').setAttribute('aria-expanded', String(abrir));
  $('fGuardMenu').hidden = !abrir;
  FG.modo = null; FG.error = ''; FG.borrador = null;
  if (!abrir) return;
  if (FG.lista == null && !FG.cargando) fgCargar(); else pintarGuardados();
};
const fgModo = modo => { FG.modo = modo; FG.error = ''; FG.borrador = null; sfx('click'); pintarGuardados(); };
const fgIdDe = el => Number(el.dataset.id);
// aplicar uno: F queda como lo guardado y los controles de la barra también; la búsqueda se pinta al tiro
const fgAplicar = id => {
  const f = FG.lista?.find(x => x.id === id); if (!f) return;
  aplicarFiltros(F, categoriaComoRango(f.filtros, fgOpciones()));
  $('q').value = F.q;
  sincronizarTags();
  $('fComuna').value = F.comunaSel; $('fNicho').value = F.nichoSel; $('orden').value = F.orden;
  $('fSegDesde').value = F.segDesde ?? ''; $('fSegHasta').value = F.segHasta ?? '';
  pintarAtajos();
  primeraPagina(); sfx('tick');
  fgMostrar(false);
  renderYa();
  $('fGuardBtn').focus();
};
const fgEnviar = async nombre => {
  const m = FG.modo; if (!m || FG.ocupado) return;
  const lista = FG.lista || [];
  FG.borrador = nombre;
  const v = validarNombre(nombre, lista, m.que === 'renombrar' ? m.id : undefined);
  if (!v.ok) { FG.error = v.error; sfx('nada'); pintarGuardados(); return; }
  if (m.que === 'guardar') {
    FG.ocupado = true; pintarGuardados();
    const r = await guardando(guardarFiltro(v.nombre, serializarFiltros(F)), 'el filtro');
    FG.ocupado = false;
    if (!r.ok) { FG.error = r.error?.message || 'No se guardó.'; pintarGuardados(); return; }
    FG.lista = ordenarGuardados([...lista, r.valor]);
    FG.modo = null; FG.error = ''; FG.borrador = null; sfx('mas');
    pintarGuardados();
    $('fGuardBtn').focus();
    // 2026-11-17: "Deshacer" lo borra (los filtros guardados son de cada uno: nadie más los toca)
    const nuevo = r.valor;
    avisar(textoAviso('guardar-filtro', v.nombre), { deshacer: async () => {
      const g = await guardando(borrarFiltro(nuevo.id), 'el borrado del filtro', { id: nuevo.id });
      if (!g.ok) return false;
      FG.lista = (FG.lista || []).filter(x => x.id !== nuevo.id);
      pintarGuardados();
      return true;
    } });
  } else if (m.que === 'renombrar') {
    // se ve al tiro; si la base no lo acepta, vuelve el nombre de antes
    const f = lista.find(x => x.id === m.id); if (!f) return;
    const antes = f.nombre;
    f.nombre = v.nombre; FG.lista = ordenarGuardados(lista); FG.modo = null; FG.error = ''; FG.borrador = null; sfx('tick');
    pintarGuardados();
    const r = await guardando(renombrarFiltro(f.id, v.nombre), 'el nombre del filtro', { id: f.id });
    if (!r.ok) { f.nombre = antes; FG.lista = ordenarGuardados(FG.lista || []); pintarGuardados(); }
    else avisar(textoAviso('renombrar-filtro'), { que: `filtro «${antes}» renombrado a «${v.nombre}»`, deshacer: async () => {
      const g = await guardando(renombrarFiltro(f.id, antes), 'el nombre del filtro', { id: f.id });
      if (!g.ok) return false;
      const x = (FG.lista || []).find(y => y.id === f.id);
      if (x) { x.nombre = antes; FG.lista = ordenarGuardados(FG.lista || []); pintarGuardados(); }
      return true;
    } });
  }
};
const fgBorrar = async id => {
  const lista = FG.lista || [], f = lista.find(x => x.id === id); if (!f) return;
  FG.lista = lista.filter(x => x !== f); FG.modo = null; sfx('menos');
  pintarGuardados();
  const r = await guardando(borrarFiltro(id), 'el borrado del filtro', { id });
  if (!r.ok) { FG.lista = ordenarGuardados([...(FG.lista || []), f]); pintarGuardados(); return; }
  // S44 (B): "Deshacer" lo vuelve a guardar con su nombre y sus filtros (con otro id: la fila borrada ya no está)
  avisar(textoAviso('borrar-filtro', f.nombre), { deshacer: async () => {
    const g = await guardando(guardarFiltro(f.nombre, f.filtros), 'el filtro');
    if (!g.ok) return false;
    FG.lista = ordenarGuardados([...(FG.lista || []).filter(x => x.id !== g.valor.id), g.valor]);
    pintarGuardados();
    return true;
  } });
};
export const montarGuardados = () => {
  acciones({
    'fg-abrir': () => { sfx('click'); fgMostrar(!fgAbierto()); },
    'fg-aplicar': el => fgAplicar(fgIdDe(el)),
    'fg-nuevo': () => fgModo({ que: 'guardar' }),
    'fg-renombrar': el => fgModo({ que: 'renombrar', id: fgIdDe(el) }),
    'fg-borrar': el => fgModo({ que: 'borrar', id: fgIdDe(el) }),
    'fg-borrar-si': el => fgBorrar(fgIdDe(el)),
    'fg-cancelar': () => fgModo(null),
    'fg-reintentar': () => fgCargar(),
  });
  const menu = $('fGuardMenu');
  menu.addEventListener('submit', e => {
    e.preventDefault();
    const input = /** @type {HTMLFormElement} */ (e.target).querySelector('.fginput');
    fgEnviar(/** @type {HTMLInputElement} */ (input).value);
  });
  // se cierra con un clic fuera o con Escape (Escape dentro de un nombre a medio escribir solo lo cancela).
  // composedPath: el clic que repinta el panel deja su botón fuera del DOM, pero sigue siendo de adentro.
  document.addEventListener('click', e => {
    if (fgAbierto() && !e.composedPath().includes($('fGuard'))) fgMostrar(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !fgAbierto()) return;
    if (FG.modo) { fgModo(null); return; }
    fgMostrar(false); $('fGuardBtn').focus();
  });
};
