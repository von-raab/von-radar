// S96: la aprobación de contenido desde el Radar. Sin red: supabase-js es de mentira y contesta lo que el test le pone
// en la cola (como datos/plan.test.js). Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const red = vi.hoisted(() => {
  const r = { respuestas: [], llamadas: [] };
  r.consulta = destino => {
    const q = { destino, pasos: [] };
    r.llamadas.push(q);
    const proxy = new Proxy(q, {
      get: (t, k) => (k === 'then'
        ? (ok, mal) => Promise.resolve(r.respuestas.shift() ?? { data: [], error: null }).then(ok, mal)
        : (...a) => { t.pasos.push([k, a]); return proxy; }),
    });
    return proxy;
  };
  return r;
});
vi.mock('./cliente.js', () => ({ supabase: { from: t => red.consulta(t), rpc: (f, a) => { const q = red.consulta(`rpc:${f}`); red.llamadas[red.llamadas.length - 1].pasos.push(['args', [a]]); return q; } } }));

import { fijarFilas, filasActuales } from './memoria.js';
import { ponerBorrador, cambiarEstadoPieza, volverEstadoPieza, leerComentarios, comentar, borrarComentario,
  COLUMNAS_COMENTARIO } from './aprobacion.js';
import { COLUMNAS_CARGA } from './cargar.js';

const fila = (id, o = {}) => ({ id, campana_id: 'c1', persona_id: 'p1', red: 'INSTA', formato: 'Reel', fecha: '2027-03-10',
  estado: 'pendiente', pieza_id: null, orden: 0, borrador_link: null, revisado_por: null, revisado_en: null, estado_previo: null,
  extra: {}, created_by: 'u-a', updated_by: 'u-a', updated_at: '2026-11-18T10:00:00Z', ...o });
const com = (id, o = {}) => ({ id, pieza_plan_id: 1, campana_id: 'c1', autor: 'u-a', origen: 'equipo', interno: true,
  texto: 'Sintético', accion: null, creado: '2026-11-18T10:00:00Z', ...o });

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  red.respuestas.length = 0; red.llamadas.length = 0;
  fijarFilas({ piezas_plan: [fila(1), fila(2)] });
});

describe('la carga', () => {
  it('pide las columnas nuevas de piezas_plan', () => {
    for (const c of ['borrador_link', 'revisado_por', 'revisado_en', 'estado_previo', 'extra'])
      expect(COLUMNAS_CARGA.piezas_plan).toContain(c);
  });
});

describe('ponerBorrador', () => {
  it('escribe solo el link y deja la fila en memoria', async () => {
    red.respuestas.push({ data: [fila(1, { borrador_link: 'https://example.com/b' })], error: null });
    const f = await ponerBorrador(1, 'https://example.com/b');
    expect(f.borrador_link).toBe('https://example.com/b');
    const q = red.llamadas[0];
    expect(q.destino).toBe('piezas_plan');
    expect(q.pasos.find(([k]) => k === 'update')?.[1][0]).toEqual({ borrador_link: 'https://example.com/b' });
    expect(q.pasos.find(([k]) => k === 'select')?.[1][0]).toBe(COLUMNAS_CARGA.piezas_plan);
    expect(filasActuales()?.piezas_plan.find(x => x.id === 1)?.borrador_link).toBe('https://example.com/b');
  });
  it('vacío es sin link', async () => {
    red.respuestas.push({ data: [fila(1)], error: null });
    await ponerBorrador(1, '  ');
    expect(red.llamadas[0].pasos.find(([k]) => k === 'update')?.[1][0]).toEqual({ borrador_link: null });
  });
});

describe('cambiarEstadoPieza', () => {
  it('llama a la RPC con el estado, el comentario y si es interno; devuelve la pieza y el comentario', async () => {
    red.respuestas.push({ data: { pieza: fila(1, { estado: 'cambios' }), comentario: com(9, { accion: 'cambios', interno: false }) }, error: null });
    const r = await cambiarEstadoPieza(1, 'cambios', 'Sube el logo', false);
    expect(red.llamadas[0].destino).toBe('rpc:cambiar_estado_pieza');
    expect(red.llamadas[0].pasos[0][1][0]).toEqual({ p_id: 1, p_estado: 'cambios', p_comentario: 'Sube el logo', p_interno: false });
    expect(r.pieza.estado).toBe('cambios');
    expect(r.comentario?.id).toBe(9);
    expect(filasActuales()?.piezas_plan.find(x => x.id === 1)?.estado).toBe('cambios');
  });
  it('VR014: lanza un conflicto con el motivo en palabras', async () => {
    red.respuestas.push({ data: null, error: { code: 'VR014', message: 'falta_comentario' } });
    await expect(cambiarEstadoPieza(1, 'cambios', '', false))
      .rejects.toMatchObject({ name: 'ErrorGuardado', tipo: 'conflicto', motivo: 'falta_comentario', message: 'Escribe qué hay que cambiar.' });
  });
});

describe('volverEstadoPieza', () => {
  it('llama a la RPC con de dónde, a dónde y el comentario que se va', async () => {
    red.respuestas.push({ data: { pieza: fila(1, { estado: 'por_revisar' }), comentario: null }, error: null });
    const r = await volverEstadoPieza(1, 'cambios', 'por_revisar', 9);
    expect(red.llamadas[0].destino).toBe('rpc:volver_estado_pieza');
    expect(red.llamadas[0].pasos[0][1][0]).toEqual({ p_id: 1, p_desde: 'cambios', p_hacia: 'por_revisar', p_comentario_id: 9 });
    expect(r.estado).toBe('por_revisar');
  });
});

describe('los comentarios', () => {
  it('leerComentarios: los de una pieza, con sus columnas, del más viejo al más nuevo', async () => {
    red.respuestas.push({ data: [com(1), com(2)], error: null });
    expect((await leerComentarios(1)).map(c => c.id)).toEqual([1, 2]);
    const q = red.llamadas[0];
    expect(q.destino).toBe('pieza_comentarios');
    expect(q.pasos.find(([k]) => k === 'select')?.[1][0]).toBe(COLUMNAS_COMENTARIO);
    expect(q.pasos.find(([k]) => k === 'eq')?.[1]).toEqual(['pieza_plan_id', 1]);
  });
  it('comentar: manda solo la pieza, el texto (sin espacios de más) y si es interno', async () => {
    red.respuestas.push({ data: [com(3)], error: null });
    const c = await comentar(1, '  Ojo con el audio  ', true);
    expect(c.id).toBe(3);
    expect(red.llamadas[0].pasos.find(([k]) => k === 'insert')?.[1][0]).toEqual({ pieza_plan_id: 1, texto: 'Ojo con el audio', interno: true });
  });
  it('borrarComentario: si la base no borra nada (no es tuyo), es una falla de permiso', async () => {
    red.respuestas.push({ data: [], error: null });
    await expect(borrarComentario(3)).rejects.toMatchObject({ tipo: 'permiso' });
  });
});
