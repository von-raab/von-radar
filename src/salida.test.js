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
