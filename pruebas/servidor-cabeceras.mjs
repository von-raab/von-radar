// Servidor estático de dist/ que aplica las mismas cabeceras que Vercel.
//
// Las lee de vercel.json -- el archivo de verdad, el que Vercel usa -- y no del módulo que
// lo genera: así el test comprueba lo que se va a desplegar, no una copia paralela.
//
//   node pruebas/servidor-cabeceras.mjs <puerto>
//
// Lo levanta Playwright para el proyecto "cabeceras" (ver playwright.config.mjs).

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(RAIZ, 'dist');

const config = JSON.parse(readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8'));

// Vercel trata `source` como un patrón de ruta; las que usamos son expresiones regulares
// completas ("/(.*)"), así que alcanza con anclarlas.
const reglas = (config.headers || []).map((r) => ({
  patron: new RegExp(`^${r.source}$`),
  headers: r.headers,
}));

export const cabecerasPara = (ruta) => reglas
  .filter((r) => r.patron.test(ruta))
  .flatMap((r) => r.headers);

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const archivoDe = (ruta) => {
  // Nada de subir por el árbol: solo se sirve lo que hay dentro de dist/.
  const destino = path.join(DIST, path.normalize(decodeURIComponent(ruta)));
  if (!destino.startsWith(DIST)) return null;
  if (existsSync(destino) && statSync(destino).isDirectory()) {
    return archivoDe(path.join(ruta, 'index.html'));
  }
  return existsSync(destino) ? destino : null;
};

const servidor = createServer((req, res) => {
  const ruta = new URL(req.url, 'http://localhost').pathname;
  const archivo = archivoDe(ruta === '/' ? '/index.html' : ruta);

  for (const { key, value } of cabecerasPara(ruta)) res.setHeader(key, value);

  if (!archivo) {
    res.writeHead(404, { 'content-type': TIPOS['.txt'] });
    res.end('no está\n');
    return;
  }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(archivo)] || 'application/octet-stream' });
  res.end(readFileSync(archivo));
});

const puerto = Number(process.argv[2]);
if (!puerto) throw new Error('falta el puerto: node pruebas/servidor-cabeceras.mjs <puerto>');
servidor.listen(puerto, '127.0.0.1', () => {
  console.log(`cabeceras: sirviendo dist/ en http://127.0.0.1:${puerto}`);
});
