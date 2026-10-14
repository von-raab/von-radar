/* ===== LEER LOS DATOS DE ORIGEN =====
   Mientras S12 no mueva el JSON a `src/datos/datos.json`, los datos viven en el
   `<script id="datos">` de `index.html`. El importador acepta los dos, en ese orden. */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const RE_DATOS = /<script id="datos"[^>]*>([\s\S]*?)<\/script>/;

export function leerDatos(raiz) {
  const suelto = join(raiz, 'src', 'datos', 'datos.json');
  if (existsSync(suelto)) return JSON.parse(readFileSync(suelto, 'utf8'));

  const html = join(raiz, 'index.html');
  if (existsSync(html)) {
    const m = RE_DATOS.exec(readFileSync(html, 'utf8'));
    if (m) return JSON.parse(m[1]);
  }
  throw new Error(`No encontré los datos: ni ${suelto} ni un <script id="datos"> en ${html}.`);
}
