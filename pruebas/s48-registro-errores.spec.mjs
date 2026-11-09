// S48 — Registro de errores de la app. Ver docs/slices/S48-registro-errores.md y docs/PRD-v2-1-opcion-b.md (fila 11).
//
// La base es compartida por todos los tests de la corrida (ver "Cómo probar" en CLAUDE.md): cada test marca sus
// errores con una palabra al azar (solo letras: los números largos se limpian) y los busca por esa marca.
// Los datos de los mensajes son de ejemplo (dominio example.com, RUT de ejemplo): nada real.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase, idDe } from './sesiones.mjs';

const marca = () => 'sxlviii' + Array.from({ length: 10 }, () => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]).join('');
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const errorForzado = m => `Falla forzada ${m} para ficticio.uno@example.com rut 12.345.678-5 tel 987654321 `
  + `en https://radar.example.com/rest/v1/personas?usuario=eq.alguien`;

test('48.1 · un error sin atrapar queda en la tabla limpio, a nombre de quien entró, una sola vez', async ({ page }) => {
  const m = marca();
  const errores = await abrirRadar(page);              // A y rol equipo: el registro corre igual en las dos versiones
  const lanzar = texto => page.evaluate(t => { setTimeout(() => { throw new Error(t); }, 0); }, texto);
  await lanzar(errorForzado(m));
  await lanzar(errorForzado(m));                       // el mismo mensaje no se manda dos veces
  await expect.poll(() => errores.filter(e => e.includes(m)).length).toBe(2);
  await enRadar(page, () => vaciarErrores());           // (el envío cada 15 s pudo haberlo mandado ya)
  const ruta = `errores_cliente?select=user_id,mensaje,archivo,linea,vista,version,navegador&mensaje=like.*${m}*`;
  await expect.poll(async () => (await leerBase(ruta, { rol: 'admin' })).length).toBe(1);
  await enRadar(page, () => vaciarErrores());
  const filas = await leerBase(ruta, { rol: 'admin' });
  expect(filas).toHaveLength(1);
  const [f] = filas;
  expect(f.user_id).toBe(idDe('equipo'));
  expect(f.mensaje).toContain(`Falla forzada ${m} para [correo] rut [rut] tel [número]`);
  expect(f.mensaje).toContain('https://radar.example.com/rest/v1/personas?…');
  for (const dato of ['@example.com', '12.345.678-5', '987654321', 'usuario=eq', 'alguien']) expect(f.mensaje).not.toContain(dato);
  expect(f.vista).toBe('home');
  expect(f.version).toBe('1.0-a');
  expect(f.navegador).toBeTruthy();
  expect(f.navegador.length).toBeLessThanOrEqual(200);
  expect(f.mensaje.length).toBeLessThanOrEqual(500);
  // Lo único que salió a la consola es el error forzado.
  expect(errores.filter(e => !e.includes(m))).toEqual([]);
});

test('48.2 · un miembro equipo no lee la tabla ni edita o borra errores; el admin sí los lee', async () => {
  const m = marca();
  const r = await escribirBase('errores_cliente', { rol: 'admin', cuerpo: { mensaje: `Error: del admin ${m}`, vista: 'efic' } });
  expect(r.status).toBe(201);
  expect(r.filas[0].user_id).toBe(idDe('admin'));

  expect(await leerBase(`errores_cliente?select=id&mensaje=like.*${m}*`)).toEqual([]);
  expect(await leerBase('errores_cliente?select=id&limit=1')).toEqual([]);
  expect(await leerBase(`errores_cliente?select=id&mensaje=like.*${m}*`, { rol: 'admin' })).toHaveLength(1);

  const editar = await escribirBase(`errores_cliente?mensaje=like.*${m}*`, { metodo: 'PATCH', cuerpo: { mensaje: 'otro' } });
  expect(editar.status).toBeGreaterThanOrEqual(400);
  const borrar = await escribirBase(`errores_cliente?mensaje=like.*${m}*`, { metodo: 'DELETE' });
  expect(borrar.status).toBeGreaterThanOrEqual(400);
  // Ni siquiera el admin edita o borra: el registro es solo de agregar.
  expect((await escribirBase(`errores_cliente?mensaje=like.*${m}*`, { rol: 'admin', metodo: 'DELETE' })).status).toBeGreaterThanOrEqual(400);
  expect(await leerBase(`errores_cliente?select=mensaje&mensaje=like.*${m}*`, { rol: 'admin' })).toEqual([{ mensaje: `Error: del admin ${m}` }]);
  // Nadie elige a nombre de quién queda un error.
  const ajeno = await escribirBase('errores_cliente', { rol: 'admin', cuerpo: { mensaje: `Error: ajeno ${m}`, user_id: idDe('equipo') } });
  expect(ajeno.status).toBeGreaterThanOrEqual(400);
});

test('48.3 · en B, el admin ve en Eficiencia los errores de los últimos 7 días agrupados por mensaje', async ({ page }) => {
  const m = marca();
  const mensaje = `TypeError: prueba del panel ${m}`;
  for (const vista of ['busca', 'camps']) {
    expect((await escribirBase('errores_cliente', { rol: 'admin', cuerpo: { mensaje, vista, version: '1.0-b' } })).status).toBe(201);
  }
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  await page.click('[data-ir-b="efic"]');
  await page.waitForSelector('#vEfic:not(.oculto)');
  await expect(page.locator('#efErrores')).toHaveAttribute('data-estado', 'listo');
  await expect(page.locator('#efErrores')).toBeVisible();
  const fila = page.locator('#efErroresTabla tbody tr', { hasText: m });
  await expect(fila).toHaveCount(1);
  await expect(fila).toHaveAttribute('data-n', '2');
  await expect(fila.locator('td.msg')).toHaveText(mensaje);
  await expect(fila).toContainText('Creadores, Campañas');
  await expect(fila).toContainText('1.0-b');
  expect(errores).toEqual([]);
});

test('48.4 · en A el panel no se ve (Eficiencia es de B) y la app sigue sin errores', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });
  await enRadar(page, () => irA('efic'));
  await page.waitForSelector('#vEfic:not(.oculto)');
  await expect(page.locator('#efErrores')).toBeHidden();
  expect(errores).toEqual([]);
});
