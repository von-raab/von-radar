// Mejoras · bordes-contraste (hallazgo accesibilidad-8): el borde de los campos, los selects y los chips medía
// 1,46:1 contra el fondo (#D0D0C8 sobre #F8F8F5) y WCAG 1.4.11 pide 3:1 para lo que hace falta ver para reconocer
// un control. El borde de esos controles es su propio token, --app-control-borde, en claro y en oscuro; el del chip
// elegido es el dorado --app-am-borde (antes el tinte --app-am-200, 1,2:1: el elegido se veía menos que los otros).
// --app-control sigue siendo el trazo suave de lo demás (botones secundarios, vacíos punteados, subrayados, barras).
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { contraste, CLARO, OSCURO, OSCURO_SISTEMA, temaCompleto } from './contraste-css.js';

const DIR_PANTALLAS = join(import.meta.dirname, 'pantallas');

describe('contraste de WCAG', () => {
  test('la fórmula da los valores conocidos', () => {
    expect(contraste('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contraste('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
    expect(contraste('#FFFFFF', '#FFFFFF')).toBe(1);
    // el hallazgo: el borde de antes contra el fondo de la página
    expect(contraste('#D0D0C8', '#F8F8F5')).toBeCloseTo(1.46, 2);
  });
});

describe('el borde de campos, selects y chips llega a 3:1 (WCAG 1.4.11)', () => {
  const FONDOS = ['--app-surface', '--app-ground', '--app-raised'];
  for (const [nombre, tema] of [['claro', CLARO], ['oscuro', temaCompleto(OSCURO)], ['oscuro del sistema', temaCompleto(OSCURO_SISTEMA)]]) {
    test(`en ${nombre}, --app-control-borde contra la superficie, el fondo y lo elevado`, () => {
      const borde = tema['--app-control-borde'];
      expect(borde, '--app-control-borde no está definido').toMatch(/^#[0-9A-Fa-f]{6}$/);
      for (const f of FONDOS) expect(contraste(borde, tema[f]), `${borde} sobre ${f} ${tema[f]}`).toBeGreaterThanOrEqual(3);
    });
  }

  // El chip elegido (y el campo de Ajustes que alguien cambió) no puede quedar con menos borde que uno sin elegir:
  // su borde es el dorado --app-am-borde, que también llega a 3:1.
  for (const [nombre, tema] of [['claro', CLARO], ['oscuro', temaCompleto(OSCURO)], ['oscuro del sistema', temaCompleto(OSCURO_SISTEMA)]]) {
    test(`en ${nombre}, --app-am-borde (el chip elegido) contra la superficie, el fondo y lo elevado`, () => {
      const borde = tema['--app-am-borde'];
      expect(borde, '--app-am-borde no está definido').toMatch(/^#[0-9A-Fa-f]{6}$/);
      for (const f of FONDOS) expect(contraste(borde, tema[f]), `${borde} sobre ${f} ${tema[f]}`).toBeGreaterThanOrEqual(3);
    });
  }

  test('el oscuro elegido y el del sistema usan los mismos bordes', () => {
    expect(OSCURO_SISTEMA['--app-control-borde']).toBe(OSCURO['--app-control-borde']);
    expect(OSCURO_SISTEMA['--app-am-borde']).toBe(OSCURO['--app-am-borde']);
  });

  test('el borde no queda pesado: más claro que el texto tenue', () => {
    // 3:1 sí, pero sin pasar a ser una línea de texto: el borde queda por debajo de --app-faint en contraste.
    expect(contraste(CLARO['--app-control-borde'], CLARO['--app-surface'])).toBeLessThan(contraste(CLARO['--app-faint'], CLARO['--app-surface']));
    const osc = temaCompleto(OSCURO);
    expect(contraste(osc['--app-control-borde'], osc['--app-surface'])).toBeLessThan(contraste(osc['--app-faint'], osc['--app-surface']));
  });
});

// Los controles cuyo borde es lo que los hace reconocibles: los campos, los selects, los chips para filtrar y las
// casillas propias. Si una regla de B para uno de ellos pinta el borde con --app-control (el trazo suave), vuelve el
// 1,46:1.
const CONTROLES = [
  /\b(input|select|textarea)\b/, /\.tag\b/, /\.pkbtn\b/, /\.cmpchip\b/, /\.pchip2\b/, /\.bbuscar\b/, /\.celegir\b/,
  /\.ep-url\b/, /\.resp-agregar\b/, /\.scpq-in\b/, /#cvLinks\b/, /\.cv-pz-quien\b/, /\.persinput\b/,
];
const reglas = css => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(m => ({ selector: m[1].trim(), cuerpo: m[2] }));

describe('las reglas de campos, selects y chips usan --app-control-borde y --app-am-borde', () => {
  test('ningún borde de control se pinta con --app-control', () => {
    const malas = [];
    for (const archivo of readdirSync(DIR_PANTALLAS).filter(n => n.endsWith('.css'))) {
      for (const { selector, cuerpo } of reglas(readFileSync(join(DIR_PANTALLAS, archivo), 'utf8'))) {
        if (!CONTROLES.some(r => r.test(selector))) continue;
        // los estados que no son el reposo (apagado, vacío) pueden ir más suaves: 1.4.11 no pide 3:1 ahí
        if (/:disabled|:empty|\[aria-disabled/.test(selector)) continue;
        if (/(^|;)\s*(border|border-color|border-(top|right|bottom|left)(-color)?)\s*:[^;]*var\(--app-control\)/.test(cuerpo)
          || /box-shadow\s*:\s*inset[^;]*var\(--app-control\)/.test(cuerpo)) malas.push(`${archivo}: ${selector.slice(-80)}`);
        // el elegido o cambiado: el tinte --app-am-200 de borde queda en 1,2:1; va el dorado --app-am-borde
        if (/(^|;)\s*(border|border-color)\s*:[^;]*var\(--app-am-200\)/.test(cuerpo)) malas.push(`${archivo}: ${selector.slice(-80)} (am-200)`);
      }
    }
    expect(malas).toEqual([]);
  });
});

// S107 · P12: en oscuro, el texto blanco sobre el rojo de peligro (#E5566F) daba 3,56:1. El texto sobre --app-neg es su
// propio token, --app-neg-sobre: blanco en claro y casi negro en los dos oscuros. Los botones rojos y el número de
// vencidas del calendario lo usan, no un #fff fijo.
describe('el texto sobre el rojo de peligro llega a 4,5:1 (WCAG 1.4.3)', () => {
  for (const [nombre, tema] of [['claro', CLARO], ['oscuro', temaCompleto(OSCURO)], ['oscuro del sistema', temaCompleto(OSCURO_SISTEMA)]]) {
    test(`en ${nombre}, --app-neg-sobre sobre --app-neg`, () => {
      const sobre = tema['--app-neg-sobre'];
      expect(sobre, '--app-neg-sobre no está definido').toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(contraste(sobre, tema['--app-neg'])).toBeGreaterThanOrEqual(4.5);
    });
  }

  test('ninguna regla pinta texto fijo sobre el fondo --app-neg', () => {
    const malas = [];
    for (const archivo of readdirSync(DIR_PANTALLAS).filter(n => n.endsWith('.css'))) {
      for (const { selector, cuerpo } of reglas(readFileSync(join(DIR_PANTALLAS, archivo), 'utf8'))) {
        if (!/background(-color)?\s*:\s*var\(--app-neg\)/.test(cuerpo)) continue;
        const color = /(?:^|;)\s*color\s*:\s*([^;]+)/.exec(cuerpo)?.[1].trim();
        if (color && color !== 'var(--app-neg-sobre)') malas.push(`${archivo}: ${selector.slice(-60)} → ${color}`);
      }
    }
    expect(malas).toEqual([]);
  });
});
