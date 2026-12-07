import { describe, it, expect } from 'vitest';
import {
  reporteFinal, piezasDeCampanaEnMemoria, kpisTexto, docReporte, entradaPublica, fmtNum, fmtPesos, fmtPct, fmtFecha,
  periodoTxt, avance, tituloArchivo, MAX_MEJORES,
} from './reporte-final.js';
import { cifrasDeCampana, creadoresDeCampana } from './seguimiento.js';
import { filasSheet, laminas } from './exportar-reporte.js';
import { agruparPersonas } from './personas.js';

// Todo sintético.
const CAMP = { id: 'c1', nombre: 'Campaña Prueba', cliente: 'Marca X', desde: '2026-10-01', hasta: '2026-10-31',
  objetivo: 'Dar a conocer el producto', plataformas: ['INSTA', 'TIK_TOK'], formatos: ['Reel'], keywords: ['otoño'] };

const pieza = (o) => ({ tipo: 'reel', network: 'INSTA', fecha: '2026-10-10', cid: 'c1', origen: 'radar', ...o });

// tres creadores: uno del export (con cifras medidas), dos invitados desde el Radar (con piezas registradas)
const personas = () => [
  { id: 'p1', u: 'ana_sint', seg: 12000, redes: ['INSTA'],
    hist: [{ cid: 'c1', c: 'Campaña Prueba', act: 1, pub: 2, imp: 5000, emv: 100000 }] },
  { id: 'p2', u: 'beto_sint', seg: 50000, redes: ['TIK_TOK'],
    hist: [{ cid: 'c1', c: 'Campaña Prueba', act: 0, pub: 0, imp: 0, emv: 0, estado: 'publico', piezas_por_formato: { Reel: 2 } }],
    top_posts: [
      pieza({ link: 'https://x.test/a', impresiones: 20000, reach: 15000, er: 0.05, emv_clp: 300000, network: 'TIK_TOK' }),
      pieza({ link: 'https://x.test/b', impresiones: 1000, reach: 800, er: 0.02, emv_clp: 15000, network: 'TIK_TOK' }),
    ] },
  { id: 'p3', u: 'carla_sint', seg: 3000, redes: ['INSTA'],
    hist: [{ cid: 'c1', c: 'Campaña Prueba', act: 0, pub: 0, imp: 0, emv: 0, estado: 'acepto', piezas_por_formato: { Reel: 1 } }],
    top_posts: [
      pieza({ link: 'https://x.test/c', impresiones: 4000, reach: null, er: 0.09, emv_clp: 300000 }),
      // otra campaña: no cuenta
      pieza({ link: 'https://x.test/z', impresiones: 9e6, er: 0.5, emv_clp: 9e9, cid: 'otra' }),
    ] },
  { id: 'p4', u: 'fuera', hist: [{ cid: 'otra', c: 'Otra' }] },
];

const armar = (P = personas()) => reporteFinal({ campana: CAMP, creadores: creadoresDeCampana(P, CAMP),
  piezas: piezasDeCampanaEnMemoria(P, CAMP.id) });

describe('reporteFinal', () => {
  it('las cifras son las de la vista de la campaña (cifrasDeCampana): EMV, impresiones, piezas y creadores', () => {
    const P = personas();
    const k = cifrasDeCampana(P, CAMP);
    const r = armar(P);
    expect(r.kpis.emv).toBe(k.emv);
    expect(r.kpis.impresiones).toBe(k.alcance);
    expect(r.kpis.piezas).toBe(k.piezas);
    expect(r.kpis.comprometidas).toBe(k.comprometidas);
    expect(r.kpis.activos).toBe(k.publicaron);
    expect(r.kpis.invitados).toBe(k.invitados);
    expect(r.kpis).toMatchObject({ emv: 715000, impresiones: 30000, piezas: 5, comprometidas: 3, activos: 2, invitados: 3, aceptaron: 3 });
  });
  it('S87: con piezas comprometidas, las comprometidas son las del plan (como la vista); sin plan, igual que antes', () => {
    const P = personas();
    const plan = [1, 2, 3].map(i => ({ campana_id: 'c1', persona_id: 'p3', formato: 'Reel', orden: i }));
    const r = reporteFinal({ campana: CAMP, creadores: creadoresDeCampana(P, CAMP), piezas: piezasDeCampanaEnMemoria(P, CAMP.id), plan });
    expect(r.kpis.comprometidas).toBe(cifrasDeCampana(P, CAMP, plan).comprometidas);
    expect(r.kpis.comprometidas).toBe(5);
    expect(r.creadores.find(c => c.id === 'p3')?.comprometidas).toBe(3);
    const sinPlan = reporteFinal({ campana: CAMP, creadores: creadoresDeCampana(P, CAMP), piezas: piezasDeCampanaEnMemoria(P, CAMP.id),
      plan: [{ campana_id: 'otra', persona_id: 'p3', formato: 'Reel' }] });
    expect(sinPlan).toEqual(armar(P));
  });

  it('S61 (H-bug 10): la pieza registrada de un creador que el export ya midió no se suma a las cifras', () => {
    const P = personas();
    P[0].top_posts = [pieza({ link: 'https://x.test/medida', impresiones: 7000, emv_clp: 50000 })];
    const r = armar(P);
    expect(r.kpis).toMatchObject({ emv: 715000, impresiones: 30000, piezas: 5 });
    expect(r.creadores.find(c => c.id === 'p1')).toMatchObject({ piezas: 2, impresiones: 5000, emv: 100000 });
  });

  it('alcance: la suma de las piezas medidas; ER: el promedio de las piezas con ER', () => {
    const r = armar();
    expect(r.kpis.alcance).toBe(15800);
    expect(r.kpis.er).toBeCloseTo((0.05 + 0.02 + 0.09) / 3);
  });

  it('los mejores contenidos: por EMV y, a igual EMV, por ER; con su link y su creador; máximo 6', () => {
    const r = armar();
    expect(r.mejores.map(m => m.link)).toEqual(['https://x.test/c', 'https://x.test/a', 'https://x.test/b']);
    expect(r.mejores[0]).toMatchObject({ u: 'carla_sint', emv: 300000, er: 0.09, red: 'INSTA', tipo: 'reel' });
    const P = personas();
    P[1].top_posts = Array.from({ length: 9 }, (_, i) => pieza({ link: `https://x.test/n${i}`, emv_clp: i * 10 }));
    expect(armar(P).mejores).toHaveLength(MAX_MEJORES);
    expect(armar(P).mejores[0].emv).toBe(300000);
  });

  it('una pieza sin EMV ni ER no es un "mejor contenido"; sin EMV va después de las que tienen', () => {
    const P = personas();
    P[1].top_posts = [pieza({ link: 'https://x.test/sin' }), pieza({ link: 'https://x.test/er', er: 0.4 }),
      pieza({ link: 'https://x.test/emv', emv_clp: 1 })];
    P[2].top_posts = [];
    expect(armar(P).mejores.map(m => m.link)).toEqual(['https://x.test/emv', 'https://x.test/er']);
  });

  it('la tabla por creador suma lo mismo que la campaña y va por EMV', () => {
    const r = armar();
    expect(r.creadores.map(c => c.u)).toEqual(['beto_sint', 'carla_sint', 'ana_sint']);
    const tot = f => r.creadores.reduce((a, c) => a + (c[f] || 0), 0);
    expect(tot('emv')).toBe(r.kpis.emv);
    expect(tot('impresiones')).toBe(r.kpis.impresiones);
    expect(tot('piezas')).toBe(r.kpis.piezas);
    expect(r.creadores[0]).toMatchObject({ estado: 'publico', piezas: 2, comprometidas: 2, emv: 315000, redes: ['TIK_TOK'] });
    expect(r.creadores[2]).toMatchObject({ estado: 'publico', piezas: 2, comprometidas: 0, er: null });
  });

  it('2026-11-17: quien no aceptó y no tiene nada medido no sale en la tabla ni cuenta como invitado', () => {
    const P = personas();
    P.push({ id: 'p5', u: 'dani_sint', seg: 8000, redes: ['INSTA'],
      hist: [{ cid: 'c1', c: 'Campaña Prueba', act: 0, pub: 0, imp: 0, emv: 0, estado: 'rechazo', piezas_por_formato: { Reel: 4 } }] });
    const r = armar(P);
    expect(r.creadores.map(c => c.u)).not.toContain('dani_sint');
    expect(r.kpis).toMatchObject({ invitados: 3, comprometidas: 3, aceptaron: 3, emv: 715000 });
    expect(r.kpis.invitados).toBe(cifrasDeCampana(P, CAMP).invitados);
  });

  it('2026-11-17: quien quedó en "No aceptó" con algo medido sigue en la tabla (lo medido suma) con su estado', () => {
    const P = personas();
    P.push({ id: 'p5', u: 'dani_sint', seg: 8000, redes: ['INSTA'],
      hist: [{ cid: 'c1', c: 'Campaña Prueba', act: 1, pub: 1, imp: 700, emv: 9000, estado: 'rechazo' }] });
    const r = armar(P);
    expect(r.creadores.find(c => c.u === 'dani_sint')).toMatchObject({ estado: 'rechazo', piezas: 1, emv: 9000 });
    expect(r.kpis).toMatchObject({ invitados: 3, emv: 724000 });
    const fila = docReporte(r).secciones[2].tabla.filas.find(f => f[0] === '@dani_sint');
    expect(fila[2]).toBe('No aceptó');
  });

  it('el brief: objetivo, fechas, cliente y listas limpias', () => {
    expect(armar().brief).toEqual({ nombre: 'Campaña Prueba', cliente: 'Marca X', desde: '2026-10-01', hasta: '2026-10-31',
      objetivo: 'Dar a conocer el producto', plataformas: ['INSTA', 'TIK_TOK'], formatos: ['Reel'], keywords: ['otoño'] });
    const r = reporteFinal({ campana: { nombre: 'X', objetivo: '  ', plataformas: 'no', formatos: null }, creadores: [], piezas: [] });
    expect(r.brief).toMatchObject({ cliente: null, objetivo: null, plataformas: [], formatos: [], keywords: [] });
  });

  it('sin creadores ni piezas: todo en null ("—"), nada se inventa', () => {
    const r = reporteFinal({ campana: { nombre: 'Vacía' }, creadores: [], piezas: [] });
    expect(r.kpis).toEqual({ emv: null, impresiones: null, alcance: null, er: null, piezas: null, comprometidas: 0,
      activos: 0, aceptaron: 0, invitados: 0 });
    expect(r.mejores).toEqual([]);
    expect(kpisTexto(r.kpis).map(c => c.valor)).toEqual(['—', '—', '—', '—', '—', '0']);
  });
});

describe('formatos', () => {
  it('números, pesos, porcentajes y fechas a la chilena', () => {
    expect(fmtNum(1234567.4)).toBe('1.234.567');
    expect(fmtNum(null)).toBe('—');
    expect(fmtPesos(715000)).toBe('$715.000');
    expect(fmtPct(0.0533)).toBe('5,3%');
    expect(fmtFecha('2026-10-01')).toBe('1 de octubre de 2026');
    expect(fmtFecha(null)).toBe('');
    expect(periodoTxt({ desde: '2026-10-01', hasta: '2026-10-31' })).toBe('1 de octubre de 2026 al 31 de octubre de 2026');
    expect(periodoTxt({ desde: null, hasta: null })).toBe('sin período declarado');
  });
  it('kpisTexto: seis cifras con su nota', () => {
    const t = kpisTexto(armar().kpis);
    expect(t.map(c => c.etiqueta)).toEqual(['EMV', 'Impresiones', 'Alcance', 'ER', 'Piezas publicadas', 'Creadores activos']);
    expect(t.find(c => c.clave === 'piezas')).toMatchObject({ valor: '5', nota: 'de 3 comprometidas' });
    expect(t.find(c => c.clave === 'creadores')).toMatchObject({ valor: '2', nota: 'de 3 invitados' });
  });
  // Auditoría (hueco-entregables-al-cliente-4): el alcance es la suma del de cada pieza (quien vio dos piezas cuenta
  // dos veces). La nota sale en pantalla, en /p/reporte, en el PDF, el .xlsx y el .pptx: no puede prometer personas únicas.
  it('kpisTexto: la nota del alcance dice que es una suma por pieza, no personas únicas', () => {
    const nota = kpisTexto(armar().kpis).find(c => c.clave === 'alcance')?.nota;
    expect(nota).toContain('no son personas únicas');
    expect(nota).not.toContain('cuentas únicas');
  });
  it('avance: la parte cumplida, con tope', () => {
    expect(avance(2, 4)).toBe(0.5);
    expect(avance(9, 4)).toBe(1);
    expect(avance(null, 4)).toBe(0);
    expect(avance(3, 0)).toBeNull();
  });
  it('tituloArchivo', () => expect(tituloArchivo('Mi campaña', '2026-11-05')).toBe('Reporte final Mi campaña 2026-11-05'));
});

describe('docReporte (Excel, Google Sheets y Slides)', () => {
  it('título, cifras y las tres secciones; las cifras quedan como número en la planilla', () => {
    const d = docReporte(armar());
    expect(d.titulo).toBe('Reporte final · Campaña Prueba');
    expect(d.sub).toContain('Marca X');
    expect(d.secciones.map(s => s.titulo)).toEqual(['Brief', 'Mejores contenidos', 'Por creador']);
    expect(d.secciones[0].parrafos[0]).toBe('Objetivo: Dar a conocer el producto');
    expect(d.secciones[1].tabla.filas[0]).toEqual(['1', '@carla_sint', 'Instagram', 'Reel', '4.000', '9,0%', '$300.000', 'https://x.test/c']);
    const filas = filasSheet(d);
    const emv = filas.find(f => f[0]?.value === 'EMV');
    expect(emv[1]).toMatchObject({ value: 715000, type: Number });
    expect(laminas(d)[0]).toMatchObject({ tipo: 'portada', titulo: d.titulo });
    // para las láminas: cada tabla reparte todo el ancho, '#' angosta, y el link de Mejores contenidos es un vínculo
    for (const s of d.secciones.filter(x => x.tabla)) {
      expect(s.tabla.anchos).toHaveLength(s.tabla.cols.length);
      expect(s.tabla.anchos.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    }
    expect(d.secciones[1].tabla.anchos[0]).toBeLessThan(0.1);
    expect(d.secciones[1].tabla.vinculos).toEqual(d.secciones[1].tabla.cols.map(c => c === 'Link'));
  });
});

describe('entradaPublica (lo que manda la RPC reporte_publico)', () => {
  it('da las mismas cifras que el Radar con los mismos datos', () => {
    const P = personas();
    const radar = armar(P);
    // lo que devolvería la RPC para esos datos: sin ids de la base, cada creador con un número
    const rpc = {
      campana: { nombre: CAMP.nombre, cliente: CAMP.cliente, desde: CAMP.desde, hasta: CAMP.hasta, objetivo: CAMP.objetivo,
        plataformas: CAMP.plataformas, formatos: CAMP.formatos, keywords: CAMP.keywords },
      creadores: [
        { n: 1, usuario: 'ana_sint', seg: 12000, redes: ['INSTA'], activado: true, piezas: 2, impresiones: 5000, emv: 100000, estado: null, piezas_por_formato: null },
        { n: 2, usuario: 'beto_sint', seg: 50000, redes: ['TIK_TOK'], activado: false, piezas: 0, impresiones: 0, emv: 0, estado: 'publico', piezas_por_formato: { Reel: 2 } },
        { n: 3, usuario: 'carla_sint', seg: 3000, redes: ['INSTA'], activado: false, piezas: 0, impresiones: 0, emv: 0, estado: 'acepto', piezas_por_formato: { Reel: 1 } },
      ],
      piezas: [
        { n: 2, usuario: 'beto_sint', red: 'TIK_TOK', tipo: 'reel', fecha: '2026-10-10', link: 'https://x.test/a', impresiones: 20000, alcance: 15000, er: 0.05, emv: 300000, origen: 'radar' },
        { n: 2, usuario: 'beto_sint', red: 'TIK_TOK', tipo: 'reel', fecha: '2026-10-10', link: 'https://x.test/b', impresiones: 1000, alcance: 800, er: 0.02, emv: 15000, origen: 'radar' },
        { n: 3, usuario: 'carla_sint', red: 'INSTA', tipo: 'reel', fecha: '2026-10-10', link: 'https://x.test/c', impresiones: 4000, alcance: null, er: 0.09, emv: 300000, origen: 'radar' },
      ],
    };
    const pub = reporteFinal(entradaPublica(rpc));
    expect(pub.kpis).toEqual(radar.kpis);
    expect(kpisTexto(pub.kpis)).toEqual(kpisTexto(radar.kpis));
    const sin = (o, k) => { const c = { ...o }; delete c[k]; return c; };
    expect(pub.mejores.map(m => sin(m, 'persona_id'))).toEqual(radar.mejores.map(m => sin(m, 'persona_id')));
    expect(pub.creadores.map(c => sin(c, 'id'))).toEqual(radar.creadores.map(c => sin(c, 'id')));
    expect(pub.brief).toEqual(radar.brief);
  });
  it('tolera una respuesta vacía', () => {
    expect(reporteFinal(entradaPublica(null)).kpis.invitados).toBe(0);
  });

  it('S63 (H-bug 6): una persona con una fila por red es un solo creador, como en el Radar', () => {
    // dos plantillas del mismo usuario (Instagram y TikTok), cada una con su fila de la campaña importada
    const plantillas = [
      { id: 'f1', u: 'Dani_Sint', sc: 0, seg: 8000, cuentas: [{ red: 'INSTA', u: 'dani_sint', seg: 8000 }],
        hist: [{ cid: 'c1', c: 'Campaña Prueba', act: 1, pub: 2, imp: 3000, emv: 40000 }] },
      { id: 'f2', u: '@dani_sint', sc: 0, seg: 2000, cuentas: [{ red: 'TIK_TOK', u: 'dani_sint', seg: 2000 }],
        hist: [{ cid: 'c1', c: 'Campaña Prueba', act: 0, pub: 1, imp: 500, emv: 6000 }],
        top_posts: [pieza({ link: 'https://x.test/d', impresiones: 900, reach: 700, er: 0.04, emv_clp: 9000, network: 'TIK_TOK' })] },
      { id: 'g1', u: 'eli_sint', sc: 0, seg: 1000, redes: ['INSTA'], cuentas: [{ red: 'INSTA', u: 'eli_sint', seg: 1000 }],
        hist: [{ cid: 'c1', c: 'Campaña Prueba', act: 0, pub: 0, imp: 0, emv: 0 }] },
    ];
    const P = agruparPersonas(plantillas);
    const radar = armar(P);
    expect(radar.kpis.invitados).toBe(2);
    // lo que mandaba la RPC antes de S63: una fila por persona de la base
    const rpc = {
      campana: { nombre: CAMP.nombre, cliente: CAMP.cliente, desde: CAMP.desde, hasta: CAMP.hasta, objetivo: CAMP.objetivo,
        plataformas: CAMP.plataformas, formatos: CAMP.formatos, keywords: CAMP.keywords },
      creadores: [
        { n: 1, usuario: '@dani_sint', seg: 2000, redes: ['TIK_TOK'], activado: false, piezas: 1, impresiones: 500, emv: 6000, estado: null, piezas_por_formato: null },
        { n: 2, usuario: 'Dani_Sint', seg: 8000, redes: ['INSTA'], activado: true, piezas: 2, impresiones: 3000, emv: 40000, estado: null, piezas_por_formato: null },
        { n: 3, usuario: 'eli_sint', seg: 1000, redes: ['INSTA'], activado: false, piezas: 0, impresiones: 0, emv: 0, estado: null, piezas_por_formato: null },
      ],
      piezas: [
        { n: 1, usuario: '@dani_sint', red: 'TIK_TOK', tipo: 'reel', fecha: '2026-10-10', link: 'https://x.test/d', impresiones: 900, alcance: 700, er: 0.04, emv: 9000, origen: 'radar' },
      ],
    };
    const pub = reporteFinal(entradaPublica(rpc));
    expect(pub.kpis).toEqual(radar.kpis);
    const sin = (o, k) => { const c = { ...o }; delete c[k]; return c; };
    expect(pub.creadores.map(c => sin(c, 'id'))).toEqual(radar.creadores.map(c => sin(c, 'id')));
    expect(pub.mejores.map(m => sin(m, 'persona_id'))).toEqual(radar.mejores.map(m => sin(m, 'persona_id')));
  });
});
