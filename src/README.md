# `src/`

El código del navegador: la app del equipo y las páginas sin sesión. Cada archivo va en la carpeta de lo que hace,
con su test al lado (`<nombre>.test.js`).

## Qué hay aquí

- [`app/`](app/README.md): la entrada de la app del equipo (`arranque.js`), el montaje (`main.js`) y el estado.
- [`sesion/`](sesion/README.md): entrar y salir antes del login (inactividad, Salir, CAPTCHA).
- [`vistas/`](vistas/README.md): las pantallas. [`ui/`](ui/README.md): los helpers de interfaz que comparten.
- [`calculo/`](calculo/README.md): la lógica pura. [`datos/`](datos/README.md): lo único que habla con Supabase.
- [`estilos/`](estilos/README.md): el CSS de la app y de las páginas públicas, y las fuentes.
- [`publico/`](publico/README.md) (las páginas `/p/…`) y `crear-clave/` (crear la contraseña desde el correo): las
  otras dos entradas, cada una con su HTML en la raíz del repo.
- [`revisiones/`](revisiones/README.md): los tests que leen todo `src/` o el HTML.
- `jsconfig.json`: lo que revisa `npm run typecheck` (`calculo/` tiene el suyo, sin DOM).

## Qué NO va aquí

- Un archivo suelto en la raíz de `src/`: va en la carpeta de lo que hace.
- Lo que corre en Node: el importador en [`importador/`](../importador/README.md), las herramientas en
  [`scripts/`](../scripts/README.md), las Edge Functions en [`supabase/functions/`](../supabase/functions/README.md).
- Los E2E de Playwright: en [`pruebas/`](../pruebas/README.md).

## Más

- Las capas y qué puede importar qué: [capas-y-arranque.md](../docs/arquitectura/capas-y-arranque.md), "Las capas" y
  "Las carpetas de `src/`". Las reglas: [reglas-del-codigo.md](../docs/arquitectura/reglas-del-codigo.md).
- Las que no se pueden romper (datos personales, producción, secretos): [CLAUDE.md](../CLAUDE.md).
