import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fechasRepartidas, planDesdeInvitacion, estadoPlan, vencidasDe, textoEstadoPlan, planDeCampana, planDeCreador,
  cuentasDelPlan, redDeFormato, moverFecha, piezasPlanDelMes, queArmarPlan, queFechaPlan, queQuitarPieza, queAgregarPieza,
  ordenarPlan, moverFechasPlan, queMoverFechas, deshacerCreadas } from './plan.js';
import { FORMATOS } from './brief.js';

const camp = { id: 'c1', desde: '2027-03-01', hasta: '2027-03-31', plataformas: ['INSTA', 'TIK_TOK'], formatos: ['Reel'] };
const persona = (id, extra = {}) => ({ id, u: id, ...extra });

describe('fechasRepartidas', () => {
  test('reparte n fechas parejo dentro del período, sin la primera ni la última', () => {
    expect(fechasRepartidas('2027-03-01', '2027-03-31', 1)).toEqual(['2027-03-16']);
    expect(fechasRepartidas('2027-03-01', '2027-03-31', 3)).toEqual(['2027-03-09', '2027-03-16', '2027-03-24']);
  });
  test('un período de un día: todas ese día', () => {
    expect(fechasRepartidas('2027-03-05', '2027-03-05', 2)).toEqual(['2027-03-05', '2027-03-05']);
  });
  test('sin fechas en la campaña (o malas): sin fecha', () => {
    expect(fechasRepartidas(null, '2027-03-31', 2)).toEqual([null, null]);
    expect(fechasRepartidas('2027-03-01', null, 1)).toEqual([null]);
    expect(fechasRepartidas('2027-02-31', '2027-03-31', 1)).toEqual([null]);
    expect(fechasRepartidas('2027-03-31', '2027-03-01', 1)).toEqual([null]);
  });
  test('cero piezas: nada', () => {
    expect(fechasRepartidas('2027-03-01', '2027-03-31', 0)).toEqual([]);
  });
});

describe('redDeFormato', () => {
  test('el formato que es de una red, va a esa red', () => {
    expect(redDeFormato('Reel', ['TIK_TOK'])).toBe('INSTA');
    expect(redDeFormato('Story', [])).toBe('INSTA');
    expect(redDeFormato('Video TikTok', ['INSTA'])).toBe('TIK_TOK');
    expect(redDeFormato('Short', [])).toBe('YOUTUBE');
  });
  test('un Post o un Live: la red si hay una sola; si no, sin decir', () => {
    expect(redDeFormato('Post', ['TWEET'])).toBe('TWEET');
    expect(redDeFormato('Post', ['INSTA', 'TWEET'])).toBe(null);
    expect(redDeFormato('Live', [])).toBe(null);
  });
});

describe('planDesdeInvitacion', () => {
  const creadores = [
    { p: persona('ana'), h: { estado: 'acepto', piezas_por_formato: { Reel: 2, Story: 1 } } },
    { p: persona('beto'), h: { estado: 'invitado', piezas_por_formato: { Post: 1 }, redes_seguir: ['INSTA'] } },
    { p: persona('caro'), h: { estado: 'rechazo', piezas_por_formato: { Reel: 1 } } },
    { p: persona('dani'), h: { estado: 'acepto', piezas_por_formato: {} } },
  ];
  test('una fila por pieza de lo pedido en la invitación, con las fechas repartidas', () => {
    const plan = planDesdeInvitacion(creadores, camp);
    const ana = plan.filter(f => f.persona_id === 'ana');
    expect(ana).toEqual([
      { campana_id: 'c1', persona_id: 'ana', red: 'INSTA', formato: 'Reel', fecha: '2027-03-09', orden: 0 },
      { campana_id: 'c1', persona_id: 'ana', red: 'INSTA', formato: 'Reel', fecha: '2027-03-16', orden: 1 },
      { campana_id: 'c1', persona_id: 'ana', red: 'INSTA', formato: 'Story', fecha: '2027-03-24', orden: 2 },
    ]);
    expect(plan.filter(f => f.persona_id === 'beto')).toEqual([
      { campana_id: 'c1', persona_id: 'beto', red: 'INSTA', formato: 'Post', fecha: '2027-03-16', orden: 0 },
    ]);
  });
  test('nunca a quien no aceptó, ni a quien no tiene piezas pedidas', () => {
    const plan = planDesdeInvitacion(creadores, camp);
    expect(plan.some(f => f.persona_id === 'caro')).toBe(false);
    expect(plan.some(f => f.persona_id === 'dani')).toBe(false);
    expect(plan).toHaveLength(4);
  });
  test('quien ya publicó también: su publicación se vincula sola al crear', () => {
    const plan = planDesdeInvitacion([{ p: persona('eli'), h: { estado: 'publico', piezas_por_formato: { Reel: 1 } } }], camp);
    expect(plan).toHaveLength(1);
  });
  test('quien ya tiene piezas comprometidas en esta campaña no se repite', () => {
    const plan = planDesdeInvitacion(creadores, camp, [{ campana_id: 'c1', persona_id: 'ana', formato: 'Reel' }]);
    expect(plan.some(f => f.persona_id === 'ana')).toBe(false);
    const otra = planDesdeInvitacion(creadores, camp, [{ campana_id: 'otra', persona_id: 'ana', formato: 'Reel' }]);
    expect(otra.some(f => f.persona_id === 'ana')).toBe(true);
  });
  test('una persona fundida cuenta con cualquiera de sus ids', () => {
    const fundida = [{ p: persona('f1', { ids: ['f1', 'f2'] }), h: { estado: 'acepto', piezas_por_formato: { Reel: 1 } } }];
    expect(planDesdeInvitacion(fundida, camp, [{ campana_id: 'c1', persona_id: 'f2', formato: 'Reel' }])).toEqual([]);
  });
  test('sin fechas en la campaña, las piezas van sin fecha', () => {
    const plan = planDesdeInvitacion(creadores.slice(0, 1), { ...camp, desde: null, hasta: null });
    expect(plan.map(f => f.fecha)).toEqual([null, null, null]);
  });
  test('una invitación con piezas pero sin formatos usa el primer formato del brief', () => {
    const plan = planDesdeInvitacion([{ p: persona('gabi'), h: { estado: 'acepto', piezas_por_formato: {}, pub: 2 } }], camp);
    expect(plan.map(f => f.formato)).toEqual(['Reel', 'Reel']);
  });
  test('una fila del export (sin piezas_por_formato) no arma nada: sus piezas son las publicadas', () => {
    expect(planDesdeInvitacion([{ p: persona('hugo'), h: { act: 1, pub: 3 } }], camp)).toEqual([]);
  });
  test('un formato que no es del brief no se arma', () => {
    expect(planDesdeInvitacion([{ p: persona('ines'), h: { estado: 'acepto', piezas_por_formato: { Pin: 2 } } }], camp)).toEqual([]);
  });
});

describe('estadoPlan y vencidasDe', () => {
  const hoy = '2027-03-10';
  test('publicada si tiene su publicación', () => {
    expect(estadoPlan({ estado: 'publicada', pieza_id: 5, fecha: '2027-03-01' }, hoy)).toBe('publicada');
  });
  test('pendiente: vencida, hoy, próxima o sin fecha', () => {
    expect(estadoPlan({ estado: 'pendiente', fecha: '2027-03-07' }, hoy)).toBe('vencida');
    expect(estadoPlan({ estado: 'pendiente', fecha: '2027-03-10' }, hoy)).toBe('hoy');
    expect(estadoPlan({ estado: 'pendiente', fecha: '2027-03-11' }, hoy)).toBe('proxima');
    expect(estadoPlan({ estado: 'pendiente', fecha: null }, hoy)).toBe('sin_fecha');
  });
  test('vencidasDe: solo las pendientes cuya fecha pasó', () => {
    const plan = [
      { id: 1, estado: 'pendiente', fecha: '2027-03-01' },
      { id: 2, estado: 'publicada', pieza_id: 9, fecha: '2027-03-01' },
      { id: 3, estado: 'pendiente', fecha: '2027-03-10' },
      { id: 4, estado: 'pendiente', fecha: null },
    ];
    expect(vencidasDe(plan, hoy).map(f => f.id)).toEqual([1]);
  });
  test('el texto nombra el estado, no solo el color', () => {
    expect(textoEstadoPlan({ estado: 'pendiente', fecha: '2027-03-07' }, hoy)).toBe('Vencida hace 3 días');
    expect(textoEstadoPlan({ estado: 'pendiente', fecha: '2027-03-09' }, hoy)).toBe('Vencida ayer');
    expect(textoEstadoPlan({ estado: 'pendiente', fecha: '2027-03-10' }, hoy)).toBe('Vence hoy');
    expect(textoEstadoPlan({ estado: 'pendiente', fecha: '2027-03-20' }, hoy)).toBe('Pendiente');
    expect(textoEstadoPlan({ estado: 'pendiente', fecha: null }, hoy)).toBe('Pendiente · sin fecha');
    expect(textoEstadoPlan({ estado: 'publicada', pieza_id: 1, fecha: null }, hoy)).toBe('Publicada');
  });
});

describe('planDeCampana, planDeCreador y cuentasDelPlan', () => {
  const plan = [
    { id: 3, campana_id: 'c1', persona_id: 'a', formato: 'Story', fecha: '2027-03-20', orden: 2, estado: 'pendiente' },
    { id: 1, campana_id: 'c1', persona_id: 'a', formato: 'Reel', fecha: '2027-03-05', orden: 0, estado: 'publicada', pieza_id: 7 },
    { id: 2, campana_id: 'c1', persona_id: 'b2', formato: 'Reel', fecha: null, orden: 0, estado: 'pendiente' },
    { id: 4, campana_id: 'c2', persona_id: 'a', formato: 'Reel', fecha: '2027-03-01', orden: 0, estado: 'pendiente' },
  ];
  test('las de la campaña, por fecha (sin fecha al final)', () => {
    expect(planDeCampana(plan, 'c1').map(f => f.id)).toEqual([1, 3, 2]);
  });
  test('las de un creador, también si es una fundida', () => {
    expect(planDeCreador(plan, persona('a'), 'c1').map(f => f.id)).toEqual([1, 3]);
    expect(planDeCreador(plan, persona('b1', { ids: ['b1', 'b2'] }), 'c1').map(f => f.id)).toEqual([2]);
  });
  test('ordenarPlan: por fecha, después por orden e id', () => {
    expect(ordenarPlan([{ id: 2, fecha: null, orden: 0 }, { id: 1, fecha: '2027-03-02', orden: 1 }, { id: 5, fecha: '2027-03-02', orden: 0 }])
      .map(f => f.id)).toEqual([5, 1, 2]);
  });
  test('cuántas, publicadas y vencidas', () => {
    expect(cuentasDelPlan(planDeCampana(plan, 'c1'), '2027-03-25')).toEqual({ total: 3, publicadas: 1, vencidas: 1 });
  });
});

describe('moverFecha', () => {
  test('suma o resta días a una fecha', () => {
    expect(moverFecha('2027-03-30', 3)).toBe('2027-04-02');
    expect(moverFecha('2027-03-01', -1)).toBe('2027-02-28');
  });
  test('sin fecha sigue sin fecha', () => {
    expect(moverFecha(null, 3)).toBe(null);
  });
});

describe('moverFechasPlan (Mover fechas… con la selección de S83)', () => {
  const plan = [
    { id: 1, campana_id: 'c1', persona_id: 'a', formato: 'Reel', fecha: '2027-03-30' },
    { id: 2, campana_id: 'c1', persona_id: 'a', formato: 'Story', fecha: null },
    { id: 3, campana_id: 'c1', persona_id: 'b', formato: 'Reel', fecha: '2027-03-05' },
  ];
  test('a las elegidas con fecha les suma o resta días; las sin fecha se saltan', () => {
    expect(moverFechasPlan(plan, ['1', '2'], 3)).toEqual([{ id: 1, antes: '2027-03-30', despues: '2027-04-02' }]);
    expect(moverFechasPlan(plan, [1, 3], -7)).toEqual([
      { id: 1, antes: '2027-03-30', despues: '2027-03-23' }, { id: 3, antes: '2027-03-05', despues: '2027-02-26' }]);
  });
  test('cero días o un número que no es entero: nada', () => {
    expect(moverFechasPlan(plan, ['1'], 0)).toEqual([]);
    expect(moverFechasPlan(plan, ['1'], Number.NaN)).toEqual([]);
    expect(moverFechasPlan(plan, ['1'], 1.5)).toEqual([]);
  });
  test('cómo se nombra en Deshacer', () => {
    expect(queMoverFechas(3, 2)).toBe('mover 3 fechas 2 días después');
    expect(queMoverFechas(1, -1)).toBe('mover 1 fecha 1 día antes');
  });
});

describe('piezasPlanDelMes', () => {
  test('cuántas piezas comprometidas hay cada día del mes, por campaña, y si alguna venció', () => {
    const plan = [
      { campana_id: 'c1', fecha: '2027-03-05', estado: 'pendiente' },
      { campana_id: 'c1', fecha: '2027-03-05', estado: 'publicada', pieza_id: 1 },
      { campana_id: 'c1', fecha: '2027-03-20', estado: 'pendiente' },
      { campana_id: 'c1', fecha: '2027-04-01', estado: 'pendiente' },
      { campana_id: 'c1', fecha: null, estado: 'pendiente' },
      { campana_id: 'c2', fecha: '2027-03-05', estado: 'pendiente' },
    ];
    const r = piezasPlanDelMes(plan, { anio: 2027, mes: 3 }, '2027-03-10');
    expect(r.get('c1')).toEqual([{ dia: 5, n: 2, vencidas: 1 }, { dia: 20, n: 1, vencidas: 0 }]);
    expect(r.get('c2')).toEqual([{ dia: 5, n: 1, vencidas: 1 }]);
  });
});

describe('cómo se nombra en Deshacer', () => {
  test('frases cortas', () => {
    expect(queArmarPlan(6)).toBe('armar 6 piezas comprometidas');
    expect(queArmarPlan(1)).toBe('armar 1 pieza comprometida');
    expect(queFechaPlan('ana', 'Reel')).toBe('fecha del Reel de @ana');
    expect(queQuitarPieza('@ana', 'Story')).toBe('quitar el Story de @ana');
    expect(queAgregarPieza('ana', 'Post')).toBe('agregar un Post a @ana');
  });
});

describe('la base acepta los mismos formatos que el brief', () => {
  test('el check de piezas_plan.formato es FORMATOS', () => {
    const dir = new URL('../../supabase/migrations/', import.meta.url);
    const archivo = readdirSync(dir).find(f => f.endsWith('_piezas_plan.sql'));
    expect(archivo).toBeTruthy();
    const sql = readFileSync(new URL(String(archivo), dir), 'utf8');
    const m = sql.match(/check \(formato in \(([^)]*)\)\)/);
    expect(m).not.toBeNull();
    const enBase = /** @type {RegExpMatchArray} */ (m)[1].split(',').map(s => s.trim().replace(/^'|'$/g, ''));
    expect(enBase).toEqual([...FORMATOS]);
  });
});

// S111 (BUG-1): el Deshacer de "Armar" y "Agregar pieza" quita solo las piezas que siguen como se crearon
// (quitar_piezas_creadas) y dice cuántas se quedan y por qué.
describe('deshacerCreadas', () => {
  const de = (...motivos) => motivos.map((motivo, i) => ({ id: i + 1, motivo }));
  test('todas seguían como se crearon: se quitan todas, sin nada que decir', () => {
    expect(deshacerCreadas(de(null, null, null))).toEqual({ fuera: [1, 2, 3], quitadas: 3, nota: '' });
  });
  test('se quita 1 y se quedan 3, cada una con su motivo', () => {
    expect(deshacerCreadas(de('revision', 'comentarios', 'publicada', null))).toEqual({ fuera: [4], quitadas: 1,
      nota: 'Se quitó 1. Quedan 3 piezas: 1 publicada, 1 aprobada o en revisión y 1 con comentarios.' });
  });
  test('un solo motivo se dice sin lista, en singular o plural', () => {
    expect(deshacerCreadas(de(null, null, 'publicada')).nota).toBe('Se quitaron 2. Queda 1 pieza publicada.');
    expect(deshacerCreadas(de(null, 'revision', 'revision')).nota).toBe('Se quitó 1. Quedan 2 piezas aprobadas o en revisión.');
    expect(deshacerCreadas(de(null, 'borrador')).nota).toBe('Se quitó 1. Queda 1 pieza con borrador.');
  });
  test('no se quitó ninguna: lo dice de todas', () => {
    expect(deshacerCreadas(de('comentarios'))).toEqual({ fuera: [], quitadas: 0, nota: 'Queda la pieza con comentarios.' });
    expect(deshacerCreadas(de('publicada', 'publicada', 'comentarios')).nota)
      .toBe('Quedan las 3 piezas: 2 publicadas y 1 con comentarios.');
  });
  test('las que ya no estaban salen de la vista y no cuentan', () => {
    expect(deshacerCreadas(de('no_esta', null, 'publicada'))).toEqual({ fuera: [1, 2], quitadas: 1,
      nota: 'Se quitó 1. Queda 1 pieza publicada.' });
    expect(deshacerCreadas(de('no_esta', 'no_esta'))).toEqual({ fuera: [1, 2], quitadas: 0, nota: '' });
  });
  test('sin respuesta, nada', () => {
    expect(deshacerCreadas(/** @type {any} */ (null))).toEqual({ fuera: [], quitadas: 0, nota: '' });
  });
});
