// S100: repo-historias.js contra un cliente de supabase-js falso que anota cada consulta. Lo de verdad (RLS, trigger de
// S87, único por cuenta e historia) lo prueba el pgTAP 31_captura_historias; acá, qué se pide y qué se escribe.
import { describe, test, expect } from 'vitest';
import { crearRepoHistorias } from './repo-historias.js';

const clienteFalso = (responder = () => ({ data: [], error: null })) => {
  const consultas = [];
  return {
    consultas,
    from: tabla => {
      const q = { tabla, pasos: [] };
      consultas.push(q);
      const b = new Proxy({}, {
        get: (_, metodo) => {
          if (metodo === 'then') return (ok, mal) => Promise.resolve(responder(q)).then(ok, mal);
          return (...args) => { q.pasos.push([metodo, ...args]); return b; };
        },
      });
      return b;
    },
  };
};
const paso = (q, metodo) => q.pasos.find(p => p[0] === metodo);
const pasos = (q, metodo) => q.pasos.filter(p => p[0] === metodo);

describe('repo de las historias', () => {
  test('creadoresDeCampanas: campaña, persona, activado y el estado del equipo (nada más del extra)', async () => {
    const admin = clienteFalso(q => (paso(q, 'range')?.[1] === 0
      ? { data: [{ campana_id: 'c1', persona_id: 'p1', activado: null, estado: 'acepto' }], error: null } : { data: [], error: null }));
    const r = crearRepoHistorias(admin);
    expect(await r.creadoresDeCampanas(['c1'])).toEqual([{ campana_id: 'c1', persona_id: 'p1', activado: null, estado: 'acepto' }]);
    expect(admin.consultas[0].tabla).toBe('campana_creadores');
    expect(paso(admin.consultas[0], 'select')[1]).toBe('campana_id, persona_id, activado, estado:extra->>estado');
  });
  test('cuentasDePersonas: solo las de Instagram', async () => {
    const admin = clienteFalso();
    await crearRepoHistorias(admin).cuentasDePersonas(['p1']);
    expect(paso(admin.consultas[0], 'eq')).toEqual(['eq', 'red', 'INSTA']);
    expect(paso(admin.consultas[0], 'select')[1]).toBe('id, persona_id, red, usuario_norm');
  });
  test('campanasPorIds: lo de la marca (keywords, cuentas_marca, dominios) y no todo el extra', async () => {
    const admin = clienteFalso();
    await crearRepoHistorias(admin).campanasPorIds(['c1']);
    expect(paso(admin.consultas[0], 'select')[1]).toMatch(/keywords/);
    expect(paso(admin.consultas[0], 'select')[1]).not.toMatch(/extra(?!->)/);
  });
  test('piezaHistoria: la que ya existe (persona y link) o una nueva', async () => {
    const ya = clienteFalso(q => (paso(q, 'maybeSingle') ? { data: { id: 5 }, error: null } : { data: null, error: null }));
    expect(await crearRepoHistorias(ya).piezaHistoria({ persona_id: 'p1', link: 'https://www.instagram.com/stories/x/1/' })).toBe(5);
    expect(ya.consultas).toHaveLength(1);
    const nueva = clienteFalso(q => (paso(q, 'insert') ? { data: { id: 9 }, error: null } : { data: null, error: null }));
    const fila = { persona_id: 'p1', campana_id: 'c1', red: 'INSTA', tipo: 'story', fecha: '2026-11-17', link: 'https://www.instagram.com/stories/x/1/', extra: {} };
    expect(await crearRepoHistorias(nueva).piezaHistoria(fila)).toBe(9);
    expect(paso(nueva.consultas[1], 'insert')[1]).toEqual(fila);
  });
  test('guardarHistoria: inserta sin pisar (único por cuenta e historia); responde si quedó nueva', async () => {
    const admin = clienteFalso(() => ({ data: [{ id: 1 }], error: null }));
    expect(await crearRepoHistorias(admin).guardarHistoria({ cuenta_id: 1, story_id: '9' })).toBe(true);
    expect(paso(admin.consultas[0], 'upsert')).toEqual(['upsert', { cuenta_id: 1, story_id: '9' },
      { onConflict: 'cuenta_id,story_id', ignoreDuplicates: true }]);
    expect(await crearRepoHistorias(clienteFalso(() => ({ data: [], error: null }))).guardarHistoria({})).toBe(false);
  });
  test('historiasConImagenVieja: de campañas terminadas antes del límite y, sin fin, las creadas antes', async () => {
    const admin = clienteFalso(q => ({ data: paso(q, 'lt')?.[1] === 'campanas.hasta' ? [{ id: 1, imagen: 'c4/p1/1.jpg' }]
      : [{ id: 2, imagen: 'c5/p1/2.jpg' }, { id: 1, imagen: 'c4/p1/1.jpg' }], error: null }));
    expect(await crearRepoHistorias(admin).historiasConImagenVieja('2026-05-22')).toEqual([{ id: 1, imagen: 'c4/p1/1.jpg' },
      { id: 2, imagen: 'c5/p1/2.jpg' }]);
    const [a, b] = admin.consultas;
    expect(paso(a, 'lt')).toEqual(['lt', 'campanas.hasta', '2026-05-22']);
    expect(paso(b, 'is')).toEqual(['is', 'campanas.hasta', null]);
    expect(pasos(b, 'lt')).toContainEqual(['lt', 'creada', '2026-05-22']);
    for (const q of [a, b]) expect(paso(q, 'not')).toEqual(['not', 'imagen', 'is', null]);
  });
  test('quitarImagenes pone imagen = null; una lectura que falla lanza sin el mensaje de la base', async () => {
    const admin = clienteFalso();
    await crearRepoHistorias(admin).quitarImagenes([1, 2]);
    expect(paso(admin.consultas[0], 'update')).toEqual(['update', { imagen: null }]);
    expect(paso(admin.consultas[0], 'in')).toEqual(['in', 'id', [1, 2]]);
    const mal = crearRepoHistorias(clienteFalso(() => ({ data: null, error: { message: 'detalle interno' } })));
    await expect(mal.cuentasPorIds([1])).rejects.not.toThrow(/interno/);
  });
});
