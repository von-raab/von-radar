// S55 y S95 · Lo que muestra el diálogo "Formulario" de un creador en la campaña (solo en B): la última respuesta.
// Sin navegador: se prueba el HTML. Todo sintético.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../datos/formularios.js', () => ({ leerRespuestas: async () => [] }));
vi.mock('../datos/trabajo.js', () => ({ leerCampanaCreadores: async () => [] }));
vi.mock('../ui/enlace-publico.js', () => ({ montarEnlacePublico: async () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../ui/version.js', () => ({ esB: () => true }));

const { respuestaHTML } = await import('./formulario-creador.js');

const r = o => ({ id: 1, persona_id: 'p1', acepta: true, created_at: '2026-11-10T12:00:00Z', nombre: 'Persona Uno',
  direccion: 'Calle Ficticia', numero: '123', depto: 'Depto 4B', comuna: 'Providencia', region: 'Metropolitana de Santiago',
  telefono: '+56 9 5555 0101', referencia: 'Portón verde', variantes: { Talla: 'M' }, nota: null, acepta_aprobacion: null, ...o });

describe('respuestaHTML', () => {
  it('la variante, la dirección completa (con comuna y región) y la referencia', () => {
    const html = respuestaHTML([r()]);
    expect(html).toContain('<dt>Dirección</dt><dd>Calle Ficticia 123, Depto 4B</dd>');
    expect(html).toContain('<dt>Comuna</dt><dd>Providencia, Metropolitana de Santiago</dd>');
    expect(html).toContain('<dt>Variante</dt><dd>Talla: M</dd>');
    expect(html).toContain('<dt>Referencia</dt><dd>Portón verde</dd>');
    expect(html).not.toContain('sin la aprobación');
  });
  it('"Aceptó no publicar sin aprobación" si la campaña lo pedía', () => {
    expect(respuestaHTML([r({ acepta_aprobacion: true })])).toContain('Aceptó no publicar sin aprobación de la marca.');
  });
  it('un "no" y sin respuesta, como antes', () => {
    expect(respuestaHTML([r({ acepta: false })])).toContain('No acepta');
    expect(respuestaHTML([])).toContain('Todavía no responde');
  });
  it('lo escrito por el creador va escapado', () => {
    expect(respuestaHTML([r({ nombre: '<img src=x>' })])).toContain('&lt;img src=x&gt;');
  });
});
