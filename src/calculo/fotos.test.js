import { describe, expect, test } from 'vitest';
import { rutaFoto, validarEntrada, validarSalida, separarDataUrl, FOTO_MAX_ENTRADA, FOTO_MAX_SALIDA } from './fotos.js';

describe('rutaFoto', () => {
  test('personas/<id>.webp, y .jpg si es jpeg', () => {
    expect(rutaFoto('sintetica_01')).toBe('personas/sintetica_01.webp');
    expect(rutaFoto('sintetica_01', 'image/jpeg')).toBe('personas/sintetica_01.jpg');
  });
  test('los caracteres que Storage pide evitar se escriben distinto, sin chocar entre ids', () => {
    expect(rutaFoto('ig:uno')).toBe('personas/ig_3a_uno.webp');
    expect(rutaFoto('man:ana lopez')).not.toMatch(/[: ]/);
    expect(rutaFoto('a b')).not.toBe(rutaFoto('a_b'));
  });
});

describe('validarEntrada', () => {
  test('acepta una imagen de tamaño normal', () => {
    expect(validarEntrada({ type: 'image/png', size: 3 * 1048576 })).toBeNull();
  });
  test('rechaza lo que no es imagen', () => {
    expect(validarEntrada({ type: 'application/pdf', size: 10 })).toMatch(/no es una imagen/);
    expect(validarEntrada({ type: '', size: 10 })).toMatch(/no es una imagen/);
  });
  test('rechaza una imagen demasiado grande', () => {
    expect(validarEntrada({ type: 'image/jpeg', size: FOTO_MAX_ENTRADA + 1 })).toMatch(/máximo/);
  });
});

describe('validarSalida', () => {
  test('webp y jpeg dentro del límite del bucket', () => {
    expect(validarSalida({ type: 'image/webp', size: 10000 })).toBeNull();
    expect(validarSalida({ type: 'image/jpeg', size: FOTO_MAX_SALIDA })).toBeNull();
  });
  test('otro tipo o más de 512 KB no', () => {
    expect(validarSalida({ type: 'image/png', size: 10 })).toMatch(/WebP ni en JPG/);
    expect(validarSalida({ type: 'image/webp', size: FOTO_MAX_SALIDA + 1 })).toMatch(/512 KB/);
  });
});

describe('separarDataUrl', () => {
  test('saca el tipo y los bytes', () => {
    expect(separarDataUrl('data:image/webp;base64,AAAA')).toEqual({ tipo: 'image/webp', base64: 'AAAA' });
  });
  test('lo que no es una data URL base64 da null', () => {
    ['personas/a.webp', 'data:text/plain,hola', null, 5, ''].forEach(x => expect(separarDataUrl(x)).toBeNull());
  });
});
