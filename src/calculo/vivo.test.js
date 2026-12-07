import { describe, it, expect } from 'vitest';
import { TABLAS_VIVO, CLAVES_VIVO, normalizarCambio, autorDe, claveDe, esAjeno, aplicarCambio, campanaDe,
  propuestaDe, pisaEdicion, nombreDeMiembro, textoAviso, resumirAvisos, columnasDeSelect, quienCambio, fundirFilas,
  traeAlgoNuevo, mismasFilas, TABLAS_DE_VISTA, vistaAfectada, personasDeCambios } from './vivo.js';

// Todo sintético: ids y nombres inventados, sin datos de creadores.
const YO = 'u-yo', OTRO = 'u-otro';

describe('TABLAS_VIVO y CLAVES_VIVO', () => {
  it('escucha las cuatro tablas del trabajo compartido, con su clave', () => {
    expect(TABLAS_VIVO).toEqual(['campanas', 'campana_creadores', 'campana_pasos', 'propuestas', 'responsables', 'piezas_plan']);
    expect(CLAVES_VIVO.campana_creadores).toEqual(['campana_id', 'persona_id']);
    TABLAS_VIVO.forEach(t => expect(CLAVES_VIVO[t].length).toBeGreaterThan(0));
  });
});

describe('normalizarCambio', () => {
  it('toma el payload de Realtime y deja tabla, tipo, nueva y vieja', () => {
    expect(normalizarCambio({ table: 'campanas', eventType: 'UPDATE', new: { id: 'c1' }, old: { id: 'c1' } }))
      .toEqual({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1' }, vieja: { id: 'c1' } });
  });
  it('un DELETE no trae fila nueva', () => {
    expect(normalizarCambio({ table: 'propuestas', eventType: 'DELETE', new: {}, old: { id: 7 } }).nueva).toBeNull();
  });
  it('descarta lo que no es de las tablas escuchadas o viene mal formado', () => {
    expect(normalizarCambio({ table: 'contactos', eventType: 'UPDATE', new: { persona_id: 'p' } })).toBeNull();
    expect(normalizarCambio({ table: 'campanas', eventType: 'TRUNCATE', new: {} })).toBeNull();
    expect(normalizarCambio(null)).toBeNull();
    expect(normalizarCambio({ table: 'campanas', eventType: 'INSERT', new: {} })).toBeNull();
  });
});

describe('autorDe y claveDe', () => {
  it('el autor es updated_by, si no created_by, si no owner', () => {
    expect(autorDe({ updated_by: 'a', created_by: 'b', owner: 'c' })).toBe('a');
    expect(autorDe({ created_by: 'b', owner: 'c' })).toBe('b');
    expect(autorDe({ owner: 'c' })).toBe('c');
    expect(autorDe({})).toBeNull();
    expect(autorDe(null)).toBeNull();
  });
  it('S62: en un UPDATE el autor es solo updated_by (sin él no se sabe quién fue, no es el dueño)', () => {
    // confirmar_lista (el cliente, sin sesión) cambia la propuesta con updated_by null: no la cambió su dueño.
    expect(autorDe({ owner: 'c', updated_by: null }, 'UPDATE')).toBeNull();
    expect(autorDe({ created_by: 'b', updated_by: null }, 'UPDATE')).toBeNull();
    expect(autorDe({ updated_by: 'a', owner: 'c' }, 'UPDATE')).toBe('a');
    expect(autorDe({ owner: 'c' }, 'INSERT')).toBe('c');
  });
  it('la clave junta las columnas de la clave primaria', () => {
    expect(claveDe('campanas', { id: 'c1' })).toBe('c1');
    expect(claveDe('campana_creadores', { campana_id: 'c1', persona_id: 'p1' })).toBe('c1|p1');
    expect(claveDe('propuestas', { id: 4 })).toBe('4');
  });
});

describe('esAjeno', () => {
  const filas = [{ id: 'c1', updated_by: YO }];
  it('un INSERT o UPDATE de otra persona es ajeno; uno propio no (ya se ve)', () => {
    expect(esAjeno({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1', updated_by: OTRO }, vieja: null }, YO, filas)).toBe(true);
    expect(esAjeno({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1', updated_by: YO }, vieja: null }, YO, filas)).toBe(false);
    expect(esAjeno({ tabla: 'propuestas', tipo: 'INSERT', nueva: { id: 2, owner: YO, updated_by: YO }, vieja: null }, YO, [])).toBe(false);
  });
  it('sin autor (lo escribió el importador) cuenta como ajeno', () => {
    expect(esAjeno({ tabla: 'campanas', tipo: 'INSERT', nueva: { id: 'c9' }, vieja: null }, YO, filas)).toBe(true);
  });
  it('un DELETE es ajeno si la fila sigue en memoria (el propio ya la sacó)', () => {
    expect(esAjeno({ tabla: 'campanas', tipo: 'DELETE', nueva: null, vieja: { id: 'c1' } }, YO, filas)).toBe(true);
    expect(esAjeno({ tabla: 'campanas', tipo: 'DELETE', nueva: null, vieja: { id: 'c2' } }, YO, filas)).toBe(false);
  });
  it('sin saber quién está conectado, todo es ajeno', () => {
    expect(esAjeno({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1', updated_by: YO }, vieja: null }, '', filas)).toBe(true);
  });
  it('S62: un UPDATE sin updated_by sobre algo propio es ajeno (lo cambió el cliente o alguien sin sesión)', () => {
    expect(esAjeno({ tabla: 'propuestas', tipo: 'UPDATE', nueva: { id: 2, owner: YO, updated_by: null }, vieja: null }, YO, [])).toBe(true);
    expect(esAjeno({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1', created_by: YO, updated_by: null }, vieja: null }, YO, [])).toBe(true);
  });
});

describe('traeAlgoNuevo (bug #8: lo propio desde otra pestaña u otro aparato)', () => {
  const camp = (version, o = {}) => ({ id: 'c1', nombre: 'Uno', version, updated_by: YO, ...o });
  const cambio = (tabla, nueva, tipo = 'UPDATE') => ({ tabla, tipo, nueva, vieja: null });
  it('una versión más nueva que la de memoria es nueva; la misma (el eco de este guardado) o una vieja, no', () => {
    expect(traeAlgoNuevo(cambio('campanas', camp(2, { nombre: 'Uno bis' })), [camp(1)])).toBe(true);
    expect(traeAlgoNuevo(cambio('campanas', camp(2)), [camp(2)])).toBe(false);
    expect(traeAlgoNuevo(cambio('campanas', camp(1)), [camp(2)])).toBe(false);
  });
  it('una fila que memoria no tiene es nueva (se creó en la otra pestaña)', () => {
    expect(traeAlgoNuevo(cambio('propuestas', { id: 9, version: 1, owner: YO }, 'INSERT'), [])).toBe(true);
  });
  it('sin versión (campana_creadores), compara las columnas de la carga: sin cambios no es nueva', () => {
    const cc = { campana_id: 'c1', persona_id: 'p1', piezas: 1, extra: { estado: 'acepto', b: 1 } };
    const cols = ['campana_id', 'persona_id', 'piezas', 'extra'];
    expect(traeAlgoNuevo(cambio('campana_creadores', { ...cc, extra: { b: 1, estado: 'acepto' }, updated_by: YO }), [cc], cols)).toBe(false);
    expect(traeAlgoNuevo(cambio('campana_creadores', { ...cc, extra: { estado: 'publico', b: 1 }, updated_by: YO }), [cc], cols)).toBe(true);
  });
  it('un DELETE no (lo propio borrado ya salió de memoria; lo ajeno lo decide esAjeno)', () => {
    expect(traeAlgoNuevo({ tabla: 'campanas', tipo: 'DELETE', nueva: null, vieja: { id: 'c1' } }, [camp(1)])).toBe(false);
  });
});

describe('aplicarCambio', () => {
  const lista = [{ id: 'c1', nombre: 'Uno' }, { id: 'c2', nombre: 'Dos' }];
  it('un UPDATE reemplaza la fila en su lugar, sin cambiar la lista que recibe', () => {
    const out = aplicarCambio(lista, { tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c2', nombre: 'Dos bis' }, vieja: null });
    expect(out).toEqual([{ id: 'c1', nombre: 'Uno' }, { id: 'c2', nombre: 'Dos bis' }]);
    expect(lista[1].nombre).toBe('Dos');
  });
  it('un INSERT agrega al final; si ya estaba, la reemplaza (no duplica)', () => {
    expect(aplicarCambio(lista, { tabla: 'campanas', tipo: 'INSERT', nueva: { id: 'c3' }, vieja: null }).map(f => f.id))
      .toEqual(['c1', 'c2', 'c3']);
    expect(aplicarCambio(lista, { tabla: 'campanas', tipo: 'INSERT', nueva: { id: 'c1', nombre: 'X' }, vieja: null }))
      .toHaveLength(2);
  });
  it('un UPDATE de una fila que no estaba la agrega', () => {
    expect(aplicarCambio([], { tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c5' }, vieja: null })).toEqual([{ id: 'c5' }]);
  });
  it('un DELETE la saca por su clave (con clave compuesta también)', () => {
    expect(aplicarCambio(lista, { tabla: 'campanas', tipo: 'DELETE', nueva: null, vieja: { id: 'c1' } }).map(f => f.id)).toEqual(['c2']);
    const cc = [{ campana_id: 'c1', persona_id: 'p1' }, { campana_id: 'c1', persona_id: 'p2' }];
    expect(aplicarCambio(cc, { tabla: 'campana_creadores', tipo: 'DELETE', nueva: null, vieja: { campana_id: 'c1', persona_id: 'p2' } }))
      .toEqual([{ campana_id: 'c1', persona_id: 'p1' }]);
  });
  it('con columnas, deja solo las que lee la carga', () => {
    expect(aplicarCambio([], { tabla: 'campanas', tipo: 'INSERT', nueva: { id: 'c1', nombre: 'N', created_at: 'x' }, vieja: null },
      ['id', 'nombre'])).toEqual([{ id: 'c1', nombre: 'N' }]);
  });
  it('acepta una lista que no existe', () => {
    expect(aplicarCambio(undefined, { tabla: 'propuestas', tipo: 'INSERT', nueva: { id: 1 }, vieja: null })).toEqual([{ id: 1 }]);
  });
  it('bug #17: con noRetroceder no pisa una fila con una versión más nueva (la carga la leyó después)', () => {
    const c = { tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1', version: 2 }, vieja: null };
    expect(aplicarCambio([{ id: 'c1', version: 3 }], c, undefined, { noRetroceder: true })).toEqual([{ id: 'c1', version: 3 }]);
    expect(aplicarCambio([{ id: 'c1', version: 1 }], c, undefined, { noRetroceder: true })).toEqual([{ id: 'c1', version: 2 }]);
    expect(aplicarCambio([{ id: 'c1', version: 3 }], c)).toEqual([{ id: 'c1', version: 2 }]);
  });
});

describe('mismasFilas (bug #17: la relectura al suscribirse solo rearma si trae algo)', () => {
  it('compara el contenido, sin importar el orden de las llaves de un objeto', () => {
    expect(mismasFilas([{ id: 1, extra: { a: 1, b: 2 } }], [{ extra: { b: 2, a: 1 }, id: 1 }])).toBe(true);
    expect(mismasFilas([{ id: 1, extra: { a: 1 } }], [{ id: 1, extra: { a: 2 } }])).toBe(false);
    expect(mismasFilas([{ id: 1 }], [{ id: 1 }, { id: 2 }])).toBe(false);
    expect(mismasFilas(undefined, [])).toBe(false);
  });
});

describe('campanaDe y propuestaDe', () => {
  it('dice de qué campaña es el cambio', () => {
    expect(campanaDe({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1' }, vieja: null })).toBe('c1');
    expect(campanaDe({ tabla: 'campana_creadores', tipo: 'UPDATE', nueva: { campana_id: 'c2', persona_id: 'p' }, vieja: null })).toBe('c2');
    expect(campanaDe({ tabla: 'campana_pasos', tipo: 'DELETE', nueva: null, vieja: { id: 9 } })).toBeNull();
    expect(campanaDe({ tabla: 'propuestas', tipo: 'UPDATE', nueva: { id: 1 }, vieja: null })).toBeNull();
  });
  it('dice de qué propuesta es el cambio', () => {
    expect(propuestaDe({ tabla: 'propuestas', tipo: 'UPDATE', nueva: { id: 4 }, vieja: null })).toBe(4);
    expect(propuestaDe({ tabla: 'propuestas', tipo: 'DELETE', nueva: null, vieja: { id: 5 } })).toBe(5);
    expect(propuestaDe({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1' }, vieja: null })).toBeNull();
  });
});

describe('pisaEdicion', () => {
  const cambioProp = { tabla: 'propuestas', tipo: 'UPDATE', nueva: { id: 4 }, vieja: null };
  const cambioCamp = { tabla: 'campana_creadores', tipo: 'UPDATE', nueva: { campana_id: 'c1', persona_id: 'p' }, vieja: null };
  it('pisa si toca la propuesta o la campaña que se está editando', () => {
    expect(pisaEdicion(cambioProp, { propuesta: 4, campana: null })).toBe(true);
    expect(pisaEdicion(cambioCamp, { propuesta: null, campana: 'c1' })).toBe(true);
  });
  it('no pisa si es otra o no se edita nada', () => {
    expect(pisaEdicion(cambioProp, { propuesta: 5, campana: null })).toBe(false);
    expect(pisaEdicion(cambioCamp, { propuesta: null, campana: 'c2' })).toBe(false);
    expect(pisaEdicion(cambioProp, { propuesta: null, campana: null })).toBe(false);
  });
});

describe('nombreDeMiembro', () => {
  const miembros = [{ user_id: OTRO, nombre: 'Ana' }, { user_id: 'u-3', nombre: '  ' }];
  it('el nombre de miembros; si no se ve (RLS) o no tiene, "Alguien del equipo"', () => {
    expect(nombreDeMiembro(miembros, OTRO)).toBe('Ana');
    expect(nombreDeMiembro(miembros, 'u-3')).toBe('Alguien del equipo');
    expect(nombreDeMiembro(miembros, 'u-x')).toBe('Alguien del equipo');
    expect(nombreDeMiembro(miembros, null)).toBe('Alguien del equipo');
  });
});

describe('quienCambio', () => {
  const miembros = [{ user_id: OTRO, nombre: 'Ana' }];
  it('con autor, su nombre (o "Alguien del equipo" si no se ve)', () => {
    expect(quienCambio({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1', updated_by: OTRO }, vieja: null }, miembros)).toBe('Ana');
    expect(quienCambio({ tabla: 'propuestas', tipo: 'INSERT', nueva: { id: 2, owner: 'u-x' }, vieja: null }, miembros)).toBe('Alguien del equipo');
  });
  it('S62: un UPDATE sin updated_by no se atribuye al dueño: "El cliente" en propuestas, "Alguien" en lo demás', () => {
    expect(quienCambio({ tabla: 'propuestas', tipo: 'UPDATE', nueva: { id: 2, owner: OTRO, updated_by: null }, vieja: null }, miembros)).toBe('El cliente');
    expect(quienCambio({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1', created_by: OTRO, updated_by: null }, vieja: null }, miembros)).toBe('Alguien');
  });
});

describe('S97: lo que decide el cliente en su revisión', () => {
  const nombres = { campana: id => ({ c1: 'Verano' })[id] || null, propuesta: () => null };
  const del = estado => ({ tabla: 'piezas_plan', tipo: /** @type {const} */ ('UPDATE'),
    nueva: { id: 3, campana_id: 'c1', estado, updated_by: null, revisado_por: null }, vieja: null });
  it('una pieza aprobada o con cambios pedidos sin nadie del equipo la cambió el cliente', () => {
    expect(quienCambio(del('aprobada'), [])).toBe('El cliente');
    expect(quienCambio(del('cambios'), [])).toBe('El cliente');
    expect(quienCambio({ ...del('publicada') }, [])).toBe('Alguien');
  });
  it('y el aviso dice qué decidió', () => {
    expect(textoAviso(del('aprobada'), 'El cliente', nombres)).toBe('El cliente aprobó una pieza de la campaña «Verano»');
    expect(textoAviso(del('cambios'), 'El cliente', nombres)).toBe('El cliente pidió cambios en una pieza de la campaña «Verano»');
  });
});

describe('textoAviso', () => {
  const nombres = { campana: id => ({ c1: 'Verano' })[id] || null, propuesta: id => ({ 4: 'Cliente · Otoño' })[id] || null };
  it('quién y qué campaña, sin datos de creadores', () => {
    expect(textoAviso({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1' }, vieja: null }, 'Ana', nombres))
      .toBe('Ana cambió la campaña «Verano»');
    expect(textoAviso({ tabla: 'campanas', tipo: 'INSERT', nueva: { id: 'c1', nombre: 'Verano' }, vieja: null }, 'Ana', nombres))
      .toBe('Ana creó la campaña «Verano»');
    const t = textoAviso({ tabla: 'campana_creadores', tipo: 'UPDATE', nueva: { campana_id: 'c1', persona_id: 'p-secreta' }, vieja: null }, 'Ana', nombres);
    expect(t).toBe('Ana cambió los creadores de la campaña «Verano»');
    expect(t).not.toContain('p-secreta');
    expect(textoAviso({ tabla: 'campana_pasos', tipo: 'UPDATE', nueva: { id: 3, campana_id: 'c1' }, vieja: null }, 'Ana', nombres))
      .toBe('Ana cambió las tareas de la campaña «Verano»');
  });
  it('si el cambio trae el nombre nuevo (se renombró), dice ese', () => {
    expect(textoAviso({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1', nombre: 'Verano 2' }, vieja: null }, 'Ana', nombres))
      .toBe('Ana cambió la campaña «Verano 2»');
    expect(textoAviso({ tabla: 'propuestas', tipo: 'UPDATE', nueva: { id: 4, nombre: 'Otra' }, vieja: null }, 'Ana', nombres))
      .toBe('Ana cambió la propuesta «Otra»');
  });
  it('propuestas, y lo borrado sin autor', () => {
    expect(textoAviso({ tabla: 'propuestas', tipo: 'UPDATE', nueva: { id: 4 }, vieja: null }, 'Ana', nombres))
      .toBe('Ana cambió la propuesta «Cliente · Otoño»');
    expect(textoAviso({ tabla: 'propuestas', tipo: 'DELETE', nueva: null, vieja: { id: 4 } }, 'Ana', nombres))
      .toBe('Se borró la propuesta «Cliente · Otoño»');
  });
  it('sin el nombre de la campaña, no inventa uno', () => {
    expect(textoAviso({ tabla: 'campana_pasos', tipo: 'DELETE', nueva: null, vieja: { id: 3 } }, 'Ana', nombres))
      .toBe('Se borraron tareas de una campaña');
    expect(textoAviso({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'zz' }, vieja: null }, 'Ana', nombres))
      .toBe('Ana cambió una campaña');
  });
});

describe('resumirAvisos', () => {
  it('uno, varios iguales o varios distintos', () => {
    expect(resumirAvisos([])).toBe('');
    expect(resumirAvisos(['A'])).toBe('A');
    expect(resumirAvisos(['A', 'A'])).toBe('A');
    expect(resumirAvisos(['A', 'B'])).toBe('A y 1 cambio más');
    expect(resumirAvisos(['A', 'B', 'C'])).toBe('A y 2 cambios más');
  });
});

describe('columnasDeSelect', () => {
  it('lee la lista de columnas de un select de la carga', () => {
    expect(columnasDeSelect('id, nombre,  tipo')).toEqual(['id', 'nombre', 'tipo']);
  });
});

describe('fundirFilas', () => {
  const lista = [{ id: 1, a: 1, b: 1 }, { id: 2, a: 2, b: 2 }];
  it('junta cada fila nueva con la de la misma clave (lo que no trae se queda) y agrega las que no están', () => {
    const out = fundirFilas(lista, [{ id: 2, a: 20 }, { id: 3, a: 3 }]);
    expect(out).toEqual([{ id: 1, a: 1, b: 1 }, { id: 2, a: 20, b: 2 }, { id: 3, a: 3 }]);
    expect(lista[1]).toEqual({ id: 2, a: 2, b: 2 });   // no cambia lo que recibe
  });
  it('con una clave de varias columnas', () => {
    const cc = [{ campana_id: 'c1', persona_id: 'p1', extra: {} }, { campana_id: 'c1', persona_id: 'p2', extra: {} }];
    const out = fundirFilas(cc, [{ campana_id: 'c1', persona_id: 'p2', extra: { estado: 'acepto' } }], ['campana_id', 'persona_id']);
    expect(out[1]).toEqual({ campana_id: 'c1', persona_id: 'p2', extra: { estado: 'acepto' } });
    expect(out).toHaveLength(2);
  });
  it('con `noRetroceder`, una fila con versión no pisa a la que ya tiene una más nueva', () => {
    const props = [{ id: 9, version: 3, nombre: 'de otro' }];
    expect(fundirFilas(props, [{ id: 9, version: 2, nombre: 'mía' }], ['id'], { noRetroceder: true })).toEqual(props);
    expect(fundirFilas(props, [{ id: 9, version: 4, nombre: 'mía' }], ['id'], { noRetroceder: true })[0].nombre).toBe('mía');
    expect(fundirFilas(props, [{ id: 9, version: 2, nombre: 'mía' }])[0].nombre).toBe('mía');
  });
  it('sin lista, arma una', () => {
    expect(fundirFilas(undefined, [{ persona_id: 'p1' }], ['persona_id'])).toEqual([{ persona_id: 'p1' }]);
  });
});

describe('vistaAfectada (2026-11-17: solo se repinta lo que muestra lo que cambió)', () => {
  it('Creadores no muestra participaciones ni propuestas: un cambio ahí no la repinta', () => {
    expect(vistaAfectada('busca', ['campana_creadores'])).toBe(false);
    expect(vistaAfectada('busca', ['propuestas', 'responsables'])).toBe(false);
  });
  it('Creadores sí con una campaña: la barra de "Agregar creadores" a una campaña lleva su nombre', () => {
    expect(vistaAfectada('busca', ['campanas'])).toBe(true);
  });
  it('la vista de una campaña muestra campañas, creadores y responsables', () => {
    ['campanas', 'campana_creadores', 'responsables'].forEach(t => expect(vistaAfectada('campana', [t])).toBe(true));
    expect(vistaAfectada('campana', ['propuestas'])).toBe(false);
  });
  it('el Home muestra campañas, propuestas ("Seguir donde quedaste") y responsables ("Tus campañas"), no participaciones', () => {
    ['campanas', 'propuestas', 'responsables'].forEach(t => expect(vistaAfectada('home', [t])).toBe(true));
    expect(vistaAfectada('home', ['campana_creadores'])).toBe(false);
  });
  it('Scouting muestra propuestas y responsables', () => {
    expect(vistaAfectada('scout', ['propuestas'])).toBe(true);
    expect(vistaAfectada('scout', ['responsables'])).toBe(true);
    expect(vistaAfectada('scout', ['campana_creadores', 'campanas'])).toBe(false);
  });
  it('Audiencia, Despacho, Auditoría y Eficiencia no muestran nada de lo que llega en vivo', () => {
    ['aud', 'desp', 'audit', 'efic'].forEach(v => expect(vistaAfectada(v, TABLAS_VIVO)).toBe(false));
  });
  it('una vista que no está en la lista se repinta siempre (mejor de más que de menos)', () => {
    expect(vistaAfectada('una-vista-nueva', ['propuestas'])).toBe(true);
  });
  it('basta con que una de las tablas le toque', () => {
    expect(vistaAfectada('busca', ['campana_creadores', 'campanas'])).toBe(true);
    expect(vistaAfectada('busca', [])).toBe(false);
  });
  it('S88: Mi día se repinta con lo que cambia lo de cada persona (la línea del Home y el número de la barra se ponen al día solos, con radar:datos)', () => {
    ['campanas', 'campana_creadores', 'propuestas', 'responsables', 'piezas_plan']
      .forEach(t => expect(vistaAfectada('midia', [t])).toBe(true));
  });
  it('cada vista nombra solo tablas que se escuchan', () => {
    Object.values(TABLAS_DE_VISTA).flat().forEach(t => expect(TABLAS_VIVO).toContain(t));
  });
});

describe('personasDeCambios (2026-11-17: a quién le cambia el historial)', () => {
  const cc = [{ campana_id: 'c1', persona_id: 'p1' }, { campana_id: 'c1', persona_id: 'p2' }, { campana_id: 'c2', persona_id: 'p3' }];
  it('una participación toca a su creador, también al borrarse (el DELETE trae la clave)', () => {
    const ids = personasDeCambios([
      { tabla: 'campana_creadores', tipo: 'UPDATE', nueva: { campana_id: 'c2', persona_id: 'p3' }, vieja: null },
      { tabla: 'campana_creadores', tipo: 'DELETE', nueva: null, vieja: { campana_id: 'c9', persona_id: 'p9' } },
    ], cc);
    expect([...ids].sort()).toEqual(['p3', 'p9']);
  });
  it('una campaña toca a todos sus creadores (el nombre y el cliente van en el historial de cada uno)', () => {
    const ids = personasDeCambios([{ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1', nombre: 'Otro' }, vieja: null }], cc);
    expect([...ids].sort()).toEqual(['p1', 'p2']);
  });
  it('también al borrarla', () => {
    const ids = personasDeCambios([{ tabla: 'campanas', tipo: 'DELETE', nueva: null, vieja: { id: 'c2' } }], cc);
    expect([...ids]).toEqual(['p3']);
  });
  it('propuestas y responsables no tocan a ninguna persona', () => {
    expect(personasDeCambios([
      { tabla: 'propuestas', tipo: 'UPDATE', nueva: { id: 5, seleccion: ['p1'] }, vieja: null },
      { tabla: 'responsables', tipo: 'INSERT', nueva: { id: 1, campana_id: 'c1', user_id: 'u' }, vieja: null },
    ], cc).size).toBe(0);
  });
  it('los ids quedan como texto y sin filas no falla', () => {
    expect([...personasDeCambios([{ tabla: 'campana_creadores', tipo: 'INSERT', nueva: { campana_id: 1, persona_id: 7 }, vieja: null }])])
      .toEqual(['7']);
  });
});

describe('S87: las piezas comprometidas en vivo', () => {
  const cambio = (tipo, nueva, vieja = null) => ({ tabla: 'piezas_plan', tipo, nueva, vieja });
  it('se escuchan, con su id como clave', () => {
    expect(TABLAS_VIVO).toContain('piezas_plan');
    expect(normalizarCambio({ table: 'piezas_plan', eventType: 'UPDATE', new: { id: 3, campana_id: 'c1' }, old: { id: 3 } }))
      .toMatchObject({ tabla: 'piezas_plan', tipo: 'UPDATE' });
  });
  it('son de su campaña: el aviso la nombra', () => {
    const c = cambio('UPDATE', { id: 3, campana_id: 'c1', updated_by: 'u2' });
    expect(campanaDe(c)).toBe('c1');
    expect(textoAviso(c, 'Ana', { campana: () => 'Verano', propuesta: () => null }))
      .toBe('Ana cambió las piezas comprometidas de la campaña «Verano»');
    expect(textoAviso(cambio('DELETE', null, { id: 3 }), 'Ana', { campana: () => null, propuesta: () => null }))
      .toBe('Se quitaron piezas comprometidas de una campaña');
  });
  it('las muestran la vista de la campaña y el calendario de Campañas', () => {
    expect(vistaAfectada('campana', ['piezas_plan'])).toBe(true);
    expect(vistaAfectada('camps', ['piezas_plan'])).toBe(true);
    expect(vistaAfectada('scout', ['piezas_plan'])).toBe(false);
  });
  it('no tocan el historial de ninguna persona', () => {
    expect(personasDeCambios([cambio('INSERT', { id: 1, campana_id: 'c1', persona_id: 'p1' })], [])).toEqual(new Set());
  });
});
