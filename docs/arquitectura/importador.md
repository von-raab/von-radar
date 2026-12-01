# Importador (S17)

`importador/` carga los datos a Supabase desde un JSON que vive fuera del repo. Pasos para el usuario en
`docs/supabase.md`, "Cargar los datos"; el formato del JSON, en `docs/formato-json.md`.

- Corre en la máquina de quien lo usa, con la clave secreta del `.env`: nunca en el navegador y nunca en un PR.
- Lo único que imprime son **conteos**. No agregues logs con filas.
- Sus tests y la CI usan el fixture sintético (`importador/fixtures/sintetico.js`), con la misma forma que el JSON real.
- La CI nunca carga datos reales: si la variable `CI` está puesta, el importador solo acepta el fixture sintético y solo
  contra el Supabase local.

## Comandos

- `npm run importar -- --dry-run`: cuenta qué crearía, actualizaría y dejaría igual por tabla. No escribe nada.
- `npm run importar`: carga el JSON de `IMPORTADOR_ARCHIVO` (o de `--archivo`; sin default dentro del repo) y verifica
  la base contra el JSON.
- `npm run importar -- --fuente lefty-fotos`: fotos de perfil (S24) desde el export de Lefty (`LEFTY_EXPORT`, fuera del
  repo); `--dry-run`, `--limite N`, `--reemplazar`. Pasos en `docs/supabase.md`.
- `node importador/prueba-ci.mjs …`: solo para la fase B (importador) de `.github/workflows/supabase.yml`, contra el
  Supabase local.
- `node importador/prueba-ci-fotos.mjs`: la prueba de `lefty-fotos` en la CI.

La fuente `lefty` (el export completo de Lefty) no existe: ver `docs/ESTADO.md`, "Decisiones pendientes".

## Cómo carga

1. `importar()` (`cargar.js`) lee la base antes de mapear.
2. `mapear(datos, {existentes})` corre primero `revisar` (`importador/revision.js`) y resuelve el id de cada persona con
   `idsEstables` (`mapeo.js`) ANTES de repartir filas.
3. `respetarSeguidores` (`seguidores.js`) va en `deseadasTodas` de `cargar.js`, después de `reconocerAlias`
   (`alias.js`).
4. Planea (`plan.js`), pasa las piezas nuevas por `asignarCampanas` y escribe (`escribir`).
5. Verifica la base contra el JSON.
6. Llama `base.rpc('cruzar_publicaciones', {})` (la RPC `cruzar_publicaciones()`, S94; no con `--dry-run`) y deja la
   corrida en la bitácora.

## Reglas

### Reutiliza y no pisa

- Reutiliza `fundirPersonas` y `normU0` de `src/calculo/personas.js`: no dupliques esa lógica.
- Es idempotente y no toca lo que crea el equipo (ver el mapeo y las claves naturales en `docs/supabase.md`).
- En `campana_creadores.extra` y `piezas.extra` mezcla lo del JSON sobre lo de la base y conserva las llaves del equipo
  (`extraDelEquipo` en `tablas.js`, `mezclarExtra` en `plan.js`; S61). **Una llave nueva que el Radar escriba en esos
  `extra` va a esa lista.** Hoy: `chequeo` y `captura` en `piezas` (S94); en `campanas`,
  `campanas.extraDelEquipo = ['tope_captura_usd']` (S102).
- **Lo que el equipo corrigió en `contactos` no se pisa** (S112, SEG-1): el editor corrige RUT, teléfono, correo y
  dirección en `contactos` (RPC `guardar_contacto`), que anota el campo en `extra.corregido`. Al reimportar, esas
  columnas quedan como están en la base (`corregidas` y `columnasCorregibles` en `tablas.js`, `corregidasDe` en
  `plan.js`) y `corregido` va por `extraDelEquipo`. Lo demás de la fila (la tarifa, el resto de `extra`) sigue la
  planilla.

### Lo vacío no borra (BUG-3, S110)

- `contactos`: `rut`, `telefono`, `direccion`, `email` y `tarifa` van en la fila solo si la fuente los trae
  (`filaContacto` de `mapeo.js`; un texto vacío o solo espacios cuenta como "no lo trae"). Están en
  `TABLAS.contactos.siLasTrae` (`tablas.js`): `planear` no compara la que la fila no trae y `escribir` agrupa por
  columnas, así que la base se queda con la suya. Reimportar ya no deja en null un teléfono o una dirección que puso el
  equipo o que el formulario copió antes de S110. El costo: borrar un dato en la planilla no lo borra en la base.

### El id de una persona fundida es estable

- Si una de sus `p.ids` ya es persona `import`, ese id; con varias, la dueña de sus cuentas (también por `extra.alias`).
- Con las cuentas repartidas no elige (sigue el choque de `tablas.js` y `avisos.fusiones_repartidas` lo cuenta).
- **No cambies el `choque` de cuentas en `tablas.js`:** es la barrera de las cuentas manuales. El error de choque dice
  en qué tablas están, solo con conteos.

### Los seguidores que trajo Apify (S101)

- `cuentas.extra.seg_fuente` / `seg_fecha` (las pone la captura de perfiles) **no** van por `extraDelEquipo`:
  `respetarSeguidores` (`seguidores.js`) las resuelve antes de planear, como `alias.js`.
- Con Apify posterior a los datos del archivo (`meta.generado`, o el día de la carga, `fechaDeDatos`), la cuenta
  conserva `seg` y `er` y su persona suma la diferencia.
- Si no, gana el archivo y la cuenta pasa a `seg_fuente: 'export'`. (Con `extraDelEquipo` la base dejaría siempre su
  marca y una cuenta que el export sí actualizó seguiría diciendo "Apify".)
- `avisos.seguidores_respetados` y la línea "Seguidores: …" del resumen.

### Revisión previa

- El formato del JSON está en `docs/formato-json.md` (un test de `revision.test.js` carga su ejemplo: si cambias el
  mapeo, cambia el doc).
- `revisar` se detiene (`textoBloqueos`) solo si una persona no tiene id o usuario, o una cuenta no tiene red o trae una
  que no es de `RED`.
- ER >= 1, 0 seguidores, números como texto y fechas raras son avisos con conteo (`avisos.er_100`, `seguidores_0`,
  `numeros_texto`, `fechas_raras`, impresos con `lineasAvisos`).
- **Una fecha rara nunca llega a la base (BUG-8, S110):** `fechaRara` (`revision.js`) también es la que usa `fecha`
  de `mapeo.js` (las de campañas y piezas) y `fechaDeDatos` (`meta.generado`): una que no es AAAA-MM-DD o que no
  existe en el calendario (`2026-02-30`) se carga vacía, y `fechas_raras` la cuenta. Antes Postgres la rechazaba y la
  carga quedaba a medias.
- **No conviertas avisos en bloqueos:** en producción hay ER sobre 1 de verdad.

### La campaña de una pieza nueva

- `importar()` pasa `planes.piezas.crear` por `asignarCampanas` (`importador/campana-de-pieza.js`): `campana_id` solo
  si, de las campañas del creador (JSON y base), exactamente una tiene período completo que incluye la fecha y ninguna
  está sin período.
- `avisos.piezas_asignadas` y `piezas_sin_campana` lo cuentan.
- Una pieza que ya está no se toca (`campana_id` sigue fuera de `columnas` en `tablas.js`).
- Como las nuevas traen `campana_id` y las actualizadas no, `escribir` agrupa el upsert por columnas: un lote de
  PostgREST pone en null las columnas que faltan en una fila (la base en memoria lo imita).

### El cruce (S94)

- Después de verificar, `importar()` llama `base.rpc('cruzar_publicaciones', {})` y guarda `resumenDeCruce` en
  `importaciones.detalle.cruce` (totales + `por_campana`, sin ids). Si falla, avisa con el código y la carga igual queda
  bien. `--dry-run` no cruza.
- `importar.js` imprime la línea "Cruce con las campañas".
- Cada pieza lleva `extra.texto` (`mapeo.js` lo arma con `textoDe` de `calculo/cruce.js`); `chequeo` y `captura` son
  llaves del equipo (no las pisa).
- La base en memoria de los tests imita la RPC con `llamadas`.
- La CI lo prueba con `node importador/prueba-ci.mjs cruce` (una campaña armada encima del fixture, y una segunda carga
  sin cambios).

### Bitácora (S33)

- Cada corrida que escribe deja una fila en `importaciones` (`importador/bitacora.js`: `registrarCorrida`), con solo
  conteos; `--dry-run` no.
- La lee la pestaña Eficiencia (solo admin).
- Si la bitácora falla, la carga igual termina y avisa. La base en memoria de los tests la guarda aparte, en
  `base.corridas`.

## Archivos

- `cargar.js` (`importar`, `deseadasTodas`), `mapeo.js` (`mapear`, `idsEstables`), `tablas.js` (`columnas`, `choque`,
  `extraDelEquipo`), `plan.js` (`mezclarExtra`), `revision.js` (`revisar`, `textoBloqueos`, `lineasAvisos`),
  `campana-de-pieza.js` (`asignarCampanas`), `seguidores.js` (`respetarSeguidores`, `fechaDeDatos`), `alias.js`
  (`reconocerAlias`), `bitacora.js` (`registrarCorrida`), `importar.js` (la línea de comandos), `fixtures/sintetico.js`.
- Tests: `importador/*.test.js` (entre ellos `cargar.test.js`, `plan.test.js`, `seguidores.test.js`,
  `revision.test.js`).
