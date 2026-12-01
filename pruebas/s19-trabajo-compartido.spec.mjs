// S19 · Trabajo compartido: lo que guarda una persona del equipo queda en Supabase, firmado con su autor y su
// fecha, y lo ve el resto al recargar. Dos sesiones a la vez: A (rol equipo) y B (rol admin), las dos miembros.
// Todo lo que se escribe es sintético y lleva un sufijo de esta corrida, para no chocar con otros tests.
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase, idDe } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// Los tests de este archivo corren en orden y en el mismo worker (sin saltarse los siguientes si uno falla): "Importar
// mis datos" y "Seguir donde quedé" guardan propuestas con el admin, y en paralelo (2 workers desde mejoras) "lo último
// que guardó esa persona" podía ser la importada del otro test.
test.describe.configure({ mode: 'default' });
const q = encodeURIComponent;

// Arma una propuesta con lo que calce y la guarda con el botón, como lo hace una persona.
const guardarPropuesta = async (page, cli) => {
  await enRadar(page, (cli) => {
    irA('scout');
    $('scCli').value = cli; $('scCamp').value = '';
    $('scMin').value = '0'; $('scPres').value = '0'; $('scPz').value = '1';
    $('scComuna').value = ''; $('scNicho').value = ''; $('scRed').value = '';
    $('scSoloDesp').checked = false;
    SC_TRAMOS.clear();
    scProponer();
  }, cli);
  await page.click('#scSalvar');
  await enRadar(page, () => guardadosPendientes());
};

const abrirComo = async (browser, rol) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errores = await abrirRadar(page, { rol });
  return { ctx, page, errores };
};

test('lo que guarda A lo ve B al recargar, firmado por A y con su fecha', async ({ browser }) => {
  const A = await abrirComo(browser, 'equipo');
  const cli = `Cliente S19 ${SUF} uno`;
  await guardarPropuesta(A.page, cli);
  await expect(A.page.locator('#guardado')).toHaveAttribute('data-estado', 'guardado');

  const [fila] = await leerBase(`propuestas?select=owner,updated_by,updated_at,seleccion&nombre=eq.${q(cli)}`);
  expect(fila.owner).toBe(idDe('equipo'));
  expect(fila.updated_by).toBe(idDe('equipo'));
  expect(Math.abs(Date.now() - Date.parse(fila.updated_at))).toBeLessThan(10 * 60 * 1000);
  expect(fila.seleccion).toEqual(await enRadar(A.page, () => SC_SEL));

  const B = await abrirComo(browser, 'admin');
  await enRadar(B.page, () => { irA('scout'); $('scGuardadas').onclick(); });
  await expect(B.page.locator('#cmpbox')).toContainText(cli);
  expect(A.errores).toEqual([]);
  expect(B.errores).toEqual([]);
  await A.ctx.close(); await B.ctx.close();
});

test('una edición de la plantilla la ve el resto del equipo, con autor y fecha', async ({ browser }) => {
  const [{ id }] = await leerBase('personas?select=id&usuario=eq.sintetica_47');
  const nota = `Nota S19 ${SUF}`;
  const A = await abrirComo(browser, 'equipo');
  await enRadar(A.page, (id) => abrirEditor(id), id);
  await A.page.fill('#ed_nota', nota);
  await A.page.click('#edGuardar');
  await enRadar(A.page, () => guardadosPendientes());

  const [ed] = await leerBase(`ediciones?select=valor,autor,creado&persona_id=eq.${q(id)}&campo=eq.nota&order=id.desc&limit=1`);
  expect(ed.valor).toBe(nota);
  expect(ed.autor).toBe(idDe('equipo'));
  expect(Math.abs(Date.now() - Date.parse(ed.creado))).toBeLessThan(10 * 60 * 1000);

  const B = await abrirComo(browser, 'admin');
  expect(await enRadar(B.page, (id) => (EDITS[id] || {}).nota, id)).toBe(nota);
  expect(await enRadar(B.page, (id) => PID.get(id).contacto.nota_equipo, id)).toBe(nota);
  expect(A.errores).toEqual([]);
  expect(B.errores).toEqual([]);
  await A.ctx.close(); await B.ctx.close();
});

test('si A y B editan la misma propuesta, el segundo recibe el aviso y no pisa nada', async ({ browser }) => {
  const A = await abrirComo(browser, 'equipo');
  const cli = `Cliente S19 ${SUF} dos`;
  await guardarPropuesta(A.page, cli);
  const B = await abrirComo(browser, 'admin');
  await enRadar(B.page, (cli) => {
    irA('scout'); $('scGuardadas').onclick();
    [...document.querySelectorAll('[data-scabrir]')].find(e => e.textContent.includes(cli)).click();
  }, cli);
  expect(await enRadar(B.page, () => SC_SEL)).toEqual(await enRadar(A.page, () => SC_SEL));

  // A saca a uno y se guarda solo
  await A.page.locator('#scSalida [data-scq]').first().click();
  expect((await enRadar(A.page, () => scGuardarYa())).ok).toBe(true);
  const deA = await enRadar(A.page, () => SC_SEL);

  // B, que leyó la versión anterior, saca a otro: la base no lo deja pisar
  await B.page.locator('#scSalida [data-scq]').last().click();
  const r = await enRadar(B.page, () => scGuardarYa());
  expect(r.ok).toBe(false);
  await expect(B.page.locator('#scConflicto')).toContainText('Alguien más editó esta propuesta');
  const [fila] = await leerBase(`propuestas?select=seleccion,version,updated_by&nombre=eq.${q(cli)}`);
  expect(fila.seleccion).toEqual(deA);
  expect(fila.version).toBe(2);
  expect(fila.updated_by).toBe(idDe('equipo'));

  // "Recargar" le trae lo que guardó A
  await B.page.click('#scRecargar');
  await expect(B.page.locator('#scConflicto')).toBeHidden();
  expect(await enRadar(B.page, () => SC_SEL)).toEqual(deA);
  expect(A.errores).toEqual([]);
  expect(B.errores).toEqual([]);
  await A.ctx.close(); await B.ctx.close();
});

test('"Importar mis datos" sube el JSON de S11 completo y una segunda vez no duplica nada', async ({ page }) => {
  const [x, y] = await leerBase('personas?select=id&usuario=in.(sintetica_45,sintetica_46)&order=usuario');
  const [{ red }] = await leerBase(`cuentas?select=red&persona_id=eq.${q(y.id)}&order=id&limit=1`);
  const u = `alta_s19_${SUF}`, camp = `imp-s19-${SUF}`, cli = `Importada S19 ${SUF}`, nota = `Importada ${SUF}`;
  // El paquete de "Exportar mis datos" (S11), sintético y sin la marca radar_er_v2: el "0.05" del alta es
  // del campo numérico viejo y se lee como 5 %.
  const paquete = JSON.stringify({
    formato: 'radar-datos-locales', version: 1, exportado: '2026-10-01T12:00:00.000Z',
    claves: {
      radar_edits: JSON.stringify({ [x.id]: { nota, fecha: '1-10-2026' } }),
      radar_manuales: JSON.stringify([{ u, seg: '1500', red: 'INSTA', er: '0.05' }]),
      radar_campanas: JSON.stringify([{ id: camp, nombre: `Campaña ${SUF}`, cliente: 'Cliente ficticio', tipo: 'campana',
        desde: '2026-09-01', hasta: '2026-09-30', redes: 'Instagram', influencers: 1 }]),
      radar_propuestas: JSON.stringify([{ cli, camp: '', ids: [x.id], pres: 0, pz: 1, min: 0, tramos: [], fecha: '1-10-2026' }]),
      radar_pers: JSON.stringify({ [y.id]: ['Cercano'] }),
      [`radar_aud_${y.id}|${red}`]: JSON.stringify({ edad_1: '10' }),
      radar_tema: 'dark',
    },
  });
  const importar = async () => {
    await page.click('#navMas');
    await page.click('#bImportar');
    await page.fill('#impTexto', paquete);
    await page.click('#impRevisar');
  };

  // S66: "Importar un archivo" está bajo "Migración desde la versión sin login", solo para admin
  const errores = await abrirRadar(page, { rol: 'admin' });
  await importar();
  await expect(page.locator('#impResumen')).toContainText('1 edición, 1 alta, 1 campaña, 1 propuesta');
  await page.click('#impConfirmar');
  await expect(page.locator('#impResultado')).toContainText('Listo');

  const [alta] = await leerBase(`personas?select=origen,er,created_by&id=eq.${q('man:' + u)}`);
  expect(alta).toEqual({ origen: 'manual', er: 0.05, created_by: idDe('admin') });
  expect(await leerBase(`cuentas?select=id&persona_id=eq.${q('man:' + u)}`, { contar: true })).toBe(1);
  const [ed] = await leerBase(`ediciones?select=valor,autor&persona_id=eq.${q(x.id)}&campo=eq.nota&order=id.desc&limit=1`);
  expect(ed).toEqual({ valor: nota, autor: idDe('admin') });
  // S81: una campaña o propuesta armada en el Radar la ve quien la creó (acá, el admin) o quien está a cargo: el
  // equipo ya no. Se leen con la sesión del admin.
  const [c] = await leerBase(`campanas?select=origen,created_by&id=eq.${q(camp)}`, { rol: 'admin' });
  expect(c).toEqual({ origen: 'radar', created_by: idDe('admin') });
  const [pr] = await leerBase(`propuestas?select=seleccion,owner&nombre=eq.${q(cli)}`, { rol: 'admin' });
  expect(pr).toEqual({ seleccion: [x.id], owner: idDe('admin') });
  const [py] = await leerBase(`personas?select=personalidad&id=eq.${q(y.id)}`);
  expect(py.personalidad).toContain('Cercano');
  const [cy] = await leerBase(`cuentas?select=audiencia_manual&persona_id=eq.${q(y.id)}&red=eq.${q(red)}`);
  expect(cy.audiencia_manual).toEqual({ edad_1: '10' });

  // la segunda vez, después de recargar, todo está repetido: no entra nada y la base queda igual
  const contar = async () => Promise.all([
    leerBase(`ediciones?select=id&persona_id=eq.${q(x.id)}&campo=eq.nota`, { contar: true }),
    leerBase(`propuestas?select=id&nombre=eq.${q(cli)}`, { contar: true, rol: 'admin' }),
    leerBase(`personas?select=id&id=eq.${q('man:' + u)}`, { contar: true }),
    leerBase(`campanas?select=id&id=eq.${q(camp)}`, { contar: true, rol: 'admin' }),
  ]);
  const antes = await contar();
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await importar();
  await expect(page.locator('#impResumen')).toContainText('0 ediciones, 0 altas, 0 campañas, 0 propuestas');
  await expect(page.locator('#impResumen')).toContainText('Ya estaban en la base');
  await expect(page.locator('#impConfirmar')).toBeDisabled();
  expect(await contar()).toEqual(antes);
  expect(errores).toEqual([]);
});

test('un usuario sin membresía no puede leer ni guardar el trabajo del equipo: la RLS lo rechaza', async () => {
  for (const tabla of ['propuestas', 'ediciones', 'campanas']) {
    expect((await leerBase(`${tabla}?select=*&limit=5`, { rol: 'sinacceso' })).length, tabla).toBe(0);
  }
  const [{ id, personalidad }] = await leerBase('personas?select=id,personalidad&usuario=eq.sintetica_44');
  const intentos = {
    propuesta: await escribirBase('propuestas', { rol: 'sinacceso', cuerpo: { nombre: 'intrusa' } }),
    edicion: await escribirBase('ediciones', { rol: 'sinacceso',
      cuerpo: { persona_id: id, campo: 'nota', valor: 'intrusa', autor: idDe('sinacceso') } }),
    campana: await escribirBase('campanas', { rol: 'sinacceso', cuerpo: { id: `intrusa-${SUF}`, nombre: 'intrusa' } }),
    alta: await escribirBase('personas', { rol: 'sinacceso',
      cuerpo: { id: `man:intrusa${SUF}`, usuario: 'intrusa', usuario_norm: 'intrusa', origen: 'manual' } }),
  };
  for (const [que, r] of Object.entries(intentos)) expect([401, 403], que).toContain(r.status);
  const cambio = await escribirBase(`personas?id=eq.${q(id)}`, { rol: 'sinacceso', metodo: 'PATCH',
    cuerpo: { personalidad: ['Intrusa'] } });
  expect(cambio.filas).toEqual([]);
  const [despues] = await leerBase(`personas?select=personalidad&id=eq.${q(id)}`);
  expect(despues.personalidad).toEqual(personalidad);
});

test('al entrar, "Seguir donde quedé" ofrece lo último que guardó esa persona', async ({ page }) => {
  // con el rol admin: casi ningún otro test guarda con él, así "lo último" es lo de este test
  const errores = await abrirRadar(page, { rol: 'admin' });
  const cli = `Cliente S19 ${SUF} tres`;
  await guardarPropuesta(page, cli);
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(page.locator('#hSeguir')).toContainText(cli);
  await page.click('#hSeguir [data-accion="seguir"]');
  await expect(page.locator('#scCli')).toHaveValue(cli);
  expect(errores).toEqual([]);
});

test('en src/, localStorage solo aparece en el store de las preferencias del dispositivo', () => {
  const raiz = path.resolve(import.meta.dirname, '..', 'src');
  const archivos = [];
  const recorrer = d => readdirSync(d).forEach(f => {
    const r = path.join(d, f);
    if (statSync(r).isDirectory()) recorrer(r);
    else if (/\.js$/.test(f) && !/\.test\.js$/.test(f)) archivos.push(r);
  });
  recorrer(raiz);
  const con = archivos.filter(a => readFileSync(a, 'utf8').includes('localStorage')).map(a => path.relative(raiz, a));
  // diseno.js (la prueba A/B del diseño), inactividad.js (S76, la marca de la última actividad) y datos/cliente.js
  // (S82: dónde queda la sesión y la casilla "Mantener mi sesión iniciada") son las excepciones: corren en arranque.js
  // antes del login, que no importa ui/, y solo guardan estado del aparato, siempre con try/catch. Lo mismo, y
  // sessionStorage, lo revisa src/almacenamiento.test.js sin Supabase local.
  expect(con.sort()).toEqual([path.join('datos', 'cliente.js'), 'diseno.js', 'inactividad.js', path.join('ui', 'store.js')].sort());
});
