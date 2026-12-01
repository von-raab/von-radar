// Salida de la v4 · El correo de Auth de producción: lo que scripts/configurar-correo-produccion.sh manda a la
// Management API de Supabase (PATCH /v1/projects/{ref}/config/auth), armado y revisado acá, en Node y sin
// dependencias, para poder probarlo sin tocar Supabase (scripts/correo-produccion.test.js).
//
// Nombres de los campos: la especificación OpenAPI de la Management API (https://api.supabase.com/api/v1-json,
// UpdateAuthConfigBody y AuthConfigResponse) y las guías "Send emails with custom SMTP" y "Email Templates" de
// supabase.com/docs (revisadas el 2026-11-16). smtp_port es texto en la API.
//
// El bash le pide a este archivo (node scripts/correo-produccion.js <orden> …):
//   revisar  [objetivo]                       valida la casilla, el puerto o la copia antes de llamar a nada
//   mostrar  [objetivo] [--site-url U]        stdin: la config actual; revisa el Site URL y muestra qué cambiaría
//   copia    --ref R                          stdin: la config actual; imprime la copia SIN secretos (para volver atrás)
//   cuerpo   [objetivo]                       el JSON del PATCH; con --remitente lee la contraseña de stdin
//   comparar [objetivo]                       stdin: la config leída después del PATCH; ok / DISTINTO campo por campo
//   mensaje                                   stdin: la respuesta de un error; imprime solo su `message`, recortado
// objetivo: --remitente <casilla> [--puerto 465|587]   o   --copia <archivo> --ref <ref>
//
// Nunca imprime ni guarda la contraseña ni nada que no esté en CAMPOS o INFORMATIVOS: la config que devuelve la API
// trae otros secretos (de proveedores, del CAPTCHA, la contraseña SMTP).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

export const REF = 'fxnohhtyhchxvjhpedzd';
export const SITE_URL = 'https://von-radar.vercel.app';
export const SMTP_HOST = 'smtp.gmail.com';
/** Gmail: 465 es TLS desde el primer byte; 587, STARTTLS. La API no tiene un campo de "modo": lo decide el puerto. */
export const PUERTOS = Object.freeze(['465', '587']);
export const NOMBRE_REMITENTE = 'Radar Von Raab';
/** 24 horas: lo que dicen los correos (y el máximo de Auth). En el panel, "Email OTP Expiration". */
export const OTP_SEGUNDOS = 86400;

/** Lo que el script cambia. La contraseña (smtp_pass) va aparte y nunca está en esta lista. */
export const CAMPOS = Object.freeze([
  'smtp_host', 'smtp_port', 'smtp_user', 'smtp_admin_email', 'smtp_sender_name', 'mailer_otp_exp',
  'mailer_subjects_invite', 'mailer_templates_invite_content',
  'mailer_subjects_recovery', 'mailer_templates_recovery_content',
  // SEG-2: la del Magic Link, sin enlace ni código
  'mailer_subjects_magic_link', 'mailer_templates_magic_link_content',
]);
/** Los que una copia de antes de SEG-2 (la de la salida de la v4) no trae: se restaura sin ellos. */
const NUEVOS_SEG2 = Object.freeze(['mailer_subjects_magic_link', 'mailer_templates_magic_link_content']);
/** Se muestran para revisar a ojo y van en la copia, pero no se cambian. */
export const INFORMATIVOS = Object.freeze(['site_url', 'smtp_max_frequency', 'rate_limit_email_sent', 'external_email_enabled']);
const PLANTILLA = /^mailer_templates_/;

// El mismo patrón con que la API valida smtp_admin_email (UpdateAuthConfigBody).
const CORREO = /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

/**
 * Las plantillas de Auth del repo: el asunto de supabase/config.toml y el HTML del archivo que nombra su content_path.
 * @param {string} raiz la carpeta del repo
 * @returns {Record<'invite' | 'recovery' | 'magic_link', {asunto: string, contenido: string}>}
 */
export const leerPlantillas = (raiz) => {
  const config = readFileSync(join(raiz, 'supabase', 'config.toml'), 'utf8');
  const una = (tipo) => {
    const bloque = config.split(`[auth.email.template.${tipo}]`)[1]?.split(/\n\[/)[0] || '';
    const asunto = bloque.match(/^subject = "(.*)"$/m)?.[1];
    const ruta = bloque.match(/^content_path = "\.\/(supabase\/templates\/[\w.-]+\.html)"$/m)?.[1];
    if (!asunto || !ruta) throw new Error(`supabase/config.toml no trae el asunto o la plantilla de ${tipo}`);
    return { asunto, contenido: readFileSync(join(raiz, ruta), 'utf8') };
  };
  return { invite: una('invite'), recovery: una('recovery'), magic_link: una('magic_link') };
};

/** @param {unknown} remitente @returns {string} el problema, o '' si sirve */
export const validarRemitente = (remitente) => {
  const r = String(remitente ?? '').trim();
  if (!r) return 'Falta la casilla remitente: --remitente <casilla de Google Workspace que manda los correos>.';
  if (!CORREO.test(r)) return 'La casilla remitente no parece un correo: tiene que ser la dirección completa, con @ y dominio.';
  return '';
};

/**
 * Los campos del PATCH, sin la contraseña.
 * @param {{remitente: string, puerto?: string, plantillas: ReturnType<typeof leerPlantillas>}} datos
 * @returns {Record<string, string | number>}
 */
export const armarCampos = ({ remitente, puerto = '465', plantillas }) => {
  const problema = validarRemitente(remitente);
  if (problema) throw new Error(problema);
  if (!PUERTOS.includes(String(puerto))) throw new Error('El puerto de Gmail es 465 o 587.');
  const casilla = String(remitente).trim();
  return {
    smtp_host: SMTP_HOST,
    smtp_port: String(puerto),
    smtp_user: casilla,
    smtp_admin_email: casilla,
    smtp_sender_name: NOMBRE_REMITENTE,
    mailer_otp_exp: OTP_SEGUNDOS,
    mailer_subjects_invite: plantillas.invite.asunto,
    mailer_templates_invite_content: plantillas.invite.contenido,
    mailer_subjects_recovery: plantillas.recovery.asunto,
    mailer_templates_recovery_content: plantillas.recovery.contenido,
    mailer_subjects_magic_link: plantillas.magic_link.asunto,
    mailer_templates_magic_link_content: plantillas.magic_link.contenido,
  };
};

/**
 * La contraseña de aplicación de Google: 16 letras, que Google muestra en grupos de 4 con espacios.
 * El error nunca repite lo que se escribió.
 * @param {unknown} clave @returns {string}
 */
export const limpiarClave = (clave) => {
  const c = String(clave ?? '').replace(/\s+/g, '');
  if (!/^[a-z]{16}$/i.test(c)) {
    throw new Error('La contraseña de aplicación de Google son 16 letras (se pueden pegar con los espacios). No se mandó nada.');
  }
  return c;
};

/** El cuerpo del PATCH con la contraseña, en un objeto nuevo. @param {Record<string, unknown>} campos @param {string} clave */
export const conClave = (campos, clave) => ({ ...campos, smtp_pass: limpiarClave(clave) });

const tomar = (config, claves) => Object.fromEntries(claves.map((k) => [k, config?.[k] ?? null]));

/**
 * El Site URL tiene que ser la dirección del Radar: de ahí sale el enlace de los correos ({{ .SiteURL }}/crear-clave).
 * @param {Record<string, unknown>} config @param {string} [esperado] @returns {string} el problema, o ''
 */
export const revisarSiteUrl = (config, esperado = SITE_URL) => {
  const actual = config?.site_url;
  if (actual === esperado) return '';
  return `El site_url de Auth es «${actual ?? '(vacío)'}» y tiene que ser «${esperado}», sin barra al final: los enlaces ` +
    'de los correos salen de ahí. Corrígelo en Authentication → URL Configuration (docs/despliegue.md, paso 2) y ' +
    'vuelve a correr esto. No se cambió nada.';
};

const vacio = (v) => v === null || v === undefined || v === '';
const huella = (texto) => createHash('sha256').update(String(texto)).digest('hex').slice(0, 12);

/** Un valor para mostrar: el HTML de una plantilla por su largo y su huella, nunca entero. */
const formatear = (campo, v) => {
  if (vacio(v)) return '(vacío)';
  if (PLANTILLA.test(campo)) return `HTML de ${String(v).length} caracteres, sha256 ${huella(v)}`;
  return String(v);
};
const normal = (v) => (vacio(v) ? null : String(v));

/**
 * Una línea por campo: «campo: antes → después», o «(igual)».
 * @param {Record<string, unknown>} actual la config de ahora
 * @param {Record<string, unknown>} campos lo que se mandaría
 * @param {{clave?: boolean}} [opciones] clave: si el PATCH lleva la contraseña
 * @returns {string[]}
 */
export const diferencias = (actual, campos, { clave = true } = {}) => [
  ...Object.keys(campos).map((k) => (normal(actual?.[k]) === normal(campos[k])
    ? `  ${k}: ${formatear(k, campos[k])} (igual)`
    : `  ${k}: ${formatear(k, actual?.[k])} → ${formatear(k, campos[k])}`)),
  clave ? '  smtp_pass: se pide al aplicar; nunca se muestra' : '  smtp_pass: no se toca (la copia no la guarda)',
];

/**
 * Campo por campo, ¿Supabase quedó con lo que se mandó? Una plantilla igual salvo espacios al final cuenta.
 * @param {Record<string, unknown>} esperado @param {Record<string, unknown>} leido
 * @returns {{campo: string, ok: boolean, nota: string}[]}
 */
export const compararCampos = (esperado, leido) => Object.keys(esperado).map((campo) => {
  const a = normal(esperado[campo]);
  const b = normal(leido?.[campo]);
  if (a === b) return { campo, ok: true, nota: '' };
  if (PLANTILLA.test(campo) && a !== null && b !== null && a.trimEnd() === b.trimEnd()) {
    return { campo, ok: true, nota: 'igual salvo espacios al final' };
  }
  return { campo, ok: false,
    nota: `se mandó ${formatear(campo, esperado[campo])}; Supabase tiene ${formatear(campo, leido?.[campo])}` };
});

/**
 * La copia para volver atrás: los valores de antes de lo que se va a cambiar, sin secretos.
 * @param {{ref: string, config: Record<string, unknown>, fecha: string}} datos
 */
export const armarCopia = ({ ref, config, fecha }) => ({
  ref,
  fecha,
  nota: 'Configuración de correo de Auth antes de scripts/configurar-correo-produccion.sh. Sin secretos: la ' +
    'contraseña SMTP no se guarda. Volver atrás: bash scripts/configurar-correo-produccion.sh --restaurar <este archivo>',
  campos: tomar(config, CAMPOS),
  informativos: tomar(config, INFORMATIVOS),
});

/** Los campos de una copia, si es de este proyecto y trae justo CAMPOS. @param {any} copia @param {string} ref */
export const camposDeCopia = (copia, ref) => {
  if (copia?.ref !== ref) throw new Error('La copia es de otro proyecto (su ref no es el de --ref). No se cambió nada.');
  const campos = copia.campos || {};
  const claves = Object.keys(campos).sort();
  const sinSeg2 = CAMPOS.filter((c) => !NUEVOS_SEG2.includes(c));
  if (claves.join() !== [...CAMPOS].sort().join() && claves.join() !== [...sinSeg2].sort().join()) {
    throw new Error('El archivo no es una copia de este script. No se cambió nada.');
  }
  return { ...campos };
};

// ---------------------------------------------------------------------------------------------------------------
// Lo que llama el bash
// ---------------------------------------------------------------------------------------------------------------
const opciones = (args) => {
  const o = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!/^--[a-z-]+$/.test(args[i]) || args[i + 1] === undefined) throw new Error(`Argumento inesperado: ${args[i]}`);
    o[args[i].slice(2)] = args[i + 1];
  }
  return o;
};
const leerStdin = () => readFileSync(0, 'utf8');
const leerJson = (texto, que) => {
  try { return JSON.parse(texto); } catch { throw new Error(`${que} no es JSON.`); }
};

const objetivo = (o) => {
  if (o.copia) {
    const copia = leerJson(readFileSync(o.copia, 'utf8'), 'La copia');
    return { campos: camposDeCopia(copia, o.ref), clave: false };
  }
  return { campos: armarCampos({ remitente: o.remitente, puerto: o.puerto, plantillas: leerPlantillas(join(import.meta.dirname, '..')) }),
    clave: true };
};

const ORDENES = {
  revisar: (o) => { objetivo(o); },
  mostrar: (o) => {
    const actual = leerJson(leerStdin(), 'La config de Auth');
    const problema = revisarSiteUrl(actual, o['site-url'] || SITE_URL);
    if (problema) { console.error(problema); return 1; }
    const { campos, clave } = objetivo(o);
    console.log(`site_url: ${actual.site_url} (bien)`);
    console.log('Informativo (no se cambia):');
    for (const k of INFORMATIVOS.filter((x) => x !== 'site_url')) console.log(`  ${k}: ${formatear(k, actual[k])}`);
    console.log('Cambios:');
    for (const l of diferencias(actual, campos, { clave })) console.log(l);
    return 0;
  },
  copia: (o) => {
    if (!o.ref) throw new Error('Falta --ref.');
    const config = leerJson(leerStdin(), 'La config de Auth');
    console.log(JSON.stringify(armarCopia({ ref: o.ref, config, fecha: new Date().toISOString() }), null, 2));
  },
  cuerpo: (o) => {
    const { campos, clave } = objetivo(o);
    process.stdout.write(JSON.stringify(clave ? conClave(campos, leerStdin()) : campos));
  },
  comparar: (o) => {
    const leido = leerJson(leerStdin(), 'La config de Auth');
    const r = compararCampos(objetivo(o).campos, leido);
    for (const c of r) console.log(`  ${(c.ok ? 'ok' : 'DISTINTO').padEnd(9)} ${c.campo}${c.nota ? `  (${c.nota})` : ''}`);
    return r.every((c) => c.ok) ? 0 : 1;
  },
  mensaje: () => {
    const texto = leerStdin();
    let m;
    try { m = String(JSON.parse(texto)?.message ?? ''); } catch { m = ''; }
    console.log((m || 'sin detalle').replace(/\s+/g, ' ').slice(0, 300));
  },
};

const principal = () => {
  const [orden, ...resto] = process.argv.slice(2);
  try {
    if (!ORDENES[orden]) throw new Error(`Orden desconocida: ${orden ?? '(ninguna)'}`);
    process.exitCode = ORDENES[orden](opciones(resto)) ?? 0;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
};

if (process.argv[1] && basename(process.argv[1]) === 'correo-produccion.js') principal();
