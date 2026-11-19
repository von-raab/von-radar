// Las acciones en lote de Creadores (S43): qué se agrega, qué ya estaba, el estado de la casilla de la página,
// cuándo cambiaron los filtros y las filas del Excel. Todo inventado.
import { describe, test, expect } from 'vitest';
import { repartir, sumarSeleccion, restarSeleccion, textoResultado, estadoPagina, claveFiltros, COLUMNAS_EXCEL, filasExcel,
  idsEnDestino, sinLosQueYaEstan, textoLote, TEXTOS_LOTE, reponerVarios,
  nombreExcel, textoQuedanEnCampana } from './lote.js';

const nuevoF = () => ({ q: '', red: new Set(), tramo: new Set(), flag: new Set(), orden: 'seg',
  comunaSel: '', nichoSel: '', segDesde: null, segHasta: null });

describe('repartir', () => {
  test('separa los nuevos de los que ya estaban, en el orden en que se eligieron', () => {
    expect(repartir(['c', 'a', 'b'], ['b'])).toEqual({ nuevos: ['c', 'a'], yaEstaban: ['b'] });
  });
  test('un elegido repetido cuenta una vez', () => {
    expect(repartir(['a', 'a', 'b'], new Set())).toEqual({ nuevos: ['a', 'b'], yaEstaban: [] });
  });
  test('si todos estaban, no hay nuevos', () => {
    expect(repartir(['a', 'b'], new Set(['a', 'b', 'z']))).toEqual({ nuevos: [], yaEstaban: ['a', 'b'] });
  });
});

describe('sumarSeleccion', () => {
  test('agrega al final los que faltan y deja la selección como estaba', () => {
    expect(sumarSeleccion(['x', 'y'], ['y', 'z'])).toEqual({ seleccion: ['x', 'y', 'z'], agregados: ['z'], yaEstaban: ['y'] });
  });
  test('una selección vacía o que no es lista se trata como vacía', () => {
    expect(sumarSeleccion(null, ['a']).seleccion).toEqual(['a']);
  });
  test('no cambia la lista que recibe', () => {
    const antes = ['x'];
    sumarSeleccion(antes, ['a']);
    expect(antes).toEqual(['x']);
  });
});

describe('textoResultado', () => {
  test('dice cuántos se agregaron y cuántos ya estaban', () => {
    expect(textoResultado({ agregados: 3, yaEstaban: 0 })).toBe('Agregados 3, ya estaban 0.');
    expect(textoResultado({ agregados: 1, yaEstaban: 2 })).toBe('Agregado 1, ya estaban 2.');
    expect(textoResultado({ agregados: 0, yaEstaban: 1 })).toBe('Agregados 0, ya estaba 1.');
  });
});

describe('estadoPagina', () => {
  test('todos, algunos o ninguno de la página', () => {
    expect(estadoPagina(['a', 'b'], new Set(['a', 'b', 'z']))).toBe('todos');
    expect(estadoPagina(['a', 'b'], new Set(['b']))).toBe('algunos');
    expect(estadoPagina(['a', 'b'], new Set(['z']))).toBe('ninguno');
  });
  test('una página vacía no está elegida', () => {
    expect(estadoPagina([], new Set(['a']))).toBe('ninguno');
  });
});

describe('claveFiltros', () => {
  test('el orden no es un filtro: cambiarlo no cambia la clave', () => {
    const F = nuevoF(), G = { ...nuevoF(), orden: 'er' };
    expect(claveFiltros(F)).toBe(claveFiltros(G));
  });
  test('cambia con el texto, las etiquetas, la comuna, el contenido y el rango', () => {
    const base = claveFiltros(nuevoF());
    const cambios = [{ q: 'ana' }, { comunaSel: 'Ñuñoa' }, { nichoSel: 'Moda' }, { segDesde: 10 }, { segHasta: 99 }];
    for (const c of cambios) expect(claveFiltros({ ...nuevoF(), ...c })).not.toBe(base);
    const F = nuevoF(); F.red.add('INSTA');
    expect(claveFiltros(F)).not.toBe(base);
    const G = nuevoF(); G.flag.add('act');
    expect(claveFiltros(G)).not.toBe(base);
  });
  test('el orden de las etiquetas elegidas no importa', () => {
    const F = nuevoF(); F.red.add('INSTA'); F.red.add('TIK_TOK');
    const G = nuevoF(); G.red.add('TIK_TOK'); G.red.add('INSTA');
    expect(claveFiltros(F)).toBe(claveFiltros(G));
  });
});

describe('filasExcel', () => {
  const persona = {
    id: 'sint_01', u: 'creadora_sintetica', nom: 'Creadora Sintética', redes: ['INSTA', 'TIK_TOK'],
    cuentas: [{ red: 'INSTA' }, { red: 'TIK_TOK' }], seg: 12345, tramo: 'Micro', er: 0.0345, muj: 0.62,
    edad_top: '25-34', ciudades: [['Valparaíso', 0.4]], emv_hist: 150000, activado: true, ficha_envio: false,
    // lo que nunca puede salir en el Excel
    contacto: { rut: '11.111.111-1', telefono: '+56 9 0000 0000', direccion: 'Calle Inventada 123', email: 'nadie@ejemplo.cl',
      nicho: 'Moda' },
  };
  const red = { INSTA: 'Instagram', TIK_TOK: 'TikTok' };
  const tramo = { Micro: 'Micro-influencer' };

  test('la primera fila es la cabecera, en negrita, con las columnas visibles de la lista', () => {
    const [cab] = filasExcel([persona], { red, tramo });
    expect(cab.map(c => c.value)).toEqual(COLUMNAS_EXCEL.map(c => c.titulo));
    expect(cab.every(c => c.fontWeight === 'bold')).toBe(true);
  });
  test('sin columnas de contacto', () => {
    const titulos = COLUMNAS_EXCEL.map(c => c.titulo.toLowerCase()).join(' ');
    for (const no of ['rut', 'teléfono', 'telefono', 'dirección', 'direccion', 'correo', 'email']) expect(titulos).not.toContain(no);
  });
  test('ningún dato de contacto llega a las celdas', () => {
    const texto = JSON.stringify(filasExcel([persona], { red, tramo }));
    for (const v of Object.values(persona.contacto)) expect(texto).not.toContain(v);
  });
  test('una fila por persona, con las cifras como número', () => {
    const filas = filasExcel([persona], { red, tramo });
    expect(filas).toHaveLength(2);
    const f = Object.fromEntries(COLUMNAS_EXCEL.map((c, i) => [c.titulo, filas[1][i]]));
    expect(f['Usuario'].value).toBe('creadora_sintetica');
    expect(f['Nombre'].value).toBe('Creadora Sintética');
    expect(f['Redes'].value).toBe('Instagram, TikTok');
    expect(f['Seguidores']).toMatchObject({ value: 12345, type: Number });
    expect(f['Categoría'].value).toBe('Micro-influencer');
    expect(f['ER']).toMatchObject({ value: 0.0345, type: Number, format: '0.0%' });
    expect(f['Audiencia mujeres']).toMatchObject({ value: 0.62, type: Number, format: '0%' });
    expect(f['Edad principal'].value).toBe('25-34');
    expect(f['Dónde'].value).toBe('Valparaíso');
    expect(f['EMV']).toMatchObject({ value: 150000, type: Number });
    expect(f['Etiquetas'].value).toBe('activada');
  });
  test('un engagement de 100 % o más queda vacío, como sin dato, y sin marca: es un Excel para el cliente (er-imposible-a-revisar)', () => {
    const filas = filasExcel([{ ...persona, er: 30.75 }, { ...persona, er: 1 }, { ...persona, er: 0.62 }], { red, tramo });
    const er = COLUMNAS_EXCEL.findIndex(c => c.titulo === 'ER');
    expect(filas[1][er]).toEqual({});
    expect(filas[2][er]).toEqual({});
    expect(filas[3][er]).toMatchObject({ value: 0.62, type: Number, format: '0.0%' });
    expect(COLUMNAS_EXCEL.map(c => c.titulo.toLowerCase()).join(' ')).not.toContain('revisar');
  });
  test('sin dato, la celda queda vacía (no una raya ni un cero)', () => {
    const filas = filasExcel([{ id: 'x', u: 'sin_datos', cuentas: [], redes: [] }], { red, tramo });
    const vacias = filas[1].filter(c => c.value == null).length;
    expect(vacias).toBe(COLUMNAS_EXCEL.length - 1);
  });
});

describe('nombreExcel', () => {
  test('lleva la fecha y la extensión', () => {
    expect(nombreExcel('2026-11-03')).toBe('Creadores elegidos 2026-11-03.xlsx');
  });
});

describe('restarSeleccion (2026-11-17: Deshacer "Agregar a propuesta…")', () => {
  test('saca solo los que se agregaron, sin tocar el orden ni lo que otro sumó después', () => {
    expect(restarSeleccion(['x', 'z', 'y', 'w'], ['z', 'w'])).toEqual({ seleccion: ['x', 'y'], sacados: ['z', 'w'] });
  });
  test('uno que ya no está (otro lo sacó) no cuenta como sacado', () => {
    expect(restarSeleccion(['x'], ['z'])).toEqual({ seleccion: ['x'], sacados: [] });
    expect(restarSeleccion(null, ['z'])).toEqual({ seleccion: [], sacados: [] });
  });
});

// S83: quiénes ya están en el destino (con los ids fundidos), sacarlos de la búsqueda y las frases de cada acción.
describe('idsEnDestino (S83)', () => {
  const propuestas = [{ id: 7, nombre: 'Propuesta inventada', seleccion: ['a', 'b'] }, { id: 8, seleccion: null }];
  const filasCampana = [{ campana_id: 'c1', persona_id: 'x' }, { campana_id: 'c1', persona_id: 'y' },
    { campana_id: 'c2', persona_id: 'z' }];
  test('los de una propuesta salen de su selección', () => {
    expect([...idsEnDestino({ tipo: 'propuesta', id: '7' }, { propuestas, filasCampana })].sort()).toEqual(['a', 'b']);
    expect([...idsEnDestino({ tipo: 'propuesta', id: 8 }, { propuestas, filasCampana })]).toEqual([]);
  });
  test('los de una campaña salen de sus filas', () => {
    expect([...idsEnDestino({ tipo: 'campana', id: 'c1' }, { propuestas, filasCampana })].sort()).toEqual(['x', 'y']);
  });
  test('un destino que no está, o ninguno, no tiene a nadie', () => {
    expect(idsEnDestino({ tipo: 'propuesta', id: 99 }, { propuestas, filasCampana }).size).toBe(0);
    expect(idsEnDestino(null, { propuestas, filasCampana }).size).toBe(0);
  });
});

describe('sinLosQueYaEstan (S83)', () => {
  test('saca a quien está por cualquiera de sus ids (una persona fundida tiene varios)', () => {
    const personas = [{ id: 'a' }, { id: 'b', ids: ['b', 'b2'] }, { id: 'c', ids: ['c'] }];
    expect(sinLosQueYaEstan(personas, new Set(['a', 'b2'])).map(p => p.id)).toEqual(['c']);
  });
  test('sin nadie en el destino, quedan todos', () => {
    const personas = [{ id: 'a' }];
    expect(sinLosQueYaEstan(personas, new Set())).toEqual(personas);
  });
});

describe('textoLote (S83)', () => {
  test('agregar dice cuántos y a dónde; los que ya estaban, si hay', () => {
    expect(textoLote({ accion: 'agregar', n: 12, destino: 'Verano', yaEstaban: 3 })).toBe('12 agregados a «Verano»; 3 ya estaban');
    expect(textoLote({ accion: 'agregar', n: 1, destino: 'Verano', yaEstaban: 1 })).toBe('1 agregado a «Verano»; 1 ya estaba');
    expect(textoLote({ accion: 'agregar', n: 20, destino: 'Verano' })).toBe('20 agregados a «Verano»');
    expect(textoLote({ accion: 'agregar', n: 0, destino: 'Verano', yaEstaban: 4 })).toBe('Ninguno nuevo: los 4 ya estaban en «Verano»');
  });
  test('etiquetar dice a cuántos y cuántos ya la tenían (o no la tenían)', () => {
    expect(textoLote({ accion: 'poner-etiqueta', n: 18, destino: 'Gracioso', yaEstaban: 2 }))
      .toBe('«Gracioso» puesta a 18; 2 ya la tenían');
    expect(textoLote({ accion: 'quitar-etiqueta', n: 1, destino: 'Gracioso', yaEstaban: 0 })).toBe('«Gracioso» quitada a 1');
    expect(textoLote({ accion: 'quitar-etiqueta', n: 0, destino: 'Gracioso', yaEstaban: 5 }))
      .toBe('Ninguno tenía «Gracioso»');
    expect(textoLote({ accion: 'poner-etiqueta', n: 0, destino: 'Gracioso', yaEstaban: 5 }))
      .toBe('Los 5 ya tenían «Gracioso»');
  });
  test('quitar de una propuesta y el Excel', () => {
    expect(textoLote({ accion: 'quitar', n: 5, destino: 'Verano' })).toBe('5 quitados de «Verano»');
    expect(textoLote({ accion: 'quitar', n: 1, destino: 'Verano' })).toBe('1 quitado de «Verano»');
    expect(textoLote({ accion: 'excel', n: 12 })).toBe('Excel con 12 creadores descargado');
  });
  test('los miles van con punto y un destino sin nombre se nombra igual', () => {
    expect(textoLote({ accion: 'agregar', n: 1234, destino: '' })).toBe('1.234 agregados a «sin nombre»');
  });
  test('TEXTOS_LOTE trae los rótulos de la barra', () => {
    expect(TEXTOS_LOTE.propuesta).toBe('Agregar a propuesta…');
    expect(TEXTOS_LOTE.campana).toBe('Agregar a campaña…');
    expect(TEXTOS_LOTE.etiqueta).toBe('Etiquetar…');
    expect(TEXTOS_LOTE.excel).toBe('Exportar a Excel');
    expect(TEXTOS_LOTE.limpiar).toBe('Quitar selección');
  });
});

describe('reponerVarios (S83: Deshacer "Quitar de la propuesta" en lote)', () => {
  test('vuelve a poner a cada uno donde estaba', () => {
    expect(reponerVarios(['a', 'c', 'e'], ['a', 'b', 'c', 'd', 'e'], ['b', 'd'])).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
  test('lo que otro sumó después se queda y uno que ya volvió no se repite', () => {
    expect(reponerVarios(['a', 'b', 'z'], ['a', 'b', 'c'], ['b', 'c'])).toEqual(['a', 'b', 'c', 'z']);
  });
  test('no cambia la lista que recibe', () => {
    const l = ['a'];
    reponerVarios(l, ['b', 'a'], ['b']);
    expect(l).toEqual(['a']);
  });
});

// Pulido v5: Deshacer "Agregar a campaña…" no se lleva a quien ya tiene trabajo; el aviso dice cuántos quedan y por qué
// (los motivos de la RPC quitar_agregados).
describe('textoQuedanEnCampana', () => {
  test('sin ninguno que quede, nada que decir', () => {
    expect(textoQuedanEnCampana({})).toBe('');
    expect(textoQuedanEnCampana({ no_esta: 2 })).toBe('');
  });
  test('un solo motivo, en singular y en plural', () => {
    expect(textoQuedanEnCampana({ responsable: 1 })).toBe('Queda 1 en la campaña con responsable.');
    expect(textoQuedanEnCampana({ publicaciones: 3 })).toBe('Quedan 3 en la campaña con publicaciones.');
  });
  test('varios motivos: cuántos por cada uno, en el orden de importancia', () => {
    expect(textoQuedanEnCampana({ estado: 1, plan: 2, cambios: 1 }))
      .toBe('Quedan 4 en la campaña: 2 con piezas comprometidas, 1 con estado cambiado y 1 con otros cambios.');
    expect(textoQuedanEnCampana({ formulario: 1, publicaciones: 1 }))
      .toBe('Quedan 2 en la campaña: 1 con publicaciones y 1 con formulario.');
  });
  test('sin permiso para quitarlos lo dice como tal', () => {
    expect(textoQuedanEnCampana({ sin_permiso: 2 })).toBe('Quedan 2 en la campaña: no tienes permiso para quitarlos.');
    expect(textoQuedanEnCampana({ sin_permiso: 1 })).toBe('Queda 1 en la campaña: no tienes permiso para quitarlo.');
    expect(textoQuedanEnCampana({ sin_permiso: 1, responsable: 1 }))
      .toBe('Quedan 2 en la campaña: 1 con responsable y 1 sin permiso para quitarlo.');
  });
  test('miles con punto', () => {
    expect(textoQuedanEnCampana({ estado: 1200 })).toBe('Quedan 1.200 en la campaña con estado cambiado.');
  });
});
