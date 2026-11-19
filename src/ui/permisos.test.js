// S79: lo que ve quien entró. La regla es de calculo/permisos.js; acá se le suma quién entró (datos/memoria.js) y
// que solo vale en B: en el diseño clásico no cambia nada. Sin DOM en Vitest: el documento es de mentira.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { fijarDatos } from '../datos/memoria.js';
const fijarMiembro = m => fijarDatos({ meta: {}, personas: [] }, m);
import { ve, vistaQueAbre, vistasQueVe, modulosQueVe, preguntaQueVe, pasosQueVe, marcarPermisos, rotularMenu } from './permisos.js';

const entra = (rol, diseno = 'b') => {
  fijarMiembro({ email: 'sintetico@example.com', rol, nombre: null });
  vi.stubGlobal('document', { documentElement: { dataset: diseno === 'b' ? { diseno: 'b' } : {} } });
};
afterEach(() => vi.unstubAllGlobals());

describe('en B', () => {
  test('el equipo no ve Estadística, Reportes ni lo de Más; el admin sí. Audiencia, los dos (2026-11-16)', () => {
    entra('equipo');
    expect(['est', 'rep', 'cfg', 'desp', 'audit', 'efic'].map(ve)).toEqual(Array(6).fill(false));
    expect(['home', 'busca', 'camps', 'scout', 'clientes', 'aud'].map(ve)).toEqual(Array(6).fill(true));
    entra('admin');
    expect(['est', 'rep', 'aud', 'cfg', 'desp', 'audit', 'efic'].map(ve)).toEqual(Array(7).fill(true));
  });
  test('irA a una vista que no tiene lo deja en el Home; a Audiencia llega', () => {
    entra('equipo');
    expect(vistaQueAbre('rep')).toBe('home');
    expect(vistaQueAbre('camps')).toBe('camps');
    expect(vistaQueAbre('aud')).toBe('aud');
    entra('admin');
    expect(vistaQueAbre('rep')).toBe('rep');
  });
  test('⌘K, la precarga, las preguntas y el recorrido salen filtrados', () => {
    entra('equipo');
    expect(vistasQueVe([{ id: 'home' }, { id: 'est' }, { id: 'aud' }, { id: 'alta' }]).map(x => x.id)).toEqual(['home', 'aud', 'alta']);
    expect(modulosQueVe(['est', 'aud', 'mas'])).toEqual(['aud']);
    expect(preguntaQueVe({ de: 'aud' })).toBe(true);
    expect(preguntaQueVe({ de: 'desp' })).toBe(false);
    expect(preguntaQueVe({ ir: 'cfg' })).toBe(true);
    expect(pasosQueVe([{ ir: 'home' }, { ir: 'est' }])).toEqual([{ ir: 'home' }]);
    entra('admin');
    expect(modulosQueVe(['est', 'aud', 'mas'])).toEqual(['est', 'aud', 'mas']);
  });
});

describe('en el diseño clásico (A) no cambia nada', () => {
  test('el equipo sigue viendo y abriendo todo', () => {
    entra('equipo', 'a');
    expect(ve('est')).toBe(true);
    expect(vistaQueAbre('cfg')).toBe('cfg');
    expect(vistasQueVe([{ id: 'est' }])).toHaveLength(1);
    expect(modulosQueVe(['est', 'aud', 'mas'])).toEqual(['est', 'aud', 'mas']);
    expect(preguntaQueVe({ de: 'desp' })).toBe(true);
    expect(pasosQueVe([{ ir: 'est' }])).toHaveLength(1);
  });
});

// Un DOM mínimo: elementos con atributos, y el documento que los encuentra por selector.
const elemento = (attrs = {}, hijos = []) => ({
  attrs: { ...attrs }, hijos, textContent: attrs.texto || '', title: '', hidden: false,
  get id() { return this.attrs.id || ''; },
  get dataset() { return { ir: this.attrs['data-ir'], irB: this.attrs['data-ir-b'] }; },
  setAttribute(k, v) { this.attrs[k] = String(v); },
  removeAttribute(k) { delete this.attrs[k]; },
  toggleAttribute(k, si) { if (si) this.attrs[k] = ''; else delete this.attrs[k]; },
  hasAttribute(k) { return k in this.attrs; },
  querySelector(s) { return s === '.lbl' ? this.hijos.find(h => h.attrs.class === 'lbl') || null : null; },
  querySelectorAll(s) { return s === '.mit' ? this.hijos.filter(h => h.attrs.class === 'mit') : []; },
});
const pagina = (rol, diseno = 'b') => {
  fijarMiembro({ email: 'sintetico@example.com', rol, nombre: null });
  const nav = Object.fromEntries(['navHome', 'navAud', 'navEst', 'navRep', 'navClientes'].map(id => [id, elemento({ id })]));
  const lbl = elemento({ class: 'lbl', texto: 'Más' });
  const navMas = elemento({ id: 'navMas' }, [lbl]);
  const atajos = ['desp', 'audit', 'efic', 'cfg'].map(v => elemento({ 'data-ir-b': v }));
  const mit = id => elemento({ id, class: 'mit' });
  const secciones = elemento({ class: 'mgrupo' }, ['desp', 'cfg'].map(v => elemento({ class: 'mit', 'data-ir': v })));
  const prefs = elemento({ class: 'mgrupo' }, ['bTema', 'bSon', 'bTutM', 'bAyudaM', 'bManualM', 'bIntro'].map(mit));
  const migra = elemento({ class: 'mgrupo' }, ['bImportar', 'bExportar'].map(mit));
  const sesion = elemento({ class: 'mgrupo' }, ['bCuenta', 'bClave', 'bSalir'].map(mit));
  // S91: los favoritos de quien entró, bajo 1100 px dentro del menú (vistas/favoritos.js los pinta como .mit)
  const favs = elemento({ id: 'mFavs', class: 'mgrupo' }, [elemento({ class: 'mit', 'data-accion': 'fav-ir' }), elemento({ class: 'mit', 'data-accion': 'fav-ir' })]);
  const menu = elemento({ id: 'menuMas', 'aria-label': 'Más secciones' });
  const grupos = [secciones, favs, prefs, migra, sesion];
  const body = { dataset: {} };
  vi.stubGlobal('document', {
    documentElement: { dataset: diseno === 'b' ? { diseno: 'b' } : {} }, body,
    getElementById: id => ({ ...nav, navMas, menuMas: menu })[id] || null,
    querySelectorAll: s => (s === '[data-ir-b]' ? atajos : s === '#menuMas .mgrupo' ? grupos : []),
  });
  return { nav, navMas, lbl, atajos, grupos, menu, body };
};
const marcado = e => e.hasAttribute('data-sin-permiso');

describe('marcarPermisos: lo que el CSS de B esconde', () => {
  test('al equipo le marca Audiencia (la abre desde la plantilla), Estadística y Reportes de la barra y los atajos de Más', () => {
    const p = pagina('equipo');
    marcarPermisos();
    expect(['navAud', 'navEst', 'navRep'].map(id => marcado(p.nav[id]))).toEqual([true, true, true]);
    expect(['navHome', 'navClientes'].map(id => marcado(p.nav[id]))).toEqual([false, false]);
    expect(p.atajos.map(marcado)).toEqual([true, true, true, true]);
    expect(p.body.dataset.menuSesion).toBe('1');
  });
  test('del menú le deja el tema (2026-11-16), el tutorial, la ayuda, el manual y su sesión', () => {
    const p = pagina('equipo');
    marcarPermisos();
    const [secciones, favs, prefs, migra, sesion] = p.grupos;
    // revisión v5: los favoritos son de cada uno; el equipo los ve en el menú del celular (antes quedaban marcados)
    expect(marcado(favs) || favs.hijos.some(marcado) || favs.hasAttribute('data-menu-parcial')).toBe(false);
    expect(marcado(secciones)).toBe(true);
    expect(marcado(migra)).toBe(true);
    expect(marcado(sesion)).toBe(false);
    expect(marcado(prefs)).toBe(false);
    expect(prefs.hijos.filter(h => !marcado(h)).map(h => h.id)).toEqual(['bTema', 'bTutM', 'bAyudaM', 'bManualM']);
    expect(prefs.hijos.filter(marcado).map(h => h.id)).toEqual(['bSon', 'bIntro']);
    expect(prefs.hasAttribute('data-menu-parcial')).toBe(true);
    expect(sesion.hasAttribute('data-menu-parcial')).toBe(false);
    expect(sesion.hijos.map(marcado)).toEqual([false, false, false]);
  });
  test('al admin no le marca nada', () => {
    const p = pagina('admin');
    marcarPermisos();
    expect(Object.values(p.nav).some(marcado)).toBe(false);
    expect(p.atajos.some(marcado)).toBe(false);
    expect(p.grupos.some(g => marcado(g) || g.hijos.some(marcado) || g.hasAttribute('data-menu-parcial'))).toBe(false);
    expect(p.body.dataset.menuSesion).toBeUndefined();
  });
});

describe('rotularMenu: el botón del menú', () => {
  test('para el equipo, en B, es "Mi cuenta"', () => {
    const p = pagina('equipo');
    rotularMenu();
    expect(p.lbl.textContent).toBe('Mi cuenta');
    expect(p.navMas.title).toBe('Mi cuenta');
    expect(p.menu.attrs['aria-label']).toBe('Mi cuenta');
  });
  test('para el admin, y para cualquiera en el diseño clásico, sigue siendo "Más"', () => {
    let p = pagina('admin');
    rotularMenu();
    expect(p.lbl.textContent).toBe('Más');
    expect(p.menu.attrs['aria-label']).toBe('Más secciones');
    p = pagina('equipo', 'a');
    p.lbl.textContent = 'Mi cuenta';   // venía de B
    rotularMenu();
    expect(p.lbl.textContent).toBe('Más');
    expect(p.navMas.title).toBe('Más');
    expect(p.menu.attrs['aria-label']).toBe('Más secciones');
  });
});

// El HTML y la regla tienen que hablar de lo mismo: si alguien renombra un botón del menú, esto lo dice.
describe('index.html y la regla', async () => {
  const { readFileSync } = await import('node:fs');
  const { ENTRADAS_DE_SESION, VISTAS_SOLO_ADMIN } = await import('../calculo/permisos.js');
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const menu = html.slice(html.indexOf('id="menuMas"'), html.indexOf('<!-- ============ VISTA HOME'));
  test('cada entrada del menú de sesión existe en el menú', () => {
    ENTRADAS_DE_SESION.forEach(id => expect(menu, id).toContain(`id="${id}"`));
  });
  test('el manual está en el menú, solo en B, y abre /manual.html aparte', () => {
    expect(menu).toMatch(/<a class="mit fila" id="bManualM" hidden data-manual href="\/manual\.html" target="_blank" rel="noopener"/);
  });
  test('todo lo que el menú y los atajos abren con irA es de admin', () => {
    const vistas = [...html.matchAll(/data-ir(?:-b)?="(\w+)"/g)].map(m => m[1]);
    expect(vistas.length).toBeGreaterThan(0);
    vistas.forEach(v => expect(VISTAS_SOLO_ADMIN, v).toContain(v));
  });
});

// main.js, Kal.AI y la ficha le preguntan a este módulo: que nadie vuelva a decidir por su cuenta.
describe('quién usa la regla', async () => {
  const { readFileSync } = await import('node:fs');
  const leer = ruta => readFileSync(new URL(ruta, import.meta.url), 'utf8');
  test('irA pasa por vistaQueAbre, ⌘K por vistasQueVe y la precarga por modulosQueVe', () => {
    const main = leer('../main.js');
    expect(main).toMatch(/v = vistaQueAbre\(v\);/);
    // S81: Equipo solo existe en B, pero quién la abre lo decide la regla, no una condición propia con esAdmin()
    expect(main).toMatch(/if \(v === VISTA_EQUIPO\.vista && !esB\(\)\) v = 'home';/);
    expect(main).not.toMatch(/VISTA_EQUIPO\.vista && !\(esB\(\) && esAdmin\(\)\)/);
    expect(main).toMatch(/const vistasPaleta = \(\) => vistasQueVe\(\[/);
    expect(main).toMatch(/precargarEnReposo\(modulosQueVe\(\['est', 'aud', 'mas'\]\)\)/);
    expect(main).toMatch(/marcarPermisos\(\);/);
    expect(main).toMatch(/addEventListener\('radar:diseno', rotularMenu\)/);
  });
  test('Kal.AI filtra el recorrido y las preguntas, y no ofrece llevar adonde no se puede', () => {
    const kal = leer('../vistas/kalai.js');
    expect(kal).toMatch(/pasosQueVe\(esB\(\) \? TUT_B : TUT\)/);
    expect(kal).toMatch(/\.filter\(preguntaQueVe\)/);
    expect(kal).toMatch(/el\.ir && ve\(el\.ir\)/);
  });
  test('la ficha ofrece "Analizar audiencia" a quien tiene Audiencia (desde el 2026-11-16, también el equipo)', () => {
    expect(leer('../vistas/ficha.js')).toMatch(/id="fanal"\$\{ve\('aud'\) \? '' : ' hidden'\}/);
  });
  test('la barra se marca con enLaBarra: Audiencia, que el equipo abre, no va en la suya', () => {
    expect(leer('./permisos.js')).toMatch(/sinPermiso\(document\.getElementById\(id\), !enLaBarra\(vista, r\)\)/);
  });
});
