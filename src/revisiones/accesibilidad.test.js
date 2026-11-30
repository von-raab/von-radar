// Teclado y accesibilidad (2026-11-17): lo que tiene que traer el HTML y el CSS para que el Radar se use bien con el
// teclado y con un lector de pantalla. El comportamiento (foco, Tab, Escape) lo prueban ui/capa.test.js,
// ui/menu.test.js y el E2E pruebas/teclado-accesibilidad.spec.mjs.
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { leerArea } from '../estilos/hojas.js';

const leer = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const html = leer('index.html');
// la etiqueta de apertura del elemento con ese id
const etiqueta = id => {
  const m = new RegExp(`<[a-z]+[^>]*\\sid="${id}"[^>]*>`).exec(html);
  if (!m) throw new Error('no está #' + id);
  return m[0];
};

describe('idioma', () => {
  test.each(['index.html', 'publico.html', 'crear-clave.html', 'manual.html'])('%s dice que está en español', f => {
    expect(leer(f)).toMatch(/<html lang="es"[ >]/);
  });
});

describe('la barra lateral es navegación, no pestañas', () => {
  test('<nav> con nombre y sin role="tablist" (queda como landmark)', () => {
    expect(etiqueta('navPrincipal')).toBe('<nav id="navPrincipal" aria-label="Secciones">');
  });
  test('sus botones no son role="tab" ni usan aria-selected; la vista de entrada lleva aria-current="page"', () => {
    const nav = html.slice(html.indexOf('<nav id="navPrincipal"'), html.indexOf('</nav>'));
    expect(nav).not.toMatch(/role="tab"|aria-selected/);
    expect(etiqueta('navHome')).toContain('aria-current="page"');
  });
  test('el CSS marca la vista actual con aria-current, no con aria-selected', () => {
    for (const area of ['radar', 'pantallas/base'])
      expect(leerArea(area)).not.toMatch(/nav[^{]*aria-selected|#navMas\[aria-selected/);
  });
  test('"Saltar al contenido" es lo primero del body (el primer Tab de la página)', () => {
    const cuerpo = html.slice(html.indexOf('<body'));
    const primero = /<body[^>]*>\s*(?:<!--[\s\S]*?-->\s*)*(<[a-z]+[^>]*>)/.exec(cuerpo)[1];
    expect(primero).toMatch(/^<a class="saltar" id="saltar" href="#contenido"/);
  });
});

describe('el menú «Más»', () => {
  test('es un grupo con nombre, cerrado e inert de entrada (no un role="menu" sin menuitem)', () => {
    const m = etiqueta('menuMas');
    expect(m).toContain('role="group"');
    expect(m).toContain('aria-label="Más secciones"');
    expect(m).toMatch(/\sinert[\s>]/);
  });
  test.each(['navMas', 'quien'])('#%s lo despliega: aria-expanded y aria-controls, sin aria-haspopup', id => {
    const b = etiqueta(id);
    expect(b).toContain('aria-expanded="false"');
    expect(b).toContain('aria-controls="menuMas"');
    expect(b).not.toContain('aria-haspopup');
  });
  test('en B, cerrado además se oculta (después de la animación)', () => {
    expect(leerArea('pantallas/base')).toMatch(/\.menuw:not\(\.on\)\{visibility:hidden/);
  });
});

describe('las capas que no son <dialog>', () => {
  test.each(['ficha', 'cmpw', 'nfow', 'propw'])('#%s cerrada viene inert', id => {
    expect(etiqueta(id)).toMatch(/\sinert[\s>]/);
  });
});

describe('en el celular, la barra de abajo no tapa lo que tiene el foco', () => {
  test('bajo 700 px, el scroll deja libre el alto de la barra', () => {
    const css = leerArea('pantallas/base');
    const celular = css.slice(css.indexOf('@media (max-width:699.98px){\n  :root[data-diseno="b"]{--b-tab'));
    expect(celular).toMatch(/scroll-padding-bottom:calc\(var\(--b-barra\)/);
  });
});
