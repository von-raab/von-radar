// S105 · Páginas públicas y formulario del creador (docs/historia/slices/S105-paginas-publicas.md, PRD v5.1 §2.5).
//
//   * P1: a 390 px, el creador escribe "Pasaje 7" en Calle con el teclado y toca Número: la calle queda entera, abajo
//     se pregunta "¿El 7 es el número?" y, al escribir 1520 en Número, la pregunta se va. La base recibe "Pasaje 7" y
//     "1520". Lo que deja el autocompletar (un input sin teclas) se sigue separando solo.
//   * P3: "No, gracias" no agradece antes de enviar ("Toca Enviar respuesta…"); el agradecimiento llega en Recibido.
//   * P4: #pub no es región viva; el estado del enlace se anuncia en #pubEstado ("Enlace abierto"); ningún error de
//     campo es región viva.
//   * P6: el borde de los campos llega a 3:1 (--p-control-borde) y la opción elegida lleva un anillo de 2 px.
//   * P10: la comuna dice cuántas calzan ("1 comuna") en su role="status".
// Todo sintético: campañas con nombre único por corrida que se borran al final (enlaces y respuestas caen en cascada) y
// el contacto del creador vuelve a como estaba (desde S110 el formulario no lo toca: es la red de seguridad).
import { test, expect } from '@playwright/test';
import { abrirRadar, q, vigilarErrores, crearCampanaPorPantalla, SUF } from './radar.mjs';
import { leerBase, borrarCampana, fotoContacto, restaurarContacto } from './sesiones.mjs';

// Datos de envío sintéticos (no son de nadie). Providencia (13123) es de la Metropolitana (13).
const DATOS = Object.freeze({ nombre: `Persona S105 ${SUF}`, telefono: '9 5555 0105' });

/** Abre "Formulario" de un creador, crea el enlace y devuelve su ruta (y deja el diálogo cerrado). */
const crearEnlace = async (page, pid) => {
  await page.locator(`#vCampana tr[data-pid="${pid}"] [data-accion="cv-form"]`).click();
  const dlg = page.locator('#cvFormDlg');
  await expect(dlg).toBeVisible();
  await dlg.locator('[data-accion="enlace-crear"]').click();
  const url = await dlg.locator('[data-enlace-url]').inputValue();
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  return new URL(url).pathname;
};

const abrirPublica = async (browser, ruta, viewport) => {
  const ctx = await browser.newContext(viewport.width < 500
    ? { viewport, hasTouch: true, isMobile: true } : { viewport });
  const anon = await ctx.newPage();
  const errores = [];
  await vigilarErrores(anon, { errores });
  await anon.goto(ruta);
  await expect(anon.locator('#pub')).toHaveAttribute('data-estado', 'valido');
  return { ctx, anon, errores };
};

const sinDesborde = async anon => {
  const { ancho, doc } = await anon.evaluate(() => ({ ancho: innerWidth, doc: document.documentElement.scrollWidth }));
  expect(doc).toBeLessThanOrEqual(ancho);
};

/** La razón de contraste de WCAG entre dos colores rgb() que devuelve getComputedStyle. */
const contraste = (a, b) => {
  const lum = c => {
    const [r, g, bl] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => {
      const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, s) => s - p);
  return (x + 0.05) / (y + 0.05);
};

test('105.1 · a 390 px, "Pasaje 7" escrito a mano no se parte: se envía "Pasaje 7" y "1520"; lo que se anuncia y los bordes',
  async ({ page, browser }) => {
  await abrirRadar(page);
  const { cod, pids: [pid] } = await crearCampanaPorPantalla(page, { nombre: `Formulario S105 ${SUF}`, cliente: `Marca S105 ${SUF}` });
  const contactoAntes = await fotoContacto(pid);
  try {
    const ruta = await crearEnlace(page, pid);
    const { ctx, anon, errores } = await abrirPublica(browser, ruta, { width: 390, height: 844 });

    // P4: el <main> no es región viva; el estado se anuncia aparte
    await expect(anon.locator('#pub')).not.toHaveAttribute('aria-live', /.+/);
    await expect(anon.locator('#pub')).not.toHaveAttribute('aria-busy', /.+/);
    await expect(anon.locator('#pubEstado')).toHaveAttribute('role', 'status');
    await expect(anon.locator('#pubEstado')).toHaveText('Enlace abierto');

    await anon.getByText('Sí, acepto').tap();
    await expect(anon.locator('#fcEnvio')).toBeVisible();
    await expect(anon.locator('.fc-err[aria-live]')).toHaveCount(0);

    // P6: la opción elegida lleva un anillo en la tinta; el borde de los campos, 3:1 contra la página
    const elegida = await anon.locator('.fc-opcion:has(input:checked)').evaluate(n => getComputedStyle(n).boxShadow);
    expect(elegida).toMatch(/inset/);
    const [borde, fondo] = await anon.locator('#fc_nombre').evaluate(n => [getComputedStyle(n).borderTopColor,
      getComputedStyle(document.body).backgroundColor]);
    expect(contraste(borde, fondo)).toBeGreaterThanOrEqual(3);

    await anon.fill('#fc_nombre', DATOS.nombre);
    await anon.selectOption('#fc_region', '13');
    await anon.locator('#fc_comuna').tap();
    await anon.keyboard.type('provi');
    // P10: el combobox dice cuántas calzan
    await expect(anon.locator('#fc_comuna_cbx .cbx-sr')).toHaveText('1 comuna');
    await anon.keyboard.press('Enter');
    await expect(anon.locator('#fc_comuna')).toHaveValue('Providencia');

    // P1: con el teclado, "Pasaje 7"; tocar Número no parte la calle
    await anon.locator('#fc_calle').tap();
    await anon.keyboard.type('Pasaje 7');
    await anon.locator('#fc_numero').tap();
    await expect(anon.locator('#fc_calle')).toHaveValue('Pasaje 7');
    await expect(anon.locator('#fc_numero')).toHaveValue('');
    await expect(anon.locator('#fc_calle_sug')).toBeVisible();
    await expect(anon.locator('#fc_calle_sug_txt')).toHaveText('¿El 7 es el número?');
    await anon.keyboard.type('1520');
    await expect(anon.locator('#fc_numero')).toHaveValue('1520');
    await expect(anon.locator('#fc_calle_sug')).toBeHidden();

    await anon.fill('#fc_telefono', DATOS.telefono);
    await anon.locator('#fc_consiente').check();
    await sinDesborde(anon);
    await anon.locator('#fcEnviar').tap();
    await expect(anon.locator('#fcRecibido h2')).toHaveText('Recibido');
    await expect(anon.locator('#fcRecibido')).toBeFocused();
    expect(errores).toEqual([]);
    await ctx.close();

    const [resp] = await leerBase(`respuestas_formulario?select=direccion,numero&campana_id=eq.${q(cod)}`);
    expect(resp).toEqual({ direccion: 'Pasaje 7', numero: '1520' });
  } finally {
    await borrarCampana(cod);
    await restaurarContacto(pid, contactoAntes);
  }
});

test('105.2 · "No, gracias" no agradece antes de enviar; al enviar, Recibido sí. El autocompletar se sigue separando',
  async ({ page, browser }) => {
  await abrirRadar(page);
  const { cod, pids: [pid] } = await crearCampanaPorPantalla(page, { nombre: `Formulario no S105 ${SUF}`, cliente: `Marca S105 ${SUF}` });
  const contactoAntes = await fotoContacto(pid);
  try {
    const ruta = await crearEnlace(page, pid);
    const { ctx, anon, errores } = await abrirPublica(browser, ruta, { width: 390, height: 844 });

    // el autocompletar deja la calle con el número, como lo hace Chrome: el foco sigue en Nombre (ahí lo deja "Sí,
    // acepto"), Calle se llena sin enfocarla y llega un input que reemplaza todo, sin teclas. Se separa al tiro
    await anon.getByText('Sí, acepto').tap();
    await expect(anon.locator('#fc_nombre')).toBeFocused();
    await anon.locator('#fc_calle').evaluate(n => {
      /** @type {HTMLInputElement} */ (n).value = 'Avenida Ficticia 1234';
      n.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
    });
    await expect(anon.locator('#fc_nombre')).toBeFocused();
    await expect(anon.locator('#fc_calle')).toHaveValue('Avenida Ficticia');
    await expect(anon.locator('#fc_numero')).toHaveValue('1234');
    await expect(anon.locator('#fc_calle_sug')).toBeHidden();

    // P3: "No, gracias" dice qué falta, sin agradecer todavía
    await anon.getByText('No, gracias').tap();
    await expect(anon.locator('#fcNo')).toHaveText('Toca Enviar respuesta para avisarle al equipo.');
    await expect(anon.locator('#fcForm')).not.toContainText('Gracias por avisar');
    await expect(anon.locator('#fcEnviar')).toHaveText('Enviar respuesta');
    await anon.locator('#fcEnviar').tap();
    await expect(anon.locator('#fcRecibido h2')).toHaveText('Recibido');
    await expect(anon.locator('#fcRecibido')).toContainText('Gracias por avisar');
    await sinDesborde(anon);
    expect(errores).toEqual([]);
    await ctx.close();

    const filas = await leerBase(`respuestas_formulario?select=acepta,direccion&campana_id=eq.${q(cod)}`);
    expect(filas).toEqual([{ acepta: false, direccion: null }]);
  } finally {
    await borrarCampana(cod);
    await restaurarContacto(pid, contactoAntes);
  }
});
