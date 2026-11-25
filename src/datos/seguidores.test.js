// S101: las lecturas de seguidores de un creador (perfiles_metricas) para la ficha de B. Sin red: supabase-js de mentira.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./cliente.js', () => import('./consulta-falsa.js').then(m => m.clienteFalso));
import { red, reiniciar } from './consulta-falsa.js';

import { leerLecturas } from './seguidores.js';

beforeEach(reiniciar);

describe('leerLecturas', () => {
  it('pide las lecturas de las cuentas de esas personas, la más nueva primero, con un tope', async () => {
    red.respuestas.push({ data: [
      { fecha: '2026-11-16', seguidores: 12340, cuentas: { persona_id: 'p1', red: 'INSTA', usuario_norm: 'sintetica_01' } },
      { fecha: '2026-11-09', seguidores: null, cuentas: { persona_id: 'p1', red: 'INSTA', usuario_norm: 'sintetica_01' } },
    ], error: null });
    expect(await leerLecturas(['p1'])).toEqual([
      { red: 'INSTA', usuario: 'sintetica_01', fecha: '2026-11-16', seguidores: 12340 },
      { red: 'INSTA', usuario: 'sintetica_01', fecha: '2026-11-09', seguidores: null },
    ]);
    const q = red.llamadas[0];
    expect(q.destino).toBe('perfiles_metricas');
    expect(q.pasos).toContainEqual(['select', ['fecha, seguidores, cuentas!inner(persona_id, red, usuario_norm)']]);
    expect(q.pasos).toContainEqual(['in', ['cuentas.persona_id', ['p1']]]);
    expect(q.pasos).toContainEqual(['order', ['fecha', { ascending: false }]]);
    expect(q.pasos.find(p => p[0] === 'limit')).toBeTruthy();
  });
  it('sin personas no pregunta; si la base falla, una lista vacía (la ficha se ve igual, sin la línea)', async () => {
    expect(await leerLecturas([])).toEqual([]);
    expect(red.llamadas).toHaveLength(0);
    red.respuestas.push({ data: null, error: { code: '42P01' } });
    expect(await leerLecturas(['p1'])).toEqual([]);
  });
});
