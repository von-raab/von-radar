// La carga completa (leer, planear, escribir y verificar) contra una base en memoria, con el fixture sintético.
// Lo que una base en memoria no puede probar (tipos de Postgres, triggers, RLS, la Data API) lo prueba el job
// `importador` de la CI contra un Supabase local.
import { describe, test, expect } from 'vitest';
import { importar } from './cargar.js';
import { crearBaseMemoria } from './memoria.js';
import { crearFixture, ESPERADO, CAMBIOS_VARIANTE_1, VARIANTE_1 } from './fixtures/sintetico.js';
import { TABLAS, TABLAS_EN_ORDEN } from './tablas.js';

const suma = (plan, campo) => Object.values(plan).reduce((a, f) => a + f[campo], 0);
const conteos = (plan, campo) => Object.fromEntries(TABLAS_EN_ORDEN.map(n => [n, plan[n][campo]]));
const cuantas = base => Object.fromEntries(Object.entries(base.tablas).map(([n, f]) => [n, f.length]));
const escrituras = base => base.escrituras.upsert + base.escrituras.insertar + base.escrituras.actualizar;
// COD-2 (S116): el fixture se importa una sola vez por archivo y cada test parte de una copia (antes, 48 veces).
/** @type {any} */
let fotoCargada = null;
/** Una base en memoria con el fixture ya importado una vez (una copia nueva en cada llamada). */
const baseCargada = async () => {
  if (!fotoCargada) {
    const base = crearBaseMemoria();
    await importar({ datos: crearFixture(), base });
    fotoCargada = base.foto();
  }
  return crearBaseMemoria({ desde: fotoCargada });
};

describe('la primera corrida', () => {
  test('crea todo el fixture y la verificación cuadra en las 8 tablas', async () => {
    const base = crearBaseMemoria();
    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(true);
    expect(r.escrito).toBe(true);
    expect(conteos(r.plan, 'json')).toEqual(ESPERADO);
    // config_equipo ya traía su fila (la crea la migración): el importador la actualiza, no la crea.
    expect(conteos(r.plan, 'crea')).toEqual({ ...ESPERADO, config_equipo: 0 });
    expect(conteos(r.plan, 'actualiza')).toEqual({ personas: 0, cuentas: 0, contactos: 0, campanas: 0, campana_creadores: 0,
      piezas: 0, despachos: 0, config_equipo: 1 });
    expect(Object.values(r.verificacion).every(v => v.ok)).toBe(true);
    expect(Object.fromEntries(Object.entries(r.verificacion).map(([n, v]) => [n, v.enBase]))).toEqual(ESPERADO);
    expect(r.choques).toBe(0);
  });

  test('deja en la base lo que dice el fixture: 1.235 personas, 1.275 cuentas y el bench en config_equipo', async () => {
    const base = crearBaseMemoria();
    const datos = crearFixture();
    await importar({ datos, base });
    expect(cuantas(base)).toMatchObject({ personas: 1235, cuentas: 1275, contactos: 1235, campanas: 2, campana_creadores: 40,
      piezas: 32, despachos: 30, config_equipo: 1 });
    expect(base.tablas.config_equipo[0].bench).toEqual(datos.meta.bench);
    expect(base.tablas.personas.every(p => p.origen === 'import')).toBe(true);
  });

  test('las filas nuevas reciben los valores por defecto de las columnas del equipo', async () => {
    const base = await baseCargada();
    expect(base.tablas.personas[0]).toMatchObject({ personalidad: [], foto: null, version: 1 });
    expect(base.tablas.cuentas[0].audiencia_manual).toEqual({});
  });
});

describe('--dry-run', () => {
  test('cuenta qué crearía y no escribe nada', async () => {
    const base = crearBaseMemoria();
    const antes = cuantas(base);
    const r = await importar({ datos: crearFixture(), base, dryRun: true });
    expect(r.ok).toBe(true);
    expect(r.escrito).toBe(false);
    expect(r.verificacion).toBeNull();
    expect(r.plan.personas).toMatchObject({ json: 1235, crea: 1235, actualiza: 0, igual: 0 });
    expect(escrituras(base)).toBe(0);
    expect(cuantas(base)).toEqual(antes);
  });

  test('sobre una base ya cargada, dice que no hay nada que hacer y tampoco escribe', async () => {
    const base = await baseCargada();
    const antes = escrituras(base);
    const r = await importar({ datos: crearFixture(), base, dryRun: true });
    expect(r.huboCambios).toBe(false);
    expect(escrituras(base)).toBe(antes);
  });
});

describe('la segunda corrida', () => {
  test('reporta 0 cambios y no escribe nada: la base queda igual', async () => {
    const base = await baseCargada();
    const foto = JSON.stringify(base.tablas);
    const antes = escrituras(base);

    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(true);
    expect(r.huboCambios).toBe(false);
    expect(r.escrito).toBe(false);
    expect(suma(r.plan, 'crea')).toBe(0);
    expect(suma(r.plan, 'actualiza')).toBe(0);
    expect(conteos(r.plan, 'igual')).toEqual(ESPERADO);
    expect(escrituras(base)).toBe(antes);
    expect(JSON.stringify(base.tablas)).toBe(foto);
  });
});

describe('el trabajo del equipo', () => {
  // Lo que el equipo guarda encima de lo importado, escrito directo en la base en memoria.
  const trabajoDelEquipo = base => {
    const t = base.tablas;
    // Una persona que la carga no toca y otra que sí actualiza (ella y su cuenta cambian en la variante 1).
    for (const id of ['sint-sc-0000', VARIANTE_1.conSeguidoresNuevos]) {
      const una = t.personas.find(p => p.id === id);
      una.personalidad = ['cercana', 'humor'];
      una.foto = `personas/${id}.webp`;
      t.cuentas.find(c => c.persona_id === id).audiencia_manual = { muj: '60', paises: 'Chile 80' };
    }
    t.ediciones.push({ id: 1, persona_id: 'sint-sc-0001', campo: 'nombre', valor: 'Otro nombre', autor: null });
    t.propuestas.push({ id: 1, owner: null, nombre: 'Propuesta del equipo', estado: 'borrador', brief: { cli: 'X' }, seleccion: ['sint-sc-0002'], version: 1 });
    t.personas.push({ id: 'man:ficticia', usuario: 'ficticia', usuario_norm: 'ficticia', nombre: 'Alta manual', tramo: 'Nano', seg: 10,
      er: null, comuna: null, nicho: null, origen: 'manual', extra: {}, personalidad: [], foto: null, version: 1 });
    t.cuentas.push({ id: 9001, persona_id: 'man:ficticia', red: 'TIK_TOK', usuario: 'ficticia', usuario_norm: 'ficticia', link: null,
      seg: 10, er: null, tramo: 'Nano', audiencia: {}, audiencia_manual: {}, extra: {} });
    t.contactos.push({ persona_id: 'man:ficticia', rut: null, telefono: '+00 0 0000 0000', direccion: null, email: null, tarifa: null, extra: {} });
    t.campanas.push({ id: 'camp-del-equipo', nombre: 'Campaña del equipo', tipo: 'campana', origen: 'radar', extra: {}, version: 1 });
    t.campana_creadores.push({ campana_id: 'camp-del-equipo', persona_id: 'sint-sc-0000', piezas: 1, extra: {} });
    t.despachos.push({ id: 9002, persona_id: null, archivo: 'del-equipo.xlsx', hoja: 'H', nombre: 'Persona Ficticia', extra: {}, fecha: '2026-10-01' });
    t.piezas.find(p => p.persona_id === 'sint-me-0000').campana_id = 'camp-del-equipo';
    t.config_equipo[0].cfg = { costo_creador: 50000 };
    t.config_equipo[0].noticias = [{ t: 'Noticia del equipo' }];
    return JSON.stringify(Object.fromEntries(Object.entries(t).map(([n, f]) => [n, f])));
  };

  test('una carga con novedades crea y actualiza lo del JSON y no toca nada de lo que creó el equipo', async () => {
    const base = await baseCargada();
    trabajoDelEquipo(base);
    const equipo = {
      ediciones: JSON.stringify(base.tablas.ediciones),
      propuestas: JSON.stringify(base.tablas.propuestas),
      manual: JSON.stringify([base.tablas.personas.find(p => p.origen === 'manual'), base.tablas.cuentas.find(c => c.id === 9001),
        base.tablas.contactos.find(c => c.persona_id === 'man:ficticia'), base.tablas.campanas.find(c => c.origen === 'radar'),
        base.tablas.campana_creadores.find(c => c.campana_id === 'camp-del-equipo'), base.tablas.despachos.find(d => d.id === 9002)]),
    };
    const versiones = Object.fromEntries(base.tablas.personas.map(p => [p.id, p.version]));

    const r = await importar({ datos: crearFixture({ variante: 1 }), base });

    expect(r.ok).toBe(true);
    expect(conteos(r.plan, 'crea')).toEqual({ personas: 5, cuentas: 5, contactos: 5, campanas: 0, campana_creadores: 0, piezas: 0,
      despachos: 1, config_equipo: 0 });
    expect(conteos(r.plan, 'actualiza')).toEqual({ personas: 2, cuentas: 1, contactos: 1, campanas: 1, campana_creadores: 0, piezas: 0,
      despachos: 0, config_equipo: 1 });
    expect({ crea: CAMBIOS_VARIANTE_1.crea, actualiza: CAMBIOS_VARIANTE_1.actualiza }).toEqual({
      crea: { personas: 5, cuentas: 5, contactos: 5, despachos: 1 },
      actualiza: { personas: 2, cuentas: 1, contactos: 1, campanas: 1, config_equipo: 1 } });

    // Lo del equipo, intacto.
    const t = base.tablas;
    for (const id of ['sint-sc-0000', VARIANTE_1.conSeguidoresNuevos]) {
      const persona = t.personas.find(p => p.id === id);
      expect(persona.personalidad, id).toEqual(['cercana', 'humor']);
      expect(persona.foto, id).toBe(`personas/${id}.webp`);
      expect(t.cuentas.find(c => c.persona_id === id).audiencia_manual, id).toEqual({ muj: '60', paises: 'Chile 80' });
    }
    expect(JSON.stringify(t.ediciones)).toBe(equipo.ediciones);
    expect(JSON.stringify(t.propuestas)).toBe(equipo.propuestas);
    expect(JSON.stringify([t.personas.find(p => p.origen === 'manual'), t.cuentas.find(c => c.id === 9001),
      t.contactos.find(c => c.persona_id === 'man:ficticia'), t.campanas.find(c => c.origen === 'radar'),
      t.campana_creadores.find(c => c.campana_id === 'camp-del-equipo'), t.despachos.find(d => d.id === 9002)])).toBe(equipo.manual);
    expect(t.piezas.find(p => p.persona_id === 'sint-me-0000').campana_id).toBe('camp-del-equipo');
    expect(t.config_equipo[0]).toMatchObject({ cfg: { costo_creador: 50000 }, noticias: [{ t: 'Noticia del equipo' }] });
    expect(t.config_equipo[0].bench.er_INSTA).toBe(0.032);

    // Lo del JSON, actualizado: solo las 2 personas que cambiaron suben de versión.
    expect(t.personas.find(p => p.id === VARIANTE_1.conSeguidoresNuevos).seg).toBe(crearFixture({ variante: 1 }).personas
      .find(p => p.id === VARIANTE_1.conSeguidoresNuevos).seg);
    const subieron = t.personas.filter(p => p.version !== (versiones[p.id] ?? p.version));
    expect(subieron.map(p => p.id).sort()).toEqual([VARIANTE_1.conNombreNuevo, VARIANTE_1.conSeguidoresNuevos].sort());
    expect(t.personas.filter(p => p.origen === 'import')).toHaveLength(1240);
    expect(t.despachos.filter(d => d.extra.fila !== undefined)).toHaveLength(31);
  });

  test('tras esa carga, una segunda reporta 0 cambios', async () => {
    const base = await baseCargada();
    trabajoDelEquipo(base);
    await importar({ datos: crearFixture({ variante: 1 }), base });
    const r = await importar({ datos: crearFixture({ variante: 1 }), base });
    expect(r.huboCambios).toBe(false);
    expect(suma(r.plan, 'crea') + suma(r.plan, 'actualiza')).toBe(0);
  });
});

describe('BUG-3: reimportar no deja en null un contacto que la fuente trae vacío', () => {
  test('el teléfono y la dirección que ya están en la base se quedan; la verificación cuadra y la 2.ª corrida no escribe', async () => {
    const base = await baseCargada();
    // Una persona del fixture con contacto y sin teléfono ni dirección en la fuente; en la base los tiene (por ejemplo,
    // los que el formulario copiaba antes de S110). Valores inventados.
    const datos = crearFixture();
    const p = datos.personas.find(x => x.contacto && !x.contacto.telefono && !x.contacto.direccion);
    const fila = base.tablas.contactos.find(c => c.persona_id === p.id);
    Object.assign(fila, { telefono: '+00 0 0000 0110', direccion: 'Calle Ficticia 110' });

    const r = await importar({ datos, base });
    expect(r.ok).toBe(true);
    expect(r.plan.contactos).toMatchObject({ actualiza: 0, crea: 0 });
    expect(base.tablas.contactos.find(c => c.persona_id === p.id)).toMatchObject({ telefono: '+00 0 0000 0110',
      direccion: 'Calle Ficticia 110' });
    const escritas = escrituras(base);
    await importar({ datos: crearFixture(), base });
    expect(escrituras(base)).toBe(escritas);
  });
});

describe('lo que el equipo guarda en extra (S61, H-bug 1)', () => {
  // El estado, el formulario y la invitación de un creador viven en campana_creadores.extra; el origen de una pieza
  // registrada en el Radar, en piezas.extra. Una reimportación no los borra.
  const DEL_EQUIPO_CC = { estado: 'acepto', piezas_por_formato: { reel: 2 }, redes_seguir: ['INSTA'], canje: 30000,
    formulario: { respuesta: 'si', en: '2026-11-01T10:00:00Z' } };
  const DEL_EQUIPO_PIEZA = { origen: 'radar', id_red: 'ABC123' };

  test('reimportar el mismo JSON no pisa lo del equipo en campana_creadores.extra ni cuenta como actualiza', async () => {
    const base = await baseCargada();
    const fila = base.tablas.campana_creadores[0];
    const delJson = { ...fila.extra };
    Object.assign(fila.extra, DEL_EQUIPO_CC);

    const r = await importar({ datos: crearFixture(), base });

    expect(r.ok).toBe(true);
    expect(r.plan.campana_creadores.actualiza).toBe(0);
    expect(fila.extra).toEqual({ ...delJson, ...DEL_EQUIPO_CC });
  });

  test('si el JSON cambia la fila, se actualiza lo del JSON y lo del equipo sigue ahí', async () => {
    const base = await baseCargada();
    const fila = base.tablas.campana_creadores[0];
    Object.assign(fila.extra, DEL_EQUIPO_CC);
    const datos = crearFixture();
    const persona = datos.personas.find(p => p.id === fila.persona_id);
    persona.hist[0].imp = 987654;
    persona.hist[0].nota = 'del export';

    const r = await importar({ datos, base });

    expect(r.ok).toBe(true);
    expect(r.plan.campana_creadores.actualiza).toBe(1);
    expect(Number(fila.impresiones)).toBe(987654);
    expect(fila.extra).toMatchObject({ ...DEL_EQUIPO_CC, nota: 'del export' });
  });

  test('una llave del equipo que el JSON también trae no se pisa', async () => {
    const base = await baseCargada();
    const fila = base.tablas.campana_creadores[0];
    fila.extra.estado = 'publico';
    const datos = crearFixture();
    datos.personas.find(p => p.id === fila.persona_id).hist[0].estado = 'invitado';

    await importar({ datos, base });

    expect(fila.extra.estado).toBe('publico');
  });

  // S84: el responsable de cada creador en la campaña es del equipo; el importador no lo lee ni lo escribe.
  test('el importador no toca campana_creadores.responsable, aunque el JSON cambie la fila', async () => {
    expect(TABLAS.campana_creadores.columnas).not.toContain('responsable');
    const base = await baseCargada();
    const fila = base.tablas.campana_creadores[0];
    fila.responsable = '00000000-0000-4000-8000-000000000084';
    const datos = crearFixture();
    datos.personas.find(p => p.id === fila.persona_id).hist[0].imp = 123456;

    const r = await importar({ datos, base });

    expect(r.plan.campana_creadores.actualiza).toBe(1);
    expect(Number(fila.impresiones)).toBe(123456);
    expect(fila.responsable).toBe('00000000-0000-4000-8000-000000000084');
  });

  test('reimportar no pisa origen ni id_red de una pieza que el equipo registró con el mismo link', async () => {
    const base = await baseCargada();
    const pieza = base.tablas.piezas[0];
    Object.assign(pieza.extra, DEL_EQUIPO_PIEZA);

    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(true);
    expect(r.plan.piezas.actualiza).toBe(0);
    expect(pieza.extra).toMatchObject(DEL_EQUIPO_PIEZA);

    const datos = crearFixture();
    const post = datos.personas.find(p => p.id === pieza.persona_id).top_posts.find(t => t.link === pieza.link);
    post.likes = 4321;
    const r2 = await importar({ datos, base });
    expect(r2.plan.piezas.actualiza).toBe(1);
    expect(Number(pieza.likes)).toBe(4321);
    expect(pieza.extra).toMatchObject(DEL_EQUIPO_PIEZA);
  });
});

describe('los choques con trabajo del equipo', () => {
  test('una persona manual con el mismo id detiene la carga antes de escribir nada', async () => {
    const base = crearBaseMemoria();
    base.tablas.personas.push({ id: 'sint-sc-0000', usuario: 'otra', usuario_norm: 'otra', origen: 'manual', extra: {}, personalidad: [], foto: null, version: 1 });
    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(false);
    expect(r.choques).toBe(1);
    expect(r.plan.personas.choques).toBe(1);
    expect(escrituras(base)).toBe(0);
    expect(base.tablas.personas).toHaveLength(1);
  });

  test('una cuenta que ya es de otra persona detiene la carga y no se la quita', async () => {
    const base = crearBaseMemoria();
    const datos = crearFixture();
    const sola = datos.personas.find(p => p.id === 'sint-sc-0000');
    base.tablas.cuentas.push({ id: 1, persona_id: 'man:otra', red: sola.cuentas[0].red, usuario: sola.cuentas[0].u,
      usuario_norm: sola.cuentas[0].u, link: null, seg: 1, er: null, tramo: 'Nano', audiencia: {}, audiencia_manual: {}, extra: {} });
    const r = await importar({ datos, base });
    expect(r.ok).toBe(false);
    expect(r.plan.cuentas.choques).toBe(1);
    expect(escrituras(base)).toBe(0);
    expect(base.tablas.cuentas[0].persona_id).toBe('man:otra');
  });
});

describe('la verificación', () => {
  test('falla si la base se traga filas en silencio', async () => {
    const base = crearBaseMemoria({ perder: (tabla, fila) => tabla === 'cuentas' && fila.usuario_norm.endsWith('7') });
    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(false);
    expect(r.verificacion.cuentas.ok).toBe(false);
    expect(r.verificacion.cuentas.enBase).toBeLessThan(r.verificacion.cuentas.json);
    expect(r.verificacion.personas.ok).toBe(true);
  });

  test('falla si lo que quedó escrito no es igual a lo que dice el JSON', async () => {
    const base = crearBaseMemoria();
    const upsert = base.upsert;
    // Una base que guarda mal el ER: lo redondea.
    base.upsert = async (tabla, filas, conflicto) => upsert(tabla, tabla === 'personas'
      ? filas.map(f => ({ ...f, er: f.er === null ? null : Math.round(f.er * 100) / 100 })) : filas, conflicto);
    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(false);
    expect(r.verificacion.personas.ok).toBe(false);
  });
});

describe('lo que devuelve la carga', () => {
  test('son solo conteos: ninguna fila ni dato del fixture aparece en el resultado', async () => {
    const base = crearBaseMemoria();
    const r = await importar({ datos: crearFixture(), base });
    const texto = JSON.stringify(r);
    expect(texto).not.toMatch(/ficticia|sintética|example\.com|FICTICIO/i);
  });

  test('avisa por cada tabla que escribe, con conteos', async () => {
    const lineas = [];
    await importar({ datos: crearFixture(), base: crearBaseMemoria(), log: t => lineas.push(t) });
    expect(lineas).toContain('personas: escribiendo 1235 nuevas y 0 actualizadas');
    expect(lineas.every(l => !/ficticia|example\.com/i.test(l))).toBe(true);
  });
});

describe('la bitácora (S33): una fila en importaciones por corrida', () => {
  test('una corrida con el fixture sintético deja una fila con sus conteos, y queda registrada', async () => {
    const base = crearBaseMemoria();
    const antes = Date.now();
    const r = await importar({ datos: crearFixture(), base });
    expect(r.registrada).toBe(true);
    expect(base.corridas).toHaveLength(1);
    const c = base.corridas[0];
    expect(c).toMatchObject({ fuente: 'json', ok: true, cuentas: ESPERADO.cuentas });
    expect(c.filas).toBe(Object.values(ESPERADO).reduce((a, n) => a + n, 0));
    expect(Date.parse(c.inicio)).toBeGreaterThanOrEqual(antes - 1);
    expect(Date.parse(c.fin)).toBeGreaterThanOrEqual(Date.parse(c.inicio));
    expect(c.detalle.plan.personas).toEqual({ json: 1235, crea: 1235, actualiza: 0, igual: 0 });
    expect(c.detalle.escritas).toBe(Object.values(ESPERADO).reduce((a, n) => a + n, 0));
    expect(c.detalle.verificacion.personas).toBe(true);
    // Solo conteos: nada del detalle es texto ni lista de filas.
    expect(JSON.stringify(c.detalle)).not.toMatch(/sint-|usuario|@/);
  });

  test('la segunda corrida deja otra fila (0 escritas), y un --dry-run no deja ninguna', async () => {
    const base = crearBaseMemoria();
    await importar({ datos: crearFixture(), base, dryRun: true });
    expect(base.corridas).toHaveLength(0);
    await importar({ datos: crearFixture(), base });
    await importar({ datos: crearFixture(), base });
    expect(base.corridas).toHaveLength(2);
    expect(base.corridas[1].detalle.escritas).toBe(0);
    expect(base.corridas[1].ok).toBe(true);
  });

  test('si la verificación no cuadra, la fila dice ok = false y qué tabla falló', async () => {
    const base = crearBaseMemoria({ perder: (tabla, fila) => tabla === 'piezas' && fila.link.endsWith('0') });
    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(false);
    expect(base.corridas[0].ok).toBe(false);
    expect(base.corridas[0].detalle.verificacion.piezas).toBe(false);
  });

  test('si la escritura se corta a mitad, igual queda una fila con ok = false y el tipo del error', async () => {
    const base = crearBaseMemoria();
    const insertar = base.insertar.bind(base);
    base.upsert = async tabla => { if (tabla === 'contactos') throw new TypeError('se cayó la red'); };
    base.insertar = insertar;
    await expect(importar({ datos: crearFixture(), base })).rejects.toThrow('se cayó la red');
    expect(base.corridas).toHaveLength(1);
    expect(base.corridas[0]).toMatchObject({ ok: false, fuente: 'json' });
    expect(base.corridas[0].detalle.error).toBe('TypeError');
  });

  test('si la bitácora no se puede escribir, la carga igual termina bien y avisa', async () => {
    const base = crearBaseMemoria();
    const insertar = base.insertar.bind(base);
    base.insertar = async (tabla, filas) => {
      if (tabla === 'importaciones') throw new Error('escribir importaciones falló (código 42P01, HTTP 404)');
      return insertar(tabla, filas);
    };
    const avisos = [];
    const r = await importar({ datos: crearFixture(), base, log: t => avisos.push(t) });
    expect(r.ok).toBe(true);
    expect(r.registrada).toBe(false);
    expect(avisos.some(t => /importaciones: la corrida no quedó registrada \(42P01\)/.test(t))).toBe(true);
  });

  test('un choque no escribe nada: tampoco deja fila', async () => {
    const base = crearBaseMemoria();
    base.tablas.personas.push({ id: 'sint-sc-0000', usuario: 'x', usuario_norm: 'x', origen: 'manual', extra: {} });
    await importar({ datos: crearFixture(), base });
    expect(base.corridas).toHaveLength(0);
  });
});

describe('un usuario corregido por un admin (extra.alias)', () => {
  // Lo que hace el trigger de la base cuando un admin corrige el usuario: guarda el handle anterior en extra.alias.
  const corregir = (base, nuevo) => {
    const c = base.tablas.cuentas[0];
    const antes = { usuario: c.usuario, usuario_norm: c.usuario_norm, n: base.tablas.cuentas.length };
    Object.assign(c, { usuario: nuevo, usuario_norm: nuevo.toLowerCase(), link: `https://example.com/${nuevo}`,
      extra: { ...c.extra, alias: [antes.usuario_norm] } });
    return { c, antes };
  };

  test('la carga siguiente reconoce la cuenta por su alias: no crea una cuenta duplicada', async () => {
    const base = await baseCargada();
    const { c, antes } = corregir(base, 'Corregido_Admin');

    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(true);
    expect(r.choques).toBe(0);
    expect(base.tablas.cuentas.length).toBe(antes.n);
    expect(base.tablas.cuentas.filter(x => x.red === c.red && x.usuario_norm === antes.usuario_norm)).toHaveLength(0);
    // lo corregido por el admin queda, y el alias también
    expect(c).toMatchObject({ usuario: 'Corregido_Admin', usuario_norm: 'corregido_admin' });
    expect(c.extra.alias).toEqual([antes.usuario_norm]);
  });

  test('después de reconocerla, otra corrida no tiene nada que hacer (sigue siendo idempotente)', async () => {
    const base = await baseCargada();
    corregir(base, 'Corregido_Admin');
    await importar({ datos: crearFixture(), base });
    const antes = escrituras(base);

    const r = await importar({ datos: crearFixture(), base });
    expect(r.huboCambios).toBe(false);
    expect(escrituras(base)).toBe(antes);
  });

  test('el alias solo vale en la misma red', async () => {
    const base = await baseCargada();
    const c = base.tablas.cuentas[0];
    const otra = base.tablas.cuentas.find(x => x.red !== c.red);
    // una cuenta de otra red dice tener como alias el handle de `c`: no le roba la fila
    otra.extra = { ...otra.extra, alias: [c.usuario_norm] };
    const r = await importar({ datos: crearFixture(), base, dryRun: true });
    expect(r.plan.cuentas.crea).toBe(0);
  });
});

describe('una fusión que cambia de orden entre dos exports', () => {
  // El par 002 del fixture: dos plantillas medidas del mismo usuario (Instagram y TikTok), cada una con su pieza y su
  // fila de hist. Hasta S108 fundirPersonas tomaba como base la de más seguidores (hoy, la de menor id: C3) y su id
  // pasaba a ser personas.id. Si en el export siguiente la otra sube de seguidores, el id de la persona no puede
  // cambiar: ni por la fusión ni por idsEstables (las personas cargadas con la regla de antes).
  const PAR = ['sint-fu-002-a', 'sint-fu-002-b'];
  // Una fila de despacho cruzada por el metaid de la segunda plantilla del par.
  const conDespacho = datos => { datos.meta.despachos.filas[7].metaid = PAR[1]; return datos; };
  const idDelPar = base => {
    const ids = new Set(base.tablas.personas.filter(p => PAR.includes(p.id)).map(p => p.id));
    expect(ids.size).toBe(1);
    return [...ids][0];
  };
  /** El export siguiente: la plantilla que NO es la base pasa a tener 10 veces más seguidores. */
  const darVuelta = (datos, idBase) => {
    const otra = datos.personas.find(p => PAR.includes(p.id) && p.id !== idBase);
    const base = datos.personas.find(p => p.id === idBase);
    otra.seg = base.seg * 10;
    otra.cuentas[0].seg = otra.seg;
    return datos;
  };
  const filasDelPar = (base, id) => ({
    cuentas: base.tablas.cuentas.filter(c => c.persona_id === id).length,
    contactos: base.tablas.contactos.filter(c => c.persona_id === id).length,
    campana_creadores: base.tablas.campana_creadores.filter(c => c.persona_id === id).length,
    piezas: base.tablas.piezas.filter(c => c.persona_id === id).length,
    despachos: base.tablas.despachos.filter(c => c.persona_id === id).length,
  });

  test('el id de la persona no cambia: carga sin choques, no crea personas y todo sigue apuntando al mismo id', async () => {
    const base = crearBaseMemoria();
    await importar({ datos: conDespacho(crearFixture()), base });
    const id = idDelPar(base);
    const antes = filasDelPar(base, id);
    expect(antes).toEqual({ cuentas: 2, contactos: 1, campana_creadores: 1, piezas: 2, despachos: 1 });
    const personas = base.tablas.personas.length;

    const r = await importar({ datos: darVuelta(conDespacho(crearFixture()), id), base });

    expect(r.choques).toBe(0);
    expect(r.ok).toBe(true);
    expect(r.plan.personas.crea).toBe(0);
    expect(base.tablas.personas).toHaveLength(personas);
    expect(idDelPar(base)).toBe(id);
    expect(filasDelPar(base, id)).toEqual(antes);
    expect(Object.values(r.verificacion).every(v => v.ok)).toBe(true);
  });

  test('después, otra corrida con el mismo export no tiene nada que hacer', async () => {
    const base = crearBaseMemoria();
    await importar({ datos: conDespacho(crearFixture()), base });
    const id = idDelPar(base);
    await importar({ datos: darVuelta(conDespacho(crearFixture()), id), base });
    const r = await importar({ datos: darVuelta(conDespacho(crearFixture()), id), base });
    expect(r.huboCambios).toBe(false);
  });

  test('si las dos plantillas ya son personas importadas y las cuentas son de una, se usa esa', async () => {
    const base = await baseCargada();
    const id = idDelPar(base);
    const otra = PAR.find(x => x !== id);
    // una persona importada antes con el id de la otra plantilla (por ejemplo, de cuando no se fundían), sin cuentas
    base.tablas.personas.push({ ...base.tablas.personas.find(p => p.id === id), id: otra });

    const r = await importar({ datos: darVuelta(crearFixture(), id), base });

    expect(r.choques).toBe(0);
    expect(r.ok).toBe(true);
    expect(r.plan.personas.crea).toBe(0);
    expect(base.tablas.cuentas.filter(c => PAR.includes(c.persona_id)).every(c => c.persona_id === id)).toBe(true);
  });

  test('si las cuentas están repartidas entre dos personas importadas, no elige ninguna: sigue el choque, con aviso', async () => {
    const base = await baseCargada();
    const id = idDelPar(base);
    const otra = PAR.find(x => x !== id);
    base.tablas.personas.push({ ...base.tablas.personas.find(p => p.id === id), id: otra });
    const cuentas = base.tablas.cuentas.filter(c => c.persona_id === id);
    cuentas[1].persona_id = otra;
    const antes = escrituras(base);

    const r = await importar({ datos: crearFixture(), base });

    expect(r.ok).toBe(false);
    expect(r.plan.cuentas.choques).toBe(1);
    expect(r.avisos.fusiones_repartidas).toBe(1);
    expect(escrituras(base)).toBe(antes);
    expect(cuentas.map(c => c.persona_id).sort()).toEqual([id, otra].sort());
  });

  test('una persona manual con el id de una de las plantillas no se adopta', async () => {
    const base = await baseCargada();
    const id = idDelPar(base);
    const otra = PAR.find(x => x !== id);
    base.tablas.personas.push({ id: otra, usuario: 'otra', usuario_norm: 'otra', origen: 'manual', extra: {},
      personalidad: [], foto: null, version: 1 });
    const manual = JSON.stringify(base.tablas.personas.find(p => p.id === otra));

    // Aunque la plantilla con ese id pase a ser la base, la persona sigue siendo la importada.
    const r = await importar({ datos: darVuelta(crearFixture(), id), base });

    expect(r.choques).toBe(0);
    expect(r.ok).toBe(true);
    expect(base.tablas.cuentas.filter(c => c.persona_id === otra)).toHaveLength(0);
    expect(base.tablas.campana_creadores.filter(c => c.persona_id === otra)).toHaveLength(0);
    expect(JSON.stringify(base.tablas.personas.find(p => p.id === otra))).toBe(manual);
  });

  test('una persona manual con el id de la plantilla que no es la base, en una base vacía: no se adopta', async () => {
    const base = crearBaseMemoria();
    const datos = crearFixture();
    // la base de la fusión es la de menor id (C3, S108): la otra es la segunda
    const fundidas = datos.personas.filter(p => PAR.includes(p.id)).sort((a, b) => String(a.id).localeCompare(String(b.id)));
    base.tablas.personas.push({ id: fundidas[1].id, usuario: 'otra', usuario_norm: 'otra', origen: 'manual', extra: {},
      personalidad: [], foto: null, version: 1 });

    const r = await importar({ datos, base, dryRun: true });

    expect(r.choques).toBe(0);
    expect(r.plan.personas.crea).toBe(ESPERADO.personas);
  });
});

describe('la campaña de las piezas nuevas (mejoras 2026-11-18)', () => {
  // En el fixture, las 32 piezas son de agosto de 2026 y sus creadores están en la campaña sintética (01 al 31 de
  // agosto) y en ninguna otra: no hay duda.
  const CAMPANA = 'camp-sintetica-uno';

  test('la primera carga asigna la campaña a cada pieza nueva sin ambigüedad y lo cuenta', async () => {
    const base = crearBaseMemoria();
    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(true);
    expect(r.avisos).toMatchObject({ piezas_asignadas: 32, piezas_sin_campana: 0 });
    expect(base.tablas.piezas.every(p => p.campana_id === CAMPANA)).toBe(true);
  });

  test('--dry-run cuenta lo mismo y no escribe', async () => {
    const base = crearBaseMemoria();
    const r = await importar({ datos: crearFixture(), base, dryRun: true });
    expect(r.avisos).toMatchObject({ piezas_asignadas: 32, piezas_sin_campana: 0 });
    expect(escrituras(base)).toBe(0);
  });

  test('una pieza fuera del período, o de un creador en dos campañas del mismo mes, queda sin asignar y se cuenta', async () => {
    const datos = crearFixture();
    const conPiezas = datos.personas.filter(p => p.top_posts?.length);
    conPiezas[0].top_posts[0].fecha = '2026-07-15';
    const otra = { id: 'camp-sintetica-dos', nombre: 'Campaña Sintética Dos', tipo: 'campana', cliente: 'Ficticio C',
      desde: '2026-08-01', hasta: '2026-08-31' };
    datos.meta.campanas.push(otra);
    conPiezas[1].hist.push({ c: otra.nombre, cli: otra.cliente, tipo: 'campana', act: 1, pub: 1, imp: 1, emv: 1 });
    const base = crearBaseMemoria();
    const r = await importar({ datos, base });
    expect(r.ok).toBe(true);
    expect(r.avisos).toMatchObject({ piezas_asignadas: 30, piezas_sin_campana: 2 });
    expect(base.tablas.piezas.filter(p => p.campana_id === null)).toHaveLength(2);
  });

  test('cuenta también las campañas de la base: un creador que el equipo puso en otra campaña del mismo mes queda sin asignar', async () => {
    const datos = crearFixture();
    const quien = datos.personas.find(p => p.top_posts?.length).id;
    const base = crearBaseMemoria();
    base.tablas.campanas.push({ id: 'camp-del-equipo', nombre: 'Campaña del equipo', tipo: 'campana', origen: 'radar',
      desde: '2026-07-15', hasta: '2026-08-15', extra: {}, version: 1 });
    base.tablas.campana_creadores.push({ campana_id: 'camp-del-equipo', persona_id: quien, piezas: 1, extra: {} });
    const r = await importar({ datos, base });
    expect(r.avisos).toMatchObject({ piezas_asignadas: 31, piezas_sin_campana: 1 });
    expect(base.tablas.piezas.find(p => p.persona_id === quien).campana_id).toBeNull();
  });

  test('no toca las piezas que ya están en la base: ni las sin campaña ni las que asignó el equipo', async () => {
    const base = await baseCargada();
    for (const p of base.tablas.piezas) p.campana_id = null;
    base.tablas.piezas[0].campana_id = 'camp-del-equipo';
    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(true);
    expect(r.huboCambios).toBe(false);
    expect(r.avisos).toMatchObject({ piezas_asignadas: 0, piezas_sin_campana: 0 });
    expect(base.tablas.piezas[0].campana_id).toBe('camp-del-equipo');
    expect(base.tablas.piezas.slice(1).every(p => p.campana_id === null)).toBe(true);
  });

  test('una carga que crea piezas y actualiza otras no deja en null la campaña de las que actualiza', async () => {
    const base = await baseCargada();
    const vieja = base.tablas.piezas[0];
    vieja.campana_id = 'camp-del-equipo';
    const datos = crearFixture();
    const persona = datos.personas.find(p => p.id === vieja.persona_id);
    persona.top_posts.find(t => t.link === vieja.link).impresiones += 1;          // se actualiza
    persona.top_posts.push({ ...persona.top_posts[0], link: 'https://example.com/post/nueva' });   // se crea
    const r = await importar({ datos, base });
    expect(r.ok).toBe(true);
    expect(r.plan.piezas).toMatchObject({ crea: 1, actualiza: 1 });
    expect(base.tablas.piezas.find(p => p.link === vieja.link).campana_id).toBe('camp-del-equipo');
    expect(base.tablas.piezas.find(p => p.link === 'https://example.com/post/nueva').campana_id).toBe(CAMPANA);
  });
});

describe('S94: el cruce con el export al final de la carga (cruzar_publicaciones)', () => {
  const respuesta = { fecha: '2026-11-17', campanas: {
    'camp-a': { asignadas: 2, publicadas: 1, dudosas: 1, vencidas_sin_post: 3, sin_divulgacion: 2, sin_hashtag: 0, sin_mencion: 1,
      asignadas_ids: [7, 8] },
    'camp-b': { asignadas: 0, publicadas: 0, dudosas: 0, vencidas_sin_post: 1, sin_divulgacion: 0, sin_hashtag: 0, sin_mencion: 0,
      asignadas_ids: [] },
  } };

  test('después de verificar, llama la RPC una vez y guarda su resumen (solo conteos) en importaciones.detalle.cruce', async () => {
    const base = crearBaseMemoria({ rpc: () => respuesta });
    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(true);
    expect(base.llamadas).toEqual([{ nombre: 'cruzar_publicaciones', args: {} }]);
    expect(r.cruce).toEqual({ campanas: 2, asignadas: 2, publicadas: 1, dudosas: 1, vencidas_sin_post: 4, sin_divulgacion: 2,
      sin_hashtag: 0, sin_mencion: 1 });
    expect(base.corridas[0].detalle.cruce).toEqual({ ...r.cruce, por_campana: {
      'camp-a': { asignadas: 2, publicadas: 1, dudosas: 1, vencidas_sin_post: 3, sin_divulgacion: 2, sin_hashtag: 0, sin_mencion: 1 },
      'camp-b': { asignadas: 0, publicadas: 0, dudosas: 0, vencidas_sin_post: 1, sin_divulgacion: 0, sin_hashtag: 0, sin_mencion: 0 },
    } });
    expect(JSON.stringify(base.corridas[0].detalle.cruce)).not.toContain('asignadas_ids');
  });

  test('con --dry-run no se cruza nada', async () => {
    const base = crearBaseMemoria({ rpc: () => respuesta });
    const r = await importar({ datos: crearFixture(), base, dryRun: true });
    expect(base.llamadas).toEqual([]);
    expect(r.cruce).toBeNull();
  });

  test('si la verificación no cuadra, tampoco', async () => {
    const base = crearBaseMemoria({ rpc: () => respuesta, perder: (tabla, fila) => tabla === 'piezas' && fila.link.endsWith('0') });
    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(false);
    expect(base.llamadas).toEqual([]);
  });

  test('si la RPC falla (la migración no está aplicada), la carga igual termina bien y avisa con el código', async () => {
    const base = crearBaseMemoria({ rpc: () => { throw new Error('llamar cruzar_publicaciones falló (código PGRST202, HTTP 404)'); } });
    const avisos = [];
    const r = await importar({ datos: crearFixture(), base, log: t => avisos.push(t) });
    expect(r.ok).toBe(true);
    expect(r.cruce).toBeNull();
    expect(base.corridas[0].detalle.cruce).toBeNull();
    expect(avisos.some(t => /cruce: no se pudo cruzar \(PGRST202\)/.test(t))).toBe(true);
  });
});

describe('los seguidores que trajo la captura automática (S101)', () => {
  // Lo que deja la función `captura` en una cuenta: seg nuevo y de dónde y de cuándo es (el fixture es del 2026-10-01).
  const leidaPorApify = (base, fecha, seg = 987654) => {
    const c = base.tablas.cuentas[0];
    Object.assign(c, { seg, er: 0.0123, extra: { ...c.extra, seg_fuente: 'apify', seg_fecha: fecha } });
    return c;
  };
  const personaDe = (base, c) => base.tablas.personas.find(p => p.id === c.persona_id);

  test('una importación con datos más viejos no pisa lo que trajo Apify, y lo cuenta', async () => {
    const base = await baseCargada();
    const delExport = base.tablas.cuentas[0].seg;
    const segPersona = personaDe(base, base.tablas.cuentas[0]).seg;
    const c = leidaPorApify(base, '2026-11-16');
    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(true);
    expect(r.avisos.seguidores_respetados).toBe(1);
    expect(c).toMatchObject({ seg: 987654, er: 0.0123, extra: { seg_fuente: 'apify', seg_fecha: '2026-11-16' } });
    // la persona suma la diferencia (la regla de private.recalcular_seg_persona) y su tramo sale de esa cifra
    const p = personaDe(base, c);
    expect(p.seg).toBe(segPersona + 987654 - delExport);
    expect(p.tramo).toBe(p.seg >= 1e6 ? 'Celebrity' : 'Macro');
  });
  test('después, otra corrida no tiene nada que hacer (sigue siendo idempotente)', async () => {
    const base = await baseCargada();
    leidaPorApify(base, '2026-11-16');
    await importar({ datos: crearFixture(), base });
    const antes = escrituras(base);
    const r = await importar({ datos: crearFixture(), base });
    expect(r.huboCambios).toBe(false);
    expect(escrituras(base)).toBe(antes);
  });
  test('con datos más nuevos que la lectura, gana el archivo y la cuenta pasa a decir "export"', async () => {
    const base = await baseCargada();
    const c = leidaPorApify(base, '2026-09-20');
    const r = await importar({ datos: crearFixture(), base });
    expect(r.ok).toBe(true);
    expect(r.avisos.seguidores_respetados).toBe(0);
    expect(c.seg).not.toBe(987654);
    expect(c.extra).toMatchObject({ seg_fuente: 'export', seg_fecha: '2026-10-01' });
    const otra = await importar({ datos: crearFixture(), base });
    expect(otra.huboCambios).toBe(false);
  });
  test('sin meta.generado, la fecha de los datos es la de la carga', async () => {
    const base = await baseCargada();
    const c = leidaPorApify(base, '2999-01-01');
    const datos = crearFixture();
    delete datos.meta.generado;
    expect((await importar({ datos, base })).avisos.seguidores_respetados).toBe(1);
    expect(c.seg).toBe(987654);
  });
});
