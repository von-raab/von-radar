import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { sinDatosPersonales, armarCopia, copiaValida, edadCopia, textoEdad, ESQUEMA_COPIA, EDAD_MAX_MS,
  TABLAS_FUERA, CAMPOS_PERSONALES, crearCopiaEspaciada, COPIA_CADA_MS } from './cache.js';

// Filas sintéticas con la forma de las de la base (sin datos reales: solo marcadores).
const filas = () => ({
  personas: [{ id: 'p1', usuario: 'uno' }, { id: 'p2', usuario: 'dos' }],
  cuentas: [{ id: 1, persona_id: 'p1', red: 'INSTA' }],
  contactos: [{ persona_id: 'p1', rut: 'X-RUT', telefono: 'X-TEL', direccion: 'X-DIR', email: 'X-MAIL' }],
  campanas: [], campana_creadores: [], piezas: [],
  despachos: [{ id: 1, persona_id: 'p1', nombre: 'X-NOM', rut: 'X-RUT', telefono: 'X-TEL' }],
  config_equipo: [{ bench: {}, version: 3 }],
  propuestas: [{ id: 'pr1', version: 2 }],
  ediciones: [
    { id: 1, persona_id: 'p1', campo: 'nom', valor: 'Nombre editado' },
    { id: 2, persona_id: 'p1', campo: 'telefono', valor: 'X-TEL' },
    { id: 3, persona_id: 'p1', campo: 'email', valor: 'X-MAIL' },
    { id: 4, persona_id: 'p2', campo: 'rut', valor: 'X-RUT' },
    { id: 5, persona_id: 'p2', campo: 'direccion', valor: 'X-DIR' },
    { id: 6, persona_id: 'p2', campo: 'tarifa', valor: '1000' },
  ],
});
const HORA = 3600 * 1000;
const T0 = Date.UTC(2026, 10, 3, 12, 0, 0);

describe('sinDatosPersonales', () => {
  it('deja vacías las tablas con datos de contacto (contactos y despachos)', () => {
    const s = sinDatosPersonales(filas());
    expect(TABLAS_FUERA).toEqual(['contactos', 'despachos', 'avisos']);
    expect(s.contactos).toEqual([]);
    expect(s.despachos).toEqual([]);
  });

  it('S92: los avisos tampoco van (son de la sesión y cambian en otro aparato); una copia sin ellos sigue valiendo', () => {
    const s = sinDatosPersonales({ ...filas(), avisos: [{ id: 1, tipo: 'mencion' }] });
    expect(s.avisos).toEqual([]);
  });

  it('quita las ediciones de RUT, teléfono, dirección y correo, y deja las demás', () => {
    const s = sinDatosPersonales(filas());
    expect(CAMPOS_PERSONALES).toEqual(expect.arrayContaining(['rut', 'telefono', 'direccion', 'email']));
    expect(s.ediciones.map(e => e.id)).toEqual([1, 6]);
  });

  it('SEG-1: CAMPOS_PERSONALES es la lista de la base (private.campos_sensibles, la última migración que la define)', () => {
    const dir = join(import.meta.dirname, '..', '..', 'supabase', 'migrations');
    const defs = readdirSync(dir).sort().map(f => readFileSync(join(dir, f), 'utf8'))
      .flatMap(sql => [...sql.matchAll(/create (?:or replace )?function private\.campos_sensibles\(\)[\s\S]*?\$\$([\s\S]*?)\$\$/g)].map(m => m[1]));
    expect(defs.length).toBeGreaterThan(0);
    const enLaBase = [...defs[defs.length - 1].matchAll(/'([a-z_]+)'/g)].map(m => m[1]);
    expect([...CAMPOS_PERSONALES].sort()).toEqual([...enLaBase].sort());
  });

  it('no deja ningún marcador de contacto en lo que se guarda', () => {
    const texto = JSON.stringify(sinDatosPersonales(filas()));
    expect(texto).not.toMatch(/X-(RUT|TEL|DIR|MAIL|NOM)/);
  });

  it('conserva el resto tal cual y no cambia las filas que recibe', () => {
    const f = filas();
    const s = sinDatosPersonales(f);
    expect(s.personas).toEqual(f.personas);
    expect(s.cuentas).toEqual(f.cuentas);
    expect(s.propuestas).toEqual(f.propuestas);
    expect(f.contactos).toHaveLength(1);
    expect(f.ediciones).toHaveLength(6);
  });

  it('aguanta tablas que faltan', () => {
    const s = sinDatosPersonales(/** @type {any} */ ({ personas: [] }));
    expect(s.contactos).toEqual([]);
    expect(s.despachos).toEqual([]);
    expect(s.ediciones).toEqual([]);
  });
});

describe('armarCopia', () => {
  it('lleva la versión del esquema, el usuario, la hora y las filas sin datos personales', () => {
    const c = armarCopia(filas(), 'u-1', T0);
    expect(c.esquema).toBe(ESQUEMA_COPIA);
    expect(c.user_id).toBe('u-1');
    expect(c.guardada).toBe(T0);
    expect(c.filas.contactos).toEqual([]);
    expect(c.filas.personas).toHaveLength(2);
  });
});

describe('copiaValida', () => {
  const buena = () => armarCopia(filas(), 'u-1', T0);

  it('acepta la copia del mismo usuario, del esquema actual y de menos de 7 días', () => {
    expect(copiaValida(buena(), 'u-1', T0 + HORA)).toBe(true);
    expect(copiaValida(buena(), 'u-1', T0 + EDAD_MAX_MS - 1)).toBe(true);
  });

  it('descarta la de otro usuario', () => {
    expect(copiaValida(buena(), 'u-2', T0 + HORA)).toBe(false);
  });

  it('descarta la de 7 días o más', () => {
    expect(EDAD_MAX_MS).toBe(7 * 24 * HORA);
    expect(copiaValida(buena(), 'u-1', T0 + EDAD_MAX_MS)).toBe(false);
  });

  it('descarta la de otra versión del esquema', () => {
    expect(copiaValida({ ...buena(), esquema: ESQUEMA_COPIA + 1 }, 'u-1', T0 + HORA)).toBe(false);
  });

  it('S75: descarta la del esquema 1, de antes de campanas.archivada_en (S68)', () => {
    expect(copiaValida({ ...buena(), esquema: 1 }, 'u-1', T0 + HORA)).toBe(false);
  });

  it('S96: descarta la del esquema 7, sin el estado de aprobación de las piezas comprometidas', () => {
    expect(ESQUEMA_COPIA).toBe(8);
    expect(copiaValida({ ...buena(), esquema: 7 }, 'u-1', T0 + HORA)).toBe(false);
  });
  it('S91: descarta la del esquema 6, sin los favoritos', () => {
    expect(copiaValida({ ...buena(), esquema: 6 }, 'u-1', T0 + HORA)).toBe(false);
  });
  it('S89: descarta la del esquema 5, sin los recordatorios', () => {
    expect(copiaValida({ ...buena(), esquema: 5 }, 'u-1', T0 + HORA)).toBe(false);
  });
  it('S84: descarta la del esquema 4, sin el responsable de cada creador en campana_creadores', () => {
    expect(copiaValida({ ...buena(), esquema: 4 }, 'u-1', T0 + HORA)).toBe(false);
  });
  it('S81: descarta la del esquema 2, de cuando todo el equipo veía todas las campañas y propuestas', () => {
    expect(copiaValida({ ...buena(), esquema: 2 }, 'u-1', T0 + HORA)).toBe(false);
  });

  it('S87: descarta la del esquema 3, de antes de las piezas comprometidas (no trae piezas_plan)', () => {
    expect(copiaValida({ ...buena(), esquema: 3 }, 'u-1', T0 + HORA)).toBe(false);
  });

  it('descarta la que viene del futuro, la mal formada y la que no existe', () => {
    expect(copiaValida(buena(), 'u-1', T0 - HORA)).toBe(false);
    expect(copiaValida(null, 'u-1', T0)).toBe(false);
    expect(copiaValida({ ...buena(), filas: null }, 'u-1', T0)).toBe(false);
    expect(copiaValida({ ...buena(), filas: { personas: 'x' } }, 'u-1', T0)).toBe(false);
    expect(copiaValida({ ...buena(), guardada: 'ayer' }, 'u-1', T0)).toBe(false);
    expect(copiaValida(buena(), '', T0)).toBe(false);
  });

  it('descarta una copia que trae contactos (no debería existir)', () => {
    const c = buena();
    c.filas.contactos = [{ persona_id: 'p1' }];
    expect(copiaValida(c, 'u-1', T0 + HORA)).toBe(false);
  });
});

describe('edadCopia y textoEdad', () => {
  it('mide la edad en milisegundos, nunca negativa', () => {
    expect(edadCopia({ guardada: T0 }, T0 + 5000)).toBe(5000);
    expect(edadCopia({ guardada: T0 }, T0 - 5000)).toBe(0);
  });

  it('la dice en palabras', () => {
    expect(textoEdad(20 * 1000)).toBe('hace un momento');
    expect(textoEdad(60 * 1000)).toBe('hace 1 min');
    expect(textoEdad(59 * 60 * 1000)).toBe('hace 59 min');
    expect(textoEdad(HORA)).toBe('hace 1 h');
    expect(textoEdad(23 * HORA)).toBe('hace 23 h');
    expect(textoEdad(24 * HORA)).toBe('hace 1 día');
    expect(textoEdad(3 * 24 * HORA)).toBe('hace 3 días');
  });
});

// S106 (R9): la copia local (~6 MB) se reescribía entera 1 s después de cada guardado y de cada cambio en vivo, con el
// clon en el hilo principal: tirones de ~280 ms al escribir. Ahora se escribe como mucho cada 60 s, cuando el navegador
// queda libre, y siempre al ocultar la pestaña o salir de la página. Relojes de mentira.
describe('crearCopiaEspaciada (R9)', () => {
  /** Un reloj de mentira: `programar` anota, `pasar(ms)` corre lo que vence. */
  const reloj = () => {
    let ahora = 0, n = 0;
    const tareas = new Map();
    return {
      programar: (f, ms) => { tareas.set(++n, { f, en: ahora + ms }); return n; },
      cancelar: id => { tareas.delete(id); },
      pasar: ms => {
        ahora += ms;
        for (const [id, t] of [...tareas]) if (t.en <= ahora) { tareas.delete(id); t.f(); }
      },
      pendientes: () => tareas.size,
    };
  };
  const armar = () => {
    const r = reloj();
    const escrituras = [];
    const enReposo = vi.fn(f => f());   // el navegador libre al tiro
    const copia = crearCopiaEspaciada({ escribir: () => escrituras.push(1), programar: r.programar, cancelar: r.cancelar,
      enReposo });
    return { r, escrituras, enReposo, copia };
  };

  it('diez cambios en 30 s son una sola escritura, a los 60 s y en reposo', () => {
    const { r, escrituras, enReposo, copia } = armar();
    for (let i = 0; i < 10; i++) { copia.pronto(); r.pasar(3_000); }
    expect(escrituras).toHaveLength(0);
    r.pasar(29_999);
    expect(escrituras).toHaveLength(0);
    r.pasar(1);
    expect(escrituras).toHaveLength(1);
    expect(enReposo).toHaveBeenCalledTimes(1);
    expect(COPIA_CADA_MS).toBe(60_000);
  });

  it('sin cambios no escribe; un cambio después vuelve a esperar sus 60 s', () => {
    const { r, escrituras, copia } = armar();
    r.pasar(300_000);
    expect(escrituras).toHaveLength(0);
    copia.pronto();
    r.pasar(60_000);
    copia.pronto();
    r.pasar(59_999);
    expect(escrituras).toHaveLength(1);
    r.pasar(1);
    expect(escrituras).toHaveLength(2);
  });

  it('al ocultar la pestaña (ya) escribe lo pendiente al tiro, sin esperar reposo, y no repite', () => {
    const { r, escrituras, enReposo, copia } = armar();
    copia.pronto();
    copia.ya();
    expect(escrituras).toHaveLength(1);
    expect(enReposo).not.toHaveBeenCalled();
    expect(r.pendientes()).toBe(0);
    r.pasar(120_000);
    expect(escrituras).toHaveLength(1);
    copia.ya();   // nada pendiente: nada que escribir
    expect(escrituras).toHaveLength(1);
  });

  it('si se ocultó mientras esperaba el reposo, el reposo ya no escribe otra vez', () => {
    const r = reloj();
    const escrituras = [];
    /** @type {(() => void)[]} */
    const enEspera = [];
    const copia = crearCopiaEspaciada({ escribir: () => escrituras.push(1), programar: r.programar, cancelar: r.cancelar,
      enReposo: f => { enEspera.push(f); } });
    copia.pronto();
    r.pasar(60_000);
    expect(escrituras).toHaveLength(0);
    copia.ya();
    enEspera.forEach(f => f());
    expect(escrituras).toHaveLength(1);
  });
});
