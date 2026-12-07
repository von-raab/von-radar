# Publicaciones y cruce con el export

Registrar las publicaciones de una campaña (pegar links, cifras en línea, importar cifras), las fuentes de cifras y
el cruce que revisa las publicaciones contra el brief. La captura automática con Apify (apagada) está en
[captura-apify.md](captura-apify.md).

## Las piezas (`piezas`)

- Una pieza es una publicación (post, video, story…) de un creador, con su link y sus cifras. La RLS base deja a los
  miembros todo en `piezas` (con la regla de S81: las sin campaña, todos).
- Las piezas quedan en memoria en `p.top_posts` y en las filas crudas.
- `datos/piezas.js` (S56): `leerPiezas(campanaId)`, `crearPiezas` (sin duplicar el mismo link de un creador),
  `editarPieza`, `borrarPiezas`, `registrarPiezas`, `soltarPiezas`. `COLUMNAS_PIEZA` incluye `updated_at`.
- `calculo/links.js` (S56): `reconocerLink`, `partirLinks`, `limpiarLink` (red, tipo, usuario, id y link sin tracking de
  Instagram, TikTok, YouTube, X y otros).
- `calculo/piezas.js` (S56): `candidatosPieza`, `numeroCifra`, `leerCsv`, `filasImportacion`, `cruzarImportacion`,
  `derivadas`, `totalesPiezas`, `cifrasConPiezas`, `filaNueva`; `repartirExistentes` devuelve también `aqui`, las filas
  que ya estaban en esta campaña. `derivadas` vive en `supabase/functions/_compartido/derivadas.js` y
  `calculo/piezas.js` la reexporta.

## Publicaciones de una campaña (`vistas/publicaciones.js` y `vistas/publicaciones/`, S56)

- `publicaciones.js` es el archivo de entrada (`publicacionesHTML`, `montarPublicaciones` y los exports de siempre);
  cada parte, en `vistas/publicaciones/`:
  - `estado.js`: las piezas leídas por campaña (`PZ`, `piezasDeCampana`), lo que pasa la vista de la campaña (`CTX`,
    que fija `montarPublicaciones` con `fijarCtx`) y `sincronizar` (la memoria al día).
  - `tabla.js`: la tabla de piezas, `leer` y `releerPiezas`, y `resaltarPiezas` (el cruce).
  - `pegar.js`: pegar links (`reconocer`, `prevHTML`) y guardarlos (`guardarPegado`, `rescatar`).
  - `cifras.js`: editar una cifra, borrar una pieza e importar cifras (CSV o Excel), con su "Deshacer".
  - `actualizar-cifras.js`: "Actualizar cifras" con la captura automática (S99).

- Pegar links de publicaciones → creador → `piezas` con la campaña. La primera pieza deja al creador en "Publicó".
- Cifras editables en línea e Importar CSV/.xlsx.
- Una pieza que venía sin campaña y se asigna sale de donde estaba, por id en las filas y por link en `top_posts`;
  "Deshacer" la devuelve sin campaña (bug #14).
- Guarda con `registrarPiezas` de `datos/piezas.js` (S61):
  - un link que el importador trajo sin campaña se le asigna a esta (deshacer con `soltarPiezas`);
  - uno de otra campaña no se mueve: el aviso dice en cuál.
- **Sin estados falsos:** si `registrarPiezas` falla a mitad (no es atómico), `rescatar` relee la campaña, marca "Ya
  registrada" lo que quedó y deja en "Publicó" a sus creadores. Las que ya estaban en la campaña y la pantalla no
  conocía (`aqui`) se agregan y marcan. Los "Publicó" van de a 6 en paralelo y el aviso no los espera (su Deshacer sí).
- **Importar cifras** guarda de a 6, dice "N no se guardaron (sin conexión o error)…" con hasta 3 links, deja el
  indicador en el error y trae un solo Deshacer que no pisa lo que otro editó después.
  - `calculo/importar-cifras.js`: `enTandas` y `TANDA` (de a 6, en orden), `resumenImportacion` (el texto bajo "Importar
    cifras", con "N no se guardaron…") y `restaurables` (lo que vuelve atrás el Deshacer de una importación).
- Borrar la última pieza de un creador en "Publicó" lo dice y ofrece "Volver a Aceptó", sin cambiarlo solo.
- Los chips `.cv-pz-falta` y `resaltarPiezas` (S94); el botón "Actualizar cifras" y el origen de cada cifra (S99, solo
  con la captura configurada); `#cvCapCampana` (S102).

### Las cifras de la campaña

- `cifrasDeCampana` de `calculo/seguimiento.js` (la fuente común de la vista, la lista de Campañas y el panel de
  Clientes) suma las piezas registradas en el Radar (`piezasRegistradas`: `origen: 'radar'`).
- Las del export no suman ahí: ya vienen en `campana_creadores`. Tampoco las de un creador que el export ya trae medido
  (`medidosDe`, S61); la vista lo dice bajo las cifras.

## De dónde salen las cifras

- A mano o por CSV: sin la captura automática encendida no se llama a nada externo, y la nota de "Importar cifras"
  dice que se escriben a mano (`notaCsv` en `vistas/publicaciones/actualizar-cifras.js`).
- Con la captura de Apify (S99) configurada y encendida (`capturaVisible`), "Actualizar cifras" las pide a la función
  `captura` ([captura-apify.md](captura-apify.md)).

## Cruce con el export (S94)

**Lo que se revisaba a mano al importar: publicada cuando aparece su post, vencida sin post, #ad, hashtag y mención, y
de qué fecha son los datos.** Paso a paso de producción: `docs/salida-v5.md`, "Cruce con el export".

### La RPC `cruzar_publicaciones`

- Migración `cruzar_publicaciones` (pgTAP `32_cruzar_publicaciones.test.sql`):
  `public.cruzar_publicaciones(p_campana text default null) returns jsonb`.
- **Security invoker** (la RLS de S81 limita a un `equipo`; el importador entra como `service_role`), EXECUTE a
  `authenticated` y `service_role`; 42501 a un `authenticated` que no es miembro.
- Qué hace:
  1. Asigna `campana_id` a una pieza sin campaña cuando un creador de su familia (`private.familia`) está en la campaña
     en `acepto`/`publico` (o sin estado y `activado`), su `fecha` está entre `desde` y `hasta + cfg.dias_gracia_post` y
     su `extra.texto` usa una keyword (hashtag) o menciona una `extra.cuentas_marca`, con UNA sola campaña (con más,
     "dudosa" en cada una). El trigger de S87 la vincula.
  2. Escribe `extra.chequeo = {divulga, hashtag, mencion, revisado}` en cada pieza de campaña, solo si cambió (null si
     no se sabe; una pieza sin texto no lleva chequeo).
  3. Devuelve
     `{fecha, gracia, campanas: {id: {asignadas, publicadas, dudosas, vencidas_sin_post,
     sin_divulgacion, sin_hashtag, sin_mencion, asignadas_ids}}}`.
- Helpers `private.etiqueta` y `private.chequeo_pieza` (immutable, invoker).
- Ajustes en `config_equipo.cfg`: `dias_gracia_post` (CFG numérico, 0–90, por defecto 1) y `divulgacion` (lista;
  `cfgCambios` la guarda solo si no es la de siempre).

### Quién la llama

- El importador, al final de cada carga ([importador.md](importador.md)).
- "Revisar publicaciones" en la campaña (`vistas/cruce.js`).

### La app

- `calculo/cruce.js`: `textoDe` (hashtags ≤ 30, menciones ≤ 20 con `normU0`, `divulga` por las frases del caption; el
  caption no entra a `texto`), `chequeoDe`/`revisionDe` (con texto, la cuenta de ahora con el brief y CFG; sin texto,
  `extra.chequeo`), `chipsChequeo`, `resumenCruce`, `textoResumenCruce`, `textoRevision`, `validarCuentasMarca`,
  `validarDivulgacion`.
- `calculo/frescura.js`: `lineaCifras`, `frescuraPerfil`, `fechaExport` (la carga más nueva de las campañas no creadas
  en el Radar; más de 30 días = `viejo`). La fecha del export es `fechaExport`, no `M.generado`.
- `datos/cruce.js`: `cruzarPublicaciones`, `soltarAsignadas`.
- `vistas/cruce.js`: bajo las cifras de la campaña, `#cvFresca`, `#cvCruceRes` (con un botón por grupo) y `#cvRevisar`;
  Deshacer `revisar-publicaciones`, una sola entrada; repinta con las cifras y `radar:plan`.
- Los chips `.cv-pz-falta` y `resaltarPiezas` en `vistas/publicaciones/tabla.js`, "Cuentas de la marca" (`#cMarca`)
  en el brief, la fecha en la ficha (`.ffresca`) y en `#rc` de Creadores, y en Mi día los ítems `revisar` (en Hoy, para
  quien sigue a ese creador).
- CSS en `pantallas/campanas-publicaciones-y-lote.css`, `pantallas/admin-usuarios-seguridad-captura.css` y
  `pantallas/creadores-filtros-y-seleccion.css`.
- E2E `pruebas/s94-cruce-al-importar.spec.mjs`; en la CI, `node importador/prueba-ci.mjs cruce` (fase B).
