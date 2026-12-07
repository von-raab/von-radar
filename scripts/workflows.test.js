// S69 · Los workflows de operación no mienten: si falta un secreto terminan en ROJO (no en verde con un aviso), el
// respaldo trae `auth` y se restaura con el mismo script que prueba la CI, y las actions van fijadas por SHA.
// Se leen como texto (sin dependencias); actionlint revisa la sintaxis aparte (ver docs/operacion.md).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const wf = (n) => readFileSync(new URL(`../.github/workflows/${n}`, import.meta.url), 'utf8');
const script = (n) => readFileSync(new URL(`./${n}`, import.meta.url), 'utf8');
// Solo las líneas que no son comentario.
const codigo = (t) => t.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

describe('sin secretos, en rojo', () => {
  for (const n of ['respaldo-semanal.yml', 'vigilancia-produccion.yml', 'supabase-sin-pausas.yml']) {
    test(`${n}: la falta de un secreto es ::error y exit 1, nunca un ::warning`, () => {
      const t = codigo(wf(n));
      expect(t).not.toMatch(/::warning[^\n]*Falta/);
      expect(t).toMatch(/::error title=[^\n]*Falta/);
      const bloque = t.slice(t.search(/::error title=[^\n]*Falta/));
      expect(bloque.split('\n').slice(0, 3).join('\n')).toMatch(/exit 1/);
    });

    test(`${n}: se sigue pudiendo correr a mano`, () => {
      expect(wf(n)).toMatch(/^\s+workflow_dispatch:/m);
    });
  }
});

describe('respaldo con auth y restauración probada', () => {
  test('el workflow usa el script de respaldo para volcar y verificar', () => {
    const t = codigo(wf('respaldo-semanal.yml'));
    expect(t).toMatch(/bash scripts\/respaldo\.sh volcar /);
    expect(t).toMatch(/bash scripts\/respaldo\.sh verificar /);
  });

  test('el volcado trae public, private y auth (sin storage)', () => {
    const t = codigo(script('respaldo.sh'));
    expect(t).toMatch(/--schema=public/);
    expect(t).toMatch(/--schema=private/);
    expect(t).toMatch(/--schema=auth/);
    expect(t).not.toMatch(/--schema=storage/);
  });

  test('respaldo-semanal.yml declara schema=auth (la evidencia de S69)', () => {
    expect(wf('respaldo-semanal.yml')).toMatch(/schema=auth/);
  });

  test('supabase.yml respalda, cifra, restaura en una base limpia y compara conteos con los mismos scripts', () => {
    const t = codigo(wf('supabase.yml'));
    expect(t).toMatch(/bash scripts\/respaldo\.sh volcar /);
    expect(t).toMatch(/bash scripts\/respaldo\.sh verificar /);
    expect(t).toMatch(/supabase db reset --no-seed/);
    expect(t).toMatch(/bash scripts\/restaurar-respaldo\.sh /);
    expect(t).toMatch(/bash scripts\/respaldo\.sh contar /);
  });
});

// Mejoras · respaldo con rol propio: SUPABASE_DB_URL deja de ser la URI de postgres (control total). El procedimiento
// lo corre el usuario; acá se cuida que el texto diga lo mismo que prueba supabase/tests/database/20_rol_respaldo.
describe('respaldo con rol propio', () => {
  const doc = (n) => readFileSync(new URL(`../docs/${n}`, import.meta.url), 'utf8');
  const pgtap = () => readFileSync(new URL('../supabase/tests/database/20_rol_respaldo.test.sql', import.meta.url), 'utf8');
  const seccion = (t, titulo) => {
    const i = t.indexOf(titulo);
    expect(i, `falta la sección "${titulo}"`).toBeGreaterThan(-1);
    const fin = t.slice(i + titulo.length).search(/\n#{2,3} /);
    return fin < 0 ? t.slice(i) : t.slice(i, i + titulo.length + fin);
  };
  const op = () => seccion(doc('operacion.md'), '### Un rol propio para el respaldo');

  test('operacion.md crea el rol con login y bypassrls, y le da pg_read_all_data y nada más', () => {
    const t = op();
    expect(t).toMatch(/create role respaldo with login bypassrls;/);
    expect(t).toMatch(/grant pg_read_all_data to respaldo;/);
    // ningún otro grant al rol, ni atributos de más
    expect(t.match(/grant [^\n;]* to respaldo\b/g)).toEqual(['grant pg_read_all_data to respaldo']);
    expect(t).not.toMatch(/create role respaldo[^\n]*(superuser|createrole|createdb|replication)/i);
    // la contraseña no se escribe en el SQL Editor (queda en su historial): se pone desde psql con \password
    expect(t).toMatch(/\\password respaldo/);
    expect(t).not.toMatch(/password\s+'/i);
  });

  test('el pgTAP prueba el mismo rol que documenta operacion.md', () => {
    expect(pgtap()).toMatch(/create role respaldo_prueba nologin bypassrls;/);
    expect(pgtap()).toMatch(/grant pg_read_all_data to respaldo_prueba;/);
  });

  test('operacion.md: el usuario del secreto pasa a respaldo.<ref>, restaurar sigue con postgres y la lectura no baja', () => {
    const t = op();
    expect(t).toMatch(/`respaldo\.<ref>`/);
    expect(t).toMatch(/`SUPABASE_DB_URL`/);
    expect(t).toMatch(/[Rr]estaurar sigue necesitando [^\n]*postgres/);
    expect(t).toMatch(/\*\*No reduce la exposición de lectura\*\*/);
  });

  test('operacion.md trae la checklist: respaldo en verde, auth.users: 1, delete y create table denegados', () => {
    const t = op();
    expect(t).toMatch(/- \[ \] [^\n]*Run workflow/);
    expect(t).toMatch(/auth\.users: 1/);
    expect(t).toMatch(/delete from public\.campanas/);
    expect(t).toMatch(/create table x \(\)/);
    expect(t).toMatch(/permission denied/);
  });

  test('el anexo B del runbook rota la clave de respaldo, no la de postgres, para el secreto del respaldo', () => {
    const b = seccion(doc('runbook.md'), '## Anexo B.');
    expect(b).toMatch(/\\password respaldo/);
    expect(b).toMatch(/`respaldo\.<ref>`/);
    expect(b).toMatch(/Un rol propio para el respaldo/);
  });

  test('el workflow del respaldo no cambia: sigue leyendo SUPABASE_DB_URL', () => {
    expect(codigo(wf('respaldo-semanal.yml'))).toMatch(/secrets\.SUPABASE_DB_URL/);
  });
});

describe('supabase-sin-pausas', () => {
  test('corre lunes y jueves (la pausa llega a los 7 días y GitHub atrasa o salta crons)', () => {
    expect(wf('supabase-sin-pausas.yml')).toMatch(/cron: '0 12 \* \* 1,4'/);
  });
});

// S75 · Con el CAPTCHA activo la vigía comprueba sin sesión y lo deja dicho, sin quedar en rojo.
describe('la vigía con CAPTCHA', () => {
  test('el recorrido recibe la URL y la clave pública (para comprobar la API sin sesión)', () => {
    const t = codigo(wf('vigilancia-produccion.yml'));
    const paso = t.slice(t.indexOf('Recorrer producción'), t.indexOf('npx playwright test -c pruebas/vigia/'));
    expect(paso).toMatch(/VITE_SUPABASE_URL: \$\{\{ vars\.VITE_SUPABASE_URL \}\}/);
    expect(paso).toMatch(/VITE_SUPABASE_PUBLISHABLE_KEY:/);
  });
  test('después del recorrido, la ::notice si el CAPTCHA está activo', () => {
    expect(codigo(wf('vigilancia-produccion.yml'))).toMatch(/node scripts\/vigia\.js aviso "\$RUNNER_TEMP\/vigia\.json"/);
  });
});

describe('errores_cliente desde la vigía', () => {
  test('la vigía cuenta los errores de las últimas 24 h y avisa', () => {
    const t = codigo(wf('vigilancia-produccion.yml'));
    expect(t).toMatch(/node scripts\/vigia\.js errores/);
  });
});

describe('actions fijadas', () => {
  for (const n of ['ci.yml', 'supabase.yml', 'respaldo-semanal.yml', 'vigilancia-produccion.yml', 'claves-historia.yml']) {
    test(`${n}: toda action va por SHA de 40 caracteres`, () => {
      const usos = [...codigo(wf(n)).matchAll(/uses:\s*([^\s#]+)/g)].map((m) => m[1]);
      expect(usos.length).toBeGreaterThan(0);
      for (const u of usos) expect(u).toMatch(/@[0-9a-f]{40}$/);
    });
  }

  test('supabase.yml toma la versión de Node de .nvmrc', () => {
    const t = codigo(wf('supabase.yml'));
    expect(t).not.toMatch(/node-version:\s*\d/);
    expect(t).toMatch(/node-version-file: \.nvmrc/);
  });
});

// S75 · El merge automático usa GITHUB_TOKEN y su push a main no dispara ci.yml ni supabase.yml: las pide él.
describe('CI en main después del merge automático', () => {
  test('ci.yml se puede pedir con workflow_dispatch', () => {
    expect(wf('ci.yml')).toMatch(/^\s+workflow_dispatch:/m);
  });

  test('después de mergear pide ci.yml y supabase.yml en main', () => {
    const t = codigo(wf('merge-automatico.yml'));
    const merge = t.search(/gh pr merge /);
    expect(merge).toBeGreaterThan(-1);
    for (const n of ['ci.yml', 'supabase.yml']) {
      const i = t.search(new RegExp(`gh workflow run ${n.replace('.', '\\.')} --ref main`));
      expect(i).toBeGreaterThan(merge);
    }
  });

  test('actions: write solo en el job de merge, no en todo el workflow', () => {
    const t = codigo(wf('merge-automatico.yml'));
    const [arriba, jobs] = t.split(/^jobs:/m);
    expect(arriba).not.toMatch(/actions:\s*write/);
    expect(jobs).toMatch(/^ {4}permissions:\n(?: {6}[\w-]+: \w+\n)*? {6}actions: write$/m);
  });
});

// S75 · Un PR que toca la base o la Edge Function solo entra con `migraciones-aplicadas` (runbook §9).
describe('PR con migraciones solo con migraciones-aplicadas', () => {
  const t = codigo(wf('merge-automatico.yml'));

  test('mira los archivos del PR en supabase/migrations/ y supabase/functions/', () => {
    expect(t).toMatch(/pulls\/\$pr\/files/);
    expect(t).toMatch(/supabase\/\(migrations\|functions\)\//);
  });

  test('sin la etiqueta no mergea y comenta una sola vez qué hacer', () => {
    const corte = t.search(/migraciones-aplicadas/);
    expect(corte).toBeGreaterThan(-1);
    expect(corte).toBeLessThan(t.search(/gh pr merge /));
    expect(t).toMatch(/gh pr comment "\$pr"/);
    expect(t).toMatch(/npx supabase db push/);
    // marca escondida: si ya está en un comentario, no vuelve a comentar
    expect(t).toMatch(/<!-- s75-migraciones-aplicadas -->/);
  });

  test('poner la etiqueta migraciones-aplicadas también dispara el merge', () => {
    expect(t).toMatch(/github\.event\.label\.name == 'migraciones-aplicadas'/);
  });
});

// S78 · Detector de claves: gitleaks en la CI, fijado por versión y SHA-256, sin artefactos ni reportes que salgan del
// runner (pueden traer la clave), con reglas propias para las claves de Supabase, las URLs de Postgres con contraseña
// y los secretos propios del Radar. El merge automático lo exige. Las claves de prueba se arman por partes: así este
// archivo no las contiene y gitleaks no lo marca.
describe('detector de claves (gitleaks)', () => {
  const t = codigo(wf('ci.yml'));
  // desde «actions sin minutos perdidos» el detector es la segunda mitad del job chequeos (después de chequeo-datos.js)
  const job = t.slice(t.search(/^ {2}chequeos:$/m), t.search(/^ {2}ci:$/m));
  // las líneas partidas con `\` se juntan: así cada llamada a gitleaks se lee entera
  const llamadas = [...job.replace(/\\\n\s*/g, ' ').matchAll(/gitleaks" (dir|git) [^\n]*/g)].map((m) => m[0]);

  test('ci.yml tiene el job chequeos con la instalación de gitleaks', () => {
    expect(t).toMatch(/^ {2}chequeos:$/m);
    expect(job).toMatch(/Instalar gitleaks/);
  });

  test('baja gitleaks fijado por versión y lo verifica con su SHA-256 antes de correrlo', () => {
    expect(job).toMatch(/GITLEAKS_VERSION: \d+\.\d+\.\d+/);
    expect(job).toMatch(/GITLEAKS_SHA256: [0-9a-f]{64}/);
    expect(job).toMatch(/sha256sum -c/);
    expect(job.search(/sha256sum -c/)).toBeLessThan(job.search(/gitleaks" (git|dir) /));
  });

  test('las dos llamadas usan la configuración del repo, tapan la clave y dicen regla, archivo y línea (-v)', () => {
    expect(llamadas.map((l) => l.split(' ')[1])).toEqual(['dir', 'git']);
    for (const l of llamadas) {
      expect(l).toMatch(/--config \.gitleaks\.toml/);
      expect(l).toMatch(/--redact/);
      expect(l).toMatch(/ (-v|--verbose)( |$)/);
    }
  });

  test('no sube artefactos ni comenta el PR; el único reporte es el JSON tapado, en el runner', () => {
    expect(job).not.toMatch(/upload-artifact|GITHUB_STEP_SUMMARY|gh pr comment|gitleaks-action/);
    const reportes = llamadas.flatMap((l) => [...l.matchAll(/ (?:-r|--report-path) "?([^\s"]+)/g)].map((m) => m[1]));
    expect(reportes).toEqual(['$RUNNER_TEMP/secretos-commits.json']);
    expect(llamadas[1]).toMatch(/--redact/);
    expect(llamadas[1]).toMatch(/-r "\$RUNNER_TEMP\/secretos-commits\.json"/);
  });

  test('revisa el árbol y, en un PR, cada commit del PR (historia completa en el checkout)', () => {
    expect(job).toMatch(/fetch-depth: 0/);
    expect(job).toMatch(/gitleaks" dir /);
    expect(job).toMatch(/gitleaks" git [^\n]*--log-opts/);
  });

  test('si el rango de commits no se resuelve, falla con ::error antes de llamar a gitleaks (no pasa en verde con 0 commits)', () => {
    const comprobacion = job.search(/git rev-list --count "\$rango"/);
    expect(comprobacion).toBeGreaterThan(-1);
    expect(comprobacion).toBeLessThan(job.search(/gitleaks" git /));
    const bloque = job.slice(comprobacion, job.search(/gitleaks" git /));
    expect(bloque).toMatch(/::error[^\n]*rango/);
    expect(bloque).toMatch(/exit 1/);
  });

  test('un hallazgo en un commit cuya línea sigue igual en el árbol final, ya con gitleaks:allow, no pone el job en rojo', () => {
    // la línea sale del commit (nunca se imprime) y se busca tal cual en el archivo del árbol final
    expect(job).toMatch(/git show "\$commit:\$archivo"/);
    expect(job).toMatch(/grep -F -- "\$linea" "\$archivo"[^\n]*grep -q 'gitleaks:allow'/);
    // cualquier otro hallazgo en los commits es ::error y el paso termina en rojo
    expect(job).toMatch(/::error title=Clave en un commit::/);
    expect(job).toMatch(/test "\$pendientes" -eq 0/);
    // el código de salida de gitleaks no decide: decide la lista filtrada
    expect(llamadas[1]).toMatch(/--exit-code 0/);
    expect(llamadas[0]).not.toMatch(/--exit-code/);
  });

  test('el merge automático exige el check chequeos (que trae el detector)', () => {
    expect(codigo(wf('merge-automatico.yml'))).toMatch(/\["ci", "chequeos"\]/);
  });

  test('el merge automático nombra el check exigido que falta (una CI de antes de S78 no lo tiene: hace falta un push)', () => {
    const m = codigo(wf('merge-automatico.yml'));
    expect(m).toMatch(/faltan checks exigidos[^\n]*\$faltan/);
    expect(m).toMatch(/push nuevo/);
  });
});

// Mejoras · El escaneo completo de la historia (`gitleaks git . --config .gitleaks.toml`) parte de 0: los únicos
// hallazgos viejos son claves inventadas de tests, ya revisadas, y se ignoran por su huella exacta (commit completo,
// archivo, regla y línea). Nada de regex ni de rutas sueltas: un hallazgo nuevo, aunque sea en el mismo archivo o con
// el mismo formato, sigue saliendo.
describe('.gitleaksignore: solo las huellas exactas de las claves de prueba ya revisadas', () => {
  const lineas = () => {
    let texto = '';
    try {
      texto = readFileSync(new URL('../.gitleaksignore', import.meta.url), 'utf8');
    } catch {
      // sin archivo: el escaneo completo arranca con 5 falsos positivos
    }
    return texto.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  };

  test('trae exactamente las cinco huellas revisadas (dos claves sb_secret_ de prueba, dos genéricas y el token de errores.test.js)', () => {
    const sinCommit = lineas().map((l) => `${l.slice(0, 7)}:${l.slice(41)}`).sort();
    expect(sinCommit).toEqual([
      '71112ca:importador/entorno.test.js:generic-api-key:11',
      '71112ca:importador/importar.test.js:generic-api-key:11',
      'a6e0502:src/calculo/errores.test.js:generic-api-key:51',
      'db293ba:importador/entorno.test.js:supabase-clave-secreta:11',
      'db293ba:importador/importar.test.js:supabase-clave-secreta:11',
    ]);
  });

  test('cada huella es de un commit (SHA completo), de un archivo de test, con regla y línea: no tapa nada más', () => {
    const huellas = lineas();
    expect(huellas.length).toBeGreaterThan(0);
    for (const l of huellas) expect(l).toMatch(/^[0-9a-f]{40}:[\w./-]+\.test\.js:[a-z-]+:\d+$/);
  });
});

// Mejoras · Actions sin minutos perdidos. GitHub cobra cada job redondeado al minuto, y un job que no pasa su `if`
// no arranca runner ni se cobra. El merge automático filtraba adentro del script (1 min por evento sin nada que
// hacer); datos-personales y secretos eran dos jobs de ~10 s (1 min cada uno); Dependabot abría PR sueltos cada semana.
describe('Actions sin minutos perdidos', () => {
  const merge = codigo(wf('merge-automatico.yml'));
  // El `if:` del job, plegado (>-) en una sola expresión. Se evalúa con un contexto `github` de prueba: las rutas
  // github.… que no existen valen null, como en GitHub; los literales van entre comillas simples, como en JS.
  const expresion = merge.match(/^ {4}if: >-\n((?: {6}[^\n]*\n)+)/m)?.[1].replace(/\s+/g, ' ').trim();
  const corre = (github) => {
    const leer = (ruta) => ruta.replace(/^github/, '').match(/[\w-]+/g)
      .reduce((v, k) => (v == null ? null : (v[k] ?? null)), github);
    const js = expresion.replace(/github(?:\.[A-Za-z_][\w-]*|\[\d+\])+/g, (r) => `leer(${JSON.stringify(r)})`);
    return Boolean(new Function('leer', `return (${js});`)(leer));
  };
  const wr = (cambios = {}) => ({ event_name: 'workflow_run', event: { workflow_run: {
    conclusion: 'success', head_branch: 's99-algo', event: 'pull_request', head_sha: 'abc', ...cambios } } });
  const cs = (cambios = {}) => ({ event_name: 'check_suite', event: { check_suite: {
    conclusion: 'success', head_branch: 's99-algo', pull_requests: [{ number: 7 }], app: { slug: 'vercel' },
    head_sha: 'abc', ...cambios } } });
  const etiqueta = (name) => ({ event_name: 'pull_request', event: { action: 'labeled', label: { name } } });

  test('el job tiene un if plegado que el test puede leer', () => {
    expect(expresion).toBeTruthy();
  });

  test('mantiene los tres disparadores: workflow_run (CI y supabase), check_suite y la etiqueta', () => {
    const on = merge.slice(merge.search(/^on:$/m), merge.search(/^permissions:/m));
    expect(on).toMatch(/workflow_run:\n\s+workflows: \[CI, supabase\]\n\s+types: \[completed\]/);
    expect(on).toMatch(/check_suite:\n\s+types: \[completed\]/);
    expect(on).toMatch(/pull_request:\n\s+types: \[labeled\]/);
  });

  test('workflow_run: corre con CI o supabase en verde en la rama de un PR, por pull_request o por push', () => {
    expect(corre(wr())).toBe(true);
    // supabase.yml se dispara con push en las ramas de los PR: si solo aceptara pull_request, un PR que toca la base
    // y cuyo supabase termina después de la CI no se mergearía nunca
    expect(corre(wr({ event: 'push' }))).toBe(true);
  });

  test('workflow_run: no arranca con la corrida en rojo, cancelada, en main o pedida a mano', () => {
    expect(corre(wr({ conclusion: 'failure' }))).toBe(false);
    expect(corre(wr({ conclusion: 'cancelled' }))).toBe(false);
    expect(corre(wr({ head_branch: 'main', event: 'push' }))).toBe(false);
    expect(corre(wr({ event: 'workflow_dispatch' }))).toBe(false);
  });

  test('check_suite: corre con un suite en verde de un PR (Vercel puede terminar después de la CI)', () => {
    expect(corre(cs())).toBe(true);
  });

  test('check_suite: no arranca sin PR, de Dependabot, en rojo ni en main', () => {
    expect(corre(cs({ pull_requests: [] }))).toBe(false);
    expect(corre(cs({ app: { slug: 'dependabot' } }))).toBe(false);
    expect(corre(cs({ conclusion: 'failure' }))).toBe(false);
    expect(corre(cs({ head_branch: 'main' }))).toBe(false);
  });

  test('pull_request: solo las etiquetas automerge y migraciones-aplicadas', () => {
    expect(corre(etiqueta('automerge'))).toBe(true);
    expect(corre(etiqueta('migraciones-aplicadas'))).toBe(true);
    expect(corre(etiqueta('documentación'))).toBe(false);
  });

  test('la lista de checks exigidos es ["ci", "chequeos"] en sus dos apariciones (checks en verde y "faltan")', () => {
    expect(merge.match(/\["ci", "chequeos"\]/g)).toHaveLength(2);
    expect(merge).not.toMatch(/datos-personales|"secretos"/);
  });

  test('ci.yml: un solo job chequeos con chequeo-datos.js y después gitleaks; ya no hay datos-personales ni secretos', () => {
    const ci = codigo(wf('ci.yml'));
    expect(ci).not.toMatch(/^ {2}datos-personales:$/m);
    expect(ci).not.toMatch(/^ {2}secretos:$/m);
    const job = ci.slice(ci.search(/^ {2}chequeos:$/m), ci.search(/^ {2}ci:$/m));
    expect(job).toMatch(/fetch-depth: 0/);
    expect(job).toMatch(/persist-credentials: false/);
    expect(job).toMatch(/node-version-file: \.nvmrc/);
    const datos = job.search(/node scripts\/chequeo-datos\.js/);
    expect(datos).toBeGreaterThan(-1);
    expect(datos).toBeLessThan(job.search(/Instalar gitleaks/));
    expect(job.search(/Instalar gitleaks/)).toBeLessThan(job.search(/Buscar claves/));
  });
});

describe('Dependabot una vez al mes y agrupado', () => {
  const t = codigo(readFileSync(new URL('../.github/dependabot.yml', import.meta.url), 'utf8'));
  const bloque = (eco) => {
    const i = t.search(new RegExp(`- package-ecosystem: ${eco}$`, 'm'));
    const resto = t.slice(i + 1);
    const fin = resto.search(/^ {2}- package-ecosystem:/m);
    return fin === -1 ? t.slice(i) : t.slice(i, i + 1 + fin);
  };

  test('npm: mensual, menores y parches de todo (producción y desarrollo) en un grupo; las mayores, aparte', () => {
    const npm = bloque('npm');
    expect(npm).toMatch(/interval: monthly/);
    expect(npm).not.toMatch(/desarrollo:/);
    expect(npm).toMatch(/menores:\n\s+patterns: \['\*'\]\n\s+update-types: \[minor, patch\]/);
    expect(npm).toMatch(/cooldown:\n\s+default-days: 7/);
    expect(npm).toMatch(/open-pull-requests-limit: 5/);
  });

  test('github-actions: mensual y todo en un grupo', () => {
    const acciones = bloque('github-actions');
    expect(acciones).toMatch(/interval: monthly/);
    expect(acciones).toMatch(/acciones:\n\s+patterns: \['\*'\]/);
    expect(acciones).toMatch(/cooldown:\n\s+default-days: 7/);
  });
});

// Los jobs de un workflow con el nombre que GitHub le da a su check (`name:` del job o, si no tiene, su id) y sus pasos.
const jobsDe = (texto) => {
  const t = codigo(texto);
  const cuerpo = t.slice(t.search(/^jobs:$/m));
  return cuerpo.split(/^ {2}(?=[\w-]+:$)/m).slice(1).map((b) => {
    const id = b.match(/^([\w-]+):/)[1];
    const clave = (p, k) => p.match(new RegExp(`^(?: {8})?${k}: (.+)$`, 'm'))?.[1];
    const pasos = b.slice(b.search(/^ {4}steps:$/m)).split(/^ {6}- /m).slice(1)
      .map((p) => ({ nombre: clave(p, 'name') ?? '', id: clave(p, 'id'), si: clave(p, 'if'), texto: p }));
    return { id, check: b.match(/^ {4}name: (.+)$/m)?.[1] ?? id, texto: b, pasos };
  });
};

// Mejoras · supabase.yml levantaba tres Supabase por corrida (un job para la base, otro para el importador y otro
// para el respaldo, ~90 s de `supabase start` cada uno) y repetía las migraciones con `db reset` justo después de
// start: 10 min facturables por corrida. Ahora es un job con un solo start y tres fases; un fallo en una fase no
// esconde el resultado de las otras, y dentro de cada fase el primer error corta el resto, como antes.
describe('supabase.yml: un solo Supabase por corrida', () => {
  const merge = codigo(wf('merge-automatico.yml'));
  const supa = jobsDe(wf('supabase.yml'));
  const [job] = supa;
  const pasos = job.pasos;
  const indice = (re) => pasos.findIndex((p) => re.test(p.nombre));
  const fase = (letra) => {
    const desde = indice(new RegExp(`^Fase ${letra} · `));
    const hasta = pasos.findIndex((p, i) => i > desde && /^(Fase [A-Z] · |Logs |Apagar Supabase)/.test(p.nombre));
    return pasos.slice(desde, hasta);
  };

  test('cada check que exige el merge automático existe como check de un job (renombrar sin avisar lo apagaría)', () => {
    const listas = [...merge.matchAll(/\((\[[^\]]+\])\s*\|\s*all\(/g)].map((m) => JSON.parse(m[1]));
    expect(listas).toHaveLength(2);
    const [obligatorios, siCorren] = listas;
    const checksCi = jobsDe(wf('ci.yml')).map((j) => j.check);
    for (const n of obligatorios) expect(checksCi).toContain(n);
    const checksSupabase = supa.map((j) => j.check);
    for (const n of siCorren) expect(checksSupabase).toContain(n);
  });

  test('el merge automático exige solo "Migraciones, seed y RLS" de supabase.yml (ya no hay job del importador)', () => {
    expect(merge).toMatch(/\(\["Migraciones, seed y RLS"\]\s*\|\s*all\(/);
    expect(merge).not.toMatch(/Importador \(fixture sintético\)/);
  });

  test('un solo job, en ubuntu-24.04, con 40 minutos de tope y un solo supabase start', () => {
    expect(supa).toHaveLength(1);
    expect(job.check).toBe('Migraciones, seed y RLS');
    expect(job.texto).toMatch(/^ {4}runs-on: ubuntu-24\.04$/m);
    expect(job.texto).toMatch(/^ {4}timeout-minutes: 40$/m);
    expect(job.texto.match(/npx supabase start /g)).toHaveLength(1);
  });

  test('el cliente de Postgres 17 (lo usa el respaldo) se instala antes de start', () => {
    const cliente = indice(/cliente de Postgres 17/);
    const start = pasos.findIndex((p) => /npx supabase start /.test(p.texto));
    expect(cliente).toBeGreaterThan(-1);
    expect(cliente).toBeLessThan(start);
    expect(pasos[start].id).toBe('arrancar');
  });

  test('las tres fases van en orden: A (base y RLS), B (importador), C (respaldo)', () => {
    const [a, b, c] = ['A', 'B', 'C'].map((l) => indice(new RegExp(`^Fase ${l} · `)));
    expect(a).toBeGreaterThan(-1);
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
  });

  test('fase A: sin db reset (start ya aplica migraciones y seed), pero comprueba que el seed está antes de pgTAP', () => {
    const a = fase('A');
    expect(a.map((p) => p.texto).join('\n')).not.toMatch(/supabase db reset/);
    const seed = a.findIndex((p) => /auth\.users/.test(p.texto));
    const pgtap = a.findIndex((p) => /npx supabase test db/.test(p.texto));
    expect(seed).toBeGreaterThan(-1);
    expect(seed).toBeLessThan(pgtap);
    expect(a[seed].texto).toMatch(/::error/);
    for (const re of [/db advisors --local --type security/, /node scripts\/supabase-acceso-api\.mjs/]) {
      expect(a.some((p) => re.test(p.texto))).toBe(true);
    }
  });

  test('fase B empieza con db reset --no-seed y termina con las fotos de Lefty', () => {
    const b = fase('B');
    const primerComando = b.find((p) => /npx supabase /.test(p.texto));
    expect(primerComando.texto).toMatch(/npx supabase db reset --no-seed/);
    expect(b.at(-1).texto).toMatch(/node importador\/prueba-ci-fotos\.mjs/);
    for (const re of [/prueba-ci\.mjs contar vacio/, /prueba-ci\.mjs barreras/, /prueba-ci\.mjs equipo/, /prueba-ci\.mjs cruce/]) {
      expect(b.some((p) => re.test(p.texto))).toBe(true);
    }
  });

  test('fase C empieza con db reset (con el seed) y el fixture, y restaura en una base limpia', () => {
    const c = fase('C');
    const primerComando = c.find((p) => /npx supabase /.test(p.texto));
    expect(primerComando.texto).toMatch(/npx supabase db reset\n/);
    expect(primerComando.texto).toMatch(/importador\/fixtures\/generar\.js/);
    expect(c.some((p) => /bash scripts\/restaurar-respaldo\.sh /.test(p.texto))).toBe(true);
    expect(c.some((p) => /diff "\$RUNNER_TEMP\/antes\.txt" "\$RUNNER_TEMP\/despues\.txt"/.test(p.texto))).toBe(true);
  });

  for (const letra of ['B', 'C']) {
    test(`fase ${letra}: corre aunque falle otra fase, y dentro de ella el primer error corta el resto`, () => {
      const f = fase(letra);
      expect(f.length).toBeGreaterThan(3);
      expect(f[0].si).toBe("${{ !cancelled() && steps.arrancar.outcome == 'success' }}");
      for (let i = 1; i < f.length; i++) {
        expect(f[i - 1].id, `paso sin id: ${f[i - 1].nombre}`).toBeTruthy();
        expect(f[i].si, f[i].nombre).toBe(`\${{ !cancelled() && steps.${f[i - 1].id}.outcome == 'success' }}`);
      }
    });
  }

  test('cada paso de una fase dice su letra en el nombre (el log dice qué falló)', () => {
    for (const letra of ['A', 'B', 'C']) {
      for (const p of fase(letra).slice(1)) expect(p.nombre).toMatch(new RegExp(`^${letra} · `));
    }
  });

  test('al final, los logs si algo falló y apagar Supabase siempre', () => {
    const logs = indice(/^Logs /);
    expect(pasos[logs].si).toBe('failure()');
    for (const c of ['supabase_auth_von-radar', 'supabase_rest_von-radar', 'supabase_db_von-radar']) {
      expect(pasos[logs].texto).toContain(c);
    }
    expect(pasos.at(-1).nombre).toBe('Apagar Supabase');
    expect(pasos.at(-1).si).toBe('always()');
    expect(logs).toBeGreaterThan(indice(/^Fase C · /));
  });
});

// Entropía de Shannon en bits por carácter, como la calcula gitleaks para `entropy`.
const entropia = (s) => {
  const n = {};
  for (const c of s) n[c] = (n[c] || 0) + 1;
  return -Object.values(n).reduce((h, k) => h + (k / s.length) * Math.log2(k / s.length), 0);
};

describe('reglas propias de .gitleaks.toml', () => {
  const toml = readFileSync(new URL('../.gitleaks.toml', import.meta.url), 'utf8');
  // gitleaks usa RE2 (Go); estas reglas usan solo lo que JS entiende igual. Se lee cada [[rules]] con su regex, su
  // entropía mínima y sus [[rules.allowlists]] (por match o por secret), y los [[allowlists]] globales con targetRules.
  const campo = (b, k) => b.match(new RegExp(`^${k} = (.+)$`, 'm'))?.[1];
  const lista = (b) => [...b.matchAll(/^\s*'''(.+?)''',?$/gm)].map(([, re]) => new RegExp(re));
  const permitidos = (b) => b.split(/^\[\[(?:rules\.)?allowlists\]\]$/m).slice(1).map((a) => ({
    objetivo: campo(a, 'regexTarget')?.replace(/"/g, '') ?? 'match',
    reglas: campo(a, 'targetRules') ? JSON.parse(campo(a, 'targetRules')) : null,
    regexes: lista(a),
  }));
  const reglas = {};
  const globales = [];
  for (const b of toml.split(/^(?=\[\[(?:rules|allowlists)\]\]$)/m)) {
    if (b.startsWith('[[rules]]')) {
      const [propio] = b.split(/^\[\[rules\.allowlists\]\]$/m);
      reglas[JSON.parse(campo(propio, 'id'))] = {
        regex: new RegExp(propio.match(/^regex = '''(.+?)'''$/m)[1]),
        entropia: Number(campo(propio, 'entropy') ?? 0),
        permitidos: permitidos(b),
      };
    } else if (b.startsWith('[[allowlists]]')) globales.push(...permitidos(b));
  }
  const detecta = (id, s) => {
    const r = reglas[id];
    const m = r.regex.exec(s);
    if (!m) return false;
    const secret = m.slice(1).find((g) => g !== undefined) ?? m[0];
    if (entropia(secret) < r.entropia) return false;
    const objetivos = { match: m[0], secret, line: s };
    return ![...r.permitidos, ...globales.filter((g) => g.reglas?.includes(id))]
      .some((p) => p.regexes.some((re) => re.test(objetivos[p.objetivo])));
  };
  const azar = 'Q7vXk2LmP9sTn4WbR8yZc1Hd5Fg3Jq6W';
  const hex = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
  const ids = ['supabase-clave-secreta', 'supabase-clave-publishable', 'postgres-url-con-clave',
    'supabase-token-de-acceso', 'secreto-propio-del-radar', 'jwt-sin-terminador'];

  test('extiende las reglas por defecto de gitleaks y define las seis reglas propias', () => {
    expect(toml).toMatch(/\[extend\]\s*\nuseDefault = true/);
    expect(Object.keys(reglas).sort()).toEqual([...ids].sort());
  });

  test('detecta una clave secreta y una publishable de Supabase con el formato real', () => {
    expect(detecta('supabase-clave-secreta', `KEY=${'sb_' + 'secret_'}${azar}`)).toBe(true);
    expect(detecta('supabase-clave-publishable', `KEY=${'sb_' + 'publishable_'}${azar}`)).toBe(true);
  });

  test('no marca las claves cortas de los tests ni los ejemplos tapados', () => {
    for (const s of ['sb_secret_FALSA_01', 'sb_publishable_ABC123', 'sb_publishable_clave_de_prueba', 'sb_secret_***']) { // gitleaks:allow
      expect(detecta('supabase-clave-secreta', s) || detecta('supabase-clave-publishable', s)).toBe(false);
    }
  });

  test('detecta el token de acceso a la cuenta de Supabase (sbp_) como lo enseña la doc del login', () => {
    expect(detecta('supabase-token-de-acceso', `npx supabase login --token ${'sbp' + '_'}${hex}`)).toBe(true);
    expect(detecta('supabase-token-de-acceso', `export SUPABASE_ACCESS_TOKEN='${'sbp' + '_'}${hex}'`)).toBe(true);
    expect(detecta('supabase-token-de-acceso', "export SUPABASE_ACCESS_TOKEN='sbp_…'")).toBe(false);
  });

  test('detecta una URL de Postgres con contraseña', () => {
    const url = `${'postgres'}ql://postgres.abcdefghijkl:${azar}@aws-0-sa-east-1.pooler.supabase.com:5432/postgres`;
    expect(detecta('postgres-url-con-clave', url)).toBe(true);
    expect(detecta('postgres-url-con-clave', url.replace('postgresql', 'postgres'))).toBe(true);
    // la plantilla [YOUR-PASSWORD] rellenada sin quitar los corchetes, y una contraseña real que empieza con $
    expect(detecta('postgres-url-con-clave', url.replace(azar, `[${azar}]`))).toBe(true);
    expect(detecta('postgres-url-con-clave', url.replace(azar, `$${azar}`))).toBe(true);
  });

  test('no marca el ejemplo de la doc ni la base local de Supabase', () => {
    for (const s of [
      'postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-0-<región>.pooler.supabase.com:5432/postgres',
      'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
      'postgres://usuario:$CLAVE@localhost/db',
      'postgres://usuario:${DB_CLAVE}@localhost/db',
      'postgresql://postgres.ref:<clave>@host/postgres',
      'postgresql://postgres.ref:***@host/postgres',
    ]) expect(detecta('postgres-url-con-clave', s), s).toBe(false);
  });

  test('detecta RESPALDO_CLAVE, VIGIA_CLAVE y VERCEL_BYPASS escritos como en un .env, un export o una cabecera', () => {
    for (const s of [
      `RESPALDO_CLAVE=${azar.slice(0, 24)}`,
      `export RESPALDO_CLAVE='${'seis palabras al azar como frase'}'`,
      `VIGIA_CLAVE=${azar.slice(0, 16)}`,
      `VERCEL_BYPASS=${azar}`,
      `          VERCEL_BYPASS: "${azar}"`,
      `x-vercel-protection-bypass: ${azar}`,
      `headers: { 'x-vercel-protection-bypass': '${azar}' }`,
    ]) expect(detecta('secreto-propio-del-radar', s), s).toBe(true);
  });

  test('no marca cómo aparecen esos nombres hoy en workflows, scripts, tests y docs', () => {
    for (const s of [
      '          RESPALDO_CLAVE: ${{ secrets.RESPALDO_CLAVE }}',
      '          VERCEL_BYPASS: ${{ secrets.VERCEL_BYPASS }}',
      "   export RESPALDO_CLAVE='…'          # la frase; mejor pegarla con read -s RESPALDO_CLAVE",
      'RESPALDO_CLAVE=… bash scripts/respaldo.sh verificar <archivo>',
      '[ -n "${RESPALDO_CLAVE:-}" ] || faltan="$faltan RESPALDO_CLAVE"',
      'if [ -z "${VERCEL_BYPASS:-}" ]; then',
      'echo "::notice::Sin VERCEL_BYPASS: sirve solo si producción ya no está detrás de la protección de Vercel."',
      '{ echo "DB_URL=$base"; echo "RESPALDO_CLAVE=$clave"; }',
      'if RESPALDO_CLAVE=otra-frase bash scripts/respaldo.sh verificar "$RUNNER_TEMP/respaldo/radar-prueba.dump.gpg"; then',
      "        'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'true' } });",
      'RADAR_PROD_URL=… VIGIA_USUARIO=… VIGIA_CLAVE=… VERCEL_BYPASS=… npx playwright test -c',
      '- [ ] `RESPALDO_CLAVE`: una frase larga que inventes tú (por ejemplo 6 palabras al azar).',
      'for n in RADAR_PROD_URL VIGIA_USUARIO VIGIA_CLAVE VITE_SUPABASE_URL; do',
    ]) expect(detecta('secreto-propio-del-radar', s), s).toBe(false);
  });

  test('detecta un JWT (clave legacy de Supabase) dentro de una URL, donde la regla jwt por defecto no llega', () => {
    const jwt = `${'ey' + 'J'}hbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${'ey' + 'J'}pc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJzZXJ2aWNlX3JvbGUifQ.${azar}ab`;
    for (const s of [
      `https://abcdefghijkl.supabase.co/rest/v1/personas?apikey=${jwt}&select=*`,
      `wss://abcdefghijkl.supabase.co/realtime/v1/websocket?apikey=${jwt}&vsn=1.0.0`,
      `la clave es ${jwt}.`,
    ]) expect(detecta('jwt-sin-terminador', s), s).toBe(true);
  });

  test('deja a la regla jwt por defecto los casos que ya cubre y no marca el JWT falso corto de vigia.test.js', () => {
    const jwt = `${'ey' + 'J'}hbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${'ey' + 'J'}pc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJzZXJ2aWNlX3JvbGUifQ.${azar}ab`;
    expect(detecta('jwt-sin-terminador', `Authorization: Bearer ${jwt}`)).toBe(false);
    expect(detecta('jwt-sin-terminador', `const clave = '${jwt}';`)).toBe(false);
    expect(detecta('jwt-sin-terminador', `${'ey' + 'J'}hbGciOiJIUzI1NiJ9.${'ey' + 'J'}zdWIiOiJ4In0.firma sb_publishable_abcDEF123`)).toBe(false);
  });
});

// 2026-11-18 · Puente de pruebas chequeado: los nombres que los E2E usan por enRadar se revisan contra el build de test
// (scripts/puente-libres.mjs) antes de gastar minutos en instalar Chromium, levantar Supabase y correr Playwright.
describe('puente de pruebas chequeado en ci.yml', () => {
  const t = codigo(wf('ci.yml'));
  const job = t.slice(t.search(/^ {2}ci:$/m));
  const chequeo = job.indexOf('node scripts/puente-libres.mjs');

  test('el job ci corre scripts/puente-libres.mjs después de los tests unitarios', () => {
    expect(chequeo).toBeGreaterThan(job.indexOf('npx vitest run'));
  });
  test('justo después de armar el build de test, en el mismo paso', () => {
    expect(job.slice(job.lastIndexOf('run:', chequeo), chequeo)).toMatch(/npm run build:test && $/);
  });
  test('antes de instalar Chromium, de levantar Supabase y de Playwright', () => {
    for (const despues of ['npx playwright install', 'npx supabase start', 'npx playwright test']) {
      expect(job.indexOf(despues), despues).toBeGreaterThan(chequeo);
    }
  });
  test('el build de test para Playwright se sigue armando después, con la URL del Supabase local', () => {
    expect(job.indexOf('npm run build && npm run build:test')).toBeGreaterThan(job.indexOf('VITE_SUPABASE_URL='));
  });
});

// PT-2 (S116): la CI revisa que src/datos/tipos-de-la-base.js esté al día con las migraciones, contra el Postgres de
// `supabase start` (la base de Homebrew no está en el runner). Antes el test se saltaba y una migración sin los tipos
// rehechos pasaba la CI.
describe('tipos de la base revisados en ci.yml', () => {
  const t = codigo(wf('ci.yml'));
  const job = t.slice(t.search(/^ {2}ci:$/m));
  const paso = job.indexOf('node scripts/tipos-de-la-base.mjs --revisar --url');

  test('el job ci corre tipos-de-la-base.mjs con --revisar y --url', () => {
    expect(paso).toBeGreaterThan(0);
  });
  test('después de levantar Supabase (con las migraciones aplicadas) y antes de los E2E', () => {
    expect(paso).toBeGreaterThan(job.indexOf('npx supabase start'));
    expect(paso).toBeLessThan(job.indexOf('npx playwright test'));
  });
  test('la URL sale de DB_URL de supabase status, sin imprimirla, y el paso falla si no la encuentra', () => {
    const run = job.slice(job.lastIndexOf('run: |', paso), paso);
    expect(run).toMatch(/npx supabase status -o env/);
    expect(run).toMatch(/\^DB_URL=/);
    expect(run).toMatch(/set -euo pipefail/);
    expect(run).toMatch(/test -n "\$url"/);
    expect(run).not.toMatch(/echo[^\n]*\$url/);
  });
});

// Seguridad (docs/PRD-seguridad.md): la CI es la capa remota de lo que el hook (scripts/hooks/guardia.mjs) revisa en
// local. S-CI-1: npm audit de producción en `chequeos`. S-CI-2: gitleaks sobre toda la historia, cada semana y a mano.
describe('seguridad: dependencias y claves en toda la historia', () => {
  const ci = codigo(wf('ci.yml'));
  const chequeos = ci.slice(ci.search(/^ {2}chequeos:$/m), ci.search(/^ {2}ci:$/m));
  const historia = codigo(wf('claves-historia.yml'));
  const version = (t) => [/GITLEAKS_VERSION: (\S+)/.exec(t)?.[1], /GITLEAKS_SHA256: (\S+)/.exec(t)?.[1]];

  test('chequeos corre npm audit de producción (altas y críticas) después de buscar claves', () => {
    expect(chequeos).toMatch(/run: npm audit --omit=dev --audit-level=high$/m);
    expect(chequeos.search(/Buscar claves/)).toBeLessThan(chequeos.search(/npm audit/));
  });

  test('claves-historia.yml: cada semana y a mano, solo lectura, con la historia completa y sin credenciales', () => {
    expect(historia).toMatch(/schedule:\n\s+- cron: '[^']+'/);
    expect(historia).toMatch(/^\s+workflow_dispatch:/m);
    expect(historia).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(historia).toMatch(/fetch-depth: 0/);
    expect(historia).toMatch(/persist-credentials: false/);
  });

  test('el mismo gitleaks que ci.yml, verificado antes de correr, sobre todas las ramas y sin reportes', () => {
    expect(version(historia)).toEqual(version(ci));
    expect(version(historia).every(Boolean)).toBe(true);
    expect(historia.search(/sha256sum -c/)).toBeLessThan(historia.search(/gitleaks" git /));
    const llamada = /gitleaks" git [^\n]*/.exec(historia)[0];
    for (const p of [/--config \.gitleaks\.toml/, /--redact/, / -v( |$)/, /--log-opts="--all"/]) expect(llamada).toMatch(p);
    expect(historia).not.toMatch(/upload-artifact|GITHUB_STEP_SUMMARY|--report-path| -r /);
  });
});
