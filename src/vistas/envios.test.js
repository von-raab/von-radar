// S95 · "Descargar envíos" de la campaña (solo en B): un .xlsx con la última respuesta de cada creador que aceptó.
// Sin red ni navegador: la base, la librería del Excel y la descarga son de mentira. Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ filas: [], fallar: false, excel: [], bajados: [], registrados: [],
  P: [{ id: 'p1', u: 'creadora_uno' }, { id: 'p2', u: 'creador_dos', fundida: 2, ids: ['p2', 'p2b'] }] }));
vi.mock('../datos/formularios.js', () => ({ leerEnvios: async () => {
  if (h.fallar) throw new Error('sin red');
  return h.filas;
} }));
vi.mock('write-excel-file/browser', () => ({ default: (filas, o) => {
  h.excel.push({ filas, o });
  return { toBlob: async () => ({ tipo: 'blob' }) };
} }));
vi.mock('../ui/descargar.js', () => ({ descargar: (blob, nombre) => h.bajados.push(nombre) }));
vi.mock('../datos/actividad.js', () => ({ registrar: (tipo, d) => h.registrados.push({ tipo, d }) }));
vi.mock('../app/estado.js', () => ({ P: h.P }));
vi.mock('../ui/fechas.js', () => ({ hoyISO: () => '2026-11-19' }));

const { descargarEnvios } = await import('./envios.js');

const r = o => ({ id: 1, campana_id: 'c1', persona_id: 'p1', acepta: true, created_at: '2026-11-10T12:00:00Z',
  nombre: 'Persona Uno', direccion: 'Calle Ficticia', numero: '123', depto: null, comuna: 'Providencia',
  region: 'Metropolitana de Santiago', telefono: '+56 9 5555 0101', referencia: null, variantes: { Talla: 'M' }, ...o });

beforeEach(() => {
  h.filas = []; h.fallar = false; h.excel.length = 0; h.bajados.length = 0; h.registrados.length = 0;
});

describe('descargarEnvios', () => {
  it('una fila por creador que aceptó (la última respuesta de cada uno, la persona fundida junta), y lo registra', async () => {
    h.filas = [r({ id: 1 }), r({ id: 2, persona_id: 'p2', created_at: '2026-11-11T12:00:00Z' }),
      r({ id: 3, persona_id: 'p2b', acepta: false, nombre: null, created_at: '2026-11-12T12:00:00Z' })];
    const x = await descargarEnvios({ id: 'c1', nombre: 'Campaña sintética' });
    expect(x).toMatchObject({ ok: true, n: 1 });
    expect(x.texto).toBe('Envíos descargados: 1 creador.');
    const filas = h.excel[0].filas;
    expect(filas).toHaveLength(2);
    expect(filas[1].map(c => c.value)).toEqual(['@creadora_uno', 'Persona Uno', 'Calle Ficticia 123', 'Providencia',
      'Metropolitana de Santiago', '+56 9 5555 0101', 'Talla: M', '']);
    expect(h.excel[0].o.sheet).toBe('Envíos');
    expect(h.bajados).toEqual(['envios-c1-2026-11-19.xlsx']);
    expect(h.registrados).toEqual([{ tipo: 'descarga_envios', d: { campana_id: 'c1', n: 1 } }]);
  });
  it('S110 (SB-06): el teléfono y la dirección salen de la respuesta, nunca de contactos', async () => {
    // contactos vacío para una y con otros valores (inventados) para la otra: el Excel trae los de la respuesta
    h.P[0].contacto = {};
    h.P[1].contacto = { telefono: '+00 0 0000 0999', direccion: 'Calle de la Ficha 9' };
    try {
      h.filas = [r({ id: 1 }), r({ id: 2, persona_id: 'p2', telefono: '+56 9 5555 0102', direccion: 'Pasaje Ficticio',
        numero: '7', depto: 'Casa 2', comuna: 'Concepción', region: 'Biobío' })];
      expect(await descargarEnvios({ id: 'c1' })).toMatchObject({ ok: true, n: 2 });
      const filas = h.excel[0].filas.slice(1).map(f => f.map(c => c.value));
      expect(filas).toEqual(expect.arrayContaining([
        ['@creadora_uno', 'Persona Uno', 'Calle Ficticia 123', 'Providencia', 'Metropolitana de Santiago', '+56 9 5555 0101',
          'Talla: M', ''],
        ['@creador_dos', 'Persona Uno', 'Pasaje Ficticio 7, Casa 2', 'Concepción', 'Biobío', '+56 9 5555 0102', 'Talla: M', ''],
      ]));
      expect(JSON.stringify(filas)).not.toContain('0999');
      expect(JSON.stringify(filas)).not.toContain('Calle de la Ficha');
    } finally {
      delete h.P[0].contacto; delete h.P[1].contacto;
    }
  });
  it('sin nadie que haya aceptado: no baja nada y lo dice', async () => {
    h.filas = [r({ acepta: false, nombre: null })];
    const x = await descargarEnvios({ id: 'c1' });
    expect(x).toEqual({ ok: false, texto: 'Nadie ha aceptado con sus datos todavía: no hay envíos que descargar.' });
    expect(h.bajados).toEqual([]);
    expect(h.registrados).toEqual([]);
  });
  it('si la base falla, lo dice y no baja nada', async () => {
    h.fallar = true;
    const x = await descargarEnvios({ id: 'c1' });
    expect(x.ok).toBe(false);
    expect(x.texto).toMatch(/No se pudieron leer los envíos/);
    expect(h.bajados).toEqual([]);
  });
  it('varios: en plural', async () => {
    h.filas = [r({ id: 1 }), r({ id: 2, persona_id: 'p2' })];
    expect((await descargarEnvios({ id: 'c1' })).texto).toBe('Envíos descargados: 2 creadores.');
  });
});
