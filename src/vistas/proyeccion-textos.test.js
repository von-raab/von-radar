// Los textos de Crear campaña que explican la proyección (la nota "Cómo se calcula", los mensajes del cargador y el
// pie) tienen que citar los valores con que se calcula (CFG, Ajustes), no el benchmark medido (B). Datos sintéticos.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { valorUsado, notaComoSeCalcula, msgsProyectar, pieProyeccion } from './proyeccion-textos.js';

const B = { campana_base: 'Campaña Ficticia', n_posts: 40,
  emv_imp: 30, imp_seg_INSTA: 0.12, imp_seg_TIK_TOK: 0.08, activacion: 0.6 };
const DEF = { emv_imp: 30, imp_seg_INSTA: 0.12, imp_seg_TIK_TOK: 0.08, activacion: 0.6,
  costo_creador: 0, costo_producto: 0, er_tope: 0.25 };
const r = { imp: 10000, emv: 300000 };
const sinTags = s => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

describe('valorUsado', () => {
  it('sin cambios, solo el valor', () => {
    expect(valorUsado('emv_imp', 'clp', { ...DEF }, DEF)).toBe('$30');
  });
  it('con un valor de Ajustes distinto del medido, lo dice y muestra el medido', () => {
    expect(valorUsado('emv_imp', 'clp', { ...DEF, emv_imp: 45 }, DEF))
      .toBe('$45 (ajustado por el equipo; medido: $30)');
    expect(valorUsado('activacion', 'pct', { ...DEF, activacion: 0.5 }, DEF))
      .toBe('50% (ajustado por el equipo; medido: 60%)');
  });
  it('si el redondeo los deja iguales, muestra un decimal para que se vea la diferencia', () => {
    expect(valorUsado('imp_seg_INSTA', 'pct', { ...DEF, imp_seg_INSTA: 0.1234 }, DEF))
      .toBe('12,3% (ajustado por el equipo; medido: 12,0%)');
    expect(valorUsado('emv_imp', 'clp', { ...DEF, emv_imp: 30.25 }, DEF))
      .toBe('$30,25 (ajustado por el equipo; medido: $30)');
  });
  it('sin valor medido (carga sin benchmark), no inventa uno', () => {
    expect(valorUsado('emv_imp', 'clp', { emv_imp: 45 }, {})).toBe('$45 (ajustado por el equipo)');
  });
});

describe('notaComoSeCalcula', () => {
  it('sin ajustes queda como siempre: lo medido, con sus medianas', () => {
    const t = sinTags(notaComoSeCalcula(B, { ...DEF }, DEF, r));
    expect(t).toContain('alcanzó el 12% de los seguidores');
    expect(t).toContain('(medianas de 40 publicaciones en Campaña Ficticia)');
    expect(t).toContain('$30 por impresión, la tarifa que aplica la industria');
    expect(t).toContain('de cada 10 invitados, 6 publican');
    expect(t).not.toContain('ajustado');
  });
  it('con el EMV por impresión de Ajustes, cita ese y no el medido', () => {
    const t = sinTags(notaComoSeCalcula(B, { ...DEF, emv_imp: 45 }, DEF, r));
    expect(t).toContain('$45 por impresión (ajustado por el equipo; medido: $30)');
    expect(t).not.toContain('la tarifa que aplica la industria');
  });
  it('con la activación de Ajustes, el "de cada 10" sale de ella', () => {
    const t = sinTags(notaComoSeCalcula(B, { ...DEF, activacion: 0.3 }, DEF, r));
    expect(t).toContain('30% (ajustado por el equipo; medido: 60%)');
    expect(t).toContain('de cada 10 invitados, 3 publican');
    expect(t).not.toContain('activación real');
  });
  it('con el alcance ajustado, las medianas no quedan pegadas al valor ajustado', () => {
    const t = sinTags(notaComoSeCalcula(B, { ...DEF, imp_seg_INSTA: 0.2 }, DEF, r));
    expect(t).toContain('20% de los seguidores (ajustado por el equipo; medido: 12%)');
    expect(t).not.toContain('alcanzó');
    expect(t).not.toMatch(/ajustado[^.]*medianas/);
    expect(t).toContain('Lo medido son las medianas de 40 publicaciones en Campaña Ficticia.');
  });
  it('sin benchmark no escribe "undefined publicaciones"', () => {
    const t = sinTags(notaComoSeCalcula({}, { ...DEF }, DEF, r));
    expect(t).not.toMatch(/undefined/);
    expect(t).not.toContain('medianas');
  });
  it('escapa el nombre de la campaña medida', () => {
    expect(notaComoSeCalcula({ ...B, campana_base: '<i>x</i>' }, { ...DEF }, DEF, r)).toContain('&lt;i&gt;x&lt;/i&gt;');
  });
});

describe('msgsProyectar', () => {
  it('lee los valores al llamarse, no al cargar el módulo', () => {
    const cfg = { ...DEF };
    const antes = msgsProyectar({ n: 3, cuentas: 4, b: B, cfg, def: DEF });
    cfg.emv_imp = 45;
    const despues = msgsProyectar({ n: 3, cuentas: 4, b: B, cfg, def: DEF });
    expect(antes.find(m => m[0] === 'Calculando EMV')[1]).toBe('$30 por impresión');
    expect(despues.find(m => m[0] === 'Calculando EMV')[1]).toBe('$45 por impresión (ajustado por el equipo)');
  });
  it('sin benchmark no dice "medido en undefined"', () => {
    expect(JSON.stringify(msgsProyectar({ n: 3, cuentas: 4, b: {}, cfg: DEF, def: DEF }))).not.toMatch(/undefined/);
  });
});

describe('pieProyeccion', () => {
  it('sin ajustes cita lo medido, como antes', () => {
    const t = sinTags(pieProyeccion(B, { ...DEF }, DEF));
    expect(t).toContain('La proyección usa lo medido en Campaña Ficticia: 40 publicaciones');
    expect(t).toContain('$30 de EMV por impresión');
  });
  it('con el EMV por impresión de Ajustes, cita ese, con el medido aparte', () => {
    const t = sinTags(pieProyeccion(B, { ...DEF, emv_imp: 45 }, DEF));
    expect(t).toContain('$45 de EMV por impresión (ajustado por el equipo; medido: $30)');
    expect(t).not.toContain('usa lo medido en');
    expect(t).not.toMatch(/ajustado[^.]*publicaciones/);
    expect(t).toContain('Lo medido sale de 40 publicaciones en Campaña Ficticia.');
  });
  it('sin benchmark, los valores de Ajustes', () => {
    expect(sinTags(pieProyeccion({}, { ...DEF }, DEF)))
      .toBe('La proyección usa los valores de Ajustes mientras no haya una campaña medida en la base.');
  });
});

// Crear campaña arma estos textos con CFG (lo que usa proyectar), nunca con los valores del benchmark B.
describe('Crear campaña (src/vistas/campanas.js)', () => {
  const js = readFileSync(join(import.meta.dirname, 'campanas.js'), 'utf8');
  it('no cita B.emv_imp, B.imp_seg_* ni B.activacion', () => {
    expect(js.match(/\bB\.(emv_imp|imp_seg_\w+|activacion)\b/g) || []).toEqual([]);
  });
  it('arma la nota, los mensajes y el pie con CFG y CFG_DEF', () => {
    expect(js).toMatch(/notaComoSeCalcula\(B, CFG, CFG_DEF/);
    expect(js).toMatch(/msgsProyectar\(\{[^}]*cfg: CFG, def: CFG_DEF/);
    expect(js).toMatch(/pieProyeccion\(B, CFG, CFG_DEF\)/);
  });
});
