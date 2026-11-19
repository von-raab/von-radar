// Probar la base sin Docker ni GitHub Actions: scripts/base-local.sh levanta un Postgres temporal (el de Homebrew,
// con pgTAP), le pone la imitación mínima de Supabase (supabase/tests/imitacion.sql), aplica las migraciones y corre
// los pgTAP de supabase/tests/database/. Acá se revisa la forma del script y, si este aparato tiene Postgres con
// pgTAP (PG_BIN), se corre `todo` entero: tiene que quedar en verde y no dejar procesos ni carpetas.
import { describe, test, expect } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const raiz = join(import.meta.dirname, '..');
const SCRIPT = join(raiz, 'scripts', 'base-local.sh');
const leer = (...ruta) => readFileSync(join(raiz, ...ruta), 'utf8');
const codigo = (t) => t.split('\n').filter((l) => !/^\s*(#|--)/.test(l)).join('\n');
const correr = (args, env = {}, opciones = {}) =>
  spawnSync('bash', [SCRIPT, ...args], { cwd: raiz, encoding: 'utf8', env: { ...process.env, ...env }, ...opciones });
// `todo` tarda unos 10 s; con la máquina cargada por el resto de vitest (que corre en paralelo), bastante más. Tiene su
// propio tope, holgado pero finito: si se cuelga, el script recibe SIGTERM (su trap para Postgres y borra la carpeta) y
// la prueba falla diciendo que se pasó, en vez de chocar con el --testTimeout general.
const TOPE_TODO_MS = 240_000;

const PG_BIN = process.env.PG_BIN || '/opt/homebrew/opt/postgresql@17/bin';
const hayPgtap = (() => {
  try {
    const share = execFileSync(join(PG_BIN, 'pg_config'), ['--sharedir'], { encoding: 'utf8' }).trim();
    return existsSync(join(share, 'extension', 'pgtap.control'));
  } catch { return false; }
})();
const hayShellcheck = (() => { try { execFileSync('shellcheck', ['--version']); return true; } catch { return false; } })();
const conCron = (() => {
  try {
    const share = execFileSync(join(PG_BIN, 'pg_config'), ['--sharedir'], { encoding: 'utf8' }).trim();
    return existsSync(join(share, 'extension', 'pg_cron.control'));
  } catch { return false; }
})();
const sql = (carpeta) => readdirSync(join(raiz, 'supabase', ...carpeta)).filter((n) => n.endsWith('.sql'));

// Un Postgres de mentira: binarios que solo anotan que alguien los corrió, y un pg_config con la carpeta `share`
// que se le pida (con o sin pgtap.control).
const binariosDeMentira = ({ conPgtap }) => {
  const base = mkdtempSync(join(tmpdir(), 'base-local-test-'));
  const bin = join(base, 'bin');
  const ext = join(base, 'share', 'extension');
  mkdirSync(bin, { recursive: true });
  mkdirSync(ext, { recursive: true });
  writeFileSync(join(ext, 'pgcrypto.control'), '');
  if (conPgtap) writeFileSync(join(ext, 'pgtap.control'), '');
  const anotar = `#!/bin/sh\necho "$0 $*" >> "${join(base, 'corrio.txt')}"\n`;
  for (const n of ['initdb', 'pg_ctl', 'psql', 'postgres']) {
    writeFileSync(join(bin, n), anotar);
    chmodSync(join(bin, n), 0o755);
  }
  writeFileSync(join(bin, 'pg_config'), `#!/bin/sh\n[ "$1" = --sharedir ] && echo "${join(base, 'share')}"\n[ "$1" = --version ] && echo "PostgreSQL 17.0"\nexit 0\n`);
  chmodSync(join(bin, 'pg_config'), 0o755);
  return { base, bin, corrio: () => existsSync(join(base, 'corrio.txt')) };
};

describe('scripts/base-local.sh: la forma', () => {
  const texto = leer('scripts', 'base-local.sh');

  test('bash 3.2 con set -euo pipefail y sin errores de sintaxis', () => {
    expect(texto.split('\n')[0]).toMatch(/^#!\/(usr\/bin\/env bash|bin\/bash)$/);
    expect(codigo(texto)).toMatch(/^set -euo pipefail$/m);
    execFileSync('/bin/bash', ['-n', SCRIPT]);
  });

  test('sin subcomando o con uno que no existe: dice los cinco y termina con error', () => {
    for (const args of [[], ['otro']]) {
      const r = correr(args);
      expect(r.status).not.toBe(0);
      const salida = r.stdout + r.stderr;
      for (const sub of ['iniciar', 'migrar', '--seed', 'probar', 'parar', 'todo', '--puerto', 'PG_BIN']) {
        expect(salida).toContain(sub);
      }
    }
  });

  test('PG_BIN por defecto es el Postgres 17 de Homebrew y se puede cambiar', () => {
    expect(codigo(texto)).toMatch(/PG_BIN="\$\{PG_BIN:-\/opt\/homebrew\/opt\/postgresql@17\/bin\}"/);
  });

  test('la base va fuera del repo y nunca escucha en todas las interfaces', () => {
    const c = codigo(texto);
    expect(c).toMatch(/mktemp -d/);
    expect(c).not.toMatch(/listen_addresses=\*/);
  });

  test('sin Postgres en PG_BIN: dice qué falta y no crea nada', () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'base-local-test-')), 'estado');
    const r = correr(['iniciar'], { PG_BIN: '/no/existe/bin', BASE_LOCAL_DIR: dir });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/PG_BIN/);
    expect(r.stderr).toContain('/no/existe/bin');
    expect(existsSync(dir)).toBe(false);
  });

  test('Postgres sin pgTAP: dice que falta pgTAP, no instala nada y no arranca nada', () => {
    const pg = binariosDeMentira({ conPgtap: false });
    const dir = join(pg.base, 'estado');
    try {
      const r = correr(['iniciar'], { PG_BIN: pg.bin, BASE_LOCAL_DIR: dir });
      expect(r.status).not.toBe(0);
      expect(r.stderr).toMatch(/pgTAP/);
      expect(r.stderr).toContain(join(pg.base, 'share', 'extension', 'pgtap.control'));
      expect(r.stderr).not.toMatch(/brew install|instalando/i);
      expect(pg.corrio()).toBe(false);
      expect(existsSync(dir)).toBe(false);
    } finally { rmSync(pg.base, { recursive: true, force: true }); }
  });

  test('probar o migrar sin base levantada: lo dice y termina con error', () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'base-local-test-')), 'nada');
    for (const sub of ['migrar', 'probar']) {
      const r = correr([sub], { BASE_LOCAL_DIR: dir });
      expect(r.status).not.toBe(0);
      expect(r.stderr).toMatch(/iniciar/);
    }
  });

  test('parar sin base levantada no falla', () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'base-local-test-')), 'nada');
    expect(correr(['parar'], { BASE_LOCAL_DIR: dir }).status).toBe(0);
  });

  test.skipIf(!hayShellcheck)('pasa shellcheck', () => {
    execFileSync('shellcheck', [SCRIPT], { encoding: 'utf8' });
  });
});

// Cómo se conecta psql (2026-11-19): por un socket Unix dentro de la carpeta de la base y sin escuchar en la red. En
// este Mac hay filtros de red (antivirus, VPN con proxy transparente) que a ratos colgaban una conexión TCP a
// 127.0.0.1 unos 300 s. La ruta de un socket Unix tiene un límite (~103 caracteres en macOS): si no cabe, vuelve a TCP
// en 127.0.0.1. Se mira con un Postgres de mentira que anota con qué lo llamaron.
describe('scripts/base-local.sh: la conexión', () => {
  const levantar = (dir) => {
    const pg = binariosDeMentira({ conPgtap: true });
    const carpeta = join(pg.base, dir);
    const r = correr(['iniciar'], { PG_BIN: pg.bin, BASE_LOCAL_DIR: carpeta });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    const p = correr(['psql', '-c', 'select 1'], { BASE_LOCAL_DIR: carpeta });
    expect(p.status, p.stdout + p.stderr).toBe(0);
    const corrio = readFileSync(join(pg.base, 'corrio.txt'), 'utf8');
    const arranque = corrio.split('\n').find((l) => /pg_ctl .*start/.test(l)) || '';
    const llamadaPsql = corrio.split('\n').filter((l) => /\/psql /.test(l)).at(-1) || '';
    const pgpass = readFileSync(join(carpeta, 'pgpass'), 'utf8');
    return { pg, carpeta, salida: r.stdout, arranque, llamadaPsql, pgpass,
      limpiar: () => { correr(['parar'], { BASE_LOCAL_DIR: carpeta }); rmSync(pg.base, { recursive: true, force: true }); } };
  };

  test('con una carpeta de ruta corta: socket Unix en la carpeta, sin escuchar en la red', () => {
    const b = levantar('estado');
    try {
      expect(b.arranque).toContain(`unix_socket_directories=${b.carpeta}`);
      expect(b.arranque).toMatch(/listen_addresses=''/);
      expect(b.arranque).not.toMatch(/listen_addresses=127/);
      expect(b.llamadaPsql).toContain(`-h ${b.carpeta} `);
      expect(b.llamadaPsql).not.toContain('127.0.0.1');
      expect(b.pgpass.startsWith(`${b.carpeta}:`)).toBe(true);
      expect(b.salida).toMatch(/socket/);
      expect(b.salida).toContain(`datos en ${b.carpeta}`);
    } finally { b.limpiar(); }
  });

  test('si la ruta del socket no cabe (más de 103 caracteres): TCP solo en 127.0.0.1', () => {
    const b = levantar(`estado-${'x'.repeat(100)}`);
    try {
      expect(`${b.carpeta}/.s.PGSQL.65535`.length).toBeGreaterThan(103);
      expect(b.arranque).toMatch(/listen_addresses=127\.0\.0\.1/);
      expect(b.arranque).toMatch(/unix_socket_directories=''/);
      expect(b.llamadaPsql).toContain('-h 127.0.0.1 ');
      expect(b.pgpass.startsWith('127.0.0.1:')).toBe(true);
    } finally { b.limpiar(); }
  });
});

describe('supabase/tests/imitacion.sql', () => {
  const texto = leer('supabase', 'tests', 'imitacion.sql');

  test('arriba dice que NO es Supabase', () => {
    expect(texto.slice(0, 600)).toMatch(/NO es Supabase/i);
  });

  test('en un Supabase de verdad (supabase test db corre todo supabase/tests) no toca nada: TAP de archivo saltado', () => {
    const c = codigo(texto);
    const guarda = c.indexOf('\\if');
    expect(guarda).toBeGreaterThan(-1);
    expect(c.slice(0, guarda)).not.toMatch(/\b(create|alter|grant|insert)\b/i);
    expect(c).toMatch(/1\.\.0 # SKIP/);
  });

  test('los roles, los esquemas y las extensiones que piden las migraciones y los tests', () => {
    const c = codigo(texto);
    for (const rol of ['anon', 'authenticated', 'service_role', 'authenticator', 'supabase_admin', 'supabase_auth_admin']) {
      expect(c).toMatch(new RegExp(`create role ${rol}\\b`));
    }
    for (const esquema of ['auth', 'storage', 'extensions']) expect(c).toMatch(new RegExp(`create schema ${esquema}\\b`));
    expect(c).toMatch(/create extension (if not exists )?pgcrypto with schema extensions/);
    expect(c).toMatch(/create extension (if not exists )?pgtap with schema extensions/);
    expect(c).toMatch(/create publication supabase_realtime/);
    for (const f of ['uid', 'role', 'jwt']) expect(c).toMatch(new RegExp(`function auth\\.${f}\\(\\)`));
    expect(c).toMatch(/request\.jwt\.claims/);
    for (const t of ['users', 'sessions', 'refresh_tokens', 'mfa_factors', 'identities']) {
      expect(c).toMatch(new RegExp(`create table auth\\.${t}\\b`));
    }
  });

  test('pg_cron de mentira solo si no está disponible', () => {
    const c = codigo(texto);
    expect(c).toMatch(/pg_available_extensions[\s\S]*pg_cron/);
    expect(c).toMatch(/cron\.job\b/);
    expect(c).toMatch(/function cron\.schedule\(/);
    expect(c).toMatch(/function cron\.unschedule\(/);
  });

  // S98: la captura automática llama a su función con pg_net y lee dos secretos de Vault. Ninguno de los dos viene con
  // el Postgres de Homebrew: la imitación anota los pedidos en vez de mandarlos y guarda los secretos en una tabla.
  test('pg_net de mentira solo si no está disponible: net.http_post anota en net.pedidos_imitados', () => {
    const c = codigo(texto);
    expect(c).toMatch(/pg_available_extensions[\s\S]*'pg_net'/);
    expect(c).toMatch(/create schema net\b/);
    expect(c).toMatch(/create table net\.pedidos_imitados\b/);
    expect(c).toMatch(/function net\.http_post\(\s*url text,\s*body jsonb[^)]*params jsonb[^)]*headers jsonb[^)]*timeout_milliseconds integer/);
  });

  test('Vault de mentira solo si no está: vault.secrets_imitados, vault.decrypted_secrets y vault.create_secret', () => {
    const c = codigo(texto);
    expect(c).toMatch(/pg_namespace[\s\S]*'vault'/);
    expect(c).toMatch(/create schema vault\b/);
    expect(c).toMatch(/create table vault\.secrets_imitados\b/);
    expect(c).toMatch(/create view vault\.decrypted_secrets\b[\s\S]*decrypted_secret/);
    expect(c).toMatch(/function vault\.create_secret\(/);
  });
});

describe('scripts/base-local.sh salta las extensiones que este Postgres no trae', () => {
  test('sin pg_net, la línea create extension de pg_net queda comentada y lo demás igual', () => {
    const dir = mkdtempSync(join(tmpdir(), 'base-local-test-'));
    try {
      const f = join(dir, '20990101000000_prueba.sql');
      writeFileSync(f, 'create extension if not exists pg_net;\nselect 1;\ncreate extension if not exists pg_cron;\n');
      // La función que comenta las líneas se puede usar sola: `bash base-local.sh _sin_extensiones <archivo> <ext...>`.
      const r = spawnSync('bash', [SCRIPT, '_sin_extensiones', f, 'pg_net'], { encoding: 'utf8' });
      expect(r.status, r.stderr).toBe(0);
      const lineas = r.stdout.split('\n');
      expect(lineas[0]).toMatch(/^-- base-local: .*pg_net/);
      expect(lineas[1]).toBe('select 1;');
      expect(lineas[2]).toBe('create extension if not exists pg_cron;');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('sin pg_cron ni pg_net, comenta las dos', () => {
    const dir = mkdtempSync(join(tmpdir(), 'base-local-test-'));
    try {
      const f = join(dir, '20990101000000_prueba.sql');
      writeFileSync(f, 'create extension if not exists pg_net;\nCREATE EXTENSION pg_cron;\nselect 2;\n');
      const r = spawnSync('bash', [SCRIPT, '_sin_extensiones', f, 'pg_cron', 'pg_net'], { encoding: 'utf8' });
      expect(r.status, r.stderr).toBe(0);
      const lineas = r.stdout.split('\n');
      expect(lineas[0]).toMatch(/^-- base-local: .*pg_net/);
      expect(lineas[1]).toMatch(/^-- base-local: .*pg_cron/);
      expect(lineas[2]).toBe('select 2;');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('las dos aserciones de pg_cron', () => {
  for (const archivo of ['10_errores_recientes.test.sql', '16_mantener_sesion.test.sql']) {
    test(`${archivo}: se saltan solo si pg_cron no está disponible`, () => {
      const c = codigo(leer('supabase', 'tests', 'database', archivo));
      expect(c).not.toMatch(/^select has_extension\('pg_cron'/m);
      expect(c).toMatch(/pg_available_extensions[^;]*'pg_cron'[^;]*has_extension\('pg_cron'[^;]*skip\(/s);
    });
  }
});

describe.skipIf(!hayPgtap)(`todo, con el Postgres de ${PG_BIN}`, () => {
  test('migraciones + seed + todos los pgTAP en verde, y no deja ni procesos ni carpetas', () => {
    const r = correr(['todo'], { PG_BIN }, { timeout: TOPE_TODO_MS, killSignal: 'SIGTERM' });
    const salida = r.stdout + r.stderr;
    expect(r.error?.code === 'ETIMEDOUT' ? `todo se pasó de ${TOPE_TODO_MS / 1000} s:\n${salida}` : '').toBe('');
    expect(r.status, salida).toBe(0);
    const migraciones = sql(['migrations']).length;
    const archivos = sql(['tests', 'database']).length;
    expect(salida).toMatch(new RegExp(`${migraciones} migraciones`));
    expect(salida).toMatch(/seed/);
    const res = salida.match(/Resultado: (\d+) archivos, (\d+) pasan, (\d+) fallan · (\d+) aserciones, (\d+) skip/);
    expect(res, salida).not.toBeNull();
    expect(Number(res[1])).toBe(archivos);
    expect(Number(res[2])).toBe(archivos);
    expect(Number(res[3])).toBe(0);
    expect(Number(res[4])).toBeGreaterThan(1000);
    expect(Number(res[5])).toBe(conCron ? 0 : 2);
    const dir = salida.match(/datos en (\S+)/)[1];
    expect(dir.startsWith(raiz)).toBe(false);
    expect(existsSync(dir)).toBe(false);
    const procesos = execFileSync('ps', ['-axww', '-o', 'command='], { encoding: 'utf8' });
    expect(procesos).not.toContain(dir);
  }, TOPE_TODO_MS + 30_000);
});
