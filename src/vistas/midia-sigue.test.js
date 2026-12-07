// "¿Qué sigue?" de Mi día (vistas/midia.js, sigueFormHTML): lo escrito vuelve con el repintado. Datos sintéticos.
import { describe, it, expect, vi } from 'vitest';

// solo se prueba lo que pinta: lo demás de la vista, de mentira
vi.mock('../app/estado.js', () => ({ YO: {}, T: {}, esAdmin: () => false }));
vi.mock('../datos/trabajo.js', () => ({}));
vi.mock('../datos/responsables.js', () => ({}));
vi.mock('./midia-resumen.js', () => ({ itemsDe: () => ({}), pintarCuentaMiDia: () => {} }));
vi.mock('./alertas.js', () => ({}));
vi.mock('./campana.js', () => ({}));
vi.mock('./plan.js', () => ({}));
vi.mock('./pieza.js', () => ({}));
vi.mock('./scouting.js', () => ({}));
vi.mock('./ficha.js', () => ({}));
vi.mock('../ui/enlace-publico.js', () => ({}));
const { sigueFormHTML } = await import('./midia.js');

describe('sigueFormHTML', () => {
  // E2E s88 88.2 con la suite en paralelo: la vista se repintó (un paso nuevo de otro test) entre escribir y "Agregar
  // paso", el campo volvió vacío y el formulario dijo "Escribe qué sigue"
  it('pinta el próximo paso y la fecha que ya estaban escritos (escapados)', () => {
    const html = sigueFormHTML({ paso: 'Mandar brief', pasoId: 7 }, '', { paso: 'Revisar "borrador" <ya>', vence: '2026-12-05' });
    expect(html).toMatch(/id="mdSiguePaso"[^>]*value="Revisar &quot;borrador&quot; &lt;ya&gt;"/);
    expect(html).toMatch(/name="vence" value="2026-12-05"/);
    expect(html).toMatch(/data-sigue="7"/);
  });
  it('sin nada escrito, el campo vacío y la fecha de mañana; sin "¿Qué sigue?", nada', () => {
    expect(sigueFormHTML({ paso: 'Mandar brief', pasoId: 7 }, '')).toMatch(/id="mdSiguePaso"[^>]*value=""/);
    expect(sigueFormHTML(null, '')).toBe('');
  });
});
