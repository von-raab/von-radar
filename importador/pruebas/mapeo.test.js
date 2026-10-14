import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { mapear } from '../mapeo.js';
import { TABLAS, ORDEN } from '../esquema.js';

const D = JSON.parse(readFileSync(new URL('./fixtures/datos-sintetico.json', import.meta.url)));
const filas = mapear(D);
const porId = (t, id) => filas[t].find(f => f.id === id);

describe('esquema', () => {
  test('el orden de carga respeta las llaves foráneas', () => {
    expect(ORDEN.indexOf('personas')).toBeLessThan(ORDEN.indexOf('cuentas'));
    expect(ORDEN.indexOf('personas')).toBeLessThan(ORDEN.indexOf('contactos'));
    expect(ORDEN.indexOf('campanas')).toBeLessThan(ORDEN.indexOf('campana_creadores'));
    expect(ORDEN.indexOf('personas')).toBeLessThan(ORDEN.indexOf('piezas'));
  });

  test('cada tabla declara su clave natural y sus columnas', () => {
    for (const t of ORDEN) {
      expect(TABLAS[t].clave.length).toBeGreaterThan(0);
      TABLAS[t].clave.forEach(c => expect(TABLAS[t].columnas).toContain(c));
    }
  });

  test('mapear solo devuelve columnas declaradas en el esquema', () => {
    for (const t of ORDEN) {
      for (const fila of filas[t]) {
        expect(Object.keys(fila).sort()).toEqual([...TABLAS[t].columnas].sort());
      }
    }
  });
});

describe('personas', () => {
  test('fusiona las dos plantillas de la misma persona', () => {
    expect(filas.personas).toHaveLength(4);
    expect(filas.personas.map(p => p.id).sort())
      .toEqual(['IG:1001', 'IG:1004', 'IG:1005', 'TT:1003']);
  });

  test('guarda el usuario normalizado para poder cruzar', () => {
    expect(porId('personas', 'IG:1001').usuario_norm).toBe('unapersona');
  });

  test('la persona sin usuario queda con la clave que usa la app', () => {
    expect(porId('personas', 'IG:1005').usuario_norm).toBe('#IG:1005');
  });

  test('los seguidores son la suma de las cuentas y el tramo se recalcula', () => {
    const p = porId('personas', 'IG:1001');
    expect(p.seg).toBe(20000);
    expect(p.tramo).toBe('Micro');
  });

  test('marca el origen como importado, no manual', () => {
    filas.personas.forEach(p => expect(p.origen).toBe('import'));
  });

  test('el resto de los campos de la app viaja en metricas', () => {
    const m = porId('personas', 'IG:1001').metricas;
    expect(m.edades).toHaveLength(6);
    expect(m.paises[0]).toEqual(['Chile', 0.82]);
    expect(m.marcas[0].marca).toBe('Marca Falsa');
    expect(m).not.toHaveProperty('contacto');
    expect(m).not.toHaveProperty('cuentas');
  });
});

describe('cuentas', () => {
  test('una fila por cuenta, sin repetir (red, usuario_norm)', () => {
    expect(filas.cuentas).toHaveLength(5);
    const claves = filas.cuentas.map(c => c.red + '|' + c.usuario_norm);
    expect(new Set(claves).size).toBe(5);
  });

  test('las dos cuentas de la persona fundida apuntan a la misma persona', () => {
    const suyas = filas.cuentas.filter(c => c.persona_id === 'IG:1001');
    expect(suyas.map(c => c.red).sort()).toEqual(['INSTA', 'TIK_TOK']);
  });

  test('el engagement se guarda en fracción, tal como viene', () => {
    const c = filas.cuentas.find(c => c.red === 'INSTA' && c.usuario_norm === 'unapersona');
    expect(c.er).toBe(0.05);
  });

  test('la audiencia va en un jsonb y no se pierde', () => {
    const c = filas.cuentas.find(c => c.red === 'INSTA' && c.usuario_norm === 'unapersona');
    expect(c.audiencia.edades).toEqual([0.02, 0.31, 0.44, 0.15, 0.07, 0.01]);
    expect(c.audiencia.ciudades[0]).toEqual(['Santiago', 0.55]);
  });

  test('una cuenta sin audiencia medida deja el jsonb en null', () => {
    const c = filas.cuentas.find(c => c.usuario_norm === 'tercerapersona');
    expect(c.audiencia).toBeNull();
  });
});

describe('contactos', () => {
  test('una fila por persona, con los campos personales en columnas', () => {
    expect(filas.contactos).toHaveLength(4);
    const c = filas.contactos.find(c => c.persona_id === 'IG:1001');
    expect(c.rut).toBe('11.111.111-1');
    expect(c.tarifa).toBe(250000);
  });

  test('el resto de la ficha viaja en datos', () => {
    const c = filas.contactos.find(c => c.persona_id === 'IG:1001');
    expect(c.datos.nicho).toBe('moda');
    expect(c.datos).not.toHaveProperty('rut');
  });
});

describe('campanas y participación', () => {
  test('toma las campañas de meta', () => {
    expect(filas.campanas.map(c => c.id).sort()).toEqual(['prueba-otono', 'prueba-verano']);
    expect(porId('campanas', 'prueba-verano').cliente).toBe('Marca Falsa');
    expect(porId('campanas', 'prueba-verano').resumen.piezas).toBe(4);
  });

  test('cada hist es una fila de campana_creadores, atada por nombre de campaña', () => {
    expect(filas.campana_creadores).toHaveLength(2);
    const cc = filas.campana_creadores.find(x => x.persona_id === 'IG:1001');
    expect(cc.campana_id).toBe('prueba-verano');
    expect(cc.publicaciones).toBe(2);
    expect(cc.impresiones).toBe(5000);
    expect(cc.activo).toBe(true);
  });
});

describe('piezas', () => {
  test('una fila por top_post, con id estable y persona', () => {
    expect(filas.piezas).toHaveLength(2);
    const p = filas.piezas.find(x => x.persona_id === 'IG:1001');
    expect(p.link).toBe('https://instagram.com/p/falso1');
    expect(p.impresiones).toBe(4000);
    expect(p.er).toBe(0.05);
    expect(p.id).toBe(mapear(D).piezas.find(x => x.persona_id === 'IG:1001').id);
  });

  test('el id de la pieza no lleva datos de la persona', () => {
    filas.piezas.forEach(p => expect(p.id).toMatch(/^pieza_[0-9a-f]{16}$/));
  });
});

describe('despachos', () => {
  test('una fila por envío de la planilla', () => {
    expect(filas.despachos).toHaveLength(3);
    filas.despachos.forEach(d => expect(d.id).toMatch(/^desp_[0-9a-f]{16}$/));
  });

  test('cruza con la base por metaid y, si no hay, por handle', () => {
    const porNombre = n => filas.despachos.find(d => d.nombre === n);
    expect(porNombre('Una Persona').persona_id).toBe('IG:1001');
    expect(porNombre('Otra Persona').persona_id).toBe('TT:1003');
    expect(porNombre('Nadie Conocido').persona_id).toBeNull();
  });
});

describe('config_equipo', () => {
  test('una sola fila con el bench y el resto de meta', () => {
    expect(filas.config_equipo).toHaveLength(1);
    const c = filas.config_equipo[0];
    expect(c.bench.emv_imp).toBe(12.5);
    expect(c.meta.generado).toBe('2026-01-15');
    expect(c.meta.fuentes[0].archivo).toBe('export-prueba.csv');
    expect(c.meta).not.toHaveProperty('bench');
    expect(c.meta).not.toHaveProperty('campanas');
    expect(c.meta.despachos).not.toHaveProperty('filas');
  });
});

describe('conteos', () => {
  test('resume cuántas filas sale por tabla', () => {
    expect(mapear(D).conteos).toEqual({
      personas: 4, cuentas: 5, contactos: 4, campanas: 2,
      campana_creadores: 2, piezas: 2, despachos: 3, config_equipo: 1,
    });
  });
});
