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
const { eficienciaOrdenada, vecesRinde } = await import('./home.js');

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
