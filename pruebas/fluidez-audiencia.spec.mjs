// 2026-11-17: el selector de creador de Audiencia ya no normaliza, filtra y ordena las 6.504 personas en cada tecla:
// usa un índice armado una vez (calculo/buscador.js) y pinta cuando se para de escribir. Tiene que dar los mismos
// resultados que antes, y Enter elige la primera de lo escrito aunque la lista todavía no se haya pintado.
// Contra el Supabase local de la CI, en B. Sin datos de creadores en el test: se busca con lo que hay en la base.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
// Lo que hacía el selector en cada tecla, para comparar.
const comoAntes = (page, q) => enRadar(page, c => {
  const t = sinAc(c.trim());
  return (t ? P.filter(p => sinAc([p.u, p.nom, p.cuentas.map(x => x.u).join(' '), p.ciudades?.[0]?.[0]].join(' ')).includes(t)) : P)
    .slice().sort((a, b) => (b.seg || 0) - (a.seg || 0)).slice(0, 60).map(p => p.id);
}, q);
const enLista = page => page.locator('#aPkList [data-pk]').evaluateAll(l => l.map(el => el.dataset.pk));

test('Audiencia: el selector da lo mismo que antes y Enter no espera a que se pinte', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await enRadar(page, () => irA('aud'));
  await page.locator('#aPickBtn').click();
  await expect(page.locator('#aPkQ')).toBeFocused();
  // al abrir, sin consulta: los 60 con más seguidores
  await expect.poll(() => enLista(page)).toEqual(await comoAntes(page, ''));

  // una consulta que calza con varios (tres letras del usuario del primero) y otra que no calza con nadie
  const u = await enRadar(page, () => [...P].sort((a, b) => (b.seg || 0) - (a.seg || 0))[0].u);
  const q = u.replace(/^@/, '').slice(0, 3);
  await page.locator('#aPkQ').pressSequentially(q, { delay: 40 });
  await expect.poll(() => enLista(page)).toEqual(await comoAntes(page, q));
  await page.locator('#aPkQ').fill('zzzz sin nadie así');
  await expect(page.locator('#aPkList .vacia')).toHaveText('Nadie calza con eso.');

  // Enter apenas se termina de escribir: elige la primera de lo escrito, no la de la lista anterior
  await page.locator('#aPkQ').fill('');
  await page.locator('#aPkQ').pressSequentially(q, { delay: 10 });
  await page.locator('#aPkQ').press('Enter');
  const primera = (await comoAntes(page, q))[0];
  const esperado = await enRadar(page, id => PID.get(id).u, primera);
  await expect(page.locator('#aPkLbl')).toContainText(esperado);
  await expect(page.locator('#aPkDrop')).toHaveClass(/oculto/);
  expect(errores).toEqual([]);
});
