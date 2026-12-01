// UX-11 (S117): las opciones de "Recordarme" y "Posponer", sin navegador. El lector de pantalla junta el texto de
// adentro del botón sin espacios: decía "1 horahoy 13:00". Entre la opción y su hora va un separador ("1 hora ·
// hoy 13:00"), que en la pantalla no se ve (la hora ya va a la derecha, en gris).
import { describe, test, expect, vi } from 'vitest';
import { opcionesPosponer, opcionesRecordar } from '../calculo/recordatorios.js';

vi.mock('../app/estado.js', () => ({ T: {}, PID: new Map(), todasCampanas: () => [] }));
vi.mock('../datos/recordatorios.js', () => ({}));
vi.mock('../ui/guardado.js', () => ({}));
vi.mock('../ui/avisos.js', () => ({}));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../ui/atajos.js', () => ({ attrsAtajo: () => '', registrarAtajos: () => {} }));
const { opcionesHTML } = await import('./recordatorios.js');

/** El nombre de cada botón como lo arma el navegador: el texto de adentro, pegado, sin las etiquetas. */
const nombres = html => [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)]
  .map(m => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());

describe('UX-11: la opción y su hora no se pegan', () => {
  test('Posponer: "1 hora · hoy …" y "Mañana a las 9:00 · …"', () => {
    const n = nombres(opcionesHTML(opcionesPosponer(new Date())));
    expect(n[0]).toMatch(/^1 hora · (hoy|mañana) \d{1,2}:\d{2}$/);
    expect(n[1]).toMatch(/^Mañana a las 9:00 · \S/);
  });
  test('Recordarme: ninguna opción con hora queda pegada a ella', () => {
    const n = nombres(opcionesHTML(opcionesRecordar(new Date())));
    for (const t of n) expect(t).not.toMatch(/\S(hoy|mañana|lun|mar|mié|jue|vie|sáb|dom)\b/);
    expect(n.find(t => t.startsWith('Mañana a las 9:00'))).toMatch(/^Mañana a las 9:00 · \S/);
  });
});
