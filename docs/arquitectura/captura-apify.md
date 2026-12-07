# Captura automática con Apify (S98–S102)

**Construida y APAGADA.** Sin el secreto `APIFY_TOKEN` la función responde "no configurado", los jobs no llaman a nada
y el Radar se ve sin la captura. Encenderla es decisión del usuario: `docs/captura-automatica.md` §11 (runbook de
activación). El diseño completo está en ese mismo documento (§4–§11, con "Cómo quedó (S99)", "(S100)", "(S101)" y
"(S102)").

## Qué hay

- **S98, la base:** `captura_config`, `capturas`, `capturas_reparto`, `historias_capturadas`, `perfiles_metricas`, el
  bucket `historias` y los jobs `captura-*`.
- **S99–S102, la función:** la Edge Function `supabase/functions/captura/`.
- **S99, las piezas:** "Actualizar cifras" en Publicaciones y el origen de cada cifra.
- **S100, las historias:** las historias de Instagram de las campañas activas.
- **S101, los perfiles:** los seguidores por red y su evolución.
- **S102, Ajustes:** interruptores, topes y costo (solo admin).

## La base (S98)

Migración `captura_base` (diseño: `docs/captura-automatica.md` §6–§8); pgTAP `29_captura_base.test.sql` (lee los pedidos
de `net.pedidos_imitados` o, con pg_net de verdad, de `net.http_request_queue`).

### Tablas

- `create extension if not exists pg_net`.
- `captura_config`: fila única creada apagada.
  - Topes con check: mes 0–500, campaña 0–100, corrida 0–50 US$; `cierre_dias` 0–14, `enfriar_horas` 1–48, `dias_imagen`
    30–730; `actor_historias` principal \| respaldo; `ultimo_aviso` es un código `^[a-z_]{1,40}$`.
  - Trigger `private.cambio_captura_config`: versión y firma en cada cambio real; si solo cambió `ultimo_aviso`, ni
    versión ni firma, para no chocar con el guardado del admin.
  - GRANT de UPDATE por columna a `authenticated` (sin `ultimo_aviso`, `version` ni firmas) y RLS "miembros leen" /
    "solo admin edita" (`private.rol_actual() = 'admin'`, la de `config_equipo`).
- `capturas`: `run_id` único, estados y motivos cerrados, `campana_id` on delete set null para que el costo siga en el
  mes; índices `(creada desc)`, parcial de `pendiente`/`corriendo` y `(campana_id, creada)`; en Realtime.
- `capturas_reparto` (PK `(captura_id, campana_id)`).
- `historias_capturadas` (única `(cuenta_id, story_id)`; `imagen` empieza con `<campana_id>/`).
- `perfiles_metricas` (única `(cuenta_id, fecha)`, `fuente` apify).
- Permisos: `authenticated` solo SELECT (por `campanas_visibles()`, las corridas sin campaña para todo miembro;
  perfiles, todo miembro), `service_role` todo.
- Bucket privado `historias` (2 MB, jpeg/webp/png) con una sola política de lectura por el primer segmento de la ruta.

### Funciones y jobs

- `private.gasto_mes(date)` y `private.gasto_campana(text)` (invoker, mes calendario de `America/Santiago`; por campaña,
  sus corridas + su reparto de corridas de varias). Desde S109 cuentan el tope de lo que está en vuelo.
- `public.estado_captura()` (invoker: config, `gastado_mes`, `ultimas` por tipo con `distinct on`, `ultimo_aviso`,
  `version`; null si no es miembro) y `public.gasto_campana(text)`.
- `private.disparar_captura(tipo)` (security definer, `search_path` vacío, sin EXECUTE para nadie; tipo desconocido →
  22023):
  - apagada o tipo apagado → null (salvo `limpiar`);
  - sin `captura_url` o `captura_cron_secret` en `vault.decrypted_secrets` → null y, si está encendida,
    `ultimo_aviso = 'falta_vault'`;
  - si no, `net.http_post(url, {accion: programada, tipo}, headers {Content-Type, x-radar-cron}, 10000)` y borra un
    `falta_vault` viejo.
- Los 6 jobs `captura-*` con `cron.schedule` con nombre.

### `net` y los permisos

- El event trigger de Supabase `issue_pg_net_access` le da USAGE de `net` a `anon` y `authenticated` (EXECUTE explícito
  solo hasta pg_net 0.11).
- No se revoca: no abre nada (`net` no está en la Data API, ninguna función expuesta arma SQL dinámico y solo
  `disparar_captura` llama a `net.http_post`), y `postgres` no puede revocar lo que otorgó `supabase_admin`.
- **Regla: `net` nunca va a los Exposed schemas** (`docs/salida-v5.md`, S98).

### Base local

- `imitacion.sql` suma pg_net de mentira (`net.http_post` → `net.pedidos_imitados`) y Vault de mentira
  (`vault.secrets_imitados`, `vault.decrypted_secrets`, `vault.create_secret`).
- `base-local.sh` salta `create extension` de pg_cron y pg_net con `sin_extensiones` (subcomando de prueba
  `_sin_extensiones`).

## La función `captura`: el motor y las piezas (S99)

Diseño y decisiones: `docs/captura-automatica.md` §4–§5 ("Cómo quedó (S99)").

### `supabase/functions/captura/`

- `index.ts`: lee el entorno; `crearApify` solo con token; un cliente con la clave secreta y `comoUsuario(token)` con la
  publicable y la sesión de quien llama. Junta `repo.js` y `repo-historias.js`.
- `manejador.js`:
  - rutas `estado`/`actualizar`/`probar` con JWT de miembro, `programada` con `x-radar-cron`, `/webhook` con
    `x-radar-webhook` (los dos secretos se comparan en tiempo constante);
  - motivos cerrados en `MOTIVOS`;
  - `lanzarPosts`: una corrida por red y lote de 100 con `decidir` de `topes.js` y el reparto por campaña;
  - `crearLanzarCorrida`: reserva lo que queda (S109), lanza una corrida en Apify y deja la captura `corriendo` o, si
    Apify no la acepta, `fallida` sin costo; la usan posts, perfiles e historias (se le pasa a `crearHistorias`);
  - `procesar` con `repo.reclamar`/`soltar` para que el webhook sea idempotente; `reconciliar`.
- `apify.js`: `fetch` inyectable, token solo en `Authorization`, un reintento ante 429/5xx/red solo en los GET y 20 s
  por pedido (S109), `ErrorApify` con status y texto fijo, `webhooks` en base64 con `headersTemplate`.
- `actores.js`: `ACTORES` (id, input sin cookies, precio, mínimo, timeout y `mapear`).
- `mapeo.js` (puro): `capturable`/`claveDeLink` con la regla de `src/calculo/links.js`, `mapearPostInstagram`,
  `mapearVideoTiktok`, `cambiosDePieza`, `diaChile`, `emvDesde`.
- `topes.js` (puro): `presupuesto`, `decidir`, `PRIORIDAD`, `maxItems`, `enfriado`, `campanasParaPosts`,
  `recienPublicada`.
- `resolver.js` (links cortos de TikTok), `repo.js`, `fixtures/` sintéticos.
- `config.toml`: `[functions.captura] verify_jwt = false`.
- `supabase/functions/_compartido/`: `derivadas.js`, `formulas.js` y `divulgacion.js` (`DIVULGACION_DEF`), que
  `src/calculo/piezas.js`, `formulas.js` y `cruce.js` reexportan. Una regla que usan los dos lados se define solo
  aquí: `src/revisiones/una-sola-fuente.test.js` falla si `src/calculo/` define un nombre que ya define
  `supabase/functions/`.

### En el Radar

- `datos/captura.js`: `estadoCaptura` con 10 min de caché y "no configurado" ante cualquier falla, `actualizarCifras`,
  `leerCapturas`, `escucharCapturas` por Realtime.
- `calculo/captura.js`: textos, `finDeCorridas`, `cambiosDeCaptura` para Deshacer, `origenCifra`.
- En `vistas/publicaciones/actualizar-cifras.js`: el botón (`capturaHTML`, `pedirCifras`, `esperarCorridas` en vivo y
  cada 20 s, hasta 30 min) y el origen de cada cifra (solo con la captura configurada).
- `COLUMNAS_PIEZA` incluye `updated_at`.
- Tests: `supabase/functions/captura/*.test.js`, `src/calculo/captura.test.js`, `src/datos/captura.test.js`,
  `src/vistas/publicaciones-captura.test.js`; E2E `pruebas/s99-captura-motor.spec.mjs`.

## Topes y corridas que no se escapan (S109)

Arreglos de la revisión total (PRD v5.1 §2.4, R4–R6, y §2.2, SB-04). Diseño: `docs/captura-automatica.md` §4, §5.4, §6
y §8.

- **La base** (migración `captura_gasto_en_vuelo`; pgTAP `40_captura_gasto_en_vuelo.test.sql`):
  - `private.gasto_mes` y `gasto_campana` suman `coalesce(costo_usd, tope_usd si está pendiente o corriendo, 0)`; en el
    reparto de una corrida de varias campañas en vuelo, la parte del tope por ítems.
  - `capturas_manual_en_vuelo_uidx`: único parcial `(campana_id, coalesce(detalle->>'lote', '0')) where motivo =
    'manual' and estado in ('pendiente', 'corriendo')`. El insert es el candado de "Actualizar cifras".
  - `public.reservar_captura(id, pedido, minimo, tope_campana)` (solo `service_role`) sobre
    `private.reservar_captura`: `pg_advisory_xact_lock(hashtext('captura'))`, relee lo gastado (sin contar la fila
    misma) y deja `tope_usd` = lo que queda, al centavo; si no alcanza el mínimo, `sin_presupuesto` y 0.
- **La función:**
  - `crearLanzarCorrida` reserva primero (`repo.reservarCaptura`) y devuelve `{estado: corriendo | fallida |
    sin_presupuesto, tope}`. Las filas nacen `pendiente` con tope 0. Si `iniciarCorrida` sale bien y guardar el
    `run_id` falla, lo reintenta 3 veces; si no, deja la fila pendiente con su tope y escribe
    `{"evento": "run_sin_guardar", "captura_id", "run_id"}` con `console.error`. Nunca `fallida` con costo 0.
  - `lanzarPosts` (manual): crea la fila (el candado) antes de resolver los links; `CapturaEnVuelo` (el 23505 del
    índice, de `repo.crearCaptura`) → `muy_seguido`. Esa fila es el lote 0; los siguientes llevan `detalle.lote`. Sin
    ningún link leíble, la fila queda `fallida` sin costo.
  - **BUG-9 (S112):** si algo falla antes de que esa fila pase a una corrida (leer lo gastado o el tope propio,
    resolver links, reservar en `lanzarCorrida`), `lanzarPosts` la deja `fallida` con costo 0 (`candadoListo`) y la
    función responde 500: "Actualizar cifras" se puede volver a pedir al tiro, sin esperar al `reconciliar` del día.
  - `resolver.js`: `resolverTodos`, de a 8 con 20 s en total.
  - `apify.js`: solo los GET se reintentan; cada pedido con su señal de 20 s (`PLAZO_MS`, un `AbortController` con
    `setTimeout` para que los tests usen su reloj).
  - `reconciliar`: la que pasa a `perdida` sin costo leído queda con su tope como costo.
  - Acceso: tras ser miembro, `aal1` + `repo.tieneCodigo` (factores verificados con `auth.admin.mfa.listFactors`; si no
    se pueden leer, se exige) → 403. `probar` mantiene lo de admin y "Exigir código".
- **El Radar:** en `pedirCifras`, un ErrorGuardado de red (el corte de 60 s) no va a la barra con "Reintentar": pasa a
  `buscarPedido`, que dice "Las cifras pueden estar en camino…" y lee `capturasEnCurso(cid)` (`datos/captura.js`); si
  hay corridas en vuelo, las espera; si no, "El pedido no llegó. Vuelve a intentar".
- **Tests:** `supabase/functions/captura/{apify,resolver,repo,manejador}.test.js` (el repo en memoria de
  `fixtures/falsos.js` imita el índice y la RPC, con su candado), `src/datos/captura.test.js`,
  `src/vistas/publicaciones-captura.test.js`.

## Las historias (S100)

**Las historias de Instagram de las campañas activas; sin migración.** Sin `APIFY_TOKEN` el job no llama a nada y la
sección no existe. Diseño: `docs/captura-automatica.md` §5.1 ("Cómo quedó (S100)") y §5.4.

### En la función

- `historias.js` (puro):
  - `mapearHistoriaPrincipal`/`mapearHistoriaRespaldo` → la misma `Historia` {storyId, usuario, publicadaEn, venceEn,
    tipo, imagenUrl, menciones, hashtags, dominios, pagada}, que vive solo en memoria;
  - `coincideCampana`: cuentas de la marca de S94 o el cliente sin espacios, keywords sin espacios ni tildes, dominio
    del enlace (`extra.dominios` o un dominio con el nombre de la marca de 4+ letras), pagada;
  - `elegirCampana` (la de más señales; empate, la más reciente), `elegirImagen` (la más chica ≥ 480 px, solo https);
  - `pedidoHistorias` (Aceptó o Publicó, con Instagram, sin repetir;
    `{usuarios, cuentas: {cuenta_id: [campañas]}, porCampana}`);
  - `rutaImagen` (`<campaña>/<persona>/<id>.jpg`; segmentos `[A-Za-z0-9_.:-]` sin `..`: los ids de personas llevan `:`)
    y `linkHistoria`.
- `historias-corrida.js`: `crearHistorias` →
  - `lanzar`: una corrida diaria por actor, de a 500, `motivo` `diaria`, prioridad 1, reparto por campaña;
  - `escribir`: el webhook; solo las que coinciden; imágenes de a 5 con 100 s de plazo, `piezaHistoria` y
    `guardarHistoria` sin pisar; conteos `coinciden`, `no_coinciden`, `ya`, `sin_cuenta`, `sin_imagen` en
    `capturas.detalle`;
  - `limpiarImagenes`: por la API de Storage, de a 100. También `crearDescargar` y `crearAlmacen`.
- `repo-historias.js`: lo que leen y escriben (`index.ts` lo junta con `repo.js`).
- `actores.js`: `historias`, `historias_respaldo`, `actorDeHistorias`.
- `manejador.js`: `programada` `historias`; `procesar` elige `escribir` por `k.tipo`; `limpiar` responde
  `{ok, borradas, imagenes}`.
- Fixtures `historias-principal.json` y `historias-respaldo.json`.
- pgTAP `33_captura_historias.test.sql` (la pieza `story` de `service_role` cumple la Story comprometida por el trigger
  de S87; sin pisar; quién ve).

### En el Radar

- `calculo/historias-capturadas.js`: `seccionHistoriasVisible`, `coincidenciasTxt`, `fechaHoraHistoria` en Chile,
  `ordenarHistorias`, `esDeHistoriaCapturada`, `textoPublicadaPlan`, `NOTA_HISTORIAS`.
- `datos/historias-capturadas.js`: `leerHistorias`, `urlsFirmadas` de 1 h.
- `vistas/historias-capturadas.js`: `#cvHistorias` después de Publicaciones, `hidden` si no hay nada; la primera vez por
  campaña pregunta `estadoCaptura` y lee solo si está configurada y encendida; 12 de entrada y `cv-his-todas`;
  `releerHistorias` al abrir la campaña.
- En `vistas/plan.js`: "Publicada · capturada automáticamente" (clase `.auto`).
- CSS `pantallas/campanas-publicaciones-y-lote.css` (`.hc-*`) y `pantallas/plan.css`.
- Tests: `supabase/functions/captura/historias*.test.js`, `repo-historias.test.js`,
  `src/calculo/historias-capturadas.test.js`, `src/datos/historias-capturadas.test.js`,
  `src/vistas/historias-capturadas.test.js`, `src/vistas/plan.test.js`; E2E `pruebas/s100-captura-historias.spec.mjs`.

## Perfiles y seguidores (S101)

Diseño: `docs/captura-automatica.md` §5.1 ("Cómo quedó (S101)"), §5.4 y §9.

### En la función

- `actores.js`: `perfiles_instagram` (`apify/instagram-profile-scraper`, `{usernames}`) y `perfiles_tiktok`
  (`clockworks/tiktok-profile-scraper`, un video por perfil, sin descargas), `actorDePerfiles` y `LOTE_PERFILES` (500).
- `mapeo.js`: `mapearPerfilInstagram`/`mapearPerfilTiktok` (un objeto nuevo solo con seguidores, siguiendo,
  publicaciones, verificada y privada; error, sin videos o sin usuario → null), `clavePerfil`, `filaPerfil` y
  `cambiosDeCuenta` (seg solo si la lectura es más nueva: Apify anterior o del mismo día se reemplaza, export igual o
  posterior no).
- `perfiles.js` (puro): `elegirPerfiles`, `cupoBase`, `SEMANAS_BASE` 13.
- `manejador.js`: `perfilesProgramados` (activos de campañas activas con presupuesto y de propuestas abiertas, prioridad
  4; la base, prioridad 5; una corrida por red y grupo; lo que no paga el tope, `detalle.fuera_de_tope`) y
  `escribirPerfiles` en `procesar` (por `k.tipo`).
- `repo.js`: `creadoresParaPerfiles`, `personasDePropuestasAbiertas`, `cuentasParaPerfiles`, `cuentasBase`,
  `cuentasPerfilPorIds` (nombres que no chocan con los de `repo-historias.js`: `index.ts` junta los dos y uno pisaría al
  otro; `repo.test.js` lo revisa), `actualizarCuenta` (solo `seg` y `extra`), `guardarPerfiles` (upsert
  `cuenta_id,fecha`) y `recalcularSegPersonas` (RPC).

### La base

- Migración `captura_perfiles`: `private.recalcular_seg_persona` y `public.recalcular_seg_personas` (invoker, solo
  `service_role`); pgTAP `34_captura_perfiles`.

### El importador

- `importador/seguidores.js` (`respetarSeguidores`, `fechaDeDatos`), ver [importador.md](importador.md).

### En el Radar

- `calculo/seguidores.js`: `origenSeguidores`, `fechaApify`, `tendenciaSeguidores`, `trazoLinea`. `diaTxt` se exporta de
  `calculo/captura.js`.
- `datos/seguidores.js`: `leerLecturas` (`perfiles_metricas` con `cuentas!inner`, 64 filas, nunca lanza).
- En `vistas/ficha.js`:
  - la fecha de captura de `frescuraHTML` (S94) es `fechaApify(p.cuentas)`;
  - `#fseg` va entre las dos grillas de cifras con el origen por red solo si difieren (`origenSeguidores` con
    `soloSiDifieren`) y la línea de evolución (`mostrarSeguidores`: con una cuenta `seg_fuente = 'apify'` o
    `estadoCaptura().configurado`).
- Tests: `supabase/functions/captura/{perfiles,perfiles-mapeo,manejador-perfiles}.test.js`, `repo.test.js`,
  `actores.test.js`, `importador/seguidores.test.js`, `cargar.test.js`, `src/calculo/seguidores.test.js`,
  `src/datos/seguidores.test.js`; E2E `pruebas/s101-seguidores.spec.mjs`.

## Ajustes, topes y costo (S102)

**La pantalla de la captura, solo admin; sin token, solo "No configurada".** Diseño: `docs/captura-automatica.md` §5.1
("Cómo quedó (S102)"), §6 y §11.

### En el Radar

- `vistas/captura-ajustes.js`: `pintarCapturaAjustes`, la llama `pintarCfg` de `mas/configuracion.js` en
  `#cfgCaptura` de `index.html`, con `data-solo-admin`.
  - Muestra el estado de la función (`estadoCaptura({forzar})`), `estado_captura()` aplanado con `configPlana`, las
    corridas y si es solo lectura (`seguridadActual().exigir` y `estadoCodigo().actual !== 'aal2'`).
  - Interruptores `data-accion="cap-interruptor"` con `data-col`, el actor por `change`, el formulario `#capTopes`
    (campos `data-num`, `validarTopes`, `avisarCampo`).
  - `cambiarConAviso` → `guardarCapturaConfig` + `avisar(textoAviso('ajustes-captura', …), {deshacer})`; un conflicto
    vuelve a leer; al repintar conserva lo escrito en los topes.
- `vistas/captura-campana.js`: `capturaCampanaHTML` en `#cvCapCampana` de `publicaciones.js`, repintado con
  `repintarCaptura`; `gasto_campana()` por campaña y el tope general leído una vez (`olvidarTopeGeneral` al cambiarlo en
  Ajustes); `ponerTope` con `editarCampana` y `cpsCambiar`; `montarCapturaCampana` desde `campana.js` y
  `releerGastoCampana` al abrirla.
- `datos/captura.js`: `leerConfigCaptura`, `guardarCapturaConfig` (con la versión y el porqué de 0 filas, como
  `datos/config.js`), `leerCorridas(20)` sin `detalle` ni `error`, `probarConexion` (nunca lanza), `gastoCampana`.
- `calculo/captura.js`: `estadoTexto`, `textoMonto`, `resumenGasto`, `barraGasto`, `validarTopes` con `RANGOS_CAPTURA`,
  `validarTopePropio`, `filaCorrida`, `textoProbar`, `textoLimitesApify`, `PRECIOS_CAPTURA` (un test los compara con
  `actores.js`), `estimarCostos`, `volumenCaptura`, `textoEstimado`, `textoGastoCampana`, `cambiosDeConfig`,
  `configPlana`.
- `calculo/avisos.js`: `ajustes-captura`, `tope-captura-campana`.
- CSS `pantallas/admin-usuarios-seguridad-captura.css` (bloque S102).

### En la función

- `topes.js`: `topeDeCampana` (`extra.tope_captura_usd` de 0 a `TOPE_CAMPANA_MAX`).
- `repo.js`: `campanasActivas` con `tope_captura_usd:extra->tope_captura_usd` y `topePropio`.

### La base

- Migración `tope_captura_campana`: trigger `campanas_tope_captura` → `private.tope_captura_campana()` (invoker). Desde
  `authenticated` solo un admin pone, cambia o quita la llave (42501); para todos, número de 0 a 100 o null (23514).
  pgTAP `35_tope_captura_campana`.

### El importador

- `campanas.extraDelEquipo = ['tope_captura_usd']`.

### Tests

- `src/calculo/captura-ajustes.test.js`, `src/datos/captura-ajustes.test.js`, `src/vistas/captura-campana.test.js`,
  `supabase/functions/captura/{topes,manejador,historias-corrida,manejador-perfiles,repo}.test.js`,
  `importador/plan.test.js`.
- E2E `pruebas/s102-captura-ajustes.spec.mjs` (serie: `captura_config` es una fila y la deja como estaba).
