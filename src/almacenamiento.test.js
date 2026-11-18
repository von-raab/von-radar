// Quién puede tocar el almacenamiento del navegador en src/ (la misma lista que revisa el E2E de S19, acá sin
// Supabase local). localStorage: el store de las preferencias (ui/store.js) y lo que corre antes del login, que no
// importa ui/: diseno.js (la versión A|B y el tema), inactividad.js (S76) y datos/cliente.js (S82: la sesión, la
// casilla "Mantener mi sesión iniciada" y sus marcas). sessionStorage: datos/cliente.js, para la sesión de quien
// entra sin mantenerla, y el store de la pestaña (ui/store.js: storePestana, la vista a la que vuelve "Reintentar" tras
// recargar, 2026-11-18). Como el E2E, cuenta también los comentarios: fuera de esos archivos ni se nombran.
import { test, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const RAIZ = import.meta.dirname;
const archivos = dir => readdirSync(dir).flatMap(n => {
  const ruta = join(dir, n);
  return statSync(ruta).isDirectory() ? archivos(ruta) : /\.js$/.test(n) && !/\.test\.js$/.test(n) ? [ruta] : [];
});
const con = palabra => archivos(RAIZ).filter(r => !r.endsWith(join('ui', 'kal.js')) && readFileSync(r, 'utf8').includes(palabra))
  .map(r => relative(RAIZ, r).split(sep).join('/')).sort();

test('localStorage solo aparece en el store, diseno.js, inactividad.js y datos/cliente.js', () => {
  expect(con('localStorage')).toEqual(['datos/cliente.js', 'diseno.js', 'inactividad.js', 'ui/store.js']);
});

test('sessionStorage solo aparece en datos/cliente.js y el store', () => {
  expect(con('sessionStorage')).toEqual(['datos/cliente.js', 'ui/store.js']);
});
