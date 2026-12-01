// Revisión de código del 2026-11-16 · números, links y cálculos (#3, #5, #6, #13, #21). Lo puro está en Vitest
// (calculo/, ui/formato.js, datos/); acá, lo que pasa en la pantalla. Todo es sintético (el fixture del importador) y lo
// que se escribe lleva un sufijo de esta corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;
const VENUS = 'camp-sintetica-uno';   // la campaña base del fixture (ver reportes-campanas.spec.mjs)
const enDias = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const abrirEnB = async (page, opciones) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page, opciones);
};
const aCrearCampana = async page => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
};

/* ---------- #6: los montos con punto de miles ---------- */

test('#6 · en B, el canje "50.000" se guarda como 50000 y lo que no es un número se dice en el campo', async ({ page }) => {
  const errores = await abrirEnB(page);
  await aCrearCampana(page);
  await page.fill('#cHasta', enDias(20));
  const primero = page.locator('#sug [data-add]:not([aria-disabled="true"])').first();
  const id = await primero.getAttribute('data-add');
  await primero.click();

  const canje = page.locator('#selBody .invb tbody tr').first().locator('[data-canje]');
  await expect(canje).toHaveAttribute('type', 'text');
  await expect(canje).toHaveAttribute('data-num', 'monto');
  // algo que no es un número: el campo lo dice y no queda canje
  await canje.fill('cincuenta');
  await canje.dispatchEvent('change');
  await expect(canje).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#selBody .numaviso')).toHaveText('No es un número: escríbelo como 50.000.');
  // con punto de miles: cincuenta mil, y el aviso se va
  await canje.fill('50.000');
  await canje.dispatchEvent('change');
  await expect(page.locator('#selBody .numaviso')).toHaveCount(0);
  await expect(canje).not.toHaveAttribute('aria-invalid', 'true');

  await page.fill('#cNom', `Canje ${SUF}`);
  await page.fill('#cCli', 'Cliente revisión');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  const cod = (await page.textContent('#cvCod')).trim();
  await enRadar(page, () => guardadosPendientes());
  const ruta = `campana_creadores?select=persona_id,extra&campana_id=eq.${q(cod)}`;
  await expect.poll(async () => (await leerBase(ruta)).length, { timeout: 15000 }).toBe(1);
  const [inv] = await leerBase(ruta);
  expect(inv.persona_id).toBe(id);
  expect(inv.extra.canje).toBe(50000);
  expect(errores).toEqual([]);
});

test('#6 · en B, el presupuesto "3.000.000" y los seguidores mínimos "5.000" de Scouting se guardan enteros', async ({ page }) => {
  const errores = await abrirEnB(page);
  const cli = `Cliente revisión ${SUF}`;
  await enRadar(page, (cli) => {
    irA('scout');
    $('scLimpiar').click();
    $('scCli').value = cli; $('scCamp').value = '';
    $('scMin').value = '0'; $('scPres').value = '0'; $('scPz').value = '1';
    $('scComuna').value = ''; $('scNicho').value = ''; $('scRed').value = '';
    $('scSoloDesp').checked = false;
    SC_TRAMOS.clear();
    scProponer();
  }, cli);
  await enRadar(page, () => $('scSalvar').onclick());
  await enRadar(page, () => guardadosPendientes());
  const id = await enRadar(page, () => scActual().id);
  expect(id).toBeTruthy();

  await expect(page.locator('#scPres')).toHaveAttribute('type', 'text');
  await page.fill('#scPres', '3.000.000');
  await page.fill('#scMin', '5.000');
  expect(await enRadar(page, () => [scBrief().pres, scBrief().min])).toEqual([3000000, 5000]);
  await enRadar(page, () => scGuardarYa());
  await enRadar(page, () => guardadosPendientes());
  const [fila] = await leerBase(`propuestas?select=brief&id=eq.${q(id)}`);
  expect([fila.brief.pres, fila.brief.min]).toEqual([3000000, 5000]);
  expect(errores).toEqual([]);
});

test('#6 · en A los campos siguen siendo de número, como siempre', async ({ page }) => {
  const errores = await abrirRadar(page);
  for (const id of ['#scPres', '#scMin', '#cCosto', '#fCanjeMin']) await expect(page.locator(id)).toHaveAttribute('type', 'number');
  expect(await enRadar(page, () => { $('scPres').value = '3000000'; return scBrief().pres; })).toBe(3000000);
  expect(errores).toEqual([]);
});

/* ---------- #5: usuarios que empiezan con "_" y links que no son un perfil ---------- */

test('#5 · en B, "A quién invitamos" entiende el perfil de "_usuario" y no ofrece crear un creador con una URL', async ({ page }) => {
  const errores = await abrirEnB(page);
  await aCrearCampana(page);
  const handle = `_nadie_${SUF}`;
  await page.fill('#pegaIn', `https://www.instagram.com/${handle}/ https://www.instagram.com/p/ABC123xyz/`);
  await page.click('#pegaBtn');
  // el perfil: no está en la base, y el alta a mano se ofrece con el usuario, no con la URL
  const no = page.locator('#pegaRes .pegaq.no');
  await expect(no).toHaveCount(1);
  await expect(no).toContainText(`@${handle}`);
  await expect(no.locator('[data-alta]')).toHaveAttribute('data-alta', handle);
  // la publicación no es un perfil: se dice, sin alta
  const link = page.locator('#pegaRes .pegaq.sinperfil');
  await expect(link).toHaveCount(1);
  await expect(link).toContainText('ese link no es de un perfil');
  await expect(link.locator('[data-alta]')).toHaveCount(0);
  await expect(page.locator('#pegaRes')).not.toContainText('@https');
  expect(errores).toEqual([]);
});

/* ---------- #3: creador fundido ---------- */

// Un creador fundido con una fila de `personas` por red (como lo deja una campaña importada o un alta a mano con el
// mismo usuario): la de Instagram, con más seguidores, es la base; la de TikTok, otra fila con su propia cuenta. Los
// pares del fixture (par_00N) no sirven para esto: el importador ya los junta en UNA fila de personas (mapeo.js,
// agruparPersonas) con las dos cuentas, así que ahí la cuenta de TikTok sí es de la base.
const crearFundido = async (suf) => {
  const ig = `manual-rev3-${suf}-ig`, tt = `manual-rev3-${suf}-tt`, usuario = `rev3_${suf}`;
  expect((await escribirBase('personas', { cuerpo: [
    { id: ig, usuario, usuario_norm: usuario, seg: 8000, origen: 'manual' },
    { id: tt, usuario, usuario_norm: usuario, seg: 2000, origen: 'manual' },
  ] })).status).toBe(201);
  expect((await escribirBase('cuentas', { cuerpo: [
    { persona_id: ig, red: 'INSTA', usuario, usuario_norm: usuario, seg: 8000 },
    { persona_id: tt, red: 'TIK_TOK', usuario, usuario_norm: usuario, seg: 2000 },
  ] })).status).toBe(201);
  return { ig, tt, usuario };
};
const borrarFundido = ({ ig, tt }) => escribirBase(`personas?id=in.(${q(ig)},${q(tt)})`, { metodo: 'DELETE' });

test('#3 · en un creador fundido, la audiencia de la red que no es de la base se guarda en la fila de esa cuenta', async ({ page }) => {
  const f = await crearFundido(`a${SUF}`);
  try {
    const errores = await abrirRadar(page);
    const valor = `S-${SUF}`;
    const r = await enRadar(page, (u) => {
      const p = P.find(x => x.u === u);
      const i = p.cuentas.findIndex(c => c.red === 'TIK_TOK');
      A_ID = p.id; aRellenarRedes(p); $('aRed').value = String(i); aInforme();
      return { base: p.id, fundida: p.fundida, clave: A_ACT.clave };
    }, f.usuario);
    expect(r).toEqual({ base: f.ig, fundida: 2, clave: `${f.tt}|TIK_TOK` });
    const g = await enRadar(page, (k, v) => aGuardar(k, { edad_1: v }), r.clave, valor);
    expect(g.ok).toBe(true);
    const [c] = await leerBase(`cuentas?select=audiencia_manual&persona_id=eq.${q(f.tt)}&red=eq.TIK_TOK`);
    expect(c.audiencia_manual).toEqual({ edad_1: valor });
    expect(errores).toEqual([]);
  } finally { await borrarFundido(f); }
});

test('#3 · en B, el admin que corrige el usuario de la red que no es de la base la busca en su fila', async ({ page }) => {
  const f = await crearFundido(`b${SUF}`);
  try {
    const errores = await abrirEnB(page, { rol: 'admin' });
    // sin guardar: lo que el editor mandaría a guardarCuentas
    const cambio = await enRadar(page, (u) => {
      const p = P.find(x => x.u === u);
      const lista = document.createElement('div');
      lista.innerHTML = p.cuentas.map(filaRed).join('');
      lista.querySelector('.edred[data-red="TIK_TOK"] .edredu').value = u + '_nuevo';
      const r = redesDelEditor(p, lista);
      return { base: p.id, cambios: r.cambios.map(c => [c.red, c.persona_id]) };
    }, f.usuario);
    expect(cambio).toEqual({ base: f.ig, cambios: [['TIK_TOK', f.tt]] });
    expect(errores).toEqual([]);
  } finally { await borrarFundido(f); }
});

/* ---------- #13: el reporte de campaña ---------- */

test('#13 · el reporte de campaña no muestra piezas ni creadores de otra campaña, aunque se llame igual', async ({ page }) => {
  const errores = await abrirRadar(page);
  const ajeno = await enRadar(page, (idVenus) => {
    const venus = M.campanas.find(c => c.id === idVenus);
    // una homónima de otro cliente, en el mismo período
    M.campanas.push({ id: 'homonima-rev', nombre: venus.nombre, tipo: 'campana', cliente: 'Otra marca',
      desde: venus.desde, hasta: venus.hasta, redes: 'Instagram', influencers: 1, perfiles: 1, activos: 1, piezas: 1,
      impresiones: 1, emv: 1, carga: venus.hasta });
    // alguien de Venus publicó también en la homónima, dentro del período, una pieza carísima
    const de = P.find(p => (p.hist || []).some(h => h.cid === idVenus));
    de.hist = [...de.hist, { cid: 'homonima-rev', c: venus.nombre, cli: 'Otra marca', act: 1, pub: 1, imp: 1, emv: 9e9 }];
    de.top_posts = [...(de.top_posts || []), { tipo: 'IG_REEL', network: 'INSTA', fecha: venus.desde, cid: 'homonima-rev',
      impresiones: 9e6, er: 0.5, emv_clp: 9e9 }];
    // y alguien que no estuvo en Venus, solo en la homónima
    const solo = P.find(p => !(p.hist || []).some(h => h.cid === idVenus || h.c === venus.nombre));
    solo.hist = [...(solo.hist || []), { cid: 'homonima-rev', c: venus.nombre, cli: 'Otra marca', act: 1, pub: 1, imp: 1, emv: 8e9 }];
    return solo.u;
  }, VENUS);

  const filas = (titulo) => enRadar(page, (id, titulo) => {
    repCampana(id);
    const h3 = [...$('repSalida').querySelectorAll('h3')].find(h => h.textContent.trim() === titulo);
    return [...h3.nextElementSibling.querySelectorAll('tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim()));
  }, VENUS, titulo);
  const piezas = await filas('Mejores piezas');
  expect(piezas.length).toBeGreaterThan(0);
  expect(piezas.some(f => f[5] === '$9.000.000.000')).toBe(false);
  const top = await filas('Top 5 por EMV');
  expect(top.map(f => f[0])).not.toContain(ajeno);
  expect(top.some(f => f[5] === '$9.000.000.000' || f[5] === '$8.000.000.000')).toBe(false);
  expect(errores).toEqual([]);
});

/* ---------- #21: Estadística con una cuenta de 0 seguidores ---------- */

test('#21 · una pieza de una cuenta con 0 seguidores no rompe las razones por seguidor de Estadística', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    M.universo.push({ red: 'INSTA', quien: 'sin_seguidores', followers: 0, impresiones: 5000, emv_clp: 9000, er: 0.05,
      tipo: 'IG_REEL', fecha: '2026-10-01' });
    invalidarUniversos();
    const imp = universo('imp_seg').map(x => x.v), emv = universo('emv_seg').map(x => x.v);
    const s = logStats(imp);
    return { finitos: [...imp, ...emv].every(Number.isFinite), mu: Number.isFinite(s.mu), gm: Number.isFinite(s.gm) };
  });
  expect(r).toEqual({ finitos: true, mu: true, gm: true });
  await enRadar(page, () => { irA('est'); $('eVar').value = 'imp_seg'; pintarEst(); });
  await expect(page.locator('#vEst')).not.toContainText('Infinity');
  await expect(page.locator('#vEst')).not.toContainText('NaN');
  expect(errores).toEqual([]);
});
