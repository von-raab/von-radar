// S107 · P9: las pestañas Lista | Calendario de Campañas y los botones del mes se rehacen con innerHTML al usarlos, y el
// foco caía al body. Ahora vuelve al botón equivalente (la misma pestaña, el mismo mes). Las pestañas siguen el patrón
// de tablist: tabindex móvil (solo la elegida entra con Tab) y las flechas, Inicio y Fin cambian de pestaña.
// Sin navegador: el DOM es de mentira (lo que pinta queda como texto y querySelector busca el botón en ese texto) y
// los datos, vacíos. Todo sintético.
import { describe, test, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ acciones: {}, nodos: {}, foco: null, teclas: [], leerPasos: async () => [], marcarPaso: async () => ({}) }));

// Un contenedor de mentira: guarda el HTML que se le escribe y encuentra un <button> por sus atributos en ese HTML.
const botonDe = (html, selector) => {
  const pares = [...selector.matchAll(/\[([\w-]+)="([^"]*)"\]/g)].map(m => [m[1], m[2]]);
  for (const m of html.matchAll(/<button\b([^>]*)>/g)) {
    const attrs = m[1];
    if (!pares.every(([k, v]) => attrs.includes(`${k}="${v}"`))) continue;
    const valor = k => new RegExp(`\\s${k}="([^"]*)"`).exec(attrs)?.[1] ?? null;
    return { attrs, disabled: /\sdisabled\b/.test(attrs), getAttribute: valor,
      dataset: { accion: valor('data-accion'), modo: valor('data-modo'), n: valor('data-n') },
      focus() { h.foco = this; }, contenedor: null, pintado: html };
  }
  return null;
};
const contenedor = id => {
  const c = { id, innerHTML: '', dataset: {},
    querySelector: sel => { const b = botonDe(c.innerHTML, sel); if (b) b.contenedor = c; return b; },
    contains: el => el?.contenedor === c,
    addEventListener: (tipo, f) => { if (tipo === 'keydown') h.teclas.push(f); } };
  return c;
};
vi.mock('../ui/dom.js', () => ({ $: id => (h.nodos[id] ??= contenedor(id)) }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/navegacion.js', () => ({ irA: async () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/guardado.js', () => ({ guardando: async p => ({ ok: true, valor: await p }) }));
vi.mock('../ui/avisos.js', () => ({ avisar: () => {} }));
vi.mock('../app/estado.js', () => ({ T: { plan: [] }, todasCampanas: () => [] }));
vi.mock('../datos/trabajo.js', () => ({ leerPasos: (...a) => h.leerPasos(...a), marcarPaso: (...a) => h.marcarPaso(...a), desmarcarPaso: async () => ({}) }));
vi.mock('./campana.js', () => ({ abrirSiTieneVista: async () => false, cerrarCampanaConAviso: async () => false }));
vi.mock('./midia-resumen.js', () => ({ lineaMiDia: () => '' }));

const { montarAlertas, pintarCalendarioCamps, cargarPasos, pasosLeidos, estadoPasos, marcarTareaHecha } = await import('./alertas.js');
vi.stubGlobal('document', { activeElement: null, dispatchEvent: () => {}, querySelector: () => null });
montarAlertas();

const pest = () => h.nodos.cpsPestanas;
const cal = () => h.nodos.cpsCalendario;
// "aprieta" un botón: queda con el foco, como en el navegador, y corre su acción. h.foco anota solo lo que se enfoca
// después: el botón de antes ya no está en la página
const apretar = boton => { document.activeElement = boton; h.foco = null; h.acciones[boton.dataset.accion](boton); };
// ¿el foco quedó en un botón de lo que está pintado ahora (no en uno que el repintado sacó)?
const vigente = c => h.foco?.contenedor === c && h.foco?.pintado === c.innerHTML;

beforeEach(() => {
  pintarCalendarioCamps();
  const lista = pest().querySelector('[data-modo="lista"]');
  if (lista.getAttribute('aria-selected') !== 'true') apretar(lista);
  document.activeElement = null; h.foco = null;
});

describe('P9: el foco no se pierde en las pestañas ni en los meses de Campañas', () => {
  test('al elegir Calendario, el foco queda en la pestaña Calendario (la nueva)', () => {
    apretar(pest().querySelector('[data-modo="calendario"]'));
    expect(vigente(pest())).toBe(true);
    expect(h.foco?.dataset.modo).toBe('calendario');
    expect(h.foco?.getAttribute('aria-selected')).toBe('true');
  });

  test('con "Mes siguiente", el foco queda en "Mes siguiente"', () => {
    apretar(pest().querySelector('[data-modo="calendario"]'));
    apretar(cal().querySelector('[data-accion="cal-mes"][data-n="1"]'));
    expect(vigente(cal())).toBe(true);
    expect(h.foco?.dataset).toMatchObject({ accion: 'cal-mes', n: '1' });
    apretar(cal().querySelector('[data-accion="cal-mes"][data-n="-1"]'));
    expect(h.foco?.dataset).toMatchObject({ accion: 'cal-mes', n: '-1' });
  });

  test('"Hoy" queda apagado al volver al mes de hoy: el foco va a "Mes siguiente", no al body', () => {
    apretar(pest().querySelector('[data-modo="calendario"]'));
    apretar(cal().querySelector('[data-accion="cal-mes"][data-n="1"]'));
    apretar(cal().querySelector('[data-accion="cal-hoy"]'));
    expect(vigente(cal())).toBe(true);
    expect(h.foco?.disabled).toBe(false);
    expect(h.foco?.dataset).toMatchObject({ accion: 'cal-mes', n: '1' });
  });

  test('un repintado sin el foco adentro no se lo roba a nadie', () => {
    pintarCalendarioCamps();
    expect(h.foco).toBe(null);
  });
});

describe('P9: las pestañas Lista | Calendario son un tablist de verdad', () => {
  const tecla = (key, target) => {
    const e = { key, target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    document.activeElement = target; h.foco = null;
    h.teclas.forEach(f => f(e));
    return e;
  };

  test('tabindex móvil: solo la pestaña elegida entra con Tab', () => {
    expect(pest().querySelector('[data-modo="lista"]').getAttribute('tabindex')).toBe('0');
    expect(pest().querySelector('[data-modo="calendario"]').getAttribute('tabindex')).toBe('-1');
  });

  test('→ y ← cambian de pestaña y llevan el foco; Inicio y Fin van a la primera y a la última', () => {
    const e = tecla('ArrowRight', pest().querySelector('[data-modo="lista"]'));
    expect(e.defaultPrevented).toBe(true);
    expect(vigente(pest())).toBe(true);
    expect(h.foco?.dataset.modo).toBe('calendario');
    expect(pest().querySelector('[data-modo="calendario"]').getAttribute('aria-selected')).toBe('true');
    expect(pest().querySelector('[data-modo="calendario"]').getAttribute('tabindex')).toBe('0');
    tecla('ArrowLeft', pest().querySelector('[data-modo="calendario"]'));
    expect(h.foco?.dataset.modo).toBe('lista');
    tecla('End', pest().querySelector('[data-modo="lista"]'));
    expect(h.foco?.dataset.modo).toBe('calendario');
    tecla('Home', pest().querySelector('[data-modo="calendario"]'));
    expect(h.foco?.dataset.modo).toBe('lista');
  });

  test('otra tecla no hace nada', () => {
    const e = tecla('a', pest().querySelector('[data-modo="lista"]'));
    expect(e.defaultPrevented).toBe(false);
    expect(h.foco).toBe(null);
  });
});

describe('cargarPasos: un aviso en vivo que llega mientras se leen no se pierde (revisión del 2026-12-03)', () => {
  test('al terminar la lectura en curso se lee otra vez, y los pasos quedan como los dejó la última', async () => {
    await vi.waitFor(() => expect(estadoPasos()).toBe('ok'));   // la lectura que arrancó con montarAlertas
    const lecturas = [];
    h.leerPasos = () => new Promise(res => lecturas.push(res));
    const primera = cargarPasos();            // en curso (sale antes de que alguien marque el paso)
    expect(estadoPasos()).toBe('leyendo');
    await cargarPasos();                      // el aviso en vivo del cambio llega mientras tanto: antes se descartaba
    expect(lecturas).toHaveLength(1);
    lecturas[0]([{ id: 1, paso: 'Despachar', hecho_at: null }]);
    await primera;
    await vi.waitFor(() => expect(lecturas).toHaveLength(2));
    lecturas[1]([{ id: 1, paso: 'Despachar', hecho_at: '2026-12-03T12:00:00Z' }]);
    await vi.waitFor(() => expect(pasosLeidos()).toEqual([{ id: 1, paso: 'Despachar', hecho_at: '2026-12-03T12:00:00Z' }]));
    expect(estadoPasos()).toBe('ok');
    expect(lecturas).toHaveLength(2);         // y no más: el aviso se atiende una vez
    h.leerPasos = async () => [];
  });
});

describe('cargarPasos: un paso guardado desde acá mientras se lee no lo pisa la lectura vieja (revisión del 2026-12-03)', () => {
  test('la lectura que salió antes del cambio se descarta, se lee otra vez y la tarea queda hecha', async () => {
    await vi.waitFor(() => expect(estadoPasos()).toBe('ok'));
    const viejo = { id: 7, paso: 'Despachar', hecho_at: null };
    const hecho = { id: 7, paso: 'Despachar', hecho_at: '2026-12-03T12:00:00Z' };
    h.leerPasos = async () => [{ ...viejo }];
    await cargarPasos();                                       // el paso está, pendiente
    const lecturas = [];
    h.leerPasos = () => new Promise(res => lecturas.push(res));
    const enCurso = cargarPasos();                             // una lectura en vuelo: saldrá con el paso pendiente
    h.marcarPaso = async () => ({ ...hecho });
    expect(await marcarTareaHecha(7)).toMatchObject({ hecho_at: hecho.hecho_at });   // se marca y se guarda mientras tanto
    lecturas[0]([{ ...viejo }]);                               // llega la lectura de antes del cambio
    await enCurso;
    expect(pasosLeidos()[0].hecho_at).toBe(hecho.hecho_at);    // antes la pisaba: la tarea volvía a pendiente
    expect(lecturas).toHaveLength(2);                          // y se lee otra vez, por si cambió algo más
    lecturas[1]([{ ...hecho }]);
    await vi.waitFor(() => expect(estadoPasos()).toBe('ok'));
    expect(pasosLeidos()).toEqual([hecho]);
    expect(lecturas).toHaveLength(2);                          // sin más lecturas: no hay vuelta que dar
    h.leerPasos = async () => []; h.marcarPaso = async () => ({});
  });
});
