// S80 · Las plantillas de correo de Supabase Auth (supabase/templates/): la invitación al crear un usuario y la
// recuperación de «Enviar enlace». Son HTML de correo de verdad (tablas, estilos en línea, sin recursos externos), con
// las variables de Go template intactas y el enlace apuntando a /crear-clave del Radar (no a {{ .ConfirmationURL }}).
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join(import.meta.dirname, '..');
const leer = (...ruta) => readFileSync(join(raiz, ...ruta), 'utf8');
const CONFIG = leer('supabase', 'config.toml');
const PLANTILLAS = [
  { archivo: 'invitacion.html', tipo: 'invite', seccion: 'invite', asunto: 'Crea tu contraseña del Radar Von Raab', titulo: 'Crea tu contraseña' },
  { archivo: 'recuperacion.html', tipo: 'recovery', seccion: 'recovery', asunto: 'Tu enlace para crear una contraseña nueva del Radar Von Raab',
    titulo: 'Crea una contraseña nueva' },
];
// sin los comentarios HTML (explican la plantilla y nombran variables que no se usan)
const sinComentarios = html => html.replace(/<!--[\s\S]*?-->/g, '');

describe.each(PLANTILLAS)('supabase/templates/$archivo', ({ archivo, tipo, seccion, asunto, titulo }) => {
  const html = sinComentarios(leer('supabase', 'templates', archivo));
  const ENLACE = `{{ .SiteURL }}/crear-clave?token_hash={{ .TokenHash }}&type=${tipo}`;

  test('config.toml la referencia con su asunto', () => {
    const bloque = CONFIG.split(`[auth.email.template.${seccion}]`)[1]?.split(/\n\[/)[0] || '';
    expect(bloque).toContain(`subject = "${asunto}"`);
    expect(bloque).toContain(`content_path = "./supabase/templates/${archivo}"`);
  });
  test('el enlace va a /crear-clave del Radar con el token y su tipo: en el botón y escrito debajo', () => {
    expect(html.split(`href="${ENLACE}"`).length - 1).toBe(2);
    expect(html).toContain(`>${ENLACE}<`);
    expect(html).toContain('Crear mi contraseña');
    // nunca el enlace de Supabase: un antivirus que lo abre gastaría el token
    expect(html).not.toContain('ConfirmationURL');
  });
  test('las variables de Go template están intactas y son solo las que Auth conoce', () => {
    const variables = [...html.matchAll(/\{\{([^}]*)\}\}/g)].map(m => m[1]);
    expect(new Set(variables)).toEqual(new Set([' .SiteURL ', ' .TokenHash ', ' .Email ']));
    // ninguna llave suelta ni escapada
    expect(html.replace(/\{\{ \.(SiteURL|TokenHash|Email) \}\}/g, '')).not.toMatch(/\{\{|\}\}|&#123;|%7B/i);
  });
  test('dice qué hacer, cuánto dura (24 h) y a quién avisar', () => {
    expect(html).toContain(`>${titulo}</h1>`);
    expect(html).toContain('24 horas');
    expect(html).toMatch(/Avísale a un admin/);
    expect(html).toContain('6 caracteres o más');
  });
  test('correo de verdad: tablas y estilos en línea, sin recursos externos, scripts ni fuentes web', () => {
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toContain('role="presentation"');
    expect(html).not.toMatch(/<script|<link|<img|<iframe|<form|@import|@font-face|url\(|\son[a-z]+=/i);
    // ninguna URL fija: la única dirección sale de {{ .SiteURL }}
    expect(html).not.toMatch(/https?:\/\//);
    // cada texto lleva su estilo en línea (Gmail puede descartar el <style>)
    for (const m of html.matchAll(/<(p|h1|a|td)\b[^>]*>/g)) {
      if (/^<td/.test(m[0]) && !/class=|bgcolor=/.test(m[0])) continue;
      expect(m[0], m[0]).toContain('style="');
    }
  });
  test('se adapta a 360 px y a claro y oscuro', () => {
    expect(html).toContain('max-width:560px');
    expect(html).toContain('width="100%"');
    expect(html).not.toMatch(/width="[4-9]\d\d"/);
    expect(html).toContain('name="color-scheme" content="light dark"');
    expect(html).toContain('prefers-color-scheme:dark');
  });
  test('sin datos de personas: ni correos ni nombres escritos', () => {
    expect(html).not.toMatch(/[\w.]+@[\w-]+\.\w+/);
  });
});

// SEG-2 (auditoría 2026-12-01): el Magic Link de Auth no se usa para entrar al Radar. Su plantilla propia no trae
// ningún enlace ni código: con la de Supabase, alguien que pide uno para un correo del equipo con un redirect_to que
// Auth acepte se quedaría con la sesión de quien hace clic.
describe('supabase/templates/enlace-magico.html (SEG-2)', () => {
  const html = sinComentarios(leer('supabase', 'templates', 'enlace-magico.html'));
  test('config.toml la referencia con su asunto', () => {
    const bloque = CONFIG.split('[auth.email.template.magic_link]')[1]?.split(/\n\[/)[0] || '';
    expect(bloque).toContain('subject = "Para entrar al Radar Von Raab, pídele un enlace a un admin"');
    expect(bloque).toContain('content_path = "./supabase/templates/enlace-magico.html"');
  });
  test('sin enlace ni código: ni ConfirmationURL, ni TokenHash, ni Token, ni RedirectTo, ni un href', () => {
    expect(html).not.toMatch(/ConfirmationURL|TokenHash|\.Token\b|RedirectTo|SiteURL/);
    expect(html).not.toMatch(/<a\b|href=/i);
    const variables = [...html.matchAll(/\{\{([^}]*)\}\}/g)].map(m => m[1]);
    expect(new Set(variables)).toEqual(new Set([' .Email ']));
  });
  test('dice qué hacer: pedirle un enlace a un admin', () => {
    expect(html).toContain('>Para entrar al Radar, pídele a un admin que te mande un enlace</h1>');
    expect(html).toMatch(/Avísale a un admin/);
  });
  test('correo de verdad, como las otras: tablas, estilos en línea, 360 px, claro y oscuro, sin datos', () => {
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toContain('role="presentation"');
    expect(html).not.toMatch(/<script|<link|<img|<iframe|<form|@import|@font-face|url\(|\son[a-z]+=/i);
    expect(html).not.toMatch(/https?:\/\//);
    for (const m of html.matchAll(/<(p|h1|td)\b[^>]*>/g)) {
      if (/^<td/.test(m[0]) && !/class=|bgcolor=/.test(m[0])) continue;
      expect(m[0], m[0]).toContain('style="');
    }
    expect(html).toContain('max-width:560px');
    expect(html).toContain('name="color-scheme" content="light dark"');
    expect(html).toContain('prefers-color-scheme:dark');
    expect(html).not.toMatch(/[\w.]+@[\w-]+\.\w+/);
  });
});

describe('config.toml (local y CI)', () => {
  test('el enlace dura 24 horas, como dicen los correos', () => {
    expect(CONFIG).toMatch(/^otp_expiry = 86400$/m);
  });
  test('el buzón de pruebas (Mailpit) queda encendido: de ahí leen el enlace los E2E', () => {
    const bloque = CONFIG.split('[local_smtp]')[1].split(/\n\[/)[0];
    expect(bloque).toMatch(/^enabled = true$/m);
  });
  test('la CI levanta el buzón de pruebas (no lo excluye de supabase start)', () => {
    const ci = leer('.github', 'workflows', 'ci.yml');
    const linea = ci.split('\n').find(l => /supabase start -x/.test(l)) || '';
    expect(linea).toContain('supabase start -x');
    expect(linea).not.toMatch(/mailpit|inbucket/);
  });
});
