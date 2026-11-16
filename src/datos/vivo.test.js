// La suscripción a los cambios en vivo (S47) sin Supabase: el canal es de mentira y el test le dice cómo va.
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';

const canal = vi.hoisted(() => ({ estado: null }));
vi.mock('./cliente.js', () => ({
  supabase: {
    channel: () => { const c = { on: () => c, subscribe: f => { canal.estado = f; return c; } }; return c; },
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
