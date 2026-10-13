// S3 — Alta manual y editor de plantillas (docs/slices/S3-alta-manual-y-editor.md).
// Los datos de contacto reales no se tocan acá: los creadores de prueba se inventan y de los
// que ya están en la base solo se usan ids, conteos y el usuario público.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

// Da de alta un creador por la interfaz, como lo haría el equipo.
const altaManual = async (page, campos) => {
  await page.click('#navBusca');
  await page.click('#bAlta');
  for (const [k, v] of Object.entries(campos)) await page.fill('#ma_' + k, v);
  await page.click('#maGuardar');
};

test('3.1 · un creador agregado a mano sigue completo después de recargar', async ({ page }) => {
  const errores = await abrirRadar(page);
  await altaManual(page, { u: 'creadordeprueba3', seg: '23000', er: '4.5' });
  await page.waitForSelector('#cmpw:not(.on)');

  await page.reload();
  await page.waitForSelector('#hKpis .hk');

  const d = await enRadar(page, (u) => {
    const p = P.find(x => x.id === 'man:' + u);
    if (!p) return { existe: false };
    return { existe: true, tier: p.tier, tipoErOk: typeof p.erOk, erOk: p.erOk,
             tieneChl: 'chl' in p, tieneMarcas: Array.isArray(p.marcas),
             cartaRota: carta(p).includes('t-undefined') };
  }, 'creadordeprueba3');

  expect(d.existe).toBe(true);
  expect(d.tier).toBe('plata');          // 23.000 seguidores → Micro
  expect(d.tipoErOk).toBe('boolean');
  expect(d.erOk).toBe(true);
  expect(d.tieneChl).toBe(true);
  expect(d.tieneMarcas).toBe(true);
  expect(d.cartaRota).toBe(false);
  expect(errores).toEqual([]);
});

// Intenta dar de alta a alguien que ya está en la base y devuelve el aviso y si entró o no.
const intentarDuplicado = async (page, u) => {
  const antes = await enRadar(page, () => P.length);
  await page.click('#bAlta');
  await page.fill('#ma_u', u);
  await page.fill('#ma_seg', '1000');
  await page.click('#maGuardar');
  const aviso = await page.evaluate(() => document.getElementById('maAviso')?.textContent || '');
  await page.evaluate(() => document.getElementById('maCancelar')?.click());
  const despues = await enRadar(page, () => P.length);
  return { aviso, entro: despues !== antes };
};

test('3.2 · el duplicado se detecta con mayúsculas y en las otras redes', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.click('#navBusca');
  // alguien de la base que tenga una cuenta con un usuario distinto al que se muestra
  const quien = await enRadar(page, () => {
    const p = P.find(x => x.cuentas.some(c => c.u && c.u.toLowerCase() !== x.u.toLowerCase()));
    const c = p.cuentas.find(c => c.u.toLowerCase() !== p.u.toLowerCase());
    return { principal: p.u, soloEnCuenta: c.u };
  });

  const mayus = await intentarDuplicado(page, quien.principal.toUpperCase());
  expect(mayus.aviso).toContain('Ya existe');
  expect(mayus.entro).toBe(false);

  const otraRed = await intentarDuplicado(page, quien.soloEnCuenta);
  expect(otraRed.aviso).toContain('Ya existe');
  expect(otraRed.entro).toBe(false);

  expect(errores).toEqual([]);
});

test('3.3 · el engagement del alta y del editor siempre se lee en %', async ({ page }) => {
  const errores = await abrirRadar(page);

  const helper = await enRadar(page, () => [erDesdePct('0.8'), erDesdePct('4,5'),
    erDesdePct(''), erDesdePct('0,8'), erDesdePct(null)]);
  expect(helper).toEqual([0.008, 0.045, null, 0.008, null]);

  // el alta: "0.8" es 0,8 %, no 80 %
  await altaManual(page, { u: 'creadordeprueba33', seg: '12000', er: '0,8' });
  await page.waitForSelector('#cmpw:not(.on)');
  const alta = await enRadar(page, (u) => {
    const p = P.find(x => x.id === 'man:' + u);
    return { er: p.er, cuenta: p.cuentas[0].er };
  }, 'creadordeprueba33');
  expect(alta.er).toBe(0.008);
  expect(alta.cuenta).toBe(0.008);

  // el editor: lo mismo con el campo "Engagement %"
  const edicion = await enRadar(page, (u) => {
    const p = P.find(x => x.id === 'man:' + u);
    EDITS[p.id] = { erpct: '4,5' };
    aplicarEdit(p);
    return p.er;
  }, 'creadordeprueba33');
  expect(edicion).toBe(0.045);

  expect(errores).toEqual([]);
});

test('3.5 · "en la base" muestra el original aunque ya se haya editado', async ({ page }) => {
  const errores = await abrirRadar(page);
  const quien = await enRadar(page, () => {
    const p = P.find(x => x.comuna && !x.manual);
    return { id: p.id, comuna: p.comuna };
  });

  await enRadar(page, (id) => {
    EDITS[id] = { comuna: 'Comuna inventada' };
    aplicarEdit(P.find(p => p.id === id));
    abrirEditor(id);
  }, quien.id);

  const enLaBase = await page.textContent('label:has(#ed_comuna) .edorig');
  expect(enLaBase.trim()).toBe('en la base: ' + quien.comuna);
  expect(await page.inputValue('#ed_comuna')).toBe('Comuna inventada');
  expect(errores).toEqual([]);
});

// Abre el editor de una persona, escribe la comuna (vacío = borrarla) y guarda.
const editarComuna = async (page, id, comuna) => {
  await enRadar(page, (x) => abrirEditor(x), id);
  await page.fill('#ed_comuna', comuna);
  await page.click('#edGuardar');
  await page.waitForSelector('#fc');   // la ficha que se abre después de guardar
};

test('3.4 · vaciar un campo del editor devuelve el valor de la base, sin recargar', async ({ page }) => {
  const errores = await abrirRadar(page);
  const quien = await enRadar(page, () => {
    const p = P.find(x => x.comuna && !x.manual);
    return { id: p.id, comuna: p.comuna };
  });

  await editarComuna(page, quien.id, 'Comuna inventada');
  const editada = await enRadar(page, (id) => {
    const p = P.find(x => x.id === id);
    return { comuna: p.comuna, contacto: p.contacto.comuna };
  }, quien.id);
  expect(editada).toEqual({ comuna: 'Comuna inventada', contacto: 'Comuna inventada' });

  await editarComuna(page, quien.id, '');
  const vaciada = await enRadar(page, (id) => {
    const p = P.find(x => x.id === id);
    return { comuna: p.comuna, contacto: p.contacto.comuna, editado: p.editado };
  }, quien.id);
  expect(vaciada.comuna).toBe(quien.comuna);
  expect(vaciada.contacto).toBe(quien.comuna);
  expect(vaciada.editado).not.toContain('comuna');
  expect(errores).toEqual([]);
});

test('3.6 · editar los seguidores no descuadra a las personas fusionadas', async ({ page }) => {
  const errores = await abrirRadar(page);
  const fusionada = await enRadar(page, () => {
    const p = P.find(x => x.cuentas.length > 1);
    return { id: p.id, cuentas: p.cuentas.map(c => c.seg) };
  });

  const total = await enRadar(page, (id) => {
    const p = P.find(x => x.id === id);
    EDITS[id] = { seg: '150000' };
    aplicarEdit(p);
    return { seg: p.seg, cuentas: p.cuentas.map(c => c.seg), tramo: p.tramo };
  }, fusionada.id);
  expect(total.seg).toBe(150000);
  expect(total.tramo).toBe('Macro');
  expect(total.cuentas).toEqual(fusionada.cuentas);   // cada red queda como estaba

  await enRadar(page, (id) => abrirEditor(id), fusionada.id);
  expect(await page.textContent('label:has(#ed_seg)')).toContain('reemplaza el total');

  // con una sola cuenta, el valor editado sí baja a esa cuenta
  const sola = await enRadar(page, () => P.find(x => x.cuentas.length === 1 && !x.manual).id);
  const una = await enRadar(page, (id) => {
    const p = P.find(x => x.id === id);
    EDITS[id] = { seg: '99000' };
    aplicarEdit(p);
    return { seg: p.seg, cuenta: p.cuentas[0].seg };
  }, sola);
  expect(una).toEqual({ seg: 99000, cuenta: 99000 });
  expect(errores).toEqual([]);
});

test('3.7 · la migración de claves al id vigente no se salta ninguna', async ({ page }) => {
  const errores = await abrirRadar(page);
  // ids viejos de las personas fusionadas: lo guardado con ellos se migra al id vigente
  const pares = await enRadar(page, () => P.filter(p => p.fundida).flatMap(p =>
    (p.ids || []).filter(id => id !== p.id).map(id => ({ viejo: id, nuevo: p.id }))));
  expect(pares.length).toBeGreaterThan(1);

  await page.evaluate((ps) => ps.forEach(({ viejo }, i) =>
    localStorage.setItem('radar_aud_' + viejo + '|INSTA', JSON.stringify({ n: i }))), pares);

  await page.reload();
  await page.waitForSelector('#hKpis .hk');

  const r = await page.evaluate((ps) => ({
    sinMigrar: ps.filter(({ viejo }) => localStorage.getItem('radar_aud_' + viejo + '|INSTA') !== null)
                 .map(({ viejo }) => viejo),
    migradas: [...new Set(ps.map(({ nuevo }) => nuevo))]
                .filter(nuevo => localStorage.getItem('radar_aud_' + nuevo + '|INSTA') !== null).length,
    esperadas: new Set(ps.map(({ nuevo }) => nuevo)).size,
  }), pares);

  expect(r.sinMigrar).toEqual([]);
  expect(r.migradas).toBe(r.esperadas);
  expect(errores).toEqual([]);
});
