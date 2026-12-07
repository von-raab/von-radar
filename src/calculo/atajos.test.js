// S90 · El registro único de atajos de teclado: qué hay, cómo se escribe cada uno, cuándo calza una tecla, la
// secuencia "G luego…" y el criterio único de "estás escribiendo".
import { describe, test, expect } from 'vitest';
import { ATAJOS, atajo, coincide, textoAtajo, ariaAtajo, secuencia, escribiendo, resolverTecla, agruparAtajos,
  AMBITOS, ESPERA_SECUENCIA } from './atajos.js';

/** @param {string} key @param {object} [o] */
const t = (key, o = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o });
/** Un nodo de mentira: `closest` contesta según los selectores que "calzan". */
const nodo = (calza = [], extra = {}) => ({
  closest: sel => sel.split(',').map(s => s.trim()).some(s => calza.includes(s)) ? { type: extra.type ?? 'text' } : null,
});

describe('el registro', () => {
  test('trae los de hoy y los de la v5', () => {
    const ids = ATAJOS.map(a => a.id);
    for (const id of ['buscar', 'buscador', 'menu', 'deshacer', 'ayuda', 'cerrar', 'elegir', 'rango', 'todo',
      'quitar-seleccion', 'nota', 'recordar', 'ir-midia', 'ir-home', 'ir-campanas', 'ir-scouting']) expect(ids).toContain(id);
  });
  test('sin ids repetidos', () => {
    const ids = ATAJOS.map(a => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  test('sin teclas repetidas en el mismo ámbito', () => {
    for (const amb of AMBITOS) {
      const teclas = ATAJOS.filter(a => a.ambito === amb).map(a => a.teclas.join(' ').toLowerCase());
      expect(new Set(teclas).size, amb).toBe(teclas.length);
    }
  });
  test('cada uno tiene un ámbito conocido y un texto', () => {
    for (const a of ATAJOS) {
      expect(AMBITOS).toContain(a.ambito);
      expect(a.texto.length).toBeGreaterThan(5);
      expect(typeof a.unaTecla).toBe('boolean');
    }
  });
  test('unaTecla: los que van sin Ctrl/⌘ y no son Esc', () => {
    for (const a of ATAJOS) {
      const conMod = a.teclas.some(p => /^Mod\+/.test(p));
      const esc = a.teclas.join() === 'Esc';
      const raton = a.teclas.some(p => /clic/.test(p));
      expect(a.unaTecla, a.id).toBe(!conMod && !esc && !raton);
    }
  });
  test('nada sobre Ctrl/⌘ S, P, R, W, T, L ni N del navegador', () => {
    const del = ['S', 'P', 'R', 'W', 'T', 'L', 'N'].map(l => 'Mod+' + l);
    for (const a of ATAJOS) for (const p of a.teclas) expect(del, a.id).not.toContain(p);
  });
  test('atajo(id) devuelve la entrada, o undefined', () => {
    expect(atajo('buscar')?.teclas).toEqual(['Mod+K']);
    expect(atajo('no-existe')).toBeUndefined();
  });
});

describe('textoAtajo y ariaAtajo', () => {
  test('⌘ en un Mac, Ctrl en lo demás', () => {
    expect(textoAtajo(atajo('buscar'), true)).toBe('⌘ K');
    expect(textoAtajo(atajo('buscar'), false)).toBe('Ctrl K');
    expect(textoAtajo(atajo('menu'), false)).toBe('Ctrl \\');
  });
  test('la secuencia se lee "G luego D"; las demás tal cual', () => {
    expect(textoAtajo(atajo('ir-midia'), false)).toBe('G luego D');
    expect(textoAtajo(atajo('ayuda'), true)).toBe('?');
    expect(textoAtajo(atajo('cerrar'), true)).toBe('Esc');
    expect(textoAtajo(atajo('rango'), true)).toBe('Shift + clic');
  });
  test('cada tecla puede ir envuelta (la hoja de atajos usa <kbd>), ya con ⌘ o Ctrl', () => {
    const kbd = x => (x === 'clic' ? x : `<kbd>${x}</kbd>`);
    expect(textoAtajo(atajo('buscar'), true, kbd)).toBe('<kbd>⌘</kbd> <kbd>K</kbd>');
    expect(textoAtajo(atajo('ir-midia'), false, kbd)).toBe('<kbd>G</kbd> luego <kbd>D</kbd>');
    expect(textoAtajo(atajo('rango'), false, kbd)).toBe('<kbd>Shift</kbd> + clic');
  });
  test('aria-keyshortcuts con los dos modificadores; vacío para secuencias y clics', () => {
    expect(ariaAtajo(atajo('buscar'))).toBe('Control+K Meta+K');
    expect(ariaAtajo(atajo('recordar'))).toBe('H');
    expect(ariaAtajo(atajo('cerrar'))).toBe('Escape');
    expect(ariaAtajo(atajo('ir-home'))).toBe('');
    expect(ariaAtajo(atajo('rango'))).toBe('');
  });
});

describe('coincide', () => {
  test('Ctrl o ⌘ más la letra, en cualquier sistema', () => {
    expect(coincide(t('k', { ctrlKey: true }), atajo('buscar'))).toBe(true);
    expect(coincide(t('K', { metaKey: true }), atajo('buscar'))).toBe(true);
    expect(coincide(t('k'), atajo('buscar'))).toBe(false);
    expect(coincide(t('k', { ctrlKey: true, altKey: true }), atajo('buscar'))).toBe(false);
    expect(coincide(t('k', { ctrlKey: true, shiftKey: true }), atajo('buscar'))).toBe(false);
  });
  test('una letra suelta, con o sin Shift, sin Ctrl/⌘ ni Alt', () => {
    expect(coincide(t('x'), atajo('elegir'))).toBe(true);
    expect(coincide(t('X', { shiftKey: true }), atajo('elegir'))).toBe(true);
    expect(coincide(t('x', { ctrlKey: true }), atajo('elegir'))).toBe(false);
    expect(coincide(t('x', { altKey: true }), atajo('elegir'))).toBe(false);
  });
  test('? y / aunque el teclado pida Shift para escribirlos', () => {
    expect(coincide(t('?', { shiftKey: true }), atajo('ayuda'))).toBe(true);
    expect(coincide(t('/', { shiftKey: true }), atajo('buscador'))).toBe(true);
  });
  test('Esc y Ctrl/⌘ A', () => {
    expect(coincide(t('Escape'), atajo('cerrar'))).toBe(true);
    expect(coincide(t('a', { metaKey: true }), atajo('todo'))).toBe(true);
  });
  test('una secuencia o un clic nunca calzan con una sola tecla', () => {
    expect(coincide(t('g'), atajo('ir-midia'))).toBe(false);
    expect(coincide(t('d'), atajo('ir-midia'))).toBe(false);
    expect(coincide(t('Shift', { shiftKey: true }), atajo('rango'))).toBe(false);
  });
});

describe('escribiendo', () => {
  test('input de texto, textarea, select, contenteditable y combobox', () => {
    expect(escribiendo(nodo(['input']))).toBe(true);
    expect(escribiendo(nodo(['textarea']))).toBe(true);
    expect(escribiendo(nodo(['select']))).toBe(true);
    expect(escribiendo(nodo(['[contenteditable]:not([contenteditable="false"])']))).toBe(true);
    expect(escribiendo(nodo(['[role="combobox"]']))).toBe(true);
  });
  test('una casilla o un botón no son un campo', () => {
    expect(escribiendo(nodo(['input'], { type: 'checkbox' }))).toBe(false);
    expect(escribiendo(nodo(['input'], { type: 'radio' }))).toBe(false);
    expect(escribiendo(nodo([]))).toBe(false);
  });
  test('sin destino, o algo que no es un nodo', () => {
    expect(escribiendo(null)).toBe(false);
    expect(escribiendo({})).toBe(false);
  });
});

describe('secuencia "G luego…"', () => {
  test('G y después D dentro de 1,5 s: Mi día', () => {
    const s = secuencia();
    expect(s.tecla(t('g'), 1000)).toBe('espera');
    expect(s.tecla(t('d'), 1000 + ESPERA_SECUENCIA - 1)).toBe('ir-midia');
    expect(s.tecla(t('d'), 1000 + ESPERA_SECUENCIA)).toBe(null);   // ya terminó: la D sola no es nada
  });
  test('H, C y S después de G', () => {
    const s = secuencia();
    expect([s.tecla(t('g'), 0), s.tecla(t('h'), 10)]).toEqual(['espera', 'ir-home']);
    expect([s.tecla(t('G', { shiftKey: true }), 20), s.tecla(t('c'), 30)]).toEqual(['espera', 'ir-campanas']);
    expect([s.tecla(t('g'), 40), s.tecla(t('s'), 50)]).toEqual(['espera', 'ir-scouting']);
  });
  test('S92: G luego B abre la bandeja de avisos', () => {
    const s = secuencia();
    expect([s.tecla(t('g'), 0), s.tecla(t('b'), 10)]).toEqual(['espera', 'ir-bandeja']);
    expect(textoAtajo(atajo('ir-bandeja'), false)).toBe('G luego B');
    expect(atajo('ir-bandeja')?.ambito).toBe('global');
  });
  test('se vence a los 1,5 s', () => {
    const s = secuencia();
    s.tecla(t('g'), 0);
    expect(s.tecla(t('d'), ESPERA_SECUENCIA + 1)).toBe(null);
  });
  test('otra tecla corta la secuencia y se deja pasar', () => {
    const s = secuencia();
    s.tecla(t('g'), 0);
    expect(s.tecla(t('x'), 10)).toBe(null);
    expect(s.tecla(t('d'), 20)).toBe(null);
  });
  test('con Ctrl/⌘ no empieza', () => {
    const s = secuencia();
    expect(s.tecla(t('g', { ctrlKey: true }), 0)).toBe(null);
    expect(s.tecla(t('d'), 10)).toBe(null);
  });
  test('cortar() la deja en cero', () => {
    const s = secuencia();
    s.tecla(t('g'), 0); s.cortar();
    expect(s.tecla(t('d'), 10)).toBe(null);
  });
});

describe('resolverTecla: el criterio único', () => {
  const libre = { enCampo: false, unaTecla: true, conDialogo: false, ahora: 0 };
  test('una tecla de todo el Radar fuera de un campo', () => {
    expect(resolverTecla(t('?', { shiftKey: true }), { ...libre, sec: secuencia() })).toBe('ayuda');
    expect(resolverTecla(t('/'), { ...libre, sec: secuencia() })).toBe('buscador');
    expect(resolverTecla(t('k', { ctrlKey: true }), { ...libre, sec: secuencia() })).toBe('buscar');
    expect(resolverTecla(t('\\', { metaKey: true }), { ...libre, sec: secuencia() })).toBe('menu');
  });
  test('la ficha: N, H y S (S91, favorito)', () => {
    expect(resolverTecla(t('s'), { ...libre, sec: secuencia() })).toBe('favorito');
    expect(resolverTecla(t('n'), { ...libre, sec: secuencia() })).toBe('nota');
    expect(resolverTecla(t('h'), { ...libre, sec: secuencia() })).toBe('recordar');
  });
  test('ningún atajo de una tecla dentro de un campo; Ctrl/⌘ sí', () => {
    const sec = secuencia();
    for (const a of ATAJOS.filter(x => x.unaTecla)) {
      const k = a.teclas[0].replace(/^Shift\+/, '');
      expect(resolverTecla(t(k), { ...libre, enCampo: true, sec }), a.id).toBe(null);
    }
    expect(resolverTecla(t('k', { metaKey: true }), { ...libre, enCampo: true, sec })).toBe('buscar');
  });
  test('"gd" escrito en un campo no navega', () => {
    const sec = secuencia();
    expect(resolverTecla(t('g'), { ...libre, enCampo: true, sec })).toBe(null);
    expect(resolverTecla(t('d'), { ...libre, enCampo: true, sec, ahora: 10 })).toBe(null);
  });
  test('G luego D fuera de un campo es Mi día; la G sola espera', () => {
    const sec = secuencia();
    expect(resolverTecla(t('g'), { ...libre, sec })).toBe('espera');
    expect(resolverTecla(t('d'), { ...libre, sec, ahora: 100 })).toBe('ir-midia');
  });
  test('G luego S es Scouting, no la estrella', () => {
    const sec = secuencia();
    resolverTecla(t('g'), { ...libre, sec });
    expect(resolverTecla(t('s'), { ...libre, sec, ahora: 50 })).toBe('ir-scouting');
  });
  test('G luego H es Home, no Recordarme', () => {
    const sec = secuencia();
    resolverTecla(t('g'), { ...libre, sec });
    expect(resolverTecla(t('h'), { ...libre, sec, ahora: 50 })).toBe('ir-home');
  });
  test('con los de una tecla apagados: X, N, H, G, / y ? no hacen nada; Ctrl/⌘ sí', () => {
    const sec = secuencia(), o = { ...libre, unaTecla: false, sec };
    for (const k of ['x', 'n', 'h', 's', 'g', '/', '?']) expect(resolverTecla(t(k), o), k).toBe(null);
    expect(resolverTecla(t('d'), { ...o, ahora: 10 })).toBe(null);
    expect(resolverTecla(t('k', { ctrlKey: true }), o)).toBe('buscar');
  });
  test('con un diálogo abierto, las de una tecla no; Ctrl/⌘ sí', () => {
    const sec = secuencia(), o = { ...libre, conDialogo: true, sec };
    expect(resolverTecla(t('?'), o)).toBe(null);
    expect(resolverTecla(t('g'), o)).toBe(null);
    expect(resolverTecla(t('k', { metaKey: true }), o)).toBe('buscar');
  });
  test('los de una lista (X, Esc, Ctrl/⌘ A) los resuelve la lista, no el Radar entero', () => {
    const sec = secuencia();
    expect(resolverTecla(t('x'), { ...libre, sec })).toBe(null);
    expect(resolverTecla(t('a', { ctrlKey: true }), { ...libre, sec })).toBe(null);
    expect(resolverTecla(t('Escape'), { ...libre, sec })).toBe(null);
  });
});

describe('agruparAtajos: la hoja de "?"', () => {
  test('tres grupos en orden, con sus títulos', () => {
    const g = agruparAtajos(ATAJOS);
    expect(g.map(x => x.titulo)).toEqual(['En todo el Radar', 'En una lista', 'En una ficha']);
    expect(g.flatMap(x => x.atajos).length).toBe(ATAJOS.length);
  });
  test('cada atajo cae en su grupo', () => {
    const g = agruparAtajos(ATAJOS);
    expect(g[1].atajos.map(a => a.id)).toContain('elegir');
    expect(g[2].atajos.map(a => a.id)).toEqual(expect.arrayContaining(['nota', 'recordar']));
  });
});
