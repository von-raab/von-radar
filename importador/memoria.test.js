// La base en memoria (importador/memoria.js), que usan los tests de la carga. COD-2 (S116): una base se puede armar
// desde la foto de otra, para importar el fixture sintético una sola vez y clonarlo en cada test (antes se importaba
// 48 veces y el archivo se pasaba de tiempo con el Mac cargado).
import { describe, test, expect } from 'vitest';
import { crearBaseMemoria } from './memoria.js';

describe('foto y desde', () => {
  test('una base armada desde la foto de otra tiene lo mismo: filas, ids que siguen, escrituras y corridas', async () => {
    const a = crearBaseMemoria();
    await a.upsert('personas', [{ id: 'p1', nombre: 'Sintética' }], 'id');
    await a.insertar('cuentas', [{ persona_id: 'p1' }]);
    await a.insertar('importaciones', [{ conteos: {} }]);
    await a.rpc('cruzar', { x: 1 });
    const b = crearBaseMemoria({ desde: a.foto() });
    expect(b.tablas).toEqual(a.tablas);
    expect(b.escrituras).toEqual(a.escrituras);
    expect(b.corridas).toEqual(a.corridas);
    expect(b.llamadas).toEqual(a.llamadas);
    await b.insertar('cuentas', [{ persona_id: 'p1' }]);
    expect(b.tablas.cuentas.map(c => c.id)).toEqual([1, 2]);
  });

  test('no comparte nada con la original: cambiar una no cambia la otra ni la foto', async () => {
    const a = crearBaseMemoria();
    await a.upsert('personas', [{ id: 'p1', nombre: 'Sintética' }], 'id');
    const foto = a.foto();
    const b = crearBaseMemoria({ desde: foto });
    await b.upsert('personas', [{ id: 'p1', nombre: 'Otra' }], 'id');
    await b.insertar('cuentas', [{ persona_id: 'p1' }]);
    expect(a.tablas.personas[0].nombre).toBe('Sintética');
    expect(a.tablas.cuentas).toEqual([]);
    expect(crearBaseMemoria({ desde: foto }).tablas.personas[0].nombre).toBe('Sintética');
    expect(crearBaseMemoria({ desde: foto }).escrituras.insertar).toBe(0);
  });

  test('sin desde, la base de siempre: vacía, con la fila de config_equipo', () => {
    const b = crearBaseMemoria();
    expect(b.tablas.config_equipo).toHaveLength(1);
    expect(b.tablas.personas).toEqual([]);
  });
});
