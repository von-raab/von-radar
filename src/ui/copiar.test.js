// copiarBtn: copia al portapapeles y lo avisa en el mismo botón. El botón y el portapapeles son
// de mentira: basta con textContent y writeText.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { copiarBtn } from './copiar.js';

const portapapeles = (falla = false) => {
  const copiado = [];
  vi.stubGlobal('navigator', { clipboard: { writeText: async (t) => {
    if (falla) throw new Error('NotAllowedError');
    copiado.push(t);
  } } });
  return copiado;
};
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('copiarBtn', () => {
  test('copia, avisa con "✓ Copiado" y vuelve a su texto después de 1,6 s', async () => {
    vi.useFakeTimers();
    const copiado = portapapeles();
    const btn = { textContent: 'Copiar informe' };
    await copiarBtn(btn, 'el informe');
    expect(copiado).toEqual(['el informe']);
    expect(btn.textContent).toBe('✓ Copiado');
    vi.advanceTimersByTime(1599);
    expect(btn.textContent).toBe('✓ Copiado');
    vi.advanceTimersByTime(1);
    expect(btn.textContent).toBe('Copiar informe');
  });

  test('el aviso, el texto de vuelta y el tiempo se pueden elegir', async () => {
    vi.useFakeTimers();
    portapapeles();
    const btn = { textContent: 'lo que diga ahora' };
    await copiarBtn(btn, 'x', { ok: '✓ Copiadas', vuelta: 'Copiar las filas', ms: 1800 });
    expect(btn.textContent).toBe('✓ Copiadas');
    vi.advanceTimersByTime(1800);
    expect(btn.textContent).toBe('Copiar las filas');
  });

  test('el texto puede llegar como función: se arma recién al copiar', async () => {
    const copiado = portapapeles();
    await copiarBtn({ textContent: '' }, () => 'armado ahora');
    expect(copiado).toEqual(['armado ahora']);
  });

  test('si el navegador no deja copiar, lo dice y se queda así', async () => {
    vi.useFakeTimers();
    portapapeles(true);
    const btn = { textContent: 'Copiar' };
    await copiarBtn(btn, 'x');
    expect(btn.textContent).toBe('No se pudo copiar');
    vi.advanceTimersByTime(5000);
    expect(btn.textContent).toBe('No se pudo copiar');
  });

  test('si armar el texto falla, también avisa en el botón', async () => {
    const copiado = portapapeles();
    const btn = { textContent: 'Copiar' };
    await copiarBtn(btn, () => { throw new Error('sin datos'); });
    expect(copiado).toEqual([]);
    expect(btn.textContent).toBe('No se pudo copiar');
  });
});
