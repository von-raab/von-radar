import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// El chequeo que corre la CI (S23): ningún archivo versionado puede traer datos personales.
// Todo lo que se escribe acá es inventado. Nunca datos reales (ver CLAUDE.md, "Datos personales"):
// el RUT es de puros unos, con el dígito verificador que le toca para que el módulo 11 lo acepte, y
// el correo usa el TLD .invalid, que la RFC 2606 reserva justamente para que no exista.
//
// Van armados por pedazos a propósito: el chequeo también revisa este archivo, y tiene que
// considerarlos reales para que la prueba sirva. Escritos enteros, la CI fallaría sobre las pruebas
// de la CI.
const RUT_INVENTADO = ['11', '111', '111'].join('.') + '-1';
const EMAIL_INVENTADO = 'fulana.de.prueba' + '@' + 'correo.invalid';
const FILA_INVENTADA = `nombre;rut;email\nFulana de Prueba;${RUT_INVENTADO};${EMAIL_INVENTADO}\n`;

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHEQUEO = path.join(RAIZ, 'scripts', 'chequeo-datos-personales.mjs');

const correr = (...rutas) =>
  spawnSync(process.execPath, [CHEQUEO, ...rutas], { cwd: RAIZ, encoding: 'utf8' });

// Los archivos de prueba viven fuera del repo: así ni siquiera por accidente quedan versionados.
const archivoSuelto = (nombre, contenido) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-s23-'));
  const ruta = path.join(dir, nombre);
  fs.writeFileSync(ruta, contenido);
  return ruta;
};

test('el chequeo falla con un archivo que simula datos reales', async () => {
  const ruta = archivoSuelto('ficha-de-creadora.md', FILA_INVENTADA);
  const res = correr(ruta);

  expect(res.status).toBe(1);
  expect(res.stdout).toContain('ficha-de-creadora.md');
  expect(res.stdout).toContain('RUT');
  expect(res.stdout).toContain('email');
});

test('el chequeo cuenta las coincidencias sin imprimirlas', async () => {
  const ruta = archivoSuelto('ficha-de-creadora.md', FILA_INVENTADA);
  const res = correr(ruta);

  const salida = res.stdout + res.stderr;
  expect(salida).not.toContain(RUT_INVENTADO);
  expect(salida).not.toContain(EMAIL_INVENTADO);
  expect(salida).not.toContain('Fulana de Prueba');
});

test('el chequeo pasa con un archivo sin datos personales', async () => {
  const ruta = archivoSuelto('notas.md', '# Notas\n\nNada personal por acá.\n');
  const res = correr(ruta);

  expect(res.status).toBe(0);
});

test('un RUT de ejemplo con dígito verificador inválido no se marca', async () => {
  // El propio index.html usa 12.345.678-9 como texto de ayuda: no es de nadie y no debe frenar la CI.
  const ruta = archivoSuelto('ayuda.md', 'Escribe el RUT así: 12.345.678-9\n');
  const res = correr(ruta);

  expect(res.status).toBe(0);
});

test('el chequeo marca un archivo de datos por su nombre, aunque esté vacío', async () => {
  const ruta = archivoSuelto('planilla-de-despachos.xlsx', 'nada\n');
  const res = correr(ruta);

  expect(res.status).toBe(1);
  expect(res.stdout).toContain('archivo de datos');
});

test('los archivos versionados del repo pasan el chequeo', async () => {
  const res = correr();

  expect(res.stdout).toContain('sin hallazgos');
  expect(res.status).toBe(0);
});
