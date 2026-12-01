# `src/ui/`

Los helpers de interfaz que comparten las vistas: tocan el DOM, pero no son una pantalla.

## Qué hay aquí

- **Texto y números:** escapar (`esc`, `urlSegura`), los formatos y las fechas para la pantalla.
- **DOM y clics:** `$`, `acciones()` con `data-accion`, los atajos de teclado y la navegación (`irA`).
- **Capas, menús y formularios accesibles:** `abrirCapa`, los modales, el combobox y los avisos de campo.
- **Guardar y avisar:** `guardando()` (el indicador de guardado), los avisos breves y el historial de Deshacer.
- **El navegador:** `store`, la única puerta a `localStorage`.
- **Lo demás:** Kal.AI, íconos, gráficos, descargas y el aviso de versión nueva.

## Qué NO va aquí

- Una pantalla, o lo que usa una sola: en [`vistas/`](../vistas/README.md).
- La cuenta detrás de lo que se pinta: en [`calculo/`](../calculo/README.md), y aquí solo la parte que pinta.
- Pedir a Supabase: en [`datos/`](../datos/README.md).
- Lo que `arranque.js` usa antes del login: en [`sesion/`](../sesion/README.md), que no importa `ui/`.

## Más

- Cada helper, por grupo: [estilos-y-ui.md](../../docs/arquitectura/estilos-y-ui.md), "Helpers de `src/ui/`".
- **No abras con Read `kal-cara.js` ni `kal/*.webp`:** traen base64 o binarios ([CLAUDE.md](../../CLAUDE.md)).
- Que todo `localStorage` pase por `store` lo vigila `src/revisiones/almacenamiento.test.js`.
