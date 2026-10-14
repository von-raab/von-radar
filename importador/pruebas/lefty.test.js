import { describe, test, expect } from 'vitest';
import { CONTRATO, leerExportLefty } from '../fuentes/lefty.js';

describe('fuente Lefty', () => {
  test('el contrato dice que devuelve el mismo JSON que ya consume mapear()', () => {
    expect(CONTRATO.devuelve).toMatch(/meta/);
    expect(CONTRATO.devuelve).toMatch(/personas/);
  });

  test('todavía no está implementada y lo dice al intentar usarla', async () => {
    await expect(leerExportLefty('/tmp/export.csv'))
      .rejects.toThrow(/§9\.3|motor|archivos de ejemplo/i);
  });
});
