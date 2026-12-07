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
    expect(Object.keys(TITULO_TIPO).sort()).toEqual(['formulario', 'lista', 'reporte', 'revision']);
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
  // S77: el reporte nace con 200 visitas; agotado no es "ya recibimos lo que había que mandar" (eso es el formulario)
  test('agotado: el formulario dice que ya se recibió; el reporte, que se abrió el máximo de veces y hay que pedir otro', () => {
    const form = contenidoEstado({ estado: 'agotado' }, '', 'formulario');
    expect(form.titulo).toMatch(/ya se usó/);
    expect(form.texto).toMatch(/Ya recibimos/);
    const rep = contenidoEstado({ estado: 'agotado' }, '', 'reporte');
    expect(rep.titulo).toMatch(/reporte ya no está disponible/);
    expect(rep.texto).toMatch(/máximo de veces/);
    expect(rep.texto).toMatch(/Pídele uno nuevo a tu contacto en Von Raab/);
    expect(rep.texto).not.toMatch(/recibimos/);
    expect(rep.reintentar).toBe(false);
    // sin tipo (o un tipo que no agota), el texto de siempre
    expect(contenidoEstado({ estado: 'agotado' }).texto).toMatch(/Ya recibimos/);
    expect(contenidoEstado({ estado: 'agotado' }, '', 'lista').texto).toMatch(/Ya recibimos/);
  });
  test('el tipo no cambia los demás estados malos', () => {
    for (const estado of ['revocado', 'no_valido', 'vencido']) {
      expect(contenidoEstado({ estado }, '', 'reporte')).toEqual(contenidoEstado({ estado }));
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
