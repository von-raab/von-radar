// S86: lo puro del Historial de cada ficha (creador, campaña, propuesta). Todo sintético: nombres e ids inventados.
import { describe, it, expect } from 'vitest';
import {
  agruparEventos, filtrarEventos, textoEvento, quienEvento, TEXTOS_EVENTO, mencionesDe, sugerirMencion, mencionEnCurso,
  cuandoTexto, cuandoAbsoluto, notaAEvento, juntarEventos, quienesVen, cuentaHistorial, iniciales,
} from './historial.js';

const T0 = new Date(2026, 10, 18, 15, 0).getTime();
const hace = min => new Date(T0 - min * 60000).toISOString();
const cambio = (id, o = {}) => ({ clase: 'cambio', id, actor: 'u-a', origen: 'equipo', accion: 'edito', detalle: { campo: 'nicho' },
  texto: null, menciones: null, creado: hace(id), editada_en: null, recuperado: false, borrada_en: null, ...o });
const nota = (id, o = {}) => ({ ...cambio(id), clase: 'nota', accion: 'nota', detalle: {}, texto: 'Hola', menciones: [], ...o });

const EQUIPO = [{ user_id: 'u-a', nombre: 'Ana Prueba' }, { user_id: 'u-b', nombre: 'Beto' }, { user_id: 'u-c', nombre: 'Ana' }];

describe('agruparEventos', () => {
  it('junta los cambios seguidos de la misma persona a menos de 10 minutos', () => {
    const r = agruparEventos([cambio(1), cambio(3), cambio(8), cambio(12)]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ clase: 'grupo', actor: 'u-a', creado: hace(1) });
    expect(r[0].eventos.map(e => e.id)).toEqual([1, 3, 8, 12]);
  });
  it('corta el grupo si pasan más de 10 minutos entre uno y el siguiente', () => {
    const r = agruparEventos([cambio(1), cambio(5), cambio(30), cambio(32)]);
    expect(r.map(x => x.clase)).toEqual(['grupo', 'grupo']);
  });
  it('corta el grupo si cambia quién lo hizo o el origen', () => {
    const r = agruparEventos([cambio(1), cambio(2, { actor: 'u-b' }), cambio(3, { actor: 'u-b', origen: 'cliente' })]);
    expect(r.map(x => x.clase)).toEqual(['cambio', 'cambio', 'cambio']);
  });
  it('una nota nunca se agrupa y separa los cambios de antes y de después', () => {
    const r = agruparEventos([cambio(1), nota(2), nota(3), cambio(4), cambio(5)]);
    expect(r.map(x => x.clase)).toEqual(['cambio', 'nota', 'nota', 'grupo']);
  });
  it('un cambio solo queda como está (no es un grupo de uno)', () => {
    expect(agruparEventos([cambio(1)])).toEqual([cambio(1)]);
  });
  it('acepta otra ventana', () => {
    expect(agruparEventos([cambio(1), cambio(4)], { ventanaMin: 2 }).map(x => x.clase)).toEqual(['cambio', 'cambio']);
  });
  it('diez cambios seguidos de la misma persona son un grupo de diez', () => {
    const diez = Array.from({ length: 10 }, (_, i) => cambio(i + 1));
    const r = agruparEventos(diez);
    expect(r).toHaveLength(1);
    expect(r[0].eventos).toHaveLength(10);
  });
});

describe('filtrarEventos', () => {
  const lista = [nota(1), cambio(2), cambio(3, { origen: 'sistema', actor: null }), nota(4, { borrada_en: hace(0) })];
  it('todo, sin el sistema ni las notas borradas', () => {
    expect(filtrarEventos(lista, { ver: 'todo', sistema: false }).map(e => e.id)).toEqual([1, 2]);
  });
  it('con el sistema encendido', () => {
    expect(filtrarEventos(lista, { ver: 'todo', sistema: true }).map(e => e.id)).toEqual([1, 2, 3]);
  });
  it('solo notas o solo cambios', () => {
    expect(filtrarEventos(lista, { ver: 'notas', sistema: true }).map(e => e.id)).toEqual([1]);
    expect(filtrarEventos(lista, { ver: 'cambios', sistema: true }).map(e => e.id)).toEqual([2, 3]);
  });
});

describe('quienEvento', () => {
  it('el nombre de quien lo hizo, o quién fue si no es del equipo', () => {
    expect(quienEvento(cambio(1), EQUIPO)).toBe('Ana Prueba');
    expect(quienEvento(cambio(1, { actor: null, origen: 'cliente' }), EQUIPO)).toBe('El cliente');
    expect(quienEvento(cambio(1, { actor: null, origen: 'creador' }), EQUIPO)).toBe('El creador');
    expect(quienEvento(cambio(1, { actor: null, origen: 'sistema' }), EQUIPO)).toBe('El sistema');
    expect(quienEvento(cambio(1, { actor: null }), EQUIPO)).toBe('Alguien del equipo');
    expect(quienEvento(cambio(1, { actor: 'u-x' }), EQUIPO)).toBe('Alguien del equipo');
  });
});

describe('textoEvento', () => {
  const ctx = {
    nombres: EQUIPO,
    campanas: [{ id: 'c1', nombre: 'Verano' }],
    propuestas: [{ id: 7, nombre: 'Marca ficticia' }],
    personas: [{ id: 'p1', u: 'ana.prueba' }],
  };
  it('un cambio de estado de un creador en una campaña, desde la campaña y desde el creador', () => {
    const e = cambio(1, { accion: 'estado', detalle: { antes: 'invitado', despues: 'acepto' }, persona_id: 'p1', campana_id: 'c1' });
    expect(textoEvento(e, { ...ctx, tipo: 'campana' })).toBe('pasó a @ana.prueba de Invitado a Aceptó');
    expect(textoEvento(e, { ...ctx, tipo: 'persona' })).toBe('pasó de Invitado a Aceptó en «Verano»');
  });
  it('un dato de contacto se nombra sin su valor', () => {
    expect(textoEvento(cambio(1, { detalle: { campo: 'direccion' } }), ctx)).toBe('editó la dirección');
    expect(textoEvento(cambio(1, { detalle: { campo: 'rut', despues: 'no debería verse' } }), ctx)).toBe('editó el RUT');
  });
  it('un dato que no es de contacto dice cómo quedó', () => {
    expect(textoEvento(cambio(1, { detalle: { campo: 'comuna', antes: 'Centro', despues: 'Costa' } }), ctx))
      .toBe('cambió la comuna de «Centro» a «Costa»');
    expect(textoEvento(cambio(1, { detalle: { campo: 'tarifa', despues: '150000' } }), ctx)).toBe('editó la tarifa: «150000»');
  });
  it('la respuesta del cliente y del creador', () => {
    expect(textoEvento(cambio(1, { accion: 'respuesta_cliente', origen: 'cliente', detalle: { decision: 'si' } }), ctx))
      .toBe('respondió Sí');
    expect(textoEvento(cambio(1, { accion: 'respuesta_cliente', detalle: { decision: 'duda' }, persona_id: 'p1' }),
      { ...ctx, tipo: 'propuesta' })).toBe('dejó una duda sobre @ana.prueba');
    expect(textoEvento(cambio(1, { accion: 'formulario', detalle: { acepta: false }, campana_id: 'c1' }), { ...ctx, tipo: 'persona' }))
      .toBe('no aceptó la invitación a «Verano»');
  });
  it('agregar y sacar creadores', () => {
    expect(textoEvento(cambio(1, { accion: 'agrego', detalle: {}, persona_id: 'p1', campana_id: 'c1' }), { ...ctx, tipo: 'campana' }))
      .toBe('sumó a @ana.prueba');
    expect(textoEvento(cambio(1, { accion: 'quito', detalle: {}, persona_id: 'p1', campana_id: 'c1' }), { ...ctx, tipo: 'persona' }))
      .toBe('lo sacó de «Verano»');
    expect(textoEvento(cambio(1, { accion: 'agrego', detalle: { n_agregados: 3, n_quitados: 1 } }), ctx))
      .toBe('sumó 3 creadores y sacó 1');
    expect(textoEvento(cambio(1, { accion: 'quito', detalle: { n_agregados: 0, n_quitados: 1 } }), ctx)).toBe('sacó 1 creador');
  });
  it('responsables, tareas, piezas, enlaces y el brief', () => {
    expect(textoEvento(cambio(1, { accion: 'responsable', detalle: { cambio: 'sumo', user_id: 'u-b' } }), ctx))
      .toBe('dejó a Beto como responsable');
    expect(textoEvento(cambio(1, { accion: 'responsable', detalle: { cambio: 'salio', user_id: 'u-b' } }), ctx))
      .toBe('sacó a Beto de responsables');
    expect(textoEvento(cambio(1, { accion: 'paso', detalle: { paso: 'Enviar brief', cambio: 'hecho' } }), ctx))
      .toBe('marcó hecha la tarea «Enviar brief»');
    expect(textoEvento(cambio(1, { accion: 'pieza', detalle: { cambio: 'registrada', red: 'INSTA', tipo: 'reel' } }), ctx))
      .toBe('registró una publicación (reel de Instagram)');
    expect(textoEvento(cambio(1, { accion: 'enlace', detalle: { cambio: 'revocado', tipo: 'lista' } }), ctx))
      .toBe('revocó el enlace de la lista para el cliente');
    expect(textoEvento(cambio(1, { accion: 'brief', detalle: {} }), ctx)).toBe('cambió el brief');
    expect(textoEvento(cambio(1, { accion: 'confirmacion', detalle: {} }), ctx)).toBe('confirmó la lista');
  });
  it('las piezas comprometidas de S87 (formato, red y fecha)', () => {
    const pz = (d) => cambio(1, { accion: 'pieza', detalle: { plan_id: 3, formato: 'reel', red: 'INSTA', ...d } });
    expect(textoEvento(pz({ cambio: 'comprometida', fecha: '2026-11-25' }), ctx)).toBe('comprometió una pieza (reel de Instagram) para el 25 nov');
    expect(textoEvento(pz({ cambio: 'fecha', antes: '2026-11-25', despues: '2026-12-02' }), ctx))
      .toBe('cambió la fecha de una pieza comprometida (reel de Instagram) al 2 dic');
    expect(textoEvento(pz({ cambio: 'publicada' }), ctx)).toBe('dejó publicada una pieza comprometida (reel de Instagram)');
    expect(textoEvento(pz({ cambio: 'pendiente' }), ctx)).toBe('dejó pendiente una pieza comprometida (reel de Instagram)');
  });
  it('S96: la aprobación de una pieza comprometida (estados y comentarios)', () => {
    const pz = (d) => cambio(1, { accion: 'pieza', detalle: { plan_id: 3, formato: 'Reel', red: 'INSTA', ...d } });
    expect(textoEvento(pz({ cambio: 'por_revisar' }), ctx)).toBe('mandó a revisión una pieza (Reel de Instagram)');
    expect(textoEvento(pz({ cambio: 'cambios' }), ctx)).toBe('pidió cambios en una pieza (Reel de Instagram)');
    expect(textoEvento(pz({ cambio: 'aprobada' }), ctx)).toBe('aprobó una pieza (Reel de Instagram)');
    expect(textoEvento(pz({ cambio: 'publicada', sin_aprobar: true }), ctx))
      .toBe('dejó publicada sin aprobación una pieza comprometida (Reel de Instagram)');
    expect(textoEvento(pz({ cambio: 'comentario', interno: true }), ctx)).toBe('comentó una pieza (Reel de Instagram), internamente');
    expect(textoEvento(pz({ cambio: 'comentario', interno: false, texto: 'Va el viernes' }), ctx))
      .toBe('comentó una pieza (Reel de Instagram), con el cliente: «Va el viernes»');
    // S97: lo que escribe el cliente en su revisión (quien lo dice es "El cliente")
    expect(textoEvento(pz({ cambio: 'comentario', interno: false, origen: 'cliente', texto: 'Más luz' }), ctx))
      .toBe('comentó una pieza (Reel de Instagram): «Más luz»');
    expect(textoEvento(cambio(1, { accion: 'enlace', detalle: { cambio: 'creado', tipo: 'revision' } }), ctx))
      .toBe('creó el enlace de la revisión para el cliente');
  });
  it('altas, archivar y etiquetas', () => {
    expect(textoEvento(cambio(1, { accion: 'alta', detalle: { nombre: 'Verano' }, campana_id: 'c1' }), { ...ctx, tipo: 'campana' }))
      .toBe('creó la campaña');
    expect(textoEvento(cambio(1, { accion: 'alta', detalle: { nombre: 'Marca ficticia' }, propuesta_id: 7 }), { ...ctx, tipo: 'propuesta' }))
      .toBe('creó la propuesta');
    expect(textoEvento(cambio(1, { accion: 'estado', detalle: { campo: 'archivada', antes: false, despues: true } }), ctx))
      .toBe('archivó la campaña');
    expect(textoEvento(cambio(1, { detalle: { campo: 'personalidad', puestas: ['Humor'], quitadas: [] } }), ctx))
      .toBe('puso la etiqueta «Humor»');
    expect(textoEvento(cambio(1, { detalle: { campo: 'personalidad', puestas: [], quitadas: ['A', 'B'] } }), ctx))
      .toBe('quitó las etiquetas «A» y «B»');
  });
  it('una acción que no conoce no se cae', () => {
    expect(textoEvento(cambio(1, { accion: 'otra', detalle: {} }), ctx)).toBe('hizo un cambio');
    expect(Object.keys(TEXTOS_EVENTO)).toContain('respuesta_cliente');
  });
});

describe('mencionesDe', () => {
  it('encuentra las menciones por nombre completo (la más larga primero) y parte el texto', () => {
    const r = mencionesDe('Ojo @Ana Prueba y @Beto, mañana.', EQUIPO);
    expect(r.ids).toEqual(['u-a', 'u-b']);
    expect(r.partes).toEqual([
      { texto: 'Ojo ' }, { texto: '@Ana Prueba', id: 'u-a' }, { texto: ' y ' }, { texto: '@Beto', id: 'u-b' }, { texto: ', mañana.' },
    ]);
  });
  it('no confunde un correo ni un nombre que sigue con letras', () => {
    expect(mencionesDe('escribe a hola@Beto ahora', EQUIPO).ids).toEqual([]);
    expect(mencionesDe('@Betoven', EQUIPO).ids).toEqual([]);
  });
  it('sin acentos ni mayúsculas, y sin repetir', () => {
    expect(mencionesDe('@beto y @BETO', EQUIPO).ids).toEqual(['u-b']);
  });
  it('sin menciones, una sola parte', () => {
    expect(mencionesDe('nada', EQUIPO)).toEqual({ ids: [], partes: [{ texto: 'nada' }] });
  });
});

describe('sugerirMencion y mencionEnCurso', () => {
  it('sugiere por el comienzo del nombre, después por lo que contiene', () => {
    expect(sugerirMencion('an', EQUIPO).map(m => m.user_id)).toEqual(['u-c', 'u-a']);
    expect(sugerirMencion('prueba', EQUIPO).map(m => m.user_id)).toEqual(['u-a']);
    expect(sugerirMencion('', EQUIPO)).toHaveLength(3);
  });
  it('sabe si el cursor está escribiendo una mención', () => {
    expect(mencionEnCurso('hola @be', 8)).toEqual({ inicio: 5, prefijo: 'be' });
    expect(mencionEnCurso('@', 1)).toEqual({ inicio: 0, prefijo: '' });
    expect(mencionEnCurso('hola@be', 7)).toBeNull();
    expect(mencionEnCurso('hola @be y', 10)).toBeNull();
  });
});

describe('cuandoTexto', () => {
  const ahora = new Date(2026, 10, 18, 20, 0);
  it('relativo si es de hoy, "ayer" con la hora, y la fecha corta si es más viejo', () => {
    expect(cuandoTexto(new Date(2026, 10, 18, 19, 59, 40).toISOString(), ahora)).toBe('recién');
    expect(cuandoTexto(new Date(2026, 10, 18, 19, 35).toISOString(), ahora)).toBe('hace 25 min');
    expect(cuandoTexto(new Date(2026, 10, 18, 18, 0).toISOString(), ahora)).toBe('hace 2 h');
    expect(cuandoTexto(new Date(2026, 10, 17, 18, 40).toISOString(), ahora)).toBe('ayer 18:40');
    expect(cuandoTexto(new Date(2026, 10, 12, 9, 0).toISOString(), ahora)).toBe('12 nov');
    expect(cuandoTexto(new Date(2025, 2, 3, 9, 0).toISOString(), ahora)).toBe('3 mar 2025');
  });
  it('el absoluto, para el title', () => {
    expect(cuandoAbsoluto(new Date(2026, 10, 17, 8, 5).toISOString())).toBe('17 nov 2026, 08:05');
  });
});

describe('notaAEvento y juntarEventos', () => {
  it('una fila de notas queda con la forma de la línea de tiempo', () => {
    const f = { id: 9, persona_id: 'p1', campana_id: null, propuesta_id: null, autor: 'u-a', texto: 'Hola', menciones: ['u-b'],
      editada_en: null, borrada_en: null, creado: hace(1) };
    expect(notaAEvento(f)).toMatchObject({ clase: 'nota', id: 9, actor: 'u-a', origen: 'equipo', accion: 'nota', texto: 'Hola',
      menciones: ['u-b'], persona_id: 'p1', recuperado: false });
  });
  it('junta sin repetir (lo nuevo manda) y ordena de lo más nuevo a lo más viejo', () => {
    const r = juntarEventos([nota(5), cambio(3)], [nota(5, { texto: 'editada' }), cambio(1), cambio(9)]);
    expect(r.map(e => `${e.clase}${e.id}`)).toEqual(['cambio1', 'cambio3', 'nota5', 'cambio9']);
    expect(r.find(e => e.clase === 'nota').texto).toBe('editada');
  });
});

describe('quienesVen', () => {
  const resp = [{ id: 1, campana_id: 'c1', user_id: 'u-b' }, { id: 2, propuesta_id: 7, user_id: 'u-c' }];
  it('un creador lo ve todo el equipo (menos yo)', () => {
    expect(quienesVen({ tipo: 'persona', recurso: null, responsables: resp, equipo: EQUIPO, yo: 'u-a' }).map(m => m.user_id))
      .toEqual(['u-c', 'u-b']);
  });
  it('una campaña del Radar: quien la creó y sus responsables', () => {
    const r = quienesVen({ tipo: 'campana', recurso: { id: 'c1', origen: 'radar', created_by: 'u-a' }, responsables: resp,
      equipo: EQUIPO, yo: 'u-c' });
    expect(r.map(m => m.user_id)).toEqual(['u-a', 'u-b']);
  });
  it('una campaña importada la ve todo el equipo', () => {
    expect(quienesVen({ tipo: 'campana', recurso: { id: 'c9', origen: 'lefty' }, responsables: resp, equipo: EQUIPO, yo: null })).toHaveLength(3);
  });
  it('una propuesta: su dueño y sus responsables', () => {
    expect(quienesVen({ tipo: 'propuesta', recurso: { id: 7, owner: 'u-b' }, responsables: resp, equipo: EQUIPO, yo: 'u-a' })
      .map(m => m.user_id)).toEqual(['u-c', 'u-b']);
  });
});

describe('cuentaHistorial e iniciales', () => {
  it('cuántas cosas hay (con "+" si quedan más)', () => {
    expect(cuentaHistorial(12, false)).toBe('12');
    expect(cuentaHistorial(50, true)).toBe('50+');
    expect(cuentaHistorial(0, false)).toBe('');
  });
  it('dos iniciales del nombre', () => {
    expect(iniciales('Ana Prueba')).toBe('AP');
    expect(iniciales('Beto')).toBe('BE');
    expect(iniciales('El cliente')).toBe('EC');
    expect(iniciales('')).toBe('?');
  });
});
