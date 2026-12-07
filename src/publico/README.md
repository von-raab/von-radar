# `src/publico/`

Las páginas públicas `/p/<tipo>/<token>` (`publico.html`): lo que abre un cliente o un creador sin cuenta.

## Qué hay aquí

- **La entrada:** `main.js` lee el tipo y el token y carga la página que toca.
- **Una página por tipo:** la lista para el cliente, el formulario del creador, el reporte final y la revisión de
  contenido. `estados.js`: lo que dice la página con el enlace vencido, revocado o con error.
- **De mentira:** `pagina-falsa.js`, la página y `rpcPublica` de los tests.

## Qué NO va aquí

- supabase-js o la sesión del equipo: estas páginas llaman RPC públicas con `datos/cliente-publico.js` (`fetch`).
- `app/`, `vistas/` o un helper de `ui/` que arrastre la app: el bundle tiene que quedar chico (usa `calculo/` y
  `ui/` sueltos, como `escape.js`).
- Lo que el equipo hace en el Radar con estas páginas (crear el enlace, ver las respuestas): en
  [`vistas/`](../vistas/README.md). Los estilos: en [`estilos/`](../estilos/README.md).

## Más

- [paginas-publicas-y-formulario.md](../../docs/arquitectura/paginas-publicas-y-formulario.md).
- Que no traiga supabase-js lo vigilan ESLint y `pruebas/publico-sin-supabase-js.spec.mjs`.
