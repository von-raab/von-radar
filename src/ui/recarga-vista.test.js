// "Reintentar" en una vista que no llegó (auditoría de fiabilidad, 2026-11-18): después de un deploy, el archivo viejo de
// la vista da 404 y volver a pedirlo no sirve. Con red, Reintentar recarga la página (trae el index.html nuevo) y, al
// volver, abre la misma vista. Sin red, vuelve a pedirla como antes.
import { describe, test, expect, vi } from 'vitest';
import { reintentarVista, vistaTrasRecarga, CLAVE_VISTA } from './recarga-vista.js';
import { crearStore } from './store.js';

// el store de verdad (ui/store.js) sobre un sessionStorage de mentira, y uno que el navegador no deja usar
const almacen = () => {
  const m = new Map();
  const s = crearStore(() => ({ getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }));
  return Object.assign(s, { m });
};
const roto = () => crearStore(() => { throw new Error('bloqueado'); });

describe('reintentarVista', () => {
  test('con red recarga la página y anota la vista para abrirla al volver (no la vuelve a pedir)', () => {
    const a = almacen();
    const recargar = vi.fn();
    const irA = vi.fn();
    reintentarVista('clientes', { enLinea: true, almacen: a, recargar, irA });
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(irA).not.toHaveBeenCalled();
    expect(a.m.get(CLAVE_VISTA)).toBe('clientes');
  });

  test('sin red no recarga (la página no volvería): vuelve a pedir la vista', () => {
    const a = almacen();
    const recargar = vi.fn();
    const irA = vi.fn();
    reintentarVista('est', { enLinea: false, almacen: a, recargar, irA });
    expect(recargar).not.toHaveBeenCalled();
    expect(irA).toHaveBeenCalledWith('est');
    expect(a.m.has(CLAVE_VISTA)).toBe(false);
  });

  test('si el navegador no deja guardar la vista, igual recarga (se vuelve al Home)', () => {
    const recargar = vi.fn();
    reintentarVista('rep', { enLinea: true, almacen: roto(), recargar, irA: vi.fn() });
    expect(recargar).toHaveBeenCalledTimes(1);
  });
});

describe('vistaTrasRecarga', () => {
  const validas = ['est', 'aud', 'rep', 'cfg', 'clientes', 'repfinal'];

  test('devuelve la vista anotada y la borra: una segunda carga ya no la abre', () => {
    const a = almacen();
    a.setTexto(CLAVE_VISTA, 'est');
    expect(vistaTrasRecarga({ almacen: a, validas })).toEqual({ vista: 'est' });
    expect(vistaTrasRecarga({ almacen: a, validas })).toBeNull();
  });

  test('Clientes vuelve a su lista', () => {
    const a = almacen();
    a.setTexto(CLAVE_VISTA, 'clientes');
    expect(vistaTrasRecarga({ almacen: a, validas })).toEqual({ vista: 'clientes', quien: 'lista' });
  });

  test('el reporte final vuelve a Campañas: la campaña abierta no sobrevive la recarga', () => {
    const a = almacen();
    a.setTexto(CLAVE_VISTA, 'repfinal');
    expect(vistaTrasRecarga({ almacen: a, validas })).toEqual({ vista: 'camps' });
  });

  test('sin nada anotado, con algo que no es una vista o con el almacén bloqueado, nada', () => {
    expect(vistaTrasRecarga({ almacen: almacen(), validas })).toBeNull();
    const a = almacen();
    a.setTexto(CLAVE_VISTA, 'cualquiera');
    expect(vistaTrasRecarga({ almacen: a, validas })).toBeNull();
    expect(a.m.has(CLAVE_VISTA)).toBe(false);
    expect(vistaTrasRecarga({ almacen: roto(), validas })).toBeNull();
  });
});
