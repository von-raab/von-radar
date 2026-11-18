// S54 · Listas para el cliente: lo puro de la página pública /p/lista/<token> y del panel de respuestas del Radar.
import { describe, test, expect } from 'vitest';
import {
  DECISIONES, COMENTARIO_MAX, normalizarComentario, resumenLista, puedeConfirmar, textoAudiencia,
  textoResumen, respuestasPorCreador, cifraCorta, erTexto, inicialesDe, redesDe, estadoCompartir, FALTA_GUARDAR,
} from './listas.js';

describe('DECISIONES', () => {
  test('son las tres de la base, en el orden en que se muestran', () => {
    expect(DECISIONES).toEqual(['si', 'no', 'duda']);
  });
});

describe('normalizarComentario', () => {
  test('recorta espacios y deja null si queda vacío', () => {
    expect(normalizarComentario('  me gusta  ')).toBe('me gusta');
    expect(normalizarComentario('   ')).toBeNull();
    expect(normalizarComentario(null)).toBeNull();
    expect(normalizarComentario(undefined)).toBeNull();
  });
  test('corta en el máximo que acepta la base', () => {
    expect(COMENTARIO_MAX).toBe(500);
    expect(normalizarComentario('x'.repeat(600))).toHaveLength(500);
  });
});

describe('resumenLista', () => {
  test('cuenta cada decisión y lo que falta', () => {
    const r = resumenLista([{ decision: 'si' }, { decision: 'si' }, { decision: 'no' }, { decision: 'duda' }, { decision: null }, {}]);
    expect(r).toEqual({ total: 6, si: 2, no: 1, duda: 1, pendientes: 2 });
  });
  test('sin creadores, todo en cero', () => {
    expect(resumenLista([])).toEqual({ total: 0, si: 0, no: 0, duda: 0, pendientes: 0 });
    expect(resumenLista(null)).toEqual({ total: 0, si: 0, no: 0, duda: 0, pendientes: 0 });
  });
  test('una decisión desconocida cuenta como pendiente', () => {
    expect(resumenLista([{ decision: 'quizas' }]).pendientes).toBe(1);
  });
});

describe('puedeConfirmar', () => {
  test('solo con todos respondidos y al menos uno', () => {
    expect(puedeConfirmar({ total: 2, si: 1, no: 1, duda: 0, pendientes: 0 })).toBe(true);
    expect(puedeConfirmar({ total: 2, si: 1, no: 0, duda: 0, pendientes: 1 })).toBe(false);
    expect(puedeConfirmar({ total: 0, si: 0, no: 0, duda: 0, pendientes: 0 })).toBe(false);
  });
});

describe('textoResumen', () => {
  test('dice lo que va y lo que falta', () => {
    expect(textoResumen({ total: 4, si: 2, no: 1, duda: 0, pendientes: 1 })).toBe('2 sí · 1 no · 0 duda · falta 1');
    expect(textoResumen({ total: 3, si: 1, no: 0, duda: 2, pendientes: 0 })).toBe('1 sí · 0 no · 2 duda');
    expect(textoResumen({ total: 5, si: 0, no: 0, duda: 0, pendientes: 5 })).toBe('0 sí · 0 no · 0 duda · faltan 5');
  });
});

describe('textoAudiencia', () => {
  test('mujeres, edad principal y país principal, lo que haya', () => {
    expect(textoAudiencia({ mujeres: 0.64, edad: '18-24', pais: 'Chile', pais_pct: 0.82 }))
      .toBe('64 % mujeres · 18-24 años · Chile 82 %');
    expect(textoAudiencia({ edad: '25-34' })).toBe('25-34 años');
    expect(textoAudiencia({ pais: 'Perú' })).toBe('Perú');
  });
  test('sin audiencia, vacío', () => {
    expect(textoAudiencia(null)).toBe('');
    expect(textoAudiencia({})).toBe('');
    expect(textoAudiencia({ mujeres: 'x' })).toBe('');
  });
});

describe('cifraCorta y erTexto', () => {
  test('seguidores en corto, como en el Radar', () => {
    expect(cifraCorta(950)).toBe('950');
    expect(cifraCorta(12500)).toBe('12,5 mil');
    expect(cifraCorta(1250000)).toBe('1,3 M');
    expect(cifraCorta(null)).toBe('—');
  });
  test('redondea antes de elegir la unidad (como kf desde S67): nunca "1.000 mil"', () => {
    expect(cifraCorta(999950)).toBe('1 M');
    expect(cifraCorta(999999)).toBe('1 M');
    expect(cifraCorta(999949)).toBe('999,9 mil');
    expect(cifraCorta(1000000)).toBe('1 M');
    expect(cifraCorta(10000)).toBe('10 mil');
    expect(cifraCorta(9999)).toBe('9.999');
  });
  test('engagement como porcentaje con un decimal', () => {
    expect(erTexto(0.0345)).toBe('3,5 %');
    expect(erTexto(null)).toBe('—');
  });
  test('un engagement de 100 % o más no se le muestra al cliente: «—» (er-imposible-a-revisar)', () => {
    // la base nueva ya no lo manda, pero la página tampoco lo escribe si llega (una base todavía sin la migración)
    expect(erTexto(30.75)).toBe('—');
    expect(erTexto(1)).toBe('—');
    expect(erTexto(0.62)).toBe('62,0 %');
  });
});

describe('respuestasPorCreador', () => {
  const filas = [
    { enlace_id: 1, persona_id: 'b', decision: 'no', comentario: 'viejo', updated_at: '2026-11-01T10:00:00Z' },
    { enlace_id: 2, persona_id: 'b', decision: 'si', comentario: 'nuevo', updated_at: '2026-11-02T10:00:00Z' },
    { enlace_id: 2, persona_id: 'a', decision: 'duda', comentario: null, updated_at: '2026-11-02T09:00:00Z' },
    { enlace_id: 2, persona_id: 'z', decision: 'si', comentario: null, updated_at: '2026-11-02T09:00:00Z' },
  ];
  test('la última respuesta de cada creador, en el orden de la selección; los que no respondieron, pendientes', () => {
    expect(respuestasPorCreador(['a', 'b', 'c'], filas)).toEqual([
      { persona_id: 'a', decision: 'duda', comentario: null, updated_at: '2026-11-02T09:00:00Z' },
      { persona_id: 'b', decision: 'si', comentario: 'nuevo', updated_at: '2026-11-02T10:00:00Z' },
      { persona_id: 'c', decision: null, comentario: null, updated_at: null },
    ]);
  });
  test('sin selección ni filas, vacío', () => {
    expect(respuestasPorCreador(null, null)).toEqual([]);
  });
});

describe('inicialesDe (S64: la lista pública muestra iniciales, nunca foto)', () => {
  test('las dos primeras letras del usuario, en mayúscula y sin @', () => {
    expect(inicialesDe('@sintetica_64')).toBe('SI');
    expect(inicialesDe('ab')).toBe('AB');
    expect(inicialesDe('x')).toBe('X');
  });
  test('sin usuario, un signo de pregunta', () => {
    expect(inicialesDe('')).toBe('?');
    expect(inicialesDe(null)).toBe('?');
    expect(inicialesDe(undefined)).toBe('?');
  });
});

describe('redesDe', () => {
  test('todas las redes del creador (una persona fundida trae varias), sin repetir y en su orden', () => {
    expect(redesDe({ red: 'TIK_TOK', redes: ['TIK_TOK', 'INSTA'] })).toEqual(['TIK_TOK', 'INSTA']);
    expect(redesDe({ red: 'INSTA', redes: ['INSTA', 'INSTA', '', null] })).toEqual(['INSTA']);
  });
  test('una lista vieja sin `redes` usa la red principal; sin nada, ninguna', () => {
    expect(redesDe({ red: 'YOUTUBE' })).toEqual(['YOUTUBE']);
    expect(redesDe({ red: 'INSTA', redes: [] })).toEqual(['INSTA']);
    expect(redesDe({ red: null })).toEqual([]);
    expect(redesDe(null)).toEqual([]);
  });
});

// 2026-11-17: el recuadro "Lista para el cliente" de Scouting se ve desde antes de guardar, con "Compartir con el
// cliente" desactivado y la razón a la vista (antes no aparecía hasta guardar y nada lo decía).
describe('estadoCompartir', () => {
  test('sin propuesta guardada: no se puede, y dice qué hacer', () => {
    expect(estadoCompartir(null)).toEqual({ puede: false, falta: FALTA_GUARDAR });
    expect(FALTA_GUARDAR).toBe('Guarda la propuesta para compartirla con el cliente.');
  });
  test('recién apretado Guardar (todavía sin id): espera', () => {
    expect(estadoCompartir({ nombre: 'Cliente', seleccion: ['a'] })).toEqual({ puede: false, falta: 'Guardando la propuesta…' });
  });
  test('guardada (con id): se puede compartir', () => {
    expect(estadoCompartir({ id: 7 })).toEqual({ puede: true, falta: '' });
    expect(estadoCompartir({ id: 0 })).toMatchObject({ puede: true });
  });
});
