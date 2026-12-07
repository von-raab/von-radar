// Las flechas de variación (ui/tendencias.js): salen solo de datos reales (d_seg / d_er de la base).
// El modo de demostración (radar_tend) se retiró: lo que el aparato tenga guardado ya no cuenta.
import { describe, it, expect } from 'vitest';
import { tend, flecha } from './tendencias.js';

describe('tend', () => {
  it('toma la variación real de seguidores o de engagement', () => {
    expect(tend({ id: 'p1', d_seg: 0.12, d_er: -0.03 }, 'seg')?.v).toBe(0.12);
    expect(tend({ id: 'p1', d_seg: 0.12, d_er: -0.03 }, 'er')?.v).toBe(-0.03);
  });
  it('sin variación real no hay flecha', () => {
    expect(tend({ id: 'p1' }, 'seg')).toBeNull();
    expect(flecha(tend({ id: 'p1' }, 'er'))).toBe('');
  });
});

describe('flecha', () => {
  it('sube, baja o se queda, con su signo y el título de variación real', () => {
    const t = 'title="Variación real entre la primera y la última captura"';
    expect(flecha({ v: 0.12 })).toBe(`<span class="tr up" ${t}><svg viewBox="0 0 10 10" fill="currentColor">` +
      '<path d="M5 0 10 8H0z"/></svg>+12,0%</span>');
    expect(flecha({ v: -0.03 })).toBe(`<span class="tr dn" ${t}><svg viewBox="0 0 10 10" fill="currentColor">` +
      '<path d="M5 10 0 2h10z"/></svg>-3,0%</span>');
    expect(flecha({ v: 0.001 })).toBe(`<span class="tr fl" ${t}>+0,1%</span>`);
  });
});
