// Las redes (S64, H-seg 6): el ícono de una red se arma con `cuentas.red`, que viene de la base. Aunque la base ya
// solo acepta las cuatro llaves de RED, lo que se pinta va escapado: un valor raro no puede abrir HTML. Que la grilla de
// Creadores no arme el href a mano: src/revisiones/escape-y-formato.test.js.
import { describe, test, expect } from 'vitest';
import { RED, logo, usoRed } from './redes.js';

const MALA = '"/><img src=x onerror=alert(1)>';

describe('logo y usoRed', () => {
  test('una red conocida apunta a su símbolo', () => {
    expect(logo('INSTA')).toBe('<svg class="redlogo" aria-hidden="true"><use href="#l-INSTA"/></svg>');
    expect(usoRed('TIK_TOK')).toBe('<use href="#l-TIK_TOK"/>');
  });
  test('un valor con HTML queda escapado y no abre etiquetas', () => {
    for (const html of [logo(MALA), usoRed(MALA)]) {
      expect(html).not.toContain('<img');
      expect(html).toContain('&quot;/&gt;&lt;img');
    }
  });
  test('RED trae justo las cuatro llaves que acepta la base', () => {
    expect(Object.keys(RED).sort()).toEqual(['INSTA', 'TIK_TOK', 'TWEET', 'YOUTUBE']);
  });
});
