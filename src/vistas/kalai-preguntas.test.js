// Kal.AI → Pregúntame: qué preguntas se le ofrecen a quien entró (S79, ui/permisos.js) y que la respuesta lo mande
// adonde de verdad puede ir. kalai.js trae dos vistas (Creadores y Estadística) que acá van de mentira, y el documento
// también: sin DOM en Vitest. Los datos son sintéticos y mínimos (estado.js los pide al importarse).
import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
vi.mock('./creadores.js', () => ({ render: () => {}, primeraPagina: () => {}, sincronizarTags: () => {} }));
vi.mock('./estadistica.js', () => ({ universo: () => [], Z: 1.96 }));
import { fijarDatos } from '../datos/memoria.js';
import { preguntaQueVe } from '../ui/permisos.js';

const DATOS = { meta: { bench: { emv_imp: 10, imp_seg_INSTA: 0.1, imp_seg_TIK_TOK: 0.2, activacion: 0.5 } }, personas: [] };
const entra = (rol, diseno = 'b') => {
  fijarDatos(DATOS, { email: 'sintetico@example.com', rol, nombre: null });
  vi.stubGlobal('document', { documentElement: { dataset: diseno === 'b' ? { diseno: 'b' } : {} } });
};
let PREG;
beforeAll(async () => {
  entra('equipo');
  ({ PREG } = await import('./kalai.js'));
});
afterEach(() => vi.unstubAllGlobals());

const pregunta = q => {
  const x = PREG.find(p => p.q === q);
  if (!x) throw new Error('no existe la pregunta: ' + q);
  return x;
};
const texto = html => String(html).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

describe('¿Cómo veo la audiencia de alguien? (2026-11-16: el equipo también usa Audiencia)', () => {
  const Q = '¿Cómo veo la audiencia de alguien?';
  test('se le ofrece al equipo en B, y al admin', () => {
    entra('equipo');
    expect(preguntaQueVe(pregunta(Q))).toBe(true);
    entra('admin');
    expect(preguntaQueVe(pregunta(Q))).toBe(true);
  });
  test('la respuesta manda a la plantilla del creador ("Analizar audiencia"), que tiene todo el equipo, no a la barra', () => {
    entra('equipo');
    const r = texto(pregunta(Q).r());
    expect(r).toContain('Analizar audiencia');
    expect(r).not.toMatch(/barra/i);
  });
});

describe('¿Cómo cambio a modo claro u oscuro? (2026-11-16: el equipo también elige el tema)', () => {
  const Q = '¿Cómo cambio a modo claro u oscuro?';
  test('se le ofrece al equipo en B, y al admin', () => {
    entra('equipo');
    expect(preguntaQueVe(pregunta(Q))).toBe(true);
    entra('admin');
    expect(preguntaQueVe(pregunta(Q))).toBe(true);
  });
  test('al equipo lo manda a Tema en su menú, "Mi cuenta", sin hablarle de lo que no tiene', () => {
    entra('equipo');
    const r = texto(pregunta(Q).r());
    expect(r).toContain('Mi cuenta');
    expect(r).toContain('Tema');
    expect(r).not.toMatch(/sonido|entrada|Más/);
  });
  test('al admin, a su menú "Más", que trae además el sonido y la entrada', () => {
    entra('admin');
    const r = texto(pregunta(Q).r());
    expect(r).toContain('Más');
    expect(r).toContain('Tema');
    expect(r).toMatch(/sonido/);
    expect(r).toMatch(/entrada/);
    expect(r).not.toContain('Mi cuenta');
  });
});

// Auditoría (hueco-rol-equipo-y-celular-5): Ajustes es solo de admin desde S79, así que Kal.AI no puede mandar ahí al
// equipo. Las tres respuestas que lo hacían (los tramos, el EMV y los que no publicaron) se arman con ve('cfg'), como
// pregListaHTML: el admin sigue leyendo "Ajustes"; el equipo, que se lo pida a un admin.
describe('Kal.AI no manda al equipo a Ajustes, que no tiene (S79)', () => {
  const TRES = [
    '¿Qué significan Nano, Micro, Macro y Celebrity?',
    '¿Qué es exactamente el EMV?',
    '¿A quién le mandamos producto y no publicó?',
  ];
  test('ninguna respuesta que se le ofrece al equipo en B nombra Ajustes', () => {
    entra('equipo');
    const conAjustes = PREG.filter(preguntaQueVe).filter(x => texto(x.r()).includes('Ajustes')).map(x => x.q);
    expect(conAjustes).toEqual([]);
  });
  test.each(TRES)('al equipo, «%s» le dice que se lo pida a un admin', q => {
    entra('equipo');
    expect(texto(pregunta(q).r())).toMatch(/pídeselo a un admin|pídele a un admin/);
  });
  test.each(TRES)('al admin, «%s» lo sigue mandando a Ajustes', q => {
    entra('admin');
    expect(texto(pregunta(q).r())).toContain('Ajustes');
  });
});
