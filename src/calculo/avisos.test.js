// Los avisos breves de B (S44): la cola, los tiempos (se van solos a los 5 s, se pausan con el mouse encima),
// qué acción admite "Deshacer" y la frase de error de un bloque. Todo inventado.
import { describe, test, expect } from 'vitest';
import { crearColaAvisos, DURACION_AVISO, MAX_AVISOS, admiteDeshacer, ACCIONES_DESHACER, textoAviso,
  fraseError, horaCorta, reinsertar, selectorDeHuella } from './avisos.js';

describe('crearColaAvisos', () => {
  test('un aviso nuevo vence a los 5 s', () => {
    const c = crearColaAvisos();
    const a = c.agregar({ texto: 'Guardado' }, 1000);
    expect(DURACION_AVISO).toBe(5000);
    expect(a.vence).toBe(6000);
    expect(c.vencidos(5999)).toEqual([]);
    expect(c.vencidos(6000).map(x => x.id)).toEqual([a.id]);
    expect(c.lista()).toEqual([]);
  });
  test('cada aviso lleva un id distinto y la lista sale en orden de llegada', () => {
    const c = crearColaAvisos();
    const a = c.agregar({ texto: 'uno' }, 0), b = c.agregar({ texto: 'dos' }, 10);
    expect(a.id).not.toBe(b.id);
    expect(c.lista().map(x => x.texto)).toEqual(['uno', 'dos']);
  });
  test(`con más de ${MAX_AVISOS} se va el más viejo`, () => {
    const c = crearColaAvisos();
    for (let i = 0; i < MAX_AVISOS + 1; i++) c.agregar({ texto: 't' + i }, i);
    expect(c.lista().map(x => x.texto)).toEqual(Array.from({ length: MAX_AVISOS }, (_, i) => 't' + (i + 1)));
  });
  test('en pausa no vence, y al reanudar le queda lo que le faltaba', () => {
    const c = crearColaAvisos();
    c.agregar({ texto: 'Guardado' }, 0);           // vence a los 5000
    c.pausar(2000);                                 // le faltaban 3000
    expect(c.vencidos(9000)).toEqual([]);
    c.reanudar(10000);
    expect(c.lista()[0].vence).toBe(13000);
    expect(c.vencidos(12999)).toEqual([]);
    expect(c.vencidos(13000)).toHaveLength(1);
  });
  test('lo que llega en pausa queda en pausa con sus 5 s completos', () => {
    const c = crearColaAvisos();
    c.pausar(0);
    c.agregar({ texto: 'Guardado' }, 100);
    expect(c.vencidos(60000)).toEqual([]);
    c.reanudar(1000);
    expect(c.lista()[0].vence).toBe(6000);
  });
  test('pausar dos veces o reanudar sin pausa no cambia los tiempos', () => {
    const c = crearColaAvisos();
    c.agregar({ texto: 'x' }, 0);
    c.reanudar(1000);
    expect(c.lista()[0].vence).toBe(5000);
    c.pausar(1000); c.pausar(4000);
    c.reanudar(4000);
    expect(c.lista()[0].vence).toBe(8000);
  });
  test('proximo dice cuánto falta para el siguiente vencimiento (null si no hay o está en pausa)', () => {
    const c = crearColaAvisos();
    expect(c.proximo(0)).toBeNull();
    c.agregar({ texto: 'a' }, 0); c.agregar({ texto: 'b' }, 1000);
    expect(c.proximo(500)).toBe(4500);
    expect(c.proximo(9000)).toBe(0);
    c.pausar(500);
    expect(c.proximo(500)).toBeNull();
  });
  test('quitar saca uno por id', () => {
    const c = crearColaAvisos();
    const a = c.agregar({ texto: 'a' }, 0); c.agregar({ texto: 'b' }, 0);
    expect(c.quitar(a.id)?.texto).toBe('a');
    expect(c.quitar(a.id)).toBeNull();
    expect(c.lista().map(x => x.texto)).toEqual(['b']);
  });
  test('la duración se puede cambiar (los E2E no esperan 5 s)', () => {
    const c = crearColaAvisos({ duracion: 100 });
    expect(c.agregar({ texto: 'a' }, 0).vence).toBe(100);
  });
  test('un aviso puede durar otra cosa (los de cambios en vivo, 8 s)', () => {
    const c = crearColaAvisos();
    expect(c.agregar({ texto: 'a', duracion: 8000 }, 0).vence).toBe(8000);
  });
  test('uno fijo no vence solo (espera "Actualizar" o la ✕) y no cuenta para el próximo vencimiento', () => {
    const c = crearColaAvisos();
    c.agregar({ texto: 'fijo', fijo: true }, 0);
    expect(c.vencidos(1e9)).toEqual([]);
    expect(c.proximo(0)).toBeNull();
    c.pausar(10); c.reanudar(20);
    expect(c.vencidos(1e9)).toEqual([]);
    c.agregar({ texto: 'b' }, 0);
    expect(c.proximo(0)).toBe(5000);
  });
  test('con de más se va el más viejo que no es fijo', () => {
    const c = crearColaAvisos();
    c.agregar({ texto: 'fijo', fijo: true }, 0);
    for (let i = 0; i < MAX_AVISOS; i++) c.agregar({ texto: 't' + i }, i);
    expect(c.lista().map(x => x.texto)[0]).toBe('fijo');
    expect(c.lista()).toHaveLength(MAX_AVISOS);
  });
  test('quitarClave saca los de una clave (el aviso en vivo se reemplaza, no se apila)', () => {
    const c = crearColaAvisos();
    c.agregar({ texto: 'a', clave: 'vivo' }, 0); c.agregar({ texto: 'b' }, 0); c.agregar({ texto: 'c', clave: 'vivo' }, 0);
    expect(c.quitarClave('vivo').map(x => x.texto)).toEqual(['a', 'c']);
    expect(c.lista().map(x => x.texto)).toEqual(['b']);
  });
  test('una acción propia ("Actualizar") viaja con el aviso', () => {
    const c = crearColaAvisos(), hacer = () => {};
    expect(c.agregar({ texto: 'a', accion: { texto: 'Actualizar', hacer } }, 0).accion).toEqual({ texto: 'Actualizar', hacer });
    expect(c.agregar({ texto: 'b' }, 0).accion).toBeNull();
  });
  test('el deshacer viaja con el aviso', () => {
    const c = crearColaAvisos(), f = () => {};
    expect(c.agregar({ texto: 'a', deshacer: f }, 0).deshacer).toBe(f);
    expect(c.agregar({ texto: 'b' }, 0).deshacer).toBeNull();
  });
});

describe('admiteDeshacer', () => {
  test('lo que se revierte limpio con la misma función de guardado', () => {
    for (const a of ['sacar-de-campana', 'sacar-de-propuesta', 'borrar-filtro', 'estado-creador', 'quitar-personalidad',
      'archivar-campana', 'desarchivar-campana', 'quitar-de-campana'])
      expect(admiteDeshacer(a)).toBe(true);
  });
  test('2026-11-17: también lo del día a día que se sumó al historial de "Deshacer"', () => {
    for (const a of ['poner-personalidad', 'editar-creador', 'borrar-ediciones', 'tarea-hecha', 'guardar-filtro',
      'renombrar-filtro', 'agregar-a-propuesta', 'agregar-responsable', 'quitar-responsable', 'cambiar-rol',
      'registrar-piezas', 'editar-cifra', 'borrar-pieza'])
      expect(admiteDeshacer(a)).toBe(true);
    // 2026-11-18: cerrar y reabrir una campaña armada en el Radar
    for (const a of ['cerrar-campana', 'reabrir-campana']) expect(admiteDeshacer(a)).toBe(true);
    // S83: las acciones en lote de Creadores y Scouting
    for (const a of ['lote-a-propuesta', 'lote-a-campana', 'lote-poner-etiqueta', 'lote-quitar-etiqueta',
      'lote-quitar-de-propuesta', 'lote-sumar-a-propuesta'])
      expect(admiteDeshacer(a)).toBe(true);
    // S87: las piezas comprometidas (armar es un solo Deshacer para todas)
    for (const a of ['armar-plan', 'fecha-plan', 'agregar-pieza-plan', 'quitar-pieza-plan', 'mover-fechas-plan']) expect(admiteDeshacer(a)).toBe(true);
    // S86: las notas del Historial (escribirla se deshace borrándola; borrarla, con volverNota: el borrado es suave)
    for (const a of ['escribir-nota', 'editar-nota', 'borrar-nota']) expect(admiteDeshacer(a)).toBe(true);
    expect(textoAviso('escribir-nota')).toBe('Nota guardada');
    expect(textoAviso('editar-nota')).toBe('Nota editada');
    expect(textoAviso('borrar-nota')).toBe('Nota borrada');
    // S84: el lote de la vista de la campaña y el responsable de cada creador
    for (const a of ['lote-estado-creadores', 'lote-asignar-creadores', 'lote-quitar-de-campana', 'asignar-creador'])
      expect(admiteDeshacer(a)).toBe(true);
    // S88: "¿Qué sigue?" de Mi día crea el próximo paso, y Deshacer lo borra
    expect(admiteDeshacer('proximo-paso')).toBe(true);
    expect(textoAviso('proximo-paso', 'Mandar el brief')).toBe('Paso agregado: Mandar el brief');
    // S89: los recordatorios (crear se deshace borrándolo; posponer y hecho vuelven a lo de antes)
    for (const a of ['crear-recordatorio', 'posponer-recordatorio', 'recordatorio-hecho']) expect(admiteDeshacer(a)).toBe(true);
    expect(textoAviso('crear-recordatorio', 'mañana 9:00')).toBe('Recordatorio creado: mañana 9:00');
    expect(textoAviso('posponer-recordatorio', 'mañana 9:00')).toBe('Recordatorio pospuesto: mañana 9:00');
    expect(textoAviso('recordatorio-hecho')).toBe('Recordatorio hecho');
    // S91: la estrella (agregar se deshace quitándolo; quitar, volviéndolo a poner en su lugar)
    for (const a of ['agregar-favorito', 'quitar-favorito']) expect(admiteDeshacer(a)).toBe(true);
    expect(textoAviso('agregar-favorito', '@sint_1')).toBe('Agregado a favoritos: @sint_1');
    expect(textoAviso('quitar-favorito', '@sint_1')).toBe('Quitado de favoritos: @sint_1');
    // S92: la bandeja (marcar todo como leído vuelve a dejarlos sin leer; archivar, lo devuelve)
    for (const a of ['leer-avisos', 'archivar-aviso']) expect(admiteDeshacer(a)).toBe(true);
    expect(textoAviso('leer-avisos')).toBe('Avisos marcados como leídos');
    expect(textoAviso('archivar-aviso')).toBe('Aviso archivado');
    // S94: "Revisar publicaciones" (una sola entrada)
    expect(admiteDeshacer('revisar-publicaciones')).toBe(true);
    // S102: los ajustes de la captura automática (un interruptor, el actor o los topes: una sola entrada) y el tope
    // propio de una campaña
    for (const a of ['ajustes-captura', 'tope-captura-campana']) expect(admiteDeshacer(a)).toBe(true);
    expect(textoAviso('ajustes-captura', 'topes')).toBe('Captura automática: topes');
    expect(textoAviso('tope-captura-campana', 'US$3')).toBe('Tope de captura de la campaña: US$3');
    // S96: la aprobación de una pieza (cada cambio de estado, el borrador y un comentario suelto)
    for (const a of ['pieza-a-revision', 'pieza-cambios', 'pieza-aprobada', 'pieza-reabierta', 'borrador-pieza', 'comentar-pieza'])
      expect(admiteDeshacer(a)).toBe(true);
    expect(textoAviso('pieza-a-revision', 'Reel de @sint_1')).toBe('Enviada a revisión: Reel de @sint_1');
    expect(textoAviso('pieza-cambios')).toBe('Cambios pedidos');
    expect(textoAviso('pieza-aprobada')).toBe('Pieza aprobada');
    expect(textoAviso('pieza-reabierta')).toBe('Pieza reabierta');
    expect(textoAviso('borrador-pieza')).toBe('Borrador guardado');
    expect(textoAviso('comentar-pieza')).toBe('Comentario guardado');
    // S103 (C4): cambiar el link de una pieza aprobada la vuelve a Por revisar; Deshacer devuelve el link y el estado
    expect(admiteDeshacer('borrador-a-revision')).toBe(true);
    expect(textoAviso('borrador-a-revision', 'Reel de @sint_1')).toBe('Link nuevo, vuelve a Por revisar: Reel de @sint_1');
    expect(ACCIONES_DESHACER.size).toBe(60);
  });
  test('crear o editar una campaña, agregar a una campaña, importar o una acción desconocida no se deshacen', () => {
    // 2026-11-17: desmarcar una tarea hecha tampoco: volver a marcarla la firmaría otra persona a otra hora
    for (const a of ['crear-campana', 'editar-campana', 'importar', 'agregar-a-campana', 'importar-cifras', 'revocar-enlace',
      'desmarcar-tarea', '', undefined])
      expect(admiteDeshacer(/** @type {any} */ (a))).toBe(false);
  });
});

describe('textoAviso', () => {
  test('la frase de cada acción', () => {
    expect(textoAviso('guardar-filtro')).toBe('Filtro guardado');
    expect(textoAviso('estado-creador')).toBe('Estado cambiado');
    expect(textoAviso('quitar-de-campana', 'ana')).toBe('Quitado de la campaña: ana');
    expect(textoAviso('agregar-a-campana')).toBe('Agregado a la campaña');
    expect(textoAviso('borrar-filtro', 'Mis nanos')).toBe('Filtro borrado: Mis nanos');
    expect(textoAviso('desconocida')).toBe('Guardado');
    // S68: editar y archivar una campaña
    expect(textoAviso('editar-campana', 'Verano')).toBe('Campaña guardada: Verano');
    expect(textoAviso('archivar-campana', 'Verano')).toBe('Campaña archivada: Verano');
    expect(textoAviso('desarchivar-campana', 'Verano')).toBe('Campaña de vuelta: Verano');
    expect(textoAviso('cerrar-campana', 'Verano')).toBe('Campaña cerrada: Verano');
    expect(textoAviso('reabrir-campana', 'Verano')).toBe('Campaña reabierta: Verano');
  });
});

describe('fraseError', () => {
  test('qué falló y la última vez que se leyó bien', () => {
    expect(fraseError('las campañas', '10:42')).toBe('No se pudieron cargar las campañas. Última vez bien: 10:42.');
  });
  test('sin una lectura buena antes, solo qué falló', () => {
    expect(fraseError('los errores de la app', null)).toBe('No se pudieron cargar los errores de la app.');
  });
  // Auditoría de fiabilidad (2026-11-18): el error de una vista que carga aparte decía "No se pudieron cargar esta
  // pantalla". El verbo concuerda con lo que falló: singular o plural según el determinante.
  test('en singular cuando lo que falló es una sola cosa', () => {
    expect(fraseError('esta pantalla', null)).toBe('No se pudo cargar esta pantalla.');
    expect(fraseError('el equipo', '09:05')).toBe('No se pudo cargar el equipo. Última vez bien: 09:05.');
    expect(fraseError('la actividad del equipo', null)).toBe('No se pudo cargar la actividad del equipo.');
    expect(fraseError('la respuesta', null)).toBe('No se pudo cargar la respuesta.');
  });
  test('en plural cuando son varias, aunque después venga un singular', () => {
    expect(fraseError('tus filtros', null)).toBe('No se pudieron cargar tus filtros.');
    expect(fraseError('las tareas a mano', null)).toBe('No se pudieron cargar las tareas a mano.');
  });
});

describe('horaCorta', () => {
  test('HH:MM de una fecha', () => {
    expect(horaCorta(new Date(2026, 10, 3, 9, 5))).toBe('09:05');
    expect(horaCorta(null)).toBeNull();
  });
});

describe('reinsertar', () => {
  test('vuelve a poner un id en su lugar de antes', () => {
    expect(reinsertar(['a', 'c'], 'b', 1)).toEqual(['a', 'b', 'c']);
  });
  test('si la lista se achicó, va al final; si ya está, no se repite', () => {
    expect(reinsertar(['a'], 'z', 5)).toEqual(['a', 'z']);
    expect(reinsertar(['a', 'b'], 'b', 0)).toEqual(['a', 'b']);
  });
});

describe('selectorDeHuella (bug #24: a qué volver con el foco después de "Deshacer")', () => {
  test('con id, el id', () => {
    expect(selectorDeHuella({ etiqueta: 'BUTTON', id: 'cvArchivar', datos: { accion: 'cv-archivar' } })).toBe('button[id="cvArchivar"]');
  });
  test('sin id, la etiqueta con todos sus data-* (el elemento que se repinta igual)', () => {
    expect(selectorDeHuella({ etiqueta: 'SELECT', id: '', datos: { estado: 'p1' } })).toBe('select[data-estado="p1"]');
    expect(selectorDeHuella({ etiqueta: 'button', datos: { accion: 'personalidad', pers: 'p1', v: 'Serio' } }))
      .toBe('button[data-accion="personalidad"][data-pers="p1"][data-v="Serio"]');
  });
  test('los data-* en camelCase vuelven a su nombre con guiones', () => {
    expect(selectorDeHuella({ etiqueta: 'input', datos: { pzId: '7', campo: 'likes' } })).toBe('input[data-pz-id="7"][data-campo="likes"]');
  });
  test('escapa comillas y barras invertidas de los valores', () => {
    expect(selectorDeHuella({ etiqueta: 'button', datos: { v: 'Dice "hola" \\ ya' } })).toBe('button[data-v="Dice \\"hola\\" \\\\ ya"]');
  });
  test('sin id ni data-* no hay cómo reconocerlo: null', () => {
    expect(selectorDeHuella({ etiqueta: 'button', datos: {} })).toBeNull();
    expect(selectorDeHuella(null)).toBeNull();
  });
});
