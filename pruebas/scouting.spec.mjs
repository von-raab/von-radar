import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

// Deja el Radar en la vista Scouting con una propuesta armada: el input "Agregar a mano"
// (#scAdd) solo existe cuando la propuesta tiene gente.
const abrirScouting = async (page) => {
  const errores = await abrirRadar(page);
  await page.click('#navScout');
  await page.waitForSelector('#vScout:not(.oculto)');
  await page.click('#scProponer');
  await page.waitForSelector('#scAdd');
  return errores;
};

// Lo elegido, con lo único que importa para el ranking: cuánto cuesta y cuánto alcanza.
const elegidos = (page) => enRadar(page, () => SC_SEL.map(id => {
  const p = P.find(x => x.id === id);
  return { costo: scCosto(p), alcance: scAlcance(p) };
}));

// Dos usuarios donde uno es prefijo del otro, y ninguno está ya en la propuesta: escribiendo
// el largo se pasa por el corto, que ya es un usuario exacto.
const parPrefijo = (page) => enRadar(page, () => {
  const porU = new Map(P.map(p => [p.u, p]));
  for (const p of P) {
    if (SC_SEL.includes(p.id)) continue;
    for (let k = 3; k < p.u.length; k++) {
      const corto = porU.get(p.u.slice(0, k));
      if (corto && !SC_SEL.includes(corto.id)) return { corto: corto.u, largo: p.u };
    }
  }
  return null;
});

test('con presupuesto, la propuesta incluye creadores con tarifa', async ({ page }) => {
  const errores = await abrirScouting(page);
  await enRadar(page, () => { $('scPres').value = '3000000'; $('scPz').value = '1'; scProponer(); });

  const sel = await elegidos(page);
  expect(sel.filter(x => x.costo > 0).length).toBeGreaterThan(0);
  expect(errores).toEqual([]);
});

// Un barrido de presupuestos y piezas, con y sin costo por creador en Ajustes: con ese costo
// cobran todos y la propuesta llega al techo de 40. Los límites valen en todos los casos.
test('el gasto nunca supera el presupuesto y la propuesta respeta sus cupos', async ({ page }) => {
  const errores = await abrirScouting(page);
  const casos = await enRadar(page, () => {
    const out = [];
    for (const costo of [0, 50000])
      for (const pres of [0, 50000, 300000, 1e6, 3e6, 1e9])
        for (const pz of [1, 2, 3]) {
          CFG.costo_creador = costo;
          $('scPres').value = String(pres); $('scPz').value = String(pz);
          scProponer();
          const ps = SC_SEL.map(id => P.find(x => x.id === id));
          out.push({ caso: `costo por creador ${costo}, presupuesto ${pres}, ${pz} piezas`, pres,
            total: ps.length, canje: ps.filter(p => scCosto(p) <= 0).length,
            gasto: ps.reduce((a, p) => a + scCosto(p) * pz, 0) });
        }
    return out;
  });

  for (const c of casos) {
    // sin presupuesto no hay gasto que cuidar (la tarifa no penaliza): es la lista corta
    if (c.pres > 0) expect(c.gasto, c.caso).toBeLessThanOrEqual(c.pres);
    else expect(c.total, c.caso).toBeLessThanOrEqual(12);
    // los de costo 0 no consumen presupuesto, así que sin cupo llenarían la lista gratis
    expect(c.canje, c.caso).toBeLessThanOrEqual(12);
    expect(c.total, c.caso).toBeLessThanOrEqual(40);
  }
  // si ningún caso llegara al techo, el "≤ 40" no estaría probando nada
  expect(casos.some(c => c.total === 40)).toBe(true);
  expect(errores).toEqual([]);
});

test('sin presupuesto, la propuesta es una lista corta de 12', async ({ page }) => {
  const errores = await abrirScouting(page);
  await enRadar(page, () => { $('scPres').value = '0'; scProponer(); });

  expect((await elegidos(page)).length).toBe(12);
  expect(errores).toEqual([]);
});

test('sin presupuesto, tener tarifa no manda al creador al final de la lista', async ({ page }) => {
  const errores = await abrirScouting(page);
  // Un brief corto, donde entran todos los que calzan, con alguien con tarifa que alcanza más
  // que alguien que va por canje y tiene su misma ventaja de envío y de métricas: si la tarifa
  // no penaliza, el que cobra tiene que quedar por delante. Los que calzan salen de
  // scCandidatos(scBrief()), el mismo filtro que usa la propuesta, y no de una copia en el test.
  const caso = await enRadar(page, () => {
    $('scPres').value = '0';
    for (const n of [...$('scNicho').options].map(o => o.value).filter(Boolean)) {
      $('scNicho').value = n;
      const cand = scCandidatos(scBrief());
      if (cand.length > SC_TOPE_CANJE) continue;
      for (const p of cand.filter(x => scCosto(x) > 0)) {
        const x = cand.find(c => scCosto(c) <= 0 && scAlcance(c) < scAlcance(p)
          && !c.ficha_envio === !p.ficha_envio && !c.sc === !p.sc);
        if (x) return { nicho: n, pagado: p.id, canje: x.id };
      }
    }
    return null;
  });
  expect(caso).toBeTruthy();

  await enRadar(page, (n) => { $('scNicho').value = n; $('scPres').value = '0'; scProponer(); },
    caso.nicho);

  const ids = await enRadar(page, () => [...SC_SEL]);
  expect(ids).toContain(caso.pagado);
  expect(ids).toContain(caso.canje);
  expect(ids.indexOf(caso.pagado)).toBeLessThan(ids.indexOf(caso.canje));
  expect(errores).toEqual([]);
});

test('escribir un prefijo de otro usuario no agrega a nadie; confirmar sí agrega', async ({ page }) => {
  const errores = await abrirScouting(page);
  const par = await parPrefijo(page);
  expect(par).toBeTruthy();

  const antes = (await elegidos(page)).length;
  const inp = page.locator('#scAdd');
  await inp.pressSequentially(par.corto);
  expect((await elegidos(page)).length).toBe(antes);

  await inp.pressSequentially(par.largo.slice(par.corto.length));
  expect((await elegidos(page)).length).toBe(antes);

  await inp.press('Enter');
  expect((await elegidos(page)).length).toBe(antes + 1);
  expect(await enRadar(page, () => P.find(x => x.id === SC_SEL[SC_SEL.length - 1]).u)).toBe(par.largo);
  expect(errores).toEqual([]);
});

test('elegir del datalist agrega al creador', async ({ page }) => {
  const errores = await abrirScouting(page);
  const u = await enRadar(page, () => P.find(p => !SC_SEL.includes(p.id)).u);

  const antes = (await elegidos(page)).length;
  const inp = page.locator('#scAdd');
  await inp.pressSequentially(u);
  await inp.dispatchEvent('change');   // es lo que dispara elegir una opción del datalist

  expect((await elegidos(page)).length).toBe(antes + 1);
  expect(await enRadar(page, () => P.find(x => x.id === SC_SEL[SC_SEL.length - 1]).u)).toBe(u);
  expect(errores).toEqual([]);
});

// Salir del campo también dispara change, pero no es confirmar: el que va escribiendo "ana"
// camino a "ana_m" y hace clic en otra parte no eligió a nadie.
test('escribir un prefijo de otro usuario y hacer clic afuera no agrega a nadie', async ({ page }) => {
  const errores = await abrirScouting(page);
  const par = await parPrefijo(page);
  expect(par).toBeTruthy();

  const antes = await enRadar(page, () => [...SC_SEL]);
  await page.locator('#scAdd').pressSequentially(par.corto);
  await page.click('#scH2');

  expect(await enRadar(page, () => [...SC_SEL])).toEqual(antes);
  expect(errores).toEqual([]);
});

test('con algo escrito, apretar "−" en una fila saca esa fila y no agrega lo escrito', async ({ page }) => {
  const errores = await abrirScouting(page);
  const u = await enRadar(page, () => P.find(p => !SC_SEL.includes(p.id)).u);

  const antes = await enRadar(page, () => [...SC_SEL]);
  await page.locator('#scAdd').pressSequentially(u);
  await page.locator('#scSalida [data-scq]').first().click();

  expect(await enRadar(page, () => [...SC_SEL])).toEqual(antes.slice(1));
  expect(errores).toEqual([]);
});

test('salir del campo con un usuario que no existe no avisa nada', async ({ page }) => {
  const errores = await abrirScouting(page);
  const texto = 'zz_nadie_se_llama_asi';
  expect(await enRadar(page, (t) => P.some(p => sinAc(p.u).includes(t)), texto)).toBe(false);

  await page.locator('#scAdd').pressSequentially(texto);
  await page.click('#scH2');

  expect(await page.locator('#scAviso').innerText()).toBe('');
  expect(errores).toEqual([]);
});

test('un usuario repetido no se agrega a la primera persona que calce', async ({ page }) => {
  // Los creadores de alta manual no se funden con la base, así que pueden dejar dos personas
  // distintas con el mismo usuario. Agregar a mano tiene que avisar, no elegir una al azar.
  const errores = await abrirRadar(page);
  const u = await enRadar(page, () => P[0].u);
  // Un alta manual con ese usuario, como si viniera de la base (desde S19 las altas viven ahí). Se agrega
  // solo en esta sesión: no se guarda, para no dejarle un repetido a los demás tests.
  await enRadar(page, (x) => { agregarPersona(prepararPersona(manAPersona({ u: x, red: 'INSTA', seg: 9000 }))); }, u);
  expect(await enRadar(page, (x) => P.filter(p => p.u === x).length, u)).toBe(2);

  await page.click('#navScout');
  await page.waitForSelector('#vScout:not(.oculto)');
  await page.click('#scProponer');
  await page.waitForSelector('#scAdd');

  const antes = await enRadar(page, () => [...SC_SEL]);
  const inp = page.locator('#scAdd');
  await inp.pressSequentially(u);
  await inp.dispatchEvent('change');

  expect(await enRadar(page, () => [...SC_SEL])).toEqual(antes);
  await expect(page.locator('#scAviso')).toContainText('repetido');
  expect(errores).toEqual([]);
});

test('elegir una de las opciones repetidas agrega a esa persona, no a la otra', async ({ page }) => {
  const errores = await abrirRadar(page);
  // alguien sin TikTok y sin otro usuario igual: así la opción del alta manual, que es de
  // TikTok, se reconoce por lo que dice y no por el lugar que ocupa en la lista
  const u = await enRadar(page, () => P.find(p => !p.redes.includes('TIK_TOK')
    && P.filter(x => sinAc(x.u) === sinAc(p.u)).length === 1).u);
  // Un alta manual con ese usuario, como si viniera de la base (desde S19 las altas viven ahí). Se agrega
  // solo en esta sesión: no se guarda, para no dejarle un repetido a los demás tests.
  await enRadar(page, (x) => { agregarPersona(prepararPersona(manAPersona({ u: x, red: 'TIK_TOK', seg: 9000 }))); }, u);
  await page.click('#navScout');
  await page.waitForSelector('#vScout:not(.oculto)');
  await page.click('#scProponer');
  await page.waitForSelector('#scAdd');

  const inp = page.locator('#scAdd');
  await inp.pressSequentially(u);
  await inp.press('Enter');   // avisa que es ambiguo y deja las dos opciones en el datalist

  const opciones = await page.locator('#scLista option').evaluateAll(
    (os) => os.map(o => o.value));
  expect(opciones.length).toBe(2);
  const delManual = opciones.find(o => o.includes('TikTok'));
  expect(delManual).toBeTruthy();
  // y la etiqueta avisa que es un alta manual: la de la base no lo dice
  expect(opciones.filter(o => o.includes('alta manual'))).toEqual([delManual]);
  await inp.fill('');
  await inp.pressSequentially(delManual);
  await inp.dispatchEvent('change');

  expect(await enRadar(page, () => SC_SEL[SC_SEL.length - 1])).toBe('man:' + u);
  expect(errores).toEqual([]);
});

test('dos usuarios que solo cambian en mayúsculas se ofrecen por separado', async ({ page }) => {
  // La búsqueda no distingue mayúsculas: "ana" y "ANA" son el mismo usuario repetido, y la lista
  // tiene que ofrecer a cada uno con su etiqueta, o elegir cualquiera vuelve a dar "repetido".
  // El de mayúsculas entra como alta manual en memoria, no por el formulario.
  const errores = await abrirRadar(page);
  // alguien bajo el mínimo de seguidores del brief, para que no esté ya en la propuesta
  const base = await enRadar(page, () => {
    const p = P.find(x => /^[a-z0-9._]*[a-z][a-z0-9._]*$/.test(x.u) && (x.seg || 0) < 5000);
    return { id: p.id, u: p.u };
  });
  const mayus = base.u.toUpperCase();
  // Un alta manual con ese usuario, como si viniera de la base (desde S19 las altas viven ahí). Se agrega
  // solo en esta sesión: no se guarda, para no dejarle un repetido a los demás tests.
  await enRadar(page, (x) => { agregarPersona(prepararPersona(manAPersona({ u: x, red: 'TIK_TOK', seg: 1000 }))); }, mayus);
  expect(await enRadar(page, (x) => P.filter(p => sinAc(p.u) === x).length, base.u)).toBe(2);
  await page.click('#navScout');
  await page.waitForSelector('#vScout:not(.oculto)');
  await page.click('#scProponer');
  await page.waitForSelector('#scAdd');

  const inp = page.locator('#scAdd');
  const elegir = async (usuario) => {
    await inp.fill(base.u);
    await inp.press('Enter');   // es ambiguo: deja en el datalist una opción por persona
    const opciones = await page.locator('#scLista option').evaluateAll(
      (os) => os.map(o => o.value));
    expect(opciones.length).toBe(2);
    const opcion = opciones.find(o => o.startsWith(usuario + ' · '));
    expect(opcion).toBeTruthy();
    await inp.fill(opcion);
    await inp.dispatchEvent('change');
  };

  await elegir(mayus);
  expect(await enRadar(page, () => SC_SEL[SC_SEL.length - 1])).toBe('man:' + mayus);
  await elegir(base.u);
  expect(await enRadar(page, () => SC_SEL[SC_SEL.length - 1])).toBe(base.id);
  expect(errores).toEqual([]);
});

test('con presupuesto, la nota desglosa cuántos son pagados y cuántos van por canje', async ({ page }) => {
  const errores = await abrirScouting(page);
  await enRadar(page, () => { $('scPres').value = '3000000'; $('scPz').value = '1'; scProponer(); });

  const sel = await elegidos(page);
  const pagados = sel.filter(x => x.costo > 0).length;
  const canje = sel.length - pagados;
  expect(pagados).toBeGreaterThan(0);
  expect(canje).toBeGreaterThan(0);

  const nota = (await page.locator('#scNota').innerText()).replace(/\s+/g, ' ');
  expect(nota).toContain(`${pagados} pagados`);
  expect(nota).toContain(`${canje} por canje`);
  expect(errores).toEqual([]);
});

test('con presupuesto que no alcanza ninguna tarifa, la nota lo dice y no anota un gasto vacío', async ({ page }) => {
  const errores = await abrirScouting(page);
  // un peso menos que la tarifa más barata de las que calzan: no puede entrar ningún pagado
  await enRadar(page, () => {
    $('scPz').value = '1';
    const tarifas = scCandidatos(scBrief()).map(scCosto).filter(c => c > 0);
    $('scPres').value = String(Math.min(...tarifas) - 1);
    scProponer();
  });

  const sel = await elegidos(page);
  expect(sel.filter(x => x.costo > 0).length).toBe(0);
  const nota = (await page.locator('#scNota').innerText()).replace(/\s+/g, ' ');
  expect(nota).toContain(`0 pagados y ${sel.length} por canje`);
  expect(nota).not.toContain('—');   // clp(0): "0 pagados por — y 12 por canje"
  expect(nota).toMatch(/no alcanza para ninguna tarifa/i);
  expect(errores).toEqual([]);
});

test('con presupuesto y nadie con tarifa en el brief, la nota lo dice', async ({ page }) => {
  const errores = await abrirScouting(page);
  const nicho = await enRadar(page, () => [...$('scNicho').options].map(o => o.value)
    .find(n => { $('scNicho').value = n;
      const cand = scCandidatos(scBrief());
      return n && cand.length && !cand.some(p => scCosto(p) > 0); }));
  expect(nicho).toBeTruthy();

  await enRadar(page, (n) => { $('scNicho').value = n; $('scPres').value = '3000000'; scProponer(); },
    nicho);

  const nota = (await page.locator('#scNota').innerText()).replace(/\s+/g, ' ');
  expect(nota).not.toContain('—');
  expect(nota).toMatch(/ninguno de los que calzan tiene tarifa/i);
  expect(nota).not.toMatch(/no alcanza/i);
  expect(errores).toEqual([]);
});

// La nota cuenta lo que hay en la propuesta: si se quita o se agrega a mano, tiene que seguir
// diciendo lo mismo que los KPIs, no lo que se propuso al principio.
test('con presupuesto, después de quitar a mano la nota desglosa lo que quedó', async ({ page }) => {
  const errores = await abrirScouting(page);
  await enRadar(page, () => { $('scPres').value = '3000000'; $('scPz').value = '2'; scProponer(); });

  // el "−" del primer pagado (las filas van en el orden de SC_SEL)
  const i = await enRadar(page, () => SC_SEL.findIndex(id => scCosto(P.find(x => x.id === id)) > 0));
  expect(i).toBeGreaterThanOrEqual(0);
  await page.locator('#scSalida [data-scq]').nth(i).click();

  const sel = await elegidos(page);
  const pagados = sel.filter(x => x.costo > 0);
  const gasto = pagados.reduce((a, x) => a + x.costo * 2, 0);
  const nota = (await page.locator('#scNota').innerText()).replace(/\s+/g, ' ');
  expect(nota).toContain(`entran ${sel.length}:`);
  expect(nota).toContain(`${pagados.length} ${pagados.length === 1 ? 'pagado' : 'pagados'}`
    + ` por $${new Intl.NumberFormat('es-CL').format(gasto)}`);
  expect(nota).toContain(`${sel.length - pagados.length} por canje`);
  expect(errores).toEqual([]);
});

test('sin presupuesto, después de quitar a mano la nota cuenta la lista que quedó', async ({ page }) => {
  const errores = await abrirScouting(page);
  await enRadar(page, () => { $('scPres').value = '0'; scProponer(); });

  await page.locator('#scSalida [data-scq]').first().click();

  const n = (await elegidos(page)).length;
  const nota = (await page.locator('#scNota').innerText()).replace(/\s+/g, ' ');
  expect(nota).toContain(`lista corta de ${n};`);
  expect(errores).toEqual([]);
});
