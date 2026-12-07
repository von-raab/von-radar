# `src/app/`

La app del equipo (`index.html`): el arranque, el montaje de las vistas y el estado que comparten.

## Qué hay aquí

- **La entrada:** `arranque.js` (login, código, carga y copia local); con datos, importa `main.js`, que
  `precarga-radar.js` ya bajó mientras tanto.
- **El montaje:** `main.js` monta las vistas y la navegación; su última línea es el puente de pruebas.
- **El estado compartido:** `estado.js` (`D`, `P`, `CFG`, `F`…) y las funciones que lo cambian.
- **El tema y la barra:** todo el tema, también su botón, y la barra lateral (`tema-y-barra.js`); la entrada
  animada (`entrada.js`).

## Qué NO va aquí

- Una pantalla nueva: en [`vistas/`](../vistas/README.md), con su `montar…()`; `main.js` solo la monta.
- Un helper de interfaz: en [`ui/`](../ui/README.md). Una cuenta o una regla: en [`calculo/`](../calculo/README.md).
- Pedir o guardar en Supabase: en [`datos/`](../datos/README.md).
- En `arranque.js`, nada de `ui/` ni `vistas/`: corre antes de tener datos; lo de la sesión está en
  [`sesion/`](../sesion/README.md).
- Algo en `window` para los tests: los E2E leen el estado por el puente.

## Más

- [capas-y-arranque.md](../../docs/arquitectura/capas-y-arranque.md): el arranque, `main.js` y `estado.js`.
- El estado se importa y se cambia por dentro: [reglas-del-codigo.md](../../docs/arquitectura/reglas-del-codigo.md),
  "Estado compartido". El puente: [pruebas.md](../../docs/arquitectura/pruebas.md), "El puente de pruebas"; lo
  revisa `node scripts/puente-libres.mjs`.
