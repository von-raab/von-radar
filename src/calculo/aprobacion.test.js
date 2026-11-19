import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { ESTADOS_PIEZA, ROTULO_ESTADO, transicionValida, accionesPosibles, textoEstado, sinAprobar, requiereAprobacion,
  ultimoPedidoDeCambios, paraElCreador, comentariosDe, dondeQuedo, motivoAprobacion, queEstadoPieza, borradorValido,
  BORRADOR_MAX, COMENTARIO_MAX, TRANSICIONES, hayQueReleer } from './aprobacion.js';

const pieza = (extra = {}) => ({ id: 1, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', estado: 'pendiente', ...extra });
const com = (id, extra = {}) => ({ id, pieza_plan_id: 1, autor: 'u1', origen: 'equipo', interno: true, texto: `c${id}`,
  accion: null, creado: `2027-04-0${id}T12:00:00Z`, ...extra });

describe('los estados', () => {
  test('van en el orden del flujo, cada uno con su rótulo', () => {
    expect(ESTADOS_PIEZA).toEqual(['pendiente', 'por_revisar', 'cambios', 'aprobada', 'publicada']);
    expect(ESTADOS_PIEZA.map(e => ROTULO_ESTADO[e])).toEqual(['Pendiente', 'Por revisar', 'Cambios pedidos', 'Aprobada', 'Publicada']);
  });
  test('son los del check de piezas_plan en la migración', () => {
    const dir = new URL('../../supabase/migrations/', import.meta.url);
    const sql = readFileSync(new URL(readdirSync(dir).find(f => f.endsWith('_aprobacion_piezas.sql')), dir), 'utf8');
    const check = sql.match(/piezas_plan_estado_valido\s+check \(estado in \(([^)]*)\)\)/);
    expect(check?.[1].match(/'([a-z_]+)'/g)?.map(x => x.slice(1, -1))).toEqual(ESTADOS_PIEZA);
    // las transiciones de private.transicion_pieza
    const cuerpo = sql.slice(sql.indexOf('function private.transicion_pieza'), sql.indexOf('comment on function private.transicion_pieza'));
    const pares = [...cuerpo.matchAll(/\('([a-z_]+)', '([a-z_]+)'\)/g)].map(m => [m[1], m[2]]);
    expect(pares).toEqual(TRANSICIONES);
  });
});

describe('transicionValida', () => {
  test('las del flujo', () => {
    expect(transicionValida('pendiente', 'por_revisar')).toBe(true);
    expect(transicionValida('por_revisar', 'cambios')).toBe(true);
    expect(transicionValida('por_revisar', 'aprobada')).toBe(true);
    expect(transicionValida('cambios', 'por_revisar')).toBe(true);
    expect(transicionValida('aprobada', 'por_revisar')).toBe(true);
  });
  test('saltarse pasos o tocar publicada: no', () => {
    expect(transicionValida('pendiente', 'aprobada')).toBe(false);
    expect(transicionValida('cambios', 'aprobada')).toBe(false);
    expect(transicionValida('por_revisar', 'publicada')).toBe(false);
    expect(transicionValida('publicada', 'por_revisar')).toBe(false);
    expect(transicionValida(null, 'por_revisar')).toBe(false);
  });
});

describe('accionesPosibles', () => {
  test('pendiente sin borrador: Enviar a revisión, que dice por qué no avanza', () => {
    expect(accionesPosibles('pendiente', { tieneBorrador: false })).toEqual([
      { a: 'por_revisar', rotulo: 'Enviar a revisión', listo: false, motivo: 'Pega el link del borrador para enviarla a revisión.', comentario: 'no' },
    ]);
  });
  test('pendiente con borrador: Enviar a revisión, lista', () => {
    expect(accionesPosibles('pendiente', { tieneBorrador: true })).toEqual([
      { a: 'por_revisar', rotulo: 'Enviar a revisión', listo: true, motivo: '', comentario: 'no' },
    ]);
  });
  test('por revisar: Pedir cambios (con comentario obligatorio) y Aprobar (comentario opcional)', () => {
    expect(accionesPosibles('por_revisar', { tieneBorrador: true })).toEqual([
      { a: 'cambios', rotulo: 'Pedir cambios', listo: true, motivo: '', comentario: 'obligatorio' },
      { a: 'aprobada', rotulo: 'Aprobar', listo: true, motivo: '', comentario: 'opcional' },
    ]);
  });
  test('cambios pedidos: enviar el borrador nuevo a revisión', () => {
    expect(accionesPosibles('cambios', { tieneBorrador: true })).toEqual([
      { a: 'por_revisar', rotulo: 'Enviar el borrador nuevo', listo: true, motivo: '', comentario: 'no' },
    ]);
  });
  test('aprobada: Reabrir, con comentario', () => {
    expect(accionesPosibles('aprobada', { tieneBorrador: true })).toEqual([
      { a: 'por_revisar', rotulo: 'Reabrir', listo: true, motivo: '', comentario: 'obligatorio' },
    ]);
  });
  test('publicada o un estado raro: nada', () => {
    expect(accionesPosibles('publicada', { tieneBorrador: true })).toEqual([]);
    expect(accionesPosibles('otro', { tieneBorrador: true })).toEqual([]);
  });
});

describe('textoEstado y sinAprobar', () => {
  test('el rótulo de cada estado; sin estado, Pendiente', () => {
    expect(textoEstado(pieza())).toBe('Pendiente');
    expect(textoEstado(pieza({ estado: 'cambios' }))).toBe('Cambios pedidos');
    expect(textoEstado(pieza({ estado: null }))).toBe('Pendiente');
  });
  test('publicada sin aprobar lo dice', () => {
    const p = pieza({ estado: 'publicada', pieza_id: 9, extra: { sin_aprobar: true } });
    expect(sinAprobar(p)).toBe(true);
    expect(textoEstado(p)).toBe('Publicada sin aprobación');
    expect(sinAprobar(pieza({ estado: 'publicada', pieza_id: 9, extra: {} }))).toBe(false);
    expect(sinAprobar(pieza({ estado: 'pendiente', extra: { sin_aprobar: true } }))).toBe(false);
  });
});

describe('requiereAprobacion', () => {
  test('solo si la campaña lo pide (extra.aprobacion, que la carga deja en la campaña)', () => {
    expect(requiereAprobacion({ id: 'c1', aprobacion: true })).toBe(true);
    expect(requiereAprobacion({ id: 'c1', aprobacion: 'true' })).toBe(false);
    expect(requiereAprobacion({ id: 'c1' })).toBe(false);
    expect(requiereAprobacion(null)).toBe(false);
  });
});

describe('borradorValido', () => {
  test('http o https, sin espacios, hasta 500', () => {
    expect(borradorValido('https://example.com/b')).toBe(true);
    expect(borradorValido('http://example.com/b')).toBe(true);
    expect(borradorValido('ftp://example.com/b')).toBe(false);
    expect(borradorValido('https://example.com/a b')).toBe(false);
    expect(borradorValido('example.com')).toBe(false);
    expect(borradorValido('https://example.com/' + 'x'.repeat(BORRADOR_MAX))).toBe(false);
    expect(COMENTARIO_MAX).toBe(2000);
  });
});

describe('los comentarios', () => {
  const lista = [com(3, { interno: false }), com(1), com(2, { accion: 'cambios', interno: false, texto: 'Sube el logo' }),
    com(4, { origen: 'cliente', autor: null, interno: false }), com(5, { accion: 'cambios', texto: 'Más luz' })];
  test('ultimoPedidoDeCambios: el más nuevo con accion = cambios', () => {
    expect(ultimoPedidoDeCambios(lista)?.id).toBe(5);
    expect(ultimoPedidoDeCambios([com(1)])).toBe(null);
    expect(ultimoPedidoDeCambios([])).toBe(null);
  });
  test('comentariosDe: Con el cliente (no internos) e Internos, del más viejo al más nuevo', () => {
    expect(comentariosDe(lista, 'cliente').map(c => c.id)).toEqual([2, 3, 4]);
    expect(comentariosDe(lista, 'internos').map(c => c.id)).toEqual([1, 5]);
  });
  test('dondeQuedo: cada comentario dice dónde quedó', () => {
    expect(dondeQuedo(com(1))).toBe('Interno');
    expect(dondeQuedo(com(1, { interno: false }))).toBe('Lo ve el cliente');
    expect(dondeQuedo(com(1, { origen: 'cliente', interno: false }))).toBe('Del cliente');
  });
  test('paraElCreador: qué cambiar y el link del borrador', () => {
    const p = pieza({ estado: 'cambios', borrador_link: 'https://example.com/b' });
    expect(paraElCreador(p, lista)).toBe('Cambios pedidos para tu Reel:\nMás luz\n\nTu borrador: https://example.com/b');
    expect(paraElCreador({ ...p, borrador_link: null }, lista)).toBe('Cambios pedidos para tu Reel:\nMás luz');
    expect(paraElCreador(p, [com(1)])).toBe('');
  });
});

describe('motivoAprobacion', () => {
  test('lo que dice la base (VR014), en palabras', () => {
    expect(motivoAprobacion('falta_borrador')).toBe('Falta el link del borrador.');
    expect(motivoAprobacion('falta_comentario')).toBe('Escribe qué hay que cambiar.');
    expect(motivoAprobacion('movida')).toBe('Alguien la movió después: queda como esa persona la dejó.');
    expect(motivoAprobacion('transicion')).toBe('La pieza cambió de estado mientras tanto: actualiza la página.');
    expect(motivoAprobacion('publicada')).toBe('Ya está publicada: no cambia de estado.');
    expect(motivoAprobacion('no_existe')).toBe('Esa pieza ya no está o no la ves.');
    expect(motivoAprobacion('cualquier cosa')).toBe('La base no dejó cambiar el estado de la pieza.');
  });
});

describe('queEstadoPieza', () => {
  test('cómo se nombra en Deshacer', () => {
    expect(queEstadoPieza('ana', 'Reel', 'aprobada')).toBe('Reel de @ana a Aprobada');
    expect(queEstadoPieza('@ana', 'Story', 'cambios')).toBe('Story de @ana a Cambios pedidos');
  });
});

describe('S97: lo que decide el cliente llega en vivo al panel', () => {
  test('si la pieza abierta cambió de estado o de revisión, hay que releer sus comentarios', () => {
    const f = { estado: 'por_revisar', revisado_en: null, updated_at: 't1' };
    expect(hayQueReleer(f, { ...f })).toBe(false);
    expect(hayQueReleer(f, { ...f, estado: 'cambios', revisado_en: 't2', updated_at: 't2' })).toBe(true);
    expect(hayQueReleer(f, { ...f, updated_at: 't3' })).toBe(true);
    expect(hayQueReleer(null, f)).toBe(false);
    expect(hayQueReleer(f, null)).toBe(false);
  });
});
