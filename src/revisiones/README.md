# `src/revisiones/`

Los tests de Vitest que no prueban un módulo sino todo `src/` o el HTML: casi todos leen el código como texto y
vigilan las reglas de la casa.

## Qué hay aquí

- **Textos y accesibilidad:** las palabras de la UI, los campos con nombre, los controles, la cabecera.
- **Reglas del código:** quién toca el almacenamiento del navegador, que no se suban claves, el código que no debe
  repetirse, un solo diseño (sin A) y la forma de las vistas partidas.
- **El humo:** que Vitest resuelva los módulos de `src/` igual que el build.
- **Tests de comportamiento afuera:** fuera de esta carpeta ningún test lee un `.js` para comparar su texto
  (`tests-de-comportamiento.test.js`, COD-10); una regla del código que sí se revisa así, viene aquí.

## Qué NO va aquí

- El test de un módulo: va al lado de su archivo (`calculo/x.test.js` junto a `calculo/x.js`).
- Un E2E (abrir la app, hacer clic): en [`pruebas/`](../../pruebas/README.md).
- Lo que revisa los docs o los scripts: en [`scripts/`](../../scripts/README.md) (como `docs-enlaces.test.js`).

## Más

- Qué vigila cada uno: [pruebas.md](../../docs/arquitectura/pruebas.md), "Unitarios que revisan todo `src/`".
- Corren con `npx vitest run`, como todos.
