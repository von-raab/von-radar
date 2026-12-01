# `src/vistas/`

Las pantallas del Radar: cada módulo pinta una, engancha sus clics y usa `datos/`, `calculo/` y `ui/`.

## Qué hay aquí

- **Una vista por archivo**, con su `montar…()` (listeners y lo fijo) y su `pintar…()`. `app/main.js` importa las
  del Home y llama a su `montar…()`; a las demás las pide `irA` la primera vez.
- **Las vistas partidas:** las grandes son una carpeta con su nombre (`creadores/`, `campana/`, `mas/`…) y un
  archivo de entrada al lado (`creadores.js`), lo único que importan las demás. Su cabecera lista sus partes.
- **Las que cargan aparte:** `perezosas.js` y `cargadores.js` piden lo que el Home no usa (también lo nuevo).

## Qué NO va aquí

- Una cuenta o una regla que se prueba sin DOM: en [`calculo/`](../calculo/README.md).
- Lo que comparten dos vistas (formatos, capas, menús, avisos): en [`ui/`](../ui/README.md). No importes una vista
  desde otra para eso: ya hay un ciclo entre vistas (COD-3) y no hay que agrandarlo.
- Supabase: por [`datos/`](../datos/README.md). `main.js`: nunca se importa; para cambiar de vista, `irA`.
- `onclick` en el HTML: el código nuevo usa `data-accion` y `acciones()`.

## Más

- Qué vista es de qué área: [capas-y-arranque.md](../../docs/arquitectura/capas-y-arranque.md), "Mapa de
  `src/vistas/`" y "Vistas que cargan aparte". Clics, CSP y accesibilidad:
  [reglas-del-codigo.md](../../docs/arquitectura/reglas-del-codigo.md).
- Las partidas las vigila `src/revisiones/vistas-partidas.test.js`.
- Una pantalla nueva va también a la revisión visual ([pruebas.md](../../docs/arquitectura/pruebas.md)) y al manual
  en el mismo PR (todo botón o pantalla que se agrega, quita o renombra).
- Cómo se suma una que carga aparte: [capas-y-arranque.md](../../docs/arquitectura/capas-y-arranque.md), "Cómo agregar
  una vista que carga aparte".
