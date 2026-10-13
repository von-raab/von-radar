import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

// Sondas: un trozo de HTML por componente que tenía una regla escrita solo como
// :root[data-theme="dark"] .algo{…}. Se inyectan en el body, se mide el estilo calculado y se
// sacan. Así la comprobación no depende de qué vista esté abierta ni de que el componente
// exista en los datos.
//
// cambia: si el componente se ve distinto en oscuro que en claro. Las dos sondas con
// cambia:false (.tip b y nav button::after) tenían una regla oscura que repetía el mismo valor
// del tema claro, así que no cambian nada: están acá para dejarlo escrito.
const SONDAS = [
  { nombre: '.tr.dn', cambia: true,
    html: '<span class="tr dn">x</span>', sel: '.tr.dn', props: ['color'] },
  { nombre: '.hbar .via i.oscuro', cambia: true,
    html: '<div class="hbar"><div class="via"><i class="oscuro"></i></div></div>',
    sel: '.hbar .via i.oscuro', props: ['backgroundColor'] },
  { nombre: '.metro .via i', cambia: true,
    html: '<div class="metro"><div class="via"><i></i></div></div>',
    sel: '.metro .via i', props: ['backgroundColor'] },
  { nombre: '.metro .via i.top', cambia: true,
    html: '<div class="metro"><div class="via"><i class="top"></i></div></div>',
    sel: '.metro .via i.top', props: ['backgroundColor'] },
  { nombre: '.pnum', cambia: true,
    html: '<div class="pnum">1</div>', sel: '.pnum', props: ['backgroundColor', 'color'] },
  { nombre: '.fbola.ok', cambia: true,
    html: '<div class="fbola ok">1</div>', sel: '.fbola.ok',
    props: ['backgroundColor', 'color', 'borderTopColor'] },
  { nombre: '.fcab', cambia: true,
    html: '<div class="fcab">x</div>', sel: '.fcab', props: ['backgroundColor', 'color'] },
  { nombre: '.paso2 .n', cambia: true,
    html: '<div class="paso2"><div class="n">1</div></div>', sel: '.paso2 .n',
    props: ['backgroundColor', 'color'] },
  { nombre: '.tip', cambia: true,
    html: '<div class="tip">x</div>', sel: '.tip',
    props: ['backgroundColor', 'color', 'boxShadow'] },
  { nombre: '.tip b', cambia: false,
    html: '<div class="tip"><b>x</b></div>', sel: '.tip b', props: ['color'] },
  { nombre: '.tip .l', cambia: true,
    html: '<div class="tip"><span class="l">x</span></div>', sel: '.tip .l', props: ['color'] },
  { nombre: '.tapa', cambia: true,
    html: '<div class="tapa">x</div>', sel: '.tapa', props: ['backgroundColor', 'color'] },
  { nombre: '.pbtn.tut .pt', cambia: true,
    html: '<button class="pbtn tut"><span class="pt"></span></button>', sel: '.pbtn.tut .pt',
    props: ['boxShadow'] },
  { nombre: '.invfila .via i.tot', cambia: true,
    html: '<div class="invfila"><div class="via"><i class="tot"></i></div></div>',
    sel: '.invfila .via i.tot', props: ['opacity'] },
  { nombre: 'nav button::after', cambia: false,
    html: '<nav><button>x</button></nav>', sel: 'nav button', pseudo: '::after',
    props: ['backgroundColor'] },
];

// Fija el tema por el camino real del Radar (TEMA + pintarTema, los mismos que usa el botón)
// y devuelve, para cada sonda, el estilo calculado de las propiedades que le importan.
const medirTema = async (page, tema) => {
  await enRadar(page, (t) => { TEMA = t; pintarTema(); return TEMA; }, tema);
  return page.evaluate((sondas) => {
    const caja = document.createElement('div');
    document.body.appendChild(caja);
    const medidas = {};
    for (const s of sondas) {
      caja.innerHTML = s.html;
      const el = caja.querySelector(s.sel);
      if (!el) throw new Error('la sonda ' + s.nombre + ' no encontró ' + s.sel);
      const cs = getComputedStyle(el, s.pseudo || null);
      medidas[s.nombre] = s.props.map((p) => cs[p]).join(' | ');
    }
    caja.remove();
    return medidas;
  }, SONDAS);
};

test('las reglas oscuras de componentes también se aplican en modo automático', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.emulateMedia({ colorScheme: 'dark' });

  const automatico = await medirTema(page, 'auto');
  const explicito = await medirTema(page, 'dark');

  expect(automatico).toEqual(explicito);
  expect(errores).toEqual([]);
});

test('en oscuro esos componentes sí se ven distinto que en claro', async ({ page }) => {
  // Red de seguridad del test anterior: sin esto, borrar todas las reglas oscuras lo dejaría
  // igual de verde (automático y oscuro coincidirían porque ninguno cambiaría nada).
  const errores = await abrirRadar(page);
  await page.emulateMedia({ colorScheme: 'light' });

  const claro = await medirTema(page, 'light');
  const oscuro = await medirTema(page, 'dark');

  const distintas = SONDAS.filter((s) => claro[s.nombre] !== oscuro[s.nombre]).map((s) => s.nombre);
  expect(distintas.sort()).toEqual(SONDAS.filter((s) => s.cambia).map((s) => s.nombre).sort());
  expect(errores).toEqual([]);
});

test('el tema oscuro declara color-scheme dark para los controles nativos', async ({ page }) => {
  const errores = await abrirRadar(page);
  const esquema = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);

  await page.emulateMedia({ colorScheme: 'dark' });
  await enRadar(page, () => { TEMA = 'dark'; pintarTema(); });
  expect(await esquema()).toContain('dark');

  // automático con el sistema en oscuro: mismo resultado
  await enRadar(page, () => { TEMA = 'auto'; pintarTema(); });
  expect(await esquema()).toContain('dark');

  // claro explícito manda sobre el sistema en oscuro
  await enRadar(page, () => { TEMA = 'light'; pintarTema(); });
  expect(await esquema()).toContain('light');
  expect(await esquema()).not.toContain('dark');

  expect(errores).toEqual([]);
});

test('en claro los controles nativos siguen en color-scheme light', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.emulateMedia({ colorScheme: 'light' });

  for (const tema of ['auto', 'light']) {
    await enRadar(page, (t) => { TEMA = t; pintarTema(); }, tema);
    const esquema = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    expect(esquema, 'tema ' + tema).toContain('light');
    expect(esquema, 'tema ' + tema).not.toContain('dark');
  }

  expect(errores).toEqual([]);
});
