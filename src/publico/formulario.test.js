// S95 · La página del formulario para creadores (/p/form/<token>): lo que se pinta según lo que pide la campaña.
//
// Vitest corre sin DOM: se prueba el HTML que arma la página (pantallaHTML) y cómo lee lo que devuelve la base. El
// recorrido completo (elegir región y comuna, enviar, errores junto al campo) está en pruebas/s95-*.spec.mjs.
import { describe, test, expect, vi } from 'vitest';

// lo que contesta cada RPC (sin respuesta, null)
let respuestas = {};
vi.mock('../datos/cliente-publico.js', () => ({ rpcPublica: async (nombre, args) => respuestas[nombre]?.(args) ?? null }));
vi.mock('../estilos/formulario-publico.css', () => ({}));

const { pantallaHTML, opcionesComuna, marcasDelServidor, ETIQUETAS, TEXTO_APROBACION, pintar } = await import('./formulario.js');
const { filtrarOpciones } = await import('../ui/combobox.js');

const CAMPANA = Object.freeze({ marca: 'Marca Sintética', campana: 'Campaña de prueba', desde: '2026-11-01',
  hasta: '2026-12-20', plataformas: ['INSTA'], formatos: ['Reel'], keywords: [], dos: [], donts: [], usuario: 'creadora_x',
  aprobacion: false, variantes: [] });
const CON_TODO = Object.freeze({ ...CAMPANA, aprobacion: true,
  variantes: [{ nombre: 'Talla', opciones: ['S', 'M', 'L'] }, { nombre: 'Color <b>', opciones: ['Rojo & azul'] }] });

/** El tag de apertura del control con ese id. */
const control = (html, id) => html.match(new RegExp(`<(?:input|select|textarea)[^>]*\\bid="${id}"[^>]*>`))?.[0] ?? '';

describe('los datos de envío', () => {
  const html = pantallaHTML(CAMPANA);
  test('cada campo con su autocompletar', () => {
    expect(control(html, 'fc_nombre')).toMatch(/autocomplete="name"/);
    expect(control(html, 'fc_region')).toMatch(/autocomplete="address-level1"/);
    expect(control(html, 'fc_calle')).toMatch(/autocomplete="address-line1"/);
    expect(control(html, 'fc_depto')).toMatch(/autocomplete="address-line2"/);
    expect(control(html, 'fc_telefono')).toMatch(/autocomplete="tel"/);
  });
  test('el teléfono abre el teclado numérico', () => {
    expect(control(html, 'fc_telefono')).toMatch(/type="tel"/);
    expect(control(html, 'fc_telefono')).toMatch(/inputmode="tel"/);
  });
  test('la región: las 16, de norte a sur, con "Elige tu región" primero', () => {
    const sel = html.slice(html.indexOf('id="fc_region"'), html.indexOf('</select>'));
    const opciones = [...sel.matchAll(/<option value="([^"]*)"/g)].map(m => m[1]);
    expect(opciones).toHaveLength(17);
    expect(opciones.slice(0, 3)).toEqual(['', '15', '01']);
    expect(sel).toMatch(/Elige tu región/);
  });
  test('la comuna es un combobox (lo arma la página dentro de su caja)', () => {
    expect(html).toMatch(/id="fc_comuna_cbx"/);
    expect(html).toMatch(/<label for="fc_comuna">Comuna<\/label>/);
  });
  test('cada error va junto a su campo, unido por aria-describedby', () => {
    for (const c of ['nombre', 'region', 'calle', 'numero', 'depto', 'referencia', 'telefono']) {
      expect(control(html, `fc_${c}`), c).toMatch(new RegExp(`aria-describedby="[^"]*fc_${c}_err`));
      expect(html, c).toMatch(new RegExp(`id="fc_${c}_err"`));
    }
  });
  test('depto y referencia dicen que son opcionales', () => {
    expect(html).toMatch(/Depto \/ casa <span class="fc-opc">\(opcional\)<\/span>/);
    expect(html).toMatch(/Referencia para el courier <span class="fc-opc">\(opcional\)<\/span>/);
  });
  test('un resumen arriba, para cuando el envío no pasa', () => {
    expect(html.indexOf('id="fcResumen"')).toBeGreaterThan(-1);
    expect(html.indexOf('id="fcResumen"')).toBeLessThan(html.indexOf('id="fc_nombre"'));
  });
});

describe('S110 (SB-06): el texto del consentimiento', () => {
  // Con la opción A (el formulario no copia a contactos) este texto dice la verdad: no se cambia sin el dueño.
  const html = pantallaHTML(CAMPANA);
  test('dice "solo para enviarme el producto de esta campaña"', () => {
    expect(html).toContain('Acepto que Von Raab use estos datos solo para enviarme el producto de esta campaña.');
  });
  test('y quién los ve', () => {
    expect(html).toContain('Los ve solo el equipo de Von Raab que coordina el envío. No se publican.');
  });
});

describe('lo que pide la campaña', () => {
  test('sin aprobación ni variantes: ni la casilla ni las preguntas', () => {
    const html = pantallaHTML(CAMPANA);
    expect(html).not.toMatch(/fc_aprobacion/);
    expect(html).not.toMatch(/data-variante/);
  });
  test('con aprobación: la casilla, y el brief lo avisa', () => {
    const html = pantallaHTML(CON_TODO);
    expect(control(html, 'fc_aprobacion')).toMatch(/type="checkbox"/);
    expect(html).toContain(TEXTO_APROBACION);
    expect(TEXTO_APROBACION).toBe('Entiendo que no publico nada sin la aprobación de la marca');
    expect(html).toMatch(/class="fc-aprob-nota"/);
  });
  test('una pregunta por variante, con sus opciones (escapadas)', () => {
    const html = pantallaHTML(CON_TODO);
    expect(html.match(/<fieldset class="fc-campo fc-variante"/g)).toHaveLength(2);
    expect([...html.matchAll(/name="variante_0" value="([^"]+)"/g)].map(m => m[1])).toEqual(['S', 'M', 'L']);
    expect(html).toContain('Color &lt;b&gt;');
    expect(html).toContain('value="Rojo &amp; azul"');
    expect(html).not.toContain('Color <b>');
  });
});

describe('opcionesComuna', () => {
  test('las de la región, y "provi" encuentra Providencia y "nunoa" Ñuñoa (sin tildes)', () => {
    const rm = opcionesComuna('13');
    expect(rm).toHaveLength(52);
    expect(filtrarOpciones(rm, 'provi')).toEqual([{ v: '13123', l: 'Providencia' }]);
    expect(filtrarOpciones(rm, 'nunoa')).toEqual([{ v: '13120', l: 'Ñuñoa' }]);
    expect(opcionesComuna('')).toEqual([]);
  });
});

describe('marcasDelServidor', () => {
  test('los campos que devolvió la base, en los nombres de la página', () => {
    expect(marcasDelServidor(['comuna', 'numero', 'variantes', 'aprobacion', 'rut'], CON_TODO.variantes))
      .toEqual(['comuna', 'numero', 'variante_0', 'variante_1', 'aprobacion']);
    expect(marcasDelServidor(null, [])).toEqual([]);
  });
  test('cada marca tiene su nombre para el resumen', () => {
    for (const c of ['nombre', 'region', 'comuna', 'calle', 'numero', 'depto', 'referencia', 'telefono', 'aprobacion',
      'consiente']) expect(ETIQUETAS[c], c).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------------------------------------------
// S105 · Lo que pasa al usar la página. Un DOM de mentira: cada selector da siempre el mismo nodo (se crea al pedirlo),
// los nodos guardan sus oyentes y `foco.nodo` es el último que recibió el foco. Alcanza para lo que hace enganchar().
const crearDom = () => {
  const nodos = new Map();
  const foco = { nodo: null };
  const nodo = sel => {
    const oyentes = {}; const clases = new Set();
    const attrs = /^\[data-campo="([\w]+)"\]$/.test(sel) ? { 'data-campo': /"([\w]+)"/.exec(sel)[1] } : {};
    const n = {
      sel, innerHTML: '', textContent: '', value: '', hidden: false, checked: false, disabled: false, placeholder: '',
      dataset: {}, name: /^#fc_(\w+)$/.exec(sel)?.[1] ?? '',
      classList: {
        toggle: (c, si) => { if (si ?? !clases.has(c)) clases.add(c); else clases.delete(c); },
        contains: c => clases.has(c), add: c => clases.add(c), remove: c => clases.delete(c),
      },
      setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: k => attrs[k] ?? null,
      removeAttribute: k => { delete attrs[k]; },
      addEventListener: (t, fn) => { (oyentes[t] ||= []).push(fn); },
      disparar: async (t, ev) => { for (const fn of oyentes[t] || []) await fn(ev); },
      focus: () => { foco.nodo = n; }, select() {}, reset() {}, scrollIntoView() {}, closest: () => null,
      querySelector: s2 => buscar(s2),
      querySelectorAll: s2 => (s2.endsWith('.mal')
        ? [...nodos.values()].filter(x => x.sel.startsWith('[data-campo=') && x.classList.contains('mal')) : []),
      elements: { namedItem: k => buscar(`[name="${k}"]`) },
    };
    return n;
  };
  const buscar = sel => {
    if (sel.endsWith(':checked')) return null;
    if (!nodos.has(sel)) nodos.set(sel, nodo(sel));
    return nodos.get(sel);
  };
  return { el: nodo('pagina'), $: buscar, foco };
};

const abrirFormulario = async (f = CAMPANA) => {
  respuestas = { formulario_publico: () => f };
  const d = crearDom();
  d.el.querySelector = d.$;
  await pintar(d.el, { token: 'x'.repeat(43) });
  const form = d.$('#fcForm');
  const elegir = async v => { d.$('[name="acepta"]').value = v; await form.disparar('change', { target: { name: 'acepta' } }); };
  const enviar = () => form.disparar('submit', { preventDefault() {} });
  /** Escribir en un campo: `tecla` es si hubo keydown antes (a mano) y `tipo` el inputType del evento. */
  const escribir = async (campo, valor, { tipo = 'insertText', tecla = true } = {}) => {
    const t = d.$(`#fc_${campo}`);
    if (tecla) await form.disparar('keydown', { target: t, key: 'x' });
    t.value = valor;
    await form.disparar('input', { target: t, inputType: tipo });
  };
  const salir = campo => form.disparar('focusout', { target: d.$(`#fc_${campo}`) });
  return { ...d, form, elegir, enviar, escribir, salir };
};

describe('P3: "No, gracias" no agradece antes de enviar', () => {
  test('la página nunca dice "Gracias por avisar" antes de enviar, y sí lo que falta', () => {
    const html = pantallaHTML(CAMPANA);
    expect(html).not.toContain('Gracias por avisar');
    expect(html).toContain('Toca Enviar respuesta para avisarle al equipo.');
  });
  test('tras enviar el "no", Recibido agradece', async () => {
    const p = await abrirFormulario();
    await p.elegir('no');
    expect(p.$('#fcNo').hidden).toBe(false);
    respuestas.enviar_formulario = () => ({ ok: true });
    await p.enviar();
    expect(p.el.innerHTML).toContain('Recibido');
    expect(p.el.innerHTML).toContain('Gracias por avisar');
    expect(p.foco.nodo).toBe(p.$('#fcRecibido'));
  });
});

describe('P4: lo que se anuncia', () => {
  test('ningún error de campo es una región viva (ya están en aria-describedby)', () => {
    const html = pantallaHTML(CON_TODO);
    expect(html.match(/class="fc-err"[^>]*>/g).length).toBeGreaterThan(5);
    expect(html).not.toMatch(/class="fc-err"[^>]*aria-live/);
  });
  test('el resumen se escribe al enviar y no se reescribe mientras se corrige', async () => {
    const p = await abrirFormulario();
    await p.elegir('si');
    await p.enviar();
    const resumen = p.$('#fcResumen');
    const antes = resumen.textContent;
    expect(antes).toMatch(/^Revisa \d+ datos: Nombre, /);
    expect(resumen.hidden).toBe(false);
    await p.escribir('nombre', 'Persona Sintética');
    expect(p.$('[data-campo="nombre"]').classList.contains('mal')).toBe(false);
    expect(resumen.textContent).toBe(antes);
    expect(resumen.hidden).toBe(false);
  });
});

describe('P1: la calle escrita a mano no se parte', () => {
  test('"Pasaje 7" a mano queda entero; abajo pregunta si el 7 es el número', async () => {
    const p = await abrirFormulario();
    await p.elegir('si');
    await p.escribir('calle', 'Pasaje 7');
    await p.salir('calle');
    expect(p.$('#fc_calle').value).toBe('Pasaje 7');
    expect(p.$('#fc_numero').value).toBe('');
    expect(p.$('#fc_calle_sug').hidden).toBe(false);
    expect(p.$('#fc_calle_sug_txt').textContent).toBe('¿El 7 es el número?');
  });
  test('un toque en "Pasarlo a Número" lo pasa y deja el foco en Número', async () => {
    const p = await abrirFormulario();
    await p.elegir('si');
    await p.escribir('calle', 'Calle Ficticia 1520');
    await p.salir('calle');
    const boton = { dataset: { accion: 'fc-pasar-numero' } };
    await p.form.disparar('click', { target: { closest: s => (s === '[data-accion]' ? boton : null) } });
    expect(p.$('#fc_calle').value).toBe('Calle Ficticia');
    expect(p.$('#fc_numero').value).toBe('1520');
    expect(p.$('#fc_calle_sug').hidden).toBe(true);
    expect(p.foco.nodo).toBe(p.$('#fc_numero'));
  });
  test('si escribe el número, la pregunta se va y nada cambia', async () => {
    const p = await abrirFormulario();
    await p.elegir('si');
    await p.escribir('calle', 'Pasaje 7');
    await p.salir('calle');
    await p.escribir('numero', '1520');
    expect(p.$('#fc_calle_sug').hidden).toBe(true);
    expect(p.$('#fc_calle_sug_txt').textContent).toBe('');
    expect(p.$('#fc_calle').value).toBe('Pasaje 7');
    expect(p.$('#fc_numero').value).toBe('1520');
  });
  test('lo que dejó el autocompletar se sigue separando solo', async () => {
    const p = await abrirFormulario();
    await p.elegir('si');
    await p.escribir('calle', 'Avenida Ficticia 1234', { tipo: 'insertReplacementText', tecla: false });
    await p.salir('calle');
    expect(p.$('#fc_calle').value).toBe('Avenida Ficticia');
    expect(p.$('#fc_numero').value).toBe('1234');
    expect(p.$('#fc_calle_sug').hidden).toBe(true);
  });
  test('un input sin tipo y sin tecla (otro autocompletar) también se separa', async () => {
    const p = await abrirFormulario();
    await p.elegir('si');
    await p.escribir('calle', 'Avenida Ficticia 1234', { tipo: '', tecla: false });
    await p.salir('calle');
    expect(p.$('#fc_numero').value).toBe('1234');
  });
  // el autocompletar de Chrome llena Calle desde otro campo (Nombre) sin enfocarla: no hay focusout de Calle
  test.each([['insertReplacementText'], ['']])('el autocompletar (inputType %j) se separa sin que Calle pierda el foco',
    async tipo => {
      const p = await abrirFormulario();
      await p.elegir('si');
      await p.escribir('calle', 'Avenida Ficticia 1234', { tipo, tecla: false });
      expect(p.$('#fc_calle').value).toBe('Avenida Ficticia');
      expect(p.$('#fc_numero').value).toBe('1234');
      expect(p.$('#fc_calle_sug').hidden).toBe(true);
    });
  // BUG-7 (S116): el corrector del navegador cambia la palabra con el mismo inputType que el autocompletar
  test('BUG-7: escribir "Psaje 7" y aceptar la corrección a "Pasaje 7" no parte la calle', async () => {
    const p = await abrirFormulario();
    await p.elegir('si');
    await p.escribir('calle', 'Psaje 7');
    await p.escribir('calle', 'Pasaje 7', { tipo: 'insertReplacementText', tecla: false });
    await p.salir('calle');
    expect(p.$('#fc_calle').value).toBe('Pasaje 7');
    expect(p.$('#fc_numero').value).toBe('');
  });
  // el corrector siempre llega como insertReplacementText: un input sin tipo y sin tecla sobre lo escrito sigue siendo
  // el autocompletar (s95-formulario-completo.spec.mjs: escribe la calle, falla el número y la autocompleta)
  test('BUG-7: escribir la calle y después autocompletarla (input sin tipo) la parte igual', async () => {
    const p = await abrirFormulario();
    await p.elegir('si');
    await p.escribir('calle', 'Pasaje Ficticio');
    await p.escribir('calle', 'Pasaje Ficticio 95', { tipo: '', tecla: false });
    expect(p.$('#fc_calle').value).toBe('Pasaje Ficticio');
    expect(p.$('#fc_numero').value).toBe('95');
  });
  test('el autocompletar no pisa un Número ya escrito', async () => {
    const p = await abrirFormulario();
    await p.elegir('si');
    await p.escribir('numero', '88');
    await p.escribir('calle', 'Avenida Ficticia 1234', { tipo: 'insertReplacementText', tecla: false });
    await p.salir('calle');
    expect(p.$('#fc_calle').value).toBe('Avenida Ficticia 1234');
    expect(p.$('#fc_numero').value).toBe('88');
  });
});

// ---------------------------------------------------------------------------------------------------------------
// S105 (primer toque) · El primer toque tras un dato mal escrito. En el celular el foco sale del campo con el mousedown de un toque
// que ya terminó (pointerdown y pointerup van antes); si el error se pinta ahí, lo de abajo baja ~27 px antes del
// mouseup y el clic cae en la caja de al lado. El error de ese campo espera a que termine el toque.
describe('primer toque: el error de un campo no se mueve bajo el dedo', () => {
  const conCelularMalo = async () => {
    const p = await abrirFormulario(CON_TODO);
    await p.elegir('si');
    await p.escribir('telefono', '2 2555 0195');
    return p;
  };
  const casilla = { id: 'fc_consiente' };

  test('con el dedo: el error sale después del toque que sacó el foco, no en medio', async () => {
    const p = await conCelularMalo();
    await p.el.disparar('pointerdown', { target: casilla });
    await p.el.disparar('pointerup', { target: casilla });
    await p.salir('telefono');                      // llega con el mousedown, en medio del toque
    expect(p.$('#fc_telefono_err').textContent).toBe('');
    expect(p.$('[data-campo="telefono"]').classList.contains('mal')).toBe(false);
    // en el clic ya no hay nada que errar: su blanco se fijó en el mouseup. Se pinta ahí mismo, sin esperar un
    // setTimeout (Chrome los atrasa tras un toque, mientras llegan otras entradas)
    await p.el.disparar('click', { target: casilla });
    expect(p.$('#fc_telefono_err').textContent).toMatch(/\+56 9 y 8 dígitos/);
    expect(p.$('[data-campo="telefono"]').classList.contains('mal')).toBe(true);
    expect(p.$('#fc_telefono').getAttribute('aria-invalid')).toBe('true');
  });
  test('con teclado (sin puntero), el error sale al salir del campo, como antes', async () => {
    const p = await conCelularMalo();
    await p.salir('telefono');
    expect(p.$('#fc_telefono_err').textContent).toMatch(/\+56 9 y 8 dígitos/);
  });
  test('la pregunta bajo Calle también espera al toque', async () => {
    const p = await abrirFormulario(CON_TODO);
    await p.elegir('si');
    await p.escribir('calle', 'Pasaje 7');
    await p.el.disparar('pointerdown', { target: casilla });
    await p.salir('calle');
    expect(p.$('#fc_calle_sug').hidden).toBe(true);   // todavía escondida
    await p.el.disparar('click', { target: casilla });
    expect(p.$('#fc_calle_sug').hidden).toBe(false);
  });
  test('si el toque era para desplazar (pointercancel), el error sale ahí mismo', async () => {
    const p = await conCelularMalo();
    await p.el.disparar('pointerdown', { target: casilla });
    await p.salir('telefono');
    await p.el.disparar('pointercancel', { target: casilla });
    expect(p.$('#fc_telefono_err').textContent).toMatch(/\+56 9 y 8 dígitos/);
  });
  test('si tras soltar no llega el clic (toque largo), el error sale igual al rato', async () => {
    vi.useFakeTimers();
    try {
      const p = await conCelularMalo();
      await p.el.disparar('pointerdown', { target: casilla });
      await p.salir('telefono');
      await p.el.disparar('pointerup', { target: casilla });
      expect(p.$('#fc_telefono_err').textContent).toBe('');
      await vi.advanceTimersByTimeAsync(1000);
      expect(p.$('#fc_telefono_err').textContent).toMatch(/\+56 9 y 8 dígitos/);
    } finally { vi.useRealTimers(); }
  });
});
