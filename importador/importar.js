#!/usr/bin/env node
/* ===== IMPORTADOR DEL RADAR =====
   Carga a Supabase el JSON que hoy vive en el repo. Corre en local, con la clave secreta del
   `.env`; nunca en el navegador y nunca en un PR.

     node importar.js --dry-run     cuenta qué cambiaría, sin escribir nada
     node importar.js               carga de verdad y verifica los conteos al terminar

   Sale con error si los conteos de la base no cuadran con los del JSON. */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { leerDatos } from './leer-datos.js';
import { mapear } from './mapeo.js';
import { cargar, verificar } from './cargar.js';
import { crearCliente, repositorioSupabase } from './supabase.js';
import { parsearArgs, lineasInforme, lineasVerificacion, revisarDondeCorre } from './cli.js';

const log = (...x) => console.log(...x);

async function principal(argv, entorno) {
  const opciones = parsearArgs(argv);
  revisarDondeCorre(entorno, opciones);

  const env = join(import.meta.dirname, '.env');
  if (existsSync(env)) process.loadEnvFile(env);

  const raiz = resolve(import.meta.dirname, opciones.raiz);
  log(`Leyendo los datos de ${raiz}`);
  const filas = mapear(leerDatos(raiz));
  log('Filas que salen del JSON:');
  Object.entries(filas.conteos).forEach(([t, n]) => log(`  ${t}: ${n}`));

  const repositorio = repositorioSupabase(crearCliente({ ...entorno, ...process.env }));

  log(opciones.dryRun ? '\nEnsayo (--dry-run): no se escribe nada.' : '\nCargando…');
  const informe = await cargar(repositorio, filas, { dryRun: opciones.dryRun });
  lineasInforme(informe, opciones).forEach(l => log(l));

  if (opciones.dryRun) return 0;

  log('\nVerificación — conteos del JSON contra conteos de la base:');
  const { cuadra, detalle } = await verificar(repositorio, filas);
  lineasVerificacion(detalle).forEach(l => log(l));
  if (!cuadra) {
    console.error('\nLos conteos no cuadran: la carga quedó incompleta. Revisa las tablas ' +
                  'marcadas y vuelve a correr el importador.');
    return 1;
  }
  log('\nListo: la base quedó igual que el JSON.');
  return 0;
}

process.exitCode = await principal(process.argv.slice(2), process.env).catch(e => {
  console.error('\n' + e.message);
  return 1;
});
