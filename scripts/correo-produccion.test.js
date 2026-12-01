// Salida de la v4 · El correo de Auth de producción (scripts/configurar-correo-produccion.sh y su parte en Node,
// scripts/correo-produccion.js). Nada de esto toca Supabase: lo puro se prueba directo y el script de bash corre contra
// una Management API de mentira en 127.0.0.1 (SUPABASE_API_URL), con un token y una contraseña inventados.
import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CAMPOS, SITE_URL, SMTP_HOST, NOMBRE_REMITENTE, OTP_SEGUNDOS, leerPlantillas, validarRemitente, armarCampos,
  limpiarClave, conClave, revisarSiteUrl, compararCampos, diferencias, armarCopia, camposDeCopia,
} from './correo-produccion.js';

const raiz = join(import.meta.dirname, '..');
const leer = (...ruta) => readFileSync(join(raiz, ...ruta), 'utf8');
const SCRIPT = join(raiz, 'scripts', 'configurar-correo-produccion.sh');
const REMITENTE = 'radar@example.com';
const PLANTILLAS = leerPlantillas(raiz);
// inventados: nunca pueden aparecer en lo que imprime el script ni en la copia
const TOKEN = 'token-de-mentira-0123456789';
const CLAVE = 'abcd efgh ijkl mnop';
const CLAVE_LIMPIA = 'abcdefghijklmnop';
const PASS_VIEJA = 'pass-vieja-del-panel';
const OTRO_SECRETO = 'secreto-de-otro-proveedor';

describe('las plantillas y los asuntos salen del repo', () => {
  test('invitación y recuperación: el HTML entero de supabase/templates/ y el asunto de config.toml', () => {
    expect(PLANTILLAS.invite.contenido).toBe(leer('supabase', 'templates', 'invitacion.html'));
    expect(PLANTILLAS.recovery.contenido).toBe(leer('supabase', 'templates', 'recuperacion.html'));
    expect(PLANTILLAS.invite.asunto).toBe('Crea tu contraseña del Radar Von Raab');
    expect(PLANTILLAS.recovery.asunto).toBe('Tu enlace para crear una contraseña nueva del Radar Von Raab');
    expect(PLANTILLAS.invite.contenido).toContain('{{ .SiteURL }}/crear-clave?token_hash={{ .TokenHash }}&type=invite');
    expect(PLANTILLAS.recovery.contenido).toContain('{{ .SiteURL }}/crear-clave?token_hash={{ .TokenHash }}&type=recovery');
  });
  test('SEG-2: también la del Magic Link, sin enlace', () => {
    expect(PLANTILLAS.magic_link.contenido).toBe(leer('supabase', 'templates', 'enlace-magico.html'));
    expect(PLANTILLAS.magic_link.asunto).toBe('Para entrar al Radar Von Raab, pídele un enlace a un admin');
    expect(PLANTILLAS.magic_link.contenido).not.toContain('ConfirmationURL');
  });
});

describe('armarCampos (lo que se manda, sin la contraseña)', () => {
  const campos = armarCampos({ remitente: REMITENTE, plantillas: PLANTILLAS });

  test('SMTP de Gmail por 465 (TLS directo), la casilla como usuario y remitente, y el nombre del Radar', () => {
    expect(campos).toMatchObject({
      smtp_host: 'smtp.gmail.com', smtp_port: '465', smtp_user: REMITENTE, smtp_admin_email: REMITENTE,
      smtp_sender_name: 'Radar Von Raab',
    });
    expect(SMTP_HOST).toBe('smtp.gmail.com');
    expect(NOMBRE_REMITENTE).toBe('Radar Von Raab');
  });
  test('587 (STARTTLS) se puede pedir; otro puerto no', () => {
    expect(armarCampos({ remitente: REMITENTE, puerto: '587', plantillas: PLANTILLAS }).smtp_port).toBe('587');
    expect(() => armarCampos({ remitente: REMITENTE, puerto: '25', plantillas: PLANTILLAS })).toThrow(/465 o 587/);
  });
  test('las dos plantillas con sus asuntos y el enlace de 24 horas', () => {
    expect(campos.mailer_subjects_invite).toBe(PLANTILLAS.invite.asunto);
    expect(campos.mailer_templates_invite_content).toBe(PLANTILLAS.invite.contenido);
    expect(campos.mailer_subjects_recovery).toBe(PLANTILLAS.recovery.asunto);
    expect(campos.mailer_templates_recovery_content).toBe(PLANTILLAS.recovery.contenido);
    expect(campos.mailer_otp_exp).toBe(86400);
    expect(OTP_SEGUNDOS).toBe(86400);
  });
  test('SEG-2: la plantilla del Magic Link con su asunto', () => {
    expect(campos.mailer_subjects_magic_link).toBe(PLANTILLAS.magic_link.asunto);
    expect(campos.mailer_templates_magic_link_content).toBe(PLANTILLAS.magic_link.contenido);
    expect(CAMPOS).toEqual(expect.arrayContaining(['mailer_subjects_magic_link', 'mailer_templates_magic_link_content']));
  });
  test('justo los campos de CAMPOS, sin la contraseña ni nada más', () => {
    expect(Object.keys(campos).sort()).toEqual([...CAMPOS].sort());
    expect(campos).not.toHaveProperty('smtp_pass');
    expect(CAMPOS).not.toContain('smtp_pass');
  });
  test('una casilla que no es un correo no se acepta', () => {
    expect(validarRemitente(REMITENTE)).toBe('');
    expect(validarRemitente('')).toMatch(/casilla/);
    expect(validarRemitente('radar')).toMatch(/correo/);
    expect(validarRemitente('radar@example')).toMatch(/correo/);
    expect(() => armarCampos({ remitente: 'radar', plantillas: PLANTILLAS })).toThrow();
  });
});

describe('la contraseña de aplicación', () => {
  test('se aceptan las 16 letras con o sin los espacios con que Google las muestra', () => {
    expect(limpiarClave(CLAVE)).toBe(CLAVE_LIMPIA);
    expect(limpiarClave(`  ${CLAVE_LIMPIA}\n`)).toBe(CLAVE_LIMPIA);
  });
  test('otra cosa (vacía, la clave de la cuenta) se rechaza sin repetirla en el error', () => {
    expect(() => limpiarClave('')).toThrow(/16 letras/);
    try { limpiarClave('MiClaveDeLaCuenta2026!'); expect.unreachable(); }
    catch (e) { expect(e.message).toMatch(/16 letras/); expect(e.message).not.toContain('MiClave'); }
  });
  test('conClave suma smtp_pass a una copia, sin tocar los campos', () => {
    const campos = armarCampos({ remitente: REMITENTE, plantillas: PLANTILLAS });
    const cuerpo = conClave(campos, CLAVE);
    expect(cuerpo.smtp_pass).toBe(CLAVE_LIMPIA);
    expect(campos).not.toHaveProperty('smtp_pass');
  });
});

describe('lo que se muestra y se guarda no trae secretos', () => {
  const config = {
    site_url: SITE_URL, smtp_host: null, smtp_pass: PASS_VIEJA, external_google_secret: OTRO_SECRETO,
    security_captcha_secret: OTRO_SECRETO, mailer_otp_exp: 3600, smtp_max_frequency: 60, rate_limit_email_sent: 2,
  };
  test('la copia para volver atrás guarda los valores de antes, sin secretos', () => {
    const copia = armarCopia({ ref: 'refdeprueba', config, fecha: '2026-11-16T12:00:00Z' });
    expect(copia).toMatchObject({ ref: 'refdeprueba', fecha: '2026-11-16T12:00:00Z' });
    expect(copia.campos.mailer_otp_exp).toBe(3600);
    expect(Object.keys(copia.campos).sort()).toEqual([...CAMPOS].sort());
    expect(JSON.stringify(copia)).not.toContain(PASS_VIEJA);
    expect(JSON.stringify(copia)).not.toContain(OTRO_SECRETO);
    expect(camposDeCopia(copia, 'refdeprueba')).toEqual(copia.campos);
    expect(() => camposDeCopia(copia, 'otroref')).toThrow(/otro proyecto/);
    expect(() => camposDeCopia({ campos: { smtp_pass: 'x' } }, 'refdeprueba')).toThrow();
  });
  test('SEG-2: una copia de antes del Magic Link (la de la salida de la v4) se sigue pudiendo restaurar', () => {
    const copia = armarCopia({ ref: 'refdeprueba', config, fecha: '2026-11-16T12:00:00Z' });
    delete copia.campos.mailer_subjects_magic_link;
    delete copia.campos.mailer_templates_magic_link_content;
    expect(camposDeCopia(copia, 'refdeprueba')).toEqual(copia.campos);
  });
  test('diferencias resume cada campo (las plantillas por largo y huella, nunca la contraseña)', () => {
    const campos = armarCampos({ remitente: REMITENTE, plantillas: PLANTILLAS });
    const texto = diferencias(config, campos).join('\n');
    expect(texto).toMatch(/smtp_host: \(vacío\) → smtp\.gmail\.com/);
    expect(texto).toMatch(/mailer_otp_exp: 3600 → 86400/);
    expect(texto).toMatch(/mailer_templates_invite_content: .* → HTML de \d+ caracteres, sha256 [0-9a-f]{12}/);
    expect(texto).toMatch(/smtp_pass: se pide al aplicar; nunca se muestra/);
    expect(texto).not.toContain(PASS_VIEJA);
  });
});

describe('revisarSiteUrl', () => {
  test('tiene que ser la dirección del Radar, sin barra final: los enlaces de los correos salen de ahí', () => {
    expect(revisarSiteUrl({ site_url: SITE_URL })).toBe('');
    expect(SITE_URL).toBe('https://von-radar.vercel.app');
    expect(revisarSiteUrl({ site_url: `${SITE_URL}/` })).toMatch(/site_url/);
    expect(revisarSiteUrl({ site_url: 'http://127.0.0.1:5173' })).toMatch(/127\.0\.0\.1/);
    expect(revisarSiteUrl({ site_url: 'https://otro.example.com' }, 'https://otro.example.com')).toBe('');
  });
});

describe('compararCampos', () => {
  const campos = armarCampos({ remitente: REMITENTE, plantillas: PLANTILLAS });
  test('todo igual: cada campo ok; el puerto vale como texto o número', () => {
    const r = compararCampos(campos, { ...campos, smtp_port: 465, smtp_pass: 'lo que sea' });
    expect(r.every((c) => c.ok)).toBe(true);
    expect(r.map((c) => c.campo).sort()).toEqual([...CAMPOS].sort());
  });
  test('un campo distinto o que falta se marca, y una plantilla igual salvo espacios al final cuenta', () => {
    const r = compararCampos(campos, { ...campos, mailer_otp_exp: 3600, smtp_user: undefined,
      mailer_templates_recovery_content: `${campos.mailer_templates_recovery_content}\n` });
    expect(r.filter((c) => !c.ok).map((c) => c.campo).sort()).toEqual(['mailer_otp_exp', 'smtp_user']);
    expect(r.find((c) => c.campo === 'mailer_templates_recovery_content').nota).toMatch(/espacios/);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// El script de bash contra una Management API de mentira
// ---------------------------------------------------------------------------------------------------------------
const REF = 'refdeprueba0000000000';
let servidor; let api; let estado; let pedidos; let opciones; let respaldos;

const estadoInicial = () => ({
  site_url: SITE_URL, uri_allow_list: `${SITE_URL}/**`, external_email_enabled: true,
  smtp_host: null, smtp_port: null, smtp_user: null, smtp_pass: PASS_VIEJA, smtp_admin_email: null,
  smtp_sender_name: null, smtp_max_frequency: 60, rate_limit_email_sent: 2, mailer_otp_exp: 3600,
  mailer_subjects_invite: 'You have been invited', mailer_templates_invite_content: '<h2>You have been invited</h2>',
  mailer_subjects_recovery: 'Reset Your Password', mailer_templates_recovery_content: '<h2>Reset Password</h2>',
  external_google_secret: OTRO_SECRETO, security_captcha_secret: OTRO_SECRETO,
});

beforeAll(async () => {
  servidor = createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (c) => { cuerpo += c; });
    req.on('end', () => {
      pedidos.push({ metodo: req.method, url: req.url, auth: req.headers.authorization, cuerpo });
      const responder = (codigo, datos) => {
        res.writeHead(codigo, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(datos));
      };
      if (req.headers.authorization !== `Bearer ${TOKEN}`) return responder(401, { message: 'Unauthorized' });
      if (req.url !== `/v1/projects/${REF}/config/auth`) return responder(404, { message: 'Not found' });
      if (req.method === 'GET') return responder(200, estado);
      if (req.method === 'PATCH') {
        const cambios = JSON.parse(cuerpo);
        if (opciones.olvidar) delete cambios[opciones.olvidar];
        estado = { ...estado, ...cambios };
        return responder(200, estado);
      }
      return responder(405, { message: 'Method not allowed' });
    });
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  api = `http://127.0.0.1:${servidor.address().port}`;
});
afterAll(() => new Promise((ok) => servidor.close(ok)));
beforeEach(() => {
  estado = estadoInicial(); pedidos = []; opciones = {};
  respaldos = mkdtempSync(join(tmpdir(), 'radar-correo-'));
  return () => rmSync(respaldos, { recursive: true, force: true });
});

/** Corre el script con stdin `entrada`. El servidor está en este mismo proceso: spawn, nunca execFileSync. */
const correr = (args, { entrada = '', env = {} } = {}) => new Promise((ok, mal) => {
  const p = spawn('bash', [SCRIPT, ...args], {
    env: { ...process.env, SUPABASE_API_URL: api, SUPABASE_ACCESS_TOKEN: TOKEN, RADAR_RESPALDO_DIR: respaldos, ...env },
  });
  let salida = '';
  p.stdout.on('data', (d) => { salida += d; });
  p.stderr.on('data', (d) => { salida += d; });
  p.on('error', mal);
  p.on('close', (codigo) => ok({ codigo, salida }));
  p.stdin.end(entrada);
});
const BASE = ['--ref', REF, '--remitente', REMITENTE];
const patches = () => pedidos.filter((p) => p.metodo === 'PATCH');
const sinFiltraciones = (texto) => {
  for (const s of [TOKEN, CLAVE_LIMPIA, CLAVE, PASS_VIEJA, OTRO_SECRETO]) expect(texto).not.toContain(s);
};

describe('configurar-correo-produccion.sh', () => {
  test('sin argumentos simula: lee, revisa el Site URL y muestra lo que mandaría, sin escribir nada', async () => {
    const { codigo, salida } = await correr(BASE);
    expect(codigo, salida).toBe(0);
    expect(pedidos.map((p) => p.metodo)).toEqual(['GET']);
    expect(salida).toMatch(/Simulación/);
    expect(salida).toMatch(/smtp_host: \(vacío\) → smtp\.gmail\.com/);
    expect(salida).toMatch(/smtp_port: \(vacío\) → 465/);
    expect(salida).toMatch(/mailer_otp_exp: 3600 → 86400/);
    expect(salida).toContain(PLANTILLAS.invite.asunto);
    expect(salida).toMatch(/smtp_pass: se pide al aplicar; nunca se muestra/);
    sinFiltraciones(salida);
    expect(readdirSync(respaldos)).toEqual([]);
  });

  test('sin --remitente o con una casilla mal escrita no hace nada', async () => {
    const a = await correr(['--ref', REF]);
    expect(a.codigo).toBe(2);
    expect(a.salida).toMatch(/--remitente/);
    const b = await correr(['--ref', REF, '--remitente', 'radar']);
    expect(b.codigo).toBe(2);
    expect(pedidos).toEqual([]);
  });

  test('con otro Site URL se detiene antes de tocar nada', async () => {
    estado.site_url = 'http://127.0.0.1:5173';
    const { codigo, salida } = await correr([...BASE, '--aplicar'], { entrada: 'APLICAR\n' + CLAVE + '\n' });
    expect(codigo).toBe(1);
    expect(salida).toMatch(/site_url/);
    expect(patches()).toEqual([]);
    expect(readdirSync(respaldos)).toEqual([]);
  });

  test('un token que no sirve: lo dice, sin mostrarlo', async () => {
    const { codigo, salida } = await correr(BASE, { env: { SUPABASE_ACCESS_TOKEN: 'otro-token-que-no-sirve' } });
    expect(codigo).toBe(1);
    expect(salida).toMatch(/401/);
    expect(salida).not.toContain('otro-token-que-no-sirve');
  });

  test('--aplicar: copia sin secretos fuera del repo, manda todo en un PATCH y confirma campo por campo', async () => {
    const { codigo, salida } = await correr([...BASE, '--aplicar'], { entrada: `APLICAR\n${CLAVE}\n` });
    expect(codigo, salida).toBe(0);
    expect(pedidos.map((p) => p.metodo)).toEqual(['GET', 'PATCH', 'GET']);
    expect(pedidos.every((p) => p.auth === `Bearer ${TOKEN}`)).toBe(true);

    const cuerpo = JSON.parse(patches()[0].cuerpo);
    expect(Object.keys(cuerpo).sort()).toEqual([...CAMPOS, 'smtp_pass'].sort());
    expect(cuerpo).toEqual({ ...armarCampos({ remitente: REMITENTE, plantillas: PLANTILLAS }), smtp_pass: CLAVE_LIMPIA });

    for (const campo of CAMPOS) expect(salida).toMatch(new RegExp(`ok +${campo}`));
    expect(salida).toMatch(/Listo/);
    sinFiltraciones(salida);

    const [archivo] = readdirSync(respaldos);
    expect(archivo).toMatch(/^auth-correo-refdeprueba0000000000-\d{8}T\d{6}Z\.json$/);
    expect(salida).toContain(join(respaldos, archivo));
    const ruta = join(respaldos, archivo);
    expect(statSync(ruta).mode & 0o077).toBe(0);
    const copia = readFileSync(ruta, 'utf8');
    sinFiltraciones(copia);
    expect(JSON.parse(copia).campos).toMatchObject({ mailer_otp_exp: 3600, smtp_host: null,
      mailer_subjects_invite: 'You have been invited' });
  });

  test('sin escribir APLICAR no cambia nada (y no pide la contraseña)', async () => {
    const { codigo, salida } = await correr([...BASE, '--aplicar'], { entrada: 'no\n' });
    expect(codigo).toBe(1);
    expect(salida).toMatch(/No se cambió nada/);
    expect(patches()).toEqual([]);
  });

  test('si la contraseña no son 16 letras no manda nada', async () => {
    const { codigo, salida } = await correr([...BASE, '--aplicar'], { entrada: 'APLICAR\nMiClaveDeLaCuenta2026!\n' });
    expect(codigo).toBe(2);
    expect(salida).toMatch(/16 letras/);
    expect(salida).not.toContain('MiClaveDeLaCuenta2026!');
    expect(patches()).toEqual([]);
  });

  test('si Supabase no guardó un campo, la verificación lo marca y termina en error', async () => {
    opciones.olvidar = 'mailer_otp_exp';
    const { codigo, salida } = await correr([...BASE, '--aplicar'], { entrada: `APLICAR\n${CLAVE}\n` });
    expect(codigo).toBe(1);
    expect(salida).toMatch(/DISTINTO +mailer_otp_exp/);
    sinFiltraciones(salida);
  });

  test('la copia no se guarda dentro del repo', async () => {
    const { codigo, salida } = await correr([...BASE, '--aplicar'],
      { entrada: `APLICAR\n${CLAVE}\n`, env: { RADAR_RESPALDO_DIR: join(raiz, 'scripts') } });
    expect(codigo).toBe(2);
    expect(salida).toMatch(/fuera del repo/);
    expect(patches()).toEqual([]);
  });

  test('--restaurar devuelve los campos de la copia (sin contraseña) y los confirma', async () => {
    const aplicado = await correr([...BASE, '--aplicar'], { entrada: `APLICAR\n${CLAVE}\n` });
    expect(aplicado.codigo, aplicado.salida).toBe(0);
    const ruta = join(respaldos, readdirSync(respaldos)[0]);
    pedidos = [];
    const { codigo, salida } = await correr(['--ref', REF, '--restaurar', ruta], { entrada: 'RESTAURAR\n' });
    expect(codigo, salida).toBe(0);
    const cuerpo = JSON.parse(patches()[0].cuerpo);
    expect(cuerpo).not.toHaveProperty('smtp_pass');
    expect(cuerpo).toEqual(JSON.parse(readFileSync(ruta, 'utf8')).campos);
    expect(estado.mailer_otp_exp).toBe(3600);
    expect(estado.mailer_subjects_invite).toBe('You have been invited');
    sinFiltraciones(salida);
    // la copia de antes de restaurar es otro archivo: no pisa la primera aunque caiga en el mismo segundo
    expect(readdirSync(respaldos)).toHaveLength(2);
    expect(JSON.parse(readFileSync(ruta, 'utf8')).campos.mailer_otp_exp).toBe(3600);
  });

  test('el código: set -euo pipefail, sin set -x, sin jq, y el token solo por una cabecera de printf', () => {
    const t = readFileSync(SCRIPT, 'utf8');
    const codigo = t.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    expect(codigo).toMatch(/^set -euo pipefail$/m);
    expect(codigo).not.toMatch(/set -[a-z]*x|set -o xtrace/);
    expect(codigo).not.toMatch(/\bjq\b/);
    for (const l of codigo.split('\n').filter((x) => /Bearer/.test(x))) expect(l).toMatch(/@<\(printf /);
  });

  test.skipIf(!(() => { try { execFileSync('shellcheck', ['--version']); return true; } catch { return false; } })())(
    'pasa shellcheck', () => {
      execFileSync('shellcheck', [SCRIPT], { encoding: 'utf8' });
    });
});
