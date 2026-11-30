// S104 (v5.1) · La base cierra lo que la app no usa, probado por la Data API con la sesión de cada rol (sin la app):
//   SB-01  el equipo no borra campañas (ni las importadas): la app archiva, nunca borra.
//   SB-05  el equipo no lee despachos, y nadie pide su teléfono por la API.
//   SB-08  el equipo no cambia el origen de una campaña ni crea una "importada".
// Los tests miran status y conteos, nunca valores de las filas. El detalle está en el pgTAP
// supabase/tests/database/38_solo_admin_borra_y_lee.test.sql.
import { test, expect } from '@playwright/test';
import { leerBase, escribirBase } from './sesiones.mjs';

// Una campaña importada del seed (la ve todo el equipo).
const unaImportada = async () => {
  const [c] = await leerBase('campanas?select=id&origen=eq.import&order=id&limit=1');
  expect(c, 'el seed trae una campaña importada').toBeTruthy();
  return c.id;
};

test('SB-01: el equipo no borra una campaña importada por la API', async () => {
  const id = await unaImportada();
  const r = await escribirBase(`campanas?id=eq.${encodeURIComponent(id)}`, { rol: 'equipo', metodo: 'DELETE' });
  expect(r.status).toBe(200);
  expect(r.filas).toEqual([]);
  expect(await leerBase(`campanas?select=id&id=eq.${encodeURIComponent(id)}`, { contar: true })).toBe(1);
});

test('SB-05: el equipo lee 0 despachos y nadie pide el teléfono', async () => {
  expect(await leerBase('despachos?select=id', { rol: 'equipo', contar: true })).toBe(0);
  expect(await leerBase('despachos?select=id', { rol: 'admin', contar: true })).toBeGreaterThan(0);
  for (const rol of ['equipo', 'admin']) {
    await expect(leerBase('despachos?select=id,telefono&limit=1', { rol }), rol).rejects.toThrow(/respondió 40[13]/);
  }
});

test('SB-08: el equipo no cambia el origen de una campaña ni crea una importada', async () => {
  const id = await unaImportada();
  const r = await escribirBase(`campanas?id=eq.${encodeURIComponent(id)}`,
    { rol: 'equipo', metodo: 'PATCH', cuerpo: { origen: 'radar' } });
  expect([401, 403]).toContain(r.status);
  const [c] = await leerBase(`campanas?select=origen&id=eq.${encodeURIComponent(id)}`);
  expect(c.origen).toBe('import');
  const falsa = `e2e-s104-${Date.now()}`;
  const n = await escribirBase('campanas', { rol: 'equipo', cuerpo: { id: falsa, nombre: 'Falsa S104', origen: 'import' } });
  expect([401, 403]).toContain(n.status);
  expect(await leerBase(`campanas?select=id&id=eq.${falsa}`, { rol: 'admin', contar: true })).toBe(0);
});
