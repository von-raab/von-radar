// El desplegable buscable (S36): filtrar y el teclado son funciones puras, sin DOM. Opciones inventadas.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { filtrarOpciones, moverActivo, teclaCombobox, opcionAlConfirmar, avisoCombobox, combobox } from './combobox.js';

const OPS = [
  { v: '', l: 'Todas' }, { v: 'scl', l: 'Santiago' }, { v: 'vap', l: 'Valparaíso' },
  { v: 'vdm', l: 'Viña del Mar' }, { v: 'con', l: 'Concepción' }, { v: 'tal', l: 'Talca' },
  { v: 'ant', l: 'Antofagasta' },
];
const vs = lista => lista.map(x => x.v);

describe('filtrarOpciones', () => {
  test('sin texto, todas en su orden', () => {
    expect(vs(filtrarOpciones(OPS, ''))).toEqual(['', 'scl', 'vap', 'vdm', 'con', 'tal', 'ant']);
    expect(vs(filtrarOpciones(OPS, '   '))).toEqual(['', 'scl', 'vap', 'vdm', 'con', 'tal', 'ant']);
  });
  test('primero las que empiezan con lo escrito, después las que lo contienen', () => {
    expect(vs(filtrarOpciones(OPS, 'ta'))).toEqual(['tal', 'ant']);     // Talca empieza; Antofagasta lo contiene
  });
  test('no distingue acentos ni mayúsculas', () => {
    expect(vs(filtrarOpciones(OPS, 'VALPARAISO'))).toEqual(['vap']);
    expect(vs(filtrarOpciones(OPS, 'concepcion'))).toEqual(['con']);
    expect(vs(filtrarOpciones(OPS, 'viña'))).toEqual(['vdm']);
  });
  test('lo que no calza con nada deja la lista vacía, y max recorta', () => {
    expect(filtrarOpciones(OPS, 'zzz')).toEqual([]);
    expect(vs(filtrarOpciones(OPS, '', 2))).toEqual(['', 'scl']);
  });
});

describe('moverActivo', () => {
  test('desde ninguno, abajo va a la primera y arriba a la última', () => {
    expect(moverActivo(-1, 4, 1)).toBe(0);
    expect(moverActivo(-1, 4, -1)).toBe(3);
  });
  test('da la vuelta en los extremos', () => {
    expect(moverActivo(3, 4, 1)).toBe(0);
    expect(moverActivo(0, 4, -1)).toBe(3);
    expect(moverActivo(1, 4, 1)).toBe(2);
  });
  test('sin opciones no hay resaltado', () => {
    expect(moverActivo(0, 0, 1)).toBe(-1);
  });
});

describe('teclaCombobox', () => {
  const cerrado = { abierto: false, activo: -1, n: 5 };
  const abierto = { abierto: true, activo: 1, n: 5 };

  test('las flechas abren la lista cerrada: abajo resalta la primera, arriba la última', () => {
    expect(teclaCombobox(cerrado, 'ArrowDown')).toEqual({ abierto: true, activo: 0 });
    expect(teclaCombobox(cerrado, 'ArrowUp')).toEqual({ abierto: true, activo: 4 });
    expect(teclaCombobox({ ...cerrado, n: 0 }, 'ArrowDown')).toEqual({ abierto: true, activo: -1 });
  });
  test('con la lista abierta las flechas se mueven y dan la vuelta; Home y End van a los extremos', () => {
    expect(teclaCombobox(abierto, 'ArrowDown')).toEqual({ abierto: true, activo: 2 });
    expect(teclaCombobox(abierto, 'ArrowUp')).toEqual({ abierto: true, activo: 0 });
    expect(teclaCombobox({ ...abierto, activo: 4 }, 'ArrowDown')).toEqual({ abierto: true, activo: 0 });
    expect(teclaCombobox(abierto, 'Home')).toEqual({ abierto: true, activo: 0 });
    expect(teclaCombobox(abierto, 'End')).toEqual({ abierto: true, activo: 4 });
  });
  test('Enter elige la resaltada; sin resaltada, es lo escrito', () => {
    expect(teclaCombobox(abierto, 'Enter')).toEqual({ abierto: false, activo: -1, accion: 'elegir' });
    expect(teclaCombobox({ ...abierto, activo: -1 }, 'Enter')).toEqual({ abierto: false, activo: -1, accion: 'texto' });
    expect(teclaCombobox(cerrado, 'Enter')).toEqual({ abierto: false, activo: -1, accion: 'texto' });
  });
  test('Escape y Tab cierran la lista abierta; cerrada, no son del combobox', () => {
    expect(teclaCombobox(abierto, 'Escape')).toEqual({ abierto: false, activo: -1, accion: 'cerrar' });
    expect(teclaCombobox(abierto, 'Tab')).toEqual({ abierto: false, activo: -1, accion: 'cerrar' });
    expect(teclaCombobox(cerrado, 'Escape')).toBeNull();
    expect(teclaCombobox(cerrado, 'Tab')).toBeNull();
  });
  test('cualquier otra tecla no es del combobox: el input la escribe', () => {
    expect(teclaCombobox(abierto, 'a')).toBeNull();
    expect(teclaCombobox(cerrado, 'Home')).toBeNull();
  });
});

// S95: en modo `completar` (la comuna del formulario público), escribir "provi" y apretar Enter elige Providencia, y
// salir del campo con una sola que calza también; con varias, no adivina.
describe('opcionAlConfirmar', () => {
  const ops = [{ v: '13123', l: 'Providencia' }, { v: '13120', l: 'Ñuñoa' }, { v: '13130', l: 'San Miguel' },
    { v: '13131', l: 'San Ramón' }];
  test('lo escrito igual a una opción (sin tildes) la elige siempre', () => {
    expect(opcionAlConfirmar(ops, filtrarOpciones(ops, 'nunoa'), 'nunoa', { enter: false })).toEqual(ops[1]);
  });
  test('sin `completar`, nada más', () => {
    expect(opcionAlConfirmar(ops, filtrarOpciones(ops, 'provi'), 'provi', { enter: true })).toBeNull();
  });
  test('con Enter, la primera que se ve', () => {
    expect(opcionAlConfirmar(ops, filtrarOpciones(ops, 'provi'), 'provi', { enter: true, completar: true })).toEqual(ops[0]);
    expect(opcionAlConfirmar(ops, filtrarOpciones(ops, 'san'), 'san', { enter: true, completar: true })).toEqual(ops[2]);
  });
  test('al salir, solo si calza una', () => {
    expect(opcionAlConfirmar(ops, filtrarOpciones(ops, 'provi'), 'provi', { enter: false, completar: true })).toEqual(ops[0]);
    expect(opcionAlConfirmar(ops, filtrarOpciones(ops, 'san'), 'san', { enter: false, completar: true })).toBeNull();
  });
  test('sin texto o sin opciones a la vista, ninguna', () => {
    expect(opcionAlConfirmar(ops, ops, '  ', { enter: true, completar: true })).toBeNull();
    expect(opcionAlConfirmar(ops, [], 'xyz', { enter: true, completar: true })).toBeNull();
  });
});

// S105 (P10): el combobox dice cuántas opciones hay, o que no hay ninguna, en su propio role="status".
describe('avisoCombobox', () => {
  test('cuántas hay, con la palabra de quien lo usa (o "opción" / "opciones")', () => {
    expect(avisoCombobox(7, { unidad: ['comuna', 'comunas'] })).toBe('7 comunas');
    expect(avisoCombobox(1, { unidad: ['comuna', 'comunas'] })).toBe('1 comuna');
    expect(avisoCombobox(3, {})).toBe('3 opciones');
    expect(avisoCombobox(1, {})).toBe('1 opción');
  });
  test('ninguna: el texto de `nada` (o el de siempre)', () => {
    expect(avisoCombobox(0, { nada: 'Ninguna comuna de esta región se llama así' })).toBe('Ninguna comuna de esta región se llama así');
    expect(avisoCombobox(0, {})).toBe('Nada calza con eso');
  });
  test('en modo libre, sin ninguna y con algo escrito: lo mismo que se ve ("Enter agrega …")', () => {
    expect(avisoCombobox(0, { libre: true }, 'moda')).toBe('Enter agrega "moda"');
    expect(avisoCombobox(0, { libre: true, soloLista: true, nada: 'Ninguna' }, 'moda')).toBe('Ninguna');
  });
  test('la lista se corta en 60: con 60 dice "o más"', () => {
    expect(avisoCombobox(60, { unidad: ['ciudad', 'ciudades'] })).toBe('60 o más ciudades');
  });
});

describe('el aviso en la página (P10)', () => {
  afterEach(() => { vi.useRealTimers(); });
  // Un contenedor de mentira: el input y su lista guardan sus oyentes; el aviso es un nodo más.
  const contenedor = () => {
    const nodos = {};
    const nodo = () => {
      const oyentes = {};
      return { innerHTML: '', textContent: '', value: '', hidden: true, oyentes, setAttribute() {}, select() {},
        addEventListener: (t, fn) => { (oyentes[t] ||= []).push(fn); }, querySelector: () => null };
    };
    return { nodos, innerHTML: '', querySelector: s => (nodos[s] ||= nodo()) };
  };
  const OPS3 = [{ v: '1', l: 'Providencia' }, { v: '2', l: 'Pudahuel' }, { v: '3', l: 'Puente Alto' }];

  test('el combobox trae su role="status", y tras filtrar (con una espera) dice cuántas hay', () => {
    vi.useFakeTimers();
    const cont = contenedor();
    combobox(/** @type {any} */ (cont), { id: 'x', opciones: OPS3, unidad: ['comuna', 'comunas'], nada: 'Ninguna comuna' });
    expect(cont.innerHTML).toMatch(/<span class="cbx-sr" role="status"[^>]*><\/span>/);
    const input = cont.querySelector('input'); const aviso = cont.querySelector('.cbx-sr');
    input.value = 'pu';
    input.oyentes.input.forEach(fn => fn());
    expect(aviso.textContent).toBe('');           // todavía no: espera a que deje de escribir
    vi.advanceTimersByTime(300);
    expect(aviso.textContent).toBe('2 comunas');
    input.value = 'zz';
    input.oyentes.input.forEach(fn => fn());
    vi.advanceTimersByTime(300);
    expect(aviso.textContent).toBe('Ninguna comuna');
  });
});
