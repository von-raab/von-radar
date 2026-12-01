// Home sin navegador: "Dónde rinde mejor cada seguidor", que también usa Reportes (Costos y eficiencia). Las vistas
// que home.js importa van de mentira; las categorías son sintéticas.
import { describe, test, expect, vi } from 'vitest';

const h = vi.hoisted(() => ({ M: { eficiencia: [] } }));
vi.mock('../app/estado.js', () => ({ get M() { return h.M; }, P: [], T: {}, CFG: {}, F: {}, YO: {}, CONF: {} }));
vi.mock('./creadores.js', () => ({}));
vi.mock('./duelo.js', () => ({}));
vi.mock('./scouting.js', () => ({}));
vi.mock('./alta-editor.js', () => ({}));
vi.mock('./alertas.js', () => ({}));
vi.mock('./campana.js', () => ({}));
const { eficienciaOrdenada, vecesRinde, PIE_HOME, filaMia, fechaNoticia } = await import('./home.js');
const { ESTADO_LBL, estadoEnLista } = await import('../calculo/campanas.js');

const cat = (tramo, emv, seguidores) => ({ tramo, emv, seguidores });

describe('Dónde rinde mejor cada seguidor', () => {
  test('las categorías van de la que más EMV saca por seguidor a la que menos, sin tocar M', () => {
    h.M = { eficiencia: [cat('micro', 300, 100), cat('nano', 100, 10), cat('macro', 100, 1000)] };
    expect(eficienciaOrdenada().map(x => x.tramo)).toEqual(['nano', 'micro', 'macro']);
    expect(h.M.eficiencia.map(x => x.tramo)).toEqual(['micro', 'nano', 'macro']);
    h.M = {};
    expect(eficienciaOrdenada()).toEqual([]);
  });
  test('cuántas veces rinde más la primera que la última; con menos de dos, nada', () => {
    expect(vecesRinde([cat('nano', 100, 10), cat('micro', 300, 100), cat('macro', 100, 1000)])).toBe(100);
    expect(vecesRinde([cat('nano', 100, 0), cat('macro', 0, 10)])).toBe(Infinity);
    expect(vecesRinde([cat('nano', 100, 10)])).toBeNull();
  });
});

const texto = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// UX-12 (S117): el pie del Home decía que las flechas eran "una demostración marcada como tal": ya no hay demostración
// (S31), solo variaciones medidas entre dos capturas.
describe('UX-12: el pie del Home', () => {
  test('no habla de una demostración y dice cuándo hay flecha', () => {
    expect(texto(PIE_HOME)).not.toMatch(/demostraci/i);
    expect(texto(PIE_HOME)).toMatch(/dos capturas/);
  });
});

// UX-13 y UX-14 (S117): una campaña de "Tus campañas" dice su estado con la misma palabra que la lista de Campañas y
// sus fechas con fechaTxt, como la lista y su vista.
describe('UX-13 y UX-14: Tus campañas', () => {
  const HOY = '2026-11-15';
  test.each([
    [{ desde: '2026-11-01', hasta: '2026-11-30' }, 'En curso'],
    [{ desde: '2026-12-01', hasta: '2026-12-20' }, 'Borrador'],
    [{ desde: '2026-10-01', hasta: '2026-10-31' }, 'Terminada'],
    [{ desde: '2026-11-01', hasta: '2026-11-30', cerrada: true }, 'Cerrada'],
  ])('%o: «%s», la misma palabra que en la lista', (fechas, palabra) => {
    const c = { id: 'c', nombre: 'Sintética', tipo: 'campana', origen: 'radar', ...fechas };
    const est = /<span class="est [a-z_]+">([^<]+)<\/span>/.exec(filaMia(c, 0, HOY, false))?.[1];
    expect(est).toBe(palabra);
    expect(est).toBe(ESTADO_LBL[estadoEnLista(c, HOY)]);
  });
  test('las fechas: "1 de noviembre al 30 de noviembre"; sin término, "al —" (como la lista y su vista)', () => {
    const c = { id: 'c', nombre: 'Sintética', desde: '2026-11-01', hasta: '2026-11-30' };
    expect(texto(filaMia(c, 0, HOY, false))).toContain('1 de noviembre al 30 de noviembre');
    expect(texto(filaMia({ ...c, hasta: null }, 0, HOY, false))).toContain('1 de noviembre al —');
  });
});

// UX-14 (S117): las noticias guardaban la fecha como "30-11-2026"; se muestran como el resto ("30 de noviembre").
describe('UX-14: la fecha de una noticia', () => {
  test.each([['2026-11-30', '30 de noviembre'], ['30-11-2026', '30 de noviembre'], ['', ''], ['de la base', 'de la base']])(
    '%s → %s', (f, t) => { expect(fechaNoticia(f)).toBe(t); });
});
