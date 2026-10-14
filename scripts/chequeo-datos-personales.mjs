#!/usr/bin/env node
// Chequeo de datos personales (S23).
//
// Falla si un archivo versionado es un archivo de datos de origen, o si trae un RUT, un correo o
// un teléfono que parezcan reales. La CI lo corre en cada push y en cada PR.
//
//   node scripts/chequeo-datos-personales.mjs            revisa todo lo versionado (lo que usa la CI)
//   node scripts/chequeo-datos-personales.mjs a.csv b.md revisa solo esos archivos
//
// Nunca imprime lo que encuentra, solo cuántas coincidencias hay y en qué archivo: el informe de
// una fuga no puede ser otra fuga (ver CLAUDE.md, "Datos personales").

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ===== ARCHIVOS QUE NO SE REVISAN POR DENTRO ===== */

// Binarios: no tiene sentido buscarles texto. Ojo: que un PNG pase el chequeo no significa que sea
// inofensivo, una captura de pantalla puede mostrar datos personales. Eso se mira a ojo.
const BINARIOS = /\.(png|jpe?g|gif|webp|avif|ico|pdf|zip|gz|woff2?|ttf|otf|eot|mp4|mp3|docx?|pptx?)$/i;

/* ===== ARCHIVOS DE DATOS DE ORIGEN ===== */

// Planillas y volcados: el importador los lee desde una ruta fuera del repo, configurada en .env.
// Si uno aparece versionado, da igual lo que traiga adentro: no va acá.
const EXT_DE_DATOS = /\.(xlsx|xls|csv|tsv)$/i;
const RUTAS_DE_DATOS = [/(^|\/)datos\/[^/]+\.json$/i, /(^|\/)src\/datos\//i];

/* ===== QUÉ SE CONSIDERA DATO PERSONAL ===== */

// RUT chileno con puntos y guion, como vienen en las planillas de despacho.
const RUT = /\b\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b/g;

// Dígito verificador por módulo 11. Se exige que cuadre para no marcar los RUT de relleno que la UI
// y los docs usan como ejemplo (12.345.678-9 no es de nadie y no debe frenar la CI).
const dvDe = (numero) => {
  let suma = 0, mult = 2;
  for (const d of [...numero.replace(/\./g, '')].reverse()) {
    suma += Number(d) * mult;
    mult = mult === 7 ? 2 : mult + 1;
  }
  const resto = 11 - (suma % 11);
  return resto === 11 ? '0' : resto === 10 ? 'K' : String(resto);
};

const rutValido = (texto) => {
  const [numero, dv] = texto.split('-');
  return dv.toUpperCase() === dvDe(numero);
};

const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

// Celulares chilenos como los guarda el Radar: 11 dígitos, 569 y ocho más.
const TELEFONO = /\b569\d{8}\b/g;

// Lo que sí puede estar versionado, con su razón. Si aparece algo nuevo el chequeo falla: agrégalo
// acá solo si es de relleno o del equipo, nunca para silenciar un dato real.
const DOMINIOS_DEL_EQUIPO = new Set(['vonraab.com']);
const EMAILS_DE_RELLENO = new Set([
  'hola@correo.cl',     // ejemplo de la ayuda de importación, en index.html
  'alguien@ejemplo.cl', // placeholder de pruebas/seguridad-enlaces.spec.mjs
]);
const TELEFONOS_DE_RELLENO = new Set(['56912345678']); // mismo ejemplo de la ayuda de importación

const REGLAS = [
  {
    nombre: 'RUT válido',
    contar: (texto) => (texto.match(RUT) || []).filter(rutValido).length,
  },
  {
    nombre: 'email',
    contar: (texto) => (texto.match(EMAIL) || []).filter((e) => {
      const correo = e.toLowerCase();
      return !EMAILS_DE_RELLENO.has(correo) && !DOMINIOS_DEL_EQUIPO.has(correo.split('@')[1]);
    }).length,
  },
  {
    nombre: 'teléfono',
    contar: (texto) => (texto.match(TELEFONO) || []).filter((t) => !TELEFONOS_DE_RELLENO.has(t)).length,
  },
];

/* ===== REVISIÓN ===== */

// Mientras el Radar siga siendo un solo archivo, index.html carga los datos desde
// <script id="datos">: ese bloque es la excepción conocida y se saca antes de buscar. El resto del
// archivo sí se revisa, así que pegar un correo real en el JS o en el HTML sí falla. Cuando los
// datos pasen a Supabase (S17/S18) el bloque desaparece y la excepción deja de aplicar sola: no hay
// nada que acordarse de borrar acá.
const BLOQUE_DE_DATOS = /<script id="datos"[^>]*>[\s\S]*?<\/script>/;

const textoDe = (relativa, crudo) =>
  relativa === 'index.html' ? crudo.replace(BLOQUE_DE_DATOS, '') : crudo;

const esArchivoDeDatos = (relativa) =>
  EXT_DE_DATOS.test(relativa) || RUTAS_DE_DATOS.some((r) => r.test(relativa));

const revisar = (ruta) => {
  const relativa = ruta.startsWith(RAIZ + path.sep) ? path.relative(RAIZ, ruta) : ruta;
  const enRepo = relativa.split(path.sep).join('/');

  if (esArchivoDeDatos(enRepo)) return { archivo: enRepo, hallazgos: ['archivo de datos de origen'] };
  if (BINARIOS.test(enRepo)) return null;

  let crudo;
  try {
    crudo = fs.readFileSync(ruta, 'utf8');
  } catch {
    return null; // borrado en el árbol de trabajo, o ilegible: no hay nada que revisar
  }

  const texto = textoDe(enRepo, crudo);
  const hallazgos = REGLAS
    .map(({ nombre, contar }) => ({ nombre, n: contar(texto) }))
    .filter(({ n }) => n > 0)
    .map(({ nombre, n }) => `${n} ${n === 1 ? 'coincidencia' : 'coincidencias'} de ${nombre}`);

  return hallazgos.length ? { archivo: enRepo, hallazgos } : null;
};

const versionados = () =>
  execFileSync('git', ['ls-files', '-z'], { cwd: RAIZ, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
    .split('\0')
    .filter(Boolean)
    .map((r) => path.join(RAIZ, r));

const pedidos = process.argv.slice(2);
const archivos = pedidos.length ? pedidos.map((r) => path.resolve(r)) : versionados();
const sucios = archivos.map(revisar).filter(Boolean);

if (!sucios.length) {
  console.log(`Chequeo de datos personales: ${archivos.length} archivos revisados, sin hallazgos.`);
  process.exit(0);
}

console.log('Chequeo de datos personales: hay datos que no pueden estar versionados.\n');
for (const { archivo, hallazgos } of sucios) {
  console.log(`  ${archivo}`);
  for (const h of hallazgos) console.log(`    - ${h}`);
}
console.log(`\n${sucios.length} ${sucios.length === 1 ? 'archivo' : 'archivos'} con hallazgos.`);
console.log('No se imprime lo encontrado: míralo en tu copia local y sácalo del repo.');
process.exit(1);
