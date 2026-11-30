// VERSION (S31). 2026-11-19: esB() se fue con el diseño clásico (src/revisiones/un-solo-diseno.test.js revisa que nadie lo use).
import { test, expect } from 'vitest';
import * as version from './version.js';

test('VERSION es la 1.0', () => {
  expect(version.VERSION).toBe('1.0');
});

test('version.js ya no exporta esB', () => {
  expect('esB' in version).toBe(false);
});
