// S76: el vigía de inactividad, con un almacenamiento, un documento y un reloj de mentira.
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { crearVigiaInactividad, CLAVE_ULTIMA } from './inactividad.js';

const H = 3600 * 1000;
const memoria = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };

let reloj, almacen, doc, vencio, vigia;
beforeEach(() => {
  vi.useFakeTimers();
  reloj = 1_800_000_000_000;
  almacen = memoria();
  doc = new EventTarget(); doc.visibilityState = 'visible';
  vencio = 0;
  vigia = crearVigiaInactividad({ almacen, doc, ahora: () => reloj, horas: 12, alVencer: () => { vencio++; } });
});
afterEach(() => { vigia.parar(); vi.useRealTimers(); });

describe('al entrar', () => {
  test('sin marca anterior (primera vez): no vence y deja la marca de ahora', () => {
    expect(vigia.arrancar()).toBe(true);
    expect(Number(almacen.getItem(CLAVE_ULTIMA))).toBe(reloj);
    expect(vencio).toBe(0);
  });
  test('con una marca de hace 13 horas (pestaña cerrada y vuelta a abrir): vence al tiro', () => {
    almacen.setItem(CLAVE_ULTIMA, String(reloj - 13 * H));
    expect(vigia.arrancar()).toBe(false);
    expect(vencio).toBe(1);
  });
  test('recién entrado con la clave, marcarAhora borra una marca vieja', () => {
    almacen.setItem(CLAVE_ULTIMA, String(reloj - 13 * H));
    vigia.marcarAhora();
    expect(vigia.arrancar()).toBe(true);
    expect(vencio).toBe(0);
  });
});

describe('mientras está abierto', () => {
  test('un clic o una tecla renuevan la marca (cada 15 s como mucho)', () => {
    vigia.arrancar();
    reloj += 5 * H; doc.dispatchEvent(new Event('click'));
    expect(Number(almacen.getItem(CLAVE_ULTIMA))).toBe(reloj);
    const antes = reloj; reloj += 5000; doc.dispatchEvent(new Event('keydown'));
    expect(Number(almacen.getItem(CLAVE_ULTIMA))).toBe(antes);
  });
  test('sin uso pasa el tope: el control de cada minuto lo cierra una sola vez', () => {
    vigia.arrancar();
    reloj += 12 * H + 1000;
    vi.advanceTimersByTime(60_000);
    vi.advanceTimersByTime(60_000);
    expect(vencio).toBe(1);
  });
  test('con uso en otra pestaña (la marca compartida es nueva), no se cierra', () => {
    vigia.arrancar();
    reloj += 12 * H + 1000;
    almacen.setItem(CLAVE_ULTIMA, String(reloj - 1000));
    vi.advanceTimersByTime(60_000);
    expect(vencio).toBe(0);
  });
  test('al volver a la pestaña revisa al tiro', () => {
    vigia.arrancar();
    reloj += 13 * H;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(vencio).toBe(1);
  });
  test('después de suspender el equipo, el primer clic no revive la sesión: la cierra (bug #18)', () => {
    vigia.arrancar();
    const marca = reloj;
    // la tapa estuvo cerrada 14 h: ni el control de cada minuto ni visibilitychange alcanzaron a correr
    reloj += 14 * H;
    doc.dispatchEvent(new Event('click'));
    expect(vencio).toBe(1);
    expect(Number(almacen.getItem(CLAVE_ULTIMA))).toBe(marca);   // la marca vieja no se renovó
    vi.advanceTimersByTime(60_000);
    doc.dispatchEvent(new Event('keydown'));
    expect(vencio).toBe(1);
  });
  test('un clic dentro del plazo renueva la marca como siempre', () => {
    vigia.arrancar();
    reloj += 11 * H;
    doc.dispatchEvent(new Event('pointerdown'));
    expect(vencio).toBe(0);
    expect(Number(almacen.getItem(CLAVE_ULTIMA))).toBe(reloj);
  });
  test('cambiarHoras vale desde el próximo control', () => {
    vigia.arrancar();
    reloj += 2 * H;
    vigia.cambiarHoras(1);
    vi.advanceTimersByTime(60_000);
    expect(vencio).toBe(1);
  });
  test('parar quita los controles', () => {
    vigia.arrancar(); vigia.parar();
    reloj += 13 * H;
    vi.advanceTimersByTime(120_000);
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(vencio).toBe(0);
  });
});

test('sin almacenamiento (modo privado) no rompe: no hay marca, no vence', () => {
  const roto = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { throw new Error('x'); } };
  const v = crearVigiaInactividad({ almacen: roto, doc, ahora: () => reloj, horas: 12, alVencer: () => { vencio++; } });
  expect(v.arrancar()).toBe(true);
  v.parar();
});
