# `src/sesion/`

Lo de entrar y salir que `app/arranque.js` usa antes del login, cuando todavía no hay datos ni vistas.

## Qué hay aquí

- **La inactividad:** cerrar la sesión tras un rato sin uso y el aviso de por qué se cerró.
- **Salir:** cerrar en Auth y en el navegador, y el aviso de sesión cerrada.
- **El CAPTCHA** (Turnstile) y su carga a pedido, solo si hay `VITE_TURNSTILE_SITE_KEY`.
- **De mentira:** `almacen-falso.mjs`, el `localStorage` de los tests.

## Qué NO va aquí

- Nada que importe `ui/` o `vistas/`: lo carga el arranque y tiene que quedar fuera del montaje de la app.
- Hablar con Auth: lo hace [`datos/`](../datos/README.md) (`sesion.js`); aquí se decide cuándo.
- La cuenta pura (cuándo vence, qué aviso toca): en [`calculo/`](../calculo/README.md).

## Más

- [acceso-y-sesion.md](../../docs/arquitectura/acceso-y-sesion.md): login, código, inactividad, Salir y CAPTCHA.
- `inactividad.js` es una de las tres excepciones a "todo `localStorage` por `store`"
  (`src/revisiones/almacenamiento.test.js`).
