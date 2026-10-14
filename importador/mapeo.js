/* ===== MAPEO: JSON DEL RADAR -> FILAS DE SUPABASE =====
   Funciones puras: entra el JSON tal cual, salen las filas por tabla. No habla con la base, así
   que se puede probar entero sin Supabase. Los números no se tocan: el engagement ya viene en
   fracción en el JSON (la UI lo multiplica por 100 al mostrarlo) y se guarda en fracción. */
import { createHash } from 'node:crypto';
import { agruparPersonas, normU0, corteTramo } from './fusion.js';
import { TABLAS, ORDEN, ORIGEN_IMPORT } from './esquema.js';

/* Id estable y opaco: la misma fila de origen da siempre el mismo id, y el id no deja leer de
   vuelta el nombre ni el RUT que lo generaron. */
const idDe = (prefijo, ...partes) =>
  prefijo + '_' + createHash('sha256').update(partes.map(p => String(p ?? '')).join(' '))
    .digest('hex').slice(0, 16);

const oNull = v => (v === undefined ? null : v);
const sinVacios = o => (o && Object.keys(o).length ? o : null);
const quitar = (obj, llaves) => {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) if (!llaves.includes(k)) out[k] = v;
  return out;
};

/* Campos de la persona que ya tienen su propia tabla o su propia columna. */
const FUERA_DE_METRICAS = ['id', 'ids', 'u', 'nom', 'tramo', 'seg', 'er', 'sc', 'cuentas',
                           'contacto', 'hist', 'top_posts'];
const CONTACTO_COLUMNAS = ['rut', 'telefono', 'direccion', 'email', 'tarifa'];
const AUDIENCIA = ['edades', 'paises', 'ciudades', 'muj', 'likes', 'coms', 'score', 'posts'];
const PIEZA_COLUMNAS = ['tipo', 'network', 'fecha', 'link', 'impresiones', 'reach', 'likes',
                        'comentarios', 'shares', 'er', 'emv_clp'];

const claveDe = (tabla, fila) => TABLAS[tabla].clave.map(c => String(fila[c])).join(' ');

const persona = p => ({
  id: p.id,
  usuario_norm: normU0(p.u) || ('#' + p.id),
  nombre: oNull(p.nom),
  tramo: corteTramo(p.seg || 0),
  seg: oNull(p.seg),
  er: oNull(p.er),
  medida: !p.sc,
  metricas: quitar(p, FUERA_DE_METRICAS),
  origen: ORIGEN_IMPORT,
});

const cuenta = (c, personaId) => {
  const audiencia = {};
  AUDIENCIA.forEach(k => { if (c[k] != null) audiencia[k] = c[k]; });
  return {
    persona_id: personaId,
    red: c.red,
    usuario: oNull(c.u),
    usuario_norm: normU0(c.u),
    link: oNull(c.link),
    seg: oNull(c.seg),
    er: oNull(c.er),
    audiencia: sinVacios(audiencia),
    origen: ORIGEN_IMPORT,
  };
};

const contacto = (co, personaId) => ({
  persona_id: personaId,
  ...Object.fromEntries(CONTACTO_COLUMNAS.map(k => [k, oNull(co[k])])),
  datos: sinVacios(quitar(co, CONTACTO_COLUMNAS)),
  origen: ORIGEN_IMPORT,
});

const campana = c => ({
  id: c.id,
  nombre: oNull(c.nombre),
  tipo: oNull(c.tipo),
  cliente: oNull(c.cliente),
  desde: oNull(c.desde),
  hasta: oNull(c.hasta),
  redes: c.redes || [],
  resumen: quitar(c, ['id', 'nombre', 'tipo', 'cliente', 'desde', 'hasta', 'redes']),
  origen: ORIGEN_IMPORT,
});

const participacion = (h, personaId, campanaId) => ({
  campana_id: campanaId,
  persona_id: personaId,
  activo: !!h.act,
  publicaciones: h.pub || 0,
  impresiones: h.imp || 0,
  emv: h.emv || 0,
  redes: h.redes || [],
  desde: oNull(h.desde),
  origen: ORIGEN_IMPORT,
});

const pieza = (t, personaId) => ({
  id: idDe('pieza', t.link, personaId),
  persona_id: personaId,
  campana_id: null,
  red: oNull(t.network),
  tipo: oNull(t.tipo),
  fecha: oNull(t.fecha),
  link: oNull(t.link),
  impresiones: oNull(t.impresiones),
  reach: oNull(t.reach),
  likes: oNull(t.likes),
  comentarios: oNull(t.comentarios),
  shares: oNull(t.shares),
  er: oNull(t.er),
  emv_clp: oNull(t.emv_clp),
  datos: sinVacios(quitar(t, PIEZA_COLUMNAS)),
  origen: ORIGEN_IMPORT,
});

const despacho = (f, personaId) => ({
  id: idDe('desp', f.archivo, f.hoja, f.lote, f.nombre, f.producto),
  persona_id: personaId,
  archivo: oNull(f.archivo),
  hoja: oNull(f.hoja),
  lote: oNull(f.lote),
  nombre: oNull(f.nombre),
  comuna: oNull(f.comuna),
  producto: oNull(f.producto),
  bultos: oNull(f.bultos),
  rut: oNull(f.rut),
  rut_ok: !!f.rut_ok,
  metaid: oNull(f.metaid),
  handle: oNull(f.handle),
  telefono: oNull(f.telefono),
  origen: ORIGEN_IMPORT,
});

export function mapear(D) {
  const meta = D.meta || {};
  const P = agruparPersonas(D.personas || []);

  const filas = Object.fromEntries(ORDEN.map(t => [t, []]));

  /* Para cruzar los despachos: cada id de plantilla (también los que se fundieron) y cada
     usuario normalizado apuntan a la persona que quedó en la base. */
  const porMetaId = new Map(), porUsuario = new Map();

  P.forEach(p => {
    filas.personas.push(persona(p));
    (p.ids || [p.id]).forEach(id => porMetaId.set(id, p.id));
    porUsuario.set(normU0(p.u), p.id);
    (p.cuentas || []).forEach(c => {
      filas.cuentas.push(cuenta(c, p.id));
      porUsuario.set(normU0(c.u), p.id);
    });
    if (p.contacto && Object.keys(p.contacto).length) {
      filas.contactos.push(contacto(p.contacto, p.id));
    }
    (p.top_posts || []).forEach(t => filas.piezas.push(pieza(t, p.id)));
  });
  porUsuario.delete('');

  const campanas = meta.campanas || [];
  campanas.forEach(c => filas.campanas.push(campana(c)));
  const campanaPorNombre = new Map(campanas.map(c => [c.nombre, c.id]));

  P.forEach(p => (p.hist || []).forEach(h => {
    const campanaId = campanaPorNombre.get(h.c);
    if (!campanaId) return; // campaña que no viene en meta: no hay a qué atar la participación
    filas.campana_creadores.push(participacion(h, p.id, campanaId));
  }));

  const desp = meta.despachos || {};
  (desp.filas || []).forEach(f => {
    const id = porMetaId.get(f.metaid) || porUsuario.get(normU0(f.handle)) || null;
    filas.despachos.push(despacho(f, id));
  });

  filas.config_equipo.push({
    id: 'equipo',
    bench: meta.bench || {},
    meta: { ...quitar(meta, ['bench', 'campanas', 'despachos']),
            despachos: quitar(desp, ['filas']) },
    origen: ORIGEN_IMPORT,
  });

  /* Dos filas con la misma clave natural harían fallar el upsert: gana la última, igual que
     pasaría en la base. */
  ORDEN.forEach(t => {
    const vistas = new Map();
    filas[t].forEach(f => vistas.set(claveDe(t, f), f));
    filas[t] = [...vistas.values()];
  });

  filas.conteos = Object.fromEntries(ORDEN.map(t => [t, filas[t].length]));
  return filas;
}
