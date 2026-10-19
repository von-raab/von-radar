// La carga de fotos de Lefty (S24) contra un servidor de imágenes local y una base falsa. Todo sintético.
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'node:http';
import sharp from 'sharp';
import { cargarFotos, procesarImagen } from './fotos-lefty.js';

let servidor;
let origen;
let pedidos;
let fallosPendientes;
const png = (ancho, alto, color) => sharp({ create: { width: ancho, height: alto, channels: 3, background: color } }).png().toBuffer();
const ruidoso = () => sharp(Buffer.from(Array.from({ length: 1200 * 1200 * 3 }, () => Math.floor(Math.random() * 256))), { raw: { width: 1200, height: 1200, channels: 3 } }).png().toBuffer();

beforeAll(async () => {
  const imagenes = { '/roja.png': await png(600, 300, '#ff0000'), '/verde.png': await png(100, 100, '#00ff00') };
  servidor = createServer((req, res) => {
    pedidos.push(req.url);
    if (req.url === '/texto') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<p>hola</p>'); }
    if (req.url === '/vencida') { res.writeHead(403); return res.end(); }
    if (req.url === '/rota.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end('no es png'); }
    if (req.url === '/lenta') return undefined; // nunca responde
    if (req.url === '/intermitente.png') {
      if (fallosPendientes > 0) { fallosPendientes -= 1; res.writeHead(503); return res.end(); }
      res.writeHead(200, { 'content-type': 'image/png' }); return res.end(imagenes['/roja.png']);
    }
    const img = imagenes[req.url];
    if (!img) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'image/png' });
    return res.end(img);
  });
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  origen = `http://127.0.0.1:${servidor.address().port}`;
});
afterAll(async () => { servidor.closeAllConnections(); await new Promise(r => servidor.close(r)); });

/** Una base falsa con la interfaz que usa la carga: leer, subirFoto y actualizarPorId. */
const baseFalsa = ({ personas, cuentas }) => {
  const subidos = new Map();
  return {
    subidos,
    personas,
    async leer(tabla) { return (tabla === 'personas' ? personas : cuentas).map(f => ({ ...f })); },
    async subirFoto(ruta, bytes) { subidos.set(ruta, bytes); },
    async actualizarPorId(tabla, id, valores) { Object.assign(personas.find(p => p.id === id), valores); },
  };
};
const escenario = () => baseFalsa({
  personas: [
    { id: 'ig:ana', foto: null, updated_by: null },
    { id: 'ig:beto', foto: null, updated_by: null },
    { id: 'ig:carla', foto: null, updated_by: null },
    { id: 'ig:manual', foto: 'personas/manual.webp', updated_by: 'u-1' },
    { id: 'ig:sin', foto: null, updated_by: null },
  ],
  cuentas: ['ana', 'beto', 'carla', 'manual', 'sin'].map(u => ({ persona_id: `ig:${u}`, red: 'INSTA', usuario_norm: u })),
});
const fila = (usuario, ruta) => ({ red: 'INSTA', usuario, foto: `${origen}${ruta}` });
const FILAS = () => [fila('ana', '/roja.png'), fila('beto', '/verde.png'), fila('carla', '/roja.png'), fila('manual', '/verde.png'), fila('nadie', '/roja.png')];
const opciones = { log: () => {}, espera: async () => {}, timeoutMs: 400 };
const sinPedidos = () => { pedidos = []; fallosPendientes = 0; };

describe('procesarImagen', () => {
  test('achica a 256 px cuadrados y convierte a webp', async () => {
    const salida = await procesarImagen(await png(600, 300, '#ff0000'));
    const meta = await sharp(salida).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 256, 256]);
  });

  test('si el webp pasa de 512 KB, baja la calidad hasta que quepa', async () => {
    const salida = await procesarImagen(await ruidoso());
    expect(salida.length).toBeLessThanOrEqual(524288);
  });

  test('bytes que no son una imagen: falla con motivo "ilegible"', async () => {
    await expect(procesarImagen(Buffer.from('hola'))).rejects.toMatchObject({ motivo: 'ilegible' });
  });
});

describe('cargarFotos', () => {
  test('sube las calzadas, salta la foto puesta a mano y cuenta la que no calza', async () => {
    sinPedidos();
    const base = escenario();
    const r = await cargarFotos({ filas: FILAS(), base, ...opciones });
    expect(r).toMatchObject({ calzadas: 4, sinCalce: 1, subidas: 3, saltadas: 1, fallidas: 0, personasSinFoto: 1 });
    expect([...base.subidos.keys()].sort()).toEqual(['personas/ig_3a_ana.webp', 'personas/ig_3a_beto.webp', 'personas/ig_3a_carla.webp']);
    expect(base.personas.find(p => p.id === 'ig:ana').foto).toBe('personas/ig_3a_ana.webp');
    expect(base.personas.find(p => p.id === 'ig:manual').foto).toBe('personas/manual.webp');
    expect(pedidos).not.toContain('/nadie');
  });

  test('una segunda corrida no vuelve a descargar ni a subir nada', async () => {
    sinPedidos();
    const base = escenario();
    await cargarFotos({ filas: FILAS(), base, ...opciones });
    pedidos = [];
    const subidosAntes = base.subidos.size;
    const r = await cargarFotos({ filas: FILAS(), base, ...opciones });
    expect(r).toMatchObject({ subidas: 0, saltadas: 4, fallidas: 0 });
    expect(pedidos).toEqual([]);
    expect(base.subidos.size).toBe(subidosAntes);
  });

  test('--reemplazar sobrescribe también la foto puesta a mano', async () => {
    sinPedidos();
    const base = escenario();
    const r = await cargarFotos({ filas: FILAS(), base, reemplazar: true, ...opciones });
    expect(r).toMatchObject({ subidas: 4, saltadas: 0 });
    expect(base.personas.find(p => p.id === 'ig:manual').foto).toBe('personas/ig_3a_manual.webp');
  });

  test('--dry-run cuenta sin descargar ni subir', async () => {
    sinPedidos();
    const base = escenario();
    const r = await cargarFotos({ filas: FILAS(), base, dryRun: true, ...opciones });
    expect(r).toMatchObject({ calzadas: 4, sinCalce: 1, porSubir: 3, saltadas: 1, subidas: 0 });
    expect(pedidos).toEqual([]);
    expect(base.subidos.size).toBe(0);
    expect(base.personas.filter(p => p.foto).length).toBe(1);
  });

  test('--limite N prueba solo con las primeras N', async () => {
    sinPedidos();
    const base = escenario();
    const r = await cargarFotos({ filas: FILAS(), base, limite: 2, ...opciones });
    expect(r.subidas).toBe(2);
    expect(pedidos).toHaveLength(2);
  });

  test('cuenta las fallidas por motivo, sin nombres ni URLs: no es imagen, vencida, ilegible, lenta', async () => {
    sinPedidos();
    const base = baseFalsa({
      personas: ['a', 'b', 'c', 'd'].map(u => ({ id: `ig:${u}`, foto: null, updated_by: null })),
      cuentas: ['a', 'b', 'c', 'd'].map(u => ({ persona_id: `ig:${u}`, red: 'INSTA', usuario_norm: u })),
    });
    const filas = [fila('a', '/texto'), fila('b', '/vencida'), fila('c', '/rota.png'), fila('d', '/lenta')];
    const r = await cargarFotos({ filas, base, intentos: 1, ...opciones });
    expect(r).toMatchObject({ subidas: 0, fallidas: 4 });
    expect(r.motivos).toEqual({ no_imagen: 1, http: 1, ilegible: 1, timeout: 1 });
    expect(JSON.stringify(r)).not.toContain(origen);
    expect(base.subidos.size).toBe(0);
  });

  test('reintenta con espera cuando el servidor falla de forma pasajera', async () => {
    sinPedidos();
    fallosPendientes = 2;
    const esperas = [];
    const base = baseFalsa({
      personas: [{ id: 'ig:a', foto: null, updated_by: null }],
      cuentas: [{ persona_id: 'ig:a', red: 'INSTA', usuario_norm: 'a' }],
    });
    const r = await cargarFotos({ filas: [fila('a', '/intermitente.png')], base, ...opciones, espera: async ms => { esperas.push(ms); } });
    expect(r).toMatchObject({ subidas: 1, fallidas: 0 });
    expect(esperas).toHaveLength(2);
    expect(esperas[1]).toBeGreaterThan(esperas[0]);
  });

  test('un 404 no se reintenta', async () => {
    sinPedidos();
    const base = baseFalsa({
      personas: [{ id: 'ig:a', foto: null, updated_by: null }],
      cuentas: [{ persona_id: 'ig:a', red: 'INSTA', usuario_norm: 'a' }],
    });
    await cargarFotos({ filas: [fila('a', '/no-existe.png')], base, ...opciones });
    expect(pedidos).toEqual(['/no-existe.png']);
  });

  test('descarga con concurrencia limitada a 4', async () => {
    sinPedidos();
    let activas = 0;
    let maximo = 0;
    const usuarios = Array.from({ length: 12 }, (_, i) => `u${i}`);
    const base = baseFalsa({
      personas: usuarios.map(u => ({ id: `ig:${u}`, foto: null, updated_by: null })),
      cuentas: usuarios.map(u => ({ persona_id: `ig:${u}`, red: 'INSTA', usuario_norm: u })),
    });
    const subir = base.subirFoto;
    base.subirFoto = async (...a) => { activas += 1; maximo = Math.max(maximo, activas); await new Promise(r => setTimeout(r, 15)); await subir(...a); activas -= 1; };
    const r = await cargarFotos({ filas: usuarios.map(u => fila(u, '/verde.png')), base, ...opciones });
    expect(r.subidas).toBe(12);
    expect(maximo).toBeGreaterThan(1);
    expect(maximo).toBeLessThanOrEqual(4);
  });
});
