// S101: a quién se le leen los seguidores esta semana (docs/captura-automatica.md §1): primero los creadores de campañas
// activas y propuestas abiertas, después la rotación de la base (toda cada 90 días, un treceavo por semana).
import { describe, test, expect } from 'vitest';
import { elegirPerfiles, SEMANAS_BASE, cupoBase } from './perfiles.js';

const k = (id, extra = {}) => ({ id, red: 'INSTA', usuario_norm: `sintetica_${id}`, ...extra });
const HOY = '2026-11-16';

describe('elegirPerfiles', () => {
  test('primero los activos, sin repetir cuentas (un creador en dos campañas va una vez)', () => {
    const r = elegirPerfiles({ activos: [k(1), k(2), k(1)], base: [], ultimas: new Map(), cupo: 0, tope: 500, hoy: HOY });
    expect(r.activos.map(x => x.id)).toEqual([1, 2]);
    expect(r.base).toEqual([]);
  });
  test('un activo leído esta semana (hace menos de 7 días) no se repite', () => {
    const ultimas = new Map([[1, '2026-11-12'], [2, '2026-11-09']]);
    const r = elegirPerfiles({ activos: [k(1), k(2)], base: [], ultimas, cupo: 0, tope: 500, hoy: HOY });
    expect(r.activos.map(x => x.id)).toEqual([2]);
  });
  test('la base: sin los activos, la lectura más vieja primero (las nunca leídas antes), hasta el cupo', () => {
    const ultimas = new Map([[10, '2026-06-01'], [11, '2026-03-01'], [13, '2026-08-01']]);
    const base = [k(1), k(10), k(11), k(12), k(13)];
    const r = elegirPerfiles({ activos: [k(1)], base, ultimas, cupo: 3, tope: 500, hoy: HOY });
    expect(r.base.map(x => x.id)).toEqual([12, 11, 10]);
  });
  test('la base no vuelve a leer una cuenta antes de que se cumpla su vuelta (90 días, en la semana en que vence)', () => {
    const ultimas = new Map([[10, '2026-09-01'], [11, '2026-08-24'], [12, '2026-08-23']]);
    const r = elegirPerfiles({ activos: [], base: [k(10), k(11), k(12)], ultimas, cupo: 10, tope: 500, hoy: HOY });
    expect(r.base.map(x => x.id)).toEqual([12, 11]);   // 85 y 84 días: les toca; 76 días: todavía no
  });
  test('el tope cuenta activos y base juntos: los activos primero', () => {
    const r = elegirPerfiles({ activos: [k(1), k(2), k(3)], base: [k(4), k(5), k(6)], ultimas: new Map(), cupo: 3, tope: 4, hoy: HOY });
    expect(r.activos.map(x => x.id)).toEqual([1, 2, 3]);
    expect(r.base.map(x => x.id)).toEqual([4]);
    const s = elegirPerfiles({ activos: [k(1), k(2), k(3)], base: [k(4)], ultimas: new Map(), cupo: 3, tope: 2, hoy: HOY });
    expect(s.activos.map(x => x.id)).toEqual([1, 2]);
    expect(s.base).toEqual([]);
  });
  test('no cambia lo que recibe', () => {
    const activos = [k(2), k(1)];
    elegirPerfiles({ activos, base: [], ultimas: new Map(), cupo: 0, tope: 500, hoy: HOY });
    expect(activos.map(x => x.id)).toEqual([2, 1]);
  });
});

describe('cupoBase: un treceavo de la base por semana', () => {
  test('redondeado hacia arriba', () => {
    expect(SEMANAS_BASE).toBe(13);
    expect(cupoBase(0)).toBe(0);
    expect(cupoBase(1)).toBe(1);
    expect(cupoBase(1300)).toBe(100);
    expect(cupoBase(1301)).toBe(101);
  });
});
