// El hook de seguridad (scripts/hooks/guardia.mjs, docs/hooks.md): bloquea lo que debe y deja pasar lo legítimo.
// Los casos de git corren contra un repo y un origin de mentira en una carpeta temporal. Las claves y el RUT de
// prueba se arman por partes: así este archivo no los trae escritos (ni gitleaks ni chequeo-datos.js los ven aquí).
import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { agregadoPorArchivo, archivoProtegido, clavesEn, leerComando, reglasDeGitleaks } from './guardia.mjs';

const SCRIPT = join(import.meta.dirname, 'guardia.mjs');
const REGLAS = reglasDeGitleaks(readFileSync(join(import.meta.dirname, '..', '..', '.gitleaks.toml'), 'utf8'));
const CLAVE = ['sb', 'secret', 'Xq7Lp2Vn9Rt4Kw8Zc3Hy6Jb1'].join('_'); // gitleaks:allow (inventada)
const RUT = `${'98'}.${'765'}.${'432'}-1`;
const hayGitleaks = spawnSync('gitleaks', ['version']).status === 0;

describe('las reglas de .gitleaks.toml, en JS', () => {
  test('lee las seis reglas propias y suma jwt y clave-privada', () => {
    expect(REGLAS.map((r) => r.id)).toEqual(['supabase-clave-secreta', 'supabase-clave-publishable',
      'supabase-token-de-acceso', 'postgres-url-con-clave', 'secreto-propio-del-radar', 'jwt-sin-terminador', 'jwt',
      'clave-privada']);
  });

  test('ve una clave secreta, una URL de Postgres con contraseña y un secreto del Radar', () => {
    expect(clavesEn(`const k = '${CLAVE}';`, REGLAS)).toEqual(['supabase-clave-secreta']);
    expect(clavesEn(`DB=${'postgresql'}://respaldo:Zr8kQ2pLx9@db.example.com:5432/postgres`, REGLAS))
      .toEqual(['postgres-url-con-clave']);
    expect(clavesEn(`${'RESPALDO_CLAVE'}=k9Qz2Lr7Xw4Pt1Vb`, REGLAS)).toEqual(['secreto-propio-del-radar']);
  });

  test('respeta las excepciones de la config y gitleaks:allow', () => {
    expect(clavesEn(`${'postgresql'}://postgres:postgres@127.0.0.1:54322/postgres`, REGLAS)).toEqual([]);
    expect(clavesEn(`${'postgresql'}://postgres:[YOUR-PASSWORD]@db.x.supabase.co/postgres`, REGLAS)).toEqual([]);
    expect(clavesEn(`${'RESPALDO_CLAVE'}=\${{ secrets.RESPALDO_CLAVE }}`, REGLAS)).toEqual([]);
    expect(clavesEn(`const k = '${CLAVE}'; // gitleaks:allow`, REGLAS)).toEqual([]);
    expect(clavesEn('grant execute on function x() to service_role;', REGLAS)).toEqual([]);
  });
});

describe('leerComando', () => {
  test('commit, push, -a, -C y cd', () => {
    expect(leerComando('ls -la', '/r')).toBeNull();
    expect(leerComando('git status && git log', '/r')).toBeNull();
    expect(leerComando('git commit -m "x"', '/r')).toMatchObject({ dir: '/r', commit: true, todo: false, push: false });
    expect(leerComando('git commit -am "x"', '/r')).toMatchObject({ commit: true, todo: true });
    expect(leerComando('git commit --amend --no-edit', '/r')).toMatchObject({ todo: false });
    expect(leerComando('git -C /otro push origin HEAD:rama', '/r')).toMatchObject({ dir: '/otro', push: true });
    expect(leerComando('cd /w && git add . && git commit -F - && git push', '/r'))
      .toMatchObject({ dir: '/w', commit: true, push: true });
  });
});

test('agregadoPorArchivo junta solo las líneas agregadas de cada archivo', () => {
  const parche = ['diff --git a/a.js b/a.js', '--- a/a.js', '+++ b/a.js', '@@ -1 +1 @@', '-viejo', '+nuevo',
    'diff --git a/b.js b/b.js', '--- a/b.js', '+++ /dev/null', '-borrado'].join('\n');
  expect([...agregadoPorArchivo(parche)]).toEqual([['a.js', 'nuevo\n']]);
});

describe('archivoProtegido', () => {
  const nunca = () => false;
  test('.env y .env.* no; .env.example sí', () => {
    expect(archivoProtegido('/r/.env', nunca)).toMatch(/gestor de contraseñas/);
    expect(archivoProtegido('/r/.env.local', nunca)).toMatch(/\.env\.local/);
    expect(archivoProtegido('/r/.env.example', nunca)).toBeNull();
    expect(archivoProtegido('/r/src/env.js', nunca)).toBeNull();
  });
});

// ---------------------------------------------------------------- el hook entero, con git de verdad

let base, origen, clon, env;
const git = (cwd, ...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8', stdio: 'pipe' }).trim();
// sin gitleaks en el PATH: prueba las reglas en JS (con gitleaks, el caso de abajo)
const PATH_SIN_GITLEAKS = [dirname(process.execPath), '/usr/bin', '/bin'].join(':');
const hook = (entrada, extra = {}) => spawnSync(process.execPath, [SCRIPT], {
  input: JSON.stringify({ cwd: clon, ...entrada }), encoding: 'utf8', env: { ...env, PATH: PATH_SIN_GITLEAKS, ...extra },
});
const bash = (command) => hook({ tool_name: 'Bash', tool_input: { command } });
const escribir = (ruta, texto) => { mkdirSync(dirname(join(clon, ruta)), { recursive: true }); writeFileSync(join(clon, ruta), texto); };

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'guardia-'));
  const global = join(base, 'gitconfig');
  writeFileSync(global, '');
  env = {
    ...process.env, GIT_CONFIG_GLOBAL: global, GIT_CONFIG_NOSYSTEM: '1', RADAR_HOOK_SALTAR: '',
    GIT_AUTHOR_NAME: 'prueba', GIT_AUTHOR_EMAIL: 'prueba@example.com',
    GIT_COMMITTER_NAME: 'prueba', GIT_COMMITTER_EMAIL: 'prueba@example.com',
  };
  origen = join(base, 'origen.git');
  clon = join(base, 'clon');
  git(base, 'init', '-q', '--bare', '-b', 'main', origen);
  git(base, 'clone', '-q', origen, clon);
  git(clon, 'checkout', '-q', '-b', 'main');
  escribir('supabase/migrations/20260101000000_vieja.sql', 'select 1;\n');
  git(clon, 'add', '.');
  git(clon, 'commit', '-q', '-m', 'inicio');
  git(clon, 'push', '-q', 'origin', 'main');
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('Bash: git commit y git push', () => {
  test('un comando que no es commit ni push pasa sin mirar nada', () => {
    escribir('a.js', `const k = '${CLAVE}';\n`);
    git(clon, 'add', '.');
    expect(bash('git status').status).toBe(0);
  });

  test('commit con una clave en el staging: salida 2, dice archivo y regla, nunca el valor', () => {
    escribir('src/a.js', `export const k = '${CLAVE}';\n`);
    git(clon, 'add', '.');
    const r = bash('git commit -m "agrega a"');
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/src\/a\.js: 1 clave\(s\) supabase-clave-secreta/);
    expect(r.stderr).not.toContain(CLAVE);
  });

  test('commit con un RUT o un archivo de datos: salida 2', () => {
    escribir('pruebas/x.json', `{"rut": "${RUT}"}\n`);
    escribir('datos.json', '{}\n');
    git(clon, 'add', '.');
    const r = bash('git commit -m "x"');
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/pruebas\/x\.json: 1 patrón\(es\) de RUT/);
    expect(r.stderr).toMatch(/datos\.json: es un archivo de datos/);
    expect(r.stderr).not.toContain(RUT);
  });

  test('commit -a mira también lo modificado sin agregar', () => {
    escribir('src/b.js', 'hola\n');
    git(clon, 'add', '.');
    git(clon, 'commit', '-q', '-m', 'b');
    escribir('src/b.js', `hola ${CLAVE}\n`);
    expect(bash('git commit -m "b"').status).toBe(0);
    expect(bash('git commit -am "b"').status).toBe(2);
  });

  test('commit legítimo (código, un correo de ejemplo, la URL de la base local): pasa', () => {
    escribir('src/c.js', `// ${'postgresql'}://postgres:postgres@127.0.0.1:54322/postgres\nexport const correo = 'ana@example.com';\n`);
    git(clon, 'add', '.');
    const r = bash(`cd ${clon} && git commit -m "c" && git push origin HEAD:main`);
    expect(r.status).toBe(0);
    expect(r.stderr).toBe('');
  });

  test('push: revisa los commits que no están en origin; lo ya subido no vuelve a bloquear', () => {
    escribir('src/d.js', `export const k = '${CLAVE}';\n`);
    git(clon, 'add', '.');
    git(clon, 'commit', '-q', '-m', 'd');
    expect(bash('git push origin HEAD:main').status).toBe(2);
    git(clon, 'reset', '-q', '--hard', 'origin/main');
    escribir('src/e.js', 'export const e = 1;\n');
    git(clon, 'add', '.');
    git(clon, 'commit', '-q', '-m', 'e');
    expect(bash('git push origin HEAD:main').status).toBe(0);
  });

  test('RADAR_HOOK_SALTAR deja pasar y lo anota en .git/radar-hooks.log (sin el valor)', () => {
    escribir('src/f.js', `export const k = '${CLAVE}';\n`);
    git(clon, 'add', '.');
    const r = hook({ tool_name: 'Bash', tool_input: { command: 'git commit -m f' } }, { RADAR_HOOK_SALTAR: 'prueba' });
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).systemMessage).toMatch(/saltado/);
    const log = readFileSync(join(clon, '.git', 'radar-hooks.log'), 'utf8');
    expect(log).toMatch(/\tprueba\tsrc\/f\.js: 1 clave/);
    expect(log).not.toContain(CLAVE);
  });

  test.skipIf(!hayGitleaks)('con gitleaks instalado, lo usa una vez y nombra el archivo de la clave', () => {
    escribir('src/a-limpio.js', 'uno\ndos\ntres\n');
    escribir('src/g.js', `export const k = '${CLAVE}';\n`);
    git(clon, 'add', '.');
    const r = hook({ tool_name: 'Bash', tool_input: { command: 'git commit -m g' } }, { PATH: process.env.PATH });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/src\/g\.js: 1 clave\(s\) supabase-clave-secreta/);
    expect(r.stderr).not.toMatch(/a-limpio/);
  });
});

describe('Edit y Write', () => {
  const editar = (herramienta, ruta) => hook({ tool_name: herramienta, tool_input: { file_path: join(clon, ruta) } });

  test('.env y .env.local: salida 2; .env.example: pasa', () => {
    expect(editar('Write', '.env').status).toBe(2);
    expect(editar('Edit', '.env.local').status).toBe(2);
    expect(editar('Write', '.env.example').status).toBe(0);
  });

  test('una migración que ya está en origin no se edita; una nueva, sí', () => {
    const r = editar('Edit', 'supabase/migrations/20260101000000_vieja.sql');
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/ya está en origin/);
    expect(editar('Write', 'supabase/migrations/20260202000000_nueva.sql').status).toBe(0);
    escribir('supabase/migrations/20260202000000_nueva.sql', 'select 2;\n');
    git(clon, 'add', '.');
    git(clon, 'commit', '-q', '-m', 'nueva');
    expect(editar('Edit', 'supabase/migrations/20260202000000_nueva.sql').status).toBe(0);
  });

  test('el código de siempre pasa', () => {
    expect(editar('Edit', 'src/app/main.js').status).toBe(0);
  });
});
