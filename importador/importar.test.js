// La línea de comandos: argumentos, barreras, códigos de salida y lo que imprime (solo conteos).
// Corre contra una base en memoria y con el fixture sintético; ninguna red, ningún dato real.
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main, resumir } from './importar.js';
import { crearBaseMemoria } from './memoria.js';
import { crearFixture } from './fixtures/sintetico.js';

const SECRETA = 'sb_secret_FALSA_02';   // corta a propósito: no parece una clave real (la regla genérica de gitleaks la marca igual: gitleaks:allow)
const ENV = { SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_SECRET_KEY: SECRETA };

let dir, fixture, real;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'importador-cli-'));
  fixture = join(dir, 'fixture.json');
  writeFileSync(fixture, JSON.stringify(crearFixture()));
  // "Datos reales" de mentira: el mismo fixture, pero sin la marca de sintético.
  real = join(dir, 'real.json');
  const { meta, personas } = crearFixture();
  delete meta.sintetico;
  writeFileSync(real, JSON.stringify({ meta, personas }));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Corre main con una base en memoria y recoge lo que imprime. */
const correr = async (argv, { env = ENV, base = crearBaseMemoria() } = {}) => {
  const salida = { lineas: [], errores: [], log: (...a) => salida.lineas.push(a.join(' ')), error: (...a) => salida.errores.push(a.join(' ')) };
  let claves = null;
  const codigo = await main(argv, { env, salida, crearBase: (url, clave) => { claves = { url, clave }; return base; } });
  return { codigo, salida, base, claves, texto: [...salida.lineas, ...salida.errores].join('\n') };
};

describe('--dry-run', () => {
  test('sale con 0, imprime el plan por tabla y no escribe nada', async () => {
    const r = await correr(['--archivo', fixture, '--dry-run']);
    expect(r.codigo).toBe(0);
    expect(r.base.escrituras).toEqual({ upsert: 0, insertar: 0, actualizar: 0, filas: 0 });
    expect(r.texto).toMatch(/modo\s+dry-run: no escribe nada/);
    expect(r.texto).toMatch(/personas\s+1\.235\s+1\.235\s+0\s+0/);
    expect(r.texto).toMatch(/Dry-run terminado: no se escribió nada\./);
    expect(r.texto).not.toMatch(/Verificación/);
  });
});

describe('la carga', () => {
  test('carga, verifica y dice que la base coincide con el JSON en las 8 tablas', async () => {
    const r = await correr(['--archivo', fixture]);
    expect(r.codigo).toBe(0);
    expect(r.texto).toMatch(/Verificación contra la base/);
    expect(r.texto).toMatch(/personas\s+1\.235\s+1\.235\s+1\.235\s+ok/);
    expect(r.texto).toMatch(/Listo: la base coincide con el JSON en las 8 tablas\./);
    expect(r.texto).not.toMatch(/NO CUADRA/);
  });

  test('la segunda corrida reporta 0 cambios, y --sin-cambios la da por buena', async () => {
    const base = crearBaseMemoria();
    expect((await correr(['--archivo', fixture], { base })).codigo).toBe(0);
    const r = await correr(['--archivo', fixture, '--sin-cambios'], { base });
    expect(r.codigo).toBe(0);
    expect(r.texto).toMatch(/personas\s+1\.235\s+0\s+0\s+1\.235/);
    expect(r.texto).toMatch(/la base ya estaba al día \(0 cambios\)/);
  });

  test('--sin-cambios sobre una base que no está al día sale con 1', async () => {
    const r = await correr(['--archivo', fixture, '--sin-cambios']);
    expect(r.codigo).toBe(1);
    expect(r.texto).toMatch(/se esperaba que la base ya estuviera al día/);
  });

  test('--dry-run --sin-cambios es la comprobación de "¿está al día?": 1 si falta algo, 0 si no, y nunca escribe', async () => {
    const base = crearBaseMemoria();
    const alDia = ['--archivo', fixture, '--dry-run', '--sin-cambios'];
    expect((await correr(alDia, { base })).codigo).toBe(1);
    expect(base.escrituras.filas).toBe(0);
    await correr(['--archivo', fixture], { base });
    const escritas = base.escrituras.filas;
    expect((await correr(alDia, { base })).codigo).toBe(0);
    expect(base.escrituras.filas).toBe(escritas);
  });

  test('si la verificación no cuadra sale con 1 y dice en qué tablas', async () => {
    const base = crearBaseMemoria({ perder: (tabla, fila) => tabla === 'piezas' && fila.link.endsWith('0') });
    const r = await correr(['--archivo', fixture], { base });
    expect(r.codigo).toBe(1);
    expect(r.texto).toMatch(/piezas\s+32\s+\d+\s+\d+\s+NO CUADRA/);
    expect(r.texto).toMatch(/La verificación no cuadra en: piezas\./);
  });

  test('un choque con trabajo del equipo sale con 1 y no escribe', async () => {
    const base = crearBaseMemoria();
    base.tablas.personas.push({ id: 'sint-sc-0000', usuario: 'x', usuario_norm: 'x', origen: 'manual', extra: {} });
    const r = await correr(['--archivo', fixture], { base });
    expect(r.codigo).toBe(1);
    expect(r.texto).toMatch(/No se escribió nada: 1 filas del JSON chocan con trabajo del equipo/);
    expect(base.escrituras.filas).toBe(0);
  });

  test('un choque dice en qué tablas está, solo con conteos', async () => {
    const base = crearBaseMemoria();
    base.tablas.personas.push({ id: 'sint-sc-0000', usuario: 'x', usuario_norm: 'x', origen: 'manual', extra: {} });
    base.tablas.cuentas.push({ id: 1, persona_id: 'man:otra', red: 'INSTA', usuario: 'medida_0000', usuario_norm: 'medida_0000',
      link: null, seg: 1, er: null, tramo: 'Nano', audiencia: {}, audiencia_manual: {}, extra: {} });
    const r = await correr(['--archivo', fixture], { base });
    expect(r.codigo).toBe(1);
    expect(r.texto).toMatch(/2 filas del JSON chocan con trabajo del equipo \(personas 1, cuentas 1\)/);
    expect(r.texto).not.toMatch(/sint-|medida_/);
  });
});

describe('lo que imprime', () => {
  test('solo conteos: ni datos del fixture ni la clave secreta, en ninguna corrida', async () => {
    const base = crearBaseMemoria();
    const corridas = [await correr(['--archivo', fixture, '--dry-run'], { base }), await correr(['--archivo', fixture], { base }),
      await correr(['--archivo', fixture, '--sin-cambios'], { base })];
    for (const r of corridas) {
      expect(r.texto).not.toMatch(/ficticia|sintética|inventad|example\.com|FICTICIO|sint-|creadora|alba_/i);
      expect(r.texto).not.toContain(SECRETA);
      expect(r.texto).not.toContain('sb_secret');
    }
  });

  test('el destino es solo el origen de la URL, y marca que es un Supabase local', async () => {
    const r = await correr(['--archivo', fixture, '--dry-run'], { env: { ...ENV, SUPABASE_URL: 'http://127.0.0.1:54321/rest/v1?apikey=NO-SE-IMPRIME' } });
    expect(r.texto).toMatch(/destino\s+http:\/\/127\.0\.0\.1:54321 \(Supabase local\)/);
    expect(r.texto).not.toContain('NO-SE-IMPRIME');
  });

  test('resumir: tabla alineada con separador de miles', () => {
    const plan = { json: 6504, crea: 6504, actualiza: 0, igual: 0, choques: 0, enBase: 0 };
    const nombres = ['personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas', 'despachos', 'config_equipo'];
    const texto = resumir({ plan: Object.fromEntries(nombres.map(n => [n, plan])), avisos: { piezas_sin_link: 2, piezas_repetidas: 0 }, verificacion: null }, { dryRun: true });
    expect(texto).toMatch(/Plan \(dry-run/);
    expect(texto).toMatch(/personas\s+6\.504\s+6\.504\s+0\s+0/);
    expect(texto).toMatch(/Aviso: 2 piezas sin link no se cargan/);
  });

  test('resumir: dice cuántas cuentas quedaron con los seguidores de Apify (S101)', () => {
    const plan = { json: 1, crea: 0, actualiza: 0, igual: 1, choques: 0, enBase: 1 };
    const nombres = ['personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas', 'despachos', 'config_equipo'];
    const con = n => resumir({ plan: Object.fromEntries(nombres.map(x => [x, plan])),
      avisos: { piezas_sin_link: 0, piezas_repetidas: 0, seguidores_respetados: n }, verificacion: null });
    expect(con(1234)).toMatch(/Seguidores: 1\.234 cuentas quedaron con la cifra de Apify, más nueva que la del archivo\./);
    expect(con(1)).toMatch(/Seguidores: 1 cuenta quedó con la cifra de Apify, más nueva que la del archivo\./);
    expect(con(0)).not.toMatch(/Seguidores:/);
  });

  test('resumir: avisa de las personas fundidas con las cuentas repartidas, solo con el conteo', () => {
    const plan = { json: 1, crea: 0, actualiza: 0, igual: 1, choques: 0, enBase: 1 };
    const nombres = ['personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas', 'despachos', 'config_equipo'];
    const texto = resumir({ plan: Object.fromEntries(nombres.map(n => [n, plan])),
      avisos: { piezas_sin_link: 0, piezas_repetidas: 0, fusiones_repartidas: 3 }, verificacion: null }, { dryRun: true });
    expect(texto).toMatch(/Aviso: 3 personas fundidas tienen sus cuentas repartidas entre varias personas ya importadas/);
  });

  test('resumir: los avisos de la revisión previa (ER, seguidores, números como texto y fechas), solo con conteos', () => {
    const plan = { json: 1, crea: 1, actualiza: 0, igual: 0, choques: 0, enBase: 0 };
    const nombres = ['personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas', 'despachos', 'config_equipo'];
    const texto = resumir({ plan: Object.fromEntries(nombres.map(n => [n, plan])),
      avisos: { piezas_sin_link: 0, piezas_repetidas: 0, er_100: 4, seguidores_0: 2, numeros_texto: 1, fechas_raras: 3 },
      verificacion: null }, { dryRun: true });
    expect(texto).toMatch(/Aviso: 4 ER de 100 % o más/);
    expect(texto).toMatch(/Aviso: 2 personas o cuentas con 0 seguidores/);
    expect(texto).toMatch(/Aviso: 1 número escrito como texto/);
    expect(texto).toMatch(/Aviso: 3 fechas raras/);
  });

  test('resumir: cuántas piezas nuevas quedaron con su campaña y cuántas sin asignar', () => {
    const plan = { json: 1, crea: 1, actualiza: 0, igual: 0, choques: 0, enBase: 0 };
    const nombres = ['personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas', 'despachos', 'config_equipo'];
    const resumen = avisos => resumir({ plan: Object.fromEntries(nombres.map(n => [n, plan])),
      avisos: { piezas_sin_link: 0, piezas_repetidas: 0, ...avisos }, verificacion: null }, { dryRun: true });
    expect(resumen({ piezas_asignadas: 28, piezas_sin_campana: 2 }))
      .toMatch(/Piezas nuevas: 28 con su campaña y 2 sin asignar/);
    expect(resumen({ piezas_asignadas: 0, piezas_sin_campana: 0 })).not.toMatch(/Piezas nuevas/);
  });

  test('resumir (S94): lo que hizo el cruce con las campañas, solo con conteos; sin cruce, nada', () => {
    const plan = { json: 1, crea: 0, actualiza: 0, igual: 1, choques: 0, enBase: 1 };
    const nombres = ['personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas', 'despachos', 'config_equipo'];
    const resumen = cruce => resumir({ plan: Object.fromEntries(nombres.map(n => [n, plan])),
      avisos: { piezas_sin_link: 0, piezas_repetidas: 0 }, verificacion: null, cruce });
    const texto = resumen({ campanas: 2, asignadas: 6, publicadas: 4, dudosas: 1, vencidas_sin_post: 3, sin_divulgacion: 2,
      sin_hashtag: 0, sin_mencion: 5 });
    expect(texto).toMatch(/Cruce con las campañas: 6 publicaciones asignadas \(4 piezas comprometidas quedaron publicadas\), 1 dudosa \(calza con dos campañas: se asigna a mano\)/);
    expect(texto).toMatch(/3 piezas vencidas sin post, 2 sin #ad, 0 sin hashtag y 5 sin mención/);
    expect(resumen(null)).not.toMatch(/Cruce/);
  });

  test('un JSON con una persona sin id se detiene también con --dry-run, sin escribir nada', async () => {
    const { meta, personas } = crearFixture();
    delete personas[0].id;
    const archivo = join(dir, 'sin-id.json');
    writeFileSync(archivo, JSON.stringify({ meta, personas }));
    const { codigo, texto, base } = await correr(['--archivo', archivo, '--dry-run']);
    expect(codigo).toBe(1);
    expect(texto).toMatch(/falta lo esencial en 1 persona sin id/);
    expect(texto).not.toMatch(/Plan \(dry-run/);
    expect(base.escrituras.upsert + base.escrituras.insertar + base.escrituras.actualizar).toBe(0);
  });
});

describe('las barreras (código 2: nada se toca)', () => {
  const sinRed = { base: { leer: () => { throw new Error('no debería leer'); } } };

  test('sin la clave secreta se detiene, sin leer ni escribir', async () => {
    const r = await correr(['--archivo', fixture], { env: { SUPABASE_URL: ENV.SUPABASE_URL }, base: sinRed.base });
    expect(r.codigo).toBe(2);
    expect(r.texto).toMatch(/Falta SUPABASE_SECRET_KEY/);
  });

  test('con la clave publicable se detiene', async () => {
    const r = await correr(['--archivo', fixture], { env: { ...ENV, SUPABASE_SECRET_KEY: 'sb_publishable_ABC' }, base: sinRed.base });
    expect(r.codigo).toBe(2);
    expect(r.texto).toMatch(/clave publicable/);
    expect(r.texto).not.toContain('sb_publishable_ABC');
  });

  test('en la CI no carga datos reales, ni con la URL local', async () => {
    const r = await correr(['--archivo', real], { env: { ...ENV, CI: 'true' }, base: sinRed.base });
    expect(r.codigo).toBe(2);
    expect(r.texto).toMatch(/En la CI no se cargan datos reales/);
  });

  test('en la CI sí carga el fixture sintético', async () => {
    expect((await correr(['--archivo', fixture, '--dry-run'], { env: { ...ENV, CI: 'true' } })).codigo).toBe(0);
  });

  test('un fixture sintético no se carga en un proyecto que no es local', async () => {
    const r = await correr(['--archivo', fixture], { env: { ...ENV, SUPABASE_URL: 'https://abcdefghij.supabase.co' }, base: sinRed.base });
    expect(r.codigo).toBe(2);
    expect(r.texto).toMatch(/solo se cargan en un Supabase local/);
  });

  test('la fuente lefty todavía no está implementada', async () => {
    const r = await correr(['--fuente', 'lefty'], { base: sinRed.base });
    expect(r.codigo).toBe(2);
    expect(r.texto).toMatch(/todavía no está implementada/);
  });

  test('una fuente que no existe, una opción desconocida y un archivo ausente salen con 2', async () => {
    expect((await correr(['--fuente', 'otra'], { base: sinRed.base })).codigo).toBe(2);
    const desconocida = await correr(['--sin-querer'], { base: sinRed.base });
    expect(desconocida.codigo).toBe(2);
    expect(desconocida.texto).toMatch(/Uso: npm run importar/);
    const ausente = await correr(['--archivo', join(dir, 'no-existe.json')], { base: sinRed.base });
    expect(ausente.codigo).toBe(2);
    expect(ausente.texto).toMatch(/No pude leer el archivo de datos/);
  });

  test('IMPORTADOR_ARCHIVO del .env indica el archivo cuando no se pasa --archivo', async () => {
    const r = await correr(['--dry-run'], { env: { ...ENV, IMPORTADOR_ARCHIVO: fixture } });
    expect(r.codigo).toBe(0);
    expect(r.texto).toMatch(/personas\s+1\.235/);
  });

  test('--ayuda muestra el uso y sale con 0', async () => {
    const r = await correr(['--ayuda'], { env: {} });
    expect(r.codigo).toBe(0);
    expect(r.texto).toMatch(/--dry-run/);
  });
});

describe('errores inesperados', () => {
  test('solo muestra el tipo del error, porque su mensaje podría citar datos; --depurar lo muestra entero', async () => {
    const mala = { leer: () => { throw new TypeError('contenido con DATO-SECRETO'); } };
    const r = await correr(['--archivo', fixture], { base: mala });
    expect(r.codigo).toBe(1);
    expect(r.texto).toMatch(/Error inesperado \(TypeError\)/);
    expect(r.texto).not.toContain('DATO-SECRETO');
    const d = await correr(['--archivo', fixture, '--depurar'], { base: mala });
    expect(d.codigo).toBe(1);
    expect(d.salida.errores.some(e => e.includes('DATO-SECRETO'))).toBe(true);
  });

  test('un error del importador (sin datos) se muestra tal cual', async () => {
    const { ErrorImportador } = await import('./errores.js');
    const mala = { leer: () => { throw new ErrorImportador('leer personas falló (código 42501, HTTP 403).'); } };
    const r = await correr(['--archivo', fixture], { base: mala });
    expect(r.codigo).toBe(1);
    expect(r.texto).toMatch(/leer personas falló \(código 42501, HTTP 403\)\./);
  });
});

describe('--fuente lefty-fotos (S24)', () => {
  const EXPORT_LOCAL = 'Network,Username,Profile picture\nInstagram,ana_secreta,http://127.0.0.1:9/ana_secreta.jpg\nTikTok,nadie_secreto,http://127.0.0.1:9/nadie.jpg\n';
  const EXPORT_REAL = 'Network,Username,Profile picture\nInstagram,ana_secreta,https://cdn.example.com/ana_secreta.jpg\n';
  const exportar = (nombre, texto) => { const ruta = join(dir, nombre); writeFileSync(ruta, texto); return ruta; };
  const baseFotos = () => {
    const base = {
      subidas: [],
      async leer(tabla) {
        return tabla === 'personas' ? [{ id: 'ig:ana', foto: null, updated_by: null }, { id: 'ig:otra', foto: null, updated_by: null }]
          : [{ persona_id: 'ig:ana', red: 'INSTA', usuario_norm: 'ana_secreta' }];
      },
      async subirFoto(ruta) { base.subidas.push(ruta); },
      async actualizarPorId() {},
    };
    return base;
  };

  test('--dry-run: solo conteos, sin descargar ni subir, y sin nombres ni URLs en lo que imprime', async () => {
    const base = baseFotos();
    const r = await correr(['--fuente', 'lefty-fotos', '--archivo', exportar('l.csv', EXPORT_LOCAL), '--dry-run'], { base });
    expect(r.codigo).toBe(0);
    expect(base.subidas).toEqual([]);
    expect(r.texto).toMatch(/calzadas\s+1/);
    expect(r.texto).toMatch(/sin calce\s+1/);
    expect(r.texto).toMatch(/personas sin foto\s+1/);
    expect(r.texto).toMatch(/Dry-run terminado/);
    expect(r.texto).not.toMatch(/secret[oa]|127\.0\.0\.1:9|\.jpg/);
  });

  test('toma la ruta de LEFTY_EXPORT del entorno', async () => {
    const r = await correr(['--fuente', 'lefty-fotos', '--dry-run'], { base: baseFotos(), env: { ...ENV, LEFTY_EXPORT: exportar('l2.csv', EXPORT_LOCAL) } });
    expect(r.codigo).toBe(0);
  });

  test('sin ruta al export: error 2 que nombra LEFTY_EXPORT', async () => {
    const r = await correr(['--fuente', 'lefty-fotos'], { base: baseFotos() });
    expect(r.codigo).toBe(2);
    expect(r.texto).toMatch(/LEFTY_EXPORT/);
  });

  test('--limite tiene que ser un entero positivo', async () => {
    const r = await correr(['--fuente', 'lefty-fotos', '--archivo', exportar('l3.csv', EXPORT_LOCAL), '--limite', 'x'], { base: baseFotos() });
    expect(r.codigo).toBe(2);
    expect(r.texto).toMatch(/--limite/);
  });

  test('en la CI no corre con un export real (fotos fuera de este equipo)', async () => {
    const r = await correr(['--fuente', 'lefty-fotos', '--archivo', exportar('l4.csv', EXPORT_REAL), '--dry-run'], { base: baseFotos(), env: { ...ENV, CI: 'true' } });
    expect(r.codigo).toBe(2);
    expect(r.texto).toMatch(/CI/);
  });

  test('un export sintético solo corre contra un Supabase local', async () => {
    const r = await correr(['--fuente', 'lefty-fotos', '--archivo', exportar('l5.csv', EXPORT_LOCAL), '--dry-run'], { base: baseFotos(), env: { ...ENV, SUPABASE_URL: 'https://abc.supabase.co' } });
    expect(r.codigo).toBe(2);
  });
});
