// S82: "Mantener mi sesión iniciada". Lo puro: la preferencia del aparato, cuántos días dura una sesión mantenida,
// cuándo venció y el almacenamiento de la sesión (que delega en el del navegador o en el de la pestaña).
import { describe, test, expect } from 'vitest';
import {
  DIAS_SESION, DIAS_MIN, DIAS_MAX, mantenerDe, textoMantener, diasSesion, validarDias, inicioDeToken, inicioSesion,
  vencioSesion, avisoVencida, sesionCerradaEnLaBase, crearAlmacenSesion,
} from './sesion.js';
import { memoria, roto } from '../sesion/almacen-falso.mjs';

const DIA = 24 * 3600 * 1000;
const AHORA = 1_800_000_000_000;
// Un access token de mentira: solo importa el payload (el de en medio), en base64url como los de Auth.
const token = payload => `x.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.y`;

describe('mantenerDe: la preferencia guardada en el aparato', () => {
  test('sin nada guardado (primera vez): marcada', () => {
    expect(mantenerDe(null)).toBe(true);
    expect(mantenerDe(undefined)).toBe(true);
  });
  test("'0' es sin mantener; cualquier otra cosa, mantener", () => {
    expect(mantenerDe('0')).toBe(false);
    expect(mantenerDe('1')).toBe(true);
    expect(mantenerDe('basura')).toBe(true);
  });
  test('textoMantener es lo que se guarda, y mantenerDe lo lee de vuelta', () => {
    expect(textoMantener(true)).toBe('1');
    expect(textoMantener(false)).toBe('0');
    expect(mantenerDe(textoMantener(false))).toBe(false);
  });
});

describe('diasSesion: los días de config_equipo.sesion_dias', () => {
  test('30 por defecto, entre 1 y 90', () => {
    expect([DIAS_SESION, DIAS_MIN, DIAS_MAX]).toEqual([30, 1, 90]);
  });
  test('sin valor o con algo que no es número: 30', () => {
    expect(diasSesion(null)).toBe(30);
    expect(diasSesion(undefined)).toBe(30);
    expect(diasSesion('')).toBe(30);
    expect(diasSesion('abc')).toBe(30);
  });
  test('fuera de rango queda dentro', () => {
    expect(diasSesion(0)).toBe(1);
    expect(diasSesion(999)).toBe(90);
    expect(diasSesion(7)).toBe(7);
  });
});

describe('validarDias: lo que escribe un admin en Ajustes → Seguridad', () => {
  test('un entero entre 1 y 90', () => {
    expect(validarDias('30')).toEqual({ ok: true, dias: 30 });
    expect(validarDias(' 1 ')).toEqual({ ok: true, dias: 1 });
    expect(validarDias('90')).toEqual({ ok: true, dias: 90 });
  });
  test('fuera de rango se dice, no se sanea', () => {
    expect(validarDias('0')).toEqual({ ok: false, mensaje: 'Tiene que ser entre 1 y 90 días.' });
    expect(validarDias('91')).toEqual({ ok: false, mensaje: 'Tiene que ser entre 1 y 90 días.' });
  });
  test('decimales y texto', () => {
    expect(validarDias('1,5')).toEqual({ ok: false, mensaje: 'Escribe días enteros, sin decimales.' });
    expect(validarDias('')).toEqual({ ok: false, mensaje: 'Escribe cuántos días: entre 1 y 90.' });
    expect(validarDias('un mes')).toEqual({ ok: false, mensaje: 'Escribe cuántos días: entre 1 y 90.' });
  });
});

describe('inicioDeToken: cuándo se entró con la clave, según el access token de Auth', () => {
  test('el timestamp del método password, en milisegundos', () => {
    expect(inicioDeToken(token({ amr: [{ method: 'password', timestamp: 1_700_000_000 }] }))).toBe(1_700_000_000_000);
  });
  test('con código (totp después de la clave), el más antiguo', () => {
    expect(inicioDeToken(token({ amr: [{ method: 'totp', timestamp: 1_700_000_060 }, { method: 'password', timestamp: 1_700_000_000 }] })))
      .toBe(1_700_000_000_000);
  });
  test('sin amr, con basura o sin token: null', () => {
    expect(inicioDeToken(token({ sub: 'x' }))).toBeNull();
    expect(inicioDeToken(token({ amr: [{ method: 'password' }] }))).toBeNull();
    expect(inicioDeToken('no-es-un-token')).toBeNull();
    expect(inicioDeToken('a.%%%.c')).toBeNull();
    expect(inicioDeToken(null)).toBeNull();
  });
});

describe('inicioSesion: desde cuándo cuenta la sesión de este aparato', () => {
  const t = token({ amr: [{ method: 'password', timestamp: (AHORA - 5 * DIA) / 1000 }] });
  test('recién entrado con la clave: ahora, aunque haya una marca vieja', () => {
    expect(inicioSesion({ recienEntrado: true, marca: AHORA - 40 * DIA, token: t, ahora: AHORA })).toBe(AHORA);
  });
  test('con la marca del aparato: esa', () => {
    expect(inicioSesion({ recienEntrado: false, marca: AHORA - 3 * DIA, token: t, ahora: AHORA })).toBe(AHORA - 3 * DIA);
  });
  test('sin marca (una sesión de antes de S82): lo que diga el token', () => {
    expect(inicioSesion({ recienEntrado: false, marca: null, token: t, ahora: AHORA })).toBe(AHORA - 5 * DIA);
  });
  test('sin marca ni dato en el token: ahora', () => {
    expect(inicioSesion({ recienEntrado: false, marca: null, token: 'x', ahora: AHORA })).toBe(AHORA);
  });
  test('una marca del futuro (reloj cambiado) o que no es un número no cuenta', () => {
    expect(inicioSesion({ recienEntrado: false, marca: AHORA + DIA, token: 'x', ahora: AHORA })).toBe(AHORA);
    expect(inicioSesion({ recienEntrado: false, marca: NaN, token: t, ahora: AHORA })).toBe(AHORA - 5 * DIA);
  });
});

describe('vencioSesion', () => {
  test('a los 30 días justos todavía no; pasado, sí', () => {
    expect(vencioSesion(AHORA - 30 * DIA, AHORA, 30)).toBe(false);
    expect(vencioSesion(AHORA - 30 * DIA - 1, AHORA, 30)).toBe(true);
    expect(vencioSesion(AHORA - 29 * DIA, AHORA, 30)).toBe(false);
  });
  test('con los días que eligió el admin', () => {
    expect(vencioSesion(AHORA - 2 * DIA, AHORA, 1)).toBe(true);
    expect(vencioSesion(AHORA - 60 * DIA, AHORA, 90)).toBe(false);
  });
  test('sin inicio no vence; días raros valen 30', () => {
    expect(vencioSesion(null, AHORA, 30)).toBe(false);
    expect(vencioSesion(AHORA - 31 * DIA, AHORA, 'abc')).toBe(true);
  });
});

describe('avisoVencida', () => {
  test('dice los días', () => {
    expect(avisoVencida(30)).toBe('Pasaron 30 días: vuelve a entrar.');
    expect(avisoVencida(1)).toBe('Pasó 1 día: vuelve a entrar.');
    expect(avisoVencida('x')).toBe('Pasaron 30 días: vuelve a entrar.');
  });
  test('S118: cerrada por la base, sin días', () => {
    expect(avisoVencida('cerrada')).toBe('Tu sesión se cerró: vuelve a entrar.');
  });
});

describe('sesionCerradaEnLaBase (S118)', () => {
  test('con la fila de config_equipo, no', () => {
    expect(sesionCerradaEnLaBase({ sinFila: false, actual: 'aal1', siguiente: 'aal1' })).toBe(false);
  });
  test('sin la fila, sí: equipo, admin sin código o admin que ya puso el código', () => {
    expect(sesionCerradaEnLaBase({ sinFila: true, actual: 'aal1', siguiente: 'aal1' })).toBe(true);
    expect(sesionCerradaEnLaBase({ sinFila: true, actual: 'aal2', siguiente: 'aal2' })).toBe(true);
    expect(sesionCerradaEnLaBase({ sinFila: true, actual: null, siguiente: null })).toBe(true);
  });
  test('sin la fila pero falta poner el código (aal1 → aal2): no es un cierre, lo pide el paso del código', () => {
    expect(sesionCerradaEnLaBase({ sinFila: true, actual: 'aal1', siguiente: 'aal2' })).toBe(false);
  });
});

describe('crearAlmacenSesion: dónde guarda supabase-js la sesión', () => {
  test('manteniendo: en el del navegador (localStorage), y nada en el de la pestaña', () => {
    const local = memoria(), pestana = memoria();
    const a = crearAlmacenSesion({ local: () => local, pestana: () => pestana, mantener: true });
    a.setItem('radar-sesion', '{"a":1}');
    expect(local.getItem('radar-sesion')).toBe('{"a":1}');
    expect(pestana.getItem('radar-sesion')).toBeNull();
    expect(a.getItem('radar-sesion')).toBe('{"a":1}');
    expect(a.mantener()).toBe(true);
  });
  test('sin mantener: en el de la pestaña (sessionStorage), y nada en el del navegador', () => {
    const local = memoria(), pestana = memoria();
    const a = crearAlmacenSesion({ local: () => local, pestana: () => pestana, mantener: false });
    a.setItem('radar-sesion', '{"a":1}');
    expect(pestana.getItem('radar-sesion')).toBe('{"a":1}');
    expect(local.getItem('radar-sesion')).toBeNull();
    expect(a.getItem('radar-sesion')).toBe('{"a":1}');
    expect(a.mantener()).toBe(false);
  });
  test('una sesión que dejaron en localStorage (los E2E, o la de antes de S82) se lee manteniendo', () => {
    const a = crearAlmacenSesion({ local: () => memoria({ 'radar-sesion': 'vieja' }), pestana: () => memoria(), mantener: true });
    expect(a.getItem('radar-sesion')).toBe('vieja');
  });
  test('sin mantener no se lee la que quedó en localStorage, y al guardar la nueva esa se borra', () => {
    const local = memoria({ 'radar-sesion': 'vieja' }), pestana = memoria();
    const a = crearAlmacenSesion({ local: () => local, pestana: () => pestana, mantener: false });
    expect(a.getItem('radar-sesion')).toBeNull();
    a.setItem('radar-sesion', 'nueva');
    expect(local.getItem('radar-sesion')).toBeNull();
    expect(pestana.getItem('radar-sesion')).toBe('nueva');
  });
  test('al pasar a mantener, guardar borra la de la pestaña', () => {
    const local = memoria(), pestana = memoria({ 'radar-sesion': 'de la pestaña' });
    const a = crearAlmacenSesion({ local: () => local, pestana: () => pestana, mantener: false });
    a.elegir(true);
    a.setItem('radar-sesion', 'nueva');
    expect(pestana.getItem('radar-sesion')).toBeNull();
    expect(local.getItem('radar-sesion')).toBe('nueva');
    expect(a.mantener()).toBe(true);
  });
  test('removeItem (Salir) borra de los dos', () => {
    const local = memoria({ 'radar-sesion': 'a' }), pestana = memoria({ 'radar-sesion': 'b' });
    const a = crearAlmacenSesion({ local: () => local, pestana: () => pestana, mantener: true });
    a.removeItem('radar-sesion');
    expect(local.getItem('radar-sesion')).toBeNull();
    expect(pestana.getItem('radar-sesion')).toBeNull();
  });
  test('si el navegador no deja guardar (modo privado, cuota): la sesión vive en memoria mientras dure la página', () => {
    const a = crearAlmacenSesion({ local: roto, pestana: roto, mantener: true });
    expect(a.getItem('radar-sesion')).toBeNull();
    a.setItem('radar-sesion', 'x');
    expect(a.getItem('radar-sesion')).toBe('x');
    a.removeItem('radar-sesion');
    expect(a.getItem('radar-sesion')).toBeNull();
  });
  test('ni siquiera se puede llegar al almacenamiento', () => {
    const sin = () => { throw new Error('SecurityError'); };
    const a = crearAlmacenSesion({ local: sin, pestana: sin, mantener: false });
    a.setItem('k', 'v');
    expect(a.getItem('k')).toBe('v');
  });
  test('lo que quedó en memoria no tapa lo que después sí se guardó', () => {
    const local = memoria();
    const a = crearAlmacenSesion({ local: () => local, pestana: () => memoria(), mantener: true });
    a.setItem('k', 'uno');
    local.setItem('k', 'dos');   // otra pestaña la renovó
    expect(a.getItem('k')).toBe('dos');
  });
});
