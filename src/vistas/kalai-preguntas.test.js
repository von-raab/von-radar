// Kal.AI → Pregúntame: qué preguntas se le ofrecen a quien entró (S79, ui/permisos.js) y que la respuesta lo mande
// adonde de verdad puede ir. kalai.js trae dos vistas (Creadores y Estadística) que acá van de mentira, y el documento
// también: sin DOM en Vitest. Los datos son sintéticos y mínimos (estado.js los pide al importarse).
import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
vi.mock('./creadores.js', () => ({ render: () => {}, primeraPagina: () => {}, sincronizarTags: () => {} }));
vi.mock('./estadistica.js', () => ({ universo: () => [], Z: 1.96 }));
// contactos a pedido: los conteos de "¿Qué me falta para poder despachar?" salen de la base (de mentira)
const k = vi.hoisted(() => ({ llamadas: [], responder: () => Promise.resolve({}), celdas: [] }));
vi.mock('../datos/contactos.js', () => ({
  contarConDato: (campos, editados) => { k.llamadas.push({ campos, editados }); return k.responder(); },
}));
vi.mock('../ui/dom.js', () => ({ $: id => (id === 'tutCard'
  ? { querySelectorAll: sel => (sel === '[data-kalcont]' ? k.celdas : []) } : null) }));
import { fijarDatos } from '../datos/memoria.js';
import { preguntaQueVe } from '../ui/permisos.js';

const DATOS = { meta: { bench: { emv_imp: 10, imp_seg_INSTA: 0.1, imp_seg_TIK_TOK: 0.2, activacion: 0.5 } }, personas: [] };
const entra = (rol, diseno = 'b') => {
  fijarDatos(DATOS, { email: 'sintetico@example.com', rol, nombre: null });
  vi.stubGlobal('document', { documentElement: { dataset: diseno === 'b' ? { diseno: 'b' } : {} } });
};
let PREG, TUT_B, textoPaso;
beforeAll(async () => {
  entra('equipo');
  ({ PREG, TUT_B, textoPaso } = await import('./kalai.js'));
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

// Auditoría 2026-11-17 (hueco-vistas-secundarias-sin-dueno-6): las respuestas de uso describían la versión A. Ahora
// salen del manual (docs/manual-del-radar.md): el menú a la izquierda (abajo en el celular), "Vista lista", el duelo
// por seguidor que se cierra con Esc y se limpia con "Limpiar", los cuatro pasos reales de Crear campaña y las
// campañas armadas en el Radar, que no vienen de Lefty.
describe('Kal.AI describe B, como el manual', () => {
  test('las campañas están en el menú de la izquierda, y si una no aparece no es solo por Lefty', () => {
    entra('equipo');
    const r = texto(pregunta('¿Dónde veo mis campañas?').r());
    expect(r).toContain('menú de la izquierda');
    expect(r).not.toMatch(/barra de arriba/);
    expect(r).toMatch(/Responsables/);            // las armadas en el Radar las ven sus responsables y los admins
    expect(r).not.toMatch(/es que su export de Lefty todavía no se cargó/);
  });
  test('crear campaña: los cuatro pasos de verdad, con sus nombres', () => {
    entra('equipo');
    const r = texto(pregunta('¿Cómo creo una campaña?').r());
    for (const paso of ['El brief', 'A quién invitamos', 'La campaña armada', 'Poner en marcha']) expect(r).toContain(paso);
    expect(r).toMatch(/fechas/i);
    expect(r).toMatch(/Pega una lista de cuentas|pegando una lista/i);
    expect(r).toContain('Calcular proyección');
    expect(r).toContain('Publicaciones');         // los resultados de una campaña del Radar entran pegando los links
  });
  test('buscar: "Vista lista", no "Ver como lista"', () => {
    entra('equipo');
    const r = texto(pregunta('¿Cómo busco un creador?').r());
    expect(r).toContain('Vista lista');
    expect(r).not.toContain('Ver como lista');
  });
  test('comparar: dos o tres, gana por seguidor, "Ver el duelo" y "Limpiar"', () => {
    entra('equipo');
    const r = texto(pregunta('¿Cómo comparo dos creadores?').r());
    expect(r).toContain('por seguidor');
    expect(r).not.toMatch(/por peso/);
    expect(r).toContain('Ver el duelo');
    expect(r).toContain('Limpiar');
    expect(r).not.toMatch(/panel de abajo|ficha de envío/);
  });
  test('despacho y auditoría (admin): en el menú de la izquierda, y en el celular en Más', () => {
    entra('admin');
    for (const q of ['¿Dónde está el seguimiento de los despachos?', '¿Dónde veo qué datos nos faltan?']) {
      const r = texto(pregunta(q).r());
      expect(r).toContain('menú de la izquierda');
      expect(r).toMatch(/celular[^.]*Más/);
    }
  });
});

// Auditoría 2026-11-17 (hueco-rol-equipo-y-celular-6): en el celular no hay teclado. El paso del buscador decía
// "Busca lo que sea con ⌘ K" (esMac() incluye el iPhone) y enseñaba / y ?; el último, "con ?". En táctil
// ((hover:none) and (pointer:coarse)) habla de la lupa de arriba y no nombra teclas; en el computador, igual que antes.
describe('el recorrido de B en el celular no enseña atajos de teclado', () => {
  const buscar = () => TUT_B.find(p => p.sel === '#bPaleta');
  test('en el computador, el paso del buscador sigue con el atajo, / y ?', () => {
    const { tit, txt } = textoPaso(buscar(), { tactil: false, atajo: '⌘ K', n: 10 });
    expect(tit).toBe('Busca lo que sea con ⌘ K');
    expect(texto(txt)).toMatch(/La tecla \/ te lleva al buscador de Creadores y \? te muestra todos los atajos/);
  });
  test('en táctil, el paso del buscador habla de la lupa y no nombra ⌘, Ctrl, / ni ?', () => {
    const { tit, txt } = textoPaso(buscar(), { tactil: true, atajo: '⌘ K', n: 10 });
    expect(tit).toBe('Busca lo que sea con la lupa de arriba');
    expect(tit + texto(txt)).not.toMatch(/⌘|Ctrl|tecla|\/|\?|atajo/);
    expect(texto(txt)).toMatch(/escribe y toca/);
  });
  test('ningún paso de B en táctil nombra teclas', () => {
    for (const p of TUT_B) {
      const { tit, txt } = textoPaso(p, { tactil: true, atajo: 'Ctrl K', n: 10 });
      expect(tit + ' ' + texto(txt)).not.toMatch(/⌘|Ctrl|\btecla|con \?|\bEnter\b/);
    }
  });
  test('el último paso, en el computador, sigue ofreciendo el ?', () => {
    const { txt } = textoPaso(TUT_B[TUT_B.length - 1], { tactil: false, atajo: 'Ctrl K', n: 10 });
    expect(texto(txt)).toContain('con ?');
  });
  test('el {N} del buscador de A se sigue llenando', () => {
    const { txt } = textoPaso({ tit: 'x', txt: 'Tengo {N} creadores' }, { tactil: false, atajo: 'Ctrl K', n: 1234 });
    expect(txt).toBe('Tengo 1.234 creadores');
  });
});

// Mejoras (contactos a pedido): en B la carga ya no trae el teléfono, el RUT ni la dirección de nadie, así que la
// respuesta los cuenta con la base (contarConDato, count=exact sin filas) al mostrarse: primero "…" y después el número.
describe('¿Qué me falta para poder despachar? cuenta con la base', () => {
  const Q = '¿Qué me falta para poder despachar?';
  const celda = campo => ({ dataset: { kalcont: campo }, textContent: '…' });
  test('en B: "…" en las tres cifras, un conteo por campo y, al llegar, los números', async () => {
    entra('equipo');
    k.llamadas.length = 0;
    let soltar;
    k.responder = () => new Promise(ok => { soltar = ok; });
    k.celdas = ['telefono', 'rut', 'direccion'].map(celda);
    const html = pregunta(Q).r();
    for (const c of ['telefono', 'rut', 'direccion']) expect(html).toContain(`data-kalcont="${c}"`);
    expect(k.llamadas).toHaveLength(1);
    expect(k.llamadas[0].campos).toEqual(['telefono', 'rut', 'direccion']);
    soltar({ telefono: 1234, rut: 56, direccion: 7 });
    await new Promise(ok => setTimeout(ok, 0));
    expect(k.celdas.map(c => c.textContent)).toEqual(['1.234', '56', '7']);
  });
  test('en B, si la base no contesta, las cifras dicen que no se pudieron contar', async () => {
    entra('equipo');
    k.responder = () => Promise.reject(new Error('sin red'));
    k.celdas = [celda('telefono')];
    pregunta(Q).r();
    await new Promise(ok => setTimeout(ok, 0));
    expect(k.celdas[0].textContent).toBe('—');   // como cualquier cifra que no hay
  });
});
