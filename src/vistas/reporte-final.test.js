// La vista del reporte final (vistas/reporte-final.js) sin navegador: el DOM y los exportadores son de mentira; lo que
// importa es que el mensaje de "Excel" / "Google Slides" sobreviva a un repintado. Campaña sintética.
import { describe, it, expect, vi } from 'vitest';

const h = vi.hoisted(() => ({ dom: new Map(), acciones: {} }));
const nodo = id => {
  if (!h.dom.has(id)) h.dom.set(id, { id, innerHTML: '', textContent: '', className: '', hidden: false, disabled: false });
  return h.dom.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => nodo(id) }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/navegacion.js', () => ({ irA: () => {} }));
vi.mock('../ui/exportar-google.js', () => ({ exportarSheets: async () => {}, exportarSlides: async () => {} }));
vi.mock('../ui/enlace-publico.js', () => ({ montarEnlacePublico: async () => {} }));
vi.mock('../ui/reporte-final.js', () => ({ reporteHTML: () => '<section>reporte</section>' }));
vi.mock('../calculo/reporte-final.js', () => ({ reporteFinal: () => ({}), piezasDeCampanaEnMemoria: () => [],
  docReporte: () => ({}), tituloArchivo: () => 'Reporte final' }));
vi.mock('../calculo/seguimiento.js', () => ({ creadoresDeCampana: () => [] }));
vi.mock('../app/estado.js', () => ({ P: [], T: { plan: [] }, todasCampanas: () => [{ id: 'c1', nombre: 'Campaña sintética' }] }));
vi.mock('./campana.js', () => ({ campanaVista: () => 'c1' }));

const V = await import('./reporte-final.js');

describe('el mensaje de exportar', () => {
  // E2E s57 57.1 con la suite en paralelo: un cambio en vivo repintó el reporte justo después de descargar el Excel y
  // "Se descargó el Excel" desapareció (el <p> nuevo venía vacío)
  it('un repintado después de exportar vuelve a pintar el último mensaje de esa campaña', async () => {
    V.montarReporteFinal();
    V.pintarReporteFinal();
    await h.acciones['rf-excel'](nodo('rfExcel'));
    expect(nodo('rfMsg').textContent).toContain('Se descargó el Excel');
    h.dom.delete('rfMsg');                  // el repintado: el <p> es otro
    V.pintarReporteFinal();
    expect(nodo('rfCuerpo').innerHTML).toMatch(/id="rfMsg"[^>]*>\s*Se descargó el Excel/);
  });
});
