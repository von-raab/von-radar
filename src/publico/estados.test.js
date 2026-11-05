// S53 · Lo que dice la página pública en cada estado del enlace.
import { describe, test, expect } from 'vitest';
import { contenidoEstado, TITULO_TIPO } from './estados.js';

describe('contenidoEstado', () => {
  test('válido: el título del tipo y cuándo vence', () => {
    const c = contenidoEstado({ estado: 'valido', tipo: 'lista' }, 'Vence en 30 días');
    expect(c.titulo).toBe(TITULO_TIPO.lista);
    expect(c.texto).toContain('Vence en 30 días');
    expect(c.reintentar).toBe(false);
  });
  test('cada tipo tiene su título', () => {
    expect(Object.keys(TITULO_TIPO).sort()).toEqual(['formulario', 'lista', 'reporte']);
  });
  test('revocado y no válido dicen "no válido"; vencido dice que venció; agotado, que ya se usó', () => {
    expect(contenidoEstado({ estado: 'revocado' }).titulo).toMatch(/no válido/);
    expect(contenidoEstado({ estado: 'no_valido' }).titulo).toMatch(/no válido/);
    expect(contenidoEstado({ estado: 'vencido' }).titulo).toMatch(/venció/);
    expect(contenidoEstado({ estado: 'agotado' }).titulo).toMatch(/ya se usó/);
  });
  test('ninguno de los estados malos dice por qué en detalle técnico, y todos dicen qué hacer', () => {
    for (const estado of ['revocado', 'no_valido', 'vencido', 'agotado']) {
      expect(contenidoEstado({ estado }).texto).toMatch(/Von Raab/);
    }
  });
  test('error de red: ofrece reintentar', () => {
    const c = contenidoEstado({ estado: 'error' });
    expect(c.reintentar).toBe(true);
    expect(c.titulo).toMatch(/No pudimos abrir/);
  });
  test('un estado desconocido es "no válido"', () => {
    expect(contenidoEstado({ estado: 'otro' }).titulo).toMatch(/no válido/);
  });
});
