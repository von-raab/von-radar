import { describe, test, expect } from 'vitest';
import { METRICAS, inicioSemana, semanasDe, usoPorPersona, duracionSeg, fmtDuracion, resumirCargas } from './eficiencia.js';

// Un miércoles: 2026-10-28 (la semana empieza el lunes 26).
const MIE = new Date(2026, 9, 28, 15, 0);
const iso = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();

describe('semanas', () => {
  test('inicioSemana da el lunes a medianoche local', () => {
    expect(inicioSemana(MIE)).toEqual(new Date(2026, 9, 26));
    expect(inicioSemana(new Date(2026, 9, 26, 1))).toEqual(new Date(2026, 9, 26));   // el lunes mismo
    expect(inicioSemana(new Date(2026, 10, 1, 23))).toEqual(new Date(2026, 9, 26));  // el domingo cierra la semana
  });

  test('semanasDe cubre el rango de lunes a lunes, con clave y etiqueta', () => {
    const s = semanasDe({ desde: iso(2026, 10, 7), hasta: MIE });
    expect(s.map(x => x.clave)).toEqual(['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26']);
    expect(s.map(x => x.etiqueta)).toEqual(['5 oct', '12 oct', '19 oct', '26 oct']);
  });

  test('sin desde parte 13 semanas atrás, y un rango largo se queda con las últimas', () => {
    expect(semanasDe({ hasta: MIE })).toHaveLength(13);
    expect(semanasDe({ desde: iso(2025, 1, 1), hasta: MIE, maximo: 4 }).map(x => x.clave))
      .toEqual(['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26']);
    expect(semanasDe({ desde: iso(2027, 1, 1), hasta: MIE })).toHaveLength(1);   // un desde en el futuro no rompe
  });
});

describe('usoPorPersona', () => {
  const miembros = [
    { user_id: 'u1', email: 'uno@example.com', nombre: 'Uno', rol: 'admin' },
    { user_id: 'u2', email: 'dos@example.com', nombre: null, rol: 'equipo' },
    { user_id: null, email: 'tres@example.com', nombre: 'Sin cuenta', rol: 'equipo' },
  ];
  const semanas = semanasDe({ desde: iso(2026, 10, 19), hasta: MIE });

  test('suma sesiones, vistas, campañas y propuestas en la semana de cada fecha, y el total', () => {
    const filas = usoPorPersona({
      actividad: [
        { user_id: 'u1', tipo: 'sesion', creado: iso(2026, 10, 20) },
        { user_id: 'u1', tipo: 'vista', creado: iso(2026, 10, 20) },
        { user_id: 'u1', tipo: 'vista', creado: iso(2026, 10, 27) },
        { user_id: 'u1', tipo: 'ficha', creado: iso(2026, 10, 27) },        // no se cuenta
        { user_id: 'u2', tipo: 'sesion', creado: iso(2026, 10, 27) },
        { user_id: 'u1', tipo: 'sesion', creado: iso(2026, 10, 1) },         // fuera del rango
      ],
      campanas: [{ created_by: 'u1', created_at: iso(2026, 10, 28) }, { created_by: null, created_at: iso(2026, 10, 28) }],
      propuestas: [{ owner: 'u2', created_at: iso(2026, 10, 22) }],
      miembros, semanas,
    });
    expect(filas.map(f => f.nombre)).toEqual(['Uno', 'dos@example.com']);
    expect(filas[0].total).toEqual({ sesiones: 1, vistas: 2, campanas: 1, propuestas: 0 });
    expect(filas[0].semanas).toEqual([
      { sesiones: 1, vistas: 1, campanas: 0, propuestas: 0 },
      { sesiones: 0, vistas: 1, campanas: 1, propuestas: 0 },
    ]);
    expect(filas[1].total).toEqual({ sesiones: 1, vistas: 0, campanas: 0, propuestas: 1 });
    // la campaña del importador (sin autor) no es de nadie y no aparece
  });

  test('quien ya no está en miembros va al final, y sin actividad no aparece; los miembros sin cuenta tampoco', () => {
    const filas = usoPorPersona({
      actividad: [{ user_id: 'viejo', tipo: 'sesion', creado: iso(2026, 10, 27) }],
      campanas: [], propuestas: [], miembros, semanas,
    });
    // sin actividad empatan en 0 y van por nombre; el que ya no está, al final
    expect(filas.map(f => f.nombre)).toEqual(['dos@example.com', 'Uno', 'Ya no está en el equipo']);
    expect(filas[2]).toMatchObject({ user_id: null, total: { sesiones: 1 } });
    expect(usoPorPersona({ actividad: [], campanas: [], propuestas: [], miembros, semanas })).toHaveLength(2);
  });

  test('las métricas son las cuatro cifras', () => {
    expect(METRICAS.map(([k]) => k)).toEqual(['sesiones', 'vistas', 'campanas', 'propuestas']);
  });
});

describe('cargas', () => {
  const c = (seg, extra = {}) => ({ fuente: 'json', inicio: '2026-10-20T10:00:00Z',
    fin: new Date(Date.parse('2026-10-20T10:00:00Z') + seg * 1000).toISOString(), filas: 100, cuentas: 10, ok: true, ...extra });

  test('duracionSeg y fmtDuracion', () => {
    expect(duracionSeg(c(90))).toBe(90);
    expect(duracionSeg({ inicio: '2026-10-20T10:00:00Z', fin: '2026-10-20T09:00:00Z' })).toBe(0);
    expect(fmtDuracion(12)).toBe('12 s');
    expect(fmtDuracion(90)).toBe('1 min 30 s');
    expect(fmtDuracion(120)).toBe('2 min');
    expect(fmtDuracion(9000)).toBe('2,5 h');
  });

  test('resumirCargas suma filas, cuentas y tiempo, y cuenta las que fallaron por fuente', () => {
    const r = resumirCargas([c(60), c(30, { fuente: 'lefty-fotos', ok: false, filas: 40, cuentas: 38 }), c(10)]);
    expect(r).toEqual({ n: 3, filas: 240, cuentas: 58, seg: 100, ok: 2, fallidas: 1, porFuente: { json: 2, 'lefty-fotos': 1 } });
    expect(resumirCargas([])).toMatchObject({ n: 0, filas: 0, seg: 0 });
  });
});
