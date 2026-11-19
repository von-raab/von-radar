import { describe, it, expect } from 'vitest';
import { sinDatosPersonales, armarCopia, copiaValida, edadCopia, textoEdad, ESQUEMA_COPIA, EDAD_MAX_MS,
  TABLAS_FUERA, CAMPOS_PERSONALES } from './cache.js';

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
    expect(CAMPOS_PERSONALES).toEqual(['rut', 'telefono', 'direccion', 'email']);
    expect(s.ediciones.map(e => e.id)).toEqual([1, 6]);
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
