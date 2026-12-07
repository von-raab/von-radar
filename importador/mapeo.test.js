// Mapeo del JSON a filas de Supabase. Todo lo que se usa acá es inventado: el fixture sintético del importador
// (fixtures/sintetico.js) y personas de ficción ("ana", "beto", correos de example.com). Ningún dato real.
import { describe, test, expect } from 'vitest';
import { agruparPersonas, filaCampana, filaContacto, filaPersona, filasCuentas, filasDespachos, filasHist, filasPiezas,
  idsEstables, limpiar, mapear } from './mapeo.js';
import { ErrorImportador } from './errores.js';
import { TABLAS } from './tablas.js';
import { crearFixture, ESPERADO } from './fixtures/sintetico.js';

/* Las claves de cada nivel del JSON real (src/datos/datos.json), sin ningún valor. Si el JSON cambia de forma,
   hay que cambiar esta lista y el fixture juntos: así el fixture sigue siendo "la misma forma". */
const CLAVES_REALES = {
  persona: ['id', 'u', 'nom', 'ini', 'cuentas', 'redes', 'seg', 'tramo', 'tramo_lbl', 'contacto', 'sc', 'er', 'er_decl',
    'comuna', 'ficha_envio', 'fee', 'likes', 'coms', 'score', 'muj', 'edades', 'edad_top', 'paises', 'ciudades',
    'posts_tot', 'n_camp', 'emv_hist', 'activado', 'invitada', 'tiene_email', 'tiene_agente', 'labels', 'd_seg', 'd_er',
    'marcas', 'clientes', 'hist', 'top_posts'],
  cuenta: ['red', 'u', 'link', 'seg', 'er', 'tramo', 'sc', 'posts', 'likes', 'coms', 'score', 'muj', 'edades', 'paises', 'ciudades'],
  hist: ['c', 'cli', 'tipo', 'desde', 'act', 'pub', 'imp', 'emv', 'redes'],
  topPost: ['tipo', 'network', 'fecha', 'link', 'impresiones', 'reach', 'likes', 'comentarios', 'shares', 'er', 'emv_clp',
    'hashtags', 'menciones', 'likes_ocultos', 'caption'],
  marca: ['marca', 'piezas', 'emv', 'ultima'],
  contacto: ['origen', 'nombre_ficha', 'comentario', 'quiere_regalo', 'cumple_requisitos', 'filtrado', 'estado', 'nicho',
    'telefono', 'comuna', 'rut', 'rut_ok', 'direccion', 'pais', 'email', 'website', 'tarifa'],
  meta: ['generado', 'capturas', 'historia', 'n_personas', 'n_medidos', 'n_scouting', 'n_cuentas', 'bench', 'campanas',
    'eficiencia', 'eficiencia_red', 'universo', 'sin_publicar', 'fuentes', 'despachos'],
  bench: ['imp_seg_TIK_TOK', 'imp_seg_INSTA', 'emv_imp', 'er_TIK_TOK', 'er_INSTA', 'n_posts', 'activacion', 'piezas_prom', 'campana_base'],
  campana: ['id', 'nombre', 'tipo', 'cliente', 'desde', 'hasta', 'redes', 'influencers', 'perfiles', 'activos', 'piezas',
    'impresiones', 'emv', 'archivo', 'carga'],
  despachos: ['filas', 'n', 'bultos', 'cruzados', 'rut_malos', 'por_comuna', 'por_planilla', 'por_producto', 'archivos'],
  filaDespacho: ['archivo', 'hoja', 'lote', 'nombre', 'comuna', 'producto', 'bultos', 'rut', 'rut_ok', 'metaid', 'handle', 'telefono'],
};
const claves = objetos => [...new Set(objetos.flatMap(o => Object.keys(o)))].sort();

describe('el fixture sintético', () => {
  const datos = crearFixture();

  test('reproduce la forma del JSON real: las mismas claves en cada nivel', () => {
    const { personas, meta } = datos;
    expect(claves(personas)).toEqual([...CLAVES_REALES.persona].sort());
    expect(claves(personas.flatMap(p => p.cuentas))).toEqual([...CLAVES_REALES.cuenta].sort());
    expect(claves(personas.flatMap(p => p.hist || []))).toEqual([...CLAVES_REALES.hist].sort());
    expect(claves(personas.flatMap(p => p.top_posts || []))).toEqual([...CLAVES_REALES.topPost].sort());
    expect(claves(personas.flatMap(p => p.marcas || []))).toEqual([...CLAVES_REALES.marca].sort());
    expect(claves(personas.map(p => p.contacto))).toEqual([...CLAVES_REALES.contacto].sort());
    // `sintetico` es la marca de seguridad que el JSON real no trae.
    expect(Object.keys(meta).filter(k => k !== 'sintetico').sort()).toEqual([...CLAVES_REALES.meta].sort());
    expect(claves([meta.bench])).toEqual([...CLAVES_REALES.bench].sort());
    expect(claves(meta.campanas)).toEqual([...CLAVES_REALES.campana].sort());
    expect(claves([meta.despachos])).toEqual([...CLAVES_REALES.despachos].sort());
    expect(claves(meta.despachos.filas)).toEqual([...CLAVES_REALES.filaDespacho].sort());
  });

  test('es determinista: dos llamadas dan exactamente lo mismo', () => {
    expect(JSON.stringify(crearFixture())).toBe(JSON.stringify(datos));
    expect(JSON.stringify(crearFixture({ semilla: 1 }))).not.toBe(JSON.stringify(datos));
  });

  test('no trae datos reales: correos de example.com, RUT FICTICIO y links de example.com', () => {
    const contactos = datos.personas.map(p => p.contacto);
    expect(contactos.flatMap(c => (c.email ? [c.email] : [])).every(e => e.endsWith('@example.com'))).toBe(true);
    expect(contactos.flatMap(c => (c.rut ? [c.rut] : [])).every(r => r.startsWith('FICTICIO-'))).toBe(true);
    expect(contactos.flatMap(c => (c.telefono ? [c.telefono] : [])).every(t => t.startsWith('+00 0 0000'))).toBe(true);
    expect(datos.personas.flatMap(p => p.cuentas).every(c => c.link.startsWith('https://example.com/'))).toBe(true);
    expect(datos.meta.despachos.filas.flatMap(f => (f.rut ? [f.rut] : [])).every(r => r.startsWith('FICTICIO-'))).toBe(true);
    expect(datos.meta.sintetico).toBe(true);
  });

  test('tiene más de 1.000 personas, para que la lectura paginada cruce una página', () => {
    expect(ESPERADO.personas).toBeGreaterThan(1000);
    expect(ESPERADO.cuentas).toBeGreaterThan(1000);
  });
});

describe('agruparPersonas', () => {
  const datos = crearFixture();
  const personas = agruparPersonas(datos.personas);

  test('junta las plantillas de un mismo usuario, como hace main.js: 1.250 plantillas son 1.235 personas', () => {
    expect(datos.personas).toHaveLength(1250);
    expect(personas).toHaveLength(ESPERADO.personas);
    expect(personas.filter(p => p.fundida)).toHaveLength(15);
  });

  test('el usuario escrito con @, mayúsculas y "/" al final cae en la misma persona', () => {
    // par_004: la segunda plantilla se llama "@PAR_004/".
    const par = personas.find(p => p.ids?.includes('sint-fu-004-b'));
    expect(par.ids).toEqual(['sint-fu-004-a', 'sint-fu-004-b']);
    expect(par.cuentas.map(c => c.red).sort()).toEqual(['INSTA', 'TIK_TOK']);
  });

  test('una cuenta repetida dentro de un par cuenta una sola vez', () => {
    const repetido = personas.find(p => p.ids?.includes('sint-fu-013-b'));
    expect(repetido.cuentas).toHaveLength(1);
  });
});

describe('mapear el fixture entero', () => {
  const { tablas, avisos } = mapear(crearFixture());

  test('da los conteos esperados por tabla', () => {
    expect(Object.fromEntries(Object.entries(tablas).map(([n, f]) => [n, f.length]))).toEqual(ESPERADO);
    // El fixture trae ER sobre 1 a propósito (en la persona y en su cuenta): son avisos, no detienen la carga.
    expect(avisos).toEqual({ piezas_sin_link: 0, piezas_repetidas: 0, er_100: 22, seguidores_0: 0, numeros_texto: 0, fechas_raras: 0 });
  });

  test('cada tabla lleva siempre las mismas columnas en todas sus filas (un upsert en lote pone en null las que falten)', () => {
    // BUG-3: las de `siLasTrae` (contactos) van solo si la fuente las trae; cargar.js escribe un lote por forma.
    for (const [nombre, filas] of Object.entries(tablas)) {
      const opcionales = TABLAS[nombre].siLasTrae || [];
      const formas = new Set(filas.map(f => Object.keys(f).filter(k => !opcionales.includes(k)).join()));
      expect(formas.size, nombre).toBe(1);
    }
  });

  test('las claves naturales no se repiten', () => {
    const unicas = (filas, clave) => new Set(filas.map(clave)).size === filas.length;
    expect(unicas(tablas.personas, f => f.id)).toBe(true);
    expect(unicas(tablas.cuentas, f => `${f.red}|${f.usuario_norm}`)).toBe(true);
    expect(unicas(tablas.campana_creadores, f => `${f.campana_id}|${f.persona_id}`)).toBe(true);
    expect(unicas(tablas.piezas, f => `${f.persona_id}|${f.link}`)).toBe(true);
    expect(unicas(tablas.despachos, f => `${f.archivo}|${f.hoja}|${f.extra.fila}`)).toBe(true);
  });

  test('toda fila apunta a una persona o campaña que también se carga', () => {
    const personas = new Set(tablas.personas.map(f => f.id));
    const campanas = new Set(tablas.campanas.map(f => f.id));
    for (const t of ['cuentas', 'contactos', 'campana_creadores', 'piezas']) {
      expect(tablas[t].every(f => personas.has(f.persona_id)), t).toBe(true);
    }
    expect(tablas.campana_creadores.every(f => campanas.has(f.campana_id))).toBe(true);
    expect(tablas.despachos.filter(f => f.persona_id).every(f => personas.has(f.persona_id))).toBe(true);
  });

  test('12 de los 30 despachos se cruzan con la base (por metaid, también de una plantilla fundida, o por handle)', () => {
    expect(tablas.despachos.filter(f => f.persona_id)).toHaveLength(12);
    // La fila cruzada por el metaid de la segunda plantilla de un par llega a la persona fundida (la primera).
    const cruzada = tablas.despachos.find(f => f.extra.metaid === 'sint-fu-001-b');
    expect(cruzada.persona_id).toBe('sint-fu-001-a');
  });

  test('ninguna fila trae columnas del equipo: personalidad, foto, audiencia_manual, campana_id, fecha ni version', () => {
    const prohibidas = { personas: ['personalidad', 'foto', 'version'], cuentas: ['audiencia_manual'], piezas: ['campana_id'],
      despachos: ['fecha'], config_equipo: ['cfg', 'formulas', 'noticias', 'equipo'], campanas: ['version'] };
    for (const [tabla, columnas] of Object.entries(prohibidas)) {
      for (const c of columnas) expect(tablas[tabla][0], `${tabla}.${c}`).not.toHaveProperty(c);
    }
  });

  test('el ER sigue en fracción: sale tal como está en el JSON', () => {
    const datos = crearFixture();
    const sola = datos.personas.find(p => p.id === 'sint-sc-0000');
    const fila = tablas.personas.find(f => f.id === 'sint-sc-0000');
    expect(fila.er).toBe(sola.er);
    expect(fila.er).toBeLessThan(1);
    const cuenta = tablas.cuentas.find(f => f.persona_id === 'sint-sc-0000');
    expect(cuenta.er).toBe(sola.cuentas[0].er);
  });
});

/* ---------- reglas, una por una, con datos mínimos ---------- */
const plantilla = (extra = {}) => ({
  id: 'p1', u: 'ana', nom: 'Ana de Prueba', ini: 'AN', sc: 1, seg: 12000, tramo: 'Micro', tramo_lbl: 'MICRO-INFLUENCER',
  er: 0.045, er_decl: 1, comuna: 'Comuna Uno', redes: ['INSTA'],
  cuentas: [{ red: 'INSTA', u: 'ana', link: 'https://example.com/ana', seg: 12000, er: 0.045, tramo: 'Micro', sc: 1 }],
  contacto: { origen: 'LISTA DE PRUEBA', nicho: 'humor', rut: 'FICTICIO-1', telefono: '+00 0 0000 0001', email: 'ana@example.com',
    direccion: 'Calle Ficticia 1', tarifa: 90000, rut_ok: true, comentario: 'nota inventada' },
  ...extra,
});

describe('filaPersona', () => {
  test('lo que tiene columna va a su columna y el resto, entero, a extra', () => {
    const fila = filaPersona(plantilla({ fee: 1500, labels: null, marcas: [{ marca: 'M', piezas: 1, emv: 2, ultima: '2026-01-01' }] }));
    expect(fila).toMatchObject({
      id: 'p1', usuario: 'ana', usuario_norm: 'ana', nombre: 'Ana de Prueba', tramo: 'Micro', seg: 12000, er: 0.045,
      comuna: 'Comuna Uno', nicho: 'humor', origen: 'import',
    });
    expect(fila.extra).toEqual({
      ini: 'AN', sc: 1, tramo_lbl: 'MICRO-INFLUENCER', er_decl: 1, redes: ['INSTA'], fee: 1500, labels: null,
      marcas: [{ marca: 'M', piezas: 1, emv: 2, ultima: '2026-01-01' }],
    });
  });

  test('normaliza el usuario con normU0 y completa lo que falta: sin seguidores es 0, sin ER es null', () => {
    const fila = filaPersona(plantilla({ u: ' @Ana.Prueba/ ', seg: null, er: undefined, nom: undefined, contacto: undefined }));
    expect(fila.usuario).toBe(' @Ana.Prueba/ ');
    expect(fila.usuario_norm).toBe('ana.prueba');
    expect(fila).toMatchObject({ seg: 0, er: null, nombre: null, nicho: null });
  });
});

describe('filasCuentas', () => {
  test('la audiencia lleva edades, países, ciudades y % de mujeres; el resto de la medición, a extra', () => {
    const p = plantilla({ cuentas: [{ red: 'TIK_TOK', u: '@Ana', link: 'https://example.com/t/ana', seg: 500, er: null,
      tramo: 'Nano', posts: 7, likes: 12.5, coms: 3.5, score: null, muj: 0.6, edades: [0, 0.5, 0.5, 0, 0, 0],
      paises: [['CL', 0.9]], ciudades: [['Ciudad Uno', 0.4]] }] });
    const [c] = filasCuentas(p);
    expect(c).toMatchObject({ persona_id: 'p1', red: 'TIK_TOK', usuario: '@Ana', usuario_norm: 'ana', seg: 500, er: null, tramo: 'Nano' });
    expect(c.audiencia).toEqual({ edades: [0, 0.5, 0.5, 0, 0, 0], paises: [['CL', 0.9]], ciudades: [['Ciudad Uno', 0.4]], muj: 0.6 });
    expect(c.extra).toEqual({ posts: 7, likes: 12.5, coms: 3.5, score: null });
  });

  test('una cuenta sin medición tiene la audiencia vacía', () => {
    const [c] = filasCuentas(plantilla());
    expect(c.audiencia).toEqual({});
    expect(c.extra).toEqual({ sc: 1 });
  });
});

describe('filaContacto', () => {
  test('rut, teléfono, dirección, email y tarifa tienen columna; lo demás va a extra', () => {
    expect(filaContacto(plantilla())).toEqual({
      persona_id: 'p1', rut: 'FICTICIO-1', telefono: '+00 0 0000 0001', direccion: 'Calle Ficticia 1', email: 'ana@example.com',
      tarifa: 90000, extra: { origen: 'LISTA DE PRUEBA', nicho: 'humor', rut_ok: true, comentario: 'nota inventada' },
    });
  });
  test('una persona sin contacto, o con el contacto vacío, no tiene fila', () => {
    expect(filaContacto(plantilla({ contacto: undefined }))).toBeNull();
    expect(filaContacto(plantilla({ contacto: {} }))).toBeNull();
  });
  test('BUG-3: lo que la fuente trae vacío no va en la fila (reimportar no deja en null lo que ya está en la base)', () => {
    const fila = filaContacto(plantilla({ contacto: { origen: 'LISTA DE PRUEBA', rut: 'FICTICIO-1', telefono: '  ',
      direccion: null, email: '' } }));
    expect(fila).toEqual({ persona_id: 'p1', rut: 'FICTICIO-1', extra: { origen: 'LISTA DE PRUEBA' } });
    expect(fila).not.toHaveProperty('telefono');
    expect(fila).not.toHaveProperty('direccion');
    expect(fila).not.toHaveProperty('tarifa');
  });
});

describe('campañas y hist', () => {
  const campana = { id: 'camp-1', nombre: 'Campaña Uno', tipo: 'campana', cliente: 'Cliente', desde: '2026-08-01', hasta: null,
    redes: 'INSTA', influencers: 3, perfiles: 4, activos: 2, piezas: 2, impresiones: 1000.5, emv: null, archivo: 'a.xlsx', carga: '2026-09-01' };

  test('filaCampana: todas las columnas del JSON, origen import y lo extra a extra', () => {
    expect(filaCampana({ ...campana, nota: 'x' })).toEqual({ ...campana, origen: 'import', extra: { nota: 'x' } });
  });

  test('hist → campana_creadores: act es "publicó" y pub, cuántas piezas', () => {
    const p = plantilla({ hist: [{ c: 'Campaña Uno', cli: 'Cliente', tipo: 'campana', desde: '2026-08-01', act: 1, pub: 2, imp: 500, emv: 1000, redes: ['INSTA'] },
      { c: 'Campaña Uno', act: 0, pub: 0, imp: 0, emv: 0 }] });
    const faltas = { sinCampana: 0 };
    const filas = filasHist(p, new Map([['Campaña Uno', 'camp-1']]), faltas);
    expect(filas[0]).toEqual({ campana_id: 'camp-1', persona_id: 'p1', piezas: 2, activado: true, publico: true, impresiones: 500,
      emv: 1000, extra: { cli: 'Cliente', tipo: 'campana', desde: '2026-08-01', redes: ['INSTA'] } });
    expect(filas[1]).toMatchObject({ piezas: 0, activado: false, publico: false });
    expect(faltas.sinCampana).toBe(0);
  });

  test('un hist que apunta a una campaña que no está en meta.campanas se cuenta, sin repetir su nombre', () => {
    const datos = { meta: { campanas: [campana] }, personas: [plantilla({ hist: [{ c: 'Campaña Secreta', act: 1, pub: 1, imp: 1, emv: 1 }] })] };
    let error;
    try { mapear(datos); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(ErrorImportador);
    expect(error.message).toContain('1 filas de hist apuntan a una campaña que no está en meta.campanas');
    expect(error.message).not.toContain('Secreta');
  });
});

describe('filasPiezas', () => {
  const post = (link, extra = {}) => ({ tipo: 'TK_VIDEO', network: 'TIK_TOK', fecha: '2026-08-10', link, impresiones: 1000, reach: 700,
    likes: 50, comentarios: 2, shares: null, er: 0.05, emv_clp: 4200, hashtags: '#a', menciones: null, likes_ocultos: 0, caption: 'texto', ...extra });

  test('top_posts → piezas, con sus nombres de columna', () => {
    const avisos = { piezas_sin_link: 0, piezas_repetidas: 0 };
    const [pieza] = filasPiezas(plantilla({ top_posts: [post('https://example.com/p/1')] }), avisos);
    expect(pieza).toEqual({ persona_id: 'p1', red: 'TIK_TOK', tipo: 'TK_VIDEO', fecha: '2026-08-10', link: 'https://example.com/p/1',
      impresiones: 1000, alcance: 700, likes: 50, comentarios: 2, compartidos: null, er: 0.05, emv: 4200,
      extra: { hashtags: '#a', menciones: null, likes_ocultos: 0, caption: 'texto',
        texto: { hashtags: ['a'], menciones: [], divulga: false } } });
    expect(pieza).not.toHaveProperty('campana_id');
  });
  test('BUG-8: una pieza con una fecha imposible se carga sin fecha, y la revisión la cuenta (sin el dato)', () => {
    const avisos = { piezas_sin_link: 0, piezas_repetidas: 0 };
    const [pieza] = filasPiezas(plantilla({ top_posts: [post('https://example.com/p/1', { fecha: '2026-02-30' })] }), avisos);
    expect(pieza.fecha).toBeNull();
    const { avisos: delMapeo } = mapear({ meta: {}, personas: [plantilla({ top_posts: [post('https://example.com/p/1',
      { fecha: '2026-02-30' })] })] });
    expect(delMapeo.fechas_raras).toBe(1);
  });

  test('S94: extra.texto lleva los hashtags, las menciones y si el caption declara la publicidad, sin el caption', () => {
    const avisos = { piezas_sin_link: 0, piezas_repetidas: 0 };
    const [pieza] = filasPiezas(plantilla({ top_posts: [post('https://example.com/p/1', {
      hashtags: 'Marca, skincare', menciones: '@Cuenta_Ficticia', caption: 'Colaboración pagada inventada' })] }), avisos);
    expect(pieza.extra.texto).toEqual({ hashtags: ['marca', 'skincare'], menciones: ['cuenta_ficticia'], divulga: true });
    expect(JSON.stringify(pieza.extra.texto)).not.toContain('inventada');
  });

  test('S94: un post sin hashtags, menciones ni caption no lleva texto (no se sabe nada)', () => {
    const avisos = { piezas_sin_link: 0, piezas_repetidas: 0 };
    const [pieza] = filasPiezas(plantilla({ top_posts: [post('https://example.com/p/1', { hashtags: null, caption: null })] }), avisos);
    expect(pieza.extra).not.toHaveProperty('texto');
  });

  test('una pieza repetida se carga una vez y una sin link no se carga: las dos quedan contadas', () => {
    const avisos = { piezas_sin_link: 0, piezas_repetidas: 0 };
    const filas = filasPiezas(plantilla({ top_posts: [post('https://example.com/p/1'), post('https://example.com/p/1'), post(null), post('')] }), avisos);
    expect(filas).toHaveLength(1);
    expect(avisos).toEqual({ piezas_sin_link: 2, piezas_repetidas: 1 });
  });
});

describe('filasDespachos', () => {
  const fila = (extra = {}) => ({ archivo: 'a.xlsx', hoja: 'H1', lote: null, nombre: 'Persona Ficticia', comuna: 'Comuna Uno',
    producto: 'Kit', bultos: 2, rut: 'FICTICIO-9', rut_ok: 1, metaid: null, handle: null, telefono: '+00 0 0000 0009', ...extra });
  const personas = [{ id: 'a', u: 'ana', ids: ['a', 'a2'] }, { id: 'b', u: 'beto' }];

  test('cada fila lleva su posición dentro de su planilla (archivo + hoja) en extra.fila', () => {
    const filas = filasDespachos([fila(), fila(), fila({ hoja: 'H2' }), fila({ archivo: 'b.xlsx' }), fila()], personas);
    expect(filas.map(f => f.extra.fila)).toEqual([1, 2, 1, 1, 3]);
  });

  test('se cruza por metaid (el de cualquier plantilla fundida) o, si no, por handle normalizado', () => {
    const filas = filasDespachos([fila({ metaid: 'a2' }), fila({ handle: '@BETO/' }), fila({ metaid: 'desconocido', handle: 'beto' }), fila()], personas);
    expect(filas.map(f => f.persona_id)).toEqual(['a', 'b', 'b', null]);
  });

  test('rut, teléfono y el resto tienen columna; rut_ok, metaid y handle van a extra', () => {
    const [f] = filasDespachos([fila({ handle: 'beto' })], personas);
    expect(f).toEqual({ persona_id: 'b', archivo: 'a.xlsx', hoja: 'H1', lote: null, nombre: 'Persona Ficticia', rut: 'FICTICIO-9',
      telefono: '+00 0 0000 0009', comuna: 'Comuna Uno', producto: 'Kit', bultos: 2, extra: { fila: 1, rut_ok: 1, metaid: null, handle: 'beto' } });
  });
});

describe('mapear: lo demás', () => {
  test('meta.bench va a la fila única de config_equipo; sin bench no hay fila', () => {
    expect(mapear({ meta: { bench: { er_INSTA: 0.03 } }, personas: [] }).tablas.config_equipo).toEqual([{ id: true, bench: { er_INSTA: 0.03 } }]);
    expect(mapear({ meta: {}, personas: [] }).tablas.config_equipo).toEqual([]);
  });

  test('un JSON vacío da todas las tablas vacías', () => {
    const { tablas } = mapear({ personas: [] });
    expect(Object.values(tablas).every(f => f.length === 0)).toBe(true);
  });

  test('dos personas con la misma cuenta, o con el mismo id, se rechazan con conteos y sin datos', () => {
    const a = plantilla({ id: 'x1', u: 'ana' });
    const b = plantilla({ id: 'x2', u: 'beto', cuentas: [{ red: 'INSTA', u: 'ana', link: 'https://example.com/ana', seg: 1 }] });
    expect(() => mapear({ personas: [a, b] })).toThrow(/1 cuentas repetidas entre personas distintas/);
    const c = plantilla({ id: 'x1', u: 'carla', cuentas: [{ red: 'INSTA', u: 'carla', seg: 1 }] });
    expect(() => mapear({ personas: [a, c] })).toThrow(/1 personas comparten id/);
    try { mapear({ personas: [a, b] }); } catch (e) { expect(e.message).not.toMatch(/ana|beto/); }
  });

  test('una persona sin usuario detiene la carga (revision.js): antes se agrupaba por su id y entraba sin usuario', () => {
    const sin = { ...plantilla({ id: 'sin-u', u: '', cuentas: [{ red: 'INSTA', u: 'cuenta1', seg: 1 }] }) };
    expect(() => mapear({ personas: [sin] })).toThrow(/1 persona sin usuario/);
  });
});

describe('limpiar', () => {
  test('quita lo que JSON no puede escribir: undefined desaparece de los objetos y NaN o Infinity pasan a null', () => {
    expect(limpiar({ a: undefined, b: NaN, c: [1, undefined, Infinity], d: { e: undefined, f: 'x' } }))
      .toEqual({ b: null, c: [1, null, null], d: { f: 'x' } });
  });
  test('conserva los null, los textos y los booleanos', () => {
    expect(limpiar({ a: null, b: 'x', c: false })).toEqual({ a: null, b: 'x', c: false });
  });
});

describe('filaCampana: tipos', () => {
  test('un tipo vacío es "campana" y las fechas que no son AAAA-MM-DD quedan en null', () => {
    const f = filaCampana({ id: 'c', nombre: 'C', tipo: undefined, desde: 'ayer', hasta: '2026-09-30T00:00:00Z', carga: 20260101 });
    expect(f).toMatchObject({ tipo: 'campana', desde: null, hasta: '2026-09-30', carga: null });
  });
  test('BUG-8: una fecha que no existe en el calendario queda en null (Postgres la rechazaría a mitad de la carga)', () => {
    const f = filaCampana({ id: 'c', nombre: 'C', desde: '2026-02-30', hasta: '2026-13-01', carga: '2025-02-29T10:00:00Z' });
    expect(f).toMatchObject({ desde: null, hasta: null, carga: null });
    expect(filaCampana({ id: 'c', nombre: 'C', desde: '2024-02-29', hasta: '2026-12-31' })).toMatchObject({
      desde: '2024-02-29', hasta: '2026-12-31' });
  });
});

describe('idsEstables: el id de una persona fundida no cambia entre exports', () => {
  // Una persona fundida de ficción: la base de la fusión es 'b' (más seguidores), y 'a' fue la base en la carga anterior.
  const fundida = () => ({ id: 'b', ids: ['b', 'a'], u: 'ana', cuentas: [{ red: 'TIK_TOK', u: 'ana' }, { red: 'INSTA', u: '@Ana' }] });
  const persona = (id, origen = 'import') => ({ id, origen });
  const cuenta = (persona_id, red, usuario_norm, extra = {}) => ({ persona_id, red, usuario_norm, extra });

  test('sin nada en la base, queda el id de la fusión', () => {
    const p = fundida();
    const r = idsEstables([p]);
    expect(r.personas[0]).toBe(p);
    expect(r).toMatchObject({ adoptadas: 0, repartidas: 0 });
  });

  test('si una de sus plantillas ya es una persona importada, se usa ese id, sin tocar la persona que recibe', () => {
    const p = fundida();
    const r = idsEstables([p], { personas: [persona('a')], cuentas: [] });
    expect(r.personas[0]).toMatchObject({ id: 'a', ids: ['b', 'a'], u: 'ana' });
    expect(p.id).toBe('b');
    expect(r.adoptadas).toBe(1);
  });

  test('una persona manual no se adopta', () => {
    const r = idsEstables([fundida()], { personas: [persona('a', 'manual')], cuentas: [] });
    expect(r.personas[0].id).toBe('b');
  });

  test('con dos importadas, manda la dueña de las cuentas, también por un usuario que corrigió un admin (alias)', () => {
    const r = idsEstables([fundida()], { personas: [persona('a'), persona('b')],
      cuentas: [cuenta('a', 'INSTA', 'corregida', { alias: ['ana'] })] });
    expect(r.personas[0].id).toBe('a');
    expect(r.repartidas).toBe(0);
  });

  test('con dos importadas y las cuentas repartidas, no elige: queda el id de la fusión y lo cuenta', () => {
    const r = idsEstables([fundida()], { personas: [persona('a'), persona('b')],
      cuentas: [cuenta('a', 'INSTA', 'ana'), cuenta('b', 'TIK_TOK', 'ana')] });
    expect(r.personas[0].id).toBe('b');
    expect(r).toMatchObject({ adoptadas: 0, repartidas: 1 });
  });
});
