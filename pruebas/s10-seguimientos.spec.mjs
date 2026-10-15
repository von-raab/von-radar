// S10 — seguimientos de la fase 1: detalles que las revisiones encontraron fuera del alcance
// de cada slice.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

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

// 10.5 — alcance de personas fusionadas con seguidores editados
test('el alcance usa el total de seguidores editado, repartido entre las cuentas', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    // el reparto solo tiene sentido con varias cuentas: con una sola el editor ya la escribe
    const p = P.find(x => x.cuentas.length > 1 && x.cuentas.every(c => (c.seg||0) > 0
      && CFG['imp_seg_'+c.red]));
    const suma = p.cuentas.reduce((a, c) => a + c.seg, 0);
    // "Por red" del reporte de cartera: segunda tabla, columna 2
    const porRed = () => { repCartera();
      return [...$('repSalida').querySelectorAll('table')[1].querySelectorAll('tbody tr')]
        .reduce((a, tr) => a + +tr.cells[2].textContent.replace(/\D/g, ''), 0); };
    const proySeg = () => { SEL.clear(); SEL.set(p.id, 1); const x = proyectar(); SEL.clear(); return x.seg; };
    const foto = () => ({alc: alcEsp(p), proy: proySeg(), red: porRed()});
    // el mismo cálculo de antes, sumando las cuentas sin mirar el total editado
    const sinReparto = q => { let s = 0, ok = false;
      q.cuentas.forEach(c => { const b = CFG['imp_seg_'+c.red];
        if (b && c.seg) { s += c.seg*b; ok = true; } });
      return ok ? s : null; };

    const antes = foto();
    const intactas = P.filter(q => alcEsp(q) !== sinReparto(q)).length;
    EDITS[p.id] = {seg: String(suma * 2)};
    aplicarEdit(p);
    const despues = foto();
    delete EDITS[p.id];
    aplicarEdit(p);
    return {antes, despues, vuelta: foto(), suma, cuentas: p.cuentas.length, intactas};
  });
  expect(r.cuentas).toBeGreaterThan(1);
  // sin ninguna edición, el alcance de todas las personas es el mismo de antes
  expect(r.intactas).toBe(0);
  expect(r.despues.alc).toBeCloseTo(r.antes.alc * 2, 6);
  expect(r.despues.proy).toBeCloseTo(r.antes.proy * 2, 6);
  expect(Math.abs(r.despues.red - r.antes.red - r.suma)).toBeLessThanOrEqual(r.cuentas);
  expect(r.vuelta).toEqual(r.antes);
  expect(errores).toEqual([]);
});

// 10.6 — propuesta guardada con textos de la anterior
test('abrir una propuesta guardada recalcula la nota con su propio brief', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    const armar = (cli, min, soloDesp) => {
      // desde S19 la propuesta guardada queda abierta y se guarda sola: otra nueva empieza con Limpiar
      $('scLimpiar').onclick();
      $('scCli').value = cli; $('scCamp').value = '';
      $('scMin').value = String(min); $('scPres').value = '0'; $('scPz').value = '1';
      $('scComuna').value = ''; $('scNicho').value = ''; $('scRed').value = '';
      $('scSoloDesp').checked = soloDesp;
      SC_TRAMOS.clear();
      scProponer();
      const nota = $('scNota').textContent.replace(/\s+/g, ' ').trim();
      $('scSalvar').onclick();                      // guardar borra la nota: se lee antes
      return nota;
    };
    const a = armar('Cliente A', 100000, true);
    const b = armar('Cliente B', 0, false);
    // unshift deja la última primera: la de A quedó en el índice 1
    $('scGuardadas').onclick();
    document.querySelector('[data-scabrir="1"]').click();
    const abierta = $('scNota').textContent.replace(/\s+/g, ' ').trim();
    $('scMin').value = '0';                         // cambiar el brief sin volver a proponer
    scPintar();
    return {a, b, abierta, trasCambiar: $('scNota').textContent.replace(/\s+/g, ' ').trim()};
  });
  expect(r.a).not.toBe(r.b);                        // los dos briefs calzan con distinta gente
  expect(r.abierta).toBe(r.a);
  expect(r.trasCambiar).toContain('Cambiaste el brief: vuelve a proponer');
  expect(errores).toEqual([]);
});

// 10.7 — cerrar el riesgo residual de la migración de engagement (S3). Desde S19 la regla radar_er_v2 solo
// corre al importar un archivo viejo, pero lo que guarda el editor sigue con coma decimal: si un día se
// exporta y se vuelve a importar, la regla no lo toca.
test('el engagement nuevo se lee en % y el editor lo guarda con coma decimal', async ({ page }) => {
  const errores = await abrirRadar(page);
  const u = 'creadorades10' + Date.now().toString(36);
  const r = await enRadar(page, (u) => {
    abrirAlta();
    $('ma_u').value = u; $('ma_seg').value = '12000'; $('ma_er').value = '0.8';
    $('maGuardar').onclick();
    const alta = P.find(x => x.id === 'man:' + u);

    // una del seed que ningún otro test edita: lo editado queda en la base que comparten
    const p = P.find(x => x.u === 'sintetica_39');
    abrirEditor(p.id);
    $('ed_erpct').value = '4.5';
    $('edGuardar').onclick();
    const edicion = editLeer()[p.id];

    // lo que convertiría la migración radar_er_v2: solo toca dígitos con punto decimal
    const laMigracionLoToca = t => /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(String(t).trim());
    return {alta: alta.er, edicion: edicion.erpct, tocaLaEdicion: laMigracionLoToca(edicion.erpct),
      leeLaEdicion: erDesdePct(edicion.erpct)};
  }, u);
  expect(r.alta).toBeCloseTo(0.008, 10);
  expect(r.edicion).toBe('4,5');
  expect(r.tocaLaEdicion).toBe(false);
  expect(r.leeLaEdicion).toBeCloseTo(0.045, 10);
  // y así quedan en la base: el alta en fracción, la edición con coma
  await enRadar(page, () => guardadosPendientes());
  const [alta] = await leerBase(`personas?select=er&id=eq.${encodeURIComponent('man:' + u)}`);
  expect(alta.er).toBeCloseTo(0.008, 10);
  expect(errores).toEqual([]);
});
