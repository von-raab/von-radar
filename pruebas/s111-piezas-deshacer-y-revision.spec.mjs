// S111 · Aprobar lo que se vio (BUG-2; docs/slices/S111-piezas-deshacer-y-revision.md).
//
//   * El cliente abre su enlace de revisión y ve el corte A. Mientras tanto el equipo pega el corte B. El cliente
//     aprieta Aprobar: la base responde borrador_cambio (revisar_pieza recibe el link que la página pintó), la pieza no
//     se aprueba y la tarjeta dice "El borrador cambió mientras lo mirabas…" con el link nuevo. Aprobar otra vez, ahora
//     sobre el corte B, sí guarda.
//   * revisar_pieza por la Data API: con el link de antes, borrador_cambio; con el de hoy, aprueba.
// Todo sintético: la campaña lleva un nombre único por corrida y se borra al final (sus piezas y enlaces, en cascada).
// Arma lo mismo que campanaPorRevisar de s97-revision-cliente.spec.mjs, con una sola pieza.
import { test, expect } from '@playwright/test';
import { vigilarErrores, isoEnDias } from './radar.mjs';
import { escribirBase, leerBase, rpc, crearEnlacePublico, borrarCampana } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const CORTE_A = 'https://example.com/s111/corte-a';
const CORTE_B = 'https://example.com/s111/corte-b';

/** Una campaña que pide aprobación con una pieza Por revisar (corte A) y su enlace de revisión. */
const piezaPorRevisar = async () => {
  const id = `s111-${SUF()}`;
  expect((await escribirBase('campanas', { cuerpo: { id, nombre: `Revisión S111 ${id}`, cliente: 'Cliente Ficticio S111',
    tipo: 'campana', origen: 'radar', extra: { aprobacion: true } } })).status).toBe(201);
  expect((await escribirBase('campana_creadores', { cuerpo: { campana_id: id, persona_id: 'ig:sintetica_01',
    extra: { estado: 'acepto', piezas_por_formato: { Reel: 1 } } } })).status).toBe(201);
  const { status, filas } = await escribirBase('piezas_plan', { cuerpo: { campana_id: id, persona_id: 'ig:sintetica_01',
    red: 'INSTA', formato: 'Reel', fecha: isoEnDias(120), orden: 0, borrador_link: CORTE_A } });
  expect(status).toBe(201);
  const pieza = filas[0].id;
  expect((await rpc('cambiar_estado_pieza', { p_id: pieza, p_estado: 'por_revisar' }, { rol: 'equipo' })).status).toBe(200);
  const { token } = await crearEnlacePublico({ p_tipo: 'revision', p_campana_id: id });
  return { id, pieza, token };
};
/** El equipo pega otro link en la pieza (sigue Por revisar). */
const cambiarLink = async (pieza, link) => expect((await escribirBase(`piezas_plan?id=eq.${pieza}`,
  { metodo: 'PATCH', cuerpo: { borrador_link: link } })).status).toBe(200);
const estadoEnBase = async pieza => (await leerBase(`piezas_plan?select=estado,borrador_link&id=eq.${pieza}`))[0];

test('111.1 · con la página del cliente abierta, el equipo cambia el link: Aprobar dice que cambió y muestra el nuevo', async ({ browser }) => {
  const { id, pieza, token } = await piezaPorRevisar();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const cliente = await ctx.newPage();
    const errores = await vigilarErrores(cliente, { consola: false });
    await cliente.goto(`/p/revision/${token}`);
    const tarjeta = cliente.locator(`[data-pieza="${pieza}"]`);
    await expect(tarjeta.locator('.rv-borrador')).toHaveAttribute('href', CORTE_A);

    await cambiarLink(pieza, CORTE_B);
    await tarjeta.locator('[data-rv="aprobar"]').click();
    await expect(tarjeta.locator('.rv-estado')).toHaveText('El borrador cambió mientras lo mirabas. Revisa el nuevo antes de decidir.');
    await expect(tarjeta.locator('.rv-borrador')).toHaveAttribute('href', CORTE_B);
    await expect(tarjeta).toHaveAttribute('data-estado', 'por_revisar');
    expect(await estadoEnBase(pieza)).toEqual({ estado: 'por_revisar', borrador_link: CORTE_B });

    // Ahora sí: aprueba el corte B, el que tiene a la vista
    await tarjeta.locator('[data-rv="aprobar"]').click();
    await expect(tarjeta).toHaveAttribute('data-estado', 'aprobada');
    await expect(tarjeta.locator('.rv-estado')).toHaveText('Guardado');
    expect(await estadoEnBase(pieza)).toEqual({ estado: 'aprobada', borrador_link: CORTE_B });
    expect(errores).toEqual([]);
    await ctx.close();
  } finally {
    await borrarCampana(id);
  }
});

test('111.2 · revisar_pieza: con el link de antes, borrador_cambio y nada cambia; con el de hoy, aprueba', async () => {
  const { id, pieza, token } = await piezaPorRevisar();
  try {
    await cambiarLink(pieza, CORTE_B);
    const r = await rpc('revisar_pieza', { p_token: token, p_pieza: pieza, p_decision: 'aprobada', p_borrador: CORTE_A,
      p_comentario: null });
    expect((await r.json())?.message).toBe('borrador_cambio');
    expect(await estadoEnBase(pieza)).toEqual({ estado: 'por_revisar', borrador_link: CORTE_B });
    expect((await rpc('revisar_pieza', { p_token: token, p_pieza: pieza, p_decision: 'aprobada', p_borrador: CORTE_B,
      p_comentario: null })).status).toBe(200);
    expect((await estadoEnBase(pieza)).estado).toBe('aprobada');
  } finally {
    await borrarCampana(id);
  }
});
