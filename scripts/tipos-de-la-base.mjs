#!/usr/bin/env node
// Los tipos de la base para el typecheck: node scripts/tipos-de-la-base.mjs [--revisar] [--url <postgres>]
//
// Escribe src/datos/tipos-de-la-base.js: la forma de cada tabla y de cada función (RPC) del esquema public tal como
// quedan después de aplicar supabase/migrations/ en orden, en el formato que espera supabase-js
// (SupabaseClient<Base>). Con eso tsc revisa en src/datos/ el nombre de cada tabla, cada columna de un select, un
// filtro, un insert o un update, y el nombre y los argumentos de cada RPC.
//
// No mira producción: levanta la base local de scripts/base-local.sh en una carpeta propia (sin red, el Postgres de
// Homebrew), aplica las migraciones, lee el catálogo y la borra. Con --revisar no escribe: sale con 1 si el archivo
// no está al día y dice qué líneas cambian (lo mismo revisa scripts/tipos-de-la-base.test.js con BASE_LOCAL=1).
//
// PT-2 (S116): con --url lee el catálogo de una base YA levantada, con las migraciones aplicadas, en vez de levantar
// la de Homebrew: así la CI (ci.yml, job `ci`) lo revisa con --revisar contra el Postgres de `supabase start`. Usa el
// psql del PATH (o el de la variable PSQL). La URL nunca se imprime. Si algún día el Supabase de verdad agrega al
// esquema public algo que la base de Homebrew no tiene (una tabla o una función de una extensión), se quita aquí, en
// LO_DE_SUPABASE, con su porqué; hoy no hay nada (la imitación de supabase/tests/imitacion.sql pone los mismos permisos
// por defecto y las extensiones viven en su propio esquema).
//
// Se corre después de agregar o cambiar una migración que toca tablas o funciones que la app usa.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(import.meta.dirname, '..');
export const ARCHIVO_TIPOS = 'src/datos/tipos-de-la-base.js';

/* ---------- de Postgres a JSDoc ---------- */

const TEXTO = ['text', 'varchar', 'bpchar', 'citext', 'uuid', 'date', 'time', 'timetz', 'timestamp', 'timestamptz',
  'interval', 'bytea', 'inet'];
const NUMERO = ['int2', 'int4', 'int8', 'numeric', 'float4', 'float8'];

/**
 * El tipo de JSDoc de un tipo de Postgres (su `udt_name`: int8, _text…). jsonb es `any`: su forma la decide quien la
 * lee (calculo/). Un arreglo es `_<tipo>`.
 * @param {string} tipo
 * @returns {string}
 */
export const tipoTs = tipo => {
  if (tipo.startsWith('_')) return `${tipoTs(tipo.slice(1))}[]`;
  if (TEXTO.includes(tipo)) return 'string';
  if (NUMERO.includes(tipo)) return 'number';
  if (tipo === 'bool') return 'boolean';
  if (tipo === 'json' || tipo === 'jsonb') return 'any';
  return 'unknown';
};

/* ---------- el texto del archivo ---------- */

/**
 * @typedef {{nombre: string, tipo: string, nula: boolean, conDefecto: boolean, generada: boolean}} Columna
 * @typedef {{nombre: string, columnas: string[], unoAUno: boolean, tabla: string, columnasRef: string[]}} Relacion
 * @typedef {{nombre: string, columnas: Columna[], relaciones: Relacion[]}} Tabla
 * @typedef {{nombre: string, tipo: string, conDefecto: boolean}} Argumento
 * @typedef {{tipo: string, conjunto: boolean, columnas: {nombre: string, tipo: string}[] | null}} Devuelve
 * @typedef {{nombre: string, args: Argumento[], estricta: boolean, devuelve: Devuelve}} Funcion
 * @typedef {{tablas: Tabla[], funciones: Funcion[]}} Esquema
 */

const SANGRIA = ' *';
const lista = valores => `[${valores.map(v => `'${v}'`).join(', ')}]`;
/** Ese tipo o null (any ya lo incluye). @param {string} tipo */
const oNull = tipo => (tipo === 'any' ? tipo : `${tipo} | null`);
const conNull = (c, tipo = tipoTs(c.tipo)) => (c.nula ? oNull(tipo) : tipo);

/** @param {Columna} c */
const enRow = c => `${c.nombre}: ${conNull(c)},`;
/** @param {Columna} c */
const enInsert = c => {
  if (c.generada) return `${c.nombre}?: never,`;
  return `${c.nombre}${c.nula || c.conDefecto ? '?' : ''}: ${conNull(c)},`;
};
/** @param {Columna} c */
const enUpdate = c => (c.generada ? `${c.nombre}?: never,` : `${c.nombre}?: ${conNull(c)},`);

/** @param {Relacion} r */
const relacion = r => `{ foreignKeyName: '${r.nombre}', columns: ${lista(r.columnas)}, isOneToOne: ${r.unoAUno}, `
  + `referencedRelation: '${r.tabla}', referencedColumns: ${lista(r.columnasRef)} }`;

/** @param {string} titulo @param {string[]} campos @param {string} margen */
const bloque = (titulo, campos, margen) =>
  [`${SANGRIA}${margen}${titulo}: {`, ...campos.map(c => `${SANGRIA}${margen}  ${c}`), `${SANGRIA}${margen}},`];

/** @param {Tabla} t @param {Set<string>} enPublic las tablas del archivo */
const tabla = (t, enPublic) => {
  const m = '         ';
  const internas = t.relaciones.filter(r => enPublic.has(r.tabla));
  const relaciones = internas.length
    ? [`${SANGRIA}${m}Relationships: [`, ...internas.map(r => `${SANGRIA}${m}  ${relacion(r)},`), `${SANGRIA}${m}],`]
    : [`${SANGRIA}${m}Relationships: [],`];
  return [
    `${SANGRIA}       ${t.nombre}: {`,
    ...bloque('Row', t.columnas.map(enRow), m),
    ...bloque('Insert', t.columnas.map(enInsert), m),
    ...bloque('Update', t.columnas.map(enUpdate), m),
    ...relaciones,
    `${SANGRIA}       },`,
  ];
};

/**
 * Una función que no es strict recibe null en cualquier argumento (asignar_creadores, p_user null: sin responsable).
 * @param {Argumento[]} args @param {boolean} estricta
 */
const argumentos = (args, estricta) => (args.length
  ? `{ ${args.map(a => `${a.nombre}${a.conDefecto ? '?' : ''}: ${estricta ? tipoTs(a.tipo) : oNull(tipoTs(a.tipo))}`)
    .join(', ')} }`
  : 'Record<string, never>');

// Las columnas de RETURNS TABLE(...) van sin null, como las deja supabase gen types: Postgres no deja declararlas
// not null y cada función dice en su JSDoc lo que de verdad devuelve.
/** @param {Devuelve} d @param {Set<string>} tablas */
const devuelve = (d, tablas) => {
  if (d.columnas) {
    const fila = `{ ${d.columnas.map(c => `${c.nombre}: ${tipoTs(c.tipo)}`).join(', ')} }`;
    return { tipo: d.conjunto ? `${fila}[]` : fila, extra: '' };
  }
  if (tablas.has(d.tipo)) {
    const fila = `Tablas['${d.tipo}']['Row']`;
    return { tipo: d.conjunto ? `${fila}[]` : fila,
      extra: `SetofOptions: { from: '*', to: '${d.tipo}', isOneToOne: ${!d.conjunto}, isSetofReturn: ${d.conjunto} }` };
  }
  const tipo = tipoTs(d.tipo);
  return { tipo: d.conjunto ? `${tipo}[]` : tipo, extra: '' };
};

/** @param {Funcion} f @param {Set<string>} tablas */
const funcion = (f, tablas) => {
  const { tipo, extra } = devuelve(f.devuelve, tablas);
  const inicio = `${SANGRIA}       ${f.nombre}: { Args: ${argumentos(f.args, f.estricta)}, Returns: ${tipo}`;
  return extra ? [`${inicio},`, `${SANGRIA}         ${extra} },`] : [`${inicio} },`];
};

const CABECERA = `// GENERADO por scripts/tipos-de-la-base.mjs desde supabase/migrations/: no se edita a mano.
// Después de una migración que cambia tablas o funciones: node scripts/tipos-de-la-base.mjs (necesita el Postgres de
// Homebrew, como scripts/base-local.sh; no mira producción).
//
// La forma de la base para el typecheck (npm run typecheck): datos/cliente.js tipa el cliente como
// SupabaseClient<Base>, y tsc revisa en src/datos/ el nombre de cada tabla, las columnas de cada select, filtro,
// insert y update, y el nombre y los argumentos de cada RPC. Solo tipos: este módulo no trae nada que corra.
//
// Para nombrar una fila: Fila<'personas'> (lo que se lee), FilaNueva<'personas'> (insert), CambiosDe<'personas'>
// (update). jsonb es any: su forma la deciden calculo/ y quien la lee.`;

const ATAJOS = `/** @typedef {Base['public']['Tables']} Tablas */
/** @typedef {keyof Tablas} NombreTabla */
/** @template {NombreTabla} T @typedef {Tablas[T]['Row']} Fila */
/** @template {NombreTabla} T @typedef {Tablas[T]['Insert']} FilaNueva */
/** @template {NombreTabla} T @typedef {Tablas[T]['Update']} CambiosDe */
/** @typedef {Base['public']['Functions']} Funciones */
/** @typedef {import('@supabase/supabase-js').SupabaseClient<Base>} ClienteBase */

/**
 * La fila que devuelve el select \`C\` sobre la tabla \`T\`, con el mismo parser de postgrest-js que usa supabase-js.
 * @template {NombreTabla} T @template {string} C
 * @typedef {import('@supabase/postgrest-js').UnstableGetResult<Base['public'], Fila<T>, T, Tablas[T]['Relationships'], C,
 *   { PostgrestVersion: '12' }>} FilaDelSelect
 */

/**
 * Si un select pide una columna que la tabla no tiene, postgrest-js tipa la fila como un error ("column 'x' does not
 * exist on 'y'"), y lo mismo si el select es un texto que no es fijo. SinColumnasMalas<T> (T: la fila o las filas) es
 * unknown si están bien y, si no, un objeto que nada cumple y cuyo nombre lo dice: pedir (datos/trabajo.js) y la carga
 * (datos/cargar.js) lo piden junto a la consulta, para que tsc avise al momento.
 * @template T
 * @typedef {0 extends 1 & T ? unknown
 *   : [T extends readonly (infer F)[] ? F : T] extends [infer F] ? 0 extends 1 & F ? unknown
 *   : [Extract<F, { error: true } & string>] extends [never] ? unknown
 *   : { 'el select pide una columna que la tabla no tiene, o no es un texto fijo': true } : never} SinColumnasMalas
 */`;

/**
 * El texto de src/datos/tipos-de-la-base.js para ese esquema. Tablas y funciones van por nombre, para que el archivo
 * no cambie si cambia el orden del catálogo.
 * @param {Esquema} esquema
 * @returns {string}
 */
export const armarTipos = ({ tablas, funciones }) => {
  const porNombre = (a, b) => (a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : 0);
  const nombres = new Set(tablas.map(t => t.nombre));
  const lineas = [
    CABECERA,
    '',
    '/**',
    ' * @typedef {{',
    ' *   public: {',
    ' *     Tables: {',
    ...[...tablas].sort(porNombre).flatMap(t => tabla(t, nombres)),
    ' *     },',
    ' *     Views: {},',
    ' *     Functions: {',
    ...[...funciones].sort(porNombre).flatMap(f => funcion(f, nombres)),
    ' *     },',
    ' *     Enums: {},',
    ' *     CompositeTypes: {},',
    ' *   },',
    ' * }} Base',
    ' */',
    '',
    ATAJOS,
    '',
    'export {};',
    '',
  ];
  return lineas.join('\n');
};

/* ---------- el catálogo de la base local ---------- */

// Las tablas de public con sus columnas y claves foráneas, y las funciones de public que puede llamar `authenticated`
// (sin las de los triggers), en un JSON. unoAUno: si las columnas de la clave foránea son también una clave única.
// conDefecto (opcional en Insert): con default, identity o una columna que llena un trigger BEFORE INSERT
// (`new.x := …` o `select … into new.x`), como cuentas.usuario_norm o pieza_comentarios.campana_id.
export const CONSULTA = `
with del_trigger as (
  select t.tgrelid as tabla, lower(coalesce(m[1], m[2])) as columna
  from pg_trigger t
  join pg_proc p on p.oid = t.tgfoid
  cross join lateral regexp_matches(p.prosrc, 'into\\s+new\\.([a-z_]+)|new\\.([a-z_]+)\\s*:=', 'gi') m
  where not t.tgisinternal and (t.tgtype & 2) <> 0 and (t.tgtype & 4) <> 0
), columnas as (
  select c.table_name as tabla, json_agg(json_build_object(
    'nombre', c.column_name, 'tipo', c.udt_name, 'nula', c.is_nullable = 'YES',
    'conDefecto', c.column_default is not null or c.is_identity = 'YES' or exists (
      select 1 from del_trigger d where d.tabla = format('public.%I', c.table_name)::regclass and d.columna = c.column_name),
    'generada', c.is_generated <> 'NEVER'
  ) order by c.ordinal_position) as columnas
  from information_schema.columns c
  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
  where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
  group by c.table_name
), relaciones as (
  select k.conrelid::regclass::text as tabla, json_agg(json_build_object(
    'nombre', k.conname,
    'columnas', (select json_agg(a.attname order by u.i) from unnest(k.conkey) with ordinality u(n, i)
                 join pg_attribute a on a.attrelid = k.conrelid and a.attnum = u.n),
    'unoAUno', exists (select 1 from pg_index x where x.indrelid = k.conrelid and x.indisunique
                       and (select array_agg(v order by v) from unnest(x.indkey::int2[]) v)
                         = (select array_agg(v order by v) from unnest(k.conkey) v)),
    'tabla', k.confrelid::regclass::text,
    'columnasRef', (select json_agg(a.attname order by u.i) from unnest(k.confkey) with ordinality u(n, i)
                    join pg_attribute a on a.attrelid = k.confrelid and a.attnum = u.n)
  ) order by k.conname) as relaciones
  from pg_constraint k
  where k.contype = 'f' and k.connamespace = 'public'::regnamespace
  group by k.conrelid
), funciones as (
  select json_agg(json_build_object(
    'nombre', p.proname,
    'estricta', p.proisstrict,
    'args', coalesce((
      select json_agg(json_build_object('nombre', a.nombre, 'tipo', t.tipo, 'conDefecto', a.i > p.pronargs - p.pronargdefaults)
             order by a.i)
      from unnest(p.proargnames[1:p.pronargs], p.proargtypes::oid[]) with ordinality a(nombre, oid, i)
      cross join lateral (select t.typname as tipo from pg_type t where t.oid = a.oid) t
    ), '[]'::json),
    'devuelve', json_build_object(
      'tipo', (select t.typname from pg_type t where t.oid = p.prorettype),
      'conjunto', p.proretset,
      'columnas', (
        select json_agg(json_build_object('nombre', a.nombre, 'tipo', t.typname) order by a.i)
        from unnest(p.proargnames, p.proallargtypes, p.proargmodes) with ordinality a(nombre, oid, modo, i)
        join pg_type t on t.oid = a.oid
        where a.modo = 't'
      )
    )
  ) order by p.proname) as funciones
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
    and has_function_privilege('authenticated', p.oid, 'execute')
)
select json_build_object(
  'tablas', (select json_agg(json_build_object('nombre', c.tabla, 'columnas', c.columnas,
                                               'relaciones', coalesce(r.relaciones, '[]'::json)) order by c.tabla)
             from columnas c left join relaciones r on r.tabla = c.tabla),
  'funciones', coalesce((select funciones from funciones), '[]'::json)
);`;

/** Lo que el Supabase de verdad trae en public y la base de Homebrew no: tablas y funciones por nombre. Hoy, nada. */
const LO_DE_SUPABASE = { tablas: new Set(), funciones: new Set() };

/**
 * El esquema leído del catálogo (el JSON de CONSULTA), sin lo que solo trae Supabase. json_agg de nada es null.
 * @param {string} json
 * @returns {Esquema}
 */
const esquemaDe = json => {
  const e = JSON.parse(json);
  return {
    tablas: (e.tablas ?? []).filter(t => !LO_DE_SUPABASE.tablas.has(t.nombre)),
    funciones: (e.funciones ?? []).filter(f => !LO_DE_SUPABASE.funciones.has(f.nombre)),
  };
};

/**
 * El texto del archivo de tipos leyendo el catálogo de una base ya levantada y con las migraciones aplicadas (la de
 * `supabase start` en la CI), con psql. `ejecutar` y `psql` se cambian en los tests.
 * @param {string} url la URL de Postgres (postgresql://…)
 * @param {{ejecutar?: (cmd: string, args: string[], o: object) => string, psql?: string}} [o]
 * @returns {string}
 */
export const generarDesdeUrl = (url, { ejecutar = execFileSync, psql = process.env.PSQL || 'psql' } = {}) =>
  armarTipos(esquemaDe(ejecutar(psql, ['-X', '-At', '-v', 'ON_ERROR_STOP=1', '-d', url, '-c', CONSULTA],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 })));

/**
 * Levanta una base local propia (scripts/base-local.sh, en una carpeta temporal que se borra siempre), aplica las
 * migraciones y devuelve el texto del archivo de tipos. Sin seed: solo la forma.
 * @returns {string}
 */
export const generarDesdeBaseLocal = () => {
  const dir = mkdtempSync(join(tmpdir(), 'radar-tipos-'));
  const env = { ...process.env, BASE_LOCAL_DIR: join(dir, 'base') };
  const base = (...args) => execFileSync('bash', [join(RAIZ, 'scripts', 'base-local.sh'), ...args],
    { cwd: RAIZ, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 });
  try {
    base('iniciar');
    base('migrar');
    return armarTipos(esquemaDe(base('psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', CONSULTA)));
  } finally {
    try { base('parar'); } catch { /* ya estaba parada */ }
    rmSync(dir, { recursive: true, force: true });
  }
};

/**
 * Las opciones de la línea de comandos: --revisar y --url <postgres> (o --url=<postgres>).
 * @param {string[]} argv sin node ni el script
 * @returns {{revisar: boolean, url: string | null}}
 */
export const opciones = argv => {
  let url = null;
  argv.forEach((a, i) => {
    if (a === '--url') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--')) throw new Error('--url pide la URL de la base (postgresql://…)');
      url = v;
    } else if (a.startsWith('--url=')) url = a.slice('--url='.length) || null;
  });
  return { revisar: argv.includes('--revisar'), url };
};

/**
 * Las líneas que sobran (-) y las que faltan (+) en el archivo, hasta `tope`: solo nombres y tipos, nunca datos.
 * @param {string} actual @param {string} nuevo @param {number} [tope]
 * @returns {string[]}
 */
export const diferencias = (actual, nuevo, tope = 40) => {
  const a = actual ? actual.split('\n') : [], b = nuevo ? nuevo.split('\n') : [];
  /** @param {string[]} de @param {string[]} en */
  const faltanEn = (de, en) => {
    const quedan = new Map();
    en.forEach(l => quedan.set(l, (quedan.get(l) || 0) + 1));
    return de.filter(l => { const n = quedan.get(l) || 0; if (n) quedan.set(l, n - 1); return !n; });
  };
  const todas = [...faltanEn(a, b).map(l => `- ${l}`), ...faltanEn(b, a).map(l => `+ ${l}`)];
  return todas.length > tope ? [...todas.slice(0, tope), `… y ${todas.length - tope} más`] : todas;
};

const principal = () => {
  const destino = join(RAIZ, ARCHIVO_TIPOS);
  const { revisar, url } = opciones(process.argv.slice(2));
  const texto = url ? generarDesdeUrl(url) : generarDesdeBaseLocal();
  const desde = url ? 'la base de --url' : 'supabase/migrations/';
  if (revisar) {
    const actual = readFileSync(destino, 'utf8');
    if (actual === texto) {
      console.log(`${ARCHIVO_TIPOS} está al día con ${desde}.`);
      process.exit(0);
    }
    console.log(`${ARCHIVO_TIPOS} no está al día con ${desde}: node scripts/tipos-de-la-base.mjs y súbelo en el mismo `
      + 'commit que la migración. Lo que cambia:');
    diferencias(actual, texto).forEach(l => console.log(`  ${l}`));
    process.exit(1);
  }
  writeFileSync(destino, texto);
  console.log(`${ARCHIVO_TIPOS} escrito desde ${desde}.`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) principal();
