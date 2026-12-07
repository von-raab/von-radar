// 2026-11-17: la sección Contacto de la ficha. Desde que solo existe B, trae también lo que antes mostraba solo
// A (RUT, dirección y el resto de `contactos`), para todos los que ven la ficha, como en A. Mientras llega la fila de
// la persona (se pide al abrir la ficha) lo dice en vez de mostrar rayas. Sin DOM: es HTML armado. Datos sintéticos.
import { describe, test, expect } from 'vitest';
import { contactoHTML, contactoTexto } from './contacto.js';

const persona = (contacto = {}, extra = {}) => ({
  id: 'p-sint-1', u: 'sintetica_01', nom: 'Persona Sintética', comuna: null,
  cuentas: [{ red: 'INSTA', u: 'sintetica_01', link: 'https://example.com/sintetica_01' }],
  contacto, ...extra,
});
const COMPLETO = { nombre_ficha: 'Persona Sintética', rut: '11.111.111-1', telefono: '+00 0 0000 0001',
  email: 'sintetica@example.com', direccion: 'Calle Ficticia 1', comuna: 'Comuna de Prueba', ciudad: 'Ciudad de Prueba' };
const texto = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
// Los rótulos de las filas de una lista (.cont.<clase>), hasta donde empieza lo siguiente de la sección.
const filas = (html, clase) => {
  const i = html.indexOf(`<div class="cont ${clase}">`);
  if (i < 0) return null;
  const resto = html.slice(i + 1);
  const fin = resto.search(/<div class="cont |<p |<span class="eyebrow|<div class="fbtns"/);
  return [...(fin < 0 ? resto : resto.slice(0, fin)).matchAll(/<span class="k">([^<]*)<\/span>/g)].map(x => x[1]);
};

describe('contactoHTML', () => {
  test('los cinco de siempre siguen arriba (.contb), y debajo la ficha de envío con el RUT y la dirección', () => {
    const h = contactoHTML(persona(COMPLETO));
    expect(filas(h, 'contb')).toEqual(['Nombre', 'Celular', 'Mail', 'Instagram', 'TikTok']);
    expect(filas(h, 'contenvio')).toEqual(['RUT', 'Dirección', 'Comuna', 'Ciudad']);
    expect(texto(h)).toContain('11.111.111-1');
    expect(texto(h)).toContain('RUT válido');
    expect(texto(h)).toContain('Calle Ficticia 1');
    expect(texto(h)).toContain('La ficha de envío está completa');
  });
  test('ningún texto manda a la versión A', () => {
    for (const c of [{}, COMPLETO]) {
      const t = texto(contactoHTML(persona(c)));
      expect(t).not.toMatch(/versi[oó]n A|cl[aá]sico/i);
    }
  });
  test('lo que falta es una raya, y la nota dice qué falta para enviar y dónde se completa', () => {
    const h = contactoHTML(persona({ telefono: '+00 0 0000 0001' }));
    expect(filas(h, 'contenvio')).toEqual(['RUT', 'Dirección', 'Comuna', 'Ciudad']);
    expect((h.match(/class="svacio"/g) || []).length).toBeGreaterThanOrEqual(4);
    expect(texto(h)).toContain('Para enviar producto falta: RUT, dirección, comuna y ciudad.');
    expect(texto(h)).toContain('Editar plantilla');
  });
  test('un RUT con el dígito verificador malo se marca', () => {
    expect(texto(contactoHTML(persona({ ...COMPLETO, rut: '12.345.678-4' })))).toContain('dígito verificador inválido');
  });
  test('"Más datos" trae lo demás que haya (la tarifa en pesos) y, al final, el id de Lefty', () => {
    const h = contactoHTML(persona({ ...COMPLETO, tarifa: 150000, agente: 'Agencia Ficticia', quiere_regalo: true }));
    expect(filas(h, 'contmas')).toEqual(['Tarifa base declarada', 'Agente', 'Quiere regalo', 'Id de Lefty']);
    expect(texto(h)).toContain('$150.000');
    expect(texto(h)).toMatch(/Quiere regalo Sí/);
    expect(filas(contactoHTML(persona(COMPLETO)), 'contmas')).toEqual(['Id de Lefty']);
  });
  // UX-17 (S117): el id interno de Lefty ("MetaId ig:…") estaba en la cabecera de la ficha, junto al nombre; vive en
  // "Más datos". No va en "Copiar los datos de contacto": no es un dato para escribirle.
  test('UX-17: el id de Lefty va en "Más datos", no en lo que se copia', () => {
    const h = contactoHTML(persona(COMPLETO));
    expect(texto(h)).toMatch(/Id de Lefty p-sint-1/);
    expect(contactoTexto(persona(COMPLETO))).not.toContain('p-sint-1');
    expect(filas(contactoHTML(persona(COMPLETO), { estado: 'cargando' }), 'contmas')).toBeNull();
  });
  test('todo va escapado', () => {
    const h = contactoHTML(persona({ direccion: '<img src=x onerror=alert(1)>', agente: '<b>x</b>' }));
    expect(h).not.toContain('<img src=x');
    expect(h).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(h).not.toContain('<b>x</b>');
  });
  // Mejoras (contactos a pedido): la carga ya no trae el celular, el mail, el RUT ni la dirección de nadie; la ficha
  // pide la fila de la persona al abrirse. Mientras llega lo dice (sin rayas que parezcan "no tiene"), y si falla,
  // lo dice con "Reintentar".
  test('mientras llega la fila (estado "cargando") lo dice, sin ficha de envío, sin "falta" y sin copiar', () => {
    const h = contactoHTML(persona({}), { estado: 'cargando' });
    expect(filas(h, 'contb')).toHaveLength(5);
    expect(filas(h, 'contenvio')).toBeNull();
    expect(texto(h)).not.toContain('Para enviar producto falta');
    expect(h).toContain('class="nota contpend"');
    expect(h).toContain('role="status"');
    expect(texto(h)).toContain('Cargando el celular, el mail, el RUT y la dirección');
    expect(h).not.toContain('copiar-contacto');
    // el celular y el mail no son una raya: todavía no se sabe
    const celular = h.slice(h.indexOf('>Celular<'), h.indexOf('>Mail<'));
    expect(celular).not.toContain('—');
  });
  test('si no se pudo leer (estado "error") lo dice y ofrece reintentar', () => {
    const h = contactoHTML(persona({}), { estado: 'error' });
    expect(filas(h, 'contenvio')).toBeNull();
    expect(texto(h)).toContain('No se pudieron cargar el celular, el mail, el RUT y la dirección');
    expect(h).toContain('data-accion="contacto-reintentar"');
    expect(h).toContain('data-id="p-sint-1"');
    expect(h).not.toContain('copiar-contacto');
  });
  test('S119: pasado el tope de la hora (estado "tope") dice que espere, sin "revisa tu conexión", y ofrece reintentar', () => {
    const h = contactoHTML(persona({}), { estado: 'tope' });
    expect(filas(h, 'contenvio')).toBeNull();
    expect(texto(h)).toContain('Por seguridad, los contactos de creadores fuera de tus campañas quedaron en pausa: en la última hora se abrieron más de 2.000 con esta cuenta. Se reanudan solos antes de una hora y los de tus campañas siguen a la vista. Si no fuiste tú, avisa a un admin.');
    expect(texto(h)).not.toContain('conexión');
    expect(h).toContain('data-accion="contacto-reintentar"');
    expect(h).not.toContain('copiar-contacto');
  });
  test('con la fila leída (estado "listo", el de siempre) no hay aviso de carga', () => {
    const h = contactoHTML(persona(COMPLETO), { estado: 'listo' });
    expect(h).not.toContain('contpend');
    expect(filas(h, 'contenvio')).toEqual(['RUT', 'Dirección', 'Comuna', 'Ciudad']);
  });
  test('siempre recuerda que son datos personales', () => {
    expect(texto(contactoHTML(persona(COMPLETO)))).toContain('Son datos personales');
    expect(texto(contactoHTML(persona({}), { estado: 'cargando' }))).toContain('Son datos personales');
    expect(texto(contactoHTML(persona({}), { estado: 'error' }))).toContain('Son datos personales');
  });
});

describe('contactoTexto: "Copiar los datos de contacto"', () => {
  test('copia los cinco y además la ficha de envío y los demás datos que haya, como copiaba A', () => {
    const t = contactoTexto(persona({ ...COMPLETO, tarifa: 150000 }));
    const lineas = t.split('\n');
    expect(lineas[0]).toBe('sintetica_01 (Persona Sintética)');
    expect(lineas).toContain('Celular: +00 0 0000 0001');
    expect(lineas).toContain('RUT: 11.111.111-1');
    expect(lineas).toContain('Dirección: Calle Ficticia 1');
    expect(lineas).toContain('Comuna: Comuna de Prueba');
    expect(lineas).toContain('Tarifa base declarada: $150.000');
  });
  test('sin datos, solo lo que hay (sin rayas)', () => {
    const t = contactoTexto(persona({}));
    expect(t).not.toContain('—');
    expect(t).not.toContain('RUT');
  });
});
