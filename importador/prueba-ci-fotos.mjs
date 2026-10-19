// Prueba de la carga de fotos de Lefty (S24) contra el Supabase LOCAL de la CI. La corre el job `importador` de
// .github/workflows/supabase.yml DESPUÉS de cargar el fixture sintético: levanta un servidor de imágenes en este mismo
// equipo, arma un export sintético (csv) con esas URLs y corre `npm run importar -- --fuente lefty-fotos` como lo corre
// el usuario (otro proceso). Comprueba lo que la base falsa de Vitest no puede: Storage y personas.foto de verdad.
//
//   node importador/prueba-ci-fotos.mjs
//
// Usa SUPABASE_URL y SUPABASE_SECRET_KEY del entorno. Todo es inventado. Solo imprime conteos y nombres de pruebas.
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { crearCliente } from './base.js';
import { esLocal } from './entorno.js';
import { rutaFoto } from '../src/calculo/fotos.js';

const IMPORTAR = fileURLToPath(new URL('./importar.js', import.meta.url));
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: clave } = process.env;
if (!url || !clave) { console.error('Faltan SUPABASE_URL y SUPABASE_SECRET_KEY en el entorno.'); process.exit(2); }
if (!esLocal(url)) { console.error('Esta prueba solo corre contra el Supabase local.'); process.exit(2); }
const cliente = crearCliente(url, clave);

let n = 0;
let fallas = 0;
const ok = (cond, desc, detalle = '') => {
  n += 1;
  if (cond) console.log(`ok ${n} - ${desc}`);
  else { fallas += 1; console.log(`not ok ${n} - ${desc}${detalle ? `  (${detalle})` : ''}`); }
};

/* ---------- el servidor de imágenes: 3 formatos distintos, con un contador de pedidos ---------- */
const lienzo = (ancho, alto, fondo) => sharp({ create: { width: ancho, height: alto, channels: 3, background: fondo } });
const imagenes = {
  '/a.png': ['image/png', await lienzo(640, 480, '#d33').png().toBuffer()],
  '/b.jpg': ['image/jpeg', await lienzo(300, 300, '#3d3').jpeg().toBuffer()],
  '/c.webp': ['image/webp', await lienzo(900, 450, '#33d').webp().toBuffer()],
  '/d.png': ['image/png', await lienzo(200, 200, '#dd3').png().toBuffer()],
};
let pedidos = 0;
const servidor = createServer((req, res) => {
  pedidos += 1;
  const img = imagenes[req.url];
  if (!img) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': img[0] });
  res.end(img[1]);
});
await new Promise(r => servidor.listen(0, '127.0.0.1', r));
const origen = `http://127.0.0.1:${servidor.address().port}`;

const correr = args => new Promise(resolver => {
  // CI=true siempre: las barreras de la CI tienen que estar activas también si esto corre en otro lado.
  const p = spawn(process.execPath, [IMPORTAR, ...args], { env: { ...process.env, CI: 'true' } });
  let salida = '';
  p.stdout.on('data', d => { salida += d; });
  p.stderr.on('data', d => { salida += d; });
  p.on('close', codigo => { process.stdout.write(salida); resolver({ codigo, salida }); });
});

const dir = mkdtempSync(join(tmpdir(), 'lefty-fotos-ci-'));
try {
  /* ---------- 4 personas del fixture, cada una con una cuenta de Instagram o TikTok ---------- */
  const { data: cuentas, error } = await cliente.from('cuentas').select('persona_id, red, usuario_norm, personas!inner(foto)')
    .in('red', ['INSTA', 'TIK_TOK']).is('personas.foto', null).order('id').limit(400);
  if (error) throw new Error(`no pude leer las cuentas (código ${error.code})`);
  const elegidas = [];
  for (const c of cuentas) if (!elegidas.some(e => e.persona_id === c.persona_id)) elegidas.push(c);
  if (elegidas.length < 4) throw new Error('el fixture no trae 4 personas con cuenta de Instagram o TikTok');
  const [a, b, c, manual] = elegidas;
  const RED = { INSTA: 'Instagram', TIK_TOK: 'TikTok' };
  const filas = [
    [a, '/a.png'], [b, '/b.jpg'], [c, '/c.webp'], [manual, '/d.png'],
    [{ red: 'INSTA', usuario_norm: 'cuenta_que_no_existe_en_el_radar' }, '/a.png'],
  ];
  const archivo = join(dir, 'export-lefty.csv');
  writeFileSync(archivo, ['Network,Username,Profile picture',
    ...filas.map(([x, ruta]) => `${RED[x.red]},@${x.usuario_norm},${origen}${ruta}`)].join('\n'));

  // La que el equipo puso a mano: ya tiene una foto y no se pisa.
  const FOTO_MANUAL = 'personas/puesta-a-mano.webp';
  const { error: e1 } = await cliente.from('personas').update({ foto: FOTO_MANUAL }).eq('id', manual.persona_id);
  if (e1) throw new Error(`no pude marcar la foto manual (código ${e1.code})`);

  const fotoDe = async id => (await cliente.from('personas').select('foto').eq('id', id).single()).data?.foto ?? null;
  const objetos = async () => (await cliente.storage.from('fotos').list('personas', { limit: 100 })).data?.map(o => o.name) ?? [];
  const nombres = [a, b, c].map(x => rutaFoto(x.persona_id).split('/')[1]);

  /* ---------- --dry-run: no descarga ni escribe ---------- */
  let r = await correr(['--fuente', 'lefty-fotos', '--archivo', archivo, '--dry-run']);
  ok(r.codigo === 0, '--dry-run sale con 0');
  ok(pedidos === 0, '--dry-run no descarga ninguna imagen', `pedidos=${pedidos}`);
  ok((await objetos()).length === 0, '--dry-run no sube nada a Storage');
  ok(!(await fotoDe(a.persona_id)) && !(await fotoDe(b.persona_id)) && !(await fotoDe(c.persona_id)), '--dry-run no toca personas.foto');
  ok(/se subirían\s+3/.test(r.salida) && /saltadas\s+1/.test(r.salida) && /sin calce\s+1/.test(r.salida), '--dry-run cuenta 3 por subir, 1 saltada y 1 sin calce');

  /* ---------- primera corrida: sube 3 ---------- */
  r = await correr(['--fuente', 'lefty-fotos', '--archivo', archivo]);
  ok(r.codigo === 0, 'la carga sale con 0');
  ok(/subidas\s+3/.test(r.salida) && /fallidas\s+0/.test(r.salida) && /saltadas\s+1/.test(r.salida) && /calzadas\s+4/.test(r.salida), 'la carga sube 3, salta 1, falla 0 y calza 4');
  ok(pedidos === 3, 'se descargaron 3 imágenes (la puesta a mano y la sin calce no)', `pedidos=${pedidos}`);
  const guardadas = await Promise.all([a, b, c].map(x => fotoDe(x.persona_id)));
  ok(guardadas.every((f, i) => f === rutaFoto([a, b, c][i].persona_id)), 'personas.foto guarda la ruta personas/<id>.webp de cada una');
  ok(JSON.stringify((await objetos()).sort()) === JSON.stringify([...nombres].sort()), 'Storage tiene exactamente esas 3 fotos');
  let medidas = [];
  for (const x of [a, b, c]) {
    const { data } = await cliente.storage.from('fotos').download(rutaFoto(x.persona_id));
    const meta = data ? await sharp(Buffer.from(await data.arrayBuffer())).metadata() : {};
    medidas.push(`${meta.format}:${meta.width}x${meta.height}`);
  }
  ok(medidas.every(m => m === 'webp:256x256'), 'las 3 fotos quedaron en webp de 256x256', medidas.join(' '));
  ok(await fotoDe(manual.persona_id) === FOTO_MANUAL, 'la foto puesta a mano no se pisó');
  ok(!/[@]|cuenta_que_no_existe|127\.0\.0\.1/.test(r.salida.replace(/^ {2}destino.*$/m, '')) && !r.salida.includes(a.usuario_norm), 'lo que imprime no trae usuarios ni URLs');

  /* ---------- segunda corrida: no vuelve a subir nada ---------- */
  const pedidosAntes = pedidos;
  r = await correr(['--fuente', 'lefty-fotos', '--archivo', archivo]);
  ok(r.codigo === 0 && /subidas\s+0/.test(r.salida) && /saltadas\s+4/.test(r.salida), 'la segunda corrida sube 0 y salta las 4');
  ok(pedidos === pedidosAntes, 'la segunda corrida no descarga nada', `pedidos=${pedidos - pedidosAntes}`);
  ok((await objetos()).length === 3, 'Storage sigue con 3 fotos');

  /* ---------- --reemplazar: sobrescribe también la puesta a mano ---------- */
  r = await correr(['--fuente', 'lefty-fotos', '--archivo', archivo, '--reemplazar']);
  ok(r.codigo === 0 && /subidas\s+4/.test(r.salida), '--reemplazar sube las 4');
  ok(await fotoDe(manual.persona_id) === rutaFoto(manual.persona_id), '--reemplazar pisa la foto puesta a mano');
  ok((await objetos()).length === 4, 'Storage queda con 4 fotos');
} finally {
  servidor.closeAllConnections();
  await new Promise(r => servidor.close(r));
  rmSync(dir, { recursive: true, force: true });
}

console.log(`1..${n}`);
if (fallas) { console.error(`${fallas} de ${n} comprobaciones fallaron.`); process.exit(1); }
console.log(`Las ${n} comprobaciones pasaron.`);
