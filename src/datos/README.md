# `src/datos/`

La única capa que habla con Supabase. Las vistas piden y guardan por sus funciones, nunca con supabase-js.

## Qué hay aquí

- **Los clientes:** `cliente.js` (el de la app, con sus topes de tiempo), `cliente-auth-publico.js` (crear la
  contraseña) y `cliente-publico.js` (las páginas `/p/…`, con `fetch`). Solo los dos primeros importan supabase-js.
- **La carga** de al entrar, la copia local en el navegador y el paso de filas a personas.
- **Guardar el trabajo del equipo:** `trabajo.js` es la entrada; todo select va con sus columnas fijas, por `pedir`.
- **Un archivo por tabla o tema:** campañas, piezas, notas, recordatorios, usuarios, sesión, cambios en vivo…
- **Generado, no a mano:** `tipos-de-la-base.js`, la forma de la base para tsc (`node scripts/tipos-de-la-base.mjs`).
- **De mentira:** `consulta-falsa.js`, el supabase-js de los tests.

## Qué NO va aquí

- Decidir qué mostrar o calcular con lo que llegó: en [`calculo/`](../calculo/README.md), puro y con su test.
- Pintar o avisar a la persona: en [`ui/`](../ui/README.md) o [`vistas/`](../vistas/README.md). La vista envuelve
  cada guardado en `guardando()` (`ui/guardado.js`).
- `localStorage`: por `store` (`ui/store.js`); `cliente.js` es una de las tres excepciones.
- Las tablas, la RLS y las RPC mismas: en [`supabase/migrations/`](../../supabase/migrations/README.md).

## Más

- [datos-y-carga.md](../../docs/arquitectura/datos-y-carga.md) y
  [vivo-y-guardado.md](../../docs/arquitectura/vivo-y-guardado.md).
- ESLint no deja importar supabase-js fuera de los dos clientes; `npm run typecheck` revisa tablas, columnas y RPC.
