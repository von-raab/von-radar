// S113 · El error a la vista y Recordarme con teclado (auditoría del 2026-12-01, UX-1 y UX-2).
//
//   * UX-1: desde 1100 px el aviso "No se guardó… Reintentar" vivía al fondo de la barra lateral y quedaba fuera de la
//     pantalla (1280×860, 1440×900); en el celular lo tapaba la ficha abierta. Ahora un guardado que falla se ve también
//     en la franja de arriba del contenido (#guardadoFranja): con la red cortada para el favorito de la ficha, a esos
//     tamaños y a 390×844 con la ficha abierta, su Reintentar está dentro de la pantalla (boundingBox) y lo guarda.
//   * UX-2: "Recordarme" desde la ficha (tecla H) se llena con Tab y se guarda con Enter, sin mouse: con el <dialog>
//     abierto, ui/capa.js ya no se queda con Tab (antes lo mandaba a la ficha, inert detrás del diálogo).
// La carga que no se rinde mientras avanza (CAR-4a) se prueba con reloj falso en src/datos/cargar.test.js.
// Todo sintético: una persona sintetica_NN por test; los favoritos y recordatorios que se crean se borran al final. En
// la base se miran conteos e ids, nunca datos de contacto.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, q, aviso, abrirFicha } from './radar.mjs';
import { leerBase, escribirBase, idDe } from './sesiones.mjs';

const RED_CORTADA = /Failed to load resource|ERR_INTERNET_DISCONNECTED|Failed to fetch/;
const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const creador = async offset => (await leerBase(`personas?select=id&id=like.*sintetica_*&order=id&limit=1&offset=${offset}`))[0];
const misFavoritos = id => leerBase(`favoritos?select=tipo,ref&tipo=eq.persona&ref=eq.${q(id)}`);
const borrarFavoritos = id => escribirBase(`favoritos?tipo=eq.persona&ref=eq.${q(id)}`, { metodo: 'DELETE' });

/** ¿La caja está entera dentro de la pantalla, sin desplazarse? */
const dentroDe = (caja, vista) => Boolean(caja) && caja.x >= 0 && caja.y >= 0
  && caja.x + caja.width <= vista.width && caja.y + caja.height <= vista.height;

for (const [ancho, alto, offset] of [[1280, 860, 40], [1440, 900, 41], [390, 844, 42]]) {
  test(`113.1 · ${ancho}×${alto} con la ficha abierta: el favorito que no se guardó se ve arriba y Reintentar lo guarda`,
    async ({ page }) => {
    const p = await creador(offset);
    await borrarFavoritos(p.id);
    try {
      await page.setViewportSize({ width: ancho, height: alto });
      const errores = await abrirRadar(page);
      await abrirFicha(page, p.id);
      const estrella = page.locator('#ficha [data-accion="fav-alternar"]');
      await expect(estrella).toHaveAttribute('aria-pressed', 'false');

      // la red cortada solo para escribir el favorito
      const favoritos = /\/rest\/v1\/favoritos/;
      const cortar = r => (r.request().method() === 'GET' ? r.fallback() : r.abort('internetdisconnected'));
      await page.route(favoritos, cortar);
      await estrella.click();
      const franja = page.locator('#guardadoFranja');
      await expect(franja).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('#guardadoFranjaTxt')).toHaveText(/^Sin conexión: no se guardó el favorito\. (Aprieta|Toca) Reintentar$/);
      await expect(page.locator('#guardado')).toHaveAttribute('data-estado', 'sin-conexion');   // la barra, como siempre
      const reintentar = page.locator('#guardadoFranjaAcc');
      await expect(reintentar).toHaveText('Reintentar');
      expect(dentroDe(await reintentar.boundingBox(), page.viewportSize()), 'Reintentar dentro de la pantalla').toBe(true);
      // la ficha sigue abierta y la franja no tapa su ✕
      await expect(page.locator('#ficha.on')).toBeVisible();
      const fc = await page.locator('#fc').boundingBox();
      const fr = await franja.boundingBox();
      expect(fc && fr && fc.y >= fr.y + fr.height, 'la ✕ de la ficha queda abajo de la franja').toBe(true);

      // vuelve la red: Reintentar (de la franja; click() falla si algo lo tapa) lo guarda y la franja se va
      await page.unroute(favoritos, cortar);
      await reintentar.click();
      await expect(franja).toBeHidden({ timeout: 10_000 });
      await expect(page.locator('#guardado')).toHaveAttribute('data-estado', 'guardado');
      await expect(estrella).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(async () => (await misFavoritos(p.id)).length).toBe(1);
      expect(errores.filter(e => !RED_CORTADA.test(e))).toEqual([]);
    } finally { await borrarFavoritos(p.id); }
  });
}

test('113.2 · "Recordarme" desde la ficha, solo con el teclado: H, escribir, Tab hasta "Mañana" y Enter', async ({ page }) => {
  const p = await creador(43);
  const texto = `Escribirle por el brief ${SUF()}`;
  const mios = () => leerBase(`recordatorios?select=id,owner,persona_id&persona_id=eq.${q(p.id)}&texto=eq.${q(texto)}`);
  try {
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(60000));
    await abrirFicha(page, p.id);
    await page.keyboard.press('h');
    const dlg = page.locator('#recDlg');
    await expect(dlg).toHaveAttribute('open', '');
    await expect(dlg.locator('input[name="texto"]')).toBeFocused();
    await page.keyboard.type(texto);
    // Tab sale del campo y recorre las opciones (antes no se movía: capa.js lo mandaba a la ficha, inert)
    await page.keyboard.press('Tab');
    await expect(dlg.locator('[data-rec-op]').first()).toBeFocused();
    for (let i = 0; i < 4 && !(await dlg.locator('[data-rec-op="manana"]').evaluate(b => b === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(dlg.locator('[data-rec-op="manana"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dlg).not.toHaveAttribute('open', '');
    await expect(aviso(page, 'Recordatorio creado: mañana 9:00')).toBeVisible();
    await expect.poll(async () => (await mios()).length).toBe(1);
    expect((await mios())[0]).toMatchObject({ owner: idDe('equipo'), persona_id: p.id });
    // el foco vuelve a la ficha (al botón Recordarme), que sigue abierta
    await expect(page.locator('#ficha.on')).toBeVisible();
    await expect(page.locator('#ficha [data-accion="rec-abrir"]')).toBeFocused();
    expect(errores).toEqual([]);
  } finally { await escribirBase(`recordatorios?persona_id=eq.${q(p.id)}&texto=eq.${q(texto)}`, { metodo: 'DELETE' }); }
});
