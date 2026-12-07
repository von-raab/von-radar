// Los tipos de la base (src/datos/tipos-de-la-base.js) salen de las migraciones: scripts/tipos-de-la-base.mjs las
// aplica en la base local (scripts/base-local.sh), lee la forma de cada tabla y función y escribe el archivo. Acá se
// revisa cómo arma el texto y, con BASE_LOCAL=1 (el Postgres de Homebrew), que el archivo esté al día con las
// migraciones (si no, avisa con qué comando rehacerlo). La CI lo revisa con --url contra `supabase start` (PT-2).
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { armarTipos, tipoTs, generarDesdeBaseLocal, generarDesdeUrl, opciones, diferencias, CONSULTA, ARCHIVO_TIPOS }
  from './tipos-de-la-base.mjs';

const raiz = join(import.meta.dirname, '..');

const columna = (nombre, tipo, o = {}) => ({ nombre, tipo, nula: false, conDefecto: false, generada: false, ...o });
const PERSONAS = {
  nombre: 'personas',
  columnas: [
    columna('id', 'text'),
    columna('nombre', 'text', { nula: true }),
    columna('seg', 'int8', { nula: true }),
    columna('extra', 'jsonb', { conDefecto: true }),
    columna('personalidad', '_text', { conDefecto: true }),
    columna('updated_at', 'timestamptz', { conDefecto: true }),
  ],
  relaciones: [],
};
const CUENTAS = {
  nombre: 'cuentas',
  columnas: [columna('id', 'int8', { conDefecto: true }), columna('persona_id', 'text'),
    columna('usuario_norm', 'text', { nula: true, generada: true })],
  relaciones: [{ nombre: 'cuentas_persona_id_fkey', columnas: ['persona_id'], unoAUno: false, tabla: 'personas',
    columnasRef: ['id'] }],
};
const esquema = (o = {}) => ({ tablas: [PERSONAS], funciones: [], ...o });

describe('tipoTs: de Postgres a JSDoc', () => {
  test('texto, fechas y uuid son string; los números, number; bool, boolean', () => {
    expect(['text', 'uuid', 'date', 'timestamptz', 'bytea'].map(tipoTs)).toEqual(Array(5).fill('string'));
    expect(['int2', 'int4', 'int8', 'numeric'].map(tipoTs)).toEqual(Array(4).fill('number'));
    expect(tipoTs('bool')).toBe('boolean');
  });
  test('jsonb es any (su forma la decide quien la lee) y un arreglo es el tipo de su elemento con []', () => {
    expect(tipoTs('jsonb')).toBe('any');
    expect(tipoTs('_text')).toBe('string[]');
    expect(tipoTs('_int8')).toBe('number[]');
  });
  test('un tipo que no conoce queda unknown, para que se note', () => {
    expect(tipoTs('tsvector')).toBe('unknown');
  });
});

describe('armarTipos: las tablas', () => {
  const texto = armarTipos(esquema());

  test('Row trae cada columna con su tipo, y null si la columna lo acepta', () => {
    expect(texto).toContain('personas: {');
    expect(texto).toMatch(/Row: \{[^}]*id: string,[^}]*nombre: string \| null,[^}]*seg: number \| null,/s);
    expect(texto).toMatch(/Row: \{[^}]*personalidad: string\[\],/s);
  });

  test('Insert pide las columnas sin default ni null; las demás son opcionales', () => {
    const insert = texto.match(/Insert: \{([^}]*)\}/s)[1];
    expect(insert).toMatch(/\bid: string,/);
    expect(insert).toMatch(/nombre\?: string \| null,/);
    expect(insert).toMatch(/extra\?: any,/);
  });

  test('Update tiene todas opcionales', () => {
    const update = texto.match(/Update: \{([^}]*)\}/s)[1];
    expect(update).toMatch(/\bid\?: string,/);
    expect(update).not.toMatch(/\bid: string/);
  });

  test('una columna generada por la base no se escribe: never en Insert y Update', () => {
    const t = armarTipos(esquema({ tablas: [PERSONAS, CUENTAS] }));
    const cuentas = t.slice(t.indexOf('cuentas: {'));
    expect(cuentas.match(/Insert: \{([^}]*)\}/s)[1]).toMatch(/usuario_norm\?: never,/);
    expect(cuentas.match(/Update: \{([^}]*)\}/s)[1]).toMatch(/usuario_norm\?: never,/);
  });

  test('las claves foráneas van a Relationships, para los select con tablas anidadas', () => {
    const t = armarTipos(esquema({ tablas: [PERSONAS, CUENTAS] }));
    expect(t).toContain("{ foreignKeyName: 'cuentas_persona_id_fkey', columns: ['persona_id'], isOneToOne: false, "
      + "referencedRelation: 'personas', referencedColumns: ['id'] }");
  });

  test('una clave foránea a otro esquema (auth.users) no va: supabase-js solo anida tablas de public', () => {
    const conAuth = { ...CUENTAS, relaciones: [...CUENTAS.relaciones, { nombre: 'cuentas_autor_fkey', columnas: ['autor'],
      unoAUno: false, tabla: 'auth.users', columnasRef: ['id'] }] };
    const t = armarTipos(esquema({ tablas: [PERSONAS, conAuth] }));
    expect(t).toContain("'cuentas_persona_id_fkey'");
    expect(t).not.toContain('auth.users');
  });

  test('trae los atajos Fila, FilaNueva y CambiosDe, y el cliente tipado', () => {
    expect(texto).toMatch(/@typedef \{Tablas\[T\]\['Row'\]\} Fila\b/);
    expect(texto).toMatch(/@typedef \{Tablas\[T\]\['Insert'\]\} FilaNueva\b/);
    expect(texto).toMatch(/@typedef \{Tablas\[T\]\['Update'\]\} CambiosDe\b/);
    expect(texto).toMatch(/SupabaseClient<Base>\} ClienteBase/);
  });

  test('trae SinColumnasMalas y FilaDelSelect, para que un select con una columna que no existe sea un error', () => {
    expect(texto).toMatch(/@template T\s+\*\s+@typedef \{[\s\S]*?\} SinColumnasMalas/);
    expect(texto).toMatch(/@typedef \{import\('@supabase\/postgrest-js'\)\.UnstableGetResult<[\s\S]*?\} FilaDelSelect/);
  });

  test('dice que es generado y con qué comando se rehace', () => {
    expect(texto.split('\n')[0]).toMatch(/GENERADO/);
    expect(texto).toContain('node scripts/tipos-de-la-base.mjs');
  });

  test('es un módulo de JS sin nada que corra: solo export {}', () => {
    const codigo = texto.replace(/\/\*\*[\s\S]*?\*\//g, '').replace(/^\/\/.*$/gm, '').trim();
    expect(codigo).toBe('export {};');
  });
});

describe('armarTipos: las funciones (RPC)', () => {
  const fn = (o) => ({ nombre: 'f', args: [], estricta: false, devuelve: { tipo: 'jsonb', conjunto: false, columnas: null },
    ...o });

  test('los argumentos con default son opcionales; sin argumentos, Args vacío', () => {
    const t = armarTipos(esquema({ funciones: [
      fn({ nombre: 'renovar_enlace', args: [{ nombre: 'p_id', tipo: 'int8', conDefecto: false },
        { nombre: 'p_dias', tipo: 'int4', conDefecto: true }] }),
      fn({ nombre: 'estado_captura' }),
    ] }));
    expect(t).toMatch(/renovar_enlace: \{ Args: \{ p_id: number \| null, p_dias\?: number \| null \}, Returns: any \}/);
    expect(t).toMatch(/estado_captura: \{ Args: Record<string, never>, Returns: any \}/);
  });

  test('un argumento acepta null (la función lo recibe), salvo en una función strict', () => {
    const p_user = { nombre: 'p_user', tipo: 'uuid', conDefecto: false };
    expect(armarTipos(esquema({ funciones: [fn({ nombre: 'g', args: [p_user] })] })))
      .toMatch(/g: \{ Args: \{ p_user: string \| null \}/);
    expect(armarTipos(esquema({ funciones: [fn({ nombre: 'g', args: [p_user], estricta: true })] })))
      .toMatch(/g: \{ Args: \{ p_user: string \}/);
  });

  test('un jsonb en RETURNS TABLE es any', () => {
    const t = armarTipos(esquema({ funciones: [fn({ nombre: 'h', devuelve: { tipo: 'record', conjunto: true,
      columnas: [{ nombre: 'extra', tipo: 'jsonb' }] } })] }));
    expect(t).toMatch(/h: \{ Args: Record<string, never>, Returns: \{ extra: any \}\[\] \}/);
  });

  test('RETURNS TABLE(...) es un arreglo de filas con esas columnas, sin null (como supabase gen types)', () => {
    const t = armarTipos(esquema({ funciones: [fn({ nombre: 'quitar_agregados', devuelve: { tipo: 'record',
      conjunto: true, columnas: [{ nombre: 'persona_id', tipo: 'text' }, { nombre: 'motivo', tipo: 'text' }] } })] }));
    expect(t).toMatch(/quitar_agregados: \{ Args: Record<string, never>, Returns: \{ persona_id: string, motivo: string \}\[\] \}/);
  });

  test('SETOF una tabla devuelve sus filas y deja hacer .select() sobre ellas', () => {
    const t = armarTipos(esquema({ funciones: [fn({ nombre: 'cambiar_personalidad',
      devuelve: { tipo: 'personas', conjunto: true, columnas: null } })] }));
    expect(t).toMatch(/cambiar_personalidad: \{ Args: Record<string, never>, Returns: Tablas\['personas'\]\['Row'\]\[\],\s+\*\s+SetofOptions: \{ from: '\*', to: 'personas', isOneToOne: false, isSetofReturn: true \} \}/);
  });

  test('un escalar o un arreglo se devuelve tal cual', () => {
    const t = armarTipos(esquema({ funciones: [
      fn({ nombre: 'gasto_campana', devuelve: { tipo: 'numeric', conjunto: false, columnas: null } }),
      fn({ nombre: 'cambiar_personalidad_lote', devuelve: { tipo: '_text', conjunto: false, columnas: null } }),
    ] }));
    expect(t).toMatch(/gasto_campana: \{ Args: Record<string, never>, Returns: number \}/);
    expect(t).toMatch(/cambiar_personalidad_lote: \{ Args: Record<string, never>, Returns: string\[\] \}/);
  });
});

// PT-2 (S116): la CI revisa los tipos contra el Postgres de `supabase start`, que ya está levantado: con --url el script
// lee el catálogo de esa base con psql, en vez de levantar la de Homebrew.
describe('--url: el catálogo de una base ya levantada', () => {
  const URL_FALSA = 'postgresql://usuario:clave-de-mentira@127.0.0.1:54322/postgres';   // gitleaks:allow
  test('opciones: --revisar y --url (también --url=…); sin --url, la base local de siempre', () => {
    expect(opciones(['--revisar'])).toEqual({ revisar: true, url: null });
    expect(opciones(['--revisar', '--url', URL_FALSA])).toEqual({ revisar: true, url: URL_FALSA });
    expect(opciones([`--url=${URL_FALSA}`])).toEqual({ revisar: false, url: URL_FALSA });
    expect(() => opciones(['--url'])).toThrow(/--url pide la URL de la base/);
    expect(() => opciones(['--url', '--revisar'])).toThrow(/--url pide la URL de la base/);
  });

  test('pide la consulta a esa URL con psql, sin psqlrc y parando en el primer error, y arma el archivo', () => {
    /** @type {{cmd: string, args: string[], o: any}[]} */
    const llamadas = [];
    const esquema = { tablas: [PERSONAS], funciones: [] };
    const ejecutar = (cmd, args, o) => { llamadas.push({ cmd, args, o }); return JSON.stringify(esquema); };
    expect(generarDesdeUrl(URL_FALSA, { ejecutar })).toBe(armarTipos(esquema));
    expect(llamadas).toHaveLength(1);
    const [{ cmd, args, o }] = llamadas;
    expect(cmd).toBe('psql');
    expect(args).toEqual(['-X', '-At', '-v', 'ON_ERROR_STOP=1', '-d', URL_FALSA, '-c', CONSULTA]);
    expect(o.encoding).toBe('utf8');
  });

  test('otro psql con PSQL (el de una versión fija)', () => {
    const cmds = [];
    generarDesdeUrl(URL_FALSA, { ejecutar: cmd => { cmds.push(cmd); return '{"tablas":[],"funciones":[]}'; },
      psql: '/usr/lib/postgresql/17/bin/psql' });
    expect(cmds).toEqual(['/usr/lib/postgresql/17/bin/psql']);
  });

  test('un catálogo sin tablas ni funciones (null de json_agg) arma un archivo vacío, no se cae', () => {
    expect(generarDesdeUrl(URL_FALSA, { ejecutar: () => '{"tablas":null,"funciones":[]}' }))
      .toBe(armarTipos({ tablas: [], funciones: [] }));
  });
});

describe('diferencias: qué líneas cambian (para que la CI diga qué falta, no solo que falta)', () => {
  test('las líneas del archivo que sobran y las que faltan, con un tope', () => {
    const viejo = ['a', 'b', 'c'].join('\n'), nuevo = ['a', 'c', 'd'].join('\n');
    expect(diferencias(viejo, nuevo)).toEqual(['- b', '+ d']);
    expect(diferencias(viejo, viejo)).toEqual([]);
    const muchas = Array.from({ length: 50 }, (_, i) => `x${i}`).join('\n');
    expect(diferencias('', muchas, 5)).toEqual(['+ x0', '+ x1', '+ x2', '+ x3', '+ x4', '… y 45 más']);
  });
});

describe('el archivo del repo, al día con las migraciones', () => {
  // COD-2 (S116): levanta Postgres de verdad: solo con BASE_LOCAL=1 (la CI lo revisa con --url, ver ci.yml)
  test.skipIf(process.env.BASE_LOCAL !== '1')('coincide con lo que sale de aplicar supabase/migrations/ en la base local', () => {
    const actual = readFileSync(join(raiz, ARCHIVO_TIPOS), 'utf8');
    expect(actual, 'src/datos/tipos-de-la-base.js no está al día: node scripts/tipos-de-la-base.mjs')
      .toBe(generarDesdeBaseLocal());
  }, 120_000);
});
