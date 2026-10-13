import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

// Las respuestas de Kal.AI (el arreglo PREG) se calculan al abrirlas, con los datos cargados
// en ese momento. Acá se comprueba que los números que escupen cuadren con la base.

// Devuelve el HTML ya calculado de una pregunta, buscándola por su enunciado.
const responder = (page, q) => enRadar(page, (q) => {
  const x = PREG.find(p => p.q === q);
  if (!x) throw new Error('no existe la pregunta: ' + q);
  return String(x.r());
}, q);

// nf() formatea a la chilena (6.267): para comparar hay que sacarle los puntos de miles.
const aNumero = (s) => Number(String(s).replace(/\./g, ''));

test('la respuesta de los tramos reparte a todos los creadores', async ({ page }) => {
  const errores = await abrirRadar(page);
  const txt = await responder(page, '¿Qué significan Nano, Micro, Macro y Celebrity?');

  // Las cuatro líneas de tramo son las únicas con "·" en la respuesta.
  const nums = [...txt.matchAll(/·\s*([\d.]+)/g)].map((m) => aNumero(m[1]));
  expect(nums).toHaveLength(4);
  for (const n of nums) expect(n).toBeGreaterThan(0);

  const total = await enRadar(page, () => P.length);
  expect(nums.reduce((a, b) => a + b, 0)).toBe(total);
  expect(errores).toEqual([]);
});

test('cada tramo del texto trae el conteo que le corresponde', async ({ page }) => {
  // Además de sumar bien, el orden y los cortes del texto (<10K, 10K–100K, 100K–1M, 1M+)
  // tienen que ser los mismos que aplica tramoDe/corteTramo.
  const errores = await abrirRadar(page);
  const txt = await responder(page, '¿Qué significan Nano, Micro, Macro y Celebrity?');
  const nums = [...txt.matchAll(/·\s*([\d.]+)/g)].map((m) => aNumero(m[1]));

  const esperados = await enRadar(page, () => [9999, 10000, 99999, 100000, 999999, 1e6]
    .map(tramoDe)
    .filter((t, i, a) => a.indexOf(t) === i)
    .map((t) => P.filter((p) => p.tramo === t).length));

  expect(esperados).toHaveLength(4);
  expect(nums).toEqual(esperados);
  expect(errores).toEqual([]);
});

test('el conteo del engagement absurdo cuenta solo los declarados', async ({ page }) => {
  const errores = await abrirRadar(page);
  const txt = await responder(page, '¿Por qué un perfil dice 3.000% de engagement?');

  const m = txt.match(/<b>([\d.]+)<\/b>\s*perfiles/);
  expect(m).not.toBeNull();

  const esperado = await enRadar(page, () => P.filter((p) => p.er > 0.5 && p.er_decl).length);
  expect(esperado).toBeGreaterThan(0);
  expect(aNumero(m[1])).toBe(esperado);
  expect(errores).toEqual([]);
});

test('ninguna respuesta de Kal.AI sale con NaN, undefined o Infinity', async ({ page }) => {
  const errores = await abrirRadar(page);
  const malas = await enRadar(page, () => PREG
    .map((x) => ({ q: x.q, txt: String(x.r()) }))
    .filter((x) => /NaN|undefined|Infinity/.test(x.txt))
    .map((x) => x.q));

  expect(malas).toEqual([]);
  expect(errores).toEqual([]);
});

test('las 25 preguntas devuelven una respuesta con texto', async ({ page }) => {
  const errores = await abrirRadar(page);
  const vacias = await enRadar(page, () => PREG
    .filter((x) => String(x.r()).replace(/<[^>]*>/g, '').trim().length < 40)
    .map((x) => x.q));

  expect(await enRadar(page, () => PREG.length)).toBe(25);
  expect(vacias).toEqual([]);
  expect(errores).toEqual([]);
});
