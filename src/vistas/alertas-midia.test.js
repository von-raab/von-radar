// La línea "Mi día: N vencidos →" en el banner de alertas del Home va DEBAJO de la cabecera (.hal-cab), al final del
// banner (2026-12-01, decisión del coordinador de la CI, a revisar por el dueño). Antes iba arriba: los vencidos se
// arman con los pasos, que llegan después de pintar el Home, y al aparecer la línea la cabecera bajaba 47 px (S44: al
// llegar el dato no se corre nada; lo vio el E2E 44.1). Aquí, el orden del HTML que pinta pintarAlertas, con y sin
// alertas. DOM de mentira (el HTML queda como texto); datos sintéticos.
import { describe, test, expect, vi } from 'vitest';

const h = vi.hoisted(() => ({ nodos: {}, campanas: [] }));

vi.mock('../ui/dom.js', () => ({ $: id => (h.nodos[id] ??= { id, innerHTML: '', dataset: {} }) }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/navegacion.js', () => ({ irA: async () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardando: async p => ({ ok: true, valor: await p }) }));
vi.mock('../ui/avisos.js', () => ({ avisar: () => {} }));
vi.mock('../app/estado.js', () => ({ T: { plan: [] }, todasCampanas: () => h.campanas }));
vi.mock('../datos/trabajo.js', () => ({ leerPasos: async () => [], marcarPaso: async () => ({}), desmarcarPaso: async () => ({}) }));
vi.mock('./campana.js', () => ({ abrirSiTieneVista: async () => false, cerrarCampanaConAviso: async () => false }));
vi.mock('./midia-resumen.js', () => ({
  lineaMiDia: () => '<button type="button" class="hal-midia" data-accion="midia-ir">Mi día: 2 vencidos</button>' }));

const { pintarAlertas } = await import('./alertas.js');
const banner = () => h.nodos.hAlertas.innerHTML;
const donde = (html, clase) => html.search(new RegExp(`class="${clase}[ "]`));

describe('la línea de Mi día va debajo de la cabecera del banner', () => {
  test('sin alertas: primero "Sin alertas…" y después la línea', () => {
    h.campanas = [];
    pintarAlertas();
    const html = banner();
    expect(donde(html, 'hal-cab')).toBeGreaterThanOrEqual(0);
    expect(donde(html, 'hal-midia')).toBeGreaterThan(donde(html, 'hal-cab'));
    // lo de las tareas manuales (su esqueleto mientras se leen) también va antes que la línea
    expect(donde(html, 'hal-midia')).toBeGreaterThan(donde(html, 'hal-aviso'));
  });

  test('con alertas: la cabecera, la lista desplegable pegada a ella y al final la línea', () => {
    // una campaña sintética que terminó hace mucho y sigue sin cerrar: siempre da una alerta
    h.campanas = [{ id: 'c-1', nombre: 'Campaña sintética', cliente: 'Cliente', desde: '2020-01-01', hasta: '2020-01-31',
      origen: 'radar', estado: 'activa' }];
    pintarAlertas();
    const html = banner();
    expect(h.nodos.hAlertas.dataset.n).not.toBe('0');
    expect(donde(html, 'hal-cab')).toBeGreaterThanOrEqual(0);
    expect(donde(html, 'hal-lista')).toBeGreaterThan(donde(html, 'hal-cab'));
    expect(donde(html, 'hal-midia')).toBeGreaterThan(donde(html, 'hal-lista'));
  });
});
