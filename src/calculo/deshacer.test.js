// El historial de "Deshacer" de la sesión (solo en B): lo que se puede deshacer, en orden, con tope; el atajo
// Ctrl/⌘ Z (en un campo de texto es el del navegador) y el botón de la barra (estado y rótulo). Todo inventado.
import { describe, test, expect } from 'vitest';
import { crearHistorial, TOPE_DESHACER, queDeAviso, atajoDeshacerTexto, estadoBotonDeshacer, esAtajoDeshacer,
  resultadoDeshacer, textoDeshecho, textoNoDeshecho, motivoDeError, MOTIVO_SIN_DATOS, crearDeshacedor,
  DURACION_NO_DESHECHO } from './deshacer.js';

const nada = () => true;

describe('crearHistorial', () => {
  test('arranca vacío: no hay última', () => {
    const h = crearHistorial();
    expect(h.ultima()).toBeNull();
    expect(h.lista()).toEqual([]);
  });
  test('la última es la más nueva, y cada entrada lleva un id distinto', () => {
    const h = crearHistorial();
    const a = h.agregar({ que: 'uno', deshacer: nada });
    const b = h.agregar({ que: 'dos', deshacer: nada });
    expect(a.id).not.toBe(b.id);
    expect(h.ultima()).toBe(b);
    expect(h.lista().map(e => e.que)).toEqual(['uno', 'dos']);
  });
  test('guarda lo que se le pase además de qué y cómo deshacer (el aviso, el foco)', () => {
    const h = crearHistorial();
    const e = h.agregar({ que: 'uno', deshacer: nada, aviso: 7, origen: { el: 'x' } });
    expect(e.aviso).toBe(7);
    expect(e.origen).toEqual({ el: 'x' });
    expect(h.buscar(x => x.aviso === 7)).toBe(e);
    expect(h.buscar(x => x.aviso === 8)).toBeNull();
  });
  test(`con más de ${TOPE_DESHACER} se olvida la más vieja`, () => {
    expect(TOPE_DESHACER).toBe(20);
    const h = crearHistorial();
    for (let i = 1; i <= TOPE_DESHACER + 2; i++) h.agregar({ que: 'e' + i, deshacer: nada });
    expect(h.lista()).toHaveLength(TOPE_DESHACER);
    expect(h.lista()[0].que).toBe('e3');
    expect(h.ultima()?.que).toBe('e22');
  });
  test('el tope se puede cambiar', () => {
    const h = crearHistorial({ tope: 2 });
    ['a', 'b', 'c'].forEach(que => h.agregar({ que, deshacer: nada }));
    expect(h.lista().map(e => e.que)).toEqual(['b', 'c']);
  });
  test('sacar deja la anterior como última y devuelve la sacada (o null si ya no estaba)', () => {
    const h = crearHistorial();
    const a = h.agregar({ que: 'uno', deshacer: nada });
    const b = h.agregar({ que: 'dos', deshacer: nada });
    expect(h.sacar(b.id)).toBe(b);
    expect(h.ultima()).toBe(a);
    expect(h.sacar(b.id)).toBeNull();
  });
  test('sacar una del medio no cambia el orden de las demás', () => {
    const h = crearHistorial();
    const [, b] = ['a', 'b', 'c'].map(que => h.agregar({ que, deshacer: nada }));
    h.sacar(b.id);
    expect(h.lista().map(e => e.que)).toEqual(['a', 'c']);
  });
  test('vaciar la deja sin nada (al salir, al vencer la sesión, al pasar a A)', () => {
    const h = crearHistorial();
    h.agregar({ que: 'uno', deshacer: nada });
    h.vaciar();
    expect(h.ultima()).toBeNull();
    expect(h.lista()).toEqual([]);
  });
  test('lista() es una copia: cambiarla no toca el historial', () => {
    const h = crearHistorial();
    h.agregar({ que: 'uno', deshacer: nada });
    h.lista().pop();
    expect(h.lista()).toHaveLength(1);
  });
});

describe('queDeAviso: el rótulo de una entrada que no trae el suyo, sacado del texto del aviso', () => {
  test('la primera letra en minúscula', () => {
    expect(queDeAviso('Estado cambiado')).toBe('estado cambiado');
    expect(queDeAviso('Cifra guardada')).toBe('cifra guardada');
  });
  test('el detalle después de los dos puntos va entre paréntesis', () => {
    expect(queDeAviso('Filtro borrado: Micro de Santiago')).toBe('filtro borrado (Micro de Santiago)');
    expect(queDeAviso('Sacado de la campaña: sintetica_01')).toBe('sacado de la campaña (sintetica_01)');
  });
  test('no toca lo que empieza con un número, un @ o una sigla', () => {
    expect(queDeAviso('3 publicaciones registradas')).toBe('3 publicaciones registradas');
    expect(queDeAviso('@ana salió')).toBe('@ana salió');
    expect(queDeAviso('EMV corregido')).toBe('EMV corregido');
  });
  test('sin texto: "lo último"', () => {
    expect(queDeAviso('')).toBe('lo último');
    expect(queDeAviso('   ')).toBe('lo último');
  });
});

describe('el botón Deshacer de la barra', () => {
  const entrada = { id: 1, que: 'estado de @x a Aceptó', deshacer: nada };
  test('el atajo dicho como en cada sistema', () => {
    expect(atajoDeshacerTexto(true)).toBe('⌘Z');
    expect(atajoDeshacerTexto(false)).toBe('Ctrl+Z');
  });
  test('sin nada que deshacer está desactivado y lo dice', () => {
    const b = estadoBotonDeshacer({ entrada: null, ocupado: null, mac: true });
    expect(b.desactivado).toBe(true);
    expect(b.ocupado).toBe(false);
    expect(b.etiqueta).toBe('Deshacer: nada por ahora');
    expect(b.titulo).toBe('Nada que deshacer por ahora');
  });
  test('con algo dice qué va a deshacer y el atajo (Mac)', () => {
    const b = estadoBotonDeshacer({ entrada, ocupado: null, mac: true });
    expect(b.desactivado).toBe(false);
    expect(b.etiqueta).toBe('Deshacer: estado de @x a Aceptó · ⌘Z');
    expect(b.titulo).toBe(b.etiqueta);
  });
  test('en Windows o Linux, Ctrl+Z', () => {
    expect(estadoBotonDeshacer({ entrada, ocupado: null, mac: false }).etiqueta)
      .toBe('Deshacer: estado de @x a Aceptó · Ctrl+Z');
  });
  test('mientras deshace está ocupado y desactivado, y dice qué está deshaciendo', () => {
    const b = estadoBotonDeshacer({ entrada: null, ocupado: entrada, mac: true });
    expect(b.desactivado).toBe(true);
    expect(b.ocupado).toBe(true);
    expect(b.etiqueta).toBe('Deshaciendo: estado de @x a Aceptó…');
  });
  test('el nombre siempre empieza con lo que se lee en el botón ("Deshacer"/"Deshaciendo")', () => {
    for (const o of [{ entrada: null }, { entrada }, { ocupado: entrada }])
      expect(estadoBotonDeshacer({ entrada: null, ocupado: null, mac: true, ...o }).etiqueta).toMatch(/^Deshac/);
  });
});

describe('esAtajoDeshacer: Ctrl/⌘ Z fuera de un campo de texto y sin un diálogo abierto', () => {
  const z = (m = {}) => ({ key: 'z', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...m });
  const fuera = { enCampo: false, conDialogo: false };
  test('fuera de un campo, Ctrl Z y ⌘ Z sí', () => {
    expect(esAtajoDeshacer(z({ ctrlKey: true }), fuera)).toBe(true);
    expect(esAtajoDeshacer(z({ metaKey: true }), fuera)).toBe(true);
    expect(esAtajoDeshacer(z({ key: 'Z', metaKey: true }), fuera)).toBe(true);
  });
  test('en un campo de texto no: es el deshacer del navegador', () => {
    expect(esAtajoDeshacer(z({ ctrlKey: true }), { enCampo: true, conDialogo: false })).toBe(false);
    expect(esAtajoDeshacer(z({ metaKey: true }), { enCampo: true, conDialogo: false })).toBe(false);
  });
  test('con un diálogo abierto (la paleta, la ayuda) no', () => {
    expect(esAtajoDeshacer(z({ ctrlKey: true }), { enCampo: false, conDialogo: true })).toBe(false);
  });
  test('la Z sola, con Mayúscula (rehacer) o con Alt no', () => {
    expect(esAtajoDeshacer(z(), fuera)).toBe(false);
    expect(esAtajoDeshacer(z({ ctrlKey: true, shiftKey: true }), fuera)).toBe(false);
    expect(esAtajoDeshacer(z({ metaKey: true, altKey: true }), fuera)).toBe(false);
    expect(esAtajoDeshacer(z({ key: 'y', ctrlKey: true }), fuera)).toBe(false);
  });
});

describe('resultadoDeshacer: lo que devuelve la función de deshacer', () => {
  test('nada, true o {ok: true} es que se deshizo', () => {
    expect(resultadoDeshacer(undefined)).toEqual({ ok: true });
    expect(resultadoDeshacer(true)).toEqual({ ok: true });
    expect(resultadoDeshacer({ ok: true, valor: 1 })).toEqual({ ok: true });
  });
  test('false es que no, sin motivo', () => {
    expect(resultadoDeshacer(false)).toEqual({ ok: false, motivo: null });
  });
  test('{ok: false, motivo} trae el motivo; {ok: false, error} el mensaje del error', () => {
    expect(resultadoDeshacer({ ok: false, motivo: 'Otra persona lo cambió.' })).toEqual({ ok: false, motivo: 'Otra persona lo cambió.' });
    expect(resultadoDeshacer({ ok: false, error: { message: 'Alguien más editó esta propuesta.' } }))
      .toEqual({ ok: false, motivo: 'Alguien más editó esta propuesta.' });
    expect(resultadoDeshacer({ ok: false })).toEqual({ ok: false, motivo: null });
  });
});

describe('los avisos del resultado', () => {
  test('"Deshecho: …"', () => {
    expect(textoDeshecho('estado de @x a Aceptó')).toBe('Deshecho: estado de @x a Aceptó');
  });
  test('"No se pudo deshacer: …" con el motivo, con mayúscula y punto final', () => {
    expect(textoNoDeshecho('estado de @x a Aceptó', 'alguien más editó esta campaña'))
      .toBe('No se pudo deshacer: estado de @x a Aceptó. Alguien más editó esta campaña.');
    expect(textoNoDeshecho('cifra guardada', 'Sin conexión.')).toBe('No se pudo deshacer: cifra guardada. Sin conexión.');
  });
  test('sin motivo conocido, dice que ya no está como quedó', () => {
    expect(textoNoDeshecho('cifra guardada', null)).toBe(`No se pudo deshacer: cifra guardada. ${MOTIVO_SIN_DATOS}`);
    expect(MOTIVO_SIN_DATOS).toMatch(/\.$/);
  });
  test('motivoDeError: sin red lo dice así; si no, el mensaje del error', () => {
    expect(motivoDeError(null)).toBeNull();
    expect(motivoDeError({ tipo: 'red', message: 'Failed to fetch' })).toBe('Sin conexión: no llegó a la base.');
    expect(motivoDeError({ tipo: 'conflicto', message: 'Alguien más editó esta propuesta.' })).toBe('Alguien más editó esta propuesta.');
    expect(motivoDeError({})).toBeNull();
  });
});

describe('crearDeshacedor: el historial, una a la vez y el aviso del resultado', () => {
  const armar = ({ fallas } = {}) => {
    const avisos = [];
    const d = crearDeshacedor({ avisar: (texto, o) => { avisos.push([texto, o]); }, ...(fallas ? { fallas } : {}) });
    return { d, avisos };
  };
  test('lo que se agrega queda como lo último, y quien escucha se entera', () => {
    const { d } = armar();
    const vistos = [];
    d.alCambiar(e => vistos.push(e.entrada?.que ?? null));
    d.agregar({ que: 'uno', deshacer: nada });
    d.agregar({ que: 'dos', deshacer: nada });
    expect(vistos).toEqual([null, 'uno', 'dos']);
    expect(d.estado().entrada?.que).toBe('dos');
  });
  test('deshacer lo último lo saca, avisa "Deshecho: …" y deja la anterior como última', async () => {
    const { d, avisos } = armar();
    let vuelto = '';
    d.agregar({ que: 'uno', deshacer: () => { vuelto = 'uno'; } });
    const dos = d.agregar({ que: 'dos', deshacer: async () => { vuelto = 'dos'; return true; } });
    expect(await d.deshacer(dos)).toBe(true);
    expect(vuelto).toBe('dos');
    expect(avisos).toEqual([['Deshecho: dos', undefined]]);
    expect(d.estado().entrada?.que).toBe('uno');
    expect(await d.deshacer(/** @type {any} */ (d.ultima()))).toBe(true);
    expect(vuelto).toBe('uno');
    expect(d.lista()).toEqual([]);
  });
  test('si la función devuelve false, la entrada igual sale y el aviso dice que no se pudo, con más tiempo', async () => {
    const { d, avisos } = armar();
    const e = d.agregar({ que: 'estado de @x a Aceptó', deshacer: () => false });
    expect(await d.deshacer(e)).toBe(false);
    expect(d.lista()).toEqual([]);
    expect(avisos).toEqual([[`No se pudo deshacer: estado de @x a Aceptó. ${MOTIVO_SIN_DATOS}`, { duracion: DURACION_NO_DESHECHO }]]);
    expect(DURACION_NO_DESHECHO).toBeGreaterThan(5000);
  });
  test('el motivo: el que devuelve la función, o el del guardado que falló mientras deshacía', async () => {
    let fallas = { n: 3, error: null };
    const { d, avisos } = armar({ fallas: () => fallas });
    const a = d.agregar({ que: 'a', deshacer: () => ({ ok: false, motivo: 'Otra persona editó a @x después.' }) });
    await d.deshacer(a);
    const b = d.agregar({ que: 'b', deshacer: () => { fallas = { n: 4, error: { tipo: 'conflicto', message: 'Alguien más editó esta propuesta.' } }; return false; } });
    await d.deshacer(b);
    const c = d.agregar({ que: 'c', deshacer: () => false });   // la falla de antes ya no es de esta
    await d.deshacer(c);
    expect(avisos.map(x => x[0])).toEqual([
      'No se pudo deshacer: a. Otra persona editó a @x después.',
      'No se pudo deshacer: b. Alguien más editó esta propuesta.',
      `No se pudo deshacer: c. ${MOTIVO_SIN_DATOS}`,
    ]);
  });
  test('si la función lanza, no se rompe nada: no se pudo, con el mensaje', async () => {
    const { d, avisos } = armar();
    const e = d.agregar({ que: 'x', deshacer: async () => { throw Object.assign(new Error('falló'), { tipo: 'red' }); } });
    expect(await d.deshacer(e)).toBe(false);
    expect(avisos[0][0]).toBe('No se pudo deshacer: x. Sin conexión: no llegó a la base.');
    expect(d.estado().ocupado).toBeNull();
  });
  test('una a la vez: mientras deshace está ocupado y otro pedido no hace nada (ni saca la entrada)', async () => {
    const { d } = armar();
    let soltar = () => {};
    const uno = d.agregar({ que: 'uno', deshacer: () => {} });
    const dos = d.agregar({ que: 'dos', deshacer: () => new Promise(r => { soltar = () => r(true); }) });
    const vistos = [];
    d.alCambiar(e => vistos.push(e.ocupado?.que ?? null));
    const corriendo = d.deshacer(dos);
    expect(d.estado().ocupado?.que).toBe('dos');
    expect(await d.deshacer(uno)).toBeNull();
    expect(d.lista().map(e => e.que)).toEqual(['uno']);
    soltar();
    expect(await corriendo).toBe(true);
    expect(d.estado().ocupado).toBeNull();
    expect(vistos).toEqual([null, 'dos', null]);
  });
  test('los ganchos: antes al empezar (sacar el aviso, mover el foco) y después antes del aviso del resultado', async () => {
    const pasos = [];
    const d = crearDeshacedor({ avisar: t => { pasos.push('aviso ' + t); } });
    const e = d.agregar({ que: 'x', deshacer: () => { pasos.push('deshace'); } });
    await d.deshacer(e, { antes: () => pasos.push('antes'), despues: () => pasos.push('después') });
    expect(pasos).toEqual(['antes', 'deshace', 'después', 'aviso Deshecho: x']);
  });
  test('vaciar olvida todo y avisa', () => {
    const { d } = armar();
    d.agregar({ que: 'uno', deshacer: nada });
    const vistos = [];
    d.alCambiar(e => vistos.push(e.entrada));
    d.vaciar();
    expect(vistos.at(-1)).toBeNull();
    expect(d.lista()).toEqual([]);
  });
});

describe('S84: un Deshacer en lote que no pisó lo que otra persona cambió después', () => {
  test('resultadoDeshacer deja pasar la nota de un deshecho a medias', () => {
    expect(resultadoDeshacer({ ok: true, nota: '2 los cambió otra persona después: quedan como los dejó.' }))
      .toEqual({ ok: true, nota: '2 los cambió otra persona después: quedan como los dejó.' });
    expect(resultadoDeshacer({ ok: true, nota: '' })).toEqual({ ok: true });
  });
  test('textoDeshecho la suma al final', () => {
    expect(textoDeshecho('5 pasaron a «Aceptó»', '2 los cambió otra persona después: quedan como los dejó.'))
      .toBe('Deshecho: 5 pasaron a «Aceptó». 2 los cambió otra persona después: quedan como los dejó.');
  });
  test('el deshacedor la dice en su aviso', async () => {
    const dichos = [];
    const d = crearDeshacedor({ avisar: t => dichos.push(t) });
    const e = d.agregar({ que: 'estado de 3 creadores', deshacer: () => ({ ok: true, nota: '1 lo cambió otra persona después: queda como lo dejó.' }) });
    expect(await d.deshacer(e)).toBe(true);
    expect(dichos).toEqual(['Deshecho: estado de 3 creadores. 1 lo cambió otra persona después: queda como lo dejó.']);
  });
});
