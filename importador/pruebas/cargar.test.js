import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { mapear } from '../mapeo.js';
import { cargar, verificar } from '../cargar.js';
import { INTOCABLES } from '../esquema.js';
import { repositorioMemoria } from '../repositorio-memoria.js';

const D = JSON.parse(readFileSync(new URL('./fixtures/datos-sintetico.json', import.meta.url)));
const filas = () => mapear(D);

describe('cargar', () => {
  test('la primera corrida crea todo y lo informa por tabla', async () => {
    const repo = repositorioMemoria();
    const informe = await cargar(repo, filas());

    expect(informe.personas).toEqual({ nuevas: 4, actualizadas: 0, iguales: 0, total: 4 });
    expect(informe.cuentas.nuevas).toBe(5);
    expect(repo.filasDe('personas')).toHaveLength(4);
  });

  test('la segunda corrida no cambia nada ni escribe', async () => {
    const repo = repositorioMemoria();
    await cargar(repo, filas());
    repo.escrituras.length = 0;

    const informe = await cargar(repo, filas());

    for (const tabla of Object.keys(informe)) {
      expect({ tabla, ...informe[tabla] })
        .toMatchObject({ tabla, nuevas: 0, actualizadas: 0 });
    }
    expect(repo.escrituras).toEqual([]);
  });

  test('una fila que cambió en el origen se informa como actualizada', async () => {
    const repo = repositorioMemoria();
    await cargar(repo, filas());

    const segundas = filas();
    segundas.personas.find(p => p.id === 'IG:1001').seg = 99999;
    const informe = await cargar(repo, segundas);

    expect(informe.personas).toMatchObject({ nuevas: 0, actualizadas: 1, iguales: 3 });
    expect(repo.filasDe('personas').find(p => p.id === 'IG:1001').seg).toBe(99999);
  });

  test('--dry-run informa lo mismo pero no escribe una sola fila', async () => {
    const repo = repositorioMemoria();
    const informe = await cargar(repo, filas(), { dryRun: true });

    expect(informe.personas.nuevas).toBe(4);
    expect(repo.escrituras).toEqual([]);
    expect(repo.filasDe('personas')).toEqual([]);
  });

  test('nunca escribe en las tablas del equipo', async () => {
    const repo = repositorioMemoria();
    await cargar(repo, filas());
    const tocadas = repo.escrituras.map(e => e.tabla);
    INTOCABLES.forEach(t => expect(tocadas).not.toContain(t));
  });

  test('deja en paz lo que creó el equipo a mano', async () => {
    const aMano = { id: 'MAN:1', usuario_norm: 'amano', nombre: 'A Mano', tramo: 'Nano',
                    seg: 10, er: null, medida: false, metricas: {}, origen: 'manual' };
    const repo = repositorioMemoria({ personas: [aMano] });

    const informe = await cargar(repo, filas());

    expect(informe.personas.nuevas).toBe(4);
    expect(repo.filasDe('personas').find(p => p.id === 'MAN:1')).toEqual(aMano);
  });
});

describe('verificar', () => {
  test('cuadra cuando la base tiene lo mismo que el JSON', async () => {
    const repo = repositorioMemoria();
    const f = filas();
    await cargar(repo, f);

    const { cuadra, detalle } = await verificar(repo, f);

    expect(cuadra).toBe(true);
    expect(detalle.personas).toEqual({ json: 4, base: 4 });
  });

  test('no cuadra si a la base le falta una fila, y dice en qué tabla', async () => {
    const repo = repositorioMemoria();
    const f = filas();
    await cargar(repo, f);
    f.personas.push({ ...f.personas[0], id: 'IG:9999' });
    f.conteos.personas = 5;

    const { cuadra, detalle } = await verificar(repo, f);

    expect(cuadra).toBe(false);
    expect(detalle.personas).toEqual({ json: 5, base: 4 });
    expect(detalle.cuentas).toEqual({ json: 5, base: 5 });
  });

  test('las filas hechas a mano no desbalancean la verificación', async () => {
    const repo = repositorioMemoria({ personas: [{ id: 'MAN:1', origen: 'manual' }] });
    const f = filas();
    await cargar(repo, f);

    expect((await verificar(repo, f)).cuadra).toBe(true);
  });
});
