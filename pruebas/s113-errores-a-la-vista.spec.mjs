// S113 · El error a la vista y Recordarme con teclado (auditoría del 2026-12-01, UX-1 y UX-2).
//
//   * UX-2: "Recordarme" desde la ficha (tecla H) se llena con Tab y se guarda con Enter, sin mouse: con el <dialog>
//     abierto, ui/capa.js ya no se queda con Tab (antes lo mandaba a la ficha, inert detrás del diálogo).
// La carga que no se rinde mientras avanza (CAR-4a) se prueba con reloj falso en src/datos/cargar.test.js.
// Todo sintético: una persona sintetica_NN por test; los recordatorios que se crean se borran al final. En la base se
// miran conteos e ids, nunca datos de contacto.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, q, aviso, abrirFicha } from './radar.mjs';
import { leerBase, escribirBase, idDe } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const creador = async offset => (await leerBase(`personas?select=id&id=like.*sintetica_*&order=id&limit=1&offset=${offset}`))[0];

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
