// esB() y VERSION (S30): esB mira el atributo data-diseno que pone src/diseno.js en <html>.
// Sin DOM en Vitest, el documento es de mentira: basta con documentElement.dataset.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { VERSION, esB } from './version.js';

const documento = dataset => vi.stubGlobal('document', { documentElement: { dataset } });
afterEach(() => vi.unstubAllGlobals());

test('VERSION es la 1.0', () => {
  expect(VERSION).toBe('1.0');
});

describe('esB', () => {
  test('es true solo con data-diseno="b"', () => {
    documento({ diseno: 'b' });
    expect(esB()).toBe(true);
  });
  test('es false sin el atributo (A, la versión de siempre)', () => {
    documento({});
    expect(esB()).toBe(false);
  });
  test('es false con cualquier otro valor', () => {
    documento({ diseno: 'a' });
    expect(esB()).toBe(false);
  });
});
