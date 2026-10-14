#!/usr/bin/env node
/* ===== ENSAYO COMPLETO, SIN SUPABASE =====
   Pasa los datos de verdad del repo por todo el camino del importador —leer, fundir, mapear,
   comparar, escribir— contra el repositorio en memoria, y lo corre dos veces. Sirve para ver los
   conteos reales y comprobar que la segunda corrida no cambia nada, sin levantar la base.

   No reemplaza la carga contra Supabase local: ahí se prueba además el esquema, las llaves
   foráneas y RLS. Esto prueba la lógica del importador a escala completa.

     node ensayo.js [--raiz=<ruta del repo>]

   Imprime solo nombres de tabla y números. */
import { resolve } from 'node:path';
import { leerDatos } from './leer-datos.js';
import { mapear } from './mapeo.js';
import { cargar, verificar } from './cargar.js';
import { repositorioMemoria } from './repositorio-memoria.js';
import { parsearArgs, lineasInforme, lineasVerificacion } from './cli.js';

const log = (...x) => console.log(...x);
const { raiz } = parsearArgs(process.argv.slice(2).filter(a => a !== '--dry-run'));

const filas = mapear(leerDatos(resolve(import.meta.dirname, raiz)));
const repositorio = repositorioMemoria();

log('Primera corrida:');
lineasInforme(await cargar(repositorio, filas)).forEach(l => log(l));

log('\nSegunda corrida con los mismos datos:');
const segunda = await cargar(repositorio, mapear(leerDatos(resolve(import.meta.dirname, raiz))));
lineasInforme(segunda).forEach(l => log(l));

log('\nVerificación:');
const { cuadra, detalle } = await verificar(repositorio, filas);
lineasVerificacion(detalle).forEach(l => log(l));

const cambios = Object.values(segunda).reduce((a, t) => a + t.nuevas + t.actualizadas, 0);
if (cambios || !cuadra) {
  console.error(`\nEl ensayo no salió limpio: ${cambios} cambios en la segunda corrida.`);
  process.exitCode = 1;
} else {
  log('\nListo: la segunda corrida no cambió nada y los conteos cuadran.');
}
