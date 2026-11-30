// S4 — percentiles, cachés y estadística. Ver docs/historia/slices/S4-estadistica.md.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, configSinGuardar } from './radar.mjs';

// Cada gráfico dibujado lleva un id correlativo (GRAF_N), en el atributo id de dos elementos
// y dentro del JSON de data-graf. Dos pintadas seguidas del mismo corte nunca son idénticas
// byte a byte por eso: para comparar lo que de verdad cambia —los datos— se neutralizan.
const sinIdsDeGrafico = html => html
  .replace(/\bid="([gr])\d+/g, 'id="$1N')
  .replace(/&quot;id&quot;:&quot;([gr])\d+&quot;/g, '&quot;id&quot;:&quot;$1N&quot;');

// Lleva el tope de engagement confiable al valor dado (en %), guardando desde Configuración
// como lo hace una persona: pinta el formulario, escribe en el campo y aprieta "Guardar y
// aplicar". Devuelve cuando el guardado terminó de aplicarse. Desde S20 guardar es de un admin, y la base no se
// toca (configSinGuardar): la configuración es una para toda la corrida.
const guardarTope = (page, pct) => enRadar(page, (p) => {
  pintarCfg();
  $('cfg_er_tope').value = String(p);
  return $('cfgSave').onclick();
}, pct);

test('el percentil no se cuenta a sí mismo: el máximo queda bajo 100', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    const { todos } = erBase();
    const max = todos.reduce((a, b) => Math.max(a, b), -Infinity);
    const min = todos.reduce((a, b) => Math.min(a, b), Infinity);
    return { n: todos.length, pcMax: erPercentil(max), pcBajoElMinimo: erPercentil(min - 1) };
  });
  expect(r.n).toBeGreaterThan(0);
  expect(r.pcMax).toBeLessThan(100);
  expect(r.pcBajoElMinimo).toBe(0);
  expect(errores).toEqual([]);
});

test('el percentil cuenta la mitad de los empates (rango medio)', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => ({
    dosEmpatados: percentilEmp(2, [1, 2, 2, 3]),  // 1 por debajo + la mitad de 2 empates, de 4
    unoSolo: percentilEmp(5, [5]),                // nada por debajo + la mitad de sí mismo
    todosIguales: percentilEmp(7, [7, 7, 7, 7]),
  }));
  // percentilEmp devuelve el porcentaje entero; contar solo lo de abajo daría 25, 0 y 0
  expect(r).toEqual({ dosEmpatados: 50, unoSolo: 50, todosIguales: 50 });
  expect(errores).toEqual([]);
});

test('la última barra del histograma es abierta y ninguna cuenta queda afuera', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    const { todos, histo } = erBase();
    const ultima = ER_BINS.length - 1;
    return {
      barras: histo.reduce((a, b) => a + b, 0),
      cuentas: todos.length,
      sinBarra: todos.filter(v => erBin(v) < 0).length,
      binDelBorde: erBin(ER_BINS[ultima]),
      binMuyAlto: erBin(0.9),
      ultima,
    };
  });
  expect(r.sinBarra).toBe(0);
  expect(r.barras).toBe(r.cuentas);
  expect(r.binDelBorde).toBe(r.ultima);   // 25% cae en la barra "25%+", no afuera
  expect(r.binMuyAlto).toBe(r.ultima);
  expect(errores).toEqual([]);
});

test('el percentil se trunca sin error de coma flotante: 29 de 50 por debajo es 58', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    const vals = Array.from({ length: 50 }, (_, i) => (i + 1) / 100);   // 1% … 50%, sin empates
    // la base de engagement con esas 50 cuentas (se reemplaza el caché de erBase)
    ER_BASE = { todos: vals, histo: ER_BINS.map(() => 0), maxBin: 1 };
    // y el panel del "?" de un corte con esos mismos 50 valores
    EST_ST = { V: { lbl: 'valor' }, fmt: String, S: logStats(vals), sel: vals.map(v => ({ v })) };
    const fila = NFO.campana().copiar().split('\n').find(l => l.split('\t')[5] === '0.29');
    return { erPercentil: erPercentil(0.295), panel: fila.split('\t').pop() };
  });
  // 0,295 tiene 29 por debajo: 29/50 = 58%. En el panel, 0,29 tiene 28 por debajo y empata
  // consigo misma: (28 + ½)/50 = 57%. Con la fracción, 0,58 × 100 = 57,99… truncaba a 57.
  expect(r).toEqual({ erPercentil: 58, panel: '57%' });
  expect(errores).toEqual([]);
});

test('con la base de engagement vacía no hay percentil: null, no 0', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    CFG.er_tope = -1; invalidarCachesER();   // ningún engagement queda bajo un tope negativo
    return { cuentas: erBase().todos.length, pc: erPercentil(0.05) };
  });
  expect(r.cuentas).toBe(0);
  expect(r.pc).toBeNull();
  expect(errores).toEqual([]);
});

test('un engagement negativo no entra a la base: ninguna cuenta queda sin barra', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    const antes = erBase().todos.length;
    // un error de carga: una cuenta medida con engagement negativo
    P.push({ id: '__prueba_negativo', sc: false, cuentas: [{ red: 'INSTA', seg: 1000, er: -0.01 }] });
    invalidarCachesER();
    const { todos, histo } = erBase();
    return { antes, cuentas: todos.length, barras: histo.reduce((a, b) => a + b, 0),
             negativos: todos.filter(v => v < 0).length };
  });
  expect(r.negativos).toBe(0);
  expect(r.cuentas).toBe(r.antes);
  expect(r.barras).toBe(r.cuentas);
  expect(errores).toEqual([]);
});

test('el informe no compara un engagement negativo contra la base', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Audiencia y Estadística están en la barra del admin
  await page.click('#navAud');
  await page.waitForSelector('#vAud:not(.oculto)');
  // la misma regla que la base: si no entraría a ella, no tiene percentil ni barra "acá"
  const r = await enRadar(page, () => {
    const p = P.find(x => !x.sc);
    p.cuentas[0].er = -0.01;                  // solo en la memoria de esta página
    A_ID = p.id; aRellenarRedes(p); $('aRed').value = '0';
    aInforme();
    const txt = $('aInf').textContent;
    return {
      barraAca: [...$('aInf').querySelectorAll('.hist .bar')].findIndex(b => b.classList.contains('yo')),
      conPercentil: txt.includes('de nuestras cuentas'),
      sinComparar: txt.includes('Sin engagement confiable para comparar'),
    };
  });
  expect(r.barraAca).toBe(-1);
  expect(r.conPercentil).toBe(false);
  expect(r.sinComparar).toBe(true);
  expect(errores).toEqual([]);
});

test('guardar la configuración recalcula el histograma y el ajuste del duelo', async ({ page }) => {
  await configSinGuardar(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  const antes = await enRadar(page, () => {
    const { todos, histo } = erBase();
    return { fit: fitER(), cuentas: todos.length, barras: histo.reduce((a, b) => a + b, 0) };
  });

  await guardarTope(page, 50);   // tope de 50%: entran las cuentas de engagement más alto

  const despues = await enRadar(page, () => {
    const { todos, histo } = erBase();
    return { fit: fitER(), cuentas: todos.length, barras: histo.reduce((a, b) => a + b, 0),
             tope: CFG.er_tope };
  });

  expect(despues.tope).toBeCloseTo(0.5, 10);
  expect(despues.cuentas).toBeGreaterThan(antes.cuentas);
  expect(despues.barras).toBe(despues.cuentas);        // las nuevas caen en la barra abierta
  expect(despues.barras).not.toBe(antes.barras);
  expect(despues.fit).not.toEqual(antes.fit);
  expect(errores).toEqual([]);
});

test('el pie de Audiencia dice las mismas cuentas que el histograma después de guardar el tope', async ({ page }) => {
  await configSinGuardar(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  // solo se leen los números: el informe también trae el nombre del creador
  const contar = async (sel, re) => ((await page.textContent(sel)).replace(/\s+/g, ' ').match(re) || [])[1];
  const HISTO = /([\d.]+) cuentas con engagement confiable/, PIE = /contra las ([\d.]+) cuentas/;
  const verAudiencia = async () => {
    await page.click('#navAud');
    await page.waitForSelector('#vAud:not(.oculto)');
    // un creador medido cualquiera, para que se dibuje el histograma
    await enRadar(page, () => { A_ID = P.find(p => !p.sc).id; aInforme(); });
  };

  await verAudiencia();
  const antes = await contar('#aInf', HISTO);
  await guardarTope(page, 50);   // tope de 50%: entra una cuenta más a la base
  await verAudiencia();
  const histo = await contar('#aInf', HISTO);
  const pie = await contar('#pieAud', PIE);

  expect(histo).not.toBe(antes);  // el tope nuevo sí movió la base
  expect(pie).toBe(histo);
  expect(errores).toEqual([]);
});

test('una cuenta con 0% de engagement se compara contra la base: barra "acá" y percentil', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Audiencia y Estadística están en la barra del admin
  await page.click('#navAud');
  await page.waitForSelector('#vAud:not(.oculto)');

  // 0% es un engagement medido y entra a la base (hoy hay 10 cuentas así): la cuenta se marca
  // en una barra y tiene percentil. Se devuelven solo marcas, nada del informe (trae nombres).
  const r = await enRadar(page, () => {
    const p = P.find(x => !x.sc);
    p.cuentas[0].er = 0;                      // solo en la memoria de esta página
    invalidarCachesER();
    A_ID = p.id; aRellenarRedes(p); $('aRed').value = '0';
    aInforme();
    const txt = $('aInf').textContent;
    return {
      barraAca: [...$('aInf').querySelectorAll('.hist .bar')].findIndex(b => b.classList.contains('yo')),
      conPercentil: txt.includes('de nuestras cuentas'),
      sinComparar: txt.includes('Sin engagement confiable para comparar'),
    };
  });
  expect(r.barraAca).toBe(0);         // la primera barra, la de 0 a 1%
  expect(r.conPercentil).toBe(true);
  expect(r.sinComparar).toBe(false);
  expect(errores).toEqual([]);
});

test('volver a los valores medidos recalcula el histograma y el ajuste del duelo', async ({ page }) => {
  await configSinGuardar(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  const leer = () => enRadar(page, () => ({ tope: CFG.er_tope, fit: fitER(), cuentas: erBase().todos.length }));
  const original = await leer();

  await guardarTope(page, 50);
  const conTope50 = await leer();
  await enRadar(page, () => $('cfgReset').onclick());   // "Volver a los valores medidos"
  const reseteado = await leer();

  expect(conTope50.cuentas).not.toBe(original.cuentas);  // el guardado sí había movido la base
  expect(reseteado).toEqual(original);
  expect(errores).toEqual([]);
});

// Los logaritmos de este conjunto son 0, 1, 2 y 5: media 2 y suma de cuadrados 14, así que
// la σ muestral es √(14/3) y la poblacional, la de antes, era √(14/4).
const MUESTRA = [Math.exp(0), Math.exp(1), Math.exp(2), Math.exp(5)];

test('logStats usa la desviación estándar muestral, dividiendo por n-1', async ({ page }) => {
  const errores = await abrirRadar(page);
  const S = await enRadar(page, (vals) => {
    const st = logStats(vals);
    return { n: st.n, sg: st.sg, gsd: st.gsd };
  }, MUESTRA);
  expect(S.n).toBe(4);
  expect(S.sg).toBeCloseTo(Math.sqrt(14 / 3), 12);       // 2,16025, no 1,87083
  expect(S.gsd).toBeCloseTo(Math.exp(Math.sqrt(14 / 3)), 12);
  // y la desviación sobre los valores crudos, la de la fila "Banda ±1σ sobre valores
  // crudos": 1 a 5 tienen media 3 y suma de cuadrados 10, así que da √(10/4) y no √(10/5)
  const sd = await enRadar(page, (vals) => logStats(vals).sd, [1, 2, 3, 4, 5]);
  expect(sd).toBeCloseTo(Math.sqrt(10 / 4), 12);         // 1,58114, no 1,41421
  expect(errores).toEqual([]);
});

test('la asimetría sigue siendo el coeficiente de momentos, con la σ poblacional', async ({ page }) => {
  // control: cambiar la σ de las bandas no puede cambiar de definición el indicador de
  // asimetría, que se lee contra umbrales fijos ("muy sesgada", "acampanada")
  const errores = await abrirRadar(page);
  const asim = await enRadar(page, (vals) => logStats(vals).asim, MUESTRA);
  expect(asim).toBeCloseTo(0.6872431934890912, 12);      // con la muestral daría 0,44638
  expect(errores).toEqual([]);
});

test('mediana promedia los dos del medio cuando n es par', async ({ page }) => {
  const errores = await abrirRadar(page);
  expect(await enRadar(page, () => mediana([1, 2, 3, 4]))).toBe(2.5);
  expect(await enRadar(page, () => mediana([1, 2, 3]))).toBe(2);
  expect(errores).toEqual([]);
});

test('mediana no depende del orden en que vienen los datos ni los reordena', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    const par = [4, 1, 3, 2], impar = [3, 1, 2];
    return { par: mediana(par), impar: mediana(impar), parDespues: par, imparDespues: impar };
  });
  expect(r.par).toBe(2.5);
  expect(r.impar).toBe(2);
  expect(r.parDespues).toEqual([4, 1, 3, 2]);    // ordena una copia, no el arreglo de quien llama
  expect(r.imparDespues).toEqual([3, 1, 2]);
  expect(errores).toEqual([]);
});

test('la teoría del panel "?" muestra la mediana bien calculada con n par', async ({ page }) => {
  const errores = await abrirRadar(page);
  // datos ya ordenados, como los deja logStats: la mediana es (2 + 3) / 2 y la media, 4
  const S = { mu: 0, sg: 1, gm: 1, gsd: 2, media: 4, datos: [1, 2, 3, 10], n: 4 };
  const html = await enRadar(page, (s) => teoriaHTML(s, String), S);
  expect(html.replace(/\s+/g, ' ')).toContain('media es 4 y la mediana 2.5 —');
  expect(errores).toEqual([]);
});

test('el panel del "?" muestra el percentil empírico, no el del modelo', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Audiencia y Estadística están en la barra del admin
  await page.click('#navEst');
  await page.waitForSelector('#vEst:not(.oculto)');

  const r = await enRadar(page, () => {
    const { S, sel } = EST_ST;
    const ord = [...sel].sort((a, b) => b.v - a.v);
    const pct = x => percentilEmp(x.v, S.datos) + '%';
    const nfo = NFO.campana();
    return {
      // la última columna de cada fila copiada es el percentil
      copiadas: nfo.copiar().split('\n').slice(1).map(l => l.split('\t').pop()),
      empiricos: ord.map(pct),
      delModelo: ord.map(x => Math.round(Phi(zDe(x.v, S)) * 100) + '%'),
      primeraFila: nfo.body.split('<tbody>')[1].split('</tr>')[0],
      pcPrimera: pct(ord[0]),
    };
  });

  expect(r.copiadas).toEqual(r.empiricos);
  expect(r.empiricos).not.toEqual(r.delModelo);
  expect(r.primeraFila).toContain(r.pcPrimera);
  expect(errores).toEqual([]);
});

test('en el modo precio el filtro de categoría, que está oculto, no filtra', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Audiencia y Estadística están en la barra del admin
  await page.click('#navEst');
  await page.waitForSelector('#vEst:not(.oculto)');
  await page.click('#ePreg [data-modo="precio"]');

  const r = await enRadar(page, () => {
    $('eTramo').value = 'Micro'; pintarEst();
    const conMicro = $('estSalida').innerHTML;
    $('eTramo').value = ''; pintarEst();
    return { conMicro, vacio: $('estSalida').innerHTML };
  });

  expect(sinIdsDeGrafico(r.conMicro)).toBe(sinIdsDeGrafico(r.vacio));
  expect(errores).toEqual([]);
});

test('en el modo reparto el filtro de categoría, que sí aplica, filtra', async ({ page }) => {
  // la otra cara del test anterior: ignorar el control oculto no puede dejar sordo al visible
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Audiencia y Estadística están en la barra del admin
  await page.click('#navEst');
  await page.waitForSelector('#vEst:not(.oculto)');

  const r = await enRadar(page, () => {
    $('eTramo').value = 'Micro'; pintarEst();
    const conMicro = $('estSalida').innerHTML;
    $('eTramo').value = ''; pintarEst();
    return { conMicro, vacio: $('estSalida').innerHTML };
  });

  expect(sinIdsDeGrafico(r.conMicro)).not.toBe(sinIdsDeGrafico(r.vacio));
  expect(errores).toEqual([]);
});

/* ---------- los universos de las variables se guardan ---------- */
// Cada universo recorre las ~13 mil cuentas de la base. Mover los seguidores, el costo, la red o
// la categoría no los cambia, así que no se tienen que armar de nuevo. Se espía cada `f` de VARS:
// cuenta cuántas veces se arma un universo.
const espiarUniversos = () => {
  window.__armados = 0;
  [...Object.values(VARS.base), ...Object.values(VARS.piezas)].forEach(V => {
    if (V.__orig) return;
    V.__orig = V.f;
    V.f = () => { window.__armados++; return V.__orig(); };
  });
};

test('cambiar los seguidores diez veces no recalcula los universos', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Audiencia y Estadística están en la barra del admin
  await page.click('#navEst');
  await page.waitForSelector('#estSalida svg');
  await enRadar(page, espiarUniversos);
  const r = await enRadar(page, () => {
    const medir = (modo) => {
      EST_MODO = modo; aplicarModo();
      $('eVar').value = modo === 'reparto' ? 'er' : 'imp_seg';
      pintarEst();                       // el primer pintado puede armar los suyos
      window.__armados = 0;
      for (let i = 0; i < 10; i++) { $('eSeg').value = String(40000 + i * 1000); pintarEst(); }
      return window.__armados;
    };
    return { reparto: medir('reparto'), promesa: medir('promesa') };
  });
  expect(r).toEqual({ reparto: 0, promesa: 0 });
  expect(errores).toEqual([]);
});

test('el universo se arma de nuevo si cambia el tope de engagement o alguien edita a una persona', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Audiencia y Estadística están en la barra del admin
  await page.click('#navEst');
  await page.waitForSelector('#estSalida svg');
  await enRadar(page, espiarUniversos);
  const r = await enRadar(page, () => {
    pintarEst(); window.__armados = 0;
    pintarEst();
    const quieto = window.__armados;
    const tope = CFG.er_tope;
    CFG.er_tope = 0.2; invalidarCachesER(); pintarEst();
    const trasTope = window.__armados;
    window.__armados = 0;
    CFG.er_tope = tope; invalidarCachesER(); pintarEst();
    window.__armados = 0;
    aplicarEdit(P.find(p => !p.sc && EDITS[p.id] === undefined) || P[0]);   // sin edición: no cambia nada
    pintarEst();
    const sinEdicion = window.__armados;
    const p = P.find(x => !x.sc); EDITS[p.id] = { seg: 123456 };
    aplicarEdit(p); pintarEst();
    const conEdicion = window.__armados;
    delete EDITS[p.id]; aplicarEdit(p);
    return { quieto, trasTope: trasTope > 0, sinEdicion, conEdicion: conEdicion > 0 };
  });
  expect(r).toEqual({ quieto: 0, trasTope: true, sinEdicion: 0, conEdicion: true });
  expect(errores).toEqual([]);
});
