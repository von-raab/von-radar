// Pruebas de la carga contra el Supabase LOCAL de la CI (S17). Las corre el job `importador` de
// .github/workflows/supabase.yml entre una corrida del importador y la siguiente, y comprueban lo que el
// importador no puede comprobar solo: qué hay de verdad en la base (contado por fuera, con otra consulta).
//
//   node importador/prueba-ci.mjs contar vacio                 la base está sin cargar
//   node importador/prueba-ci.mjs contar esperado              cada tabla tiene los conteos del fixture
//   node importador/prueba-ci.mjs barreras <fixture>           las barreras de seguridad frenan, y no escriben nada
//   node importador/prueba-ci.mjs equipo <fixture0> <fixture1> el trabajo del equipo sobrevive a una carga con novedades
//   node importador/prueba-ci.mjs cruce <fixture>              (S94) el cruce del final de la carga: publicada por su
//                                                              hashtag, vencida sin post, "Sin #ad", e idempotente
//
// Usa SUPABASE_URL y SUPABASE_SECRET_KEY del entorno: el workflow les pone la URL y la clave del stack local.
// Todo lo que crea es sintético. Solo imprime conteos y nombres de pruebas, nunca filas.
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearBase, crearCliente } from './base.js';
import { importar } from './cargar.js';
import { esLocal } from './entorno.js';
import { TABLAS, TABLAS_EN_ORDEN } from './tablas.js';
import { CAMBIOS_VARIANTE_1, ESPERADO, VARIANTE_1 } from './fixtures/sintetico.js';

const IMPORTAR = fileURLToPath(new URL('./importar.js', import.meta.url));
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: clave } = process.env;
if (!url || !clave) { console.error('Faltan SUPABASE_URL y SUPABASE_SECRET_KEY en el entorno.'); process.exit(2); }
if (!esLocal(url)) { console.error('Estas pruebas solo corren contra el Supabase local.'); process.exit(2); }
const cliente = crearCliente(url, clave);
const base = crearBase(cliente);

/* ---------- salida tipo TAP ---------- */
let n = 0;
let fallas = 0;
const ok = (cond, desc, detalle = '') => {
  n += 1;
  if (cond) console.log(`ok ${n} - ${desc}`);
  else { fallas += 1; console.log(`not ok ${n} - ${desc}${detalle ? `  (${detalle})` : ''}`); }
};
const terminar = () => {
  console.log(`1..${n}`);
  if (fallas) { console.error(`${fallas} de ${n} comprobaciones fallaron.`); process.exit(1); }
  console.log(`Las ${n} comprobaciones pasaron.`);
};

/* ---------- la base, vista por fuera del importador ---------- */
const TODAS = [...TABLAS_EN_ORDEN, 'ediciones', 'propuestas'];
const contar = async tabla => {
  const { count, error } = await cliente.from(tabla).select('*', { count: 'exact', head: true });
  if (error) throw new Error(`no pude contar ${tabla} (código ${error.code || error.status})`);
  return count;
};
const contarTodas = async () => Object.fromEntries(await Promise.all(TODAS.map(async t => [t, await contar(t)])));
const leer = (tabla, columnas = ['*']) => base.leer(tabla, columnas, TABLAS[tabla]?.orden ?? ['id']);
const huella = filas => createHash('sha256').update(JSON.stringify(filas)).digest('hex');
/** Una huella por tabla, con todas las columnas (también version y updated_at): si algo se escribió, cambia. */
const huellas = async () => Object.fromEntries(await Promise.all(TODAS.map(async t => [t, huella(await leer(t))])));
const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const tablasQueCambian = (a, b) => TODAS.filter(t => a[t] !== b[t]);

const lineaDeConteos = c => TODAS.map(t => `${t}=${c[t]}`).join(' ');

/** Corre el importador como lo corre el usuario (otro proceso) y devuelve su código de salida y lo que imprimió. */
const correr = (args, env = {}) => {
  // CI=true siempre: las barreras de la CI tienen que estar activas también si esto corre en otro lado.
  const r = spawnSync(process.execPath, [IMPORTAR, ...args], { env: { ...process.env, CI: 'true', ...env }, encoding: 'utf8' });
  process.stdout.write(r.stdout ?? '');
  process.stderr.write(r.stderr ?? '');
  return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
};

const ver = nombre => JSON.parse(readFileSync(nombre, 'utf8'));

/* ---------- contar vacio | contar esperado ---------- */
const comandoContar = async modo => {
  const c = await contarTodas();
  const corridas = await leer('importaciones', ['fuente', 'filas', 'cuentas', 'ok']);
  console.log(`# conteos: ${lineaDeConteos(c)} importaciones=${corridas.length}`);
  if (modo === 'vacio') {
    const fila = (await leer('config_equipo'))[0];
    ok(TABLAS_EN_ORDEN.filter(t => t !== 'config_equipo').every(t => c[t] === 0), 'la base está vacía: ninguna tabla del importador tiene filas');
    ok(c.config_equipo === 1 && iguales(fila.bench, {}), 'config_equipo solo tiene su fila única, con el bench vacío');
    // S33: sin cargas (y tras un --dry-run) la bitácora sigue vacía.
    ok(corridas.length === 0, 'importaciones está vacía: ninguna corrida registrada (un --dry-run no deja rastro)');
  } else if (modo === 'esperado') {
    for (const t of TABLAS_EN_ORDEN) ok(c[t] === ESPERADO[t], `${t}: ${c[t]} filas en la base, ${ESPERADO[t]} en el fixture`);
    // S33: cada corrida que escribe (o verifica) deja una fila con sus conteos.
    const filasFixture = Object.values(ESPERADO).reduce((a, n) => a + n, 0);
    ok(corridas.length >= 1 && corridas.every(r => r.fuente === 'json' && r.ok === true && r.filas === filasFixture && r.cuentas === ESPERADO.cuentas),
      `importaciones: ${corridas.length} corridas registradas, todas json, ok, con ${filasFixture} filas y ${ESPERADO.cuentas} cuentas`);
    const personas = await leer('personas', ['id', 'origen']);
    ok(personas.every(p => p.origen === 'import'), 'todas las personas cargadas son de origen import');
    // Mejoras 2026-11-18: las piezas nuevas llevan su campaña cuando no hay duda. En el fixture, todas son de agosto
    // y sus creadores están solo en la campaña sintética (01 al 31 de agosto).
    const piezas = await leer('piezas', ['id', 'campana_id']);
    ok(piezas.length === ESPERADO.piezas && piezas.every(p => p.campana_id === 'camp-sintetica-uno'),
      `las ${ESPERADO.piezas} piezas quedaron en la campaña sintética (el único período que incluye su fecha)`,
      `${piezas.filter(p => p.campana_id === 'camp-sintetica-uno').length} de ${piezas.length}`);
  } else {
    console.error('Uso: contar vacio | contar esperado'); process.exit(2);
  }
  terminar();
};

/* ---------- barreras ---------- */
const comandoBarreras = async archivo => {
  const antes = await contarTodas();
  const dir = mkdtempSync(join(tmpdir(), 'importador-barreras-'));
  try {
    // 1. Datos que no se declaran sintéticos: en la CI no se cargan, ni siquiera en el Supabase local.
    const { meta, personas } = ver(archivo);
    delete meta.sintetico;
    const disfrazado = join(dir, 'sin-marca.json');
    writeFileSync(disfrazado, JSON.stringify({ meta, personas }));
    let r = correr(['--archivo', disfrazado]);
    ok(r.codigo === 2 && /En la CI no se cargan datos reales/.test(r.salida), 'la CI no deja cargar datos que no sean el fixture sintético', `salida ${r.codigo}`);
    r = correr(['--archivo', disfrazado, '--dry-run']);
    ok(r.codigo === 2, 'ni siquiera con --dry-run', `salida ${r.codigo}`);

    // 2. Un fixture sintético no se carga en un proyecto que no es local.
    r = correr(['--archivo', archivo], { SUPABASE_URL: 'https://proyecto-de-prueba.supabase.co' });
    ok(r.codigo === 2 && /solo se cargan en un Supabase local/.test(r.salida), 'un fixture sintético no se carga en un proyecto que no es local', `salida ${r.codigo}`);

    // 3. Sin clave, o con la publicable, se detiene.
    r = correr(['--archivo', archivo], { SUPABASE_SECRET_KEY: '' });
    ok(r.codigo === 2 && /Falta SUPABASE_SECRET_KEY/.test(r.salida), 'sin SUPABASE_SECRET_KEY se detiene', `salida ${r.codigo}`);
    r = correr(['--archivo', archivo], { SUPABASE_SECRET_KEY: 'sb_publishable_clave_de_prueba' });
    ok(r.codigo === 2 && /clave publicable/.test(r.salida), 'con una clave publicable se detiene', `salida ${r.codigo}`);

    // 4. La fuente de Lefty todavía no existe.
    r = correr(['--fuente', 'lefty']);
    ok(r.codigo === 2 && /todavía no está implementada/.test(r.salida), 'la fuente lefty avisa que no está implementada', `salida ${r.codigo}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }

  ok(iguales(await contarTodas(), antes), 'ninguna barrera escribió nada en la base');
  terminar();
};

/* ---------- el trabajo del equipo sobrevive a una carga con novedades ---------- */
const comandoEquipo = async (archivo0, archivo1) => {
  const v0 = ver(archivo0);
  const v1 = ver(archivo1);
  const ya = await contarTodas();
  console.log(`# antes de empezar: ${lineaDeConteos(ya)}`);
  ok(TABLAS_EN_ORDEN.every(t => ya[t] === ESPERADO[t]) && ya.ediciones === 0 && ya.propuestas === 0, 'la base trae el fixture cargado y nada del equipo');

  /* 1. El equipo trabaja encima de lo importado (con la clave secreta, como un script de mantención). */
  const escribir = async (descripcion, pedido) => {
    const { error } = await pedido;
    if (error) throw new Error(`no pude preparar "${descripcion}" (código ${error.code || error.status})`);
  };
  // Dos personas con trabajo del equipo encima: una que la carga no toca y otra que SÍ actualiza (ella y su cuenta
  // cambian en la variante 1). La segunda es la que prueba que un upsert no borra las columnas del equipo.
  const CON_TRABAJO = ['sint-sc-0000', VARIANTE_1.conSeguidoresNuevos];
  for (const id of CON_TRABAJO) {
    await escribir('personalidad y foto', cliente.from('personas').update({ personalidad: ['cercana', 'humor'], foto: `personas/${id}.webp` }).eq('id', id));
    await escribir('audiencia manual', cliente.from('cuentas').update({ audiencia_manual: { muj: '60', paises: 'Chile 80, Perú 10' } }).eq('persona_id', id));
  }
  await escribir('edición', cliente.from('ediciones').insert({ persona_id: 'sint-sc-0001', campo: 'nombre', valor: 'Nombre editado por el equipo' }));
  await escribir('propuesta', cliente.from('propuestas').insert({ nombre: 'Propuesta del equipo', brief: { cli: 'Cliente Ficticio' }, seleccion: ['sint-sc-0002'] }));
  await escribir('persona manual', cliente.from('personas').insert({ id: 'man:ficticia', usuario: 'ficticia', usuario_norm: 'ficticia', nombre: 'Alta manual', tramo: 'Nano', seg: 10, origen: 'manual' }));
  await escribir('cuenta manual', cliente.from('cuentas').insert({ persona_id: 'man:ficticia', red: 'TIK_TOK', usuario: 'ficticia', usuario_norm: 'ficticia', seg: 10, tramo: 'Nano' }));
  await escribir('contacto manual', cliente.from('contactos').insert({ persona_id: 'man:ficticia', telefono: '+00 0 0000 0000' }));
  await escribir('campaña del equipo', cliente.from('campanas').insert({ id: 'camp-del-equipo', nombre: 'Campaña del equipo', origen: 'radar' }));
  await escribir('participación', cliente.from('campana_creadores').insert({ campana_id: 'camp-del-equipo', persona_id: CON_TRABAJO[0], piezas: 1 }));
  await escribir('despacho del equipo', cliente.from('despachos').insert({ archivo: 'del-equipo.xlsx', hoja: 'HOJA', nombre: 'Persona Ficticia', producto: 'Kit de prueba' }));
  await escribir('pieza con campaña', cliente.from('piezas').update({ campana_id: 'camp-del-equipo' }).eq('persona_id', 'sint-me-0000'));
  await escribir('configuración', cliente.from('config_equipo').update({ cfg: { costo_creador: 50000 }, noticias: [{ t: 'Noticia del equipo' }] }).eq('id', true));

  // Lo que el equipo escribió, tal como quedó en la base. Se vuelve a leer al final y tiene que ser idéntico.
  const delEquipo = async () => ({
    personalidadYFoto: (await leer('personas', ['id', 'personalidad', 'foto'])).filter(p => CON_TRABAJO.includes(p.id)),
    audienciaManual: (await leer('cuentas', ['persona_id', 'red', 'audiencia_manual'])).filter(c => CON_TRABAJO.includes(c.persona_id)),
    ediciones: await leer('ediciones'),
    propuestas: await leer('propuestas'),
    manual: [(await leer('personas')).filter(p => p.origen === 'manual'),
      (await leer('cuentas')).filter(c => c.persona_id === 'man:ficticia'),
      (await leer('contactos')).filter(c => c.persona_id === 'man:ficticia')],
    campanaDelEquipo: [(await leer('campanas')).filter(c => c.origen === 'radar'),
      (await leer('campana_creadores')).filter(c => c.campana_id === 'camp-del-equipo')],
    despachosDelEquipo: (await leer('despachos')).filter(d => d.archivo === 'del-equipo.xlsx'),
    piezaConCampana: (await leer('piezas', ['persona_id', 'campana_id'])).filter(p => p.persona_id === 'sint-me-0000'),
    config: (await leer('config_equipo', ['id', 'cfg', 'formulas', 'noticias', 'equipo', 'updated_by'])),
  });
  const equipoAntes = await delEquipo();
  ok(equipoAntes.personalidadYFoto.length === 2 && equipoAntes.personalidadYFoto.every(p => iguales(p.personalidad, ['cercana', 'humor']))
    && equipoAntes.manual[0].length === 1 && equipoAntes.propuestas.length === 1,
  'preparación: el equipo dejó su trabajo encima de lo importado, también sobre una persona que la carga va a actualizar');
  const conteosAntes = await contarTodas();
  const huellasAntes = await huellas();
  const versiones = Object.fromEntries((await leer('personas', ['id', 'version', 'updated_at'])).map(p => [p.id, [p.version, p.updated_at]]));

  /* 2. --dry-run con novedades: dice qué haría y no escribe nada. */
  let r = correr(['--archivo', archivo1, '--dry-run']);
  ok(r.codigo === 0, '--dry-run con novedades termina bien', `salida ${r.codigo}`);
  ok(iguales(await contarTodas(), conteosAntes), '--dry-run: los conteos de las 10 tablas son los mismos antes y después');
  const trasDryRun = await huellas();
  ok(tablasQueCambian(huellasAntes, trasDryRun).length === 0, '--dry-run: ninguna fila cambió, ni siquiera version o updated_at', tablasQueCambian(huellasAntes, trasDryRun).join(', '));

  /* 3. El plan exacto de la carga con novedades (en este mismo proceso, con la misma carga que usa el CLI). */
  const plan = (await importar({ datos: v1, base, dryRun: true })).plan;
  for (const t of TABLAS_EN_ORDEN) {
    const crea = CAMBIOS_VARIANTE_1.crea[t] ?? 0;
    const actualiza = CAMBIOS_VARIANTE_1.actualiza[t] ?? 0;
    ok(plan[t].crea === crea && plan[t].actualiza === actualiza && plan[t].igual === ESPERADO[t] - actualiza && plan[t].choques === 0,
      `plan de ${t}: crea ${crea}, actualiza ${actualiza}, el resto igual`, `crea ${plan[t].crea}, actualiza ${plan[t].actualiza}, igual ${plan[t].igual}`);
  }

  /* 4. La carga con novedades, de verdad. */
  r = correr(['--archivo', archivo1]);
  ok(r.codigo === 0 && /la base coincide con el JSON en las 8 tablas/.test(r.salida), 'la carga con novedades termina bien y la verificación cuadra', `salida ${r.codigo}`);

  const equipoDespues = await delEquipo();
  for (const parte of Object.keys(equipoAntes)) {
    ok(iguales(equipoAntes[parte], equipoDespues[parte]), `no tocó lo del equipo: ${parte}`);
  }

  const c = await contarTodas();
  console.log(`# después de la carga con novedades: ${lineaDeConteos(c)}`);
  const esperados = {
    personas: ESPERADO.personas + CAMBIOS_VARIANTE_1.crea.personas + 1, cuentas: ESPERADO.cuentas + CAMBIOS_VARIANTE_1.crea.cuentas + 1,
    contactos: ESPERADO.contactos + CAMBIOS_VARIANTE_1.crea.contactos + 1, campanas: ESPERADO.campanas + 1,
    campana_creadores: ESPERADO.campana_creadores + 1, piezas: ESPERADO.piezas,
    despachos: ESPERADO.despachos + CAMBIOS_VARIANTE_1.crea.despachos + 1, config_equipo: 1, ediciones: 1, propuestas: 1 };
  for (const t of TODAS) ok(c[t] === esperados[t], `${t}: ${c[t]} filas, ${esperados[t]} esperadas (lo importado más lo del equipo)`);

  /* 5. Lo que sí cambia en el JSON, cambia; lo que no, no se toca. */
  const personas = await leer('personas', ['id', 'nombre', 'seg', 'version', 'updated_at', 'origen']);
  const persona = id => personas.find(p => p.id === id);
  const segNuevo = v1.personas.find(p => p.id === VARIANTE_1.conSeguidoresNuevos).seg;
  ok(persona(VARIANTE_1.conSeguidoresNuevos).seg === segNuevo, 'la persona con seguidores nuevos quedó con los del JSON');
  ok(persona(VARIANTE_1.conNombreNuevo).nombre === v1.personas.find(p => p.id === VARIANTE_1.conNombreNuevo).nom, 'la persona renombrada quedó con el nombre del JSON');
  ok(VARIANTE_1.nuevas.every(id => persona(id)?.origen === 'import'), 'las 5 personas nuevas se crearon, de origen import');
  for (const id of [VARIANTE_1.conSeguidoresNuevos, VARIANTE_1.conNombreNuevo]) {
    ok(persona(id).version === versiones[id][0] + 1, `${id}: su versión subió en 1 (cambió de verdad)`);
  }
  const sinCambio = personas.filter(p => versiones[p.id] && ![VARIANTE_1.conSeguidoresNuevos, VARIANTE_1.conNombreNuevo].includes(p.id));
  ok(sinCambio.length === ESPERADO.personas - 2 + 1 && sinCambio.every(p => p.version === versiones[p.id][0] && p.updated_at === versiones[p.id][1]),
    'las demás personas quedaron exactamente igual: misma versión y mismo updated_at', `${sinCambio.length} personas`);
  ok(v0.personas.length + 5 === v1.personas.length, 'el fixture con novedades trae 5 plantillas más');

  /* 6. Una carga más: la base ya está al día. */
  r = correr(['--archivo', archivo1, '--sin-cambios']);
  ok(r.codigo === 0 && /la base ya estaba al día \(0 cambios\)/.test(r.salida), 'una carga más reporta 0 cambios');
  ok(iguales(equipoAntes, await delEquipo()), 'y lo del equipo sigue intacto');
  terminar();
};

/* ---------- cruce <fixture> (S94) ---------- */
// Con el fixture ya cargado: el equipo arma en el Radar una campaña de agosto con la keyword "sintetico" y la cuenta de
// la marca "cuenta_ficticia", con tres creadores en "Aceptó" y dos piezas comprometidas. Dos publicaciones del export
// quedan sin campaña (como las que trae una carga nueva). Al importar, el cruce las asigna (por su hashtag), deja
// publicada la pieza comprometida del primero, cuenta la del segundo como vencida sin post y marca "Sin #ad" las dos
// publicaciones (su texto no declara la publicidad). Importar otra vez no cambia nada.
const comandoCruce = async archivo => {
  const CAMP = 'camp-s94-cruce';
  const [A, B, C] = ['sint-me-0001', 'sint-me-0002', 'sint-me-0003'];
  const escribir = async (descripcion, pedido) => {
    const { error } = await pedido;
    if (error) throw new Error(`no pude preparar "${descripcion}" (código ${error.code || error.status})`);
  };
  await escribir('campaña', cliente.from('campanas').insert({ id: CAMP, nombre: 'Campaña del cruce', origen: 'radar', tipo: 'campana',
    desde: '2026-08-01', hasta: '2026-08-31', extra: { keywords: ['sintetico'], cuentas_marca: ['cuenta_ficticia'] } }));
  try {
    await escribir('creadores', cliente.from('campana_creadores').insert([A, B, C].map(persona_id =>
      ({ campana_id: CAMP, persona_id, piezas: 1, extra: { estado: 'acepto' } }))));
    await escribir('piezas comprometidas', cliente.from('piezas_plan').insert([
      { campana_id: CAMP, persona_id: A, red: 'INSTA', formato: 'Reel', fecha: '2026-08-03' },
      { campana_id: CAMP, persona_id: B, red: 'INSTA', formato: 'Reel', fecha: '2026-08-05' },
    ]));
    await escribir('publicaciones sin campaña', cliente.from('piezas').update({ campana_id: null }).in('persona_id', [A, C]));
    const piezasDe = async () => (await leer('piezas', ['id', 'persona_id', 'campana_id', 'extra'])).filter(p => [A, B, C].includes(p.persona_id));
    const planDe = async () => (await leer('piezas_plan', ['id', 'persona_id', 'estado', 'pieza_id'])).filter(p => [A, B].includes(p.persona_id));
    ok((await piezasDe()).filter(p => p.persona_id !== B).every(p => p.campana_id === null && p.extra?.texto),
      'preparación: las publicaciones de A y C están sin campaña y traen su texto (extra.texto)');

    let r = correr(['--archivo', archivo]);
    ok(r.codigo === 0, 'la carga termina bien', `salida ${r.codigo}`);
    ok(/Cruce con las campañas: 2 publicaciones asignadas \(1 pieza comprometida quedó publicada\)/.test(r.salida),
      'la salida dice lo que hizo el cruce, con conteos');
    const piezas = await piezasDe();
    ok(piezas.filter(p => p.persona_id !== B).every(p => p.campana_id === CAMP), 'las dos publicaciones quedaron en la campaña (por su hashtag)');
    const plan = await planDe();
    const pa = plan.find(p => p.persona_id === A), pb = plan.find(p => p.persona_id === B);
    ok(pa?.estado === 'publicada' && piezas.some(p => p.id === pa.pieza_id && p.persona_id === A), 'la pieza comprometida de A quedó publicada con su post');
    ok(pb?.estado === 'pendiente', 'la de B sigue pendiente: vencida sin post');
    const pc = piezas.find(p => p.persona_id === C);
    ok(pc?.extra?.chequeo?.divulga === false && pc.extra.chequeo.hashtag === true && pc.extra.chequeo.mencion === true,
      'la publicación de C quedó "Sin #ad" (con el hashtag y la mención de la marca)');
    const corridas = await leer('importaciones', ['id', 'detalle']);
    const cruce = corridas[corridas.length - 1]?.detalle?.cruce;
    ok(iguales(cruce?.por_campana?.[CAMP], { asignadas: 2, publicadas: 1, dudosas: 0, vencidas_sin_post: 1, sin_divulgacion: 2,
      sin_hashtag: 0, sin_mencion: 0 }), 'importaciones.detalle.cruce guarda el resumen de la campaña (solo conteos)', JSON.stringify(cruce?.por_campana?.[CAMP]));

    const antes = huella([await piezasDe(), await planDe()]);
    r = correr(['--archivo', archivo, '--sin-cambios']);
    ok(r.codigo === 0, 'importar otra vez termina bien, con 0 cambios');
    ok(huella([await piezasDe(), await planDe()]) === antes, 'importar otra vez no cambia ninguna publicación ni pieza comprometida');
  } finally {
    await cliente.from('campanas').delete().eq('id', CAMP);
  }
  terminar();
};

/* ---------- ---------- */
const [comando, ...resto] = process.argv.slice(2);
try {
  if (comando === 'contar') await comandoContar(resto[0]);
  else if (comando === 'barreras' && resto[0]) await comandoBarreras(resto[0]);
  else if (comando === 'equipo' && resto[1]) await comandoEquipo(resto[0], resto[1]);
  else if (comando === 'cruce' && resto[0]) await comandoCruce(resto[0]);
  else { console.error('Uso: prueba-ci.mjs contar vacio|esperado · barreras <fixture> · equipo <fixture0> <fixture1> · cruce <fixture>'); process.exit(2); }
} catch (error) {
  // El mensaje de un error inesperado podría citar datos: aquí solo hay datos sintéticos, pero se mantiene la regla.
  console.error(`La prueba se interrumpió: ${error.name}: ${error.message}`);
  process.exit(1);
}
