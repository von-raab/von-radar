// Los textos de Crear campaña que explican la proyección (la nota "Cómo se calcula", los mensajes del cargador y el
// pie) tienen que citar los valores con que se calcula (CFG, Ajustes), no el benchmark medido (B). Datos sintéticos.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { valorUsado, notaComoSeCalcula, msgsProyectar, pieProyeccion, lineaReferencia } from './proyeccion-textos.js';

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

// Hallazgo datos-y-calculos-4 (2026-11-18): la línea que dice de dónde sale la referencia de alcance, con cuántas
// piezas y de qué tamaño, y si un admin la ajustó (en general o para un tamaño).
describe('lineaReferencia', () => {
  const medidos = ['Nano', 'Micro'];
  const l = (tramos, cfg = { ...DEF }, b = B) => lineaReferencia({ tramos, b, cfg, def: DEF, medidos });
  it('solo tamaños medidos, sin ajustes: medida, con cuántas piezas y de qué tamaño', () => {
    expect(l(['Nano', 'Micro']))
      .toBe('Referencia de alcance: medida con 40 piezas de creadores Nano y Micro en Campaña Ficticia.');
  });
  it('un tamaño que no se midió lo dice, y que un admin la puede ajustar por tamaño', () => {
    expect(l(['Micro', 'Macro'])).toBe('Referencia de alcance: medida con 40 piezas de creadores Nano y Micro en '
      + 'Campaña Ficticia. Macro no tiene medición propia: usa la de Nano y Micro. Un admin la puede ajustar por tamaño '
      + 'en Ajustes y fórmulas.');
    expect(l(['Macro', 'Celebrity'])).toContain('Macro y Celebrity no tienen medición propia: usan la de Nano y Micro.');
  });
  it('un tamaño ajustado por un admin dice con qué valores', () => {
    const cfg = { ...DEF, ref_tramo: { Macro: { imp_seg_INSTA: 0.05 } } };
    expect(l(['Micro', 'Macro'], cfg)).toBe('Referencia de alcance: medida con 40 piezas de creadores Nano y Micro en '
      + 'Campaña Ficticia. En Macro, ajustada por un admin: Instagram 5% y TikTok 8% de los seguidores por pieza.');
  });
  it('solo tamaños ajustados: lo medido va aparte', () => {
    const cfg = { ...DEF, ref_tramo: { Macro: { imp_seg_TIK_TOK: 0.035 } } };
    expect(l(['Macro'], cfg)).toBe('Referencia de alcance: en Macro, ajustada por un admin: Instagram 12% y TikTok 3,5% '
      + 'de los seguidores por pieza. Lo medido sale de 40 piezas de creadores Nano y Micro en Campaña Ficticia.');
  });
  it('con el alcance general cambiado en Ajustes: ajustada para todos los tamaños, con lo medido aparte', () => {
    expect(l(['Nano', 'Macro'], { ...DEF, imp_seg_INSTA: 0.15 })).toBe('Referencia de alcance: ajustada por un admin '
      + 'para todos los tamaños: Instagram 15% y TikTok 8% de los seguidores por pieza. Lo medido sale de 40 piezas de '
      + 'creadores Nano y Micro en Campaña Ficticia.');
  });
  it('sin campaña medida, los valores de Ajustes y sin "undefined"', () => {
    const t = lineaReferencia({ tramos: ['Nano'], b: {}, cfg: { ...DEF }, def: DEF, medidos: [] });
    expect(t).toBe('Referencia de alcance: los valores de Ajustes, porque todavía no hay una campaña medida.');
  });
  it('sin saber los tamaños medidos, no inventa cuáles', () => {
    expect(lineaReferencia({ tramos: ['Celebrity'], b: B, cfg: { ...DEF }, def: DEF, medidos: [] }))
      .toBe('Referencia de alcance: medida con 40 piezas en Campaña Ficticia.');
  });
  it('para el cliente (la propuesta de scouting): "la agencia" en vez de "un admin", y sin mandar a Ajustes', () => {
    const cfg = { ...DEF, ref_tramo: { Celebrity: { imp_seg_INSTA: 0.03 } } };
    const t = lineaReferencia({ tramos: ['Macro', 'Celebrity'], b: B, cfg, def: DEF, medidos, paraCliente: true });
    expect(t).toBe('Referencia de alcance: medida con 40 piezas de creadores Nano y Micro en Campaña Ficticia. En '
      + 'Celebrity, ajustada por la agencia: Instagram 3% y TikTok 8% de los seguidores por pieza. Macro no tiene '
      + 'medición propia: usa la de Nano y Micro.');
  });
  it('sin tamaños (nadie elegido todavía), habla de todos', () => {
    expect(l([])).toContain('Macro y Celebrity no tienen medición propia');
  });
});

// Crear campaña arma estos textos con CFG (lo que usa proyectar), nunca con los valores del benchmark B.
// Crear campaña es vistas/campanas.js y su carpeta vistas/campanas/ (orden-archivos): se lee todo junto.
const codigoDeCampanas = () => [join(import.meta.dirname, 'campanas.js'), ...(existsSync(join(import.meta.dirname, 'campanas'))
  ? readdirSync(join(import.meta.dirname, 'campanas')).filter(f => f.endsWith('.js') && !f.endsWith('.test.js'))
    .map(f => join(import.meta.dirname, 'campanas', f)) : [])].map(f => readFileSync(f, 'utf8')).join('\n');
describe('Crear campaña (src/vistas/campanas.js y src/vistas/campanas/)', () => {
  const js = codigoDeCampanas();
  it('no cita B.emv_imp, B.imp_seg_* ni B.activacion', () => {
    expect(js.match(/\bB\.(emv_imp|imp_seg_\w+|activacion)\b/g) || []).toEqual([]);
  });
  it('arma la nota, los mensajes y el pie con CFG y CFG_DEF', () => {
    expect(js).toMatch(/notaComoSeCalcula\(B, CFG, CFG_DEF/);
    expect(js).toMatch(/msgsProyectar\(\{[^}]*cfg: CFG, def: CFG_DEF/);
    expect(js).toMatch(/pieProyeccion\(B, CFG, CFG_DEF\)/);
  });
});
