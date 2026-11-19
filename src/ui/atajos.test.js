// S90 · ui/atajos.js: el tooltip y aria-keyshortcuts de cada botón con atajo, y el interruptor "Atajos de una sola
// tecla" (preferencia del aparato, encendido por defecto). Sin DOM: un botón de mentira con lo que usa conAtajo.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const montar = async ({ mac = false, guardado } = {}) => {
  vi.resetModules();
  const mem = new Map(guardado === undefined ? [] : [['radar_atajos_una_tecla', JSON.stringify(guardado)]]);
  vi.stubGlobal('localStorage', { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) });
  vi.stubGlobal('navigator', { platform: mac ? 'MacIntel' : 'Win32', userAgent: '' });
  const eventos = [];
  vi.stubGlobal('document', { dispatchEvent: e => eventos.push(e.type), addEventListener() {}, querySelector: () => null,
    getElementById: () => null });
  vi.stubGlobal('CustomEvent', class { constructor(t) { this.type = t; } });
  return { m: await import('./atajos.js'), eventos };
};
const boton = () => {
  const at = new Map();
  return { title: '', at, setAttribute: (k, v) => at.set(k, v), removeAttribute: k => at.delete(k) };
};

describe('conAtajo y attrsAtajo', () => {
  afterEach(() => vi.unstubAllGlobals());
  test('el tooltip dice el atajo según el sistema', async () => {
    const { m } = await montar({ mac: true });
    const b = boton();
    m.conAtajo(b, 'buscar', 'Buscar en todo el Radar');
    expect(b.title).toBe('Buscar en todo el Radar (⌘ K)');
    expect(b.at.get('aria-keyshortcuts')).toBe('Control+K Meta+K');
    const { m: w } = await montar({ mac: false });
    const c = boton();
    w.conAtajo(c, 'buscar');
    expect(c.title).toBe('Buscar (Ctrl K)');
  });
  test('una secuencia va en el tooltip pero no en aria-keyshortcuts', async () => {
    const { m } = await montar();
    const b = boton();
    m.conAtajo(b, 'ir-midia');
    expect(b.title).toBe('Mi día (G luego D)');
    expect(b.at.has('aria-keyshortcuts')).toBe(false);
  });
  test('attrsAtajo arma los atributos para un template', async () => {
    const { m } = await montar();
    expect(m.attrsAtajo('recordar')).toBe(' title="Recordarme (H)" aria-keyshortcuts="H"');
    expect(m.attrsAtajo('no-existe', 'Algo')).toBe(' title="Algo"');
  });
  test('con los de una tecla apagados, sus tooltips no los nombran; los de Ctrl/⌘ sí', async () => {
    const { m } = await montar({ guardado: false });
    const b = boton();
    m.conAtajo(b, 'recordar');
    expect(b.title).toBe('Recordarme');
    expect(b.at.has('aria-keyshortcuts')).toBe(false);
    expect(m.attrsAtajo('elegir')).toBe(' title="Elegir"');
    expect(m.attrsAtajo('buscar')).toContain('(Ctrl K)');
  });
});

describe('el interruptor "Atajos de una sola tecla"', () => {
  beforeEach(() => vi.useRealTimers());
  afterEach(() => vi.unstubAllGlobals());
  test('encendido por defecto', async () => {
    const { m } = await montar();
    expect(m.unaTeclaActiva()).toBe(true);
  });
  test('apagarlo se recuerda en el aparato y avisa radar:atajos', async () => {
    const { m, eventos } = await montar();
    m.fijarUnaTecla(false);
    expect(m.unaTeclaActiva()).toBe(false);
    expect(eventos).toContain('radar:atajos');
  });
  test('al cambiarlo, los botones ya marcados se ponen al día', async () => {
    const { m } = await montar();
    const b = boton();
    m.conAtajo(b, 'ir-home');
    expect(b.title).toBe('Home (G luego H)');
    m.fijarUnaTecla(false);
    expect(b.title).toBe('Home');
  });
});
