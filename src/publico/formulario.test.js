// S95 · La página del formulario para creadores (/p/form/<token>): lo que se pinta según lo que pide la campaña.
//
// Vitest corre sin DOM: se prueba el HTML que arma la página (pantallaHTML) y cómo lee lo que devuelve la base. El
// recorrido completo (elegir región y comuna, enviar, errores junto al campo) está en pruebas/s95-*.spec.mjs.
import { describe, test, expect, vi } from 'vitest';

vi.mock('../datos/cliente-publico.js', () => ({ rpcPublica: async () => null }));
vi.mock('../estilos/formulario-publico.css', () => ({}));

const { pantallaHTML, opcionesComuna, marcasDelServidor, ETIQUETAS, TEXTO_APROBACION } = await import('./formulario.js');
const { filtrarOpciones } = await import('../ui/combobox.js');

const CAMPANA = Object.freeze({ marca: 'Marca Sintética', campana: 'Campaña de prueba', desde: '2026-11-01',
  hasta: '2026-12-20', plataformas: ['INSTA'], formatos: ['Reel'], keywords: [], dos: [], donts: [], usuario: 'creadora_x',
  aprobacion: false, variantes: [] });
const CON_TODO = Object.freeze({ ...CAMPANA, aprobacion: true,
  variantes: [{ nombre: 'Talla', opciones: ['S', 'M', 'L'] }, { nombre: 'Color <b>', opciones: ['Rojo & azul'] }] });

/** El tag de apertura del control con ese id. */
const control = (html, id) => html.match(new RegExp(`<(?:input|select|textarea)[^>]*\\bid="${id}"[^>]*>`))?.[0] ?? '';

describe('los datos de envío', () => {
  const html = pantallaHTML(CAMPANA);
  test('cada campo con su autocompletar', () => {
    expect(control(html, 'fc_nombre')).toMatch(/autocomplete="name"/);
    expect(control(html, 'fc_region')).toMatch(/autocomplete="address-level1"/);
    expect(control(html, 'fc_calle')).toMatch(/autocomplete="address-line1"/);
    expect(control(html, 'fc_depto')).toMatch(/autocomplete="address-line2"/);
    expect(control(html, 'fc_telefono')).toMatch(/autocomplete="tel"/);
  });
  test('el teléfono abre el teclado numérico', () => {
    expect(control(html, 'fc_telefono')).toMatch(/type="tel"/);
    expect(control(html, 'fc_telefono')).toMatch(/inputmode="tel"/);
  });
  test('la región: las 16, de norte a sur, con "Elige tu región" primero', () => {
    const sel = html.slice(html.indexOf('id="fc_region"'), html.indexOf('</select>'));
    const opciones = [...sel.matchAll(/<option value="([^"]*)"/g)].map(m => m[1]);
    expect(opciones).toHaveLength(17);
    expect(opciones.slice(0, 3)).toEqual(['', '15', '01']);
    expect(sel).toMatch(/Elige tu región/);
  });
  test('la comuna es un combobox (lo arma la página dentro de su caja)', () => {
    expect(html).toMatch(/id="fc_comuna_cbx"/);
    expect(html).toMatch(/<label for="fc_comuna">Comuna<\/label>/);
  });
  test('cada error va junto a su campo, unido por aria-describedby', () => {
    for (const c of ['nombre', 'region', 'calle', 'numero', 'depto', 'referencia', 'telefono']) {
      expect(control(html, `fc_${c}`), c).toMatch(new RegExp(`aria-describedby="[^"]*fc_${c}_err`));
      expect(html, c).toMatch(new RegExp(`id="fc_${c}_err"`));
    }
  });
  test('depto y referencia dicen que son opcionales', () => {
    expect(html).toMatch(/Depto \/ casa <span class="fc-opc">\(opcional\)<\/span>/);
    expect(html).toMatch(/Referencia para el courier <span class="fc-opc">\(opcional\)<\/span>/);
  });
  test('un resumen arriba, para cuando el envío no pasa', () => {
    expect(html.indexOf('id="fcResumen"')).toBeGreaterThan(-1);
    expect(html.indexOf('id="fcResumen"')).toBeLessThan(html.indexOf('id="fc_nombre"'));
  });
});

describe('lo que pide la campaña', () => {
  test('sin aprobación ni variantes: ni la casilla ni las preguntas', () => {
    const html = pantallaHTML(CAMPANA);
    expect(html).not.toMatch(/fc_aprobacion/);
    expect(html).not.toMatch(/data-variante/);
  });
  test('con aprobación: la casilla, y el brief lo avisa', () => {
    const html = pantallaHTML(CON_TODO);
    expect(control(html, 'fc_aprobacion')).toMatch(/type="checkbox"/);
    expect(html).toContain(TEXTO_APROBACION);
    expect(TEXTO_APROBACION).toBe('Entiendo que no publico nada sin la aprobación de la marca');
    expect(html).toMatch(/class="fc-aprob-nota"/);
  });
  test('una pregunta por variante, con sus opciones (escapadas)', () => {
    const html = pantallaHTML(CON_TODO);
    expect(html.match(/<fieldset class="fc-campo fc-variante"/g)).toHaveLength(2);
    expect([...html.matchAll(/name="variante_0" value="([^"]+)"/g)].map(m => m[1])).toEqual(['S', 'M', 'L']);
    expect(html).toContain('Color &lt;b&gt;');
    expect(html).toContain('value="Rojo &amp; azul"');
    expect(html).not.toContain('Color <b>');
  });
});

describe('opcionesComuna', () => {
  test('las de la región, y "provi" encuentra Providencia y "nunoa" Ñuñoa (sin tildes)', () => {
    const rm = opcionesComuna('13');
    expect(rm).toHaveLength(52);
    expect(filtrarOpciones(rm, 'provi')).toEqual([{ v: '13123', l: 'Providencia' }]);
    expect(filtrarOpciones(rm, 'nunoa')).toEqual([{ v: '13120', l: 'Ñuñoa' }]);
    expect(opcionesComuna('')).toEqual([]);
  });
});

describe('marcasDelServidor', () => {
  test('los campos que devolvió la base, en los nombres de la página', () => {
    expect(marcasDelServidor(['comuna', 'numero', 'variantes', 'aprobacion', 'rut'], CON_TODO.variantes))
      .toEqual(['comuna', 'numero', 'variante_0', 'variante_1', 'aprobacion']);
    expect(marcasDelServidor(null, [])).toEqual([]);
  });
  test('cada marca tiene su nombre para el resumen', () => {
    for (const c of ['nombre', 'region', 'comuna', 'calle', 'numero', 'depto', 'referencia', 'telefono', 'aprobacion',
      'consiente']) expect(ETIQUETAS[c], c).toBeTruthy();
  });
});
