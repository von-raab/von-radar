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
  for (const n of ['ci.yml', 'supabase.yml', 'respaldo-semanal.yml', 'vigilancia-produccion.yml']) {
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
