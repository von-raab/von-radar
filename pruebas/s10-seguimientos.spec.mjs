// S10 — seguimientos de la fase 1: detalles que las revisiones encontraron fuera del alcance
// de cada slice.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

// 10.1 — "∞×" en el reporte de costos
test('el reporte de costos no compara categorías cuando la razón no es finita', async ({ page }) => {
  const errores = await abrirRadar(page);
  const html = await enRadar(page, () => {
    const antes = M.eficiencia;
    // la categoría de abajo no generó nada de EMV: la razón entre las dos se va al infinito
    M.eficiencia = [
      {tramo:'Micro', invitados:10, publicaron:5, impresiones:1000, emv:500000, seguidores:50000},
      {tramo:'Nano',  invitados:10, publicaron:5, impresiones:1000, emv:0,      seguidores:50000},
    ];
    repCostos();
    const salida = $('repSalida').innerHTML;
    M.eficiencia = antes;
    return salida;
  });
  expect(html).not.toContain('∞');
  expect(html).not.toContain('El hallazgo');
  expect(errores).toEqual([]);
});

// Deja el informe de audiencia pintado para una persona cualquiera de la base y devuelve su HTML.
const informeDeAudiencia = page => enRadar(page, () => {
  A_ID = P[0].id;
  aRellenarRedes(P[0]);
  aInforme();
  return $('aInf').innerHTML;
});

// 10.2 — frase rota en Audiencia
test('el informe de audiencia explica por qué no hay cruce de edad y género', async ({ page }) => {
  const errores = await abrirRadar(page);
  // el HTML viene con los saltos de línea del template, así que se compara en una sola línea
  const texto = (await informeDeAudiencia(page)).replace(/\s+/g, ' ');
  expect(texto).not.toContain('Ese cruce');
  expect(texto).toContain('La medición entrega el género y la edad por separado, nunca cruzados');
  expect(errores).toEqual([]);
});

// 10.3 — controles ocultos que seguían pesando en Estadística
test('en modo promesa los controles de precio escondidos no cambian lo que se muestra', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    // el bloque del tarifario no lleva ids de gráfico, así que se puede comparar tal cual
    const tarifario = () => { const h = $('estSalida').innerHTML, i = h.indexOf('Tarifario sugerido');
      return h.slice(i, h.indexOf('</table>', i)); };
    document.querySelector('#ePreg [data-modo="promesa"]').click();   // deja ePz y eCosto ocultos
    $('eSeg').value = '50000';
    $('ePz').value = '1'; $('eCosto').value = '0';
    pintarEst();
    const limpio = tarifario();
    $('ePz').value = '7'; $('eCosto').value = '300000';
    pintarEst();
    return {limpio, conOcultos: tarifario(), html: $('estSalida').innerHTML};
  });
  expect(r.html).not.toContain('Y el costo');
  expect(r.conOcultos).toBe(r.limpio);
  expect(errores).toEqual([]);
});

// 10.4 — "ER mediano" mal calculado en el reporte de cartera
test('el ER mediano por categoría del reporte de cartera es la mediana', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    // Dos engagements en la misma categoría: la mediana es el promedio de los dos, no el de
    // más arriba. Con la cartera real la diferencia se pierde al redondear a un decimal.
    const falsa = er => ({tramo:'Micro', erOk:1, er, seg:10000, activado:0, ficha_envio:0,
      tiene_email:0, redes:['INSTA'], cuentas:[{red:'INSTA', seg:10000}]});
    const copia = P.slice();
    P.splice(0, P.length, falsa(0.02), falsa(0.08));
    repCartera();
    // primera tabla del reporte: "Por categoría"; la columna 3 es el ER mediano
    const fila = [...$('repSalida').querySelector('table').querySelectorAll('tbody tr')[0].cells]
      .map(td => td.textContent.trim());
    P.splice(0, P.length, ...copia);
    return {pintado: fila[3], mediana: pf(0.05), elDeAlLado: pf(0.08)};
  });
  expect(r.pintado).toBe(r.mediana);
  expect(r.pintado).not.toBe(r.elDeAlLado);
  expect(errores).toEqual([]);
});
