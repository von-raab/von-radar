// La base de mentira de la revisión visual: responde lo que el build de test le pide a Supabase (REST de tablas y RPC,
// Auth, Edge Functions, Storage y Realtime) sin Docker ni red, con datos INVENTADOS con la forma de supabase/seed.sql.
// Nunca datos reales: nombres "Ficticio", RUT "FICTICIO-nn", correos @example.com (scripts/chequeo-datos.js lo revisa).
//
// Es siempre la misma, así que dos versiones del código ven exactamente lo mismo y lo único que cambia entre sus
// capturas es el código. No aplica la RLS ni guarda nada: una escritura se contesta como aceptada y se anota.
//
// `responder(pedido)` es una función pura (la usa scripts/revision-visual/base-falsa.test.js desde Node, con el
// cliente de verdad de src/datos/); `enganchar(contexto)` la conecta a un contexto de Playwright. Lo que no sabe
// contestar queda en `desconocidos`: la captura lo imprime y el test falla si la carga lo pide.
//
// Una tabla, una RPC o una Edge Function nueva en src/ se agrega aquí (docs/arquitectura/pruebas.md, "Revisión
// visual"): si no, base-falsa.test.js falla.
export const SUPA = 'http://127.0.0.1:54321';
/** La publishable key con que se arma el build de la revisión: inventada, nunca va a ningún Supabase. */
export const CLAVE_PUBLICA = 'clave-publica-de-mentira';
/** La hora fija de la página: todas las fechas relativas (hoy, vencido, hace 2 días) salen de aquí. */
export const AHORA = new Date('2026-11-20T12:00:00-03:00');
const ISO = AHORA.toISOString();
/** AAAA-MM-DD de dentro de n días desde AHORA. @param {number} n */
const dia = n => { const d = new Date(AHORA); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

export const ADMIN = { id: '5eed0000-0000-4000-8000-000000000002', email: 'ficticio.admin@example.com', nombre: 'Admin Ficticio' };
const EQUIPO = { id: '5eed0000-0000-4000-8000-000000000001', email: 'ficticio.equipo@example.com', nombre: 'Equipo Ficticio' };
export const TOKEN_FORM = ('FormularioFalso' + '0'.repeat(43)).slice(0, 43);
export const TOKEN_LISTA = ('ListaFalsa' + '1'.repeat(43)).slice(0, 43);

// ---------- la sesión ----------
const b64u = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const VENCE = Math.floor(new Date('2031-01-01').getTime() / 1000);
// Un JWT con la forma del de Auth (firma inventada: nadie la verifica). aal1 y sin factores: entra sin código.
const jwt = [b64u({ alg: 'HS256', typ: 'JWT' }), b64u({
  sub: ADMIN.id, aud: 'authenticated', role: 'authenticated', email: ADMIN.email, exp: VENCE, iat: VENCE - 3600,
  aal: 'aal1', amr: [{ method: 'password', timestamp: VENCE - 3600 }], session_id: 'sesion-falsa',
}), 'firma-falsa'].join('.');
export const USUARIO = {
  id: ADMIN.id, aud: 'authenticated', role: 'authenticated', email: ADMIN.email, email_confirmed_at: ISO,
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: { full_name: ADMIN.nombre },
  identities: [], factors: [], created_at: '2026-01-01T00:00:00Z', updated_at: ISO, last_sign_in_at: ISO,
};
/** Lo que se deja en localStorage['radar-sesion'] para entrar como admin sin pasar por el login. */
export const SESION = { access_token: jwt, refresh_token: 'refresco-falso', token_type: 'bearer', expires_in: 3600,
  expires_at: VENCE, user: USUARIO };

// ---------- las tablas ----------
const pad = n => String(n).padStart(2, '0');
const NOMBRES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elena', 'Facundo', 'Gala', 'Hugo', 'Inés', 'Julián'];
const COMUNAS = ['Providencia', 'Ñuñoa', 'Las Condes', 'Santiago', 'Valparaíso'];
const NICHOS = ['moda', 'belleza', 'gastronomía', 'deporte', 'viajes', 'humor'];
const tramoDe = s => s < 10000 ? 'Nano' : s < 100000 ? 'Micro' : s < 1000000 ? 'Macro' : 'Celebrity';
const personas = []; const cuentas = []; const contactos = [];
let idCuenta = 1;
for (let n = 1; n <= 50; n++) {
  const seg = n > 46 ? 1000000 + n * 25000 : 1500 + (n * 7919) % 300000;
  const usuario = `sintetica_${pad(n)}`;
  const id = (n % 3 === 0 ? 'tt:' : 'ig:') + usuario;
  const er = Math.round((5 + (n * 37) % 90) / 1000 * 10000) / 10000;
  personas.push({ id, usuario, nombre: `${NOMBRES[n % 10]} Ficticia ${pad(n)}`, tramo: tramoDe(seg), seg, er,
    comuna: COMUNAS[n % 5], nicho: NICHOS[n % 6], origen: n >= 49 ? 'manual' : 'import',
    personalidad: n % 7 === 0 ? ['cercana', 'humor'] : [], foto: null, extra: { sc: n % 2, ficha_envio: n % 4 === 0 ? 1 : 0 },
    updated_at: '2026-11-01T10:00:00Z' });
  const red = id.startsWith('tt:') ? 'TIK_TOK' : 'INSTA';
  const conAud = /[05]$/.test(usuario);
  cuentas.push({ id: idCuenta++, persona_id: id, red, usuario, link: `https://example.com/${red === 'TIK_TOK' ? 'tiktok' : 'instagram'}/${usuario}`,
    seg, er, tramo: tramoDe(seg), audiencia: conAud ? { edades: [0.10, 0.35, 0.30, 0.15, 0.10], paises: [['Chile', 0.82], ['Argentina', 0.06]],
      ciudades: [['Santiago', 0.55]], muj: 0.64 } : {}, audiencia_manual: {}, extra: {} });
  if (n % 2 === 0) contactos.push({ persona_id: id, rut: `FICTICIO-${pad(n)}`, telefono: `+00 0 0000 00${pad(n)}`,
    direccion: `Calle Ficticia ${pad(n)}, Comuna de Prueba`, email: `${usuario}@example.com`,
    tarifa: n % 4 === 0 ? 150000 : null, ficha_envio: null, tiene_email: null, extra: { nombre_ficha: 'Ficha sintética' } });
}
for (const p of personas.filter(p => /[05]$/.test(p.usuario))) {
  const red = p.id.startsWith('tt:') ? 'INSTA' : 'TIK_TOK';
  cuentas.push({ id: idCuenta++, persona_id: p.id, red, usuario: p.usuario + '.dos', link: `https://example.com/otra-red/${p.usuario}`,
    seg: Math.floor(p.seg / 3), er: p.er, tramo: p.tramo, audiencia: {},
    audiencia_manual: p.usuario.endsWith('10') ? { muj: '60', paises: 'Chile 80, Perú 10' } : {}, extra: {} });
}
const P = n => personas[n - 1].id;

const campanas = [
  { id: 'camp-sintetica-1', nombre: 'Campaña Semilla Uno', tipo: 'campana', cliente: 'Cliente Ficticio A', desde: '2026-08-01', hasta: '2026-08-31',
    redes: 'Instagram, TikTok', origen: 'import', influencers: 10, perfiles: 11, activos: 8, piezas: 6, impresiones: 420000, emv: 1850000,
    archivo: null, carga: '2026-09-01', extra: {}, version: 1, updated_at: '2026-09-01T10:00:00Z', created_by: null, updated_by: null, archivada_en: null },
  { id: 'camp-sintetica-2', nombre: 'Pool Semilla', tipo: 'pool_scouting', cliente: 'Cliente Ficticio B', desde: null, hasta: null,
    redes: 'Instagram', origen: 'radar', influencers: 5, perfiles: 5, activos: null, piezas: null, impresiones: null, emv: null,
    archivo: null, carga: '2026-10-01', extra: {}, version: 1, updated_at: '2026-10-01T10:00:00Z', created_by: null, updated_by: null, archivada_en: null },
  { id: 'camp-activa', nombre: 'Verano Ficticio', tipo: 'campana', cliente: 'Cliente Ficticio C', desde: dia(-15), hasta: dia(20),
    redes: 'Instagram, TikTok', origen: 'radar', influencers: 8, perfiles: 8, activos: null, piezas: null, impresiones: null, emv: null,
    archivo: null, carga: dia(-15), extra: { brief: { formatos: ['Reel'], piezas_por_formato: { Reel: 1 } }, aprobacion: true }, version: 3,
    updated_at: dia(-2) + 'T10:00:00Z', created_by: ADMIN.id, updated_by: ADMIN.id, archivada_en: null },
];
const campana_creadores = [];
for (let n = 1; n <= 10; n++) campana_creadores.push({ campana_id: 'camp-sintetica-1', persona_id: P(n), piezas: 2, activado: true,
  publico: n <= 8, impresiones: 40000, emv: 180000, extra: {}, responsable: null });
for (let n = 11; n <= 15; n++) campana_creadores.push({ campana_id: 'camp-sintetica-2', persona_id: P(n), piezas: 1, activado: null,
  publico: null, impresiones: null, emv: null, extra: {}, responsable: null });
const EST = ['invitado', 'invitado', 'acepto', 'acepto', 'acepto', 'publico', 'publico', 'rechazo'];
for (let i = 0; i < 8; i++) campana_creadores.push({ campana_id: 'camp-activa', persona_id: P(20 + i), piezas: 1, activado: null,
  publico: null, impresiones: null, emv: null, extra: { estado: EST[i], redes_seguir: ['INSTA'], piezas_por_formato: { Reel: 1 } },
  responsable: i % 2 ? ADMIN.id : EQUIPO.id });
campana_creadores.sort((a, b) => a.campana_id.localeCompare(b.campana_id) || a.persona_id.localeCompare(b.persona_id));

const piezas = [];
for (let n = 1; n <= 6; n++) piezas.push({ id: n, persona_id: P(n), campana_id: 'camp-sintetica-1', red: P(n).startsWith('tt:') ? 'TIK_TOK' : 'INSTA',
  tipo: 'reel', fecha: `2026-08-${pad(10 + n)}`, link: `https://example.com/pieza/${personas[n - 1].usuario}`, impresiones: 70000, alcance: 52000,
  likes: 3100, comentarios: 85, compartidos: 40, er: 0.045, emv: 300000, extra: {} });
piezas.push({ id: 7, persona_id: P(25), campana_id: 'camp-activa', red: 'INSTA', tipo: 'reel', fecha: dia(-3),
  link: 'https://example.com/pieza/activa-25', impresiones: 12000, alcance: 9000, likes: 800, comentarios: 30, compartidos: 12, er: 0.07, emv: 50000, extra: {} });

const despachos = [
  { id: 1, persona_id: P(2), archivo: 'despachos-sinteticos.xlsx', hoja: 'Hoja 1', lote: null, nombre: 'Bruno Ficticio', rut: 'FICTICIO-02', comuna: 'Ñuñoa', producto: 'Kit de prueba', bultos: 1, fecha: '2026-09-10', extra: {} },
  { id: 2, persona_id: P(4), archivo: 'despachos-sinteticos.xlsx', hoja: 'Hoja 1', lote: null, nombre: 'Diego Ficticio', rut: 'FICTICIO-04', comuna: 'Santiago', producto: 'Kit de prueba', bultos: 2, fecha: '2026-09-11', extra: {} },
];
const config_equipo = [{ id: true, bench: { er_INSTA: 0.031, er_TIK_TOK: 0.052, emv_imp: 4.2, campana_base: 'camp-sintetica-1' }, cfg: {}, formulas: {},
  noticias: [{ tipo: 'dato', tit: 'Noticia sintética de prueba', txt: 'Texto inventado.', fecha: '1-10-2026' }],
  equipo: [{ n: 'Equipo Ficticio', rol: 'Análisis', acceso: 'Todo' }], version: 4, exigir_codigo_admins: false,
  horas_inactividad: 8, captura: {} }];
const propuestas = [
  { id: 1, owner: EQUIPO.id, nombre: 'Propuesta sintética de moda', estado: 'borrador',
    brief: { cli: 'Cliente Ficticio A', camp: 'Primavera', comuna: '', nicho: 'moda', red: '', min: 5000, pres: 0, pz: 2, soloDesp: false, tramos: ['Micro'] },
    seleccion: [P(1), P(2), P(3)], version: 1, created_at: '2026-11-10T10:00:00Z', updated_at: '2026-11-10T10:00:00Z', updated_by: EQUIPO.id },
  { id: 2, owner: ADMIN.id, nombre: 'Propuesta sintética de deporte', estado: 'enviada',
    brief: { cli: 'Cliente Ficticio B', camp: 'Verano', comuna: '', nicho: 'deporte', red: 'INSTA', min: 0, pres: 2000000, pz: 1, soloDesp: true, tramos: [] },
    seleccion: [P(4), P(5)], version: 1, created_at: '2026-11-12T10:00:00Z', updated_at: '2026-11-12T10:00:00Z', updated_by: ADMIN.id },
];
const ediciones = [
  { id: 1, persona_id: P(1), campo: 'nombre', valor: 'Ana Ficticia Uno', autor: EQUIPO.id, creado: '2026-11-01T10:00:00Z' },
  { id: 2, persona_id: P(2), campo: 'nicho', valor: 'belleza', autor: EQUIPO.id, creado: '2026-11-02T10:00:00Z' },
  { id: 3, persona_id: P(3), campo: 'seg', valor: 25000, autor: ADMIN.id, creado: '2026-11-03T10:00:00Z' },
];
const responsables = [{ id: 1, campana_id: 'camp-activa', propuesta_id: null, user_id: ADMIN.id, agregado_por: ADMIN.id, created_at: dia(-15) + 'T10:00:00Z' }];
const piezas_plan = [];
for (let i = 0; i < 6; i++) piezas_plan.push({ id: i + 1, campana_id: 'camp-activa', persona_id: P(20 + i), red: 'INSTA', formato: 'Reel',
  fecha: dia(i - 2), estado: i === 5 ? 'publicada' : i === 4 ? 'aprobada' : i === 3 ? 'en_revision' : 'pendiente', pieza_id: i === 5 ? 7 : null, orden: 0,
  borrador_link: i === 3 ? 'https://example.com/borrador/23' : i === 4 ? 'https://example.com/borrador/24' : null, revisado_por: null, revisado_en: null, estado_previo: null, extra: {},
  created_by: ADMIN.id, updated_by: ADMIN.id, updated_at: dia(-5) + 'T10:00:00Z' });
const recordatorios = [
  { id: 1, owner: ADMIN.id, persona_id: P(21), campana_id: 'camp-activa', propuesta_id: null, texto: 'Llamar para confirmar dirección', para: dia(0) + 'T15:00:00Z', pospuesto: 0, hecho_en: null, updated_at: dia(-1) + 'T10:00:00Z' },
  { id: 2, owner: ADMIN.id, persona_id: null, campana_id: null, propuesta_id: 2, texto: 'Revisar respuesta del cliente', para: dia(-1) + 'T15:00:00Z', pospuesto: 0, hecho_en: null, updated_at: dia(-2) + 'T10:00:00Z' },
];
const favoritos = [{ owner: ADMIN.id, tipo: 'campana', ref: 'camp-activa', orden: 0 }];
const avisos = [{ id: 1, para: ADMIN.id, tipo: 'asignado', de: EQUIPO.id, persona_id: null, campana_id: 'camp-activa', propuesta_id: null, nota_id: null,
  detalle: {}, leido_en: null, archivado_en: null, creado: dia(-1) + 'T12:00:00Z' }];
const miembros = [
  { user_id: ADMIN.id, email: ADMIN.email, rol: 'admin', nombre: ADMIN.nombre, created_at: '2026-01-01T00:00:00Z' },
  { user_id: EQUIPO.id, email: EQUIPO.email, rol: 'equipo', nombre: EQUIPO.nombre, created_at: '2026-01-01T00:00:00Z' },
];
// Auditoría y Eficiencia: un poco de uso inventado de las dos personas.
const actividad = [];
[[ADMIN.id, 'sesion', { segundos: 1800 }], [ADMIN.id, 'vista', { vista: 'home' }], [ADMIN.id, 'vista', { vista: 'camps' }],
  [ADMIN.id, 'ficha', { id: P(1) }], [ADMIN.id, 'busqueda', { q: 'moda' }], [EQUIPO.id, 'sesion', { segundos: 900 }],
  [EQUIPO.id, 'vista', { vista: 'scout' }], [EQUIPO.id, 'campana', { id: 'camp-activa' }]]
  .forEach(([user_id, tipo, detalle], i) => actividad.push({ id: i + 1, user_id, tipo, detalle, creado: dia(-(i % 4)) + 'T1' + (i % 10) + ':00:00Z' }));

/**
 * Todas las tablas que src/ lee o escribe, con sus filas (vacía = la base no tiene nada de eso). Una tabla nueva va
 * aquí; si la carga (src/datos/cargar.js) la lee, sus filas llevan todas las columnas que pide.
 */
export const TABLAS = {
  personas, cuentas, contactos, campanas, campana_creadores, piezas, despachos, config_equipo, propuestas, ediciones,
  responsables, piezas_plan, recordatorios, favoritos, avisos, miembros, actividad,
  errores_cliente: [], filtros_guardados: [], notas: [], campana_pasos: [], historial: [], enlaces_publicos: [],
  respuestas_formulario: [], historias_capturadas: [], perfiles_metricas: [], pieza_comentarios: [], captura_config: [],
  capturas: [], importaciones: [], respuestas_cliente: [], confirmaciones_cliente: [],
};

/** Una RPC que solo escribe: la base de mentira la da por hecha y no devuelve nada. */
const escribe = () => null;
/**
 * Todas las RPC que src/ llama (src/datos/ con la sesión, src/publico/ sin ella). Las de lectura que pintan algo en
 * las vistas que se capturan traen datos inventados; las demás contestan vacío.
 * @type {Record<string, (args: any) => any>}
 */
export const RPC = {
  // lectura, con sesión
  equipo_asignable: () => miembros.map(m => ({ user_id: m.user_id, nombre: m.nombre })),
  esperando_cliente: () => [],
  linea_de_tiempo: () => [],
  estado_captura: () => null,
  gasto_campana: () => 0,
  cruzar_publicaciones: () => [],
  // S119: los contactos van de a uno por RPC; Auditoría cuenta y lee las lecturas por RPC
  contacto_de: a => contactos.filter(k => (a.p_ids || []).includes(k.persona_id)),
  contar_con_dato: a => contactos.filter(k => k[a.p_campo] != null && !(a.p_fuera || []).includes(k.persona_id)).length,
  contactos_vistos: () => [{ dia: null, personas: 3 }, { dia: dia(0), personas: 2 }, { dia: dia(-1), personas: 1 }],
  // lectura, páginas públicas (/p/…)
  enlace_publico_estado: a => ({ valido: true, tipo: a.p_tipo || (a.p_token === TOKEN_LISTA ? 'lista' : 'formulario'), vence: dia(10) + 'T03:00:00Z' }),
  formulario_publico: () => ({ marca: 'Marca Ficticia', campana: 'Verano Ficticio', desde: dia(-15), hasta: dia(20), usuario: 'sintetica_21',
    plataformas: ['INSTA', 'TIK_TOK'], formatos: ['Reel', 'Historia'], keywords: ['verano', 'ficticio'], dos: ['Mostrar el producto'],
    donts: ['Nombrar a la competencia'], variantes: [{ nombre: 'Talla', opciones: ['S', 'M', 'L'] }], aprobacion: true }),
  lista_publica: () => ({ disponible: true, nombre: 'Propuesta sintética de deporte', fecha: '2026-11-12', confirmada_en: null,
    creadores: [4, 5, 6, 7].map((n, i) => ({ id: P(n), usuario: personas[n - 1].usuario, tramo: personas[n - 1].tramo, seguidores: personas[n - 1].seg,
      er: personas[n - 1].er, audiencia: i === 1 ? { muj: 0.64, paises: [['Chile', 0.82]] } : null, porque: i === 0 ? 'Encaja con el nicho deporte.' : null,
      decision: i === 0 ? 'si' : i === 1 ? 'duda' : null, comentario: i === 0 ? 'Nos gusta.' : null })) }),
  reporte_publico: () => null,
  revision_publica: () => null,
  // escritura
  cambiar_estado_pieza: escribe, volver_estado_pieza: escribe, crear_enlace_publico: escribe, renovar_enlace: escribe,
  cambiar_personalidad: escribe, cambiar_personalidad_lote: escribe, guardar_estado_creador: escribe, quitar_de_campana: escribe,
  quitar_agregados: escribe, guardar_estado_creadores: escribe, asignar_creadores: escribe, quitar_piezas_plan: escribe,
  restaurar_piezas_plan: escribe, quitar_piezas_creadas: escribe, guardar_contacto: escribe,
  enviar_formulario: escribe, responder_lista: escribe, confirmar_lista: escribe, revisar_pieza: escribe,
};

/** Las Edge Functions que src/ llama (functions.invoke). @type {Record<string, () => any>} */
export const FUNCIONES = {
  'admin-usuarios': () => ({ usuarios: miembros.map(u => ({ email: u.email, usuario: u.email.split('@')[0], nombre: u.nombre, rol: u.rol,
    con_cuenta: true, ultimo_acceso: '2026-11-19T15:00:00Z', con_codigo: false, creado: u.created_at, yo: u.user_id === ADMIN.id })) }),
  captura: () => ({ configurado: true, encendida: false, tipos: { publicaciones: true, historias: false, perfiles: false },
    mes: { gastado: 1.5, tope: 20 }, enfriar_horas: 6 }),
};

/** Los buckets de Storage que src/ usa. Ninguna persona de mentira tiene foto: no se firma nada. */
export const BUCKETS = new Set(['fotos', 'historias']);

// ---------- filtros de PostgREST (los que usa la app; uno que no está, se anota) ----------
const RESERVADOS = new Set(['select', 'order', 'limit', 'offset', 'or', 'and', 'on_conflict', 'columns']);
const OPERADORES = new Set(['eq', 'neq', 'is', 'in', 'gte', 'lte', 'gt', 'lt']);
const valorDe = v => v === 'null' ? null : v === 'true' ? true : v === 'false' ? false : v;
/** `not.is.null` → {neg: true, op: 'is', raw: 'null'} @param {string} expr */
const partir = expr => {
  const neg = expr.startsWith('not.');
  const resto = neg ? expr.slice(4) : expr;
  const i = resto.indexOf('.');
  return { neg, op: resto.slice(0, i), raw: resto.slice(i + 1) };
};
const cumple = (fila, col, expr) => {
  const { neg, op, raw } = partir(expr);
  const x = fila[col]; let r;
  if (op === 'eq') r = String(x) === raw;
  else if (op === 'neq') r = String(x) !== raw;
  else if (op === 'is') r = x === valorDe(raw) || (raw === 'null' && x === undefined);
  else if (op === 'in') r = raw.replace(/^\(|\)$/g, '').split(',').map(s => s.replace(/^"|"$/g, '')).includes(String(x));
  else if (op === 'gte') r = x >= raw; else if (op === 'lte') r = x <= raw; else if (op === 'gt') r = x > raw; else r = x < raw;
  return neg ? !r : r;
};

/**
 * @typedef {{metodo: string, url: string, cabeceras?: Record<string, string>, cuerpo?: string | null}} Pedido
 * @typedef {{estado: number, cabeceras: Record<string, string>, cuerpo: string}} Respuesta
 */

/**
 * Una base de mentira nueva, con sus propias listas de lo que no supo contestar (`desconocidos`) y de lo que se quiso
 * escribir (`escrituras`). Los datos son los mismos siempre.
 */
export const crearBaseFalsa = () => {
  /** @type {Set<string>} */
  const desconocidos = new Set();
  /** @type {Set<string>} */
  const escrituras = new Set();
  const CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Content-Range' };
  /** @returns {Respuesta} */
  const json = (cuerpo, estado = 200, cabeceras = {}) => ({ estado, cabeceras: { 'content-type': 'application/json', ...CORS, ...cabeceras },
    cuerpo: cuerpo === undefined ? '' : JSON.stringify(cuerpo) });
  /** @returns {Respuesta} */
  const nada = (estado = 404) => ({ estado, cabeceras: { ...CORS }, cuerpo: '' });
  /** @param {string} que */
  const noSe = (que, r = nada()) => { desconocidos.add(que); return r; };

  /** @param {string} m @param {URL} url @param {Record<string, string>} cab @param {string | null} cuerpo @returns {Respuesta} */
  const tabla = (m, url, cab, cuerpo) => {
    const nombre = url.pathname.slice('/rest/v1/'.length);
    const filas = TABLAS[nombre];
    if (!filas) return noSe('tabla ' + nombre, json([]));
    if (m !== 'GET' && m !== 'HEAD') {
      escrituras.add(m + ' ' + nombre);
      let datos = null; try { datos = JSON.parse(cuerpo || 'null'); } catch { /* sin cuerpo */ }
      const devolver = (cab.prefer || '').includes('return=representation');
      return devolver ? json(Array.isArray(datos) ? datos : [datos], 201) : nada(204);
    }
    let r = filas;
    for (const [col, expr] of url.searchParams) {
      if (RESERVADOS.has(col)) continue;
      const { neg, op } = partir(expr);
      if (!OPERADORES.has(op)) { noSe(`filtro ${nombre}.${col}=${neg ? 'not.' : ''}${op}`); continue; }
      r = r.filter(f => cumple(f, col, expr));
    }
    const total = r.length;
    const desde = Number(url.searchParams.get('offset') || 0);
    const tope = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : Infinity;
    r = r.slice(desde, desde + tope);
    const rango = { 'content-range': r.length ? `${desde}-${desde + r.length - 1}/${total}` : `*/${total}` };
    if ((cab.accept || '').includes('vnd.pgrst.object')) {
      if (r.length === 1) return json(r[0], 200, rango);
      return json({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: '', hint: null }, 406, rango);
    }
    return json(m === 'HEAD' ? undefined : r, 200, rango);
  };

  /** @param {Pedido} pedido @returns {Respuesta} */
  const responder = ({ metodo, url: texto, cabeceras = {}, cuerpo = null }) => {
    const m = metodo.toUpperCase();
    const url = new URL(texto);
    const cab = Object.fromEntries(Object.entries(cabeceras).map(([k, v]) => [k.toLowerCase(), String(v)]));
    if (m === 'OPTIONS') return { estado: 204, cuerpo: '', cabeceras: { ...CORS, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } };
    const ruta = url.pathname;
    if (ruta.startsWith('/auth/v1/')) {
      const que = ruta.slice('/auth/v1/'.length);
      if (que === 'user') return json(USUARIO);
      if (que === 'token') return json(SESION);
      if (que === 'logout') return nada(204);
      if (que.startsWith('factors')) return json([]);
      return noSe(`auth ${m} ${que}`, json({}));
    }
    if (ruta.startsWith('/rest/v1/rpc/')) {
      const nombre = ruta.slice('/rest/v1/rpc/'.length);
      if (!RPC[nombre]) return noSe('rpc ' + nombre, json(null));
      let args = {}; try { args = JSON.parse(cuerpo || '{}') || {}; } catch { /* sin argumentos */ }
      if (RPC[nombre] === escribe) escrituras.add('rpc ' + nombre);
      return json(RPC[nombre](args));
    }
    if (ruta.startsWith('/rest/v1/')) return tabla(m, url, cab, cuerpo);
    if (ruta.startsWith('/functions/v1/')) {
      const nombre = ruta.slice('/functions/v1/'.length);
      return FUNCIONES[nombre] ? json(FUNCIONES[nombre]()) : noSe('función ' + nombre);
    }
    if (ruta.startsWith('/storage/v1/')) {
      const bucket = ruta.split('/').find(p => BUCKETS.has(p));
      if (!bucket) return noSe('storage ' + ruta);
      return m === 'POST' && ruta.includes('/object/sign/') ? json([]) : nada();
    }
    return noSe(`otro ${m} ${ruta}`);
  };

  /**
   * Engancha la base en un contexto de Playwright: los pedidos a SUPA, el WebSocket de Realtime (acepta los join y
   * los latidos, sin cambios) y nada fuera de 127.0.0.1.
   * @param {import('@playwright/test').BrowserContext} ctx
   */
  const enganchar = async ctx => {
    await ctx.route(u => u.href.startsWith(SUPA + '/'), async route => {
      const req = route.request();
      const r = responder({ metodo: req.method(), url: req.url(), cabeceras: req.headers(), cuerpo: req.postData() });
      await route.fulfill({ status: r.estado, headers: r.cabeceras, body: r.cuerpo });
    });
    await ctx.routeWebSocket(/^ws:\/\/127\.0\.0\.1:54321\/realtime\//, ws => {
      ws.onMessage(msg => {
        let d; try { d = JSON.parse(String(msg)); } catch { return; }
        const lista = Array.isArray(d);
        const [join_ref, ref, topic, event, payload] = lista ? d : [d.join_ref, d.ref, d.topic, d.event, d.payload];
        if (!['phx_join', 'heartbeat', 'access_token', 'phx_leave'].includes(event)) return;
        const response = event === 'phx_join'
          ? { postgres_changes: (payload?.config?.postgres_changes || []).map((b, i) => ({ ...b, id: 1000 + i })) } : {};
        const p = { status: 'ok', response };
        ws.send(JSON.stringify(lista ? [join_ref, ref, topic, 'phx_reply', p] : { join_ref, ref, topic, event: 'phx_reply', payload: p }));
        if (event === 'phx_join') {
          const s = { message: 'Subscribed to PostgreSQL', status: 'ok', extension: 'postgres_changes', channel: topic.replace(/^realtime:/, '') };
          ws.send(JSON.stringify(lista ? [null, null, topic, 'system', s] : { topic, event: 'system', payload: s, ref: null }));
        }
      });
    });
    await ctx.route(u => !/^(https?|wss?):\/\/127\.0\.0\.1[:/]/.test(u.href) && !/^(data|blob):/.test(u.href),
      route => { desconocidos.add('externo ' + route.request().url().slice(0, 80)); return route.abort(); });
  };

  return { responder, enganchar, desconocidos, escrituras };
};
