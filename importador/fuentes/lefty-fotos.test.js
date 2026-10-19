// Lectura del export de Lefty para las fotos (S24): columnas por encabezado, csv y xlsx. Export 100 % sintético.
import { describe, test, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import writeXlsxFile from 'write-excel-file/node';
import { detectarColumnas, leerExportFotos, calzar } from './lefty.js';
import { ErrorImportador } from '../errores.js';

const dirs = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); });
const ruta = nombre => {
  const dir = mkdtempSync(join(tmpdir(), 'lefty-fotos-'));
  dirs.push(dir);
  return join(dir, nombre);
};
const rechaza = async promesa => {
  try { await promesa; } catch (e) { expect(e).toBeInstanceOf(ErrorImportador); return e; }
  throw new Error('se esperaba un ErrorImportador');
};

// 5 filas inventadas: Instagram y TikTok, con @, mayúsculas, un link y una fila sin foto.
const FILAS_EN = [
  ['Network', 'Username', 'Profile picture'],
  ['Instagram', '@Ana_Prueba', 'http://127.0.0.1:9/a.jpg'],
  ['TikTok', 'ana_prueba', 'http://127.0.0.1:9/b.jpg'],
  ['instagram', 'https://www.instagram.com/beto_prueba/', 'http://127.0.0.1:9/c.jpg'],
  ['Instagram', 'sin_foto', ''],
  ['YouTube', 'canal_prueba', 'http://127.0.0.1:9/d.jpg'],
];
const FILAS_ES = [
  ['Red social', 'Nombre de usuario', 'Foto'],
  ['IG', 'carla_prueba', 'http://127.0.0.1:9/e.jpg'],
];

describe('detectarColumnas', () => {
  test.each([
    [['Network', 'Username', 'Profile picture'], [0, 1, 2]],
    [['Plataforma', 'Handle', 'Avatar'], [0, 1, 2]],
    [['Red social', 'Nombre de usuario', 'Foto de perfil'], [0, 1, 2]],
    [['  RED ', 'Usuario', 'Picture URL'], [0, 1, 2]],
    [['Seguidores', 'Foto', 'Cuenta', 'Social network'], [3, 2, 1]],
  ])('encabezados %j', (enc, [red, usuario, foto]) => {
    expect(detectarColumnas(enc)).toEqual({ red, usuario, foto });
  });

  test('sin columna de foto: error claro, con código 2 y sin datos', () => {
    let error;
    try { detectarColumnas(['Red', 'Usuario', 'Seguidores']); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(ErrorImportador);
    expect(error.codigo).toBe(2);
    expect(error.message).toMatch(/foto de perfil/i);
  });

  test('sin columna de usuario o de red: error', () => {
    expect(() => detectarColumnas(['Red', 'Foto'])).toThrow(ErrorImportador);
    expect(() => detectarColumnas(['Usuario', 'Foto'])).toThrow(ErrorImportador);
  });
});

describe('leerExportFotos', () => {
  test('csv en inglés: normaliza red y usuario, descarta filas sin foto o de otra red', async () => {
    const archivo = ruta('export.csv');
    writeFileSync(archivo, FILAS_EN.map(f => f.map(c => `"${c}"`).join(',')).join('\n'));
    const { filas, resumen } = await leerExportFotos(archivo);
    expect(filas).toEqual([
      { red: 'INSTA', usuario: 'ana_prueba', foto: 'http://127.0.0.1:9/a.jpg' },
      { red: 'TIK_TOK', usuario: 'ana_prueba', foto: 'http://127.0.0.1:9/b.jpg' },
      { red: 'INSTA', usuario: 'beto_prueba', foto: 'http://127.0.0.1:9/c.jpg' },
    ]);
    expect(resumen).toEqual({ filas: 5, sinFoto: 1, otraRed: 1 });
  });

  test('csv en español, con punto y coma y comillas', async () => {
    const archivo = ruta('export.csv');
    writeFileSync(archivo, 'Red social;Nombre de usuario;Foto\r\nIG;"carla_prueba";"http://127.0.0.1:9/e.jpg?a=1;b"\r\n');
    const { filas } = await leerExportFotos(archivo);
    expect(filas).toEqual([{ red: 'INSTA', usuario: 'carla_prueba', foto: 'http://127.0.0.1:9/e.jpg?a=1;b' }]);
  });

  test.each([['inglés', FILAS_EN, 3], ['español', FILAS_ES, 1]])('xlsx en %s', async (_n, filas, esperadas) => {
    const archivo = ruta('export.xlsx');
    await writeXlsxFile(filas.map(f => f.map(value => ({ value }))), {}).toFile(archivo);
    expect((await leerExportFotos(archivo)).filas).toHaveLength(esperadas);
  });

  test('es sintético solo si todas las fotos están en el propio equipo (loopback)', async () => {
    const archivo = ruta('export.csv');
    writeFileSync(archivo, 'Red,Usuario,Foto\nIG,a,http://127.0.0.1:9/a.jpg\nIG,b,http://localhost/b.jpg\n');
    expect((await leerExportFotos(archivo)).sintetico).toBe(true);
    writeFileSync(archivo, 'Red,Usuario,Foto\nIG,a,http://127.0.0.1:9/a.jpg\nIG,b,https://cdn.example.com/b.jpg\n');
    expect((await leerExportFotos(archivo)).sintetico).toBe(false);
  });

  test('archivo inexistente, vacío o de otro formato: errores con código 2 y sin la ruta', async () => {
    const falta = await rechaza(leerExportFotos(join(tmpdir(), 'lefty-no-existe', 'x.csv')));
    expect(falta.codigo).toBe(2);
    expect(falta.message).not.toContain('lefty-no-existe');
    const vacio = ruta('vacio.csv');
    writeFileSync(vacio, '');
    expect((await rechaza(leerExportFotos(vacio))).codigo).toBe(2);
    const raro = ruta('export.pdf');
    writeFileSync(raro, 'x');
    expect((await rechaza(leerExportFotos(raro))).message).toMatch(/xlsx o csv/);
  });
});

describe('calzar', () => {
  const cuentas = [
    { persona_id: 'p1', red: 'INSTA', usuario_norm: 'ana_prueba' },
    { persona_id: 'p1', red: 'TIK_TOK', usuario_norm: 'ana_prueba' },
    { persona_id: 'p2', red: 'INSTA', usuario_norm: 'beto_prueba' },
    { persona_id: 'p3', red: 'INSTA', usuario_norm: 'sin_export' },
  ];
  const filas = [
    { red: 'INSTA', usuario: 'Ana_Prueba', foto: 'u1' },
    { red: 'TIK_TOK', usuario: '@ana_prueba', foto: 'u2' },
    { red: 'INSTA', usuario: 'beto_prueba', foto: 'u3' },
    { red: 'INSTA', usuario: 'desconocida', foto: 'u4' },
  ];

  test('une por (red, usuario_norm) y reporta calzadas, sin calce y personas sin foto', () => {
    const r = calzar(filas, cuentas, 3);
    expect(r.calzadas).toBe(3);
    expect(r.sinCalce).toBe(1);
    expect(r.personasConFoto).toBe(2);
    expect(r.personasSinFoto).toBe(1);
  });

  test('una persona con dos cuentas con foto: queda una sola, la primera del export', () => {
    const r = calzar(filas, cuentas, 3);
    expect(r.porPersona).toEqual([
      { personaId: 'p1', foto: 'u1' },
      { personaId: 'p2', foto: 'u3' },
    ]);
  });
});
