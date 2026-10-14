// Fixture SINTÉTICO del importador (S17).
//
// Tiene la misma forma que src/datos/datos.json (`{meta, personas}`, con las mismas claves y los mismos
// tipos), pero todo lo que trae es inventado: nombres de ficción, correos de example.com, "RUT" con el
// texto FICTICIO y links a example.com. Es determinista: la misma llamada da siempre el mismo objeto
// (un generador pseudoaleatorio con semilla fija, nada de Math.random ni de la hora).
//
// Lo usan los tests del mapeo y de la carga (Vitest) y el job `importador` de .github/workflows/supabase.yml,
// que lo escribe a un archivo con fixtures/generar.js y lo carga en el Supabase local.
//
// NUNCA copies datos reales acá (CLAUDE.md, "Datos personales").
import { tramoDe, TRAMO_LBL } from '../../src/calculo/personas.js';

/* ---------------------------------------------------------------------------------------------
   Lo que tiene el fixture, a propósito:
   · 1.250 plantillas = 1.180 de scouting + 40 medidas + 15 pares del mismo usuario en dos redes
     (los pares se funden en una sola persona: 1.235 personas). Pasan de 1.000 para que la lectura
     paginada de la base (PostgREST entrega hasta 1.000 filas por pedido) cruce una página.
   · Las cuatro redes de la base real (INSTA, TIK_TOK, YOUTUBE y TWEET), todos los tramos, ER ausentes,
     ER sobre 1 (piezas virales), `contacto` con y sin datos de envío, `hist` y `top_posts`.
   · Una cuenta repetida dentro de un par (se funde en una), usuarios con @, mayúsculas y "/" al final
     (normU0) y plantillas del mismo usuario lejos una de otra en la lista.
   · Dos campañas (una `campana` y un `pool_scouting` sin fechas) y 30 filas de despacho: 12 cruzadas
     con la base por `metaid` (incluido el id de la segunda plantilla de un par) o por `handle`.
   --------------------------------------------------------------------------------------------- */

/** Lo que tiene que cargarse del fixture (variante 0) en cada tabla. Los tests de Vitest y la CI lo exigen. */
export const ESPERADO = Object.freeze({
  personas: 1235,
  cuentas: 1275,
  contactos: 1235,
  campanas: 2,
  campana_creadores: 40,
  piezas: 32,
  despachos: 30,
  config_equipo: 1,
});

/**
 * Lo que cambia la variante 1 respecto de la 0, tabla por tabla: sirve para probar una carga "con
 * novedades" sobre una base que ya tiene la variante 0 (y trabajo del equipo encima).
 */
export const CAMBIOS_VARIANTE_1 = Object.freeze({
  crea: Object.freeze({ personas: 5, cuentas: 5, contactos: 5, despachos: 1 }),
  actualiza: Object.freeze({ personas: 2, cuentas: 1, contactos: 1, campanas: 1, config_equipo: 1 }),
});

/** Las personas que toca la variante 1 (los tests las buscan por id). */
export const VARIANTE_1 = Object.freeze({
  conSeguidoresNuevos: 'sint-sc-0003',   // seg + 1000, en la persona y en su cuenta
  conNombreNuevo: 'sint-sc-0004',        // cambia el nombre
  conTelefonoNuevo: 'sint-sc-0005',      // cambia contacto.telefono
  nuevas: Object.freeze(['sint-nv-0001', 'sint-nv-0002', 'sint-nv-0003', 'sint-nv-0004', 'sint-nv-0005']),
});

const N_SCOUTING = 1180;
const N_MEDIDAS = 40;
const N_PARES = 15;

/* ---------- utilidades ---------- */
// mulberry32: pequeño, rápido y suficiente para inventar números.
const generador = semilla => {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const pad = (n, ancho = 4) => String(n).padStart(ancho, '0');
const redondear = (x, dec = 4) => Math.round(x * 10 ** dec) / 10 ** dec;
const suma = (lista, f = x => x) => lista.reduce((a, x) => a + f(x), 0);

const NOMBRES = ['alba', 'brisa', 'cielo', 'dalia', 'estela', 'flora', 'greta', 'hada', 'iris', 'jade', 'kira', 'lila'];
const COMUNAS = ['Comuna Uno', 'Comuna Dos', 'Comuna Tres', 'Comuna Cuatro', 'Comuna Cinco'];
const NICHOS = ['humor ficticio', 'belleza de prueba', 'deporte inventado', 'viajes de mentira', 'cocina sintética'];
const LINK = {
  INSTA: u => `https://example.com/instagram/${u}`,
  TIK_TOK: u => `https://example.com/tiktok/@${u}`,
  YOUTUBE: u => `https://example.com/youtube/${u}`,
  TWEET: u => `https://example.com/x/${u}`,
};
const TIPO_POST = { INSTA: 'IG_VIDEO', TIK_TOK: 'TK_VIDEO' };
const EDADES = ['13-17', '18-24', '25-34', '35-44', '45-64', '65+'];
const CAMPANA = Object.freeze({
  id: 'camp-sintetica-uno', nombre: 'Campaña Sintética Uno', cliente: 'Ficticio A', desde: '2026-08-01', hasta: '2026-08-31',
});
const POOL = Object.freeze({ id: 'pool-sintetico', nombre: 'Pool Sintético (pool)', cliente: 'Ficticio B' });

const iniciales = u => (u.replace(/[^a-z0-9]/gi, '').slice(0, 2) || '?').toUpperCase();
const tramoLbl = seg => TRAMO_LBL[tramoDe(seg)].toUpperCase();
const reparto = (az, n) => {
  const pesos = Array.from({ length: n }, () => 0.05 + az());
  const total = suma(pesos);
  return pesos.map(x => redondear(x / total));
};

/** Arma el fixture con la forma del JSON real. La variante 1 le agrega las novedades de CAMBIOS_VARIANTE_1. */
export const crearFixture = ({ variante = 0, semilla = 20261014 } = {}) => {
  const az = generador(semilla);
  const seguidores = () => Math.round(10 ** (3 + 3.4 * az()));

  /* ---------- plantillas de scouting: sc = 1 y una sola cuenta ---------- */
  const scouting = (id, u, i, { red, seg = seguidores() } = {}) => {
    const r = red ?? (i % 400 === 7 ? 'YOUTUBE' : i === 11 ? 'TWEET' : i % 4 === 0 ? 'TIK_TOK' : 'INSTA');
    const tieneEr = i % 10 !== 9;
    const er = !tieneEr ? null : i % 97 === 5 ? redondear(1 + 20 * az()) : redondear(0.004 + 0.116 * az());
    const nom = i % 600 === 1 ? null : `Creadora Sintética ${pad(i)}`;
    const contacto = { origen: i % 2 ? 'LISTA SINTETICA B' : 'LISTA SINTETICA A' };
    if (nom) contacto.nombre_ficha = nom;
    if (i % 10 < 7) contacto.comentario = `Comentario inventado ${pad(i)}`;
    if (i % 4 === 0) Object.assign(contacto, {
      quiere_regalo: 'SI', cumple_requisitos: 'SI', filtrado: 'NO', estado: i % 8 === 0 ? 'ENVIADO' : 'PENDIENTE' });
    if (i % 5 === 0) contacto.nicho = NICHOS[i % NICHOS.length];
    const conEnvio = i % 11 === 0;
    if (conEnvio) Object.assign(contacto, {
      rut: `FICTICIO-${pad(i, 5)}`, rut_ok: i % 33 !== 0, telefono: `+00 0 0000 ${pad(i)}`,
      direccion: `Calle Ficticia ${i + 1}`, comuna: COMUNAS[i % COMUNAS.length] });
    if (i % 7 === 0) contacto.email = `creadora${pad(i)}@example.com`;
    if (i % 29 === 0) contacto.tarifa = 50000 + (i % 10) * 10000;
    if (i % 30 === 0) contacto.website = `https://example.com/sitio/${u}`;
    if (i % 12 === 0) contacto.pais = 'Chile';

    const p = {
      id, u, sc: 1, ini: iniciales(u),
      cuentas: [{ red: r, u, link: LINK[r](u), seg, er, tramo: tramoDe(seg), sc: 1 }],
      redes: [r], seg, tramo: tramoDe(seg), tramo_lbl: tramoLbl(seg), contacto, nom,
    };
    if (tieneEr) { p.er = er; p.er_decl = 1; }
    if (i % 25 === 0) p.comuna = i % 50 === 0 ? null : COMUNAS[i % COMUNAS.length];
    if (conEnvio) p.ficha_envio = 1;
    if (i % 50 === 3) p.fee = i % 100 === 3 ? null : 80000 + i;
    return p;
  };

  /* ---------- plantillas medidas: las de una exportación (sin `sc`, con audiencia) ---------- */
  const cuentaMedida = (red, u, seg, edadesNulas) => ({
    red, u, link: LINK[red](u), seg, er: redondear(0.01 + 0.08 * az()),
    posts: 3 + Math.floor(az() * 20), likes: redondear(100 + az() * 5000, 1), coms: redondear(5 + az() * 200, 1),
    score: az() < 0.7 ? redondear(az(), 3) : null, muj: az() < 0.9 ? redondear(az(), 3) : null,
    tramo: tramoDe(seg),
    edades: edadesNulas ? Array(6).fill(null) : reparto(az, 6),
    paises: [['CL', redondear(0.6 + 0.3 * az())], ['AR', 0.06], ['PE', 0.03]],
    ciudades: [['Ciudad Uno', redondear(0.3 + 0.2 * az())], ['Ciudad Dos', 0.15], ['Ciudad Tres', 0.08]],
  });
  // El promedio por seguidores de un campo, ignorando las cuentas que no lo traen.
  const ponderar = (cuentas, campo) => {
    const con = cuentas.filter(c => c[campo] != null);
    const peso = suma(con, c => c.seg);
    return peso ? suma(con, c => c[campo] * c.seg) / peso : null;
  };
  const redondeo = (x, dec) => x == null ? null : redondear(x, dec);

  const medida = (id, u, k, { reds, hist, conPost, diaPost = 10 }) => {
    const nom = `Creadora Medida ${pad(k)}`;
    const cuentas = reds.map(red => cuentaMedida(red, u, seguidores(), k % 17 === 0));
    const seg = suma(cuentas, c => c.seg);
    const conEdades = cuentas.filter(c => c.edades.some(v => v != null));
    const edades = conEdades.length
      ? EDADES.map((_, j) => redondear(suma(conEdades, c => (c.edades[j] || 0) * c.seg) / suma(conEdades, c => c.seg)))
      : Array(6).fill(null);
    const publica = Boolean(hist && hist.act);
    const p = {
      id, u, nom, ini: iniciales(u), cuentas, redes: reds, seg, tramo: tramoDe(seg), tramo_lbl: tramoLbl(seg),
      er: redondeo(ponderar(cuentas, 'er')), likes: redondeo(ponderar(cuentas, 'likes'), 1),
      coms: redondeo(ponderar(cuentas, 'coms'), 1), score: redondeo(ponderar(cuentas, 'score'), 3),
      muj: redondeo(ponderar(cuentas, 'muj'), 3),
      edades, edad_top: conEdades.length ? EDADES[edades.indexOf(Math.max(...edades))] : null,
      paises: cuentas[0].paises, ciudades: cuentas[0].ciudades,
      comuna: null, posts_tot: suma(cuentas, c => c.posts), n_camp: publica ? 1 : 0,
      emv_hist: publica ? redondear(hist.emv, 1) : null,
      activado: publica ? 1 : 0, invitada: 1, tiene_email: 1, ficha_envio: k % 4 === 0 ? 1 : 0, tiene_agente: 0,
      contacto: {
        email: `medida${pad(k)}@example.com`, pais: 'Chile', website: `https://example.com/sitio/${u}`,
        nombre_ficha: nom, origen: 'EXPORT SINTETICO' },
      fee: null, labels: null, d_seg: null, d_er: null,
      marcas: publica ? [{ marca: 'Marca Ficticia A', piezas: 1, emv: redondear(hist.emv, 1), ultima: '2026-08-10' }] : [],
      clientes: hist ? [CAMPANA.cliente] : [],
      hist: hist ? [{
        c: CAMPANA.nombre, cli: CAMPANA.cliente, tipo: 'campana', desde: CAMPANA.desde,
        act: hist.act, pub: hist.act, imp: hist.imp, emv: hist.emv, redes: reds }] : [],
      top_posts: [],
    };
    if (conPost) {
      const red = reds[0];
      const impresiones = redondear(20000 + az() * 80000, 1);
      p.top_posts.push({
        tipo: TIPO_POST[red], network: red, fecha: `2026-08-${pad(diaPost, 2)}`,
        link: `https://example.com/post/${id}`, impresiones, reach: redondear(impresiones * 0.7, 1),
        likes: redondear(impresiones * 0.05, 1), comentarios: redondear(impresiones * 0.002, 1),
        shares: k % 5 === 0 ? null : redondear(impresiones * 0.001, 1), er: redondear(0.01 + 0.1 * az()),
        emv_clp: redondear(impresiones * 4.2, 1), hashtags: k % 8 === 0 ? null : '#sintetico #prueba',
        menciones: k % 6 === 0 ? null : '@cuenta_ficticia', likes_ocultos: k % 2, caption: `Texto inventado ${pad(k)}` });
    }
    return p;
  };
  // Lo que dejó una persona en la campaña: publicó (con impresiones y EMV) o no publicó (ceros).
  const resultado = publico => publico
    ? { act: 1, imp: redondear(20000 + az() * 80000, 1), emv: redondear(80000 + az() * 300000, 1) }
    : { act: 0, imp: 0, emv: 0 };

  /* ---------- las listas ---------- */
  const medidas = [];
  for (let k = 0; k < N_MEDIDAS; k++) {
    medidas.push(medida(`sint-me-${pad(k)}`, `medida_${pad(k)}`, k, {
      reds: k % 3 === 0 ? ['INSTA'] : ['INSTA', 'TIK_TOK'],
      hist: k < 30 ? resultado(k < 22) : null,
      conPost: k < 22, diaPost: 1 + (k % 28) }));
  }

  // Los 15 pares: la misma persona con dos plantillas, una por red. En tres, la segunda trae el usuario
  // escrito distinto (@, mayúsculas, "/" al final) y en uno repite la misma cuenta de la primera.
  const paresA = [], paresB = [];
  for (let m = 0; m < N_PARES; m++) {
    const u = `par_${pad(m, 3)}`;
    const uB = m % 5 === 4 ? `@${u.toUpperCase()}/` : u;
    const idA = `sint-fu-${pad(m, 3)}-a`, idB = `sint-fu-${pad(m, 3)}-b`;
    const redB = m === 13 ? 'INSTA' : 'TIK_TOK';
    const k = 100 + m;        // numeración propia para los nombres inventados
    switch (m % 3) {
      case 0:                 // dos fichas de scouting
        paresA.push(scouting(idA, u, k, { red: 'INSTA' }));
        paresB.push(scouting(idB, uB, k + 1000, { red: redB }));
        break;
      case 1:                 // una medida y una ficha de scouting
        paresA.push(medida(idA, u, k, { reds: ['INSTA'], hist: resultado(true), conPost: false }));
        paresB.push(scouting(idB, uB, k + 1000, { red: redB }));
        break;
      default:                // dos medidas, las dos con su pieza
        paresA.push(medida(idA, u, k, { reds: ['INSTA'], hist: resultado(true), conPost: true, diaPost: 12 }));
        paresB.push(medida(idB, uB, k + 1000, { reds: [redB], hist: resultado(true), conPost: true, diaPost: 13 }));
    }
  }

  const solas = [];
  for (let i = 0; i < N_SCOUTING; i++) {
    solas.push(scouting(`sint-sc-${pad(i)}`, `${NOMBRES[i % NOMBRES.length]}_${pad(i)}`, i));
  }

  const nuevas = [];
  if (variante === 1) {
    VARIANTE_1.nuevas.forEach((id, j) => nuevas.push(scouting(id, `novedad_${pad(j + 1)}`, 2000 + j, { red: 'INSTA' })));
    const conSeg = solas.find(p => p.id === VARIANTE_1.conSeguidoresNuevos);
    conSeg.seg += 1000;
    Object.assign(conSeg, { tramo: tramoDe(conSeg.seg), tramo_lbl: tramoLbl(conSeg.seg) });
    Object.assign(conSeg.cuentas[0], { seg: conSeg.seg, tramo: conSeg.tramo });
    solas.find(p => p.id === VARIANTE_1.conNombreNuevo).nom = 'Creadora Sintética Renombrada';
    solas.find(p => p.id === VARIANTE_1.conTelefonoNuevo).contacto.telefono = '+00 0 0000 9999';
  }

  // Las plantillas del mismo usuario quedan lejos una de otra: primero las medidas y las A de los pares,
  // después las de scouting y al final las B de los pares.
  const personas = [...medidas, ...paresA, ...solas, ...nuevas, ...paresB];

  /* ---------- meta ---------- */
  const nPiezas = suma(personas, p => p.top_posts?.length || 0);
  const campanas = [
    { id: CAMPANA.id, nombre: CAMPANA.nombre, tipo: 'campana', cliente: CAMPANA.cliente, desde: CAMPANA.desde,
      hasta: CAMPANA.hasta, redes: 'INSTA, TIK_TOK', influencers: 40, perfiles: 55, activos: 32, piezas: nPiezas,
      impresiones: 1850000.5, emv: variante === 1 ? 7772000.5 : 7770500.5, archivo: 'campana_sintetica.xlsx', carga: '2026-09-01' },
    { id: POOL.id, nombre: POOL.nombre, tipo: 'pool_scouting', cliente: POOL.cliente, desde: null, hasta: null,
      redes: 'INSTA', influencers: 300, perfiles: 320, activos: 0, piezas: 0, impresiones: null, emv: null,
      archivo: 'pool_sintetico.xlsx', carga: '2026-09-15' },
  ];

  const archivos = ['despacho_sintetico_a.xlsx', 'despacho_sintetico_b.xlsx', 'despacho_sintetico_c.xlsx'];
  const hojas = ['HOJA SINTETICA 1', 'HOJA SINTETICA 2', 'HOJA SINTETICA 3'];
  const productos = ['Kit de prueba', 'Cofre inventado', 'Muestra ficticia'];
  // 12 filas cruzadas con la base: 6 por el metaid de una medida, 1 por el metaid de la segunda plantilla de
  // un par (llega a la persona fundida) y 5 por handle (3 en la hoja 1 y 2 en la hoja 2).
  const handleDe = i => `${NOMBRES[i % NOMBRES.length]}_${pad(i)}`;
  const cruceDe = (h, r) => {
    if (h === 0 && r < 6) return { metaid: `sint-me-${pad(r)}`, handle: null };
    if (h === 0 && r === 6) return { metaid: 'sint-fu-001-b', handle: null };
    if (h === 0 && r < 10) return { metaid: null, handle: handleDe(r + 3) };
    if (h === 1 && r < 2) return { metaid: null, handle: handleDe(r + 4) };
    return { metaid: null, handle: null };
  };
  const filas = [];
  hojas.forEach((hoja, h) => {
    for (let r = 0; r < 10; r++) {
      const n = filas.length + 1;
      filas.push({
        archivo: archivos[h], hoja, lote: r % 3 === 0 ? `LOTE-${pad(h * 10 + r, 3)}` : null,
        nombre: `Persona Ficticia ${pad(n)}`, comuna: n % 7 === 0 ? null : COMUNAS[n % COMUNAS.length],
        producto: productos[h], bultos: n % 9 === 0 ? null : 1 + (n % 3),
        rut: n % 13 === 0 ? null : `FICTICIO-${pad(n, 5)}`, rut_ok: n % 13 === 0 || n % 29 === 0 ? 0 : 1,
        ...cruceDe(h, r), telefono: n % 13 === 0 ? null : `+00 0 0000 ${pad(n)}`,
      });
    }
  });
  if (variante === 1) {
    filas.push({
      archivo: archivos[2], hoja: hojas[2], lote: null, nombre: 'Persona Ficticia Agregada', comuna: COMUNAS[0],
      producto: productos[2], bultos: 1, rut: 'FICTICIO-99999', rut_ok: 1, metaid: null, handle: null,
      telefono: '+00 0 0000 9999',
    });
  }
  const contar = (lista, clave) => {
    const cuenta = new Map();
    lista.forEach(x => cuenta.set(clave(x), (cuenta.get(clave(x)) || 0) + 1));
    return [...cuenta.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  };

  const universo = personas.flatMap(p => (p.top_posts || []).map(t => ({
    red: t.network, quien: p.nom, followers: p.seg, impresiones: t.impresiones, emv_clp: t.emv_clp,
    er: t.er, tipo: t.tipo, fecha: t.fecha })));
  const nMedidas = personas.filter(p => !p.sc).length;

  const meta = {
    generado: '2026-10-01', capturas: 1, historia: false,
    n_personas: personas.length, n_medidos: nMedidas, n_scouting: personas.length - nMedidas,
    n_cuentas: suma(personas, p => p.cuentas.length),
    bench: {
      imp_seg_TIK_TOK: 0.42, imp_seg_INSTA: 0.31, emv_imp: 4.2, er_TIK_TOK: 0.052,
      er_INSTA: variante === 1 ? 0.032 : 0.031, n_posts: nPiezas, activacion: 0.78, piezas_prom: 1.1,
      campana_base: CAMPANA.nombre },
    campanas,
    eficiencia: ['Nano', 'Micro', 'Macro', 'Celebrity'].map((tramo, i) => ({
      tramo, invitados: 20 - i, publicaron: 15 - i, piezas: 15 - i, impresiones: 100000.5 * (i + 1),
      emv: 420000.5 * (i + 1), seguidores: 50000 * (i + 1) })),
    eficiencia_red: ['INSTA', 'TIK_TOK'].map((red, i) => ({
      red, piezas: 16 - i, impresiones: 900000.5 / (i + 1), emv: 3780000.5 / (i + 1), seguidores: 700000 / (i + 1) })),
    universo,
    sin_publicar: 8,
    fuentes: [
      { archivo: 'campana_sintetica.xlsx', tipo: 'Export Lefty · campaña', fecha_carga: '2026-09-01' },
      { archivo: 'pool_sintetico.xlsx', tipo: 'Export Lefty · pool de scouting (0 publicaciones)', fecha_carga: '2026-09-15' },
      { archivo: 'lista_sintetica.xlsx', tipo: 'Lista de scouting (0 cruzadas con Lefty)', fecha_carga: '2026-09-20' },
    ],
    despachos: {
      filas, n: filas.length, bultos: suma(filas, f => f.bultos || 0), cruzados: filas.filter(f => f.metaid || f.handle).length,
      rut_malos: filas.filter(f => f.rut && !f.rut_ok).length,
      por_comuna: contar(filas.filter(f => f.comuna), f => f.comuna),
      por_planilla: contar(filas, f => f.hoja),
      por_producto: contar(filas, f => f.producto),
      archivos,
    },
    // Marca de seguridad: el importador se niega a cargar un fixture sintético en un proyecto que no sea local
    // y, en la CI, a cargar cualquier cosa que no la lleve. El JSON real no la tiene.
    sintetico: true,
  };

  return { meta, personas };
};
