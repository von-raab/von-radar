# S62 — Cambios en vivo y copia local sin pisar lo propio

**Rama:** `s62-vivo-sin-pisar-lo-propio` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S62`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S45 copia local, S47 cambios en vivo), `docs/PRD-v4-entrega.md` y este archivo, y ejecuta S62.
> Usa `superpowers:systematic-debugging` y TDD.

## Hallazgos que cierra
- **H-bug 2 (Alto).** `src/vistas/vivo.js` (`rearmar`) → `aplicarDatos` → `reemplazarDatos` (`src/estado.js`) rearma
  todo con `adaptar(filasActuales())`, pero las filas crudas solo se mantienen al día para campanas,
  campana_creadores, campana_pasos, propuestas y piezas. Si editas el teléfono o la tarifa de un creador
  (`ediciones`), das de alta un creador o cambias personalidad/audiencia, y un compañero toca cualquier campaña, tu
  edición vuelve al valor viejo y el creador nuevo desaparece de `P`/`PID` hasta recargar; la copia local queda vieja.
  **Arreglo (elige y justifica):** que cada guardado de `datos/trabajo.js` actualice también `filasActuales()`
  (preferido: deja la copia local al día), o que el camino de vivo no toque `T.ediciones/pers/aud`, `D.personas` ni
  `CONF`. **E2E:** usuario A edita el teléfono de un creador (sesión `equipo`), usuario B (`admin`, por API con
  `escribirBase`) cambia el nombre de una campaña; A sigue viendo el teléfono nuevo en la ficha.
- **H-bug 3 (Medio).** `Object.assign(CONF, nuevos.config)` en `reemplazarDatos`: un admin guarda Ajustes (versión
  3→4), `config_equipo` no se escucha en vivo, un cambio ajeno devuelve CFG a lo viejo y el siguiente guardado choca con
  "Alguien más guardó la configuración". **Arreglo:** `configGuardar` actualiza `filasActuales().config_equipo[0]`.
- **H-bug 8 (Medio).** `fundirPorId` (`estado.js`) conserva "lo que solo está en esta sesión": una campaña o
  propuesta que otro borró sigue en la lista, el calendario, las alertas y ⌘K tras abrir con la copia local o al
  reconectar (`arranque.js` `refrescar`, `vivo.js` `alVolver`). **Arreglo:** en una carga completa, sacar los ids que
  no vienen; conservar solo lo creado en esta sesión sin id o con guardado pendiente. **E2E:** abrir B (copia
  guardada), borrar la campaña X por API con otro usuario, recargar: tras "actualizando…", X no está en `#vCamps`.
- **H-bug 12, parte del cliente (Bajo).** `calculo/vivo.js` `autorDe` cae a `owner` en un UPDATE con `updated_by`
  null (lo hace `confirmar_lista`): el aviso atribuye el cambio al dueño. **Arreglo:** en UPDATE sin `updated_by`,
  "Alguien" / "El cliente" según la tabla. (La parte de la base, que `confirmar_lista` no suba `version`, es de S64.)
- **H-bug 13 (Bajo).** `HOY` fijo en `estado.js` y `vistas/campanas.js`: tras medianoche una campaña que terminó
  ayer sigue "activa" y la fecha por defecto del brief es la de ayer. **Arreglo:** `hoyISO()` en cada llamada.
- **H-bug 14 (Bajo).** `CFG_DEF` no se rearma en `reemplazarDatos`: tras abrir con la copia local, los valores por
  defecto medidos son los de la copia. **Arreglo:** recalcular `CFG_DEF` ahí.

## Criterios de aceptación
- [ ] Unitarios de `estado.js` (`fundirPorId`, `reemplazarDatos`) y `calculo/vivo.js` que fallan antes y pasan después.
- [ ] E2E de H2 y H8 como se describen; `pruebas/s47-*.spec.mjs` y `s45-*` siguen en verde.
- [ ] La evidencia de HECHO es `pruebas/s62-*.spec.mjs` en `main`. CI en verde. `CLAUDE.md` al día.

## Notas de ejecución

- **H-bug 2, camino elegido: que cada guardado actualice `filasActuales()`** (el preferido). Es el único que deja
  también la copia local al día y no obliga al camino de vivo a saber qué partes del estado son "propias". Cada
  función de `datos/trabajo.js` pide de vuelta las filas con las columnas de la carga (`COLUMNAS_CARGA`) y las anota
  con `anotarFilas` (`datos/memoria.js`), que las junta por clave con `fundirFilas` (`calculo/vivo.js`; una RPC que
  devuelve solo `extra` se junta con la fila que ya estaba). Lo que esas funciones devuelven a las vistas no cambia
  (`crearCampanas` y `crearCampanaCreadores` recortan a las columnas de antes). La copia de B se agenda con
  `avisoFilas`, que registra `vistas/vivo.js`.
- Dos carreras que el arreglo dejaba abiertas y quedaron cerradas: el rearmado en vivo armaba los datos antes de
  esperar los guardados pendientes (ahora espera primero), y la carga real de `refrescar` podía leer una tabla antes
  de que terminara un guardado propio (ahora un diario, `empezarCarga`/`terminarCarga`, lo vuelve a aplicar sin
  retroceder una `version` más nueva, y `aplicarDatos` recibe una función que arma los datos después de esperar).
- **H-bug 3:** `configGuardar` anota `{...cambios, version}` sobre la fila de `config_equipo` (clave vacía: es una
  sola fila), solo si la fila existe.
- **H-bug 8:** `fundirPorId` saca lo que la carga no trae; conserva lo sin id, lo de `conservar` (la propuesta
  abierta, también en `scFundir`) y las campañas de `cpsAgregar` que se están guardando (`CPS_GUARDANDO`).
- **H-bug 12:** `autorDe(fila, tipo)` en un UPDATE mira solo `updated_by`; `quienCambio` arma el nombre del aviso.
  Además un UPDATE así sobre algo propio ahora es ajeno (antes no avisaba nada). La parte de la base es de S64.
- **H-bug 13:** sale `HOY` de `estado.js`; en B, el inicio del brief que se puso solo pasa a hoy si la vista sigue
  abierta tras la medianoche y nadie lo tocó (sin test unitario: es DOM; lo cubre la lógica de `pintarBrief`).
- **H-bug 14:** `CFG_DEF` se rearma por dentro en `reemplazarDatos`.
- Tests: `src/estado.test.js` (nuevo, con `datos/trabajo.js`, `datos/config.js` y `ui/guardado.js` simulados),
  `src/datos/trabajo.test.js` (nuevo, supabase-js simulado), `src/datos/memoria.test.js` (nuevo) y casos nuevos en
  `src/calculo/vivo.test.js`. E2E: `pruebas/s62-vivo-sin-pisar.spec.mjs` (corre en la CI; sin Docker local).
- Fuera: la relectura tras un corte (`alVolver`) no usa el diario: relee solo las tablas escuchadas y lo propio
  llega igual por Realtime. Los pasos (`campana_pasos`) y las piezas no están en la carga inicial, así que no se anotan.
