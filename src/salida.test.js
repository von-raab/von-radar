// "Salir" y el aviso de sesión cerrada (SIGNED_OUT), con dependencias de mentira: salir, limpiar y recargar anotan
// lo que pasa en `pasos`. Con el supabase-js de verdad: datos/salir.test.js.
import { describe, test, expect } from 'vitest';
import { crearSalida } from './salida.js';

const esperar = (ms) => new Promise(listo => setTimeout(listo, ms));

let pasos;
const armar = ({ abierto = true, salir = async () => { pasos.push('sale'); } } = {}) => crearSalida({
  salir,
  limpiar: async () => { pasos.push('limpia'); },
  radarAbierto: () => abierto,
  recargar: () => { pasos.push('recarga'); },
});

describe('salirYRecargar', () => {
  test('sale y recién después recarga', async () => {
    pasos = [];
    await armar().salirYRecargar();
    expect(pasos).toEqual(['sale', 'recarga']);
  });

  test('si salir falla, recarga igual', async () => {
    pasos = [];
    const salida = armar({ salir: async () => { throw new Error('Auth no contestó'); } });
    await expect(salida.salirYRecargar()).rejects.toThrow('Auth no contestó');
    expect(pasos).toEqual(['recarga']);
  });
});

// Desde supabase-js 2.119, signOut({scope: 'local'}) borra la sesión y avisa SIGNED_OUT ANTES de pedir `/logout` (el
// que revoca el refresh token en Auth). Si el aviso recargara la página, la recarga cortaría ese pedido.
describe('saliendo desde esta pestaña con el Radar abierto', () => {
  const comoSupabase2119 = (salida) => async () => {
    salida.alCerrarse();                  // SIGNED_OUT: la sesión ya no está en el navegador
    pasos.push('logout: pedido');
    await esperar(30);                    // `/logout` todavía viajando
    pasos.push('logout: respondido');
  };

  test('el aviso SIGNED_OUT que llega antes de /logout no recarga: la recarga espera a que salir termine', async () => {
    pasos = [];
    let salida;
    salida = armar({ salir: () => comoSupabase2119(salida)() });
    await salida.salirYRecargar();
    await esperar(10);
    expect(pasos).toEqual(['limpia', 'logout: pedido', 'logout: respondido', 'recarga']);
  });

  test('con el orden de supabase-js 2.118 (SIGNED_OUT después de /logout), recarga una sola vez', async () => {
    pasos = [];
    let salida;
    salida = armar({ salir: async () => { pasos.push('logout: respondido'); salida.alCerrarse(); } });
    await salida.salirYRecargar();
    await esperar(10);
    expect(pasos.filter(p => p === 'recarga')).toHaveLength(1);
    expect(pasos.at(-1)).toBe('recarga');
  });
});

describe('el aviso de sesión cerrada sin salir desde esta pestaña (otra pestaña, otro aparato, la sesión vencida)', () => {
  test('con el Radar abierto: suelta lo de la sesión y recién después recarga', async () => {
    pasos = [];
    await armar().alCerrarse();
    expect(pasos).toEqual(['limpia', 'recarga']);
  });

  test('sin el Radar abierto (la pantalla de entrar, la carga, "No tienes acceso"): suelta lo de la sesión y no recarga', async () => {
    pasos = [];
    await armar({ abierto: false }).alCerrarse();
    await esperar(0);
    expect(pasos).toEqual(['limpia']);
  });
});
