# Salida de la v5 a producción (tercer despliegue)

El paso a paso para llevar la rama `v5` a producción. Va **después** de `mejoras` (`docs/salida-mejoras.md`), que va
después de la v4 (`docs/salida-v4.md`): no se empieza hasta que `mejoras` esté mergeada en `main`, con su prueba de humo
hecha. Mismas reglas: lo hace el **dev** (quien tiene la terminal y las cuentas de la agencia), con la CLI del repo
(`npx supabase`, 2.120.0), las migraciones **antes** del merge y siempre con `--dry-run` primero. Ninguna clave va a un
chat, un PR ni un commit. Se hace **en orden**; si un paso falla y su "Si falla" no lo resuelve, **detente**: el Radar
sigue con `mejoras` mientras no hayas mergeado.

- **Dev:** quien tiene la terminal y las cuentas de GitHub, Supabase y Vercel de la agencia.
- **Admin del Radar:** una persona con rol admin dentro del Radar.
- Cuánto toma: alrededor de 1 hora y media. La ventana (pasos 5 a 7) es corta y **no hace falta parar al equipo**: las
  treinta y dos migraciones crean tablas, funciones, triggers, jobs, índices y un bucket nuevos y columnas que aceptan
  null, o cierran permisos que la app no usa (S104), lo que el formulario copia (S110) o los datos de contacto en
  `ediciones` (S112, un check que hoy ninguna fila rompe); ninguna cambia ni borra filas existentes. **Una sola cosa
  saca a alguien (S118):** quien tenga una sesión creada hace más de 30 días (`sesion_dias`) vuelve a entrar con su
  clave apenas se aplica; el prevuelo de su sección dice cuántas sesiones son. **Y una cosa deja de andar en `mejoras`
  durante la ventana (S119):** la plantilla no trae el celular, el mail, el RUT ni la dirección, y un alta a mano con
  datos de contacto no se guarda, hasta que el paso 7 publica la v5 (su "Riesgo en la ventana"). Lo único que la versión publicada (`mejoras`) usa y cambia es
  `quitar_creador` (también se lleva las piezas comprometidas, que `mejoras` no tiene), `reporte_publico` (igual sin
  piezas comprometidas) y `crear_enlace_publico` (S97: acepta también el tipo `revision`; los dos checks de
  `enlaces_publicos` se reemplazan y las filas que hay siguen valiendo) y `enviar_formulario` (S95: pide la dirección
  por partes; el formulario de `mejoras` abierto en la ventana recibe "Revisa los datos marcados" si dice que sí, y al
  recargar ya es el nuevo), con la misma firma (ver "Riesgo en la ventana" de cada una en "Detalle de lo que cambia la
  base"). Lo único que se puede perder en la ventana es una "Nota del equipo" escrita en el editor:
  el paso 7 la recupera.

## Datos fijos

| Qué | Valor |
|---|---|
| Rama que se lleva a producción | `v5` (= `mejoras` + S83 a S102, los dos pulidos de la ola y la revisión final del 2026-11-19; S95, el formulario del creador más completo, entró al final; y los arreglos de la v5.1, S103 a S109, con su revisión del 2026-11-30) |
| Etiqueta de vuelta atrás | `antes-de-v5` → el commit de `main` con `mejoras` ya mergeada (se crea en el paso 1) |
| Migraciones nuevas | **32**, en este orden: `20261118191900_contactos_corregidos_a_contactos.sql` (revisión 2026-12-02: va primera; mueve a `contactos` lo corregido de contacto en `ediciones`, para que el check de S112 no corte el push), `20261118191946_historial.sql` (S85), `20261118193443_personalidad_lote.sql` (S83), `20261118193709_piezas_plan.sql` (S87), `20261118195748_linea_de_tiempo_fichas.sql` (S86), `20261118200730_lote_en_campana.sql` (S84), `20261118201702_esperando_cliente.sql` (S88), `20261118205022_recordatorios.sql` (S89), `20261119033326_favoritos.sql` (S91), `20261119073646_linea_de_tiempo_cursor.sql` (revisión), `20261119122547_captura_base.sql` (S98), `20261119123748_pulido_base_v5.sql` (pulido de la base), `20261119125253_avisos.sql` (S92), `20261119125815_cruzar_publicaciones.sql` (S94), `20261119131822_captura_perfiles.sql` (S101), `20261119135808_tope_captura_campana.sql` (S102), `20261119135844_aprobacion_piezas.sql` (S96), `20261119152808_revision_publica.sql` (S97), `20261119161348_formulario_v2.sql` (S95), `20261130134321_historial_familia.sql` (S108, v5.1), `20261130135510_solo_admin_borra_y_lee.sql` (S104, v5.1), `20261130135542_deshacer_que_restaura.sql` (S103, v5.1), `20261130140840_captura_gasto_en_vuelo.sql` (S109, v5.1), `20261130142846_borrador_y_papelera.sql` (revisión v5.1 de S103), `20261201144308_formulario_sin_contactos.sql` (S110, v5.2), `20261201144331_piezas_deshacer_y_revision.sql` (S111, v5.2), `20261201144956_contactos_fuera_de_ediciones.sql` (S112, v5.2), `20261202125914_sesion_en_la_base.sql` (S118), `20261202125936_contactos_de_a_uno.sql` (S119), `20261202132835_contactos_sin_tope_en_campanas.sql` (ajuste de S119), `20261203124527_guardar_contacto_anota_la_lectura.sql` (revisión 2026-12-02: `guardar_contacto` pasa por `contacto_de`, con su registro y su tope) y `20261203133248_contactos_banderas_corregidas.sql` (revisión 2026-12-03: `contactos` calcula `ficha_envio` y `tiene_email` para quien tiene algo corregido) |
| pg_cron | once jobs nuevos: `limpiar-historial` (domingos 04:15 UTC), `limpiar-piezas-quitadas` (cada día 04:20 UTC, S103), `limpiar-favoritos` (domingos 04:30 UTC), `limpiar-avisos` (domingos 04:45 UTC, S92), `limpiar-lecturas-contacto` (cada día 04:50 UTC, S119) y los seis `captura-*` de S98 (apagados por dentro: no llaman a nada hasta activar la captura). Hoy producción tiene uno, `limpiar-errores-cliente` |
| Extensiones y Storage | `pg_net` se crea (S98; disponible y sin instalar en producción). Bucket privado nuevo `historias` (S98) |
| Realtime | `notas`, `piezas_plan`, `capturas` (S98), `avisos` (S92) y `pieza_comentarios` (S96) entran a la publicación `supabase_realtime` |
| Edge Functions | **una nueva, `captura`** (S99, con las historias de S100), que se despliega **apagada** en el paso 6: sin el secreto `APIFY_TOKEN` responde "no configurado" y no llama a nada. `admin-usuarios` **cambia** (S104, SB-04: un admin con código y sesión sin código recibe 403 aunque "Exigir código" esté apagado) y se vuelve a desplegar en el mismo paso. **S112 cambia las dos otra vez** (BUG-9 en `captura`, BUG-10 en `admin-usuarios`): van en el mismo despliegue del paso 6. `supabase/functions/_compartido/` (S99) trae `derivadas`, `evaluar` y `DIVULGACION_DEF`, que el frontend reexporta |
| Vercel | sin cambios de `vercel.json`; la app nueva llega sola con el merge |
| GitHub Actions | los mismos checks que en `mejoras` (`chequeos`, `ci`, `Migraciones, seed y RLS`); `supabase.yml` suma en la fase B el paso "Cruce con el export" (S94: `node importador/prueba-ci.mjs cruce`) |
| Copia local del Radar | `ESQUEMA_COPIA` sube (S84, S89, S91): la copia de cada navegador se descarta sola y se arma con la carga. Los avisos (S92) no van a la copia |
| Producción hoy (prevuelo del 2026-11-19, solo lectura) | **27** migraciones, la última `20261110140035` (ni la v4 ni `mejoras` todavía). Con las dos aplicadas tienen que ser **41**, la última `20261118133549`; después de la v5, **73**, la última `20261203133248` |

## Resumen

| # | Paso | Quién | Cuándo |
|---|---|---|---|
| 0 | Requisitos y chequeo previo (solo lectura) | dev | antes |
| 1 | La etiqueta `antes-de-v5` y el PR `v5` → `main` | dev | antes |
| 2 | La CI del PR, toda en verde | dev | antes |
| 3 | Respaldo de la base antes de migrar | dev | antes, el mismo día |
| 4 | Prevuelo de las migraciones | dev | antes |
| 5 | **Ventana:** aplicar las 32 migraciones y verificar | dev | ventana |
| 6 | **Ventana:** desplegar la Edge Function `captura`, apagada (S99), y `admin-usuarios` (S104, S112, S118) | dev | ventana |
| 7 | **Ventana:** mergear a mano (merge commit), esperar a Vercel y recuperar las notas de la ventana | dev | ventana |
| 8 | Prueba de humo, slice por slice | admin del Radar + dev + una cuenta `equipo` | después |
| 9 | Vigía, respaldo y los PR abiertos | dev | después |
| 9b | Auth: la plantilla del Magic Link, el comodín de Redirect URLs y el CAPTCHA (S112, SEG-2 y SEG-3) | dev / dueño | después |
| 10 | Cierre | dev | al final |
| — | [Cuándo volver atrás](#cuándo-volver-atrás) y [vuelta atrás](#vuelta-atrás) | dev | si hace falta |

---

## Antes del día

### 0. Requisitos y chequeo previo

**Quién:** dev.

1. **`mejoras` en producción**, con los pasos 8 (prueba de humo) y 9 (vigía y respaldo) de `docs/salida-mejoras.md` en
   verde. Si no, no sigas.
2. **El mismo computador y accesos** (`docs/salida-v4.md`, paso 0): Node 24, el repo, `gh` con permiso de escritura y
   la CLI enlazada. En una carpeta nueva:

   ```bash
   git clone https://github.com/von-raab/von-radar.git radar-v5
   cd radar-v5
   git switch v5
   npm ci
   npx supabase --version        # 2.120.0 (si dice 3.x, detente: docs/salida-v4.md, advertencia de la CLI 3.0)
   npx supabase link --project-ref fxnohhtyhchxvjhpedzd
   ```

3. **Chequeo de la base (solo lectura).** Supabase → **SQL Editor**:

   ```sql
   select (select count(*) from supabase_migrations.schema_migrations) migraciones,
          (select max(version) from supabase_migrations.schema_migrations) ultima,
          (select string_agg(jobname, ', ' order by jobname) from cron.job) jobs;
   ```

   Tiene que dar `41`, `20261118133549` (la v4 y `mejoras`, nada más) y solo `limpiar-errores-cliente`. Si no,
   **detente**: la base no es la que se ensayó. `npx supabase migration list --linked` tiene que mostrar solo las
   treinta y dos de "Datos fijos" con la columna Remote vacía.

4. **La aprobación de contenido depende de S95.** S96 y S97 solo se ven en las campañas que piden aprobación, y eso se
   marca con **Requiere aprobación antes de publicar** en el brief de la campaña (S95, `campanas.extra.aprobacion`).
   Hoy ninguna campaña lo tiene: la prueba de humo (paso 8, puntos 16 a 18) lo enciende en la campaña de prueba.

### 1. La etiqueta `antes-de-v5` y el PR `v5` → `main`

**Quién:** dev.

```bash
git fetch origin
git merge-base --is-ancestor origin/main origin/v5 && echo "main está dentro de v5"
git tag antes-de-v5 origin/main && git push origin antes-de-v5
gh pr list -R von-raab/von-radar --head v5 --base main --state open
```

- Si `merge-base` no imprime nada: llegó algo a `main` después de `mejoras` (por ejemplo un PR de Dependabot). Tráelo a
  `v5` con un merge en una rama aparte, CI en verde, y vuelve a este paso.
- Si **no hay** PR, créalo:

  ```bash
  gh pr create -R von-raab/von-radar --base main --head v5 \
    --title "v5: el trabajo diario" --body-file - <<'EOF'
  Lleva la rama v5 a main (tercer despliegue, después de mejoras): lote en Creadores, Scouting y la campaña, Historial
  con notas, piezas comprometidas, Mi día, recordatorios, atajos a la vista, favoritos, bandeja de avisos, tablero de la
  campaña, cruce con el export, formulario del creador más completo, aprobación de contenido con el equipo y con el
  cliente, y la captura automática con Apify construida y APAGADA (S83 a S102, solo en B), más los arreglos de la
  v5.1 (S103 a S109).
  Trae 32 migraciones que se aplican a producción ANTES del merge.
  Una Edge Function nueva, captura, que se despliega APAGADA (sin APIFY_TOKEN no llama a nada), y admin-usuarios
  cambia (S104: con código activo, la contraseña sola no basta aunque la exigencia esté apagada).
  Paso a paso, verificación y vuelta atrás: docs/salida-v5.md.
  EOF
  ```

- **Verificar:** `gh pr view <n> -R von-raab/von-radar --json mergeable,baseRefName,headRefName` → `MERGEABLE`, `main`,
  `v5`. Anota el número (`<n>`) y el último commit:
  `HEAD=$(gh pr view <n> -R von-raab/von-radar --json headRefOid --jq .headRefOid); echo "$HEAD"`.

### 2. La CI del PR, toda en verde

**Quién:** dev. Como en `docs/salida-mejoras.md`, paso 2. El PR toca `supabase/`, así que también corre `supabase.yml`.

**Verificar:** `gh pr checks <n> -R von-raab/von-radar` muestra en **pass** `chequeos`, `ci` (lint, typecheck, unitarios,
el puente de pruebas, los dos builds y los E2E) y `Migraciones, seed y RLS` (con los treinta y tres pgTAP nuevos:
`22_historial`, `22_personalidad_lote`, `22_piezas_plan`, `23_linea_de_tiempo_fichas`, `24_lote_en_campana`,
`25_esperando_cliente`, `26_recordatorios`, `27_favoritos`, `28_linea_de_tiempo_cursor`, `29_captura_base`,
`30_pulido_base_v5`, `31_avisos`, `32_cruzar_publicaciones`, `33_captura_historias`, `34_captura_perfiles`,
`35_aprobacion_piezas`, `35_tope_captura_campana`, `36_revision_publica`, `37_formulario_v2`, `38_historial_familia`, `38_solo_admin_borra_y_lee`,
`39_deshacer_que_restaura`, `40_captura_gasto_en_vuelo`, `41_borrador_y_papelera`, `42_formulario_sin_contactos`,
`43_borrador_visto`, `44_ediciones_sin_contacto`, `47_sesion_en_la_base`, `48_contactos_de_a_uno`,
`49_contactos_sin_tope_en_campanas`, `50_contactos_corregidos`, `51_guardar_contacto_anota` y `52_contactos_banderas`).

Nada en rojo ni pendiente. **Si falla:** `gh run view <id> -R von-raab/von-radar --log-failed`. Los E2E de la v5
(`pruebas/s83-…` a `pruebas/s102-…`) se escribieron sin poder correrlos (la CI estaba en pausa y no hay Docker): es
esperable que alguno falle la primera vez. Se arregla en una rama desde `v5` y se vuelve a este paso. **No se mergea con
nada en rojo.**

### 3. Respaldo de la base antes de migrar

**Quién:** dev. Igual que `docs/salida-mejoras.md`, paso 3 (`gh workflow run respaldo-semanal.yml … --ref main`, esperar
en verde, anotar el id del artefacto `respaldo-<id>`). Es el respaldo de antes de la v5. **Si falla: no sigas.**

### 4. Prevuelo de las migraciones

**Quién:** dev. Corre, en el SQL Editor, el "Prevuelo (solo lectura)" de cada sección de [Detalle de lo que cambia la
base](#detalle-de-lo-que-cambia-la-base), en el orden de "Datos fijos", y compáralo con "Lo que se vio" de cada una
(esas consultas se corrieron con producción en `main`, antes de la v4: con la v4 y `mejoras` aplicadas, lo que llega con
ellas, como `responsables` o `equipo_asignable`, ya existe). Ninguna tabla ni función nueva de la v5 puede existir ya
(`historial`, `notas`, `piezas_plan`, `recordatorios`, `favoritos`, `avisos`, `pieza_comentarios`, `captura_config`,
`capturas`, `capturas_reparto`, `historias_capturadas`, `perfiles_metricas`, `linea_de_tiempo`,
`guardar_estado_creadores`, `asignar_creadores`, `esperando_cliente`, `cambiar_personalidad_lote`, `estado_captura`,
`gasto_campana`, `disparar_captura`, `quitar_agregados`, `quitar_de_campana`, `familia`, `cruzar_publicaciones`,
`chequeo_pieza`, `etiqueta`, `recalcular_seg_persona`, `cambiar_estado_pieza`, `volver_estado_pieza`,
`revision_publica`, `revisar_pieza`, `variantes_campana`, `campos_formulario_v2`), ni la tabla `comunas_cl`, ni las
columnas de S95 en `respuestas_formulario` (`region`, `comuna_cut`, `numero`…), ni la columna
`campana_creadores.responsable`, ni el índice
`personas_clave_usuario_idx`, ni el bucket `historias`, ni jobs `captura-*`, ni la extensión `pg_net`, y
`enlaces_publicos` todavía no acepta el tipo `revision`. De una vez:

```sql
select (select count(*) from supabase_migrations.schema_migrations) migraciones,
 (select max(version) from supabase_migrations.schema_migrations) ultima,
 (select string_agg(jobname, ', ' order by jobname) from cron.job) jobs,
 (select string_agg(c.relname, ', ') from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname in ('historial', 'notas', 'piezas_plan', 'recordatorios', 'favoritos', 'avisos',
     'pieza_comentarios', 'captura_config', 'capturas', 'capturas_reparto', 'historias_capturadas', 'perfiles_metricas',
     'comunas_cl')) tablas_v5,
 (select string_agg(p.proname, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.proname in ('revision_publica', 'revisar_pieza', 'cambiar_estado_pieza',
     'volver_estado_pieza', 'cruzar_publicaciones', 'recalcular_seg_persona', 'disparar_captura', 'estado_captura',
     'gasto_campana', 'esperando_cliente', 'linea_de_tiempo', 'variantes_campana', 'campos_formulario_v2')) funciones_v5,
 (select count(*) from pg_extension where extname = 'pg_net') pg_net,
 (select count(*) from storage.buckets where id = 'historias') bucket_historias,
 (select pg_get_constraintdef(oid) from pg_constraint where conname = 'enlaces_publicos_tipo_valido') tipos_enlace;
```

Lo que se vio el **2026-11-19** (revisión final, producción todavía en `main`, antes de la v4 y de `mejoras`): `27`,
`20261110140035`, `limpiar-errores-cliente`, `tablas_v5` y `funciones_v5` vacíos, `pg_net` 0, `bucket_historias` 0 y
`tipos_enlace` con `lista`, `formulario` y `reporte`. El día de la v5 tienen que dar `41`, `20261118133549`, el mismo
job y lo demás igual. Si algo difiere, **detente**.

**Y justo antes del paso 5, el mismo día** (revisión del 2026-12-02), tres cosas que la CI no puede ver:

```sql
select has_table_privilege('postgres', 'auth.sessions', 'SELECT') lee_sesiones,
  has_table_privilege('postgres', 'auth.mfa_factors', 'SELECT') lee_factores,
  (select string_agg(x.n, ' | ') from unnest(array[
    'campanas: admin, creador, responsable o importada (borrar)',
    'respuestas_formulario: quien ve la campaña (borrar)', 'despachos: miembros leen',
    'campanas: miembros agregan'
    ]) x(n) where not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.policyname = x.n)) politicas_que_faltan;
```

- `lee_sesiones` y `lee_factores` tienen que dar `true`. `private.es_miembro()`, la que usan todas las políticas, lee
  `auth.sessions` (S118) y `auth.mfa_factors` (S76). Sin ese permiso nadie ve nada, ni los admins. Si no, **detente**.
- `politicas_que_faltan` tiene que dar vacío (`null`). La v5 borra esas cuatro por su nombre, sin `if exists`; si
  alguien cambió una en el panel, el push se corta a mitad de camino (42704). Si nombra alguna, **detente**.
- Que las migraciones de producción sean exactamente las del repo lo confirma el `--dry-run` del paso 5: si la base
  tiene una versión que el repo no, se niega antes de aplicar nada.

---

## La ventana

No hace falta avisar al equipo ni parar el trabajo. Igual hazla en un horario tranquilo, **sin correr el importador** y
pidiendo que, mientras dura, nadie escriba "Nota del equipo" en el editor (si alguien lo hace, el paso 7 la recupera) ni
corrija un RUT, un teléfono, un correo o una dirección (con `mejoras` publicada eso va a `ediciones`; si cae entre la
primera migración y la de S112, el push se detiene y el "Si falla" del paso 5 lo resuelve).

### 5. Aplicar las migraciones

**Quién:** dev.

```bash
npx supabase db push --linked --dry-run
```

**Tiene que listar exactamente treinta y dos, en este orden** (y ninguna otra):

```
20261118191900_contactos_corregidos_a_contactos.sql
20261118191946_historial.sql
20261118193443_personalidad_lote.sql
20261118193709_piezas_plan.sql
20261118195748_linea_de_tiempo_fichas.sql
20261118200730_lote_en_campana.sql
20261118201702_esperando_cliente.sql
20261118205022_recordatorios.sql
20261119033326_favoritos.sql
20261119073646_linea_de_tiempo_cursor.sql
20261119122547_captura_base.sql
20261119123748_pulido_base_v5.sql
20261119125253_avisos.sql
20261119125815_cruzar_publicaciones.sql
20261119131822_captura_perfiles.sql
20261119135808_tope_captura_campana.sql
20261119135844_aprobacion_piezas.sql
20261119152808_revision_publica.sql
20261119161348_formulario_v2.sql
20261130134321_historial_familia.sql
20261130135510_solo_admin_borra_y_lee.sql
20261130135542_deshacer_que_restaura.sql
20261130140840_captura_gasto_en_vuelo.sql
20261130142846_borrador_y_papelera.sql
20261201144308_formulario_sin_contactos.sql
20261201144331_piezas_deshacer_y_revision.sql
20261201144956_contactos_fuera_de_ediciones.sql
20261202125914_sesion_en_la_base.sql
20261202125936_contactos_de_a_uno.sql
20261202132835_contactos_sin_tope_en_campanas.sql
20261203124527_guardar_contacto_anota_la_lectura.sql
20261203133248_contactos_banderas_corregidas.sql
```

Si lista otra, ninguna, o dice *"Found local migration files to be inserted before the last migration on remote
database"*: **detente** (paso 0.3). No uses `--include-all` ni `migration repair`. Si la lista es exacta:

```bash
npx supabase db push --linked
```

**Verificar:**

1. `npx supabase migration list --linked`: las treinta y dos con Local y Remote; en el SQL Editor,
   `select count(*) from supabase_migrations.schema_migrations;` → `73`.
2. La "Verificación" de cada sección, en orden: [Historial y notas](#historial-y-notas-s85) (puntos 1 a 3 y 5),
   [Etiquetar en lote](#etiquetar-en-lote-s83), [Piezas comprometidas](#piezas-comprometidas-con-fecha-s87) (puntos 1 y
   3), [La línea de tiempo dice de qué ficha es cada evento](#la-línea-de-tiempo-dice-de-qué-ficha-es-cada-evento-s86),
   [Lote en la campaña](#lote-en-la-campaña-y-responsable-por-creador-s84), [Mi día](#mi-día-las-propuestas-que-esperan-al-cliente-s88),
   [Recordatorios](#recordatorios-s89), [Favoritos](#favoritos-s91), [La línea de tiempo pagina con
   cursor](#la-línea-de-tiempo-pagina-con-cursor-revisión-v5), [Captura automática: la base,
   apagada](#captura-automática-la-base-apagada-s98), [Pulido de la base](#pulido-de-la-base-revisión-v5),
   [Avisos: la bandeja](#avisos-la-bandeja-s92), [Cruce con el export](#cruce-con-el-export-al-importar-s94) y
   [Captura: perfiles y seguidores](#captura-perfiles-y-seguidores-s101),
   [Captura: Ajustes, topes y costo](#captura-ajustes-topes-y-costo-s102) y [Aprobación de
   contenido](#aprobación-de-contenido-el-flujo-del-equipo-s96), [La revisión del
   cliente](#aprobación-de-contenido-el-enlace-del-cliente-s97), [El formulario del creador más
   completo](#el-formulario-del-creador-más-completo-s95), [El Historial de un creador
   fundido](#el-historial-de-un-creador-fundido-s108), [La base cierra lo que la app no
   usa](#la-base-cierra-lo-que-la-app-no-usa-s104), [Deshacer que restaura](#deshacer-que-restaura-s103), [Captura: topes
   y corridas que no se escapan](#captura-topes-y-corridas-que-no-se-escapan-s109), [El borrador no se vacía y lo
   restaurado anota su publicación](#el-borrador-no-se-vacía-y-lo-restaurado-anota-su-publicación-revisión-v51-de-s103) y
   [El formulario no copia a contactos](#el-formulario-no-copia-a-contactos-s110) y [Piezas: Deshacer sin borrar
   trabajo y aprobar lo que se vio](#piezas-deshacer-sin-borrar-trabajo-y-aprobar-lo-que-se-vio-s111) y [Contacto fuera
   de `ediciones`](#contacto-fuera-de-ediciones-s112) y [La sesión vive en la
   base](#la-sesión-vive-en-la-base-cerrada-o-vieja-no-lee-s118) y [Contactos de a uno, con tope y
   registro](#contactos-de-a-uno-con-tope-y-registro-s119) (con su ajuste): solo las
   consultas SQL (lo que dice "Prueba de humo" va en
   el paso 8).
3. Los jobs: `select jobname, schedule from cron.job order by 1;` → `captura-historias` (`0 23 * * *`),
   `captura-limpiar` (`0 4 * * 0`), `captura-perfiles` (`0 12 * * 1`), `captura-posts-cierre` (`0 11 * * *`),
   `captura-posts-semanal` (`0 10 * * 1`), `captura-reconciliar` (`30 12 * * *`), `limpiar-avisos` (`45 4 * * 0`),
   `limpiar-errores-cliente`, `limpiar-favoritos` (`30 4 * * 0`), `limpiar-historial` (`15 4 * * 0`),
   `limpiar-lecturas-contacto` (`50 4 * * *`, S119) y `limpiar-piezas-quitadas` (`20 4 * * *`, S103).
4. **Lo que ve `anon` (revisión final):** las únicas funciones que `anon` puede ejecutar en `public` y `private` son las
   nueve de las páginas públicas, y ninguna tabla de `public` le da nada:

   ```sql
   select string_agg(p.proname, ', ' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'EXECUTE');
   select count(*) from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public';
   ```

   → `confirmar_lista, enlace_publico_estado, enviar_formulario, formulario_publico, lista_publica, reporte_publico,
   responder_lista, revisar_pieza, revision_publica` y `0`. Y `pg_net` (S98): `select has_schema_privilege('anon',
   'net', 'USAGE');` da `true` (lo pone el event trigger de Supabase, ver la sección de S98): es esperable y no abre nada
   mientras **Settings → API → Exposed schemas** siga en `public` y `graphql_public` (revísalo: `net` no puede estar).

**Si falla:** la salida dice el error y `db push` corre cada migración en su transacción: `npx supabase migration list
--linked` dice cuáles quedaron aplicadas (columna Remote). No la vuelvas a correr a ciegas ni edites el historial. No
mergees: `mejoras` sigue andando sobre una base con parte de la v5 (todo lo nuevo es aditivo). Corrige con una migración
nueva por PR hacia `v5`, CI, y vuelve a este paso.

Una excepción que sí se repite: si la que falló es `20261201144956_contactos_fuera_de_ediciones.sql` con *check
constraint "ediciones_sin_contacto" of relation "ediciones" is violated by some row*, alguien corrigió un RUT, teléfono,
correo o dirección con `mejoras` entre la primera migración y esta. En el SQL Editor corre
`select private.mover_contactos_de_ediciones();` (devuelve cuántos campos movió) y vuelve a correr
`npx supabase db push --linked`: sigue con las que faltan.

### 6. Edge Functions

**Quién:** dev. Se despliega **una** función nueva, `captura` (S99, con las historias de S100, los perfiles de S101 y
`probar` de S102), y se despliega **APAGADA**: en esta ventana **no** se carga ningún secreto (`APIFY_TOKEN`,
`CAPTURA_CRON_SECRET`, `CAPTURA_WEBHOOK_SECRET`) ni nada en Vault, y nadie enciende nada en Ajustes. Sin `APIFY_TOKEN` la
función responde `{"configurado": false}` y no llama a Apify. **Activarla es otro día**, con el plan de Apify contratado
y el runbook de `docs/captura-automatica.md` §11 (Apify, su plan y el encendido quedaron para más adelante por decisión
del usuario, 2026-11-19). El detalle en [La función `captura`, apagada](#la-función-captura-apagada-s99).
Además se vuelve a desplegar **`admin-usuarios`** (S104, SB-04): con "Exigir código" apagado, un admin que ya activó
su código y entra solo con la contraseña recibe 403, como en la base (`private.es_miembro`). No usa secretos nuevos.
**S112** cambia las dos otra vez, en el mismo despliegue: `captura` (BUG-9: una falla antes de llamar a Apify deja la
fila del pedido `fallida` con costo 0, y "Actualizar cifras" no queda trabado hasta el día siguiente) y `admin-usuarios`
(BUG-10: si Auth no borra la cuenta de un admin, le devuelve el rol). Ver [Contacto fuera de
`ediciones`](#contacto-fuera-de-ediciones-s112).

1. Revisa qué cambió: `git diff --stat origin/main...origin/v5 -- supabase/functions` → `supabase/functions/captura/`,
   `supabase/functions/_compartido/` y, en `admin-usuarios/`, `index.ts`, `manejador.js`, `reglas.js` y `repo.js` (con
   sus tests); si aparece otra cosa, **detente** y revisa qué cambió.
2. Que **no** haya secretos de la captura (así la función queda apagada): `npx supabase secrets list --project-ref <ref>`
   → no aparecen `APIFY_TOKEN`, `CAPTURA_CRON_SECRET` ni `CAPTURA_WEBHOOK_SECRET`.
3. `npx supabase functions deploy captura --project-ref <ref>` (con la CLI v3, confirma o agrega `--yes`). Toma
   `verify_jwt = false` de `supabase/config.toml`.
4. Verifica: `curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<ref>.supabase.co/functions/v1/captura` → `401`
   (sin sesión no responde nada más).
5. `npx supabase functions deploy admin-usuarios --project-ref <ref>` (S104). Verifica: un admin entra al Radar con su
   código y **Usuarios** lista como siempre; el mismo `curl` sobre `admin-usuarios`, sin sesión → `401`.
6. Si **Usuarios** contesta 500 y los logs de la función dicen `→ 500 (ErrorConfigEquipo)`, la función no pudo leer
   `config_equipo` con la sesión de quien llama (la clave pública del proyecto no está en su entorno, o la base no
   respondió): no es la sesión; revisa el entorno y repite el despliegue. Un 401 "La sesión venció. Vuelve a entrar." sí
   es la base cerrando la sesión (S118).

El PR lleva la etiqueta `migraciones-aplicadas` (paso 7) para dejar constancia de que la base ya está migrada y la
función desplegada.

### 7. Mergear, esperar a Vercel y recuperar las notas de la ventana

**Quién:** dev, a mano y con **merge commit** (nunca squash ni rebase: `.gitleaksignore` nombra commits por su hash y la
historia de cada slice se conserva). Antes, en Vercel → `von-radar` → **Deployments**, anota el despliegue de
**Production** de ahora (el de `mejoras`): es al que se vuelve si hace falta.

```bash
gh pr edit <n> -R von-raab/von-radar --add-label migraciones-aplicadas
gh pr merge <n> -R von-raab/von-radar --merge --match-head-commit "$HEAD"
```

No borres la rama `v5`.

**Verificar:**

1. `gh pr view <n> -R von-raab/von-radar --json state,mergeCommit --jq '.state + " " + .mergeCommit.oid'` → `MERGED`
   y el commit del merge (anótalo).
2. Vercel → el despliegue de Production de ese commit en **Ready**; `curl -sI https://von-radar.vercel.app | head -1` →
   `HTTP/2 200`.
3. La CI de `main`: `gh run list -R von-raab/von-radar --branch main -L 4` → `CI` y `supabase` en verde.
4. **Las notas de la ventana** (S85): en el SQL Editor, `select private.recuperar_historial();` (repetible: no duplica
   lo que ya migró). Pasa a `notas` una "Nota del equipo" que la versión vieja haya guardado en `ediciones` entre el
   paso 5 y este.

**Si falla:** `--match-head-commit` rechazado → llegó un commit nuevo al PR: vuelve al paso 2 con ese commit (la base ya
está migrada y `mejoras` sigue andando sobre ella). Build de Vercel en rojo → producción sigue con `mejoras`; mira el log
y corrige con un PR, o deja `mejoras` (no hay nada que deshacer en la base).

---

## Después de la ventana

### 8. Prueba de humo

**Quién:** admin del Radar, con el dev al lado y una persona con cuenta `equipo`, cada uno en una **ventana privada**
con las herramientas del navegador abiertas (Consola y Red). (El diseño es uno solo: el clásico se retiró.) Todo con creadores, campañas y propuestas
**de prueba** (los borra un admin al final); nada sobre lo de un cliente. Cada punto es la "Prueba de humo" de su
sección, en el orden en que entró cada slice:

1. **Arranque:** el Radar abre sin errores en la Consola, para el admin y para `equipo`. En Red, la carga pide
   `recordatorios`, `favoritos` y `avisos` con 200.
2. **Lote en Creadores y Scouting (S83):** la de [Etiquetar en lote](#etiquetar-en-lote-s83). Además: con el cursor en
   la lista, **X** elige, **Shift + clic** elige un rango y **Esc** suelta; **Agregar a propuesta…** con dos
   elegidos y **Deshacer** (una sola entrada).
3. **Historial (S85 y S86):** el punto 4 de la verificación de [Historial y notas](#historial-y-notas-s85) y la de
   [La línea de tiempo dice de qué ficha es cada evento](#la-línea-de-tiempo-dice-de-qué-ficha-es-cada-evento-s86): una
   nota con @mención, editarla, borrarla y **Deshacer**; en el editor de B ya no está "Nota del equipo", sino el enlace
   "Escribe notas en el Historial".
4. **Piezas comprometidas (S87):** el punto 2 de la verificación de
   [Piezas comprometidas](#piezas-comprometidas-con-fecha-s87).
5. **Lote en la campaña (S84):** la de [Lote en la campaña](#lote-en-la-campaña-y-responsable-por-creador-s84). Con
   ese lote de 2 o más creadores, el Historial de la campaña muestra todos los cambios y, si son más de 50, **Ver más**
   trae el resto (la de [cursor](#la-línea-de-tiempo-pagina-con-cursor-revisión-v5)).
6. **Mi día (S88):** la de [Mi día](#mi-día-las-propuestas-que-esperan-al-cliente-s88). Cambiar la fecha de una pieza
   comprometida a ayer: el número de vencidos de **Mi día** en la barra sube al tiro; quitarla: baja.
7. **Recordatorios (S89):** la de [Recordatorios](#recordatorios-s89).
8. **Atajos a la vista (S90, sin base):** **?** abre la hoja con los atajos agrupados ("En todo el Radar", "En una
   lista", "En una ficha"); **G** luego **D** va a Mi día; con una ficha abierta, **N** lleva a la nota nueva y **H** a
   Recordarme. El interruptor **Atajos de una sola tecla** apagado: esas teclas dejan de hacer algo y **Ctrl K** sigue.
   Déjalo encendido.
9. **Favoritos (S91):** la de [Favoritos](#favoritos-s91).
10. **Pulido de la base:** la de [Pulido de la base](#pulido-de-la-base-revisión-v5) (Deshacer de los lotes en una
    campaña, quitar con piezas comprometidas y una nota borrada que otro ya no ve).
11. **Captura apagada (S98, S99 y S100):** la de [La función `captura`, apagada](#la-función-captura-apagada-s99): en una
    campaña con publicaciones, **no** aparece **Actualizar cifras** ni el origen de las cifras, ni la sección
    **Historias capturadas** ([Las historias, apagadas](#las-historias-de-instagram-apagadas-s100)); en Red, el pedido a
    `functions/v1/captura` responde 200 con `{"configurado":false}` y no hay pedidos a `historias_capturadas`. En la
    ficha de un creador (B) la fecha dice "(export)", no aparece la línea de evolución de seguidores y no se pide
    `perfiles_metricas` (S101: solo con la captura configurada o una lectura de Apify). En **Ajustes**, la sección
    **Captura automática** (solo admin) dice "No configurada: falta el token de Apify" y nada más; en la campaña no
    aparece "Captura: … este mes" ([Captura: Ajustes, topes y costo](#captura-ajustes-topes-y-costo-s102)).
12. **Avisos (S92):** la de [Avisos: la bandeja](#avisos-la-bandeja-s92).
13. **Cruce con el export (S94):** la de [Cruce con el export](#cruce-con-el-export-al-importar-s94).
14. **Tablero de la campaña (S93, sin base):** en la campaña de prueba, **Creadores** → **Tablero**: las columnas
    **Invitado**, **Aceptó**, **Publicó** y **No aceptó** con sus números; arrastra (o **Mover a…**) un creador de
    **Invitado** a **Aceptó** y **Deshacer** lo devuelve. **Tabla** vuelve a la lista. Recarga: se acuerda del modo.
15. **Ajustes de la captura (S102):** como admin, **Ajustes** → **Captura automática** dice "No configurada: falta el
    token de Apify" y no muestra interruptores ni topes; con la cuenta `equipo`, la sección no aparece.
16. **Formulario del creador (S95):** la de [El formulario del creador más
    completo](#el-formulario-del-creador-más-completo-s95), con el link en un celular (o a 390 px). Deja la campaña de
    prueba con **Requiere aprobación antes de publicar** encendido: la usan los dos puntos siguientes.
17. **Aprobación con el equipo (S96):** la de [Aprobación de contenido](#aprobación-de-contenido-el-flujo-del-equipo-s96)
    (en la campaña de prueba del punto 16). Además: escribe un comentario interno con **Solo
    comentar**, **Borrar** y **Deshacer** (vuelve).
18. **Revisión del cliente (S97):** la de [La revisión del cliente](#aprobación-de-contenido-el-enlace-del-cliente-s97),
    con el link abierto en un celular (o a 390 px) en claro y en oscuro. Revoca el enlace al terminar.
19. **El Diseño clásico ya no existe:** la de [El diseño clásico se retira](#el-diseño-clásico-se-retira-2026-11-19):
    en Ajustes y en el menú no hay cómo elegir diseño, y un navegador que lo tenía guardado abre este sin aviso.
20. **Celular (390 px):** Mi día, la barra de los elegidos de una campaña, el tablero, el panel de una pieza, el menú
    con **Favoritos** y la bandeja de avisos se usan sin scroll horizontal.
21. **El Historial de un creador fundido (S108):** la de [El Historial de un creador
    fundido](#el-historial-de-un-creador-fundido-s108). Con el computador en otra zona horaria (o a las 21:30 de
    Chile), **Mi día** y las alertas cuentan "hoy" como la fecha de Chile.
22. **La base cierra lo que la app no usa (S104):** la de [La base cierra lo que la app no
    usa](#la-base-cierra-lo-que-la-app-no-usa-s104). Además, como admin con su código activado y "Exigir código"
    apagado, entrar solo con la contraseña no deja abrir **Usuarios** (403 en `functions/v1/admin-usuarios`).
23. **Deshacer que restaura (S103):** la de [Deshacer que restaura](#deshacer-que-restaura-s103) y la de [El borrador
    no se vacía](#el-borrador-no-se-vacía-y-lo-restaurado-anota-su-publicación-revisión-v51-de-s103), en la campaña de
    prueba que pide aprobación.
24. **Captura (S109):** la de [Captura: topes y corridas que no se escapan](#captura-topes-y-corridas-que-no-se-escapan-s109):
    nada visible con la captura apagada.
25. **Formulario y páginas públicas (S105, sin base):** con el link del formulario en un celular (o a 390 px), escribe
    a mano "Pasaje 7" en **Calle**: no se parte y aparece "¿El 7 es el número? Pasarlo a Número". **No, gracias** dice
    "Toca Enviar respuesta para avisarle al equipo." y el agradecimiento llega recién en **Recibido**. Al elegir una
    talla, la opción marcada se distingue sin depender del color.
26. **Red, pausa y deploys (S106) y teclado (S107), sin base:** con el Radar abierto, apaga el wifi y guarda algo: la
    barra dice **Sin conexión** y, al volver, **Guardado**. En **Campañas**, las flechas cambian entre **Lista** y
    **Calendario** y el foco no se pierde al pasar de mes; en **Creadores** con **Vista lista**, Enter abre la ficha. Un
    guardado que falla muestra el botón **Reintentar** al lado del indicador.
27. **El formulario no copia a contactos (S110):** la de [El formulario no copia a
    contactos](#el-formulario-no-copia-a-contactos-s110).
28. **Piezas: Deshacer y la revisión del cliente (S111):** la de [Piezas: Deshacer sin borrar trabajo y aprobar lo que
    se vio](#piezas-deshacer-sin-borrar-trabajo-y-aprobar-lo-que-se-vio-s111), en la campaña de prueba que pide
    aprobación.
29. **Contacto fuera de `ediciones` (S112):** la de [Contacto fuera de `ediciones`](#contacto-fuera-de-ediciones-s112).
30. **Contactos de a uno (S119):** la de [Contactos de a uno, con tope y
    registro](#contactos-de-a-uno-con-tope-y-registro-s119), con la de su ajuste (sin tope en las campañas).

- **Si falla:** anota la pantalla y el paso; mira [cuándo volver atrás](#cuándo-volver-atrás). Un problema de un solo
  slice se corrige con un PR, sin volver atrás todo.

### 9. Vigía, respaldo y los PR abiertos

**Quién:** dev. Igual que `docs/salida-mejoras.md`, paso 9 (`vigilancia-produccion.yml` y `respaldo-semanal.yml` con
`--ref main`, los dos en verde). El respaldo ya incluye las tablas nuevas (`historial`, `notas`, `piezas_plan`,
`recordatorios`, `favoritos`, `avisos`). Los PR abiertos con `automerge` que corrieron su CI antes del merge necesitan un push
nuevo (un merge de `main`).

### 9b. Auth: el Magic Link, el comodín y el CAPTCHA (S112)

**Quién:** dev con el dueño (paneles de Supabase, Vercel y Cloudflare). No depende de la ventana ni del código: se puede
hacer antes. Es la parte de panel de SEG-2 y SEG-3 de la auditoría del 2026-12-01; el detalle, en [Contacto fuera de
`ediciones`](#contacto-fuera-de-ediciones-s112), "Pasos de panel".

### 10. Cierre

**Quién:** dev.

1. `npx supabase logout` y `gh auth logout` si el computador no es tuyo.
2. **Documentos al día**, en **un solo PR de docs** con lo anotado en los cierres de la v4 (paso 18) y de `mejoras`
   (paso 11): `docs/runbook.md` anexo A (las migraciones de la v5 ya están en producción) y `docs/ESTADO.md` (el único
   lugar con el estado: la v5 está en producción). Va después de `orden-archivos` y de Dependabot (`docs/ESTADO.md`,
   paso a paso), y lleva `salida-*.md` y los PRD de la v4, la v5 y la v5.1 a `docs/historia/`.
3. Avísale al equipo y al dueño que terminó, con los capítulos nuevos del manual (Mi día, Historial, Recordatorios,
   Favoritos y atajos, la bandeja de avisos, el tablero, la aprobación de contenido y la revisión del cliente). La
   captura automática queda **apagada**: encenderla es `docs/captura-automatica.md` §11.

---

## Cuándo volver atrás

| Señal | Qué hacer |
|---|---|
| El paso 2 o el 3 no quedan en verde | No empieces. No hay nada que deshacer |
| El paso 5 falla | No mergees. `mejoras` sigue andando. "La base", abajo |
| Después del paso 7 el Radar no carga para nadie y no se arregla en 10 minutos | "El frontend", abajo |
| Una pantalla nueva falla con "permission denied" (42501) | "La base": un `grant` que falta; no es motivo para volver atrás el frontend |
| Un slice puntual falla (por ejemplo, Mi día no abre) | Un PR que lo corrija; si es grave, "El frontend" |

## Vuelta atrás

**El punto de partida es la etiqueta `antes-de-v5`** (el `main` con `mejoras`). La base no tiene "down", pero no hace
falta para volver la app: `mejoras` funciona igual sobre la base con la v5 (no lee nada de lo nuevo; los triggers de
historial solo agregan filas y la columna `responsable` acepta null). **Con dos excepciones. Los contactos (S119):** la
plantilla de `mejoras` lee el contacto directo de la tabla; con el frontend de vuelta, corre en el SQL Editor `grant
select on public.contactos to authenticated;` (lo demás de S119 puede quedar). **Y el formulario del creador
(S95).** El de `mejoras` manda la dirección escrita a mano y `enviar_formulario` v2 la rechaza: con el frontend de vuelta
en `antes-de-v5`, un creador que dice que sí ve "Revisa los datos marcados" (decir que no sigue andando). Si la vuelta
atrás va a durar más que unas horas, saca también `formulario_v2` (su "Vuelta atrás", abajo).

**El frontend (Vercel).** Vercel → `von-radar` → **Deployments** → el despliegue de Production que anotaste en el paso 7
(el de `mejoras`) → **⋯ → Instant Rollback** → **Confirm Rollback**. Verifica que el Radar abre. Mientras dure, Vercel no
publica los merges nuevos de `main`: arregla con un PR (por ejemplo `git revert -m 1 <commit del merge>` en una rama
nueva) y, ya en `main`, en Vercel → la tarjeta de Production → **Manage** → el despliegue nuevo → **Confirm**. Lo que el
equipo escribió en la v5 (notas, recordatorios, favoritos, piezas comprometidas, responsables) queda en la base y vuelve
a verse cuando vuelva la v5. Las "Notas del equipo" escritas con `mejoras` durante la vuelta atrás vuelven a `ediciones`:
al volver a la v5, corre otra vez `select private.recuperar_historial();`.

**Las Edge Functions.** La de `mejoras` no llama a `captura` (y la v5, sin `APIFY_TOKEN`, solo le pregunta `estado`):
se puede quedar desplegada. Para sacarla: `npx supabase functions delete captura --project-ref <ref>` (el Radar de la v5
la da por "no configurada" y no muestra el botón). `admin-usuarios` (S104) se vuelve atrás desplegando la de `antes-de-v5`
(`git checkout antes-de-v5 -- supabase/functions/admin-usuarios` en una rama aparte y `npx supabase functions deploy
admin-usuarios --project-ref <ref>`): la de antes deja pasar a un admin con código y sesión sin código si la exigencia
está apagada.

**La base.** Corregir hacia adelante: una migración nueva por PR, con CI, aplicada como en el paso 5 (por ejemplo, un
`grant execute` que falta). Si hace falta sacar una migración entera, cada sección tiene su "Vuelta atrás", **en orden
inverso al de "Datos fijos"**: `contactos_sin_tope_en_campanas` (ajuste de S119), `contactos_de_a_uno` (S119), `sesion_en_la_base` (S118), `contactos_fuera_de_ediciones` (S112), `piezas_deshacer_y_revision` (S111), `formulario_sin_contactos` (S110), `borrador_y_papelera` (revisión v5.1 de S103), `captura_gasto_en_vuelo` (S109), `deshacer_que_restaura` (S103), `solo_admin_borra_y_lee` (S104), `historial_familia` (S108), `formulario_v2` (S95), `revision_publica` (S97), `aprobacion_piezas` (S96), `tope_captura_campana` (S102),
`captura_perfiles` (S101), `cruzar_publicaciones` (S94), `avisos` (S92), `pulido_base_v5`, `captura_base` (S98),
`linea_de_tiempo_cursor`, `favoritos` (S91), `recordatorios` (S89), `esperando_cliente` (S88), `lote_en_campana` (S84),
`linea_de_tiempo_fichas` (S86), `piezas_plan` (S87), `personalidad_lote` (S83) y, al final, `historial` (S85); siempre
con la app ya de vuelta en `antes-de-v5`. El respaldo del paso 3 es el último recurso, siempre en un proyecto nuevo (`docs/salida-v4.md`, "Vuelta
atrás general", "La base").

Nunca: `npx supabase db reset --linked`, `db push --include-seed`, `npx supabase config push` ni editar a mano el
historial de migraciones.

---

# Detalle de lo que cambia la base

## Historial y notas (S85)

**Migración:** `supabase/migrations/20261118191946_historial.sql`. Crea dos tablas, una RPC, triggers en 13 tablas, un
job de pg_cron, y migra lo que hay. No cambia ni borra ninguna fila existente.

| Qué | Antes | Después |
|---|---|---|
| `historial` | no existe | una fila por cambio de una ficha (creador, campaña, propuesta). La escriben solo los triggers (`private.anotar`); `authenticated` solo lee lo de las fichas que ve (S81); `service_role` solo lee. Sin datos de contacto |
| `notas` | no existe ("Nota del equipo" era una fila de `ediciones` con `campo = 'nota'`) | las notas del equipo, con autor, menciones y borrado suave. En Realtime |
| Triggers `after` | — | en `personas`, `ediciones`, `cuentas`, `campanas`, `campana_creadores`, `campana_pasos`, `piezas`, `propuestas`, `responsables`, `enlaces_publicos`, `respuestas_cliente`, `confirmaciones_cliente` y `respuestas_formulario` |
| RPC | — | `linea_de_tiempo(text, text, timestamptz, integer, boolean)`, security invoker, solo `authenticated` |
| pg_cron | — | `limpiar-historial`, domingos 04:15 UTC: lo del sistema de más de 180 días y las notas borradas hace más de 30 |
| Lo que hay | — | `private.recuperar_historial()`: la última "Nota del equipo" de cada creador pasa a `notas`; los eventos conocidos entran con `recuperado = true`. `contactos.extra.nota_equipo` no se mueve |

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos: ninguna fila de personas.

```sql
select
 (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname in ('historial', 'notas')) as choque_tablas,          -- 0
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.proname in ('linea_de_tiempo', 'anotar', 'puede_ver',
     'recuperar_historial', 'limpiar_historial', 'limpiar_menciones', 'firmar_nota', 'campo_sensible', 'recortar',
     'detalle_edicion')) as choque_funciones,                                                       -- 0
 (select count(*) from pg_extension where extname = 'pg_cron') as pg_cron,                           -- 1
 (select count(*) from cron.job where jobname = 'limpiar-historial') as job,                          -- 0
 (select count(*) from public.ediciones where campo = 'nota') as ediciones_nota,
 (select count(distinct persona_id) from public.ediciones where campo = 'nota') as personas_con_nota,
 (select count(*) from public.ediciones where campo <> 'nota') as ediciones_otras,
 (select count(*) from public.campanas where origen <> 'import') as campanas_radar,
 (select count(*) from public.propuestas) as propuestas,
 (select count(*) from public.campana_pasos where hecho_at is not null) as pasos_hechos,
 (select count(*) from public.respuestas_cliente) as respuestas_cliente,
 (select count(*) from public.respuestas_formulario) as respuestas_formulario,
 (select count(*) from public.piezas where extra ->> 'origen' = 'radar') as piezas_radar;
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `choque_tablas` 0,
`choque_funciones` 0, `pg_cron` 1, `job` 0; `ediciones_nota` 0 (ninguna "Nota del equipo" escrita en el editor),
`ediciones_otras` 0, `campanas_radar` 1, `propuestas` 0, `pasos_hechos` 0, `respuestas_cliente` 0,
`respuestas_formulario` 0, `piezas_radar` 0. Con eso, la migración crearía **0 notas y unas pocas filas recuperadas**
(el alta de esa campaña). La consulta de responsables no se corrió: la tabla llega con la v4. Si el día del despliegue
los conteos son mucho mayores (miles de ediciones), la migración igual es un `insert … select` por fuente; no hace falta
nada distinto.

### Riesgo en la ventana

**Bajo.** Crear los triggers toma un bloqueo corto en cada una de las 13 tablas (las escrituras que coincidan esperan
milisegundos) y `alter publication supabase_realtime add table notas` es instantáneo. Entre el `db push` y el merge, la
versión publicada (`mejoras`) sigue igual: los triggers solo agregan filas a `historial` y nada de esa versión lee
`historial` ni `notas`. Lo único que se puede perder es **una "Nota del equipo" escrita en el editor dentro de la
ventana**: la versión vieja la guarda en `ediciones` y la migración ya corrió. Por eso, después del merge (paso 7):

```sql
select private.recuperar_historial();   -- repetible: no duplica lo que ya migró
```

No corras el importador durante la ventana (no rompe nada, pero sus altas se anotan como `sistema` y es más fácil
revisar con la ventana tranquila).

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118191946_historial.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

1. Las tablas, la RPC y el job:
   ```sql
   select (select count(*) from pg_class where relname in ('historial', 'notas') and relnamespace = 'public'::regnamespace) tablas,   -- 2
          (select bool_and(relrowsecurity) from pg_class where relname in ('historial', 'notas') and relnamespace = 'public'::regnamespace) rls,  -- true
          has_function_privilege('anon', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE') anon_rpc,  -- false (la firma final, de la revisión v5)
          (select schedule from cron.job where jobname = 'limpiar-historial') cron,   -- 15 4 * * 0
          (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notas') realtime,  -- 1
          (select count(*) from pg_trigger where not tgisinternal and tgname like '%historial%') triggers;   -- 21 (23 con S87: piezas_plan_historial y _alta)
   ```
2. Lo migrado (conteos, sin leer textos): `select count(*) from public.notas;` = `personas_con_nota` del prevuelo menos
   las que quedaron vacías; `select origen, count(*) from public.historial where recuperado group by 1;`.
3. Ningún detalle con datos de contacto (tiene que dar 0):
   ```sql
   select count(*) from public.historial
    where detalle ? 'despues' and detalle ->> 'campo' in ('rut', 'telefono', 'email', 'direccion', 'depto', 'cp',
      'nombre_ficha', 'agente', 'agente_email', 'agente_tel', 'foto');
   ```
4. Prueba de humo (paso 8), con una cuenta `equipo`: cambiar la comuna de un creador de prueba en el editor y
   comprobar en el SQL Editor que hay una fila nueva: `select accion, origen, detalle ->> 'campo' from public.historial
   order by id desc limit 1;` → `edito`, `equipo`, `comuna`. La pantalla del historial llega con S86.
5. **Advisors:** el Security Advisor no suma avisos nuevos de `historial` ni `notas` (RLS activa, funciones con
   `search_path` fijo). `private.puede_ver` es security definer en `private` (no se expone en la Data API).

### Vuelta atrás

La app de `mejoras` no usa nada de esto: si algo anda mal, se puede sacar sin tocar la app. **Se pierde lo anotado y
las notas escritas después del despliegue** (las "Notas del equipo" de antes siguen en `ediciones`). Antes, si hay notas
nuevas, respáldalas (paso 3 de `docs/salida-mejoras.md`, el respaldo semanal). En el SQL Editor:

```sql
select cron.unschedule('limpiar-historial');
do $$
declare r record;
begin
  for r in select tgname, tgrelid::regclass t from pg_trigger
            where not tgisinternal and tgname like '%historial%' and tgrelid::regclass::text not in ('historial') loop
    execute format('drop trigger %I on %s', r.tgname, r.t);
  end loop;
end $$;
drop function public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint);
drop table public.notas, public.historial;
drop function private.anotar(text, jsonb, text, text, bigint, text, text), private.recuperar_historial(),
  private.limpiar_historial(), private.limpiar_menciones(), private.firmar_nota(), private.puede_ver(uuid, text, text, bigint),
  private.detalle_edicion(text, jsonb), private.recortar(jsonb), private.campo_sensible(text),
  private.historial_personas(), private.historial_ediciones(), private.historial_cuentas(), private.historial_campanas(),
  private.historial_campana_creadores(), private.historial_campana_pasos(), private.historial_piezas(),
  private.historial_propuestas(), private.historial_responsables(), private.historial_enlaces(), private.historial_publico();
delete from supabase_migrations.schema_migrations where version = '20261118191946';
```

Con la app de la v5 ya mergeada (S86 en adelante lee `notas` y `linea_de_tiempo`), volver atrás la base exige volver
atrás también la app (la etiqueta `antes-de-v5`).

## Etiquetar en lote (S83)

**Migración:** `supabase/migrations/20261118193443_personalidad_lote.sql`. Solo agrega una función: no crea ni cambia tablas, políticas ni
filas.

| Qué | Antes | Después |
|---|---|---|
| RPC `cambiar_personalidad_lote(text[], text, boolean) returns text[]` | no existe (la barra de los elegidos no tenía "Etiquetar…") | pone o quita una etiqueta de `personas.personalidad` a hasta 500 creadores en un UPDATE y devuelve solo los ids que cambiaron. Security invoker (RLS "miembros editan sus columnas" y el grant de columnas de `personas`), `search_path` vacío, más de 500 ids → error `VR010`. EXECUTE solo para `authenticated` |

La pantalla (casillas en Creadores y Scouting, la barra, Deshacer) no toca la base fuera de esta RPC: agregar a una
propuesta o a una campaña usa lo que ya había (`propuestas` con versión, `campana_creadores`, `quitar_creador`).

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'cambiar_personalidad_lote') as choque,                      -- 0
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'cambiar_personalidad') as unitaria,                         -- 1 (llega con la v4)
 (select data_type || ' ' || is_nullable from information_schema.columns
   where table_schema = 'public' and table_name = 'personas' and column_name = 'personalidad') as columna,  -- jsonb NO
 (select count(*) from public.personas where jsonb_typeof(personalidad) <> 'array') as no_arreglo,       -- 0
 (select string_agg(privilege_type, ',' order by privilege_type) from information_schema.column_privileges
   where table_schema = 'public' and table_name = 'personas' and column_name = 'personalidad'
     and grantee = 'authenticated') as grant_columna;                                                     -- incluye UPDATE
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `choque` 0, `unitaria` 0 (la
trae la v4, `20261116170452_cambiar_personalidad`), `columna` `jsonb NO`, `no_arreglo` 0 (de 6.504 personas),
`grant_columna` `INSERT,SELECT,UPDATE`, y la política de UPDATE de `personas` es "miembros editan sus columnas"
(`private.es_miembro()`). Con eso la función se crea sin choque y aplica la misma regla que la de la v4.

### Riesgo en la ventana

**Ninguno para la app publicada:** crear una función no toma bloqueos sobre `personas` y la versión de `mejoras` no la
llama. Después del merge, un lote de 500 es un UPDATE de hasta 500 filas de `personas` (con los triggers de historial
de S85, una fila de `historial` por creador que cambió): milisegundos.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118193443_personalidad_lote.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

```sql
select has_function_privilege('authenticated', 'public.cambiar_personalidad_lote(text[], text, boolean)', 'EXECUTE') auth,  -- true
       has_function_privilege('anon', 'public.cambiar_personalidad_lote(text[], text, boolean)', 'EXECUTE') anon,           -- false
       (select prosecdef from pg_proc where oid = 'public.cambiar_personalidad_lote(text[], text, boolean)'::regprocedure) definer,  -- false
       (select proconfig from pg_proc where oid = 'public.cambiar_personalidad_lote(text[], text, boolean)'::regprocedure) config;   -- {search_path=""}
```

Prueba de humo (paso 8), con una cuenta `equipo`: en **Creadores**, elegir dos creadores de prueba, **Etiquetar…** con
una etiqueta nueva ("Prueba salida", por ejemplo) → el aviso dice "«Prueba salida» puesta a 2"; **Deshacer** → "Deshecho:
…" y la etiqueta ya no está en sus fichas. En el SQL Editor (conteo, sin leer filas):
`select count(*) from public.personas where personalidad ? 'Prueba salida';` → 0.

### Vuelta atrás

La app de `mejoras` no la usa. Para sacarla:

```sql
drop function public.cambiar_personalidad_lote(text[], text, boolean);
delete from supabase_migrations.schema_migrations where version = '20261118193443';
```

Con la app de la v5 ya mergeada, sin la función "Etiquetar…" de la barra falla con el error genérico (lo demás del
lote sigue): volver atrás la base exige volver atrás también la app (la etiqueta `antes-de-v5`).

## Piezas comprometidas con fecha (S87)

**Migración:** `supabase/migrations/20261118193709_piezas_plan.sql`. Va **después** de la de historial (S85): usa
`private.anotar`. Crea una tabla, cuatro funciones en `private` (tres triggers y dos helpers), un trigger en `piezas` y
dos de historial. No cambia ni borra ninguna fila existente: ninguna campaña tiene piezas comprometidas hasta que alguien
las arma en el Radar.

| Qué | Antes | Después |
|---|---|---|
| `piezas_plan` | no existe (lo comprometido era `campana_creadores.extra.piezas_por_formato`, un conteo) | una fila por pieza comprometida: campaña, creador, formato (los del brief), red, fecha, `estado` (`pendiente` \| `publicada`) y `pieza_id` (la publicación que la cumple). RLS de S81 (quien ve la campaña), una política por comando `to authenticated`. `authenticated` crea (sin `estado` ni `pieza_id`), edita red, formato, fecha, orden y `pieza_id`, lee y borra; `anon`, nada. En Realtime |
| Trigger en `piezas` | — | `piezas_vincular_plan` (after insert or update of `campana_id`, `link`): una publicación con campaña cumple la pieza comprometida pendiente de esa campaña y persona (o una fundida, `private.misma_persona`), de la misma red si la tiene, con formato compatible (`private.formato_de`) y la fecha más cercana; si sale de la campaña, la suelta |
| Triggers en `piezas_plan` | — | `piezas_plan_estado` (el estado lo decide la base; una pieza nueva toma una publicación libre de su campaña), `piezas_plan_firma` (`firmar_cambio`), `piezas_plan_updated_at`, `piezas_plan_historial_alta` y `piezas_plan_historial` (S85: alta, fecha y estado) |
| Permisos | `private.clave_usuario` solo para las RPC definer | también `execute` para `authenticated` y `service_role` (el vínculo corre con el rol de quien escribe: el Radar o el importador) |

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos.

```sql
select
 (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'piezas_plan') as choque_tabla,                       -- 0
 (select count(*) from pg_proc p where p.pronamespace = 'private'::regnamespace
   and p.proname in ('formato_de', 'misma_persona', 'estado_plan', 'vincular_pieza', 'historial_piezas_plan')) as choque_funciones,  -- 0
 (select count(*) from pg_proc p where p.pronamespace = 'private'::regnamespace
   and p.proname in ('clave_usuario', 'firmar_cambio', 'cuenta_borrada', 'campanas_visibles', 'anotar')) as dependencias,  -- 5
 (select string_agg(t.tgname, ',' order by t.tgname) from pg_trigger t
   where t.tgrelid = 'public.piezas'::regclass and not t.tgisinternal) as triggers_piezas,
 (select count(*) from public.piezas) as piezas,
 (select count(*) from public.piezas where campana_id is not null) as piezas_con_campana,
 (select string_agg(distinct coalesce(tipo, '(null)'), ',') from public.piezas) as tipos;
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `choque_tabla` 0,
`choque_funciones` 0; de las dependencias estaban `clave_usuario` y `firmar_cambio` (las otras tres llegan con la v4 —
`cuenta_borrada`, `campanas_visibles` — y con S85 — `anotar` —: el día del despliegue tienen que ser **5**);
`triggers_piezas` solo `piezas_updated_at` (con S85 se suman `piezas_historial` y `piezas_historial_alta`); `piezas` 28,
`piezas_con_campana` 0, `tipos` `IG_VIDEO,TK_VIDEO` (los dos tienen familia: video). Con eso, la migración no vincula nada
al aplicarse.

### Riesgo en la ventana

**Bajo.** Crear la tabla es instantáneo; el trigger nuevo de `piezas` toma un bloqueo corto de esa tabla. Entre el
`db push` y el merge, la versión publicada (`mejoras`) sigue igual: no lee `piezas_plan`, y registrar una publicación
solo corre el trigger nuevo, que busca piezas comprometidas que todavía no existen (no encuentra nada y sigue). La app de
la v5 carga `piezas_plan` como tabla opcional: si por error se desplegara antes de la migración, abre igual, sin la
sección (la carga la deja vacía).

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118193709_piezas_plan.sql después de 20261118191946_historial.sql
npx supabase db push --linked
```

### Verificación

1. La tabla, sus permisos y Realtime:
   ```sql
   select (select relrowsecurity from pg_class where oid = 'public.piezas_plan'::regclass) rls,                 -- true
          (select count(*) from pg_policies where tablename = 'piezas_plan') politicas,                         -- 4
          has_table_privilege('anon', 'public.piezas_plan', 'SELECT') anon_lee,                                -- false
          has_column_privilege('authenticated', 'public.piezas_plan', 'estado', 'UPDATE') escribe_estado,      -- false
          (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'piezas_plan') realtime,  -- 1
          (select count(*) from pg_trigger where tgname = 'piezas_vincular_plan') vinculo;                      -- 1
   ```
2. Prueba de humo (paso 8), con una cuenta `equipo` y una campaña de prueba del Radar con un creador invitado con 1
   Reel: en la vista de la campaña, "Armar las piezas comprometidas" → "Crear 1 pieza"; pegar en Publicaciones el link
   de un reel de ese creador y guardar: la pieza pasa a **Publicada**. En el SQL Editor:
   `select estado, pieza_id is not null from public.piezas_plan order by id desc limit 1;` → `publicada`, `true`.
   Borrar la publicación (y la campaña de prueba al final): la pieza vuelve a **Pendiente**.
3. **Advisors:** sin avisos nuevos de `piezas_plan` (RLS activa, índices en las FK, funciones con `search_path` fijo).

### Vuelta atrás

La app de `mejoras` no usa nada de esto. **Se pierden las piezas comprometidas armadas después del despliegue** (las
publicaciones no se tocan). En el SQL Editor:

```sql
drop trigger piezas_vincular_plan on public.piezas;
drop table public.piezas_plan;   -- se lleva sus triggers, sus políticas y su lugar en supabase_realtime
drop function private.vincular_pieza(), private.estado_plan(), private.historial_piezas_plan(),
  private.formato_de(text), private.misma_persona(text, text);
revoke execute on function private.clave_usuario(text, text) from authenticated, service_role;
delete from supabase_migrations.schema_migrations where version = '20261118193709';
```

Con la app de la v5 ya mergeada, la vista de la campaña deja de mostrar la sección (la carga trae la tabla vacía), pero
volver atrás la base sin volver atrás la app deja errores al armar: vuelve atrás también la app (la etiqueta
`antes-de-v5`). Si se vuelve atrás S85 (su sección), corre esto antes: su `drop` de triggers `%historial%` se lleva los
dos de `piezas_plan`, pero no la función `private.historial_piezas_plan()`.

## La línea de tiempo dice de qué ficha es cada evento (S86)

**Migración:** `supabase/migrations/20261118195748_linea_de_tiempo_fichas.sql`. Va **después** de la de S85 (la
necesita). No toca datos: vuelve a crear la RPC `linea_de_tiempo` con tres columnas más al final (`persona_id`,
`campana_id`, `propuesta_id`), para que la pantalla del Historial diga "pasó a @ana de Invitado a Aceptó en «Verano»".
Cambiar lo que devuelve una función exige `drop` + `create`, así que la migración también vuelve a dar sus permisos.

| Qué | Antes (S85) | Después |
|---|---|---|
| `public.linea_de_tiempo(text, text, timestamptz, integer, boolean)` | 12 columnas | las mismas 12 + `persona_id text`, `campana_id text`, `propuesta_id bigint`. Sigue security invoker (la RLS de S85 decide), `execute` solo para `authenticated` |

### Prevuelo (solo lectura)

Antes del `db push` de la v5 (la RPC llega con S85 en el mismo push, así que todavía no existe):

```sql
select
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'linea_de_tiempo') as linea_de_tiempo,          -- 0
 (select count(*) from supabase_migrations.schema_migrations where version = '20261118195748') as ya_aplicada;  -- 0
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4): `linea_de_tiempo` 0, `equipo_asignable` 0
(llega con la v4), la publicación `supabase_realtime` existe y la última migración es `20261110140035`: como se
esperaba. Si `linea_de_tiempo` diera 1 sin que S85 figure aplicada, **detente** (alguien la creó a mano).

### Riesgo en la ventana

**Muy bajo.** Entre el `drop` y el `create` (la misma transacción de la migración) nadie puede llamar la RPC, y la
versión publicada (`mejoras`) no la usa. No bloquea tablas ni toca filas.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista después de `20261118191946_historial.sql` (S85),
`20261118193443_personalidad_lote.sql` (S83) y `20261118193709_piezas_plan.sql` (S87).

### Verificación

La migración de la revisión v5 ([linea_de_tiempo con cursor](#la-línea-de-tiempo-pagina-con-cursor-revisión-v5)) vuelve
a crear la RPC con dos argumentos más en el mismo `db push`: después del push la firma de 5 argumentos ya no existe y esta
verificación se hace con la de 7 (las columnas son las mismas).

```sql
select pg_get_function_result('public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)'::regprocedure) like
         '%persona_id text, campana_id text, propuesta_id bigint)' as columnas,                          -- true
       has_function_privilege('authenticated', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE') auth,  -- true
       has_function_privilege('anon', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE') anon,           -- false
       (select prosecdef from pg_proc where oid = 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)'::regprocedure) definer;  -- false
```

Prueba de humo (paso 8), con una cuenta `equipo`: abrir la ficha de un creador de prueba → sección **Historial**:
escribir una nota con una @mención, editarla, borrarla y "Deshacer"; en una campaña, "Historial (N)" de la cabecera
lleva a la sección y los cambios de estado dicen de qué creador son.

### Vuelta atrás

Volver a la RPC de S85 (sin las tres columnas): primero la vuelta atrás de [linea_de_tiempo con
cursor](#la-línea-de-tiempo-pagina-con-cursor-revisión-v5) (que deja la firma de 5 argumentos); después, en el SQL Editor,
`drop function public.linea_de_tiempo(text, text, timestamptz, integer, boolean);`, pegar el bloque `create or replace function public.linea_de_tiempo(...)` de
`20261118191946_historial.sql` con su `comment`, `revoke` y `grant`, y `delete from supabase_migrations.schema_migrations
where version = '20261118195748';`. La app de la v5 la necesita: si la v5 ya está mergeada, vuelve atrás también la app
(`antes-de-v5`); sin ella, la pantalla del Historial no nombra la campaña ni el creador de cada cambio (dice solo "pasó de
Invitado a Aceptó"), pero no se cae.

## Lote en la campaña y responsable por creador (S84)

**Migración:** `supabase/migrations/20261118200730_lote_en_campana.sql`. Agrega una columna, dos índices, un trigger y dos
funciones. No cambia políticas ni filas.

| Qué | Antes | Después |
|---|---|---|
| `campana_creadores.responsable` | no existe | `uuid` que acepta null, `references auth.users on delete set null`: quién del equipo sigue a ese creador en esa campaña. Sin valor por defecto: agregarla no reescribe la tabla |
| Índices | los 3 de siempre | `campana_creadores_campana_responsable_idx (campana_id, responsable)` y `campana_creadores_responsable_idx (responsable) where responsable is not null` (la FK) |
| Trigger `campana_creadores_validar_responsable` | no existe | before insert or update of `responsable`: null o alguien de `miembros` (`private.es_del_equipo`, de la v4); si no, `VR004` "esa persona no es del equipo" |
| `grant update (responsable)` a `authenticated` | (la tabla ya da UPDATE entero) | escrito para la columna; la RLS de S81 decide en qué filas |
| RPC `guardar_estado_creadores(text, jsonb, text) returns jsonb` | no existe | el estado de hasta 500 creadores (grupos de ids de una persona fundida) en un paso, atómica (`VR011` si uno no está, `VR010` si son más de 500), devuelve `[{ids, antes}]`. Security invoker, `search_path` vacío, EXECUTE solo `authenticated` |
| RPC `asignar_creadores(text, text[], uuid, boolean, uuid)` | no existe | el responsable de hasta 2.000 filas; devuelve `(persona_id, antes)` de las que cambiaron; con `p_revisar`, solo las que siguen con `p_era` (Deshacer). Security invoker, `search_path` vacío, EXECUTE solo `authenticated` |

El historial de S85 ya anota el cambio de `responsable` (su trigger lo lee con `to_jsonb`, sin depender de esta columna).
La app sube `ESQUEMA_COPIA` a 5: la copia local de antes se descarta y se arma de nuevo con la carga.

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
 (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'campana_creadores'
   and column_name = 'responsable') as columna_choque,                                                     -- 0
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
   and p.proname in ('guardar_estado_creadores', 'asignar_creadores')) as rpc_choque,                     -- 0
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private'
   and p.proname = 'es_del_equipo') as es_del_equipo,                                                      -- 1 (llega con la v4)
 (select count(*) from pg_indexes where schemaname = 'public' and indexname in
   ('campana_creadores_campana_responsable_idx', 'campana_creadores_responsable_idx')) as indices_choque,  -- 0
 (select count(*) from pg_trigger where tgname = 'campana_creadores_validar_responsable') as trigger_choque, -- 0
 (select count(*) from public.campana_creadores) as filas,
 (select pg_size_pretty(pg_total_relation_size('public.campana_creadores'))) as tamano;
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `columna_choque` 0, `rpc_choque`
0, `es_del_equipo` 0 (la trae la v4, `20261116124433_responsables`: el trigger y `asignar_creadores` la llaman, así que
esta migración va después de la v4, como toda la v5), `indices_choque` 0, `trigger_choque` 0; `campana_creadores` con 32 filas y 64 kB, triggers
`campana_creadores_firma` y `campana_creadores_updated_at`, `authenticated` con DELETE, INSERT, SELECT y UPDATE sobre la
tabla, la tabla en `supabase_realtime` y `guardar_estado_creador` presente. 5 miembros con cuenta.

### Riesgo en la ventana

**Bajo.** `alter table … add column` sin valor por defecto toma un bloqueo exclusivo de `campana_creadores` por
milisegundos (cambia el catálogo, no reescribe las 32 filas); los dos índices sobre 32 filas son instantáneos. La app de
`mejoras` pide sus columnas por nombre (no ve la nueva) y al deshacer "Quitar" no manda `responsable`: sigue igual. Lo
único que cambia para ella es que el trigger corre en cada INSERT (siempre con null: pasa sin consultar nada).

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118200730_lote_en_campana.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

```sql
select (select data_type || ' ' || is_nullable from information_schema.columns where table_schema = 'public'
         and table_name = 'campana_creadores' and column_name = 'responsable') columna,                          -- uuid YES
       (select confdeltype from pg_constraint where conrelid = 'public.campana_creadores'::regclass
         and contype = 'f' and confrelid = 'auth.users'::regclass
         and conkey = array[(select attnum from pg_attribute where attrelid = 'public.campana_creadores'::regclass
                             and attname = 'responsable')]) borrar,                                               -- n
       has_function_privilege('authenticated', 'public.guardar_estado_creadores(text, jsonb, text)', 'EXECUTE') estado_auth,   -- true
       has_function_privilege('anon', 'public.guardar_estado_creadores(text, jsonb, text)', 'EXECUTE') estado_anon,            -- false
       has_function_privilege('authenticated', 'public.asignar_creadores(text, text[], uuid, boolean, uuid)', 'EXECUTE') asig_auth, -- true
       has_function_privilege('anon', 'public.asignar_creadores(text, text[], uuid, boolean, uuid)', 'EXECUTE') asig_anon,         -- false
       (select count(*) from public.campana_creadores where responsable is not null) asignados;                  -- 0
```

Prueba de humo (paso 8), con una cuenta `equipo` en una campaña de prueba armada en el Radar: **Elegir todos** →
**Cambiar estado a…** → **Aceptó** ("N pasaron a «Aceptó»"); **⌘Z** → "Deshecho: …" y vuelven a Invitado. **Asignar a…**
→ uno mismo; la columna Responsable muestra las iniciales y **Solo los míos** deja solo a esos. **Deshacer** los deja sin
responsable. En el SQL Editor (conteo): `select count(*) from public.campana_creadores where responsable is not null;` → 0.

### Vuelta atrás

La app de `mejoras` no usa nada de esto. Para sacarlo (borra los responsables asignados):

```sql
drop function public.asignar_creadores(text, text[], uuid, boolean, uuid);
drop function public.guardar_estado_creadores(text, jsonb, text);
drop trigger campana_creadores_validar_responsable on public.campana_creadores;
drop function private.validar_responsable_creador();
drop index public.campana_creadores_responsable_idx;
drop index public.campana_creadores_campana_responsable_idx;
alter table public.campana_creadores drop column responsable;
delete from supabase_migrations.schema_migrations where version = '20261118200730';
```

Con la app de la v5 ya mergeada, sin la columna la carga falla (pide `responsable` en `campana_creadores`): volver atrás
la base exige volver atrás también la app (la etiqueta `antes-de-v5`).

## Mi día: las propuestas que esperan al cliente (S88)

**Migración:** `supabase/migrations/20261118201702_esperando_cliente.sql`. Agrega una función. No cambia tablas,
políticas ni filas.

| Qué | Antes | Después |
|---|---|---|
| RPC `esperando_cliente() returns table (propuesta_id bigint, enviada_en timestamptz, ultima_respuesta timestamptz, confirmada boolean)` | no existe | por propuesta en `enviada` que se ve: el `created_at` más viejo de sus enlaces de lista activos (sin revocar, sin vencer, con usos), la última respuesta del cliente de esos enlaces y si alguno tiene confirmación. `language sql stable`, security invoker (decide la RLS de S81), `search_path` vacío, EXECUTE solo `authenticated` |

La app además pide `despachos.fecha` en la carga (solo quien carga despachos: un admin en B). La columna existe desde
la primera migración; no hay cambio de base por eso.

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
   and p.proname = 'esperando_cliente') as rpc_choque,                                                      -- 0
 (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'enlaces_publicos'
   and column_name in ('propuesta_id','tipo','revocado_en','expira_en','usos','max_usos','created_at')) as cols_enlaces, -- 7
 (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'respuestas_cliente'
   and column_name in ('enlace_id','updated_at')) as cols_respuestas,                                       -- 2
 (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'despachos'
   and column_name = 'fecha') as despachos_fecha,                                                           -- 1
 (select count(*) from pg_indexes where schemaname = 'public' and indexname = 'enlaces_publicos_propuesta_idx') as idx, -- 1
 (select count(*) from public.propuestas where estado = 'enviada') as enviadas,
 (select count(*) from public.enlaces_publicos where tipo = 'lista') as enlaces_lista,
 (select count(*) from public.despachos where fecha is not null) as despachos_con_fecha;
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `rpc_choque` 0, `cols_enlaces` 7,
`cols_respuestas` 2, `despachos_fecha` 1, `idx` 1; 0 propuestas enviadas, 0 enlaces de lista, 0 respuestas, y **0 de 267
despachos con fecha**: hasta que el importador o alguien les ponga fecha, el grupo "Esperando a otros" de Mi día no
mostrará despachos (los ignora sin fecha). `authenticated` lee `enlaces_publicos` por columnas (11 columnas con SELECT:
la función usa solo las que tiene). La RLS de S81 sobre `propuestas`, `enlaces_publicos` y `respuestas_cliente` llega con
la v4.

### Riesgo en la ventana

**Ninguno para la app de `mejoras`:** es una función nueva que nadie llama. `create function` no toma bloqueos sobre
las tablas.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118201702_esperando_cliente.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

```sql
select has_function_privilege('authenticated', 'public.esperando_cliente()', 'EXECUTE') auth,   -- true
       has_function_privilege('anon', 'public.esperando_cliente()', 'EXECUTE') anon,            -- false
       (select prosecdef from pg_proc where oid = 'public.esperando_cliente()'::regprocedure) definer, -- false
       (select proconfig from pg_proc where oid = 'public.esperando_cliente()'::regprocedure) config;  -- {search_path=""}
```

Prueba de humo (paso 8), con una cuenta `equipo`: **Mi día** está en el menú debajo de **Home**; abre sin errores y
muestra sus grupos. En la pestaña Red del navegador, `rpc/esperando_cliente` responde 200. Con una tarea vencida de
prueba: **Hecho** → "Tarea marcada" con **Deshacer**, y **¿Qué sigue?** → **Omitir**. Un admin ve **Ver el día de** y
puede elegir a otra persona.

### Vuelta atrás

```sql
drop function public.esperando_cliente();
delete from supabase_migrations.schema_migrations where version = '20261118201702';
```

Con la app de la v5 ya mergeada, Mi día sigue abriendo sin la función: "Esperando a otros" dice "No se pudo ver qué
propuestas esperan al cliente" con **Reintentar**, y lo demás (vencido, hoy, próximos) funciona igual.

## Recordatorios (S89)

**Migración:** `supabase/migrations/20261118205022_recordatorios.sql`. Crea una tabla, un trigger de tope y sus
políticas. No toca tablas existentes ni filas.

| Qué | Antes | Después |
|---|---|---|
| `recordatorios` | no existe | un recordatorio personal sobre exactamente una ficha (`persona_id`, `campana_id` o `propuesta_id`, cada FK on delete cascade): `owner` (default `auth.uid()`, FK a `auth.users` on delete cascade), `texto` (≤ 280), `para`, `pospuesto`, `hecho_en`. Índice `(owner, hecho_en, para)` y uno parcial por ficha. Sin Realtime ni Historial |
| RLS | — | una política por comando, `to authenticated`: cada uno lee, edita y borra solo los suyos (ni un admin ve los de otro); crear exige además ver la ficha (campaña o propuesta: regla de S81, un admin todas; un creador, cualquier miembro) |
| GRANT | — | `authenticated`: SELECT y DELETE; INSERT de `persona_id, campana_id, propuesta_id, texto, para`; UPDATE de `texto, para, pospuesto, hecho_en`. `anon`: nada. `service_role`: todo |
| `private.tope_recordatorios()` | no existe | trigger `before insert or update of hecho_en`: más de 200 sin hacer por persona da `VR012` (con un candado por persona). Security invoker, `search_path` vacío, sin EXECUTE para nadie |

La app carga `recordatorios` (los propios sin hacer y los hechos de los últimos 7 días) como tabla **opcional**: si la
base todavía no la tiene, carga vacía y no falla. La copia local sube a la versión 6 (las copias 5 se descartan solas).

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname = 'recordatorios') as choque_tabla, -- 0
  (select count(*) from pg_proc where pronamespace = 'private'::regnamespace and proname = 'tope_recordatorios') as choque_fn, -- 0
  (select count(*) from pg_proc where pronamespace = 'private'::regnamespace
     and proname in ('tocar_updated_at', 'es_miembro', 'rol_actual', 'campanas_visibles', 'propuestas_visibles')) as helpers, -- 5 (3 antes de la v4)
  (select format_type(atttypid, null) from pg_attribute where attrelid = 'public.propuestas'::regclass and attname = 'id') as propuesta_id, -- bigint
  (select format_type(atttypid, null) from pg_attribute where attrelid = 'public.campanas'::regclass and attname = 'id') as campana_id,     -- text
  to_regprocedure('pg_catalog.hashtextextended(text,bigint)') is not null as hash,       -- true
  has_function_privilege('authenticated', 'pg_catalog.pg_advisory_xact_lock(bigint)', 'EXECUTE') as candado, -- true
  (select count(*) from auth.users) as cuentas;
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `choque_tabla` 0, `choque_fn` 0,
`helpers` **3** (`campanas_visibles` y `propuestas_visibles` llegan con la migración `responsables` de la v4: esta
migración va después y los necesita), `propuesta_id` bigint, `campana_id` text, `hash` true, `candado` true, Postgres
17.11, 5 cuentas, 6.504 personas, 3 campañas y 0 propuestas. Sin la v4 aplicada, la migración falla al crear la política
de INSERT (no existe `private.campanas_visibles`): se aplica en el orden de "Datos fijos".

### Riesgo en la ventana

**Ninguno para la app de `mejoras`:** es una tabla nueva que nadie usa. Las FK nuevas toman un `SHARE ROW EXCLUSIVE` breve
sobre `personas`, `campanas`, `propuestas` y `auth.users` (sin filas que revisar: la tabla nace vacía); bloquea escrituras
en esas tablas por milisegundos.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118205022_recordatorios.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

```sql
select (select relrowsecurity from pg_class where oid = 'public.recordatorios'::regclass) rls,             -- true
       (select count(*) from pg_policies where tablename = 'recordatorios') politicas,                     -- 4
       has_table_privilege('anon', 'public.recordatorios', 'SELECT') anon,                                 -- false
       has_column_privilege('authenticated', 'public.recordatorios', 'owner', 'UPDATE') cambia_dueno,      -- false
       has_column_privilege('authenticated', 'public.recordatorios', 'pospuesto', 'UPDATE') pospone,       -- true
       (select count(*) from pg_trigger where tgrelid = 'public.recordatorios'::regclass and not tgisinternal) triggers; -- 2
```

Prueba de humo (paso 8), con una cuenta `equipo`: en la ficha de un creador, **Recordarme** → **Mañana a las 9:00**;
sale "Recordatorio creado: mañana 9:00" con **Deshacer** y la línea "Recordatorio: mañana 9:00 · Posponer · Hecho" en la
ficha. En **Mi día**, grupo **Recordatorios**. **Posponer** → **1 hora**: aparece el chip "1 pospuesto". **Hecho** →
**Deshacer**. Con otra cuenta (y con un admin), la misma ficha no muestra ese recordatorio. Al final, **Hecho** para
dejarlo cerrado.

### Vuelta atrás

```sql
drop table public.recordatorios;              -- se lleva sus políticas, índices y triggers
drop function private.tope_recordatorios();
delete from supabase_migrations.schema_migrations where version = '20261118205022';
```

Con la app de la v5 ya mergeada, el Radar sigue abriendo sin la tabla (la carga la toma como opcional y queda vacía);
**Recordarme** falla al guardar con "No se guardó el recordatorio" en la barra. Se pierden los recordatorios creados.

## Favoritos (S91)

**Migración:** `supabase/migrations/20261119033326_favoritos.sql`. Crea una tabla, un trigger de tope, sus políticas, la
función de limpieza y su job de pg_cron. No toca tablas existentes ni filas.

| Qué | Antes | Después |
|---|---|---|
| `favoritos` | no existe | la estrella de cada persona: `owner` (default `auth.uid()`, FK a `auth.users` on delete cascade), `tipo` (`persona` \| `campana` \| `propuesta`), `ref` (el id de la ficha como texto, 1 a 200 caracteres; **sin FK**: son tres tablas), `orden`, `created_at`. Clave primaria `(owner, tipo, ref)`. Sin Realtime ni Historial |
| RLS | — | una política por comando, `to authenticated`, como `filtros_guardados`: cada uno lee, marca, ordena y quita solo los suyos (ni un admin ve los de otro) |
| GRANT | — | `authenticated`: SELECT y DELETE; INSERT de `tipo, ref, orden`; UPDATE de `orden`. `anon`: nada. `service_role`: todo |
| `private.tope_favoritos()` | no existe | trigger `before insert`: más de 50 por persona da `VR013` (con un candado por persona; `VR012` ya es el de recordatorios). Security invoker, `search_path` vacío, sin EXECUTE para nadie |
| `private.limpiar_favoritos()` | no existe | borra los favoritos de fichas que ya no existen (y una `ref` de propuesta que no es un número); devuelve cuántos. Sin EXECUTE para nadie |
| pg_cron `limpiar-favoritos` | no existe | `30 4 * * 0` (domingos 04:30 UTC): `select private.limpiar_favoritos()` |

La app carga `favoritos` (los propios) como tabla **opcional**: si la base todavía no la tiene, carga vacía y no falla.
La copia local sube a la versión 7 (las copias 6 se descartan solas). Los **recientes** no tocan la base: son del
aparato (`localStorage`, clave `radar_recientes`, con el uid de quien entró).

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname = 'favoritos') as choque_tabla, -- 0
  (select count(*) from pg_proc where pronamespace = 'private'::regnamespace
     and proname in ('tope_favoritos', 'limpiar_favoritos')) as choque_fn,                                          -- 0
  (select count(*) from pg_proc where pronamespace = 'private'::regnamespace and proname = 'es_miembro') as helper,  -- 1
  (select count(*) from pg_extension where extname = 'pg_cron') as pg_cron,                                          -- 1
  (select count(*) from cron.job where jobname = 'limpiar-favoritos') as choque_job,                                 -- 0
  (select string_agg(jobname || ' ' || schedule, ', ') from cron.job) as jobs;
```

Lo que se vio el **2026-11-19** (producción con `main`, antes de la v4 y de `mejoras`; última migración
`20261110140035`): `choque_tabla` 0, `choque_fn` 0, `helper` 1, `pg_cron` 1, `choque_job` 0 y un solo job
(`limpiar-errores-cliente 30 3 * * *`; `limpiar-historial` de S85 llega con la v5, los domingos 04:15). La migración
solo necesita `private.es_miembro()`, que ya está: no depende de la v4 más allá del orden de "Datos fijos".

### Riesgo en la ventana

**Ninguno para la app de `mejoras`:** es una tabla nueva que nadie usa. La FK nueva toma un `SHARE ROW EXCLUSIVE` breve
sobre `auth.users` (la tabla nace vacía: no hay filas que revisar). El job corre recién el domingo siguiente y, sin
favoritos, no borra nada.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261119033326_favoritos.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

```sql
select (select relrowsecurity from pg_class where oid = 'public.favoritos'::regclass) rls,              -- true
       (select count(*) from pg_policies where tablename = 'favoritos') politicas,                      -- 4
       has_table_privilege('anon', 'public.favoritos', 'SELECT') anon,                                  -- false
       has_column_privilege('authenticated', 'public.favoritos', 'ref', 'UPDATE') cambia_ref,          -- false
       has_column_privilege('authenticated', 'public.favoritos', 'orden', 'UPDATE') ordena,            -- true
       (select count(*) from pg_trigger where tgrelid = 'public.favoritos'::regclass and not tgisinternal) triggers, -- 1
       (select schedule from cron.job where jobname = 'limpiar-favoritos') job,                         -- 30 4 * * 0
       private.limpiar_favoritos() limpiados;                                                           -- 0
```

Prueba de humo (paso 8), con una cuenta `equipo`: en la cabecera de una campaña, **Favorito** (la estrella queda
amarilla); sale "Agregado a favoritos: …" con **Deshacer** y la campaña aparece en la barra, en **Favoritos**, bajo la
navegación. **Ctrl K** con el campo vacío: **Favoritos** primero. En la ficha de un creador, la tecla **S** lo agrega.
Quitar la campaña con la estrella y **Deshacer**: vuelve a su lugar. Con otra cuenta, la barra no muestra esos
favoritos. Al final, quitar los dos.

### Vuelta atrás

```sql
select cron.unschedule('limpiar-favoritos');
drop table public.favoritos;                   -- se lleva sus políticas y su trigger
drop function private.tope_favoritos();
drop function private.limpiar_favoritos();
delete from supabase_migrations.schema_migrations where version = '20261119033326';
```

Con la app de la v5 ya mergeada, el Radar sigue abriendo sin la tabla (la carga la toma como opcional y queda vacía); la
estrella falla al guardar con "No se guardó el favorito" en la barra y vuelve atrás. Se pierden los favoritos marcados.

## La línea de tiempo pagina con cursor (revisión v5)

**Migración:** `supabase/migrations/20261119073646_linea_de_tiempo_cursor.sql`. Va **al final** (después de la de S86, que
reemplaza). No toca datos: vuelve a crear la RPC `linea_de_tiempo` con dos argumentos más, para que **Ver más** del
Historial no se salte eventos. Un lote (S83, S84) escribe muchas filas de `historial` con la misma hora (`now()` de una
transacción) y, paginando solo por la hora (`creado < p_antes`), la segunda página se saltaba las que no cupieron en la
primera.

| Qué | Antes (S86) | Después |
|---|---|---|
| `public.linea_de_tiempo` | `(text, text, timestamptz, integer, boolean)` | `(text, text, timestamptz, integer, boolean, text, bigint)`: además `p_antes_clase` (`cambio` \| `nota`) y `p_antes_id`, el último evento de la página. Sigue lo que va después en el orden de la RPC (`creado desc, clase, id desc`); sin `p_antes_id`, igual que antes. Mismas 15 columnas. La firma de 5 argumentos se borra (dejar las dos haría ambigua la llamada de PostgREST). Security invoker, `search_path` vacío, EXECUTE solo `authenticated` |

### Prevuelo (solo lectura)

Lo mismo que el de [S86](#la-línea-de-tiempo-dice-de-qué-ficha-es-cada-evento-s86): antes del `db push` de la v5 la RPC no
existe en producción.

```sql
select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = 'linea_de_tiempo') as linea_de_tiempo,                 -- 0
       (select count(*) from supabase_migrations.schema_migrations where version = '20261119073646') as ya_aplicada;  -- 0
```

Lo que se vio el **2026-11-19** (producción con `main`, antes de la v4 y de `mejoras`): `linea_de_tiempo` 0, 27
migraciones con la última `20261110140035`, `pg_cron` instalado con un solo job (`limpiar-errores-cliente`).

### Riesgo en la ventana

**Ninguno.** La RPC llega con S85 y S86 en el mismo `db push`: ninguna versión publicada la llama todavía. No bloquea
tablas ni toca filas.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = 'linea_de_tiempo') as firmas,                                   -- 1
       has_function_privilege('authenticated', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE') auth,  -- true
       has_function_privilege('anon', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE') anon,           -- false
       (select prosecdef from pg_proc where oid = 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)'::regprocedure) definer;  -- false
```

Prueba de humo (paso 8, punto 5): en una campaña de prueba con un lote de más de 50 creadores (o con "Mostrar cambios
del sistema" en una ficha con mucho historial), **Ver más** trae lo que faltaba sin repetir ni saltarse eventos. En Red,
el segundo pedido a `rpc/linea_de_tiempo` lleva `p_antes_clase` y `p_antes_id`.

### Vuelta atrás

Volver a la RPC de S86 (paginada solo por la hora): en el SQL Editor, `drop function public.linea_de_tiempo(text, text,
timestamptz, integer, boolean, text, bigint);`, pegar el bloque `create function public.linea_de_tiempo(...)` de
`20261118195748_linea_de_tiempo_fichas.sql` con su `comment`, `revoke` y `grant`, y `delete from
supabase_migrations.schema_migrations where version = '20261119073646';`. La app de la v5 manda los dos argumentos
nuevos: si la v5 ya está mergeada, vuelve atrás también la app (`antes-de-v5`); si no, el Historial no carga.

## Captura automática: la base, apagada (S98)

**Migración:** `supabase/migrations/20261119122547_captura_base.sql`. Va **al final** (después de la de cursor). Deja
todo lo de la base para la captura con Apify (`docs/captura-automatica.md`) **construido y apagado**: nada llama a Apify
(la función `captura` llega con S99) y, sin activar nada, ningún job hace nada. No cambia ni borra ninguna fila
existente.

| Qué | Antes | Después |
|---|---|---|
| Extensión `pg_net` | disponible (0.20.4), sin instalar | instalada (`create extension if not exists pg_net`). Supabase le da `net.http_post` a sus roles con su event trigger `issue_pg_net_access`; el esquema `net` no está en la Data API (`[api] schemas` es `public` y `graphql_public`) |
| `captura_config` | no existe | fila única, creada **apagada** (`encendida` false; topes US$20 mes, 6 campaña, 2 corrida). Leen los miembros; edita solo un admin (con "Exigir código", con aal2), por columna; `ultimo_aviso`, `version` y firmas los pone la base |
| `capturas`, `capturas_reparto`, `historias_capturadas`, `perfiles_metricas` | no existen | vacías. `authenticated` solo lee (por campaña con `campanas_visibles()`; las corridas sin campaña y los perfiles, todo miembro); escribe solo `service_role`. `capturas` en Realtime |
| Storage | bucket `fotos` | además `historias`: privado, 2 MB, jpeg/webp/png; una política de lectura (quien ve la campaña del primer segmento de la ruta) |
| Funciones | — | `private.disparar_captura(text)` (security definer, sin EXECUTE para nadie), `private.gasto_mes(date)`, `private.gasto_campana(text)`, `private.cambio_captura_config()` (trigger), `public.estado_captura()` y `public.gasto_campana(text)` (invoker, solo `authenticated` y `service_role`) |
| pg_cron | — | seis jobs: `captura-historias` (`0 23 * * *`), `captura-posts-semanal` (`0 10 * * 1`), `captura-posts-cierre` (`0 11 * * *`), `captura-perfiles` (`0 12 * * 1`), `captura-reconciliar` (`30 12 * * *`) y `captura-limpiar` (`0 4 * * 0`), todos `select private.disparar_captura('<tipo>')` |
| Vault | sin secretos de la captura | igual: **ningún secreto en la migración**. Se crean a mano el día de activar (`docs/captura-automatica.md` §11, paso 7) |

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
 (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname in ('captura_config', 'capturas', 'capturas_reparto',
     'historias_capturadas', 'perfiles_metricas')) as choque_tablas,                                        -- 0
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.proname in ('disparar_captura', 'gasto_mes', 'gasto_campana',
     'estado_captura', 'cambio_captura_config')) as choque_funciones,                                        -- 0
 (select count(*) from storage.buckets where id = 'historias') as choque_bucket,                            -- 0
 (select count(*) from pg_policies where schemaname = 'storage' and policyname like 'historias:%') as choque_politica,  -- 0
 (select string_agg(name || ' ' || coalesce(installed_version, '-'), ', ' order by name) from pg_available_extensions
   where name in ('pg_net', 'pg_cron', 'supabase_vault')) as extensiones,
 (select count(*) from cron.job where jobname like 'captura-%') as jobs_captura,                            -- 0
 (select count(*) from vault.secrets where name like 'captura_%') as secretos_captura;                     -- 0
```

Lo que se vio el **2026-11-19** (producción con `main`, antes de la v4 y de `mejoras`): `choque_tablas` 0,
`choque_funciones` 0, `choque_bucket` 0, `choque_politica` 0, `extensiones` `pg_cron 1.6.4, pg_net -, supabase_vault
0.3.1` (pg_net disponible en 0.20.4 y **sin instalar**: la migración la crea), `jobs_captura` 0, `secretos_captura` 0;
27 migraciones, la última `20261110140035`, y un solo job (`limpiar-errores-cliente`). Event triggers de Supabase
presentes, entre ellos `issue_pg_net_access`.

### Riesgo en la ventana

**Bajo.** `create extension pg_net` arranca su worker en segundo plano (lo hace Supabase; no bloquea tablas). Crear las
tablas, el bucket y los jobs es instantáneo y no toca filas existentes. La versión publicada (`mejoras`) no lee nada de
esto. Los jobs quedan programados desde ese momento, pero con `captura_config.encendida = false` y sin secretos en Vault
**no llaman a nada**: el único que pasa la primera revisión es `captura-limpiar` (domingos 04:00 UTC), que igual se
detiene porque Vault no tiene `captura_url` y, con la captura apagada, ni siquiera deja aviso.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select (select count(*) from pg_class where relnamespace = 'public'::regnamespace
          and relname in ('captura_config', 'capturas', 'capturas_reparto', 'historias_capturadas', 'perfiles_metricas')
          and relrowsecurity) tablas_con_rls,                                                                       -- 5
       (select encendida from public.captura_config) encendida,                                                    -- false
       (select count(*) from public.captura_config) filas_config,                                                  -- 1
       (select count(*) from pg_extension where extname = 'pg_net') pg_net,                                        -- 1
       (select count(*) from cron.job where jobname like 'captura-%' and command like 'select private.disparar_captura(%') jobs,  -- 6
       (select public::text || ' ' || file_size_limit from storage.buckets where id = 'historias') bucket,          -- false 2097152
       (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'capturas') realtime,  -- 1
       has_function_privilege('authenticated', 'private.disparar_captura(text)', 'EXECUTE') auth_dispara,          -- false
       has_function_privilege('anon', 'public.estado_captura()', 'EXECUTE') anon_estado,                           -- false
       has_function_privilege('authenticated', 'public.estado_captura()', 'EXECUTE') auth_estado;                  -- true
```

Que nada salió: `select count(*) from net.http_request_queue;` → `0` y, después del primer domingo, `select count(*) from
net._http_response;` → `0` (ningún job llamó a nada). **Advisors:** sin avisos nuevos de estas tablas (RLS activa,
índices en las FK, funciones con `search_path` fijo); `private.disparar_captura` es security definer en `private`, que
no se expone en la Data API.

Prueba de humo: no hay (no hay pantalla hasta S102). El Radar abre y se usa igual.

**`pg_net` y lo que reciben `anon` y `authenticated` (revisión final, 2026-11-19).** Al crear la extensión, el event
trigger de Supabase `issue_pg_net_access` (función `extensions.grant_pg_net_access`, de `supabase_admin`) le da
`USAGE` del esquema `net` a `anon`, `authenticated`, `service_role`, `postgres` y `supabase_functions_admin`; el
`GRANT EXECUTE` explícito de `net.http_get`/`net.http_post` solo lo hace con las versiones viejas (hasta 0.11; la que
se instala es la 0.20.4). Se evaluó si eso abre algo y **no abre nada**, por tres razones: (1) PostgREST solo expone
`public` y `graphql_public` (`supabase/config.toml` y Settings → API), así que nadie puede llamar a `net.*` por la
Data API; (2) ninguna función de `public` que `anon` o `authenticated` pueden ejecutar arma SQL dinámico con lo que
recibe (las nueve de `anon` son las de las páginas públicas, con el token validado; las demás de la v5 son security
invoker), y (3) el único que llama a `net.http_post` es `private.disparar_captura`, sin EXECUTE para nadie. Por eso
**no hay migración que lo revoque**: además, esos privilegios los otorga `supabase_admin` y un `revoke` hecho por
`postgres` (el rol de las migraciones) no los quita (PostgreSQL solo revoca lo que otorgó el mismo rol: quedaría un
aviso "no privileges could be revoked" y nada más). La regla que queda: **nunca agregar `net` a los Exposed schemas**.
Si algún día hiciera falta quitarlo, es con soporte de Supabase (`supabase_admin`). Verificación: el punto 4 del paso 5.

### Vuelta atrás

La app no usa nada de esto (ni la de `mejoras` ni, hasta S99–S102, la de la v5). Para sacarla, en el SQL Editor:

```sql
select cron.unschedule(j) from unnest(array['captura-historias', 'captura-posts-semanal', 'captura-posts-cierre',
  'captura-perfiles', 'captura-reconciliar', 'captura-limpiar']) j;
drop policy "historias: quien ve la campaña" on storage.objects;
alter publication supabase_realtime drop table public.capturas;
drop function public.estado_captura(), public.gasto_campana(text), private.gasto_campana(text), private.gasto_mes(date),
  private.disparar_captura(text);
drop table public.perfiles_metricas, public.historias_capturadas, public.capturas_reparto, public.capturas,
  public.captura_config;
drop function private.cambio_captura_config();
delete from supabase_migrations.schema_migrations where version = '20261119122547';
```

El bucket `historias` se borra desde Supabase → **Storage** → `historias` → **Delete bucket** (vacío mientras la captura
no se haya activado; Storage no deja borrarlo por SQL). `pg_net` se puede quedar (no hace nada sin pedidos); si se quiere sacar, `drop extension pg_net;`, solo si nada más la
usa. Si la captura ya se activó, antes apágala (`docs/captura-automatica.md` §11, paso 11) y borra los dos secretos de
Vault de la captura.

## Pulido de la base (revisión v5)

**Migración:** `supabase/migrations/20261119123748_pulido_base_v5.sql`. Va **al final** (después de la de S98). Arregla
lo que la revisión integral de S83–S91 dejó dudoso. No cambia ni borra filas existentes; reemplaza funciones (todas con
su misma firma), cambia una política de `notas`, crea un índice y tres funciones. pgTAP:
`supabase/tests/database/30_pulido_base_v5.test.sql` (más `24_lote_en_campana` y `25_esperando_cliente`, ajustados al
contrato nuevo).

| Qué | Antes | Después |
|---|---|---|
| `guardar_estado_creadores` (S84) | Deshacer "Cambiar estado a…" escribía el estado que se **veía**: un creador sin estado guardado (Invitado porque no había publicado) quedaba con `extra.estado = 'invitado'` y un import posterior con `activado = true` ya no lo pasaba a Publicó | devuelve además `previos` por grupo (`{persona_id: estado guardado o null}`) y un grupo de Deshacer con `previos` deja cada fila como estaba: **sin** estado guardado si así estaba. Sin `previos`, igual que antes |
| `quitar_agregados(text, text[])` | — (Deshacer "Agregar a campaña…" usaba `quitar_creador` y borraba aunque ya tuvieran estado, responsable, formulario o plan) | nueva, security invoker, EXECUTE solo `authenticated`: quita solo las filas que siguen como se crearon y devuelve `(persona_id, motivo)`: `null` (salió), `publicaciones`, `plan`, `formulario`, `responsable`, `estado`, `cambios` (`updated_at > created_at`), `sin_permiso` o `no_esta`. Hasta 2000 ids (VR010) |
| `esperando_cliente` (S88) | la última respuesta y la confirmación, solo de enlaces de lista activos: si el cliente respondió en uno que después se revocó o venció, Mi día decía "sin respuesta" | de cualquier enlace de lista de la propuesta. `enviada_en` sigue siendo el enlace activo más viejo |
| Política `notas: quien ve la ficha (leer)` (S85) | una nota borrada (`borrada_en`) se leía por REST igual que las demás | una borrada la leen solo su autor y un admin (los que pueden devolverla). Las demás, igual |
| Índice `personas_clave_usuario_idx` y `private.familia(text)` | los triggers de `piezas_plan` (`private.estado_plan`, `private.vincular_pieza`) llamaban `private.misma_persona` por cada publicación de la campaña | buscan una vez las filas que se funden con la persona (`private.familia`, con el índice de `private.clave_usuario(usuario, id)`). En base-local, 30 mil personas y una campaña con 600 publicaciones: crear 600 piezas comprometidas pasó de **9,4 s a 0,2 s**; la CTE `gente` de `reporte_publico`, de 55 ms a 5 ms |
| `reporte_publico` | las piezas comprometidas de cada creador salían de `piezas_por_formato` (la invitación), mientras el reporte interno usa `piezas_plan` | a una invitación del Radar (con `piezas_por_formato`) que tiene piezas comprometidas, sus piezas por formato salen de `piezas_plan` (de cualquiera de sus filas fundidas). Misma firma, mismos permisos (anon), mismas llaves del JSON. Una fila del export (sin `piezas_por_formato`) queda igual: ahí `piezas` es lo publicado |
| `quitar_creador` y `quitar_de_campana(text, text[])` | quitar a un creador dejaba sus `piezas_plan` huérfanas (seguían en Mi día) | `quitar_creador` se las lleva (las de todos sus ids en esa campaña, solo si la RLS dejó borrar su fila); `quitar_de_campana` (nueva, invoker, solo `authenticated`) hace lo mismo y devuelve `{filas, plan}`: Deshacer vuelve a crear las dos (las piezas, con id nuevo) |

### Prevuelo (solo lectura)

```sql
select
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where (n.nspname, p.proname) in (('public','quitar_agregados'), ('public','quitar_de_campana'), ('private','familia'))) as choque_funciones,  -- 0
 (select count(*) from pg_class where relname = 'personas_clave_usuario_idx') as choque_indice,             -- 0
 (select provolatile from pg_proc where oid = to_regprocedure('private.clave_usuario(text, text)')) as volatilidad,  -- i
 (select count(*) from public.personas) as personas,
 pg_size_pretty(pg_total_relation_size('public.personas')) as tam_personas,
 (select count(*) from supabase_migrations.schema_migrations where version = '20261119123748') as ya_aplicada;      -- 0
```

Lo que se vio el **2026-11-19** (producción con `main`, antes de la v4 y de `mejoras`): `choque_funciones` 0,
`choque_indice` 0, `private.clave_usuario` existe e inmutable (`i`, de S63, ya en `main`), `reporte_publico` existe,
`quitar_creador` todavía no (llega con `mejoras`), **6.504** personas (2,6 MB; el índice se arma en menos de un
segundo) y ninguna clave de fusión repetida; `ya_aplicada` 0.

### Riesgo en la ventana

**Bajo.** `create index` (sin `concurrently`: `db push` corre en transacción) toma un lock que frena las escrituras en
`personas` mientras se arma: menos de un segundo con 6.504 filas. Las funciones se reemplazan en el acto. Con
`mejoras` publicada: `quitar_creador` igual quita y devuelve sus filas (no hay `piezas_plan` que llevarse antes de la
v5), `reporte_publico` da lo mismo (sin `piezas_plan`), y `mejoras` no lee `notas` ni llama a lo demás.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select (select count(*) from pg_indexes where indexname = 'personas_clave_usuario_idx') indice,                     -- 1
       has_function_privilege('authenticated', 'public.quitar_agregados(text, text[])', 'EXECUTE') auth_agregados,     -- true
       has_function_privilege('anon', 'public.quitar_agregados(text, text[])', 'EXECUTE') anon_agregados,             -- false
       has_function_privilege('authenticated', 'public.quitar_de_campana(text, text[])', 'EXECUTE') auth_quitar,      -- true
       has_function_privilege('anon', 'public.quitar_de_campana(text, text[])', 'EXECUTE') anon_quitar,              -- false
       has_function_privilege('anon', 'public.reporte_publico(text)', 'EXECUTE') anon_reporte,                       -- true
       has_function_privilege('anon', 'private.familia(text)', 'EXECUTE') anon_familia,                              -- false
       (select count(*) from pg_policies where tablename = 'notas' and cmd = 'SELECT'
          and qual like '%borrada_en IS NULL%') politica_notas,                                                        -- 1
       (select prosecdef from pg_proc where oid = 'public.quitar_de_campana(text, text[])'::regprocedure) definer;      -- false
```

Prueba de humo (paso 8, punto 10), en una campaña de prueba del Radar y en **B**:

1. Un creador nuevo sin estado (Invitado): **Cambiar estado a… → Aceptó** en lote y **Deshacer**. En la base,
   `extra` de esa fila **no** tiene `estado` (como antes del lote).
2. Desde Creadores, **Agregar a campaña…** con tres de prueba; a uno ponle responsable; **Deshacer**: el aviso dice
   "Deshecho: … Queda 1 en la campaña con responsable." y los otros dos ya no están.
3. A un creador con piezas comprometidas, **Quitar de la campaña**: sus piezas salen de la sección y de Mi día;
   **Deshacer**: vuelven con él.
4. Con la cuenta `equipo`, una nota en una ficha de creador y bórrala; en otra ventana con el admin se ve (y la puede
   devolver); con otra cuenta `equipo`, al abrir la ficha, ya no aparece.

### Vuelta atrás

Volver a las funciones de antes, en el SQL Editor, en este orden: pegar `public.guardar_estado_creadores` de
`20261118200730_lote_en_campana.sql`, `public.esperando_cliente` de `20261118201702_esperando_cliente.sql`,
`private.estado_plan` y `private.vincular_pieza` de `20261118193709_piezas_plan.sql`, y `public.quitar_creador` y
`public.reporte_publico` de `20261117130347_no_acepto_y_quitar.sql` (cada bloque `create or replace function …` con su
`comment`; los permisos se conservan). Después:

```sql
drop function public.quitar_de_campana(text, text[]), public.quitar_agregados(text, text[]), private.familia(text);
drop index public.personas_clave_usuario_idx;
drop policy "notas: quien ve la ficha (leer)" on public.notas;
-- y pegar la política "notas: quien ve la ficha (leer)" de 20261118191946_historial.sql
delete from supabase_migrations.schema_migrations where version = '20261119123748';
```

La app de la v5 llama a `quitar_de_campana` (Quitar de la campaña) y a `quitar_agregados` (Deshacer de Agregar a
campaña…): si la v5 ya está mergeada, vuelve atrás también la app (`antes-de-v5`); si no, esas dos acciones fallan con
el aviso de guardado.

## La función `captura`, apagada (S99)

**Sin migración.** S99 suma la Edge Function `supabase/functions/captura/` (el motor de la captura con Apify,
`docs/captura-automatica.md` §5) y, en el frontend, **Actualizar cifras** en Publicaciones de una campaña. Se despliega
en el paso 6 **sin secretos**: sin `APIFY_TOKEN` todo responde "no configurado" (a `estado`, `{"configurado": false}`),
nada llama a Apify y el Radar se ve como antes (sin botón ni origen de las cifras). Encenderla es el runbook de
activación (`docs/captura-automatica.md` §11), después de S100–S102.

| Qué | Antes | Después |
|---|---|---|
| Edge Functions | `admin-usuarios` | además `captura` (`verify_jwt = false`: la llaman pg_cron con `x-radar-cron` y Apify con `x-radar-webhook`, sin JWT; valida cada llamada ella misma) |
| Secretos de Edge Functions | los de `admin-usuarios` | **iguales**: `APIFY_TOKEN`, `CAPTURA_CRON_SECRET` y `CAPTURA_WEBHOOK_SECRET` se cargan recién al activar (§11, pasos 6–7) |
| Lo que lee y escribe | — | con la clave secreta y después de validar: `captura_config`, `capturas`, `capturas_reparto` (S98), `piezas` (cifras, `er`, `emv`, `fecha` si estaba vacía y `extra.captura` / `extra.texto`), `campanas`, `cuentas`, `personas`, `config_equipo`, las RPC `estado_captura` y `gasto_campana`. Si una campaña es visible lo pregunta **con la sesión de quien llama** (su RLS) |
| Frontend | — | `datos/captura.js` pregunta `estado` al abrir una campaña (10 min de caché); `piezas` se lee con `updated_at` |

### Prevuelo (solo lectura)

```sql
select table_name, column_name from information_schema.columns
where table_schema = 'public' and ((table_name = 'campanas' and column_name in ('archivada_en', 'tipo', 'desde', 'hasta'))
  or (table_name = 'piezas' and column_name in ('updated_at', 'extra', 'link'))
  or (table_name = 'config_equipo' and column_name in ('exigir_codigo_admins', 'bench', 'cfg', 'formulas')));
select has_table_privilege('service_role', 'public.piezas', 'UPDATE') sr_piezas,
       has_table_privilege('service_role', 'public.campanas', 'SELECT') sr_campanas,
       has_table_privilege('service_role', 'public.config_equipo', 'SELECT') sr_config;
```

Lo que se vio el **2026-11-19** (producción con `main`): están todas las columnas menos
`config_equipo.exigir_codigo_admins`, que llega con la v4 (S76): sin ella, `probar` exige el código siempre (nunca abre
por un error). `service_role` lee y escribe `piezas`, `campanas` y `config_equipo` (true, true, true). 27 migraciones, la
última `20261110140035`; sin tablas de la captura (llegan con S98).

### Riesgo en la ventana

**Ninguno para el equipo.** Desplegar una función nueva no toca la base ni las otras funciones. Sin secretos, la única
acción que hace algo es `estado` (responde `{"configurado": false}`) y `programada` con `limpiar`, que exige
`CAPTURA_CRON_SECRET` (no está: 401). El job `captura-limpiar` de S98 no llama a nada sin Vault.

### Verificación

1. `npx supabase functions list --project-ref <ref>` → `captura` en `ACTIVE`, con `verify_jwt` en false.
2. Sin sesión: `curl -s -X POST https://<ref>.supabase.co/functions/v1/captura -H 'Content-Type: application/json' -d
   '{"accion":"estado"}'` → `401` y `{"ok":false,"motivo":"no_autorizado"}`.
3. En el Radar (B), una campaña con publicaciones: en Red, `functions/v1/captura` → 200 `{"configurado":false}`; no
   aparece **Actualizar cifras**; la Consola sin errores.
4. Supabase → Edge Functions → `captura` → **Logs**: solo pedidos de `estado` (ninguno a Apify).

### Vuelta atrás

`npx supabase functions delete captura --project-ref <ref>`. El Radar de la v5 la da por "no configurada" (el pedido a
`estado` falla en silencio) y queda igual que sin ella. No hay nada que deshacer en la base.

## Las historias de Instagram, apagadas (S100)

**Sin migración** (la cuenta sigue en 13, la última `20261119125815_cruzar_publicaciones.sql`). S100 suma a la función
`captura` las historias de Instagram (`docs/captura-automatica.md` §5.4): la programada diaria `historias`, su webhook y
la limpieza de imágenes viejas; y, en el Radar (B), la sección **Historias capturadas** de la campaña y "Publicada ·
capturada automáticamente" en las piezas comprometidas. Se despliega con la misma función del paso 6, **apagada**: sin
`APIFY_TOKEN` el job `captura-historias` (S98) no llama a nada y la sección no existe.

| Qué | Antes (S99) | Después |
|---|---|---|
| `programada` `historias` | `{ok: false, motivo: 'no_disponible'}` | encendida: los creadores en Aceptó o Publicó de las campañas activas (con Instagram, sin repetir), una corrida diaria (`motivo = 'diaria'`, prioridad 1) con el actor de `captura_config.actor_historias` y el costo repartido por campaña en `capturas_reparto` |
| Webhook de una corrida de historias | — | guarda solo las que coinciden con una campaña: una fila de `historias_capturadas`, su imagen en el bucket `historias` (`<campana>/<persona>/<historia>.jpg`, de a 5, 100 s como mucho) y una `piezas` tipo `story` con `extra.captura.historia = true` (el trigger de S87 la vincula a la Story comprometida). Las demás, solo conteos en `capturas.detalle` |
| `programada` `limpiar` | borra `capturas` de más de 400 días | además borra **por la API de Storage** las imágenes de campañas terminadas hace más de `dias_imagen` (180) y deja `imagen = null`; responde `{ok, borradas, imagenes}` |
| Lo que lee y escribe (además de S99) | — | con la clave secreta: `campana_creadores` (campaña, persona, `activado`, `extra->>estado`), `cuentas` de Instagram, `campanas` (`cliente`, `desde`, `extra->keywords/cuentas_marca/dominios`), `historias_capturadas`, `piezas` (insert de la historia) y Storage `historias` (subir y borrar) |
| Frontend | — | `datos/historias-capturadas.js` lee `historias_capturadas` de la campaña (la RLS de S98) y pide URLs firmadas de 1 h, **solo** si `estado` dice configurada y encendida |

### Prevuelo (solo lectura)

```sql
select
  (select count(*) from storage.buckets where id = 'historias') as bucket_historias,                          -- 0 (llega con S98)
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname = 'historias_capturadas') as tabla, -- 0 (S98)
  (select count(*) from public.piezas where lower(coalesce(tipo, '')) ~ '(story|stories|historia)') as piezas_story,
  (select count(*) from public.piezas where link like 'https://www.instagram.com/stories/%') as piezas_link_stories,
  (select count(*) from public.cuentas where red = 'INSTA' and usuario_norm !~ '^[a-z0-9._]{1,30}$') as insta_usuario_raro,
  (select count(*) from public.campanas where id !~ '^[A-Za-z0-9_-]{1,100}$') as campanas_id_raro,
  (select count(*) from public.personas where id !~ '^[A-Za-z0-9_.:-]{1,100}$' or id like '%..%') as personas_id_sin_ruta;
```

Lo que se vio el **2026-11-19** (producción con `main`): sin bucket ni tabla de historias (llegan con S98); **0** piezas
de tipo historia y **0** links `/stories/` (las piezas que cree la captura no chocan con el único `(persona_id, link)`);
**0** usuarios de Instagram que no sirvan para pedirlos; **0** ids de campaña raros. Los ids de **todas** las personas
llevan `:` (y 806 también `.`): por eso la ruta de la imagen acepta `[A-Za-z0-9_.:-]` sin `..` (con la regla de antes,
ninguna historia habría guardado su imagen). 27 migraciones, la última `20261110140035`.

### Riesgo en la ventana

**Ninguno para el equipo.** No cambia la base. Apagada, la función solo responde `estado` (`{"configurado": false}`) y
el Radar no lee `historias_capturadas` ni Storage. Encendida (después, con el runbook de activación) la sección aparece
solo en campañas con alguna historia guardada.

### Verificación

1. La del paso 8, punto 11: sin la sección **Historias capturadas** y sin pedidos a `historias_capturadas`.
2. En el SQL Editor (solo lectura): `select count(*) from public.historias_capturadas;` → 0, y
   `select count(*) from storage.objects where bucket_id = 'historias';` → 0.
3. Supabase → Edge Functions → `captura` → **Logs**: sin `historias` (el job no llama a nada sin Vault ni la captura
   encendida).

### Vuelta atrás

La de [La función `captura`, apagada](#la-función-captura-apagada-s99): `npx supabase functions delete captura`. Si ya se
había encendido y hay que sacar lo guardado: en Ajustes, apagar las historias; las imágenes se borran por la API de
Storage (Supabase → Storage → `historias`, o esperar a `captura-limpiar`), y después
`delete from public.historias_capturadas;` y `delete from public.piezas where extra -> 'captura' ->> 'historia' = 'true';`
(la pieza comprometida que cumplían vuelve sola a pendiente: trigger de S87).

## Avisos: la bandeja (S92)

**Migración:** `supabase/migrations/20261119125253_avisos.sql`. Va **al final** (después del pulido de la base): usa
`responsables` y `private.es_del_equipo` (S81, v4), `campana_creadores.responsable` (S84) y `notas` (S85). Crea una
tabla, sus políticas, siete funciones en `private`, diez triggers sobre siete tablas existentes (y uno sobre la nueva) y un
job de pg_cron. No cambia
ni borra filas existentes. pgTAP: `supabase/tests/database/31_avisos.test.sql`.

| Qué | Antes | Después |
|---|---|---|
| `avisos` | no existe | lo que le toca a cada persona: `para` (FK a `auth.users`, on delete cascade), `tipo` (`cliente_respondio` \| `cliente_confirmo` \| `creador_respondio` \| `asignacion` \| `mencion`), `de` (quién lo provocó; null = el cliente o el creador; on delete set null), la ficha (`persona_id`, `campana_id`, `propuesta_id`) y `nota_id` (on delete cascade), `detalle` (`{n, acepta?, aceptan?, que?, paso_id?}`, 512 bytes o menos, **nunca** lo que escribió el cliente o el creador), `leido_en`, `archivado_en`, `creado` |
| Índices | — | `(para, leido_en, creado desc)`; único parcial `avisos_agrupados_key (para, tipo, propuesta_id, campana_id) nulls not distinct` sobre los sin leer de `cliente_respondio`, `creador_respondio` y `asignacion` de creadores (agrupa); uno por cada FK y `leido_en` para la limpieza |
| RLS | — | una política por comando, `to authenticated`: cada uno lee, marca y borra **los suyos** (`para = auth.uid()` y `es_miembro()`); ni un admin ve los de otro. **Sin política ni GRANT de INSERT**: solo los triggers escriben |
| GRANT | — | `authenticated`: SELECT y DELETE; UPDATE de `leido_en` y `archivado_en`. `anon`: nada. `service_role`: SELECT y DELETE |
| Triggers (security definer en `private`, `search_path` vacío, sin EXECUTE para nadie) | — | `respuestas_cliente` insert o cambio de `decision` → `cliente_respondio` (agrupado por propuesta); `confirmaciones_cliente` insert → `cliente_confirmo`; `respuestas_formulario` insert → `creador_respondio` (al responsable del creador en la campaña, si no a los de la campaña; agrupado por campaña); `responsables` insert, `campana_creadores.responsable` y `campana_pasos.responsable` → `asignacion` (los creadores, agrupados); `notas` insert o menciones nuevas → `mencion`. Destinatarios: los responsables y quien creó la campaña o propuesta, **menos quien hizo la acción**; sin sesión no hay asignaciones ni menciones |
| `private.marcar_aviso()` | no existe | trigger `before update of leido_en, archivado_en`: la hora la pone la base, archivar deja leído y volver a "sin leer" no choca con un agrupado nuevo (queda leído). Security invoker |
| `private.limpiar_avisos()` | no existe | borra los leídos de más de 90 días; los sin leer no se borran. Sin EXECUTE para nadie |
| pg_cron `limpiar-avisos` | no existe | `45 4 * * 0` (domingos 04:45 UTC): `select private.limpiar_avisos()` |
| Realtime | — | `avisos` entra a `supabase_realtime` (la RLS de SELECT deja pasar solo los propios; un DELETE trae solo el id) |

La app carga los avisos **sin leer** de quien entra como tabla **opcional** (sin la tabla, la campana queda en cero y no
falla); los leídos los pide la bandeja al abrirse, de a 50. Los avisos no van a la copia local (no sube
`ESQUEMA_COPIA`). Los avisos solo existen desde que se aplica la migración: no se recupera nada de antes.

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname = 'avisos') as choque_tabla, -- 0
  (select count(*) from pg_proc where pronamespace = 'private'::regnamespace
     and proname in ('marcar_aviso', 'a_cargo', 'avisar', 'avisos_publico', 'avisos_asignacion', 'avisos_mencion',
                     'limpiar_avisos')) as choque_fn,                                                                -- 0
  (select count(*) from pg_proc where pronamespace = 'private'::regnamespace and proname = 'es_miembro') as es_miembro, -- 1
  (select count(*) from pg_proc where pronamespace = 'private'::regnamespace and proname = 'es_del_equipo') as es_del_equipo, -- 1 (con la v4)
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname in ('responsables', 'notas')) as previas, -- 2 (v4 y S85)
  (select count(*) from pg_extension where extname = 'pg_cron') as pg_cron,                                          -- 1
  (select count(*) from cron.job where jobname = 'limpiar-avisos') as choque_job,                                    -- 0
  (select count(*) from pg_publication where pubname = 'supabase_realtime') as publicacion,                          -- 1
  current_setting('server_version') as version;                                                                      -- 15 o más (nulls not distinct)
```

Lo que se vio el **2026-11-19** (producción con `main`, antes de la v4 y de `mejoras`; 27 migraciones, la última
`20261110140035`): `choque_tabla` 0, `choque_fn` 0, `es_miembro` 1, `pg_cron` 1, `choque_job` 0, `publicacion` 1,
Postgres 17.11, y las cinco tablas de origen (`respuestas_cliente`, `confirmaciones_cliente`, `respuestas_formulario`,
`campana_pasos`, `campana_creadores`) ya están. `es_del_equipo` y `responsables` (v4) y `notas` (S85) todavía no: llegan
antes en el orden de "Datos fijos", así que en la ventana tienen que dar 1 y 2.

### Riesgo en la ventana

**Bajo.** Los triggers nuevos corren en el mismo `insert` o `update` que ya hacía la app de `mejoras` (responder la
lista, el formulario, asignar, cambiar el responsable de un paso): agregan un insert en `avisos` y, en un grupo, un
`update` de una fila por destinatario. Si algo fallara ahí, fallaría la acción original: por eso el pgTAP prueba cada
trigger con las RPC públicas reales (`responder_lista`, `confirmar_lista`, `enviar_formulario`). Agregar triggers a
`responsables`, `campana_creadores`, `campana_pasos`, `notas`, `respuestas_cliente`, `confirmaciones_cliente` y
`respuestas_formulario` toma un `SHARE ROW EXCLUSIVE` breve sobre cada una; las FK nuevas, uno sobre `auth.users`,
`personas`, `campanas`, `propuestas` y `notas` (la tabla nace vacía). La app de `mejoras` no lee `avisos`.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261119125253_avisos.sql (la última de la v5)
npx supabase db push --linked
```

### Verificación

```sql
select (select relrowsecurity from pg_class where oid = 'public.avisos'::regclass) rls,                    -- true
       (select count(*) from pg_policies where tablename = 'avisos') politicas,                            -- 3
       has_table_privilege('anon', 'public.avisos', 'SELECT') anon,                                         -- false
       has_table_privilege('authenticated', 'public.avisos', 'INSERT') inserta,                             -- false
       has_column_privilege('authenticated', 'public.avisos', 'leido_en', 'UPDATE') marca,                  -- true
       (select count(*) from pg_trigger t join pg_proc p on p.oid = t.tgfoid
         where p.proname in ('avisos_publico', 'avisos_asignacion', 'avisos_mencion', 'marcar_aviso')) triggers, -- 11
       (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'avisos') vivo, -- 1
       (select schedule from cron.job where jobname = 'limpiar-avisos') job,                                -- 45 4 * * 0
       private.limpiar_avisos() limpiados;                                                                  -- 0
```

Prueba de humo (paso 8), con la cuenta admin y la `equipo`, cada una en su ventana: el admin crea una campaña de prueba
y asigna a `equipo` como responsable → en la ventana de `equipo`, sin recargar, el número de la **campana** (junto a
Buscar… y Deshacer) sube y sale "Te asignaron a «…»". La campana abre **Avisos**: "… te asignó la campaña «…»" en **Sin
leer**; al tocarlo abre la campaña y la campana baja. `equipo` escribe una nota en esa campaña con **@** del admin → en
la ventana del admin la campana sube y aparece "… te mencionó en «…»" con **Ver**, que abre la nota. **G** luego **B**
abre la bandeja; **Archivar** y **Deshacer**; **Marcar todo como leído** y **Deshacer**. Ninguno recibe aviso por lo que
hizo él mismo. Al final, borrar la campaña (sus avisos se van con ella).

### Vuelta atrás

```sql
select cron.unschedule('limpiar-avisos');
drop trigger respuestas_cliente_avisos on public.respuestas_cliente;
drop trigger respuestas_cliente_avisos_cambio on public.respuestas_cliente;
drop trigger confirmaciones_cliente_avisos on public.confirmaciones_cliente;
drop trigger respuestas_formulario_avisos on public.respuestas_formulario;
drop trigger responsables_avisos on public.responsables;
drop trigger campana_creadores_avisos on public.campana_creadores;
drop trigger campana_pasos_avisos_alta on public.campana_pasos;
drop trigger campana_pasos_avisos on public.campana_pasos;
drop trigger notas_avisos_alta on public.notas;
drop trigger notas_avisos on public.notas;
drop table public.avisos;                      -- se lleva sus políticas, su trigger y su lugar en supabase_realtime
drop function private.avisos_publico(), private.avisos_asignacion(), private.avisos_mencion(), private.marcar_aviso(),
  private.avisar(uuid[], text, jsonb, text, text, bigint, bigint, integer), private.a_cargo(text, bigint),
  private.limpiar_avisos();
delete from supabase_migrations.schema_migrations where version = '20261119125253';
```

Con la app de la v5 ya mergeada, el Radar sigue abriendo sin la tabla (la carga la toma como opcional): la campana queda
sin número y la bandeja dice "No se pudieron leer tus avisos leídos". Se pierden los avisos que había.

## Cruce con el export al importar (S94)

**Migración:** `supabase/migrations/20261119125815_cruzar_publicaciones.sql`. Va **al final** (después de la de avisos;
usa `private.familia`, del pulido de la base). Crea una función pública y dos helpers en `private`. No crea tablas ni políticas, no
cambia columnas y no toca filas al aplicarse. pgTAP: `supabase/tests/database/32_cruzar_publicaciones.test.sql`.

| Qué | Antes | Después |
|---|---|---|
| `public.cruzar_publicaciones(text default null)` | no existe | **security invoker**, `search_path` vacío, EXECUTE solo `authenticated` y `service_role` (un `authenticated` que no es miembro: 42501). Asigna su campaña a las publicaciones **sin campaña** que calzan con una sola (creador de la familia en Aceptó/Publicó, fecha entre `desde` y `hasta` + `cfg.dias_gracia_post`, y un hashtag que es keyword o una mención de `extra.cuentas_marca`); escribe `piezas.extra.chequeo` en las piezas de campaña (solo si cambió) y devuelve el resumen por campaña. La llaman el importador (al final de cada carga) y el botón **Revisar publicaciones** |
| `private.etiqueta(text)`, `private.chequeo_pieza(jsonb, jsonb, text[])` | no existen | immutable, invoker, `search_path` vacío; EXECUTE `authenticated` y `service_role` (la función pública corre con el rol de quien llama) |
| `config_equipo.cfg` | — | dos llaves opcionales que escribe un admin desde Ajustes: `dias_gracia_post` (por defecto 1) y `divulgacion` (por defecto ad, publicidad, publi, colaboracion, colab, patrocinado, sponsored). Sin columnas nuevas |

Lo que cambia con los datos (no al aplicar): la **primera carga** del importador con la v5 guarda `extra.texto` en
cada publicación (hashtags, menciones y si el caption declara la publicidad) y corre el cruce. Las 28 publicaciones de
hoy no tienen campaña y ninguna campaña tiene cuentas de la marca ni keywords que calcen todavía: el cruce no asigna
nada hasta que el equipo complete el brief (las keywords son las de siempre). El importador sigue guardando el caption
en `extra` como hasta hoy (lo muestra la ficha); `texto` no lo copia.

### Prevuelo (solo lectura)

```sql
select
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where (n.nspname, p.proname) in (('public','cruzar_publicaciones'), ('private','chequeo_pieza'), ('private','etiqueta'))) as choque_funciones, -- 0
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proname in ('es_miembro', 'familia')) as helpers,   -- 2 con el pulido aplicado
 (select count(*) from public.piezas where campana_id is null) as piezas_sin_campana,
 (select count(*) from public.piezas where extra ? 'texto' or extra ? 'chequeo') as con_texto_o_chequeo,             -- 0
 (select count(*) from public.campanas where extra ? 'cuentas_marca') as con_cuentas_marca,                         -- 0
 (select count(*) from public.config_equipo where cfg ? 'dias_gracia_post' or cfg ? 'divulgacion') as cfg_llaves,   -- 0
 (select count(*) from supabase_migrations.schema_migrations where version = '20261119125815') as ya_aplicada;     -- 0
```

Lo que se vio el **2026-11-19** (producción con `main`, antes de la v4 y de `mejoras`; 27 migraciones, la última
`20261110140035`): `choque_funciones` 0; `es_miembro` 1 y `familia` 0 (llega con el pulido de la base, antes que esta);
28 publicaciones, las 28 sin campaña; ninguna con `texto` ni `chequeo`; 3 campañas, ninguna con cuentas de la marca;
`cfg` sin las dos llaves.

### Riesgo en la ventana

**Ninguno para la app de `mejoras`:** son funciones nuevas que nadie llama. **No corras el importador** entre esta
migración y el merge: con la app vieja, la carga no llama al cruce (el importador de `mejoras` no lo conoce), así que
tampoco pasa nada; solo que el cruce espera a la próxima carga.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261119125815_cruzar_publicaciones.sql al final
npx supabase db push --linked
```

### Verificación

```sql
select (select prosecdef from pg_proc where oid = 'public.cruzar_publicaciones(text)'::regprocedure) definer,      -- false
       has_function_privilege('anon', 'public.cruzar_publicaciones(text)', 'EXECUTE') anon,                       -- false
       has_function_privilege('authenticated', 'public.cruzar_publicaciones(text)', 'EXECUTE') equipo,            -- true
       has_function_privilege('service_role', 'public.cruzar_publicaciones(text)', 'EXECUTE') importador,         -- true
       private.etiqueta(' #Colaboración ') etiqueta;                                                             -- colaboracion
```

**No** la llames desde el SQL Editor en producción: escribe (asigna campañas y revisa piezas). La prueba es la del
paso 8.

Prueba de humo (paso 8), con una cuenta `equipo`, en una campaña de prueba armada en el Radar: **Editar campaña** →
**Cuentas de la marca** `@marca_prueba` → **Guardar cambios** (la cabecera lo muestra). Bajo las cifras sale "Cifras
…" con la fecha. **Revisar publicaciones** → "Revisadas: no hay publicaciones nuevas de esta campaña." (o lo que
asignó, con **Deshacer**). Como admin, **Ajustes y fórmulas** trae **Días de gracia para publicar** (1) y **Cómo se
declara la publicidad**. La ficha de un creador dice "Seguidores y ER al … (export)". La próxima carga del importador
imprime la línea "Cruce con las campañas: …" y en **Eficiencia → Cargas hechas** la corrida guarda `detalle.cruce`.

### Vuelta atrás

```sql
drop function public.cruzar_publicaciones(text);
drop function private.chequeo_pieza(jsonb, jsonb, text[]);
drop function private.etiqueta(text);
delete from supabase_migrations.schema_migrations where version = '20261119125815';
```

Con la app de la v5 ya mergeada, sin la función: **Revisar publicaciones** falla con el aviso de guardado y no cambia
nada; el importador avisa `cruce: no se pudo cruzar (PGRST202)` y la carga igual queda bien. Lo que el cruce ya dejó
(publicaciones asignadas, `extra.chequeo`) queda en la base: es lo mismo que el equipo haría a mano, y los chips siguen
saliendo del texto guardado. Una asignación se suelta con **Deshacer** en su momento o, después, en el SQL Editor:
`update public.piezas set campana_id = null where id = <id>;` (la pieza comprometida vuelve sola a pendiente).

## Captura: perfiles y seguidores (S101)

**Migración:** `supabase/migrations/20261119131822_captura_perfiles.sql`. Va **al final** (después de la de S94). Solo
dos funciones nuevas; ni tablas, ni columnas, ni políticas, y no toca filas al aplicarse. pgTAP:
`supabase/tests/database/34_captura_perfiles.test.sql`. Con ella llegan, sin migración, la programada `perfiles` de la
función `captura` (apagada sin `APIFY_TOKEN`), el importador que no pisa los seguidores de Apify con un export más viejo
y, en la ficha de B, de dónde y de cuándo son los seguidores (`docs/captura-automatica.md` §5.4 y §9).

| Qué | Antes | Después |
|---|---|---|
| `private.recalcular_seg_persona(text)` | — | `personas.seg` = la suma de las `cuentas.seg` de esa persona y su `tramo` con los cortes de `tramoDe` (10.000 Micro, 100.000 Macro, 1.000.000 Celebrity). Sin cuentas o ya al día, no escribe (no sube la versión). Security invoker, `search_path` vacío, EXECUTE solo `service_role` |
| `public.recalcular_seg_personas(text[])` | — | lo mismo para varias, por la API; devuelve cuántas cambiaron. **Solo `service_role`** (la función `captura`): ni `anon` ni `authenticated` |
| `cuentas.extra` | — | `seg_fuente` (`apify` \| `export`) y `seg_fecha` (AAAA-MM-DD): los pone la función al leer un perfil y el importador cuando un export más nuevo reemplaza una lectura de Apify. Sin migración (es `extra`) |

### Prevuelo (solo lectura)

```sql
select
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where (n.nspname, p.proname) in (('private','recalcular_seg_persona'), ('public','recalcular_seg_personas'))) choque_funciones,  -- 0
 has_table_privilege('service_role', 'public.personas', 'UPDATE') sr_update_personas,                       -- true
 has_table_privilege('service_role', 'public.cuentas', 'SELECT, UPDATE') sr_cuentas,                         -- true
 has_schema_privilege('service_role', 'private', 'USAGE') sr_usage_private,                                  -- true
 (select count(*) from public.cuentas where extra ? 'seg_fuente' or extra ? 'seg_fecha') cuentas_con_marca,  -- 0
 (select count(*) from public.personas p where exists (select 1 from public.cuentas c where c.persona_id = p.id)
   and p.seg <> (select sum(c.seg) from public.cuentas c where c.persona_id = p.id)) seg_distinto_de_la_suma,
 (select count(*) from public.personas where tramo is distinct from case when seg >= 1000000 then 'Celebrity'
   when seg >= 100000 then 'Macro' when seg >= 10000 then 'Micro' else 'Nano' end) tramo_distinto,
 (select count(*) from public.cuentas where red = 'INSTA') ig,
 (select count(*) from public.cuentas where red = 'TIK_TOK') tt;
```

Lo que se vio el **2026-11-19** (producción con `main`, antes de la v4 y de `mejoras`): `choque_funciones` 0,
`sr_update_personas` true, `sr_cuentas` true, `sr_usage_private` true, `cuentas_con_marca` 0, **`seg_distinto_de_la_suma`
0 y `tramo_distinto` 0** (hoy `personas.seg` ya es la suma de sus cuentas y su tramo el de `tramoDe`: recalcular no
cambia nada de lo que hay), 6.504 personas, 4.451 cuentas de Instagram y 2.097 de TikTok (una con un usuario que los
actores no aceptan: no se pide). La rotación de la base, si un admin la enciende, son unas 343 + 162 cuentas por semana
(≈ US$1,70 a la semana con los precios de referencia, dentro del tope de US$2 por corrida); `perfiles_metricas` no
existe todavía (llega con S98).

### Riesgo en la ventana

**Ninguno.** Crear dos funciones no toca tablas ni filas. Nadie las llama hasta que la captura se active (las llama solo
la función `captura`, después de escribir un perfil). La versión publicada (`mejoras`) no las conoce. El importador de
la v5 lee `cuentas.extra`, que hoy no tiene `seg_fuente`: se comporta igual que antes.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select has_function_privilege('service_role', 'public.recalcular_seg_personas(text[])', 'EXECUTE') sr,           -- true
       has_function_privilege('authenticated', 'public.recalcular_seg_personas(text[])', 'EXECUTE') auth,       -- false
       has_function_privilege('anon', 'public.recalcular_seg_personas(text[])', 'EXECUTE') anon,                -- false
       has_function_privilege('authenticated', 'private.recalcular_seg_persona(text)', 'EXECUTE') auth_helper,  -- false
       (select prosecdef from pg_proc where oid = 'public.recalcular_seg_personas(text[])'::regprocedure) definer;  -- false
```

**Advisors:** sin avisos nuevos (security invoker y `search_path` fijo). Prueba de humo: la del paso 8, punto 11 (la
ficha de un creador no muestra la línea de seguidores con la captura apagada). El primer import después de la ventana
dice lo mismo que antes (sin la línea "Seguidores: …", porque ninguna cuenta tiene todavía una lectura de Apify).

### Vuelta atrás

```sql
drop function public.recalcular_seg_personas(text[]), private.recalcular_seg_persona(text);
delete from supabase_migrations.schema_migrations where version = '20261119131822';
```

Si la captura de perfiles ya se activó, antes apaga **Perfiles** en Ajustes → Captura automática (o la captura entera,
`docs/captura-automatica.md` §11, paso 11): sin la RPC, el webhook de una corrida de perfiles escribe las lecturas y las
cuentas pero falla al recalcular las personas (responde 500 y Apify lo reintenta). Las marcas `seg_fuente` / `seg_fecha`
que hayan quedado en `cuentas.extra` no molestan (el importador de la v5 las respeta; el de antes las pisa).

## Captura: Ajustes, topes y costo (S102)

**Migración:** `supabase/migrations/20261119135808_tope_captura_campana.sql`. Va **al final** (después de la de S101).
Una función de trigger y un trigger sobre `campanas`; ni tablas, ni columnas, ni políticas, y no toca filas al
aplicarse. pgTAP: `supabase/tests/database/35_tope_captura_campana.test.sql`. Con ella llegan, sin migración, la
sección **Ajustes → Captura automática** (solo admin, en B: estado, **Probar conexión**, interruptores, topes, gasto del
mes y últimas corridas), "Captura: US$… de US$… este mes" y **Tope propio para esta campaña** en la vista de una
campaña, y la función `captura` que respeta ese tope (`topes.js`, `topeDeCampana`). Todo con la captura apagada: sin
`APIFY_TOKEN` la sección dice "No configurada" y nada más.

| Qué | Antes | Después |
|---|---|---|
| `campanas.extra.tope_captura_usd` | — | el tope del mes propio de esa campaña (US$, 0 a 100; null o sin la llave = el general de `captura_config`). Lo escribe el Radar con `editarCampana` (sin migración: es `extra`) |
| `private.tope_captura_campana()` + trigger `campanas_tope_captura` (before insert or update of `extra`) | — | desde la API (`authenticated`), poner, cambiar o quitar esa llave es solo de un admin (`private.rol_actual()`: con "Exigir código", con su código) → si no, `42501`; para todos, si está, un número entre 0 y 100 → si no, `23514`. Security invoker, `search_path` vacío, sin EXECUTE para nadie |
| Importador (`importador/tablas.js`) | el `extra` de una campaña importada se reemplazaba por el del JSON | `extraDelEquipo: ['tope_captura_usd']`: el de la base con el del JSON encima y el tope como estaba |

### Prevuelo (solo lectura)

```sql
select (select count(*) from public.campanas where extra ? 'tope_captura_usd') con_tope,                     -- 0
       (select count(*) from pg_trigger where tgname = 'campanas_tope_captura') trigger_ya,                   -- 0
       (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'private' and p.proname in ('tope_captura_campana', 'rol_actual')) funciones,     -- 1 (rol_actual)
       (select count(*) from pg_trigger t where t.tgrelid = 'public.campanas'::regclass and not t.tgisinternal) triggers;
```

Lo que se vio el **2026-11-19** (producción con `main`, antes de la v4 y de `mejoras`): `con_tope` 0, `trigger_ya` 0,
`funciones` 1 (`private.rol_actual` existe; `tope_captura_campana` no), 3 triggers en `campanas` y 3 campañas. Ninguna
fila tiene la llave: el trigger no frena ninguna edición de hoy.

### Riesgo en la ventana

**Ninguno.** El trigger solo mira `extra.tope_captura_usd`, que ninguna campaña tiene y que la versión publicada
(`mejoras`) no escribe: sus ediciones de campañas (brief, cerrar, archivar) pasan igual. El importador de `mejoras` no
pasa por la regla de quién (corre como `service_role`).

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select (select tgenabled from pg_trigger where tgname = 'campanas_tope_captura') activo,                       -- O
       (select prosecdef from pg_proc where oid = 'private.tope_captura_campana()'::regprocedure) definer,     -- false
       has_function_privilege('authenticated', 'private.tope_captura_campana()', 'EXECUTE') auth;              -- false
```

**Advisors:** sin avisos nuevos. **Prueba de humo** (paso 8, punto 11): con la captura apagada, Ajustes → **Captura
automática** dice "No configurada: falta el token de Apify" y en la campaña no aparece la línea de captura. El día que
se active (`docs/captura-automatica.md` §11, pasos 9 y 10): en una campaña de prueba, **Tope propio para esta
campaña** en US$3 → la línea dice "Captura: US$0 de US$3 este mes" y **Deshacer** la deja con el general; una cuenta
`equipo` no ve la línea.

### Vuelta atrás

```sql
drop trigger campanas_tope_captura on public.campanas;
drop function private.tope_captura_campana();
delete from supabase_migrations.schema_migrations where version = '20261119135808';
```

Los topes propios que un admin haya puesto quedan en `campanas.extra` y la función los sigue respetando; sin el trigger,
un `equipo` podría cambiarlos por la API. Para quitarlos todos: `update public.campanas set extra = extra -
'tope_captura_usd' where extra ? 'tope_captura_usd';`.

## Aprobación de contenido: el flujo del equipo (S96)

**Migración:** `supabase/migrations/20261119135844_aprobacion_piezas.sql`. Va **al final** (después de la de S102) y
necesita la de S87 (`piezas_plan`) y la del pulido v5 (`private.familia`). pgTAP:
`supabase/tests/database/35_aprobacion_piezas.test.sql` (y `22_piezas_plan` ajustado: el estado sigue sin escribirse a
mano, ahora porque el trigger lo rechaza).

| Qué | Antes | Después |
|---|---|---|
| `piezas_plan.estado` | `pendiente` \| `publicada` | suma `por_revisar`, `cambios`, `aprobada` (el check se reemplaza) |
| `piezas_plan` columnas | — | `borrador_link` (http/https ≤ 500), `revisado_por` (FK a `auth.users`, set null, con índice), `revisado_en`, `estado_previo`, `extra jsonb not null default '{}'` |
| Privilegios de `piezas_plan` | `authenticated` sin UPDATE de `estado` | UPDATE de `borrador_link` y `estado`, INSERT de `borrador_link`. El estado solo cambia con la marca de las RPC: un UPDATE directo da VR014 |
| `private.estado_plan()` | vínculo y estado | además guarda `estado_previo`, marca `extra.sin_aprobar` si la campaña tiene `extra.aprobacion` y no estaba aprobada, vuelve a `estado_previo` al desvincular, y exige la marca para el resto |
| `private.transicion_pieza(text, text)` | — | las cinco transiciones válidas. Immutable, `search_path` vacío, EXECUTE `authenticated` y `service_role` |
| `public.cambiar_estado_pieza(bigint, text, text, boolean)`, `public.volver_estado_pieza(bigint, text, text, bigint)` | — | security invoker, `search_path` vacío, EXECUTE solo `authenticated`; devuelven `jsonb` con columnas explícitas |
| `public.pieza_comentarios` | — | tabla nueva con RLS (leer, agregar y borrar; sin editar), índices en `(pieza_plan_id, creado)`, `campana_id` y `autor`, en `supabase_realtime` |
| `private.historial_piezas_plan()` | estado y fecha | igual, con `sin_aprobar` al publicarse sin aprobar; nuevo `private.historial_pieza_comentario()` (definer, como los de S85) |

### Prevuelo (solo lectura)

```sql
select (select count(*) from supabase_migrations.schema_migrations) migraciones,
 (select max(version) from supabase_migrations.schema_migrations) ultima,
 to_regclass('public.piezas_plan') is not null hay_piezas_plan,                     -- false hoy; true después de S87
 to_regclass('public.pieza_comentarios') is not null choque_tabla,                  -- false
 exists (select 1 from pg_proc where proname in ('cambiar_estado_pieza', 'volver_estado_pieza')) choque_rpc,  -- false
 exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'private' and p.proname = 'transicion_pieza') choque_helper,                       -- false
 (select count(*) from public.campanas where extra ? 'aprobacion') campanas_con_aprobacion,                    -- 0
 exists (select 1 from pg_publication where pubname = 'supabase_realtime') hay_publicacion;                    -- true
```

Lo que se vio el **2026-11-19** (producción con `main`): 27 migraciones, la última `20261110140035`; `piezas_plan` no
existe todavía (llega con S87 en esta misma ventana), ni `pieza_comentarios`, ni las RPC, ni el helper; ninguna campaña
con `extra.aprobacion`; la publicación existe.

### Riesgo en la ventana

**Bajo.** `piezas_plan` es nueva en esta misma ventana (S87) y la versión publicada (`mejoras`) no la usa: cambiar su
check, sumar columnas con valor por defecto y reemplazar su trigger no toca nada de lo que el Radar de hoy lee o
escribe. Ninguna campaña tiene `extra.aprobacion` hasta que alguien la marca (S95), así que el vínculo se comporta
igual que en S87.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select
 (select pg_get_constraintdef(oid) from pg_constraint where conname = 'piezas_plan_estado_valido') check_estado,  -- con por_revisar, cambios, aprobada
 has_function_privilege('authenticated', 'public.cambiar_estado_pieza(bigint, text, text, boolean)', 'EXECUTE') auth_cambiar,  -- true
 has_function_privilege('anon', 'public.cambiar_estado_pieza(bigint, text, text, boolean)', 'EXECUTE') anon_cambiar,           -- false
 (select prosecdef from pg_proc where oid = 'public.cambiar_estado_pieza(bigint, text, text, boolean)'::regprocedure) definer,  -- false
 (select relrowsecurity from pg_class where oid = 'public.pieza_comentarios'::regclass) rls,                                   -- true
 (select count(*) from pg_policies where schemaname = 'public' and tablename = 'pieza_comentarios') politicas,                 -- 3
 has_table_privilege('anon', 'public.pieza_comentarios', 'SELECT') anon_lee,                                                  -- false
 exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'pieza_comentarios') realtime;  -- true
```

**Advisors:** sin avisos nuevos (RLS en la tabla nueva, funciones con `search_path` fijo; los definer son solo los de
historial, en `private`). **Prueba de humo** (paso 8): en una campaña de prueba con **Requiere aprobación** (S95), arma
las piezas, abre el chip de una, pega un link de borrador, **Enviar a revisión**, **Pedir cambios** sin comentario (no
deja) y con comentario, **Deshacer**, y **Aprobar**; en **Mi día**, la pieza por revisar sale en **Para revisar**.
Archiva la campaña de prueba.

### Vuelta atrás

```sql
drop trigger pieza_comentarios_historial on public.pieza_comentarios;
drop table public.pieza_comentarios;
drop function public.cambiar_estado_pieza(bigint, text, text, boolean), public.volver_estado_pieza(bigint, text, text, bigint),
  private.pieza_aprobacion_json(bigint, bigint), private.transicion_pieza(text, text),
  private.antes_pieza_comentario(), private.historial_pieza_comentario();
-- las piezas en un estado de aprobación vuelven a pendiente antes de achicar el check
alter table public.piezas_plan disable trigger piezas_plan_estado;
update public.piezas_plan set estado = 'pendiente' where estado in ('por_revisar', 'cambios', 'aprobada');
alter table public.piezas_plan enable trigger piezas_plan_estado;
alter table public.piezas_plan drop constraint piezas_plan_estado_valido,
  drop constraint piezas_plan_estado_previo_valido, drop constraint piezas_plan_borrador_valido,
  drop constraint piezas_plan_extra_objeto;
alter table public.piezas_plan add constraint piezas_plan_estado_valido check (estado in ('pendiente', 'publicada'));
alter table public.piezas_plan drop column borrador_link, drop column revisado_por, drop column revisado_en,
  drop column estado_previo, drop column extra;
revoke update (estado) on public.piezas_plan from authenticated;
delete from supabase_migrations.schema_migrations where version = '20261119135844';
```

Después, vuelve a crear `private.estado_plan()` y `private.historial_piezas_plan()` con el cuerpo de
`20261119123748_pulido_base_v5.sql` y `20261118193709_piezas_plan.sql` (los de S96 nombran columnas que ya no existen).
Se pierden los comentarios y el estado de aprobación (el historial los sigue contando). La app de la v5 sin esta
migración no carga `piezas_plan` (pide columnas que no están): vuelve atrás también el frontend (`antes-de-v5`).

## Aprobación de contenido: el enlace del cliente (S97)

**Migración:** `supabase/migrations/20261119152808_revision_publica.sql`. Va **después** de la de S96
(`aprobacion_piezas`: usa `pieza_comentarios`, la marca `radar.estado_pieza` y los estados nuevos de `piezas_plan`), de
la de S92 (`avisos`: reemplaza su check, su índice agrupado, `private.avisar` y `private.marcar_aviso`) y de las de la v4
(S77: `respuestas_desde`/`respuestas_en_minuto` y `private.usar_enlace`; S81: `crear_enlace_publico` con
`private.ve_campana`). pgTAP: `supabase/tests/database/36_revision_publica.test.sql` (y `19_privilegios_por_defecto`,
que ahora cuenta 9 RPC de `anon`).

| Qué | Antes | Después |
|---|---|---|
| `enlaces_publicos` checks | `tipo` en lista, formulario, reporte | suma `revision` (recurso: una campaña, como el reporte); `enlaces_publicos_tipo_valido` y `enlaces_publicos_recurso` se reemplazan |
| `public.crear_enlace_publico(...)` | lista, formulario, reporte | también `revision` (misma firma, mismos permisos, pide ver la campaña; 14 días por defecto) |
| `public.revision_publica(text)` | — | security definer, `search_path` vacío, EXECUTE solo `anon` y `authenticated`. Devuelve la campaña (nombre, cliente) y sus piezas por revisar, con cambios pedidos o aprobadas, con los comentarios no internos. Archivada: `{disponible: false}` |
| `public.revisar_pieza(text, bigint, text, text)` | — | igual de permisos. Aprueba o pide cambios (comentario obligatorio, hasta 1.000) una pieza por revisar de la campaña del enlace; 60 por minuto |
| `avisos.tipo` | 5 tipos | suma `cliente_reviso` (agrupado por campaña: `avisos_agrupados_key` se vuelve a crear con el tipo nuevo) |
| `private.avisar`, `private.marcar_aviso` | S92 | el mismo cuerpo, con `cliente_reviso` entre los agrupados (y `aprobadas`/`con_cambios` que suman) |
| `private.avisos_revision()` + trigger `piezas_plan_avisos_revision` | — | definer en `private`, `search_path` vacío, sin EXECUTE para nadie: avisa solo si el cambio lo hizo el cliente |

### Prevuelo (solo lectura)

```sql
select (select count(*) from supabase_migrations.schema_migrations) migraciones,
 (select max(version) from supabase_migrations.schema_migrations) ultima,
 (select array_agg(conname order by conname) from pg_constraint
   where conrelid = 'public.enlaces_publicos'::regclass and contype = 'c') checks_enlaces,  -- incluye tipo_valido y recurso
 (select json_object_agg(tipo, n) from (select tipo, count(*) n from public.enlaces_publicos group by tipo) x) por_tipo,
 to_regclass('public.avisos') is not null hay_avisos,                                -- false hoy; true después de S92
 exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname in ('revision_publica', 'revisar_pieza')) choque_rpc;  -- false
```

Lo que se vio el **2026-11-19** (producción con `main`): los checks `enlaces_publicos_recurso`,
`enlaces_publicos_tipo_valido`, `enlaces_publicos_usos` y `enlaces_publicos_vigencia` existen con esos nombres; los
enlaces que hay son todos de tipos que el check nuevo sigue aceptando (`reporte`); `avisos`, `piezas_plan` y
`pieza_comentarios` no existen todavía (llegan con S92, S87 y S96 en esta misma ventana), ni las dos RPC, ni las columnas
de S77 (llegan con la v4).

### Riesgo en la ventana

**Bajo.** Reemplazar los dos checks de `enlaces_publicos` revisa las filas que hay (todas siguen valiendo) con un lock
corto en una tabla chica. `crear_enlace_publico` conserva firma y permisos: el Radar publicado sigue creando sus enlaces.
`avisos` es de esta misma ventana (S92) y `mejoras` no la usa: volver a crear su índice y reemplazar `avisar` no toca
nada del Radar publicado. Las dos RPC son nuevas y solo las usa la v5.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select
 (select pg_get_constraintdef(oid) from pg_constraint where conname = 'enlaces_publicos_tipo_valido') check_tipo,  -- con revision
 has_function_privilege('anon', 'public.revision_publica(text)', 'EXECUTE') anon_ve,                                 -- true
 has_function_privilege('anon', 'public.revisar_pieza(text, bigint, text, text)', 'EXECUTE') anon_revisa,            -- true
 has_function_privilege('service_role', 'public.revisar_pieza(text, bigint, text, text)', 'EXECUTE') servicio,       -- false
 (select bool_and(prosecdef and 'search_path=""' = any(proconfig)) from pg_proc
   where oid in ('public.revision_publica(text)'::regprocedure, 'public.revisar_pieza(text, bigint, text, text)'::regprocedure)) definer,  -- true
 (select pg_get_constraintdef(oid) from pg_constraint where conname = 'avisos_tipo_valido') check_avisos,            -- con cliente_reviso
 exists (select 1 from pg_trigger where tgname = 'piezas_plan_avisos_revision') trigger_avisos;                      -- true
```

**Advisors:** sin avisos nuevos (las dos RPC definer son públicas a propósito, como `lista_publica`; validan el token).
**Prueba de humo** (paso 8): en la campaña de prueba de S96, con una pieza **Por revisar**, **Compartir revisión con el
cliente** → **Crear enlace** → abre el link en una ventana privada del celular: ves solo esa pieza, sin comentarios
internos; **Aprobar** una y **Pedir cambios** en otra (sin comentario no deja; con comentario sí). En el Radar, las
piezas cambian solas y la campana dice "El cliente revisó 2 piezas…". Revoca el enlace y archiva la campaña de prueba.

### Vuelta atrás

```sql
drop trigger piezas_plan_avisos_revision on public.piezas_plan;
drop function public.revision_publica(text), public.revisar_pieza(text, bigint, text, text), private.avisos_revision();
delete from public.enlaces_publicos where tipo = 'revision';
delete from public.avisos where tipo = 'cliente_reviso';
alter table public.enlaces_publicos drop constraint enlaces_publicos_tipo_valido, drop constraint enlaces_publicos_recurso;
alter table public.enlaces_publicos
  add constraint enlaces_publicos_tipo_valido check (tipo in ('lista', 'formulario', 'reporte')),
  add constraint enlaces_publicos_recurso check (
    (tipo = 'lista' and propuesta_id is not null and campana_id is null and persona_id is null)
    or (tipo = 'formulario' and propuesta_id is null and campana_id is not null and persona_id is not null)
    or (tipo = 'reporte' and propuesta_id is null and campana_id is not null and persona_id is null));
alter table public.avisos drop constraint avisos_tipo_valido;
alter table public.avisos add constraint avisos_tipo_valido check (tipo in ('cliente_respondio', 'cliente_confirmo',
  'creador_respondio', 'asignacion', 'mencion'));
delete from supabase_migrations.schema_migrations where version = '20261119152808';
```

Después, vuelve a crear `public.crear_enlace_publico`, `private.avisar`, `private.marcar_aviso` y el índice
`avisos_agrupados_key` con el cuerpo de `20261116124433_responsables.sql` y `20261119125253_avisos.sql`. Lo que el
cliente ya decidió queda (estados y comentarios de `piezas_plan` y `pieza_comentarios`, y el historial). El Radar de la
v5 sin esta migración no puede crear enlaces de revisión (el botón da error al crear); el resto anda.

## El formulario del creador más completo (S95)

**Migración:** `supabase/migrations/20261119161348_formulario_v2.sql`, la última de la v5 antes de los arreglos (v5.1). Va después de las de la
v4 que tocan el formulario (S81 `responsables`: la RLS de `respuestas_formulario` por campaña visible; 2026-11-17
`no_acepto_y_quitar`: el cuerpo de `enviar_formulario` que esta reemplaza) y de `permisos_minimos` (lo nuevo nace sin
permisos). Las de S85 (`historial`) y S92 (`avisos`) ponen triggers `after insert` en `respuestas_formulario` que siguen
andando igual. pgTAP: `supabase/tests/database/37_formulario_v2.test.sql` (y `01_estructura`, `09_formulario_creadores`,
`15_formulario_fundido`, `18_no_acepto_y_quitar`, `22_historial` y `31_avisos`, con la dirección por partes).

| Qué | Antes | Después |
|---|---|---|
| `public.comunas_cl` | — | las 346 comunas con su región (CUT de SUBDERE/INE, dato público). RLS; `select` solo para `authenticated` (los miembros), sin escritura para nadie de la Data API; `anon` no la lee: la página pública trae la misma lista (`src/calculo/comunas-cl.js`, un test compara las dos) |
| `respuestas_formulario` | nombre, dirección y comuna escritas, teléfono, nota | + `region`, `comuna_cut` (FK a `comunas_cl`, con índice), `numero`, `depto`, `referencia`, `variantes` (jsonb) y `acepta_aprobacion`, todas aceptan null. `direccion` pasa a ser la calle y `comuna` el nombre de la lista. Los checks `respuestas_formulario_largos` y `_coherente` se reemplazan (un "no" no guarda ninguno de los datos nuevos) |
| `public.formulario_publico(text)` | marca, campaña, fechas, brief y usuario | + `aprobacion` (`campanas.extra.aprobacion`) y `variantes` (limpias: hasta 3, con hasta 20 opciones de 40). Misma firma y permisos; nunca el contacto |
| `public.enviar_formulario(text, boolean, jsonb)` | valida largos | misma firma y respuesta. Valida región, comuna de esa región, calle, número (dígitos o S/N), celular chileno (+56 9 y 8 dígitos), una opción de cada variante y, si la campaña lo pide, la casilla de aprobación (campos `variantes` y `aprobacion`). Guarda el teléfono y el número escritos siempre igual; `contactos` se completa solo donde está vacío, con la dirección entera |
| `private.variantes_campana(jsonb)`, `private.campos_formulario_v2(jsonb, jsonb, boolean)` | — | `search_path` vacío, invoker, sin EXECUTE para `anon` ni `authenticated` (las llama `enviar_formulario`) |

### Prevuelo (solo lectura)

```sql
select (select count(*) from supabase_migrations.schema_migrations) migraciones,
 (select max(version) from supabase_migrations.schema_migrations) ultima,
 to_regclass('public.comunas_cl') is not null choque_tabla,                                         -- false
 (select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns
   where table_schema = 'public' and table_name = 'respuestas_formulario') columnas,               -- sin region, numero…
 (select string_agg(conname, ',' order by conname) from pg_constraint
   where conrelid = 'public.respuestas_formulario'::regclass and contype = 'c') checks,             -- coherente y largos
 (select count(*) from public.respuestas_formulario) respuestas,
 (select count(*) from public.campanas where extra ? 'aprobacion' or extra ? 'variantes') campanas_con_llaves,  -- 0
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proname in ('variantes_campana', 'campos_formulario_v2')) choque_funciones;  -- 0
```

Lo que se vio el **2026-11-19** (producción con `main`, antes de la v4): `27`, `20261110140035`, `comunas_cl` no existe,
`respuestas_formulario` con `id, campana_id, persona_id, enlace_id, acepta, nombre, direccion, comuna, telefono, nota,
consentimiento_en, created_at`, los checks `respuestas_formulario_coherente` y `respuestas_formulario_largos` con esos
nombres, **0** respuestas, 0 campañas con `aprobacion` o `variantes` y ninguna de las dos funciones privadas. El día de
la v5: lo mismo, salvo las migraciones (`58` y `20261119152808` antes de esta) y las respuestas que hayan llegado con
`mejoras`: las de antes siguen valiendo con los checks nuevos (las columnas nuevas quedan en null).

### Riesgo en la ventana

**Bajo, con un aviso.** Agregar columnas que aceptan null y reemplazar dos checks revisa las filas que hay (todas siguen
valiendo) con un lock corto en una tabla chica. `formulario_publico` conserva firma y solo agrega dos llaves. Lo que sí
cambia para `mejoras`: **su formulario manda la dirección escrita a mano y la base ahora la rechaza** (motivo `datos`;
la página de `mejoras` dice "Revisa los datos marcados", no gasta usos ni guarda nada). Un "no" sigue entrando. Dura lo
que tarde Vercel en publicar la v5 (paso 7); el creador que vuelve a abrir el enlace ya ve el formulario nuevo. Por eso
esta migración va al final del `db push` y el merge va enseguida. Si hubiera muchos enlaces de formulario recién
mandados, hazla en un horario tranquilo.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select
 (select count(*) from public.comunas_cl) comunas,                                                      -- 346
 (select count(distinct region_cut) from public.comunas_cl) regiones,                                   -- 16
 has_table_privilege('anon', 'public.comunas_cl', 'SELECT') anon_lee,                                   -- false
 has_table_privilege('authenticated', 'public.comunas_cl', 'SELECT') miembros_leen,                     -- true
 has_table_privilege('authenticated', 'public.comunas_cl', 'INSERT') miembros_escriben,                 -- false
 (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'respuestas_formulario'
   and column_name in ('region', 'comuna_cut', 'numero', 'depto', 'referencia', 'variantes', 'acepta_aprobacion')) columnas,  -- 7
 has_function_privilege('anon', 'public.enviar_formulario(text, boolean, jsonb)', 'EXECUTE') anon_envia,  -- true
 has_function_privilege('anon', 'private.campos_formulario_v2(jsonb, jsonb, boolean)', 'EXECUTE') anon_valida,  -- false
 (select prosecdef and 'search_path=""' = any(proconfig) from pg_proc
   where oid = 'public.enviar_formulario(text, boolean, jsonb)'::regprocedure) definer;                 -- true
```

**Advisors:** sin avisos nuevos (`comunas_cl` tiene RLS y una política de lectura `to authenticated`).
**Prueba de humo** (paso 8, punto 16): en la campaña de prueba, **Editar campaña** → **Variantes del producto**
`Talla: S, M, L` y **Requiere aprobación antes de publicar** encendido → **Guardar cambios**; la vista de la campaña
muestra las dos cosas. **Formulario** de un creador de prueba → **Crear enlace** → ábrelo en una ventana privada del
celular: **Sí, acepto**, región, la comuna escribiendo "provi", calle, número, celular, la talla y la casilla de
aprobación; sin número, el error sale junto al campo y no se envía. Con todo, **Recibido**. En el Radar, **Formulario**
de ese creador muestra la dirección completa, la talla y "Aceptó no publicar sin aprobación de la marca", y **Descargar
envíos** baja el Excel con esa fila (bórralo después: trae datos personales, aunque sean de prueba).

### Vuelta atrás

**Antes, la app:** la v5 sin esta migración no puede mandar el formulario (la base no conoce región ni número). Vuelve
el frontend a `antes-de-v5` primero (o en el mismo momento).

```sql
drop function private.campos_formulario_v2(jsonb, jsonb, boolean), private.variantes_campana(jsonb);
alter table public.respuestas_formulario drop constraint respuestas_formulario_largos,
  drop constraint respuestas_formulario_coherente;
alter table public.respuestas_formulario add constraint respuestas_formulario_largos check (
  char_length(nombre) <= 120 and char_length(direccion) <= 200 and char_length(comuna) <= 80
  and char_length(telefono) <= 20 and char_length(nota) <= 300);
alter table public.respuestas_formulario add constraint respuestas_formulario_coherente check (
  (acepta and nombre is not null and direccion is not null and comuna is not null and telefono is not null
     and consentimiento_en is not null)
  or (not acepta and nombre is null and direccion is null and comuna is null and telefono is null and nota is null
     and consentimiento_en is null));
alter table public.respuestas_formulario drop column region, drop column comuna_cut, drop column numero,
  drop column depto, drop column referencia, drop column variantes, drop column acepta_aprobacion;
drop table public.comunas_cl;
delete from supabase_migrations.schema_migrations where version = '20261119161348';
```

Después, vuelve a crear `public.formulario_publico` con el cuerpo de `20261105183001_formulario_creadores.sql` y
`public.enviar_formulario` con el de `20261117130347_no_acepto_y_quitar.sql` (con sus `revoke`/`grant`), y
`private.campos_formulario_malos` sigue ahí (la v2 no la borra). **Se pierde** lo que llegó por partes: número, depto,
referencia, región y variantes de las respuestas recibidas con la v5 (calle, comuna y teléfono quedan, y `contactos` ya
tiene la dirección entera). Si hace falta guardarlo, antes del `drop column` expórtalo con un `select` desde el SQL
Editor a una planilla de la agencia. `campanas.extra.aprobacion` y `variantes` quedan en las campañas (no molestan).

## El Historial de un creador fundido (S108)

**Migración:** `supabase/migrations/20261130134321_historial_familia.sql` (v5.1, C3 de la revisión total). Va después de
`linea_de_tiempo_cursor` (la versión que reemplaza) y de `pulido_base_v5` (crea `private.familia` y el índice
`personas_clave_usuario_idx`). No toca datos. pgTAP: `supabase/tests/database/38_historial_familia.test.sql` (y
`22_historial`, `23_linea_de_tiempo_fichas` y `28_linea_de_tiempo_cursor`, que siguen igual).

Un creador fundido son varias filas de `personas` con la misma clave de usuario (las `ig:` y `tt:` de alguien). El
Radar las muestra como una persona con un id, pero cada nota y cada cambio quedan en la fila con que se guardaron. La
ficha pedía la línea de tiempo con un solo `persona_id`: no mostraba lo anotado con el otro id. Además, hasta S108 el
id de la fundida era el de la fila con más seguidores y un import que diera vuelta las cifras lo cambiaba; desde S108 el
id es estable (la fila de un alta manual o la de menor id, `src/calculo/personas.js`) y el frontend encuentra a la
persona con cualquiera de sus ids (`PID`).

| Qué | Antes | Después |
|---|---|---|
| `public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)` | con `p_tipo = 'persona'`, los eventos y notas de `persona_id = p_id` | los de `private.familia(p_id)` (todas las filas que el Radar funde con esa, ella incluida). **Misma firma** (`create or replace`), mismas 15 columnas, mismo orden y cursor; campañas y propuestas igual. Sigue security invoker (la RLS de `historial` y `notas` decide), `search_path` vacío, EXECUTE solo `authenticated` |

### Prevuelo (solo lectura)

```sql
-- cuántas personas comparten clave de usuario (solo el conteo): las que ahora ven el Historial de su familia
with c as (select private.clave_usuario(usuario, id) k, count(*) n from public.personas group by 1 having count(*) > 1)
select (select count(*) from c) as familias, (select coalesce(sum(n), 0) from c) as personas_en_familias,
       (select count(*) from supabase_migrations.schema_migrations where version = '20261130134321') as ya_aplicada;  -- 0
```

`private.familia` y `private.clave_usuario` (con EXECUTE para `authenticated`) llegan con la v5; antes de la ventana el
conteo se hace con `private.clave_usuario`, que ya está desde la v4 (`reporte_publico_fundidos`).

Lo que se vio el **2026-11-30** (producción con `main`, antes de la v4): 27 migraciones con la última
`20261110140035`, `linea_de_tiempo` y `private.familia` no existen, **0 familias** (el importador ya funde las
plantillas de un mismo usuario antes de cargar; una familia aparece con un alta manual de un usuario que ya está, o con
filas de antes de la fusión).

### Riesgo en la ventana

**Ninguno.** La RPC llega en el mismo `db push` que S85, S86 y el cursor: ninguna versión publicada la llama todavía. Si
se aplica sola después de la v5, `create or replace` cambia el cuerpo sin bloquear tablas y el Radar no cambia la
llamada.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = 'linea_de_tiempo') as firmas,                                   -- 1
       has_function_privilege('authenticated', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE') auth,  -- true
       has_function_privilege('anon', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE') anon,           -- false
       (select prosecdef from pg_proc where oid = 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)'::regprocedure) definer,  -- false
       (select pg_get_functiondef('public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)'::regprocedure)
          like '%private.familia%') familia;                                                                         -- true
```

Prueba de humo (paso 8): en la ficha de un creador cualquiera, el Historial muestra lo mismo que antes (sin familia,
`private.familia` devuelve solo su id). Si el prevuelo encontró familias, en la ficha de una de ellas el Historial trae
las notas de todas sus filas.

### Vuelta atrás

Volver al cuerpo de `linea_de_tiempo_cursor` (un solo `persona_id`): en el SQL Editor, pegar el bloque
`create function public.linea_de_tiempo(...)` de `20261119073646_linea_de_tiempo_cursor.sql` como `create or replace
function` (misma firma), con su `comment`, `revoke` y `grant`, y `delete from supabase_migrations.schema_migrations
where version = '20261130134321';`. La app no cambia la llamada: la ficha de un fundido vuelve a mostrar solo lo de su
id. No se pierde nada.

## La base cierra lo que la app no usa (S104)

**Migración:** `supabase/migrations/20261130135510_solo_admin_borra_y_lee.sql` (v5.1). Va **al final**, después de la de S108. Solo políticas
y permisos: ni tablas, ni columnas, ni funciones, y no toca filas. pgTAP:
`supabase/tests/database/38_solo_admin_borra_y_lee.test.sql` (más `03_acceso`, `16_responsables` y
`17_eliminar_usuario` ajustados); E2E `pruebas/s104-base-cerrada.spec.mjs`. Con ella cambia la función
`admin-usuarios` (paso 6). En la app no cambia nada que se vea.

| Qué | Antes | Después |
|---|---|---|
| Borrar `campanas` (SB-01) | `campanas: admin, creador, responsable o importada (borrar)`: cualquier `equipo` borraba las importadas, con todo lo que cuelga, en cascada | `campanas: solo admin borra`. La app nunca borra (archiva) |
| Borrar `respuestas_formulario` (SB-01) | `respuestas_formulario: quien ve la campaña (borrar)` y DELETE para `authenticated` | sin política ni DELETE: nadie las borra por la API (el `on delete cascade` sigue) |
| Leer `despachos` (SB-05) | `despachos: miembros leen`, SELECT de todas las columnas (con `telefono`) | `despachos: solo admin lee`; SELECT solo de `id, persona_id, archivo, hoja, lote, nombre, rut, comuna, producto, bultos, fecha, extra` |
| Editar `campanas` (SB-08) | UPDATE de todas las columnas (`origen`, `created_at`, `carga`…) | UPDATE solo de `nombre, cliente, desde, hasta, redes, extra, archivada_en` (las de `editarCampana`) |
| Crear `campanas` (SB-08) | `campanas: miembros agregan` (cualquier `origen`) | `campanas: miembros crean del Radar` (`origen = 'radar'`; las importadas, solo el importador) |

### Prevuelo (solo lectura)

```sql
select (select string_agg(policyname || ' (' || cmd || ')', ', ' order by policyname) from pg_policies
         where schemaname = 'public' and tablename in ('campanas', 'despachos', 'respuestas_formulario')) politicas,
       (select count(*) from information_schema.column_privileges where table_schema = 'public'
         and grantee = 'authenticated' and table_name = 'campanas' and privilege_type = 'UPDATE') campanas_update,
       (select count(*) from information_schema.column_privileges where table_schema = 'public'
         and grantee = 'authenticated' and table_name = 'despachos' and privilege_type = 'SELECT') despachos_select,
       has_table_privilege('authenticated', 'public.respuestas_formulario', 'DELETE') borra_respuestas,
       (select count(*) from public.campanas) campanas, (select count(*) from public.despachos) despachos;
```

Lo que se vio el **2026-11-30** (producción con `main`, antes de la v4): las políticas de S16 (`campanas: miembros
agregan/borran/editan/leen`, `despachos: miembros agregan/borran/editan/leen`, `respuestas_formulario: miembros
borran/leen`), `campanas_update` 23, `despachos_select` 15, 3 campañas (2 importadas) y 267 despachos. El día de la v5,
con la v4, `mejoras` y la v5 ya aplicadas, `politicas` tiene que traer las de S81 (`campanas: admin, creador,
responsable o importada (borrar)`, `(editar)` y `(leer)`, `campanas: miembros agregan`), `despachos: miembros leen` y
`respuestas_formulario: quien ve la campaña (borrar)` y `(leer)`, y `borra_respuestas` `true`. Si falta alguna, el
`drop policy` de la migración falla: **detente**.

### Riesgo en la ventana

Una escritura de la app que no esté en la lista de columnas fallaría con `42501`: por eso el slice revisó cada una
(`grep` de `src/`, `importador/`, `pruebas/vigia/`, las RPC invoker y los triggers; ninguna RPC ni trigger escribe
`campanas` ni lee `despachos`). La versión publicada (`mejoras`) edita campañas con las mismas columnas (brief, cerrar,
archivar), pide `despachos` sin `telefono` ni columnas fuera de la lista y nunca borra campañas ni respuestas: sigue
andando. Lo único que cambia en la ventana: si alguien del equipo tiene abierto el diseño clásico de `mejoras` (que
baja despachos para todos), su Despacho queda vacío hasta que entre la v5, donde Despacho es solo de admin. El
importador usa la clave secreta (`service_role`): no pasa por nada de esto.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select (select string_agg(policyname, ', ' order by policyname) from pg_policies where schemaname = 'public'
         and tablename in ('campanas', 'despachos', 'respuestas_formulario')) politicas,
       has_column_privilege('authenticated', 'public.despachos', 'telefono', 'SELECT') telefono,           -- false
       has_table_privilege('authenticated', 'public.despachos', 'SELECT') despachos_entera,                -- false
       has_table_privilege('authenticated', 'public.campanas', 'UPDATE') campanas_entera,                  -- false
       has_column_privilege('authenticated', 'public.campanas', 'archivada_en', 'UPDATE') archivar,        -- true
       has_table_privilege('authenticated', 'public.respuestas_formulario', 'DELETE') borra_respuestas;    -- false
```

`politicas`: `campanas: admin, creador, responsable o importada (editar)`, `… (leer)`, `campanas: miembros crean del
Radar`, `campanas: solo admin borra`, `despachos: solo admin lee`, `respuestas_formulario: quien ve la campaña (leer)`.
**Advisors:** sin avisos nuevos. **Prueba de humo** (paso 8): con la cuenta `equipo`, editar el brief de la campaña de
prueba, cerrarla, archivarla y desarchivarla guarda sin error; como admin, **Despacho** abre con sus filas.

### Vuelta atrás

```sql
drop policy "campanas: solo admin borra" on public.campanas;
create policy "campanas: admin, creador, responsable o importada (borrar)" on public.campanas for delete to authenticated
  using ((select private.es_miembro()) and ((select private.rol_actual()) = 'admin' or origen = 'import'
         or created_by = (select auth.uid()) or id in (select private.campanas_a_cargo())));
drop policy "campanas: miembros crean del Radar" on public.campanas;
create policy "campanas: miembros agregan" on public.campanas for insert to authenticated
  with check ((select private.es_miembro()));
revoke update (nombre, cliente, desde, hasta, redes, extra, archivada_en) on public.campanas from authenticated;
grant update on public.campanas to authenticated;
grant delete on public.respuestas_formulario to authenticated;
create policy "respuestas_formulario: quien ve la campaña (borrar)" on public.respuestas_formulario for delete
  to authenticated using ((select private.es_miembro())
  and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
drop policy "despachos: solo admin lee" on public.despachos;
create policy "despachos: miembros leen" on public.despachos for select to authenticated
  using ((select private.es_miembro()));
revoke select (id, persona_id, archivo, hoja, lote, nombre, rut, comuna, producto, bultos, fecha, extra)
  on public.despachos from authenticated;
grant select on public.despachos to authenticated;
delete from supabase_migrations.schema_migrations where version = '20261130135510';
```

Vuelve a abrir lo que la revisión encontró (SB-01, SB-05, SB-08): solo si una pantalla falla con `42501` y no se puede
corregir con un `grant` de la columna que falta. La función `admin-usuarios` se vuelve atrás desplegando la de
`antes-de-v5` (paso 6).

## Deshacer que restaura (S103)

**Migración:** `supabase/migrations/20261130135542_deshacer_que_restaura.sql` (v5.1, `docs/PRD-v5-1-arreglos.md`
§2.1). `borrador_y_papelera` (más abajo) vuelve a redefinir `estado_plan` y `restaurar_piezas_plan`. Va después de `historial_familia` (S108) y `solo_admin_borra_y_lee` (S104),
que no tocan lo mismo, y de `pulido_base_v5` (`quitar_de_campana`, `vincular_pieza`), `lote_en_campana` (`asignar_creadores`),
`avisos` (`avisos_asignacion` y su trigger) y `aprobacion_piezas` (`estado_plan`, `antes_pieza_comentario`, los
historiales de piezas y comentarios), y reemplaza sus cuerpos. pgTAP: `supabase/tests/database/39_deshacer_que_restaura.test.sql`
(y `30_pulido_base_v5`, con la llave `papelera` nueva de `quitar_de_campana`).

| Qué | Antes | Después |
|---|---|---|
| `private.piezas_quitadas` | — | la papelera: la fila entera de `piezas_plan` y sus comentarios, quién la quitó y cuándo. RLS sin políticas y sin GRANT: nadie de la Data API la lee ni la escribe. La llena el trigger `piezas_plan_papelera` (BEFORE DELETE, `private.a_la_papelera`, definer) con lo que la RLS de quien borra dejó borrar; sin sesión no guarda nada |
| `public.quitar_piezas_plan(bigint[])` | — | nueva, invoker: "Quitar" de una pieza pasa por acá (antes, un `delete` directo); devuelve `(id, papelera)` |
| `public.quitar_de_campana(text, text[])` | `{filas, plan}` | `{filas, plan, papelera}` (misma firma; `plan` igual, para `mejoras`) |
| `public.restaurar_piezas_plan(bigint[])` | — | nueva, definer con `search_path` vacío → `private.restaurar_piezas_plan`: devuelve las piezas con el mismo id, estado, borrador, revisión, extra y comentarios, sin anotar en el Historial. Solo quien las quitó, dentro de 24 h y si sigue viendo la campaña: si no, `VR015` (`no_es_tuya`, `vencida`, `no_existe`). EXECUTE solo `authenticated` |
| `private.estado_plan()` | — | acepta lo restaurado tal cual (marca `radar.estado_pieza = 'restaurar'`) y un link nuevo en una pieza aprobada la vuelve a `por_revisar` (C4) |
| `private.vincular_pieza()` | la pieza pendiente de fecha más cercana | primero la aprobada, después la por revisar, después la fecha (C2) |
| `public.asignar_creadores`, `private.avisos_asignacion()` y el trigger `campana_creadores_avisos` | el Deshacer de "Asignar a…" avisaba al de antes | con `p_revisar` (el Deshacer) no avisa y descuenta el aviso sin leer de quien la recibió por error (C5); el trigger corre también al volver a "sin responsable" |
| pg_cron | — | `limpiar-piezas-quitadas` (`20 4 * * *`): borra de la papelera lo de más de 7 días |

### Prevuelo (solo lectura)

```sql
select (select count(*) from supabase_migrations.schema_migrations) migraciones,
 (select max(version) from supabase_migrations.schema_migrations) ultima,
 to_regclass('private.piezas_quitadas') is not null choque_papelera,                                 -- false
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.proname in ('quitar_piezas_plan', 'restaurar_piezas_plan',
     'a_la_papelera', 'papelera_de', 'limpiar_piezas_quitadas')) choque_funciones,                    -- 0
 (select count(*) from cron.job where jobname = 'limpiar-piezas-quitadas') choque_job,                -- 0
 (select count(*) from public.piezas_plan where estado <> 'pendiente') piezas_no_pendientes,         -- el día de la v5
 (select count(*) from public.pieza_comentarios) comentarios;                                         -- el día de la v5
```

Lo que se vio el **2026-11-30** (producción con `main`, antes de la v4): `27`, `20261110140035`, sin papelera, 0
funciones y 0 jobs con esos nombres; `piezas_plan` y `pieza_comentarios` todavía no existen (las crean S87 y S96 en
este mismo `db push`), así que las dos últimas columnas se corren el día de la v5, después de las de antes: con la v5
recién aplicada son 0 y 0. Solo conteos: ni una fila.

### Riesgo en la ventana

**Bajo.** Todo lo nuevo nace vacío y las firmas no cambian. `mejoras` no tiene piezas comprometidas, aprobación ni
"Asignar a…", así que no usa nada de lo que cambia. El Radar de la v5 sin S103 (si se aplicara sin el frontend) sigue
andando: `quitar_de_campana` le devuelve `plan` como antes y vuelve a crear las piezas pendientes y vacías (lo de
antes); lo que borre directo también queda en la papelera, que se limpia sola.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select
 to_regclass('private.piezas_quitadas') is not null papelera,                                            -- true
 has_table_privilege('authenticated', 'private.piezas_quitadas', 'SELECT, INSERT') api_toca,             -- false
 has_function_privilege('authenticated', 'public.restaurar_piezas_plan(bigint[])', 'EXECUTE') restaurar, -- true
 has_function_privilege('anon', 'public.restaurar_piezas_plan(bigint[])', 'EXECUTE') anon_restaura,      -- false
 has_function_privilege('authenticated', 'public.quitar_piezas_plan(bigint[])', 'EXECUTE') quitar,       -- true
 (select prosecdef from pg_proc where oid = 'public.quitar_piezas_plan(bigint[])'::regprocedure) quitar_definer,  -- false
 (select count(*) from pg_trigger where tgname = 'piezas_plan_papelera') trigger_papelera,               -- 1
 (select schedule from cron.job where jobname = 'limpiar-piezas-quitadas') job;                          -- 20 4 * * *
```

**Advisors:** sin avisos nuevos (la papelera vive en `private`, con RLS; las dos definer fijan `search_path` vacío).
**Prueba de humo** (paso 8, con la campaña de prueba que pide aprobación): en una pieza, pega un link, **Enviar a
revisión** y escribe un comentario interno. **Quitar** la pieza y **Deshacer**: vuelve "Por revisar", con su link y su
comentario. Apruébala y **Cambiar link**: el panel decía "Cambiar el link la vuelve a Por revisar" y queda "Por
revisar"; **Deshacer** devuelve el link y "Aprobada". En **Con el cliente**, lo escrito en **Internos** no aparece.

### Vuelta atrás

**Antes, la app:** la v5 con S103 quita por `quitar_piezas_plan` y deshace por `restaurar_piezas_plan`: vuelve el
frontend a un commit anterior a S103 (o a `antes-de-v5`) primero.

```sql
select cron.unschedule('limpiar-piezas-quitadas');
drop trigger piezas_plan_papelera on public.piezas_plan;
drop function public.restaurar_piezas_plan(bigint[]), private.restaurar_piezas_plan(bigint[]),
  public.quitar_piezas_plan(bigint[]), private.papelera_de(bigint[]), private.a_la_papelera(),
  private.limpiar_piezas_quitadas();
drop table private.piezas_quitadas;
drop trigger campana_creadores_avisos on public.campana_creadores;
create trigger campana_creadores_avisos after update of responsable on public.campana_creadores for each row
  when (new.responsable is not null and new.responsable is distinct from old.responsable)
  execute function private.avisos_asignacion();
delete from supabase_migrations.schema_migrations where version = '20261130135542';
```

Después, vuelve a crear con el cuerpo de antes (y sus `revoke`/`grant`/`comment`): `quitar_de_campana` y
`vincular_pieza` de `20261119123748_pulido_base_v5.sql`; `asignar_creadores` de `20261118200730_lote_en_campana.sql`;
`avisos_asignacion` de `20261119125253_avisos.sql`; y `estado_plan`, `antes_pieza_comentario`, `historial_piezas_plan`
e `historial_pieza_comentario` de `20261119135844_aprobacion_piezas.sql`. **Se pierde** lo que hubiera en la papelera
(Deshacer de lo quitado en las últimas 24 h ya no lo devuelve).

## Captura: topes y corridas que no se escapan (S109)

**Migración:** `supabase/migrations/20261130140840_captura_gasto_en_vuelo.sql` (v5.1, R4 y R5 de la revisión total). Va
después de `captura_base` (S98, que crea `capturas`, `capturas_reparto` y las versiones de `gasto_mes` y
`gasto_campana` que reemplaza). No toca datos. pgTAP: `supabase/tests/database/40_captura_gasto_en_vuelo.test.sql` (y
`29_captura_base`, que sigue igual). La función `captura` cambia con ella (paso 6: se despliega igual, apagada).

| Qué | Antes | Después |
|---|---|---|
| `private.gasto_mes(date)`, `private.gasto_campana(text)` | suman solo `costo_usd` (se llena al terminar la corrida) | suman `costo_usd` o, en vuelo (pendiente o corriendo, sin costo), `tope_usd`; en el reparto de una de varias campañas en vuelo, la parte del tope por ítems. **Misma firma** (`create or replace`), invoker, `search_path` vacío, mismos permisos |
| `capturas_manual_en_vuelo_uidx` | no existe | único parcial `(campana_id, coalesce(detalle->>'lote', '0')) where motivo = 'manual' and estado in ('pendiente', 'corriendo')`: una "Actualizar cifras" en vuelo por campaña |
| `public.reservar_captura(bigint, numeric, numeric, numeric)` y `private.reservar_captura` | no existen | con `pg_advisory_xact_lock(hashtext('captura'))` relee lo gastado y le deja a la corrida pendiente lo que queda (o la pasa a `sin_presupuesto`). Invoker, `search_path` vacío, EXECUTE **solo `service_role`** |

### Prevuelo (solo lectura)

```sql
select (select count(*) from supabase_migrations.schema_migrations where version = '20261130140840') ya_aplicada,  -- 0
       to_regclass('public.capturas_manual_en_vuelo_uidx') indice,                                              -- null
       (select count(*) from pg_proc where proname = 'reservar_captura') reservar;                               -- 0
-- con la v5 ya aplicada (capturas existe): las corridas por estado, que con la captura apagada son 0
select estado, count(*) from public.capturas group by 1;
```

Lo que se vio el **2026-11-30** (producción con `main`, antes de la v4): 27 migraciones con la última
`20261110140035`; `capturas`, el índice y las funciones de gasto no existen (llegan en el mismo `db push` con S98), así
que no hay ninguna corrida y el índice nace sin filas que lo choquen.

### Riesgo en la ventana

**Ninguno.** Llega en el mismo `db push` que `captura_base`: `capturas` está vacía y la captura sigue apagada (sin
`APIFY_TOKEN` nada inserta corridas). Si se aplicara sola más tarde con corridas, el índice no puede fallar mientras no
haya dos "Actualizar cifras" en vuelo de la misma campaña (con la función de antes de S109, eso sí podía pasar: en ese
caso, esperar a que terminen).

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última. Y la función `captura` del paso 6 tiene que
ser la de la misma rama (llama a `reservar_captura`; sin esta migración, toda corrida respondería 500, pero apagada no
corre ninguna).

### Verificación

```sql
select has_function_privilege('service_role', 'public.reservar_captura(bigint, numeric, numeric, numeric)', 'EXECUTE') rol,  -- true
       has_function_privilege('authenticated', 'public.reservar_captura(bigint, numeric, numeric, numeric)', 'EXECUTE') auth,  -- false
       has_function_privilege('anon', 'public.reservar_captura(bigint, numeric, numeric, numeric)', 'EXECUTE') anon,           -- false
       (select indisunique from pg_index where indexrelid = 'public.capturas_manual_en_vuelo_uidx'::regclass) unico,          -- true
       pg_get_functiondef('private.gasto_mes(date)'::regprocedure) like '%tope_usd%' gasto_en_vuelo,                         -- true
       private.gasto_mes(null) gastado;                                                                                         -- 0
```

Prueba de humo: nada visible mientras la captura esté apagada (Ajustes → Captura automática sigue diciendo US$0
gastado).

### Vuelta atrás

En el SQL Editor: `drop function public.reservar_captura(bigint, numeric, numeric, numeric); drop function
private.reservar_captura(bigint, numeric, numeric, numeric); drop index public.capturas_manual_en_vuelo_uidx;` y volver
a pegar `private.gasto_mes` y `private.gasto_campana` de `20261119122547_captura_base.sql` (sección 6, con su
`comment`) como `create or replace function`; después `delete from supabase_migrations.schema_migrations where version
= '20261130140840';`. Con la función `captura` de S109 desplegada, sacar la migración deja a la captura sin reservar
(cada corrida respondería 500): si está encendida, apagarla antes en Ajustes o volver a desplegar la función de antes.
No se pierde nada.

## El borrador no se vacía y lo restaurado anota su publicación (revisión v5.1 de S103)

**Migración:** `supabase/migrations/20261130142846_borrador_y_papelera.sql` (lo que encontró la revisión de S103 y la
revisión final). Va después de `deshacer_que_restaura` (S103), del que redefine `private.estado_plan` y
`private.restaurar_piezas_plan` con la misma firma y los mismos permisos. No toca datos. pgTAP:
`supabase/tests/database/41_borrador_y_papelera.test.sql` (y `39_deshacer_que_restaura`, que sigue igual).

| Qué | Antes | Después |
|---|---|---|
| `private.estado_plan()` | vaciar el link de una aprobada la pasaba a `por_revisar` sin link (y en `por_revisar` se podía vaciar): el cliente la veía en su enlace para aprobar nada. Un link nuevo en una aprobada la volvía a `por_revisar` con el `revisado_por`/`revisado_en` de la aprobación | vaciar el link en `por_revisar` o `aprobada` (o `publicada` desde una de esas) responde `VR014 falta_borrador`; un link nuevo en una aprobada la vuelve a `por_revisar` y limpia `revisado_por` y `revisado_en` |
| `private.restaurar_piezas_plan(bigint[])` | lo que volvía de la papelera no anotaba nada en el Historial, tampoco si al volver se vinculaba con una publicación que llegó mientras tanto (quedaba «Publicada sin aprobar» sin que dijera que se publicó) | eso último se anota ("publicada", con `sin_aprobar` si corresponde); lo que vuelve con su misma publicación sigue sin anotar |

### Prevuelo (solo lectura)

```sql
select (select count(*) from supabase_migrations.schema_migrations where version = '20261130142846') ya_aplicada,  -- 0
       (select count(*) from public.piezas_plan
         where estado in ('por_revisar', 'aprobada') and borrador_link is null) sin_link;                       -- el día de la v5
```

Lo que se vio el **2026-11-30** (producción con `main`, antes de la v4): 27 migraciones con la última
`20261110140035`; `piezas_plan` no existe todavía (llega en el mismo `db push` con S87 y S96), así que la segunda
consulta se corre el día de la v5, después de las de antes: con la v5 recién aplicada da 0. Solo un conteo.

### Riesgo en la ventana

**Ninguno.** Llega en el mismo `db push` que S96 y S103, con `piezas_plan` sin piezas en revisión. Si se aplicara sola
más tarde, una pieza que ya quedó por revisar o aprobada sin link (por el camino de antes) sigue igual: solo no se
puede volver a vaciar un link puesto.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select pg_get_functiondef('private.estado_plan()'::regprocedure) like '%falta_borrador%' sin_vaciar,           -- true
       pg_get_functiondef('private.restaurar_piezas_plan(bigint[])'::regprocedure) like '%anotar%' anota,   -- true
       has_function_privilege('authenticated', 'private.restaurar_piezas_plan(bigint[])', 'EXECUTE') directo;  -- false
```

**Prueba de humo** (paso 8, con la campaña de prueba que pide aprobación): en una pieza **Aprobada**, borra el link y
aprieta **Cambiar link**: el panel dice "Una pieza por revisar o aprobada necesita su link…" y la pieza sigue aprobada
con su link. Pega otro link y **Cambiar link**: queda "Por revisar" y ya no dice "Aprobada por …".

### Vuelta atrás

En el SQL Editor: volver a pegar `private.estado_plan` y `private.restaurar_piezas_plan` de
`20261130135542_deshacer_que_restaura.sql` (secciones 4 y 3, con su `revoke` y su `comment`) como
`create or replace function`; después `delete from supabase_migrations.schema_migrations where version =
'20261130142846';`. No se pierde nada. La app de la v5 sigue andando (el panel no manda un link vacío en esos estados).

## El formulario no copia a contactos (S110)

**Migración:** `supabase/migrations/20261201144308_formulario_sin_contactos.sql` (SB-06, PRD v5.2 §2.1; decisión del
dueño del 2026-12-01, opción A). `create or replace` de `public.enviar_formulario(text, boolean, jsonb)` con la misma
firma, los mismos permisos y la misma respuesta, sin el bloque que completaba `contactos`; comentarios al día en la
función y en `respuestas_formulario`. **No toca datos:** lo que el formulario ya copió a `contactos` se queda. Va
después de `formulario_v2` (S95), de la que parte el cuerpo. pgTAP: `supabase/tests/database/42_formulario_sin_contactos.test.sql`
(y `09_formulario_creadores` y `37_formulario_v2`, al día). `tipos-de-la-base.js` no cambia.

| Qué | Antes | Después |
|---|---|---|
| `public.enviar_formulario(text, boolean, jsonb)` | con "Sí", completaba en `contactos` el teléfono y la dirección vacíos del creador (la ficha, que lee todo el equipo) | guarda solo en `respuestas_formulario`; `contactos` queda igual. "Descargar envíos" y "Ver respuesta" ya leían la respuesta |
| `respuestas_formulario` | comentario de S55 | comentario: lo único que guarda el formulario; no se borran (decisión del 2026-12-01). Sin política de borrar (S104) ni job |

### Prevuelo (solo lectura)

```sql
select (select count(*) from public.contactos) contactos,                                                  -- un conteo
       (select count(*) from pg_proc
         where oid = to_regprocedure('public.enviar_formulario(text, boolean, jsonb)')) firma,             -- 1
       (select count(*) from supabase_migrations.schema_migrations where version = '20261201144308') ya_aplicada, -- 0
       (select count(*) from cron.job where command ilike '%respuestas_formulario%') jobs;                 -- 0
```

Lo que se vio el **2026-12-01** (producción con `main`, antes de la v4): `contactos` 6.504 filas, `enviar_formulario`
existe con esa firma (la de S55), 0 aplicada, 0 jobs; 27 migraciones, la última `20261110140035`. Solo conteos.

### Riesgo en la ventana

**Ninguno para lo ya copiado:** la migración no lee ni escribe filas. Llega en el mismo `db push` que `formulario_v2`
(S95), así que en producción el formulario nuevo nunca copia. Si se aplicara sola más tarde, una página del formulario
abierta sigue andando igual (misma firma y misma respuesta).

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select pg_get_functiondef('public.enviar_formulario(text, boolean, jsonb)'::regprocedure) like '%insert into public.contactos%' copia, -- false
       has_function_privilege('anon', 'public.enviar_formulario(text, boolean, jsonb)', 'EXECUTE') anon,                         -- true
       has_table_privilege('authenticated', 'public.respuestas_formulario', 'DELETE') borra,                                     -- false
       (select count(*) from cron.job where command ilike '%respuestas_formulario%') jobs;                                       -- 0
```

**Prueba de humo** (paso 8, con la campaña de prueba): antes, anota `select count(*) from public.contactos;`. Manda el
formulario a un creador de prueba y responde **Sí** con datos inventados desde el celular. En la campaña, **Ver
respuesta** y **Descargar envíos** traen ese celular y esa dirección; `select count(*) from public.contactos;` da lo
mismo que antes, y la ficha del creador no muestra el celular del formulario.

### Vuelta atrás

En el SQL Editor: volver a pegar `public.enviar_formulario` de `20261119161348_formulario_v2.sql` (sección 5, con su
`revoke`, `grant` y `comment`) como `create or replace function`; después `delete from
supabase_migrations.schema_migrations where version = '20261201144308';`. No se pierde nada: las respuestas siguen en
`respuestas_formulario`. **Ojo:** con eso el formulario vuelve a copiar a `contactos`, contra lo que decidió el dueño
(SB-06); hazlo solo si él lo pide.

## Piezas: Deshacer sin borrar trabajo y aprobar lo que se vio (S111)

**Migración:** `supabase/migrations/20261201144331_piezas_deshacer_y_revision.sql` (v5.2, hallazgos BUG-1, BUG-2 y
BUG-4 de la auditoría del 2026-12-01). Va después de `formulario_sin_contactos` (S110). pgTAP:
`supabase/tests/database/43_borrador_visto.test.sql` (y `36_revision_publica` y `19_privilegios_por_defecto`, con la
firma nueva de `revisar_pieza`). No toca datos.

| Qué | Antes | Después |
|---|---|---|
| `public.quitar_piezas_creadas(bigint[])` (nueva) | el Deshacer de "Armar las piezas comprometidas" y "Agregar pieza" usaba `quitar_piezas_plan`: se llevaba también lo aprobado, comentado o publicado después | security definer (public → private, `search_path` vacío; EXECUTE solo `authenticated`). Con candado, quita solo las pendientes sin borrador, sin comentarios y sin publicación; devuelve `(id, motivo)` (`publicada`, `revision`, `comentarios`, `borrador`, `no_esta`). Mismo permiso que la RLS de borrar de `piezas_plan` |
| `public.revisar_pieza` | `(text, bigint, text, text)`: aprobaba lo que hubiera, aunque el equipo hubiera cambiado el link con la página del cliente abierta | `(text, bigint, text, text, text)`: recibe el `borrador_link` que vio el cliente (`p_borrador`); si no es el de la pieza, `borrador_cambio` y nada cambia. **La de cuatro argumentos se borra** (llega con la v5: nunca estuvo en producción). EXECUTE a `anon` y `authenticated`, como antes |
| `private.restaurar_piezas_plan(bigint[])` | devolvía una pieza aunque su creador ya hubiera salido de la campaña (invisible en el Radar, pero contaba en el cruce y la veía el cliente) | si ninguno de los ids del creador (`private.familia`) sigue en la campaña, `VR015 sin_creador` y no devuelve nada (todo o nada). Misma firma y permisos |

### Prevuelo (solo lectura)

```sql
select (select count(*) from supabase_migrations.schema_migrations where version = '20261201144331') ya_aplicada,  -- 0
       (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where (n.nspname, p.proname) in (('public', 'revisar_pieza'), ('public', 'quitar_piezas_creadas'),
                                          ('private', 'quitar_piezas_creadas'), ('private', 'restaurar_piezas_plan'))) existen;  -- 0
```

Lo que se vio el **2026-12-01** (producción con `main`, antes de la v4): 27 migraciones con la última
`20261110140035`; ninguna de las cuatro funciones existe (`revisar_pieza` llega con S97 y `restaurar_piezas_plan` con
S103, en el mismo `db push`). Solo catálogos.

### Riesgo en la ventana

**Ninguno.** Llega en el mismo `db push` que S96, S97 y S103: nadie tiene todavía un enlace de revisión abierto ni
piezas en la papelera. Si se aplicara sola más tarde, una página del cliente abierta con el JS de antes recibiría
"No se guardó" al decidir (la firma de cuatro argumentos ya no está) y, al recargar, ya manda el borrador.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select to_regprocedure('public.revisar_pieza(text, bigint, text, text)') is null sin_vieja,                       -- true
       has_function_privilege('anon', 'public.revisar_pieza(text, bigint, text, text, text)', 'EXECUTE') anon_revisa, -- true
       has_function_privilege('authenticated', 'public.quitar_piezas_creadas(bigint[])', 'EXECUTE') quita,         -- true
       has_function_privilege('anon', 'public.quitar_piezas_creadas(bigint[])', 'EXECUTE') anon_quita,           -- false
       pg_get_functiondef('private.restaurar_piezas_plan(bigint[])'::regprocedure) like '%sin_creador%' creador; -- true
```

**Prueba de humo** (paso 8, con la campaña de prueba que pide aprobación):

1. **Armar las piezas comprometidas** (dos o más), pega el link de una y **Enviar a revisión**; después aprieta
   **Deshacer** en la barra: se quitan las otras y el aviso dice "Deshecho: armar N piezas comprometidas. Se quitaron
   N−1. Queda 1 pieza aprobada o en revisión."
   La que estaba en revisión sigue ahí.
2. **Compartir revisión con el cliente** → copia el enlace y ábrelo en una ventana privada. En el Radar, cambia el link
   de esa pieza (**Cambiar link**). En la ventana del cliente, **Aprobar**: dice "El borrador cambió mientras lo
   mirabas. Revisa el nuevo antes de decidir." y **Ver el borrador** ya abre el link nuevo. **Aprobar** otra vez:
   **Guardado**.
3. **Quitar** una pieza de un creador; en otra pestaña, quita a ese creador de la campaña; en la primera, **Deshacer**:
   "No se pudo deshacer: quitar el … de @…. Esa pieza no volvió: el creador ya no está en la campaña." y la pieza no
   aparece.

### Vuelta atrás

En el SQL Editor, en una transacción: `drop function public.quitar_piezas_creadas(bigint[]);` y
`drop function private.quitar_piezas_creadas(bigint[]);`; `drop function public.revisar_pieza(text, bigint, text, text,
text);` y volver a pegar `public.revisar_pieza` de `20261119152808_revision_publica.sql` (sección 4, con su `revoke`,
`grant` y `comment`); volver a pegar `private.restaurar_piezas_plan` de `20261130142846_borrador_y_papelera.sql`
(sección 3); después `delete from supabase_migrations.schema_migrations where version = '20261201144331';`. No se
pierde nada, pero la app de la v5 con S111 deja de poder deshacer "Armar" (la RPC no está) y la página del cliente no
guarda decisiones hasta volver el frontend a la versión de antes de S111.

## Contacto fuera de `ediciones` (S112)

**Migración:** `supabase/migrations/20261201144956_contactos_fuera_de_ediciones.sql` (SEG-1 de la auditoría del
2026-12-01, PRD v5.2 §2.3 y §5.5). Va después de `piezas_deshacer_y_revision` (S111) y necesita `historial` (S85), que
trae `private.campo_sensible`, `private.detalle_edicion` y `private.anotar`. pgTAP:
`supabase/tests/database/44_ediciones_sin_contacto.test.sql` (y `22_historial`, al día). Las Edge Functions `captura`
(BUG-9) y `admin-usuarios` (BUG-10) cambian otra vez y se despliegan en el paso 6, con las demás.

| Qué | Antes | Después |
|---|---|---|
| `private.campos_sensibles()` | no existe | la única lista de campos sensibles (RUT, teléfono, correo, dirección, envío, agente y la foto vieja); la app la repite en `CAMPOS_PERSONALES` y un Vitest las compara |
| `private.campo_sensible(text)` | lista literal (S85) | lee `campos_sensibles()`; misma respuesta. EXECUTE para `authenticated` y `service_role` (el check corre con el rol de quien escribe) |
| `public.ediciones` | acepta cualquier campo | check `ediciones_sin_contacto`: rechaza los campos sensibles (23514), también con la clave secreta |
| `public.guardar_contacto(text, jsonb, jsonb)` (y `private.guardar_contacto`) | no existe | el editor corrige RUT, teléfono, correo y dirección en `contactos` (cualquier miembro, solo esas cuatro columnas); devuelve la fila y lo de antes (Deshacer); con `esperado` no pisa lo que otro cambió; historial sin valores; marca `extra.corregido` (el importador ya no lo pisa). EXECUTE solo `authenticated` |
| `contactos` (políticas) | el equipo lee y agrega | igual: sin editar ni borrar por la API |

### Prevuelo (solo lectura)

```sql
select (select count(*) from public.ediciones where campo in ('agente', 'agente_email', 'agente_tel', 'codigo_postal',
          'correo', 'cp', 'depto', 'direccion', 'email', 'foto', 'nombre_ficha', 'rut', 'telefono')) sensibles, -- 0
       (select count(*) from public.ediciones) ediciones,
       to_regprocedure('public.guardar_contacto(text, jsonb, jsonb)') is null libre,                            -- true
       (select count(*) from pg_constraint where conname = 'ediciones_sin_contacto') check_ya;                  -- 0
```

**Si `sensibles` no es 0, igual se aplica** (revisión del 2026-12-02): con la v4 o `mejoras` publicadas el editor guarda
esas correcciones en `ediciones`, y el check las rechazaría (el CLI confirma cada archivo por separado: la v5 quedaría a
medias). Por eso `20261118191900_contactos_corregidos_a_contactos.sql` va **primera** en la v5: pasa la última corrección
de cada persona y campo a `contactos` (columna o `extra`, y `extra.corregido`) y borra esas filas; nada sale de la base.
Anota `sensibles` (solo el número): el push no muestra lo que devuelve la función; la Verificación de abajo lo revisa. Si hay fotos
viejas (`campo = 'foto'`), esa migración se detiene sin cambiar nada: antes, "Importar mis datos" las sube a Storage.

Lo que se vio el **2026-12-01** (producción con `main`, antes de la v4): `sensibles` 0, `ediciones` 0 filas en total,
`libre` true, `check_ya` 0; 27 migraciones. Solo conteos.

### Riesgo en la ventana

Entre el paso 5 y el 7 sigue publicada `mejoras`, cuyo editor guarda el teléfono, el correo, el RUT y la dirección como
filas de `ediciones`: quien corrija uno de esos en ese rato recibe "No se pudo guardar" (el check lo rechaza) y el valor
vuelve al de antes. Al recargar con la v5 lo vuelve a escribir y entra a `contactos`. Lo demás del editor (nombre,
comuna, nicho, tarifa) guarda igual. Ninguna fila existente cambia.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista después de `20261201144331_piezas_deshacer_y_revision.sql`.

### Verificación

```sql
select (select count(*) from pg_constraint where conname = 'ediciones_sin_contacto') check_ediciones,               -- 1
       has_function_privilege('authenticated', 'public.guardar_contacto(text, jsonb, jsonb)', 'EXECUTE') equipo,  -- true
       has_function_privilege('anon', 'public.guardar_contacto(text, jsonb, jsonb)', 'EXECUTE') anon,             -- false
       has_function_privilege('authenticated', 'private.guardar_contacto(text, jsonb, jsonb)', 'EXECUTE') directa, -- false
       private.campo_sensible('telefono') tel, private.campo_sensible('nicho') nicho,                             -- true, false
       (select count(*) from pg_policies where tablename = 'contactos' and cmd in ('UPDATE', 'DELETE')) editar;   -- 0
```

**Prueba de humo** (paso 8, con la cuenta `equipo` y un creador de prueba): **Editar plantilla**, escribe un teléfono
inventado y guarda; la ficha lo muestra y el Historial dice que se editó el teléfono, **sin el número**. **Deshacer**
lo vuelve al de antes. En el SQL Editor, solo conteos: `select count(*) from public.ediciones where campo = 'telefono';`
→ `0`.

Y lo que movió la primera migración (`mover_contactos_de_ediciones`): `select count(*) from public.ediciones where
private.campo_sensible(campo);` → `0`, y `select count(*) from public.contactos where extra ? 'corregido';` → cuántas
personas quedaron con algo corregido: `0` si `sensibles` era `0`; si no, menor o igual que `sensibles` (varias ediciones
del mismo campo cuentan una, y una última edición vacía no mueve nada).

### Las banderas de envío y correo (revisión del 2026-12-03)

Las listas usan `ficha_envio` y `tiene_email` de la planilla (`personas.extra`), y una corrección del editor no las
cambiaba: el creador corregido seguía "sin ficha" y fuera de los conteos, y un RUT corregido seguía como "inválido" por
el `rut_ok` de la planilla. `20261203133248_contactos_banderas_corregidas.sql` agrega a `contactos` dos columnas
calculadas, `ficha_envio` (RUT, dirección y teléfono con dato) y `tiene_email` (correo con dato), que valen solo para
quien tiene algo corregido (`extra.corregido`; `null` para los demás: nadie cambia de estado) y que `authenticated` lee;
la carga las trae y la app las pone encima de las de la planilla, y deja de usar `rut_ok` cuando el RUT se corrigió.
pgTAP: `52_contactos_banderas`. **Verificación:** `select count(*) from public.contactos where ficha_envio is not null;`
da lo mismo que `select count(*) from public.contactos where extra ? 'corregido';`. **Vuelta atrás:** `alter table
public.contactos drop column ficha_envio, drop column tiene_email;` (con la app anterior no hace falta: las columnas no
molestan).

### Vuelta atrás

En el SQL Editor, en una transacción:

```sql
drop function public.guardar_contacto(text, jsonb, jsonb);
drop function private.guardar_contacto(text, jsonb, jsonb);
alter table public.ediciones drop constraint ediciones_sin_contacto;
```

y volver a pegar `private.campo_sensible` de `20261118191946_historial.sql` (sección 2, con su lista literal) como
`create or replace function`; después `drop function private.campos_sensibles();` y `delete from
supabase_migrations.schema_migrations where version = '20261201144956';`. No se pierde nada: lo corregido sigue en
`contactos` (con su `extra.corregido`, que nada más lee). **Ojo:** el editor de la v5 deja de poder corregir datos de
contacto (la RPC ya no está) hasta volver a aplicarla; con la v4 o `mejoras` publicadas vuelven a ir a `ediciones`.

### Pasos de panel (dueño): el Magic Link, el comodín y el CAPTCHA

La parte de código de SEG-2 ya está en el repo; esto es lo que falta en los paneles (paso 9b; no depende de la
ventana). Ninguna clave va al chat, al repo ni a un PR.

1. **La plantilla del Magic Link** (SEG-2). El Radar no entra con enlaces por correo: la plantilla propia,
   `supabase/templates/enlace-magico.html`, no trae enlace ni código ("Para entrar al Radar, pídele a un admin que te
   mande un enlace"). La sube el mismo script de la v4, que ahora manda también `mailer_subjects_magic_link` y
   `mailer_templates_magic_link_content` (y vuelve a mandar invitación, recuperación y el SMTP, iguales):

   ```bash
   bash scripts/configurar-correo-produccion.sh --remitente <casilla>            # simula: muestra lo que cambiaría
   bash scripts/configurar-correo-produccion.sh --remitente <casilla> --aplicar  # copia sin secretos, aplica, verifica
   ```

   Pide el token de Supabase y la contraseña de aplicación de Google, sin mostrarlos (`docs/despliegue.md`, paso 7).
   **Verificar:** la salida termina en "Listo" con `ok` en `mailer_subjects_magic_link` y
   `mailer_templates_magic_link_content`; en el panel, **Authentication → Emails → Templates → Magic Link** muestra el
   asunto "Para entrar al Radar Von Raab, pídele un enlace a un admin" y ningún botón. **Vuelta atrás:**
   `--restaurar <copia.json>` con la copia que imprimió (una copia de la v4, sin el Magic Link, también sirve).
2. **Borrar el comodín de Redirect URLs** (SEG-2, `docs/despliegue.md` paso 2). **Authentication → URL Configuration
   → Redirect URLs:** que quede solo `https://von-radar.vercel.app/**` (y el dominio propio, si lo hay). Borra
   `https://von-radar-*-vonraab.vercel.app/**` y cualquier otra con `*` antes del `/**` final. **Verificar:** la lista
   no tiene otro `*`; el Site URL sigue siendo `https://von-radar.vercel.app`, sin barra al final.
3. **Encender el CAPTCHA** (SEG-3, `docs/despliegue.md` paso 6, en ese orden: primero la clave del sitio en Vercel y
   el redeploy, recién después el CAPTCHA en Supabase). **Verificar:** como dice ese paso (el widget en la pantalla de
   entrar, y entrar y "Cambiar mi contraseña" siguen andando).

## La sesión vive en la base: cerrada o vieja, no lee (S118)

**Revisión del 2026-12-02.** Dos cosas más que llegan con la v5: (1) la app saca con "Tu sesión se cerró: vuelve a
entrar." a quien la base ya no cuenta como miembro (`config_equipo` vuelve sin fila al entrar), en vez de dejarlo con el
Radar vacío; (2) `admin-usuarios` y `captura` preguntan lo mismo con la sesión de quien llama (`repo.sesionViva`) y
responden 401 si la base ya la cerró: Auth valida el token, pero no mira `sesion_dias`. Van en el despliegue del paso 6.

**Migración:** `supabase/migrations/20261202125914_sesion_en_la_base.sql` (PRD de seguridad, §2 puntos 5 y 8, en
`orden-archivos`). Va última, después de `contactos_fuera_de_ediciones` (S112); necesita `config_equipo.sesion_dias`
(S82, ya en producción con la v4). pgTAP: `supabase/tests/database/47_sesion_en_la_base.test.sql`. Con la revisión del
2026-12-02 cambian también la app (`arranque.js`) y las dos Edge Functions (paso 6).

| Qué | Antes | Después |
|---|---|---|
| `private.es_miembro()` | fila en `miembros` y aal2 si tiene código (S76) | lo mismo **y** que la sesión del JWT (`session_id`) siga en `auth.sessions`, sea suya, no haya pasado su `not_after` y no tenga más de `sesion_dias` días (hoy 30) desde `created_at`, con o sin "Mantener sesión". Misma firma, `security definer`, `search_path` vacío y permisos |
| Cerrar una sesión (Salir, cambiar la clave, eliminar a alguien, la limpieza diaria) | el JWT sigue leyendo hasta que vence (hasta 1 h) | corta al tiro, con el mismo JWT |
| Una sesión que se sigue renovando | lee para siempre | deja de leer a los `sesion_dias` días de creada |

### Prevuelo (solo lectura)

```sql
select (select count(*) from auth.sessions) sesiones,
       (select count(*) from auth.sessions
         where created_at < now() - make_interval(days => (select c.sesion_dias from public.config_equipo c where c.id)))
         se_cortan,                                                                                  -- quienes vuelven a entrar
       (select count(*) from auth.sessions where created_at is null) sin_fecha,                     -- 0
       (select c.sesion_dias from public.config_equipo c where c.id) sesion_dias;                   -- 30
```

Solo conteos: ni ids ni correos. `se_cortan` es cuántas sesiones se cierran el día de la salida (cada persona tiene
una por aparato). Si es más de lo que el dueño quiere, un admin sube **Ajustes → Seguridad → días de sesión** (hasta
90) **antes** de aplicar: la base usa ese mismo número. `sin_fecha` tiene que ser 0 (Auth siempre la pone); si no,
esas sesiones tampoco leen.

### Riesgo en la ventana

R5 del PRD de seguridad: **quien tenga una sesión creada hace más de `sesion_dias` (30) días vuelve a entrar** con
su clave (y su código, si tiene) apenas se aplica la migración, aunque `mejoras` siga publicada: es lo que Ajustes ya
promete ("Pasaron 30 días: vuelve a entrar"). Avísale al equipo antes de la ventana. Las demás sesiones no lo notan:
sus JWT traen `session_id` desde siempre. R6: depende de `auth.sessions`, una tabla de Auth que ya usa
`private.cerrar_sesiones` (S65).

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select pg_get_functiondef('private.es_miembro()'::regprocedure) ~ 'auth\.sessions' mira_sesion,       -- true
       (select p.prosecdef from pg_proc p where p.oid = 'private.es_miembro()'::regprocedure) definer,  -- true
       has_function_privilege('anon', 'private.es_miembro()', 'EXECUTE') anon;                         -- false
```

**Prueba de humo** (paso 8, con la cuenta `equipo`): entra en dos pestañas del mismo navegador y en una ventana
privada; las tres cargan los creadores. En la ventana privada, **Salir**. En las otras dos, todo sigue igual (es otra
sesión). Después, como admin, **Usuarios → Cambiar contraseña** a la cuenta `equipo`: sin recargar, en la pestaña
abierta, la base ya no le da nada: guardar algo da error y una ficha que no estaba cargada sale vacía, sin esperar
la hora que dura el JWT (antes de S118 seguía andando). Al recargar, pide entrar.

### Vuelta atrás

En el SQL Editor, volver a pegar `private.es_miembro()` de `20261110154349_segundo_factor_admins.sql` (sección 2) como
`create or replace function`, con su `comment on function`, y `delete from supabase_migrations.schema_migrations where
version = '20261202125914';`. No se pierde nada: no toca filas. Las sesiones que se cortaron no vuelven (ya no
estaban en el navegador o se cerraron por vieja): esas personas entran de nuevo con su clave.

## Contactos de a uno, con tope y registro (S119)

**Revisión del 2026-12-02:** `20261203124527_guardar_contacto_anota_la_lectura.sql` (la última de la v5). `guardar_contacto`
(S112) devuelve la ficha completa, así que ahora pasa primero por `private.contacto_de`: queda en "Contactos vistos" y
con el mismo tope (VR016). Al editor no lo frena (abrió la ficha antes). pgTAP: `51_guardar_contacto_anota`.

**Migración:** `supabase/migrations/20261202125936_contactos_de_a_uno.sql` (SB-07: el dueño dijo que sí el 2026-12-02;
PRD de seguridad, §2 puntos 4, 6 y 16, en `orden-archivos`). Va última, después de `sesion_en_la_base` (S118); necesita
`private.campos_sensibles()` (S112) y `private.es_miembro()`/`rol_actual()`. pgTAP:
`supabase/tests/database/48_contactos_de_a_uno.test.sql` (y `03_acceso` y `44_ediciones_sin_contacto`, que ahora leen
por la RPC). Sin Edge Functions; la app de la v5 ya lee por las RPC nuevas.

| Qué | Antes | Después |
|---|---|---|
| `contactos` para `authenticated` | `select` de toda la tabla (cualquier miembro baja todo en 7 pedidos) | `select` solo de `persona_id`, `tarifa`, `created_at` y `updated_at`; el RUT, el teléfono, la dirección, el correo y `extra` dan 42501, también para filtrar. Agregar (el alta) sigue igual; anon y la clave secreta (el importador), sin cambios |
| `public.contacto_de(text[])` (y `private.contacto_de`) | no existe | la ficha y el editor: la fila completa de hasta 20 personas, solo miembros. Anota cada persona en `private.lecturas_contacto` y, pasadas **200 personas distintas en la última hora**, VR016 sin devolver ni anotar nada |
| `public.contar_con_dato(text, text[])` | no existe (Auditoría y Kal.AI contaban con un HEAD a la tabla) | el mismo conteo, sin filas, solo de `rut`, `telefono`, `direccion` o `email` |
| `public.contactos_vistos(uuid, timestamptz)` | no existe | Más → Auditoría, solo admin: personas distintas leídas por día y en el período |
| `private.lecturas_contacto` | no existe | quién leyó a quién y cuándo (nunca el dato); RLS sin grants; pg_cron `limpiar-lecturas-contacto` (`50 4 * * *`) borra lo de más de 90 días |

### Prevuelo (solo lectura)

```sql
select grantee, privilege_type, count(*) columnas from information_schema.column_privileges
 where table_schema = 'public' and table_name = 'contactos' and grantee in ('anon', 'authenticated')
 group by 1, 2 order by 1, 2;                          -- authenticated con SELECT en las 9 columnas; anon, ninguna fila
select to_regclass('private.lecturas_contacto') is null libre,                       -- true
       to_regprocedure('public.contacto_de(text[])') is null rpc_libre,              -- true
       (select count(*) from cron.job where jobname = 'limpiar-lecturas-contacto') job_ya;   -- 0
```

Anota la primera consulta: es lo que deja la "Vuelta atrás". Solo catálogos: ninguna fila de `contactos`.

### Riesgo en la ventana

R7 del PRD de seguridad: **una pantalla que leía `contactos` directo.** En la v5 ninguna (el `grep` de `src/` está en
las notas del slice: la ficha, el editor, el alta, Auditoría y Kal.AI pasan por las RPC; la carga pide solo
`persona_id, tarifa` y las dos banderas calculadas, `ficha_envio` y `tiene_email`). Pero entre el paso 5 y el 7 sigue
publicada `mejoras`: su plantilla dice "No se pudieron cargar el celular, el mail, el RUT y la dirección", Auditoría y
Kal.AI "No se pudo contar", y **un alta a mano con datos de contacto no se guarda** (pide la fila de vuelta). Que
nadie dé de alta creadores en ese rato; al recargar con la v5 anda todo. Lo demás no cambia.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista última.

### Verificación

```sql
select array(select column_name::text from information_schema.column_privileges
              where grantee = 'authenticated' and table_schema = 'public' and table_name = 'contactos'
                and privilege_type = 'SELECT' order by 1) columnas,               -- {created_at,ficha_envio,persona_id,tarifa,tiene_email,updated_at}
       has_function_privilege('authenticated', 'public.contacto_de(text[])', 'EXECUTE') rpc,          -- true
       has_function_privilege('anon', 'public.contacto_de(text[])', 'EXECUTE') anon,                  -- false
       has_function_privilege('authenticated', 'public.contar_con_dato(text, text[])', 'EXECUTE') contar, -- true
       has_table_privilege('authenticated', 'private.lecturas_contacto', 'SELECT') registro,          -- false
       (select schedule from cron.job where jobname = 'limpiar-lecturas-contacto') job;               -- 50 4 * * *
begin; set local role authenticated; select rut from public.contactos limit 1; rollback;
                                                    -- ERROR: permission denied for table contactos (42501)
```

**Prueba de humo** (paso 8): con la cuenta `equipo`, abre la plantilla de un creador con RUT: la sección Contacto
muestra el RUT y la dirección como antes, y **Editar plantilla** dice "en la base:". Con la cuenta admin, **Más →
Auditoría**, elige a esa persona: **Contactos vistos** dice al menos 1 creador hoy. La **Salud de la base** y Kal.AI
("¿Qué me falta para poder despachar?") cuentan como antes. Un alta a mano con teléfono se guarda y su plantilla lo
muestra.

### Vuelta atrás

Solo la app de vuelta (`antes-de-v5`): `grant select on public.contactos to authenticated;` alcanza (la de `mejoras`
lee la tabla directo; las RPC y el registro pueden quedar). Para sacarla entera, en el SQL Editor, en una transacción:

```sql
grant select on public.contactos to authenticated;
select cron.unschedule('limpiar-lecturas-contacto');
drop function public.contacto_de(text[]);
drop function private.contacto_de(text[]);
drop function public.contar_con_dato(text, text[]);
drop function private.contar_con_dato(text, text[]);
drop function public.contactos_vistos(uuid, timestamptz);
drop function private.contactos_vistos(uuid, timestamptz);
drop function private.limpiar_lecturas_contacto();
drop table private.lecturas_contacto;
delete from supabase_migrations.schema_migrations where version = '20261202125936';
```

Se pierde el registro de quién vio qué (no hay otra copia). **Ojo:** la app de la v5 sin las RPC no muestra el contacto
en la plantilla ni cuenta en Auditoría y Kal.AI: sacarla entera va con la app de vuelta en `antes-de-v5`.

### Ajuste: sin tope en las campañas (2026-12-02)

**Migración:** `supabase/migrations/20261202132835_contactos_sin_tope_en_campanas.sql`, justo después de
`contactos_de_a_uno`. Pedido del dueño: quien trabaja con los contactos no se topa con barreras; el tope es para quien
recorre la base entera (una sesión robada). Solo redefine `private.contacto_de` (misma firma y permisos). pgTAP:
`49_contactos_sin_tope_en_campanas` (y `48_contactos_de_a_uno`, con los números nuevos).

| Qué | Con `contactos_de_a_uno` | Con el ajuste |
|---|---|---|
| Creadores de las campañas que la persona ve (`private.campanas_visibles()`, S81) | cuentan para el tope | **sin tope**, de a uno o en grupo; se anotan igual |
| Fuera de esas campañas | VR016 pasadas 200 personas distintas por hora | VR016 pasadas **2000** (el porqué del número, en la migración y en las notas del slice) |
| Admin | mismo tope | **sin tope**; se anota igual |
| Ids por llamada | hasta 20 | hasta 1000 (una campaña entera de una vez) |

**Prevuelo:** el de la sección de arriba. **Riesgo en la ventana:** ninguno nuevo (la app no cambia de llamada; solo el
texto del aviso, que casi nadie verá). **Aplicar:** en el mismo `db push`, última.

**Verificación:**

```sql
select pg_get_functiondef('private.contacto_de(text[])'::regprocedure) ~ 'campanas_visibles' en_campanas,  -- true
       pg_get_functiondef('private.contacto_de(text[])'::regprocedure) ~ 'v_fuera > 2000' tope;             -- true
```

**Prueba de humo** (paso 8): con la cuenta `equipo`, abre la plantilla de un creador de una campaña suya: el contacto
sale como siempre. Con la cuenta admin, **Más → Auditoría**: **Contactos vistos** lo cuenta.

**Vuelta atrás:** en el SQL Editor, volver a pegar `private.contacto_de` y su `comment on function` (los dos, el de
`public` también) de `20261202125936_contactos_de_a_uno.sql` (sección 3) como `create or replace function`, y `delete
from supabase_migrations.schema_migrations where version = '20261202132835';`. No toca filas: el registro queda.

## El diseño clásico se retira (2026-11-19)

Decisión del usuario: nadie usaba el "Diseño clásico" (A). Se quitó del código entero, también del build de pruebas:
todos ven el diseño de siempre (el que era B) y no hay cómo elegir otro. **Sin migración:** el diseño nunca estuvo en
la base (ninguna columna ni configuración lo guarda), solo en el navegador de cada persona (`radar_diseno_clasico`, y
antes `radar_diseno`), que el Radar borra solo al abrir.

**Cambio visible.** Ninguno para quien ya estaba en B (las capturas de las 15 vistas contra `origin/v5`, a 1280 y 390
px, en claro y en oscuro, salieron idénticas). Quien tuviera guardada otra elección en un navegador (producción sigue en
`main`, de antes de la v4) entra a este diseño sin aviso ni error.

**Prevuelo, riesgo y vuelta atrás.** No toca la base ni las Edge Functions: no hay prevuelo ni nada que aplicar en la
ventana. El riesgo es solo de pantalla y lo cubre la prueba de humo (punto 19). Volver atrás es volver a la etiqueta
`antes-de-v5` (paso 1), como el resto del front.

**Verificación (prueba de humo, punto 19).**

1. En una ventana privada, antes de entrar, en la consola: `localStorage.setItem('radar_diseno_clasico', '1')`. Entra
   con la cuenta `equipo`: abre el diseño de siempre (barra lateral, **Mi día**, **Clientes**), sin errores en la
   Consola, y `localStorage.getItem('radar_diseno_clasico')` da `null`.
2. Recarga: sigue igual.
3. Como admin, **Ajustes** no trae "Diseño clásico" y el menú tampoco.
