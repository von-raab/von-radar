// S3 — Alta manual y editor de plantillas (docs/slices/S3-alta-manual-y-editor.md).
// Los datos de contacto reales no se tocan acá: los creadores de prueba se inventan y de los
// que ya están en la base solo se usan ids, conteos y el usuario público.
import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

// Desde S19 las altas y las ediciones quedan en el Supabase local, que comparten todos los tests de la
// corrida: los creadores inventados llevan este sufijo para no chocar entre sí ni con otra corrida.
const SUF = Date.now().toString(36);

// Huella de un valor (tipo + texto), para comparar un dato de la base sin sacarlo de la página:
// el test solo le pasa la huella del valor original. Es la misma cuenta que hace huellaEnPagina.
const huella = (v) => createHash('sha256').update(typeof v + ':' + String(v)).digest('hex');

// Da de alta un creador por la interfaz, como lo haría el equipo.
const altaManual = async (page, campos) => {
  await page.click('#navBusca');
  await page.click('#bAlta');
  for (const [k, v] of Object.entries(campos)) await page.fill('#ma_' + k, v);
  await page.click('#maGuardar');
};
// Espera a que lo guardado llegue a la base (el alta y el editor se ven al tiro y guardan detrás).
const guardado = (page) => enRadar(page, () => guardadosPendientes());

test('3.1 · un creador agregado a mano sigue completo después de recargar', async ({ page }) => {
  const errores = await abrirRadar(page);
  const u = 'creadordeprueba3' + SUF;
  await altaManual(page, { u, seg: '23000', er: '4.5' });
  await page.waitForSelector('#cmpw:not(.on)');
  await guardado(page);

  await page.reload();
  await page.waitForSelector('#hKpis .hk');

  const d = await enRadar(page, (u) => {
    const p = P.find(x => x.id === 'man:' + u);
    if (!p) return { existe: false };
    return { existe: true, tier: p.tier, tipoErOk: typeof p.erOk, erOk: p.erOk,
             tieneChl: 'chl' in p, tieneMarcas: Array.isArray(p.marcas),
             cartaRota: carta(p).includes('t-undefined') };
  }, u);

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
  // alguien de la base con una cuenta cuyo usuario no es el principal de nadie: solo está en
  // cuentas[].u. Si una captura trae una cuenta sin usuario (c.u null), no se elige ni rompe.
  const quien = await enRadar(page, () => {
    const min = s => (s || '').toLowerCase();
    const principales = new Set(P.map(x => min(x.u)));
    const soloEnCuenta = c => c.u && !principales.has(min(c.u));
    const p = P.find(x => x.cuentas.some(soloEnCuenta));
    return { principal: p.u, soloEnCuenta: p.cuentas.find(soloEnCuenta).u };
  });

  const mayus = await intentarDuplicado(page, quien.principal.toUpperCase());
  expect(mayus.aviso).toContain('Ya existe');
  expect(mayus.entro).toBe(false);

  const otraRed = await intentarDuplicado(page, quien.soloEnCuenta);
  expect(otraRed.aviso).toContain('Ya existe');
  expect(otraRed.entro).toBe(false);

  const otraRedMayus = await intentarDuplicado(page, quien.soloEnCuenta.toUpperCase());
  expect(otraRedMayus.aviso).toContain('Ya existe');
  expect(otraRedMayus.entro).toBe(false);

  expect(errores).toEqual([]);
});

test('3.3 · el engagement del alta y del editor siempre se lee en %', async ({ page }) => {
  const errores = await abrirRadar(page);

  const helper = await enRadar(page, () => [erDesdePct('0.8'), erDesdePct('4,5'),
    erDesdePct(''), erDesdePct('0,8'), erDesdePct(null)]);
  expect(helper).toEqual([0.008, 0.045, null, 0.008, null]);

  // el alta: "0.8", el literal del bug, es 0,8 % y no 80 %; con coma, lo mismo
  for (const [u, er] of [['creadordeprueba33' + SUF, '0.8'], ['creadordeprueba34' + SUF, '0,8']]) {
    await altaManual(page, { u, seg: '12000', er });
    await page.click('#fc');   // cierra la ficha que abre el alta
    const alta = await enRadar(page, (x) => {
      const p = P.find(q => q.id === 'man:' + x);
      return { er: p.er, cuenta: p.cuentas[0].er };
    }, u);
    expect(alta).toEqual({ er: 0.008, cuenta: 0.008 });
  }

  // el editor: lo mismo con el campo "Engagement %"
  const edicion = await enRadar(page, (u) => {
    const p = P.find(x => x.id === 'man:' + u);
    EDITS[p.id] = { erpct: '4,5' };
    aplicarEdit(p);
    return p.er;
  }, 'creadordeprueba33' + SUF);
  expect(edicion).toBe(0.045);

  expect(errores).toEqual([]);
});

test('3.5 · "en la base" muestra el original aunque ya se haya editado', async ({ page }) => {
  const errores = await abrirRadar(page);
  // Se compara adentro y vuelven booleanos: si falla, el log no muestra la comuna de alguien real.
  const r = await enRadar(page, (inventada) => {
    const p = P.find(x => x.comuna && !x.manual);
    const original = p.comuna;
    EDITS[p.id] = { comuna: inventada };
    aplicarEdit(p);
    abrirEditor(p.id);
    return {
      enLaBaseEsLaOriginal: document.querySelector('label:has(#ed_comuna) .edorig')
        .textContent.trim() === 'en la base: ' + original,
      campoConLoEditado: document.getElementById('ed_comuna').value === inventada,
    };
  }, 'Comuna inventada');
  expect(r).toEqual({ enLaBaseEsLaOriginal: true, campoConLoEditado: true });
  expect(errores).toEqual([]);
});

// Abre el editor de una persona, escribe un campo (vacío = borrarlo) y guarda.
const editarCampo = async (page, id, campo, valor) => {
  await enRadar(page, (x) => abrirEditor(x), id);
  await page.fill('#ed_' + campo, valor);
  await page.click('#edGuardar');
  await page.waitForSelector('#fc');   // la ficha que se abre después de guardar
};
const editarComuna = (page, id, comuna) => editarCampo(page, id, 'comuna', comuna);

test('3.4 · vaciar un campo del editor devuelve el valor de la base, sin recargar', async ({ page }) => {
  const errores = await abrirRadar(page);
  // No fusionada: su registro del JSON embebido tiene el mismo id y la comuna tal como llegó. Una del seed
  // que ningún otro test edita: desde S19 lo editado queda en la base que comparten.
  const id = await enRadar(page, () => P.find(x => x.u === 'sintetica_41').id);
  // Todo se compara adentro y vuelven booleanos: si falla, el log no muestra la comuna de alguien real.

  await editarComuna(page, id, 'Comuna inventada');
  expect(await enRadar(page, (x, inventada) => {
    const p = P.find(q => q.id === x);
    return { comuna: p.comuna === inventada, contacto: p.contacto.comuna === inventada };
  }, id, 'Comuna inventada')).toEqual({ comuna: true, contacto: true });

  await editarComuna(page, id, '');
  await guardado(page);
  // en la base, lo vigente de la comuna es "volver a lo cargado" (la última edición, con valor null)
  const [ultima] = await leerBase(`ediciones?select=valor&persona_id=eq.${encodeURIComponent(id)}&campo=eq.comuna&order=id.desc&limit=1`);
  expect(ultima.valor).toBeNull();
  // La original sale de la base, sin pasar por el código que se está probando: desde S18 se lee por la
  // Data API (antes, del JSON de datos del repo). La comuna de la persona es su columna; la del contacto
  // vive en contactos.extra.
  const [base] = await leerBase(`personas?select=comuna&id=eq.${encodeURIComponent(id)}`);
  const [contacto] = await leerBase(`contactos?select=extra&persona_id=eq.${encodeURIComponent(id)}`);
  const original = { comuna: huella(base.comuna ?? undefined), contacto: huella(contacto?.extra?.comuna) };
  expect(await enRadar(page, async (x, o) => {
    const huellaEnPagina = async (v) => [...new Uint8Array(await crypto.subtle.digest('SHA-256',
      new TextEncoder().encode(typeof v + ':' + String(v))))].map(b => b.toString(16).padStart(2, '0')).join('');
    const p = P.find(q => q.id === x);
    return { comuna: await huellaEnPagina(p.comuna) === o.comuna,
             contacto: await huellaEnPagina(p.contacto.comuna) === o.contacto,
             // sin ningún campo editado ya no hay edición, y p.editado desaparece
             marcadaComoEditada: (p.editado || []).includes('comuna') };
  }, id, original)).toEqual({ comuna: true, contacto: true, marcadaComoEditada: false });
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

// 3.7 (la migración de claves de localStorage al id vigente de las personas fusionadas) salió con S19: el
// trabajo ya no vive en el navegador. El paso al id vigente corre al importar lo de antes y lo prueba
// src/calculo/trabajo.test.js.

// ---------- revisión de código ----------

test('I1 · guardar el editor no trae de vuelta un erOk calculado con el tope viejo', async ({ page }) => {
  const errores = await abrirRadar(page);
  // engagement confiable con el tope por defecto (25 %), que deja de serlo con un tope de 10 %
  const id = await enRadar(page, () =>
    P.find(p => !p.manual && !p.er_dudoso && p.er > 0.12 && p.er <= 0.25).id);

  await editarCampo(page, id, 'nota', 'Primera nota');   // acá se saca la copia original
  const conTopeBajo = await enRadar(page, (x) => {
    CFG.er_tope = 0.10; recalcER();                       // lo mismo que guardar la configuración
    return P.find(p => p.id === x).erOk;
  }, id);
  expect(conTopeBajo).toBe(false);

  await editarCampo(page, id, 'nota', 'Segunda nota');   // sin tocar el engagement
  expect(await enRadar(page, (x) => P.find(p => p.id === x).erOk, id)).toBe(false);
  expect(errores).toEqual([]);
});

test('I1 · el engagement editado se evalúa con la misma regla que recalcER', async ({ page }) => {
  const errores = await abrirRadar(page);
  // La única persona marcada "dudosa" (una de sus redes tuvo un engagement viral) bajo el tope:
  // recalcER la deja a revisar, así que editarle el engagement no puede dejarla confiable.
  const r = await enRadar(page, () => {
    const p = P.find(x => x.er_dudoso && x.er != null && x.er <= CFG.er_tope);
    EDITS[p.id] = { erpct: '5' };
    aplicarEdit(p);
    const alEditar = p.erOk;
    recalcER();
    return { alEditar, despuesDeRecalcular: p.erOk };
  });
  expect(r).toEqual({ alEditar: false, despuesDeRecalcular: false });
  expect(errores).toEqual([]);
});

test('I2 · el engagement lee el punto como decimal, nunca como separador de miles', async ({ page }) => {
  const errores = await abrirRadar(page);
  const casos = [
    ['0.8', 0.008], ['0,8', 0.008], ['4,5', 0.045], ['4.5', 0.045], ['4,5 %', 0.045],
    ['0.045', 0.00045], ['3.456', 0.03456], ['1.250', 0.0125], ['0', 0],
    ['-3', null], ['abc', null], ['', null],
  ];
  const leidos = await enRadar(page, (ts) => ts.map(t => erDesdePct(t)), casos.map(c => c[0]));
  expect(leidos).toEqual(casos.map(c => c[1]));
  expect(errores).toEqual([]);
});

// I3 (la regla radar_er_v2 sobre lo guardado en el navegador, una sola vez y sin multiplicar dos veces)
// salió con S19: ahora corre al importar el archivo de S11 y la prueban los tests de src/calculo/trabajo.test.js,
// con los mismos valores.

test('M5 · el alta muestra cómo lee el engagement y no guarda uno que no se entiende', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.click('#navBusca');
  await page.click('#bAlta');
  const u = 'creadordeprueba5' + SUF;
  await page.fill('#ma_u', u);
  await page.fill('#ma_seg', '12000');
  await page.fill('#ma_er', '0.8');
  expect(await page.textContent('label:has(#ma_er)')).toContain('se lee como 0,8%');

  await page.fill('#ma_er', 'cuatro');
  await page.click('#maGuardar');
  expect(await page.textContent('#maAviso')).toContain('engagement');
  await guardado(page);
  expect(await enRadar(page, (u) => P.some(p => p.id === 'man:' + u), u)).toBe(false);
  expect(await leerBase(`personas?select=id&id=eq.${encodeURIComponent('man:' + u)}`, { contar: true })).toBe(0);
  expect(errores).toEqual([]);
});

test('M5 · el editor muestra el engagement con el formato de la app y no guarda uno que no se entiende', async ({ page }) => {
  const errores = await abrirRadar(page);
  await altaManual(page, { u: 'creadordeprueba55' + SUF, seg: '12000', er: '4,56' });
  await page.waitForSelector('#fc');   // la ficha que se abre después del alta
  const id = 'man:creadordeprueba55' + SUF;

  await enRadar(page, (x) => abrirEditor(x), id);
  expect(await page.textContent('label:has(#ed_erpct)')).toContain('en la base: 4,56%');
  await page.fill('#ed_erpct', '0.8');
  expect(await page.textContent('label:has(#ed_erpct)')).toContain('se lee como 0,8%');

  await page.fill('#ed_erpct', 'abc');
  await page.click('#edGuardar');
  expect(await page.textContent('#edAviso')).toContain('engagement');
  expect(await enRadar(page, (x) => x in EDITS, id)).toBe(false);
  expect(errores).toEqual([]);
});

test('M8 · vaciar todos los campos del editor borra la edición en vez de guardar solo la fecha', async ({ page }) => {
  const errores = await abrirRadar(page);
  // una del seed que ningún otro test edita: desde S19 lo editado queda en la base que comparten
  const id = await enRadar(page, () => P.find(x => x.u === 'sintetica_43').id);

  await editarCampo(page, id, 'nota', 'Una nota del equipo');
  await editarCampo(page, id, 'nota', '');
  await guardado(page);
  expect(await enRadar(page, (x) => x in EDITS, id)).toBe(false);
  // en la base quedan las dos ediciones (es un historial) y la vigente es "sin nota"
  const filas = await leerBase(`ediciones?select=valor&persona_id=eq.${encodeURIComponent(id)}&campo=eq.nota&order=id`);
  expect(filas.map(f => f.valor)).toEqual(['Una nota del equipo', null]);
  // y otra sesión, al cargar, tampoco la ve editada
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  expect(await enRadar(page, (x) => x in EDITS, id)).toBe(false);

  // sin edición, el editor ya no ofrece "Borrar todo lo editado"
  await enRadar(page, (x) => abrirEditor(x), id);
  expect(await page.locator('#edBorrar').count()).toBe(0);
  expect(errores).toEqual([]);
});
