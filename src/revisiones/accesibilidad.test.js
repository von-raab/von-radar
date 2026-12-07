// Teclado y accesibilidad (2026-11-17): lo que tiene que traer el HTML y el CSS para que el Radar se use bien con el
// teclado y con un lector de pantalla. El comportamiento (foco, Tab, Escape) lo prueban ui/capa.test.js,
// ui/menu.test.js y el E2E pruebas/teclado-accesibilidad.spec.mjs.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
  test('cerrado además se oculta (después de la animación)', () => {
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
    const celular = css.slice(css.indexOf('@media (max-width:699.98px){\n  :root[data-diseno="b"]{--app-tab'));
    expect(celular).toMatch(/scroll-padding-bottom:calc\(var\(--app-barra\)/);
  });
});

// UX-10 (S117): un botón cuyo texto es un solo símbolo ("+", "✕", "?", "−") no dice nada a un lector de pantalla:
// "más, botón". El `title` no alcanza: para un botón, el texto de adentro le gana al title como nombre. Cada uno lleva
// un aria-label que dice a quién o qué (los de index.html y los que arma el JS de src/).
describe('UX-10: los botones de un solo símbolo tienen nombre', () => {
  const raiz = fileURLToPath(new URL('../../', import.meta.url));
  const js = dir => readdirSync(join(raiz, dir), { withFileTypes: true }).flatMap(d =>
    d.isDirectory() ? js(join(dir, d.name)) : d.name.endsWith('.js') && !d.name.endsWith('.test.js') ? [join(dir, d.name)] : []);
  /** Los botones (o role="button") cuyo contenido es un símbolo y que no traen aria-label ni aria-labelledby. */
  const sinNombre = texto => [...texto.matchAll(/<(button|span|a|div)\b([^>]*)>\s*([^\p{L}\p{N}\s<>$]{1,2})\s*<\/\1>/gu)]
    .filter(([, tag, attrs]) => (tag === 'button' || /\brole="button"/.test(attrs)) && !/\baria-hidden="true"/.test(attrs))
    .filter(([, , attrs]) => !/\baria-label(ledby)?="[^"]+"/.test(attrs))
    .map(([m]) => m.replace(/\s+/g, ' '));
  test('en index.html y en el JS de src/, ninguno sin aria-label', () => {
    const malos = Object.fromEntries(['index.html', ...js('src')].map(f => [f, sinNombre(leer(f))]).filter(([, m]) => m.length));
    expect(malos).toEqual({});
  });
});
