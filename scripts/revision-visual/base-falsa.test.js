// Que la base de mentira de la revisión visual (base-falsa.mjs) no se desfase de la app: la carga de verdad
// (src/datos/cargar.js, con el cliente de supabase-js de src/datos/cliente.js) corre contra ella y no puede pedir nada
// que no sepa contestar, sus filas traen todas las columnas que la carga pide, y cada tabla, RPC, Edge Function y
// bucket que nombra src/ está en ella. Si falla: agrega lo nuevo a base-falsa.mjs (docs/arquitectura/pruebas.md,
// "Revisión visual").
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { entornoCliente, soltarEntorno } from '../../src/sesion/almacen-falso.mjs';
import { revisar } from '../chequeo-datos.js';
import { crearBaseFalsa, TABLAS, RPC, FUNCIONES, BUCKETS, SUPA } from './base-falsa.mjs';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const SRC = join(RAIZ, 'src');

/** Un fetch que contesta con la base de mentira, como lo hace la página en la revisión. */
const fetchDe = bd => async (entrada, op = {}) => {
  const url = String(entrada instanceof Request ? entrada.url : entrada);
  const r = bd.responder({ metodo: op.method || 'GET', url, cabeceras: Object.fromEntries(new Headers(op.headers)),
    cuerpo: typeof op.body === 'string' ? op.body : null });
  return new Response([204, 304].includes(r.estado) || !r.cuerpo ? null : r.cuerpo, { status: r.estado, headers: r.cabeceras });
};

afterEach(soltarEntorno);

describe('la carga de la app contra la base de mentira', () => {
  test('cargarFilas (también los despachos, como un admin) no pide nada que la base no sepa contestar', async () => {
    const bd = crearBaseFalsa();
    entornoCliente({ fetch: fetchDe(bd), enLinea: true });
    const { cargarFilas, COLUMNAS_CARGA } = await import('../../src/datos/cargar.js');
    const filas = await cargarFilas({ despachos: true, timeoutMs: 10000 });
    expect([...bd.desconocidos], 'agrega a base-falsa.mjs lo que la carga pide y no está').toEqual([]);
    for (const tabla of Object.keys(COLUMNAS_CARGA)) {
      // las filas de la base (contactos, solo las con tarifa: la carga filtra), y alguna, para que la vista la pinte
      expect(TABLAS[tabla], tabla).toEqual(expect.arrayContaining(filas[tabla]));
      expect(filas[tabla].length, `${tabla}: la base de mentira la deja vacía y la revisión no la pinta`).toBeGreaterThan(0);
    }
  });

  test('cada fila de las tablas que lee la carga trae todas las columnas que la carga pide', async () => {
    entornoCliente({ fetch: fetchDe(crearBaseFalsa()) });
    const { COLUMNAS_CARGA } = await import('../../src/datos/cargar.js');
    const faltan = Object.entries(COLUMNAS_CARGA).flatMap(([tabla, columnas]) => columnas.split(',').map(c => c.trim())
      .filter(c => (TABLAS[tabla] || [{}]).some(f => !(c in f))).map(c => `${tabla}.${c}`));
    expect(faltan, 'agrega esas columnas a las filas de base-falsa.mjs').toEqual([]);
  });
});

/** Los .js de src/ que van al navegador (sin los tests ni los de mentira). */
const fuentes = () => readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter(f => f.endsWith('.js') && !f.endsWith('.test.js') && !/falsa|falso/.test(f))
  .map(f => ({ ruta: relative(RAIZ, join(SRC, f)), texto: readFileSync(join(SRC, f), 'utf8') }));

/** Lo que src/ le pide a Supabase por nombre: tablas, buckets, RPC y Edge Functions. */
const pedidosDeSrc = () => {
  const p = { tablas: new Set(), buckets: new Set(), rpc: new Set(), funciones: new Set() };
  for (const { texto } of fuentes()) {
    for (const m of texto.matchAll(/\.from\(\s*['"]([a-z_]+)['"]/g)) {
      (/storage\s*$/.test(texto.slice(Math.max(0, m.index - 12), m.index)) ? p.buckets : p.tablas).add(m[1]);
    }
    for (const m of texto.matchAll(/(?:\.rpc|\brpcPublica)\(\s*['"]([a-z_]+)['"]/g)) p.rpc.add(m[1]);
    for (const m of texto.matchAll(/functions\.invoke\(\s*['"]([a-z_-]+)['"]/g)) p.funciones.add(m[1]);
  }
  return p;
};

describe('todo lo que src/ le pide a Supabase está en la base de mentira', () => {
  const p = pedidosDeSrc();

  test('la búsqueda encuentra lo de siempre (si no, cambió cómo se escriben los pedidos)', () => {
    expect([...p.tablas]).toEqual(expect.arrayContaining(['personas', 'campanas', 'miembros', 'notas']));
    expect([...p.rpc]).toEqual(expect.arrayContaining(['equipo_asignable', 'lista_publica', 'formulario_publico']));
    expect([...p.funciones]).toEqual(expect.arrayContaining(['admin-usuarios', 'captura']));
    expect([...p.buckets]).toEqual(expect.arrayContaining(['fotos']));
  });

  test('cada tabla', () => { expect([...p.tablas].filter(t => !TABLAS[t]).sort()).toEqual([]); });
  test('cada RPC', () => { expect([...p.rpc].filter(n => !RPC[n]).sort()).toEqual([]); });
  test('cada Edge Function', () => { expect([...p.funciones].filter(n => !FUNCIONES[n]).sort()).toEqual([]); });
  test('cada bucket de Storage', () => { expect([...p.buckets].filter(b => !BUCKETS.has(b)).sort()).toEqual([]); });
});

describe('cómo contesta', () => {
  const pedir = (bd, ruta, o = {}) => bd.responder({ metodo: 'GET', url: SUPA + ruta, ...o });

  test('filtra como PostgREST lo que la app usa, y anota un filtro que no conoce', () => {
    const bd = crearBaseFalsa();
    const con = JSON.parse(pedir(bd, '/rest/v1/contactos?select=persona_id,tarifa&tarifa=not.is.null').cuerpo);
    expect(con.length).toBeGreaterThan(0);
    expect(con.every(f => f.tarifa !== null)).toBe(true);
    pedir(bd, '/rest/v1/personas?nombre=ilike.*ana*');
    expect([...bd.desconocidos]).toEqual(['filtro personas.nombre=ilike']);
  });

  test('pagina con offset y limit y da el total en content-range', () => {
    const r = pedir(crearBaseFalsa(), '/rest/v1/personas?offset=10&limit=5');
    expect(JSON.parse(r.cuerpo).map(f => f.usuario)).toEqual(['sintetica_11', 'sintetica_12', 'sintetica_13', 'sintetica_14', 'sintetica_15']);
    expect(r.cabeceras['content-range']).toBe(`10-14/${TABLAS.personas.length}`);
  });

  test('una escritura se da por hecha y se anota; lo que no conoce, también', () => {
    const bd = crearBaseFalsa();
    expect(pedir(bd, '/rest/v1/notas', { metodo: 'POST', cuerpo: '{"texto":"x"}' }).estado).toBe(204);
    expect(pedir(bd, '/rest/v1/rpc/guardar_estado_creador', { metodo: 'POST', cuerpo: '{}' }).estado).toBe(200);
    pedir(bd, '/rest/v1/tabla_nueva');
    pedir(bd, '/rest/v1/rpc/rpc_nueva', { metodo: 'POST' });
    expect([...bd.escrituras].sort()).toEqual(['POST notas', 'rpc guardar_estado_creador']);
    expect([...bd.desconocidos].sort()).toEqual(['rpc rpc_nueva', 'tabla tabla_nueva']);
  });
});

test('la base de mentira no trae datos personales (los mismos criterios que scripts/chequeo-datos.js)', () => {
  const ruta = 'scripts/revision-visual/base-falsa.mjs';
  expect(revisar(ruta, readFileSync(join(RAIZ, ruta), 'latin1'))).toEqual([]);
  expect(revisar('filas', JSON.stringify(TABLAS))).toEqual([]);
});
