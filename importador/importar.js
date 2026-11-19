// Importador del Radar (S17): carga el JSON actual a Supabase con la clave SECRETA.
//
//   npm run importar -- --dry-run     cuenta qué crearía y actualizaría, sin escribir nada
//   npm run importar                  carga, y al terminar verifica la base contra el JSON
//
// Corre en TU máquina, con el .env de la raíz (que no se versiona): SUPABASE_URL (o VITE_SUPABASE_URL) y
// SUPABASE_SECRET_KEY. Nunca en el navegador y nunca en un PR (la CI solo lo corre contra un Supabase local con
// un fixture sintético). Es idempotente: correrlo dos veces deja la base igual, y no toca lo que creó el equipo.
// Lo único que imprime son conteos: nada de datos personales. Pasos completos en docs/supabase.md.
import { parseArgs } from 'node:util';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { ErrorImportador } from './errores.js';
import { cargarEnv, resolverEntorno } from './entorno.js';
import { crearBase, crearCliente } from './base.js';
import { importar } from './cargar.js';
import { TABLAS_EN_ORDEN } from './tablas.js';
import { jsonActual } from './fuentes/json-actual.js';
import { lefty, leerExportFotos } from './fuentes/lefty.js';
import { cargarFotos } from './fotos-lefty.js';
import { registrarCorrida } from './bitacora.js';
import { lineasAvisos } from './revision.js';

const FUENTES = { json: jsonActual, lefty };

const AYUDA = `Uso: npm run importar -- [opciones]

  --dry-run          Cuenta qué crearía, actualizaría y dejaría igual en cada tabla. No escribe nada.
  --archivo <ruta>   JSON de datos. Si no, IMPORTADOR_ARCHIVO del .env (ruta fuera del repo; obligatoria).
  --sin-cambios      Sale con error si había algo que crear o actualizar (es la prueba de idempotencia).
  --fuente <nombre>  json (por defecto), lefty (todavía no implementada) o lefty-fotos (S24: fotos de perfil).
  --limite N         Solo con lefty-fotos: procesa como mucho N fotos (para probar con pocas).
  --reemplazar       Solo con lefty-fotos: sobrescribe también las fotos que ya hay (por defecto no las pisa).
  --depurar          Si algo falla de forma inesperada, imprime el detalle técnico (puede traer datos).
  -h, --ayuda        Esta ayuda.

Variables del .env: SUPABASE_URL (o VITE_SUPABASE_URL), SUPABASE_SECRET_KEY e IMPORTADOR_ARCHIVO (opcional) y LEFTY_EXPORT (la ruta del export de Lefty, para lefty-fotos).`;

const miles = n => n.toLocaleString('es-CL');
const tabla = (encabezado, filas) => {
  const todas = [encabezado, ...filas];
  const anchos = encabezado.map((_, i) => Math.max(...todas.map(f => String(f[i]).length)));
  return todas.map(f => ('  ' + f.map((c, i) => (i === 0 ? String(c).padEnd(anchos[i]) : String(c).padStart(anchos[i]))).join('  ')).trimEnd()).join('\n');
};

/** El resumen que se imprime: solo conteos. */
export const resumir = (resultado, { dryRun = false } = {}) => {
  const lineas = [dryRun
    ? 'Plan (dry-run: lo que se crearía, actualizaría y dejaría igual en cada tabla)'
    : 'Esta corrida (lo que se creó, actualizó y dejó igual en cada tabla)'];
  lineas.push(tabla(['tabla', 'JSON', 'crea', 'actualiza', 'igual'],
    TABLAS_EN_ORDEN.map(n => { const f = resultado.plan[n]; return [n, miles(f.json), miles(f.crea), miles(f.actualiza), miles(f.igual)]; })));
  const { piezas_sin_link: sinLink, piezas_repetidas: repetidas } = resultado.avisos;
  if (sinLink) lineas.push(`Aviso: ${sinLink} piezas sin link no se cargan (la clave de piezas es persona + link).`);
  if (repetidas) lineas.push(`Aviso: ${repetidas} piezas repetidas (misma persona y mismo link) se cargan una sola vez.`);
  const repartidas = resultado.avisos.fusiones_repartidas;
  if (repartidas) lineas.push(`Aviso: ${repartidas} personas fundidas tienen sus cuentas repartidas entre varias personas ya importadas. No se elige una sola: esas cuentas cuentan como choque y hay que revisarlas a mano.`);
  lineas.push(...lineasAvisos(resultado.avisos));
  // Piezas nuevas: la campaña se asigna solo cuando no hay duda (campana-de-pieza.js); el resto queda para el equipo.
  const asignadas = resultado.avisos.piezas_asignadas || 0;
  const sinCampana = resultado.avisos.piezas_sin_campana || 0;
  if (asignadas || sinCampana) lineas.push(`Piezas nuevas: ${miles(asignadas)} con su campaña y ${miles(sinCampana)} sin asignar (sin una sola campaña del creador cuyo período incluya la fecha de la pieza). Las sin asignar se asignan desde "Publicaciones" de la campaña.`);
  // S94: lo que hizo el cruce (cruzar_publicaciones) después de verificar.
  const x = resultado.cruce;
  if (x) {
    const pl = (n, uno, varios) => `${miles(n)} ${n === 1 ? uno : varios}`;
    lineas.push(`Cruce con las campañas: ${pl(x.asignadas, 'publicación asignada', 'publicaciones asignadas')} (${
      pl(x.publicadas, 'pieza comprometida quedó publicada', 'piezas comprometidas quedaron publicadas')}), ${
      pl(x.dudosas, 'dudosa', 'dudosas')} (calza con dos campañas: se asigna a mano); ${
      pl(x.vencidas_sin_post, 'pieza vencida', 'piezas vencidas')} sin post, ${miles(x.sin_divulgacion)} sin #ad, ${
      miles(x.sin_hashtag)} sin hashtag y ${miles(x.sin_mencion)} sin mención.`);
  }
  // S101: cuentas cuyos seguidores trajo la captura automática después de la fecha del archivo (no se pisaron)
  const respetadas = resultado.avisos.seguidores_respetados || 0;
  if (respetadas) lineas.push(respetadas === 1
    ? 'Seguidores: 1 cuenta quedó con la cifra de Apify, más nueva que la del archivo.'
    : `Seguidores: ${miles(respetadas)} cuentas quedaron con la cifra de Apify, más nueva que la del archivo.`);
  if (resultado.verificacion) {
    lineas.push('', 'Verificación contra la base (cada fila del JSON, ya en la base y igual)');
    lineas.push(tabla(['tabla', 'JSON', 'en base', 'total en la tabla', ''],
      TABLAS_EN_ORDEN.map(n => { const v = resultado.verificacion[n]; return [n, miles(v.json), miles(v.enBase), miles(v.total), v.ok ? 'ok' : 'NO CUADRA']; })));
  }
  return lineas.join('\n');
};

/** `--fuente lefty-fotos` (S24): las fotos de perfil del export de Lefty. Solo imprime conteos. */
const importarFotosLefty = async ({ values, env, fabricarBase, salida }) => {
  const ruta = values.archivo ?? env.LEFTY_EXPORT;
  if (!ruta) throw new ErrorImportador('Falta la ruta del export de Lefty: pónla en LEFTY_EXPORT del .env (o pásala con --archivo).', { codigo: 2 });
  let limite = Infinity;
  if (values.limite !== undefined) {
    limite = Number(values.limite);
    if (!Number.isInteger(limite) || limite < 1) throw new ErrorImportador('--limite tiene que ser un número entero mayor que 0.', { codigo: 2 });
  }
  const { filas, resumen, sintetico } = await leerExportFotos(resolve(ruta));
  // Las barreras van antes de tocar la red. Un export cuyas fotos viven en este equipo es el de la CI.
  const { url, clave, local } = resolverEntorno({ env, datos: { meta: { sintetico } } });
  const dryRun = values['dry-run'];

  salida.log('Importador del Radar · fotos de perfil desde el export de Lefty');
  salida.log(`  destino  ${new URL(url).origin}${local ? ' (Supabase local)' : ''}`);
  salida.log(`  modo     ${dryRun ? 'dry-run: no descarga ni sube nada' : values.reemplazar ? 'carga, reemplazando las fotos que ya hay' : 'carga'}`);
  salida.log(`  export   ${miles(resumen.filas)} filas: ${miles(filas.length)} de Instagram o TikTok con foto, ${miles(resumen.sinFoto)} sin foto, ${miles(resumen.otraRed)} de otra red`);
  salida.log('');

  const inicio = new Date();
  const base = fabricarBase(url, clave);
  const r = await cargarFotos({
    filas, base, dryRun, limite, reemplazar: values.reemplazar, log: t => salida.log(`  ${t}`),
  });
  // La bitácora (S33): una fila por corrida, con conteos. Un dry-run no deja rastro.
  if (!dryRun) {
    await registrarCorrida(base, {
      fuente: 'lefty-fotos', inicio, filas: resumen.filas, cuentas: r.calzadas, ok: !r.fallidas,
      detalle: { calzadas: r.calzadas, sin_calce: r.sinCalce, subidas: r.subidas, saltadas: r.saltadas, fallidas: r.fallidas,
        personas_sin_foto: r.personasSinFoto, personas_total: r.personasTotal },
      log: t => salida.log(`  ${t}`),
    });
  }
  const lineas = [
    ['calzadas', r.calzadas],
    ['sin calce', r.sinCalce],
    [dryRun ? 'se subirían' : 'subidas', dryRun ? r.porSubir : r.subidas],
    ['saltadas', r.saltadas],
  ];
  if (!dryRun) lineas.push(['fallidas', r.fallidas]);
  lineas.push(['personas sin foto', `${r.personasSinFoto} de ${r.personasTotal}`]);
  const ancho = Math.max(...lineas.map(([k]) => k.length));
  salida.log(lineas.map(([k, v]) => `  ${k.padEnd(ancho)}  ${typeof v === 'number' ? miles(v) : v}`).join('\n'));
  const motivos = Object.entries(r.motivos);
  if (motivos.length) salida.log(`  motivos de las fallidas: ${motivos.map(([m, n]) => `${m} ${n}`).join(', ')}`);
  salida.log('');
  if (dryRun) { salida.log('Dry-run terminado: no se descargó ni se subió nada.'); return 0; }
  if (r.fallidas) {
    salida.error(`${r.fallidas} fotos fallaron (las URLs de Lefty vencen: vuelve a exportar y corre de nuevo; las ya subidas no se repiten).`);
    return 1;
  }
  salida.log('Listo: las fotos del export quedaron en el Radar.');
  return 0;
};

/**
 * La línea de comandos. Devuelve el código de salida: 0 = bien, 1 = falló la carga o la verificación, 2 = uso
 * incorrecto o una barrera de seguridad.
 * @param {string[]} argv
 * @param {{env?: Record<string, string|undefined>, crearBase?: (url: string, clave: string) => any,
 *   salida?: {log: Function, error: Function}}} [opciones]
 */
export const main = async (argv, {
  env = process.env,
  crearBase: fabricarBase = (url, clave) => crearBase(crearCliente(url, clave)),
  salida = console,
} = {}) => {
  let depurar = argv.includes('--depurar');
  try {
    const { values } = parseArgs({
      args: argv,
      options: {
        'dry-run': { type: 'boolean', default: false },
        archivo: { type: 'string' },
        'sin-cambios': { type: 'boolean', default: false },
        fuente: { type: 'string', default: 'json' },
        limite: { type: 'string' },
        reemplazar: { type: 'boolean', default: false },
        depurar: { type: 'boolean', default: false },
        ayuda: { type: 'boolean', short: 'h', default: false },
      },
    });
    depurar = values.depurar;
    if (values.ayuda) { salida.log(AYUDA); return 0; }

    if (values.fuente === 'lefty-fotos') {
      return await importarFotosLefty({ values, env, fabricarBase, salida });
    }
    const fuente = FUENTES[values.fuente];
    if (!fuente) throw new ErrorImportador(`La fuente "${values.fuente}" no existe. Opciones: ${[...Object.keys(FUENTES), 'lefty-fotos'].join(', ')}.`, { codigo: 2 });
    const archivo = values.archivo ? resolve(values.archivo)
      : env.IMPORTADOR_ARCHIVO ? resolve(env.IMPORTADOR_ARCHIVO) : undefined;

    const datos = await fuente.leer({ archivo });
    // Las barreras van antes de tocar la red: nada de lo que sigue corre si el entorno no corresponde.
    const { url, clave, local } = resolverEntorno({ env, datos });

    salida.log('Importador del Radar · carga desde el JSON actual');
    salida.log(`  origen   ${fuente.nombre} (${miles(datos.personas.length)} plantillas)`);
    salida.log(`  destino  ${new URL(url).origin}${local ? ' (Supabase local)' : ''}`);
    salida.log(`  modo     ${values['dry-run'] ? 'dry-run: no escribe nada' : 'carga'}`);
    salida.log('');

    const resultado = await importar({
      datos, base: fabricarBase(url, clave), dryRun: values['dry-run'], log: t => salida.log(`  ${t}`),
    });
    if (resultado.escrito) salida.log('');
    salida.log(resumir(resultado, { dryRun: values['dry-run'] }));
    salida.log('');

    if (resultado.choques) {
      const donde = TABLAS_EN_ORDEN.filter(n => resultado.plan[n].choques).map(n => `${n} ${miles(resultado.plan[n].choques)}`);
      salida.error(`No se escribió nada: ${resultado.choques} filas del JSON chocan con trabajo del equipo (${donde.join(', ')}): una persona o campaña manual con el mismo id, o una cuenta que ya es de otra persona. Revísalas a mano.`);
      return 1;
    }
    if (!resultado.ok) {
      const malas = TABLAS_EN_ORDEN.filter(n => !resultado.verificacion?.[n]?.ok);
      salida.error(`La verificación no cuadra en: ${malas.join(', ')}. La carga es idempotente: vuelve a correrla y, si sigue igual, avisa.`);
      return 1;
    }
    if (values['sin-cambios'] && resultado.huboCambios) {
      salida.error('Había filas por crear o actualizar y se esperaba que la base ya estuviera al día (--sin-cambios).');
      return 1;
    }
    salida.log(values['dry-run']
      ? 'Dry-run terminado: no se escribió nada.'
      : resultado.huboCambios
        ? `Listo: la base coincide con el JSON en las ${TABLAS_EN_ORDEN.length} tablas.`
        : `Listo: la base ya estaba al día (0 cambios) y coincide con el JSON en las ${TABLAS_EN_ORDEN.length} tablas.`);
    return 0;
  } catch (error) {
    if (error instanceof ErrorImportador) {
      salida.error(error.message);
      return error.codigo;
    }
    if (error?.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' || error?.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE') {
      salida.error(`${String(error.message).split('.')[0]}.\n\n${AYUDA}`);
      return 2;
    }
    // Un error inesperado puede citar datos en su mensaje: solo se muestra su tipo, salvo con --depurar.
    salida.error(`Error inesperado (${error?.name ?? 'Error'}). Corre de nuevo con --depurar para ver el detalle (puede traer datos: no lo pegues en un PR).`);
    if (depurar) salida.error(error);
    return 1;
  }
};

// Solo corre como programa (npm run importar), no al importarlo desde un test.
const esPrograma = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (esPrograma()) {
  try {
    cargarEnv(fileURLToPath(new URL('../.env', import.meta.url)));
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof ErrorImportador ? error.message : `Error inesperado (${error?.name ?? 'Error'}).`);
    process.exitCode = error?.codigo ?? 1;
  }
}
