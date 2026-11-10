// S51 · Vigilancia diaria de producción. Entra con el usuario de prueba (rol `equipo`), en la versión B, y recorre
// Home, Creadores, Campañas, Scouting, Estadística y Reportes SIN ESCRIBIR NADA: todo pedido que no sea leer (salvo
// entrar y firmar las URLs de las fotos) se contesta acá y nunca llega a la base (scripts/vigia.js: esEscritura).
// Falla ante errores de consola o de página, violaciones de la CSP o vistas que no cargan.
// S75: si la pantalla de entrar muestra el CAPTCHA (#accCaptcha), no intenta entrar (Supabase no exime a nadie):
// comprueba que la página cargó sin errores y que la API responde (como supabase-sin-pausas) y deja `captcha: true`
// en el resultado; el workflow lo dice con una ::notice (scripts/vigia.js aviso).
//
// Corre solo con su config (pruebas/vigia/playwright.vigia.config.mjs), desde .github/workflows/vigilancia-produccion.yml.
// Deja el resultado (ya limpio de datos personales) en $VIGIA_RESULTADO para que el workflow arme el issue.
// Producción tiene datos reales: no se imprime nada de la pantalla, solo vistas, tipos de fallo y mensajes limpios.
import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { AVISO_CAPTCHA, comprobarApi, esEscritura, limpiarTexto, secretosFaltantes } from '../../scripts/vigia.js';

const NECESARIOS = ['RADAR_PROD_URL', 'VIGIA_USUARIO', 'VIGIA_CLAVE'];
const RESULTADO = process.env.VIGIA_RESULTADO || '';

const VISTAS = [
  { nombre: 'Creadores', boton: '#navBusca', visible: '#vBusca:not(.oculto)', listo: '#grid .carta' },
  { nombre: 'Campañas', boton: '#navCamps', visible: '#vCamps:not(.oculto)' },
  { nombre: 'Scouting', boton: '#navScout', visible: '#vScout:not(.oculto)' },
  { nombre: 'Estadística', boton: '#navEst', visible: '#vEst:not(.oculto)' },
  { nombre: 'Reportes', boton: '#navRep', visible: '#vRep:not(.oculto)' },
  { nombre: 'Home', boton: '#navHome', visible: '#vHome:not(.oculto)', listo: '#hKpis .hk' },
];

test('producción, versión B: las 6 vistas cargan sin errores ni violaciones de la CSP', async ({ page }) => {
  const faltan = secretosFaltantes(process.env, NECESARIOS);
  test.skip(faltan.length > 0, `faltan ${faltan.join(', ')}`);

  const base = process.env.RADAR_PROD_URL.replace(/\/$/, '');
  const origen = new URL(base).origin;
  const bypass = (process.env.VERCEL_BYPASS || '').trim();
  const fallos = [];
  let vista = 'Entrar';
  let cortadas = 0;
  let captcha = false;
  const fallo = (tipo, detalle) => fallos.push({ tipo, vista, detalle: limpiarTexto(detalle) });

  // Un solo punto por donde pasa todo: corta las escrituras y le pone la cabecera de Vercel solo a producción
  // (nunca a Supabase ni a otro dominio).
  await page.route('**/*', (route) => {
    const req = route.request();
    if (esEscritura(req.method(), req.url())) {
      cortadas += 1;
      return route.fulfill({ status: 201, contentType: 'application/json', body: '' });
    }
    if (bypass && new URL(req.url()).origin === origen) {
      return route.continue({ headers: { ...req.headers(),
        'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'true' } });
    }
    return route.continue();
  });
  // S75: lo que anota el propio widget de Cloudflare (sus pedidos internos) no es un error del Radar
  const deCloudflare = (m) => /^https:\/\/challenges\.cloudflare\.com\//.test(m.location()?.url || '');
  page.on('console', (m) => { if (m.type() === 'error' && !deCloudflare(m)) fallo('consola', m.text()); });
  page.on('pageerror', (e) => fallo('consola', String(e)));
  await page.addInitScript(() => {
    localStorage.setItem('radar_diseno', 'b');
    localStorage.setItem('radar_intro_modo', 'nunca');
    window.__violaciones = [];
    document.addEventListener('securitypolicyviolation',
      (e) => window.__violaciones.push(`${e.effectiveDirective} ${e.blockedURI}`), true);
  });
  const violaciones = async () => {
    for (const v of await page.evaluate(() => window.__violaciones.splice(0)).catch(() => [])) fallo('csp', v);
  };
  const esperar = async (selector, segundos, detalle) => {
    try { await page.waitForSelector(selector, { timeout: segundos * 1000 }); return true; }
    catch { fallo('vista', detalle); return false; }
  };

  try {
    const r = await page.goto(base + '/');
    if (!r || r.status() !== 200) fallo('vista', `producción respondió ${r ? r.status() : 'sin respuesta'}`);
    if (new URL(page.url()).origin !== origen) {
      fallo('vista', `producción mandó a ${new URL(page.url()).hostname} (¿la protección de Vercel? revisa VERCEL_BYPASS)`);
    } else if (await esperar('#accEmail', 30, 'no apareció la pantalla de entrar en 30 s')) {
      // S75: con la clave del sitio de Turnstile en el build, el widget aparece debajo de la contraseña
      captcha = await page.locator('#accCaptcha').waitFor({ state: 'visible', timeout: 10_000 }).then(() => true, () => false);
    }
    if (captcha) {
      // con el CAPTCHA no se entra (Supabase no exime a nadie): lo que sí se puede ver sin sesión
      await page.waitForTimeout(3000);
      await violaciones();
      const url = process.env.VITE_SUPABASE_URL || '';
      const clave = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
      if (!url || !clave) fallo('vista', 'con el CAPTCHA activo hacen falta VITE_SUPABASE_URL y la clave pública para revisar la API');
      else {
        const api = await comprobarApi({ url, clave });
        if (!api.ok) fallo('vista', `la API de Supabase no respondió como se espera (HTTP ${api.status}): ¿pausada o caída?`);
      }
      console.log(`vigía: ${AVISO_CAPTCHA}`);
    } else if (await page.locator('#accEmail').isVisible()) {
      await page.fill('#accEmail', process.env.VIGIA_USUARIO);
      await page.fill('#accClave', process.env.VIGIA_CLAVE);
      await page.click('#accEntrarBtn');
      vista = 'Home';
      if (await esperar('#hKpis .hk', 90, 'no se pudo entrar o el Home no cargó en 90 s')) {
        if (await page.locator('html').getAttribute('data-diseno') !== 'b') fallo('vista', 'no quedó en la versión B');
        await violaciones();
        for (const v of VISTAS) {
          vista = v.nombre;
          try { await page.click(v.boton, { timeout: 15_000 }); }
          catch { fallo('vista', 'no se pudo abrir desde el menú'); continue; }
          if (await esperar(v.visible, 30, 'no se mostró en 30 s') && v.listo) {
            await esperar(v.listo, 30, 'se mostró pero sin contenido en 30 s');
          }
          // un respiro para que lleguen los errores tardíos de la vista
          await page.waitForTimeout(1500);
          await violaciones();
        }
      }
    }
  } finally {
    if (RESULTADO) writeFileSync(RESULTADO, JSON.stringify({ fallos, cortadas, captcha }));
  }

  console.log(`vigía: ${fallos.length} fallo(s), ${cortadas} escritura(s) cortada(s) sin llegar a la base`);
  for (const f of fallos) console.log(`  ${f.vista} · ${f.tipo}: ${f.detalle}`);
  expect(fallos.length, 'fallos de la vigilancia (detalle arriba, ya limpio)').toBe(0);
});
