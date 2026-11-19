// La suscripción a los cambios en vivo (S47) sin Supabase: el canal es de mentira y el test le dice cómo va.
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';

const canal = vi.hoisted(() => ({ estado: null, oyentes: [] }));
vi.mock('./cliente.js', () => ({
  supabase: {
    channel: () => {
      canal.oyentes = [];
      const c = { on: (_, filtro, fn) => { canal.oyentes.push({ tabla: filtro.table, fn }); return c; },
        subscribe: f => { canal.estado = f; return c; } };
      return c;
    },
    removeChannel: async () => {},
  },
}));
vi.mock('./cargar.js', () => ({ leerTablas: async () => ({}), COLUMNAS_CARGA: {} }));

let V;
beforeAll(async () => {
  vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });
  V = await import('./vivo.js');
});
afterEach(() => { V.dejarDeEscuchar(); });

describe('escucharCambios', () => {
  it('bug #17: al quedar suscrito la primera vez avisa con alVolver (lo que cambió entre la carga y la suscripción)', () => {
    const alVolver = vi.fn();
    V.escucharCambios({ alCambio: () => {}, alVolver });
    canal.estado('SUBSCRIBED');
    expect(alVolver).toHaveBeenCalledTimes(1);
    expect(alVolver).toHaveBeenCalledWith({ primera: true });
    expect(V.estadoVivo()).toBe('suscrito');
  });
  it('y otra vez al volver tras un corte', () => {
    vi.useFakeTimers();
    const alVolver = vi.fn();
    V.escucharCambios({ alCambio: () => {}, alVolver });
    canal.estado('SUBSCRIBED');
    canal.estado('CHANNEL_ERROR');
    expect(V.estadoVivo()).toBe('cortado');
    vi.advanceTimersByTime(1000);
    canal.estado('SUBSCRIBED');
    expect(alVolver.mock.calls).toEqual([[{ primera: true }], [{ primera: false }]]);
    vi.useRealTimers();
  });
});

describe('escucharAvisos (S92)', () => {
  it('la tabla avisos va en el mismo canal y cada cambio llega crudo a quien escucha', () => {
    const alAviso = vi.fn(), alVolver = vi.fn();
    V.escucharAvisos({ alAviso, alVolver });
    V.escucharCambios({ alCambio: () => {} });
    const o = canal.oyentes.find(x => x.tabla === 'avisos');
    expect(o).toBeTruthy();
    o.fn({ table: 'avisos', eventType: 'INSERT', new: { id: 1 } });
    expect(alAviso).toHaveBeenCalledWith({ table: 'avisos', eventType: 'INSERT', new: { id: 1 } });
    canal.estado('SUBSCRIBED');
    expect(alVolver).toHaveBeenCalledTimes(1);
    V.escucharAvisos(null);
  });
  it('si se registra con el canal ya abierto, lo vuelve a abrir con avisos', () => {
    V.escucharCambios({ alCambio: () => {} });
    expect(canal.oyentes.some(x => x.tabla === 'avisos')).toBe(false);
    V.escucharAvisos({ alAviso: () => {} });
    expect(canal.oyentes.some(x => x.tabla === 'avisos')).toBe(true);
    V.escucharAvisos(null);
  });
});
