# Salida de las mejoras a producción (segundo despliegue)

El paso a paso para llevar la rama `mejoras` a producción. Va **después** de la v4 (`docs/salida-v4.md`): no se
empieza hasta que la v4 esté mergeada en `main`, con su prueba de humo hecha. Mismas reglas que la v4: lo hace el
**dev** (quien tiene la terminal y las cuentas de la agencia), con la CLI del repo (`npx supabase`, 2.120.0), las
migraciones antes del merge y siempre con `--dry-run` primero. Ninguna clave va a un chat, un PR ni un commit. Se hace
**en orden**; si un paso falla y su "Si falla" no lo resuelve, **detente**: el Radar sigue con la v4 mientras no hayas
mergeado.

- **Dev:** quien tiene la terminal y las cuentas de GitHub, Supabase y Vercel de la agencia.
- **Admin del Radar:** una persona con rol admin dentro del Radar.
- Cuánto toma: alrededor de 1 hora. La ventana (pasos 5 a 7) es corta y **no hace falta parar al equipo**: una
  migración solo quita permisos que ninguna pantalla usa y las otras dos cambian solo lo que devuelve la lista pública
  (ver "Riesgo en la ventana" de cada una en "Detalle de lo que cambia la base").

## Datos fijos

| Qué | Valor |
|---|---|
| Rama que se lleva a producción | `mejoras` (= `integracion-v4` + los paquetes de mejoras del 2026-11-18) |
| Etiqueta de vuelta atrás | `antes-de-mejoras` → el commit de `main` con la v4 ya mergeada (se crea en el paso 1) |
| Migraciones nuevas | **3**, en este orden: `20261118121443_permisos_minimos.sql`, `20261118122449_lista_publica_fecha_chile.sql` y `20261118133549_lista_publica_er_imposible.sql` |
| Edge Functions | `admin-usuarios`: solo cambió un comentario de `reglas.js` (JSDoc). **No hace falta desplegarla** (paso 6) |
| Vercel | cambia la CSP de `vercel.json` (fuentes propias: `font-src 'self'`, sin Google Fonts); llega sola con el merge |
| GitHub Actions | `ci.yml` junta `datos-personales` y `secretos` en un solo check, **`chequeos`**, y suma `npm run typecheck` y el chequeo del puente de pruebas; `supabase.yml` pasa a un solo job, **`Migraciones, seed y RLS`**; `merge-automatico.yml` exige `ci` y `chequeos`; Dependabot pasa a mensual |
| Producción hoy (prevuelo del 2026-11-18, solo lectura) | 27 migraciones, la última `20261110140035` (la v4 todavía no está). Con la v4 aplicada tienen que ser **38**, la última `20261117130347` |

## Resumen

| # | Paso | Quién | Cuándo |
|---|---|---|---|
| 0 | Requisitos y chequeo previo (solo lectura) | dev | antes |
| 1 | La etiqueta `antes-de-mejoras` y el PR `mejoras` → `main` | dev | antes |
| 2 | La CI del PR, toda en verde | dev | antes |
| 3 | Respaldo de la base antes de migrar | dev | antes, el mismo día |
| 4 | Prevuelo de las migraciones | dev | antes |
| 5 | **Ventana:** aplicar las migraciones y verificar | dev | ventana |
| 6 | **Ventana:** Edge Functions (no se despliega nada) | dev | ventana |
| 7 | **Ventana:** mergear a mano (merge commit) y esperar a Vercel | dev | ventana |
| 8 | Prueba de humo | admin del Radar + dev | después |
| 9 | Vigía, respaldo y los PR abiertos | dev | después |
| 10 | Respaldo con rol propio (opcional, otro día) | dev | después |
| 11 | Cierre | dev | al final |
| — | [Cuándo volver atrás](#cuándo-volver-atrás) y [vuelta atrás](#vuelta-atrás) | dev | si hace falta |

---

## Antes del día

### 0. Requisitos y chequeo previo

**Quién:** dev.

1. **La v4 en producción**, con los pasos 13 (prueba de humo) y 15 (vigía y respaldo) de `docs/salida-v4.md` en verde.
   Si no, no sigas.
2. **El mismo computador y accesos de la v4** (`docs/salida-v4.md`, paso 0, puntos 1 a 4 y 7): Node 24, el repo, `gh`
   con permiso de escritura y `npx supabase link --project-ref fxnohhtyhchxvjhpedzd`. En una carpeta nueva:

   ```bash
   git clone https://github.com/von-raab/von-radar.git radar-mejoras
   cd radar-mejoras
   git switch mejoras
   npm ci
   npx supabase --version        # 2.120.0 (si dice 3.x, detente: docs/salida-v4.md, advertencia de la CLI 3.0)
   npx supabase link --project-ref fxnohhtyhchxvjhpedzd
   ```

3. **Chequeo de la base (solo lectura).** Supabase → **SQL Editor**:

   ```sql
   select (select count(*) from supabase_migrations.schema_migrations) migraciones,
          (select max(version) from supabase_migrations.schema_migrations) ultima;
   ```

   Tiene que dar `38` y `20261117130347` (la v4 entera, nada más). Si no, **detente**: la base no es la que se ensayó.
   `npx supabase migration list --linked` tiene que mostrar solo `20261118121443`, `20261118122449` y `20261118133549` con
   la columna Remote vacía.

### 1. La etiqueta `antes-de-mejoras` y el PR `mejoras` → `main`

**Quién:** dev.

```bash
git fetch origin
git merge-base --is-ancestor origin/main origin/mejoras && echo "main está dentro de mejoras"
git tag antes-de-mejoras origin/main && git push origin antes-de-mejoras
gh pr list -R von-raab/von-radar --head mejoras --base main --state open
```

- Si `merge-base` no imprime nada: llegó algo a `main` después de la v4 (por ejemplo un PR de Dependabot). Tráelo a
  `mejoras` con un merge en una rama aparte, CI en verde, y vuelve a este paso.
- Si **no hay** PR, créalo:

  ```bash
  gh pr create -R von-raab/von-radar --base main --head mejoras \
    --title "Mejoras después de la v4" --body-file - <<'EOF'
  Lleva la rama mejoras a main (segundo despliegue, después de la v4).
  Trae 3 migraciones (permisos mínimos, la lista pública con la fecha de Chile y sin ER imposible): se aplican a
  producción ANTES del merge. admin-usuarios solo cambia un comentario.
  Paso a paso, verificación y vuelta atrás: docs/salida-mejoras.md.
  EOF
  ```

- **Verificar:** `gh pr view <n> -R von-raab/von-radar --json mergeable,baseRefName,headRefName` → `MERGEABLE`, `main`,
  `mejoras`. Anota el número (`<n>`) y el último commit:
  `HEAD=$(gh pr view <n> -R von-raab/von-radar --json headRefOid --jq .headRefOid); echo "$HEAD"`.

### 2. La CI del PR, toda en verde

**Quién:** dev. Como en `docs/salida-v4.md`, paso 5 (re-run completo si alguna corrida quedó sin partir). El PR toca
`supabase/`, así que también corre `supabase.yml`.

**Verificar:** `gh pr checks <n> -R von-raab/von-radar` muestra en **pass**:

- `chequeos` (datos personales y detector de claves; reemplaza a `datos-personales` y `secretos` de la v4);
- `ci` (lint, **typecheck**, unitarios, el chequeo del puente de pruebas, los dos builds y los E2E de Playwright con 2
  workers);
- `Migraciones, seed y RLS` (el único job de `supabase.yml`: migraciones, pgTAP —incluidos `19_privilegios_por_defecto`
  y `20_rol_respaldo`—, importador y respaldo con restauración).

Nada en rojo ni pendiente. **Si falla:** `gh run view <id> -R von-raab/von-radar --log-failed`. Los E2E de las mejoras
se escribieron sin poder correrlos (sin Docker ni Actions): es esperable que alguno falle la primera vez. Se arregla en
una rama desde `mejoras` y se vuelve a este paso. **No se mergea con nada en rojo.**

**Si un E2E se cuelga en un `reload`/`goto`:** ningún spec necesitó cambio propio; `recargarAlDia` (`pruebas/radar.mjs`,
la usan cerrar-campana, no-acepto-y-quitar, s32, s35, s36, s38, s55 y s68) ahora espera los guardados
(`esperarGuardados`) antes de recargar. Mira si el test navega tras editar sin esperarlos con un oyente de `dialog`
activo que no acepta el `beforeunload` de B (sin oyente Playwright lo acepta solo; E4b y E4c lo manejan a propósito).
Desde el aviso con un guardado que falló, B también pregunta después de un guardado fallido (un `page.route` con 500 o
un abort) hasta que se guarda bien: de los specs que provocan fallas, solo E4c tiene un oyente de `dialog`.

> El merge automático que está en `main` (el de la v4) exige `datos-personales` y `secretos`, que este PR ya no tiene:
> **nunca va a mergear este PR solo**. Por eso el paso 7 es a mano. No le pongas `automerge`.

### 3. Respaldo de la base antes de migrar

**Quién:** dev. Igual que `docs/salida-v4.md`, paso 6 (`gh workflow run respaldo-semanal.yml … --ref main`, esperar en
verde, anotar el id del artefacto `respaldo-<id>`). Es el respaldo de antes de las mejoras.

- **Si falla: no sigas** (las causas y arreglos, en ese mismo paso de la v4). El cambio a un rol propio para el
  respaldo (paso 10) se hace **después**, nunca en este día antes de migrar.

### 4. Prevuelo de las migraciones

**Quién:** dev. Corre las tres consultas del prevuelo de [Permisos mínimos en la base](#permisos-mínimos-en-la-base)
(solo catálogos) y compáralas con "Lo que se vio el 2026-11-18" de esa sección. Además, con la v4 ya aplicada, la
consulta 1 tiene que listar **14** secuencias (se suma `responsables_id_seq`), todas `i`. Corre también el prevuelo de
[Lista pública con la fecha de Chile](#lista-pública-con-la-fecha-de-chile): con la v4 aplicada, `version_fundidos` da
`true` y `usa_utc` da `true`. Y el de [Lista pública sin ER imposible](#lista-pública-sin-er-imposible): `ya_filtra` da
`false` y los conteos se parecen a los de esa sección. Si algo difiere, **detente**.

Y justo antes del paso 5, el mismo día (revisión del 2026-12-02): `permisos_minimos` borra estas ocho políticas por su
nombre, sin `if exists`. Si alguien cambió una en el panel, el push se corta a mitad de camino (42704). Tiene que dar
vacío (`null`); si nombra alguna, **detente** y averigua qué se cambió:

```sql
select
  (select string_agg(x.n, ' | ') from unnest(array[
    'contactos: miembros editan', 'contactos: miembros borran', 'despachos: miembros agregan',
    'despachos: miembros editan', 'despachos: miembros borran',
    'cuentas: solo admin corrige el usuario', 'cuentas: miembros agregan a personas manuales',
    'cuentas: miembros agregan redes sin cifras'
    ]) x(n) where not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.policyname = x.n)) politicas_que_faltan;
```

---

## La ventana

No hace falta avisar al equipo ni parar el trabajo (ver "Riesgo en la ventana" de las secciones de las tres migraciones). Igual
hazla en un horario tranquilo y sin crear usuarios mientras dura.

### 5. Aplicar las migraciones

**Quién:** dev.

```bash
npx supabase db push --linked --dry-run
```

**Tiene que listar exactamente tres, en este orden** (y ninguna otra):

```
20261118121443_permisos_minimos.sql
20261118122449_lista_publica_fecha_chile.sql
20261118133549_lista_publica_er_imposible.sql
```

Si lista otra, ninguna, o dice *"Found local migration files to be inserted before the last migration on remote
database"*: **detente** (paso 0.3). No uses `--include-all` ni `migration repair`. Si la lista es exacta:

```bash
npx supabase db push --linked
```

**Verificar:**

1. `npx supabase migration list --linked`: `20261118121443`, `20261118122449` y `20261118133549` con Local y Remote; en
   el SQL Editor, `select count(*) from supabase_migrations.schema_migrations;` → `41`.
2. La "Verificación" de [Permisos mínimos en la base](#permisos-mínimos-en-la-base), puntos 1 a 3 (el 4 va en la prueba
   de humo, paso 8).
3. La "Verificación" de [Lista pública con la fecha de Chile](#lista-pública-con-la-fecha-de-chile), puntos 1 y 2 (el 3
   va en la prueba de humo, paso 8).
4. La "Verificación" de [Lista pública sin ER imposible](#lista-pública-sin-er-imposible), puntos 1 y 2 (el 3 va en la
   prueba de humo, paso 8).

**Si falla:** la salida dice el error. `npx supabase migration list --linked` dice cuáles quedaron aplicadas (columna Remote);
no la vuelvas a correr a ciegas ni edites el historial. Lo más probable es que una política que borra no exista con ese
nombre (el prevuelo 2 lo revisa). No mergees: la v4 sigue andando. Corrige con una migración nueva por PR hacia
`mejoras`, CI, y vuelve a este paso.

### 6. Edge Functions

**Quién:** dev. **No se despliega nada.** Entre la v4 y `mejoras`, `supabase/functions/` solo cambia un comentario
JSDoc de `admin-usuarios/reglas.js` (el paquete typecheck-de-calculo); el código que corre es el mismo. Como el PR toca
`supabase/functions/`, el merge automático pediría la etiqueta `migraciones-aplicadas`: igual se mergea a mano (paso 7)
y la etiqueta se pone para dejar constancia.

- Si aun así quieres dejar la función publicada igual al repo: después del paso 5,
  `npx supabase functions deploy admin-usuarios --project-ref fxnohhtyhchxvjhpedzd` (con `--use-api` si pide Docker) y
  `npx supabase functions list --project-ref fxnohhtyhchxvjhpedzd` → `ACTIVE`, versión una más alta. No cambia nada
  para nadie.

### 7. Mergear y esperar a Vercel

**Quién:** dev, a mano y con **merge commit** (nunca squash ni rebase: `.gitleaksignore` nombra commits de la historia
por su hash y la historia de cada paquete se conserva). Antes, en Vercel → `von-radar` → **Deployments**, anota el
despliegue de **Production** de ahora (el de la v4): es al que se vuelve si hace falta.

```bash
gh pr edit <n> -R von-raab/von-radar --add-label migraciones-aplicadas
gh pr merge <n> -R von-raab/von-radar --merge --match-head-commit "$HEAD"
```

No borres la rama `mejoras`.

**Verificar:**

1. `gh pr view <n> -R von-raab/von-radar --json state,mergeCommit --jq '.state + " " + .mergeCommit.oid'` → `MERGED`
   y el commit del merge (anótalo).
2. Vercel → el despliegue de Production de ese commit en **Ready**.
3. Desde la terminal:

   ```bash
   curl -sI https://von-radar.vercel.app | head -1                                         # HTTP/2 200
   curl -sI https://von-radar.vercel.app | grep -i '^content-security-policy' | grep -c "font-src 'self'"   # 1
   curl -sI https://von-radar.vercel.app | grep -ci 'fonts.googleapis'                     # 0
   ```

4. La CI de `main`: `gh run list -R von-raab/von-radar --branch main -L 4` → `CI` y `supabase` en verde.

**Si falla:** `--match-head-commit` rechazado → llegó un commit nuevo al PR: vuelve al paso 2 con ese commit (la base ya
está migrada y la v4 sigue andando sobre ella sin problema). Build de Vercel en rojo → producción sigue con la v4; mira el
log y corrige con un PR, o deja la v4 (no hay nada que deshacer en la base).

---

## Después de la ventana

### 8. Prueba de humo

**Quién:** admin del Radar, con el dev al lado, en una **ventana privada** y con las herramientas del navegador abiertas
(pestañas Consola y Red). Pide a una persona del equipo que recargue y haga los puntos marcados "(equipo)".

1. **Arranque y fuentes:** entra como admin. El Radar abre sin errores en la Consola (ninguno de CSP). En Red, filtra
   por `font`: las fuentes llegan de `von-radar.vercel.app/assets/…woff2`; nada de `fonts.googleapis.com` ni
   `fonts.gstatic.com`. Los títulos se ven en Barlow Condensed, como antes.
2. **Contactos a pedido (equipo):** en **Creadores**, abre la plantilla de un creador con datos de contacto: la sección
   **Contacto** dice "Cargando…" un instante y después muestra la ficha de envío. **Editar plantilla**: "en la base:"
   se llena después de "Buscando lo que tiene la base…". En Red, el pedido a `/rest/v1/contactos` del arranque trae
   solo `persona_id,tarifa`.
3. **Despachos solo admin:** el admin abre **Más → Seguimiento de despacho** y ve las planillas. (equipo) En Red, la
   carga no pide `/rest/v1/despachos`.
4. **Permisos mínimos (equipo):** el punto 4 de la "Verificación" de [Permisos mínimos en la
   base](#permisos-mínimos-en-la-base): alta de un creador de prueba con teléfono, abrir su ficha, agregarle una red o
   editar su link. Como admin: corregir el usuario de una red. El creador de prueba lo borra después un admin.
5. **Auditoría (admin):** **Más → Auditoría** muestra los conteos de teléfono, RUT y dirección (no en 0 si la base los
   tiene).
6. **Crear campaña:** el pie y la nota "Cómo se calcula" citan los valores de **Ajustes y fórmulas** y la línea
   "Referencia de alcance". En **Ajustes** (admin) aparece "Alcance por pieza según tamaño". **No guardes cambios de
   prueba en Ajustes**: es la configuración real del equipo.
7. **Cerrar campaña:** en una campaña armada en el Radar que ya terminó, **Cerrar campaña** → aviso con **Deshacer** →
   **Deshacer** (vuelve a abierta). No cierres campañas reales que el equipo siga usando.
8. **Páginas públicas:** abre en otra ventana privada un enlace público vigente (lista o reporte): abre igual que antes,
   y en Red no baja ningún `supabase-*.js`. `https://von-radar.vercel.app/p/lista/<un texto inventado>` dice "Enlace no
   válido". Si hay un enlace de lista, "Propuesta del" muestra el día de Chile (punto 3 de la verificación de
   [Lista pública con la fecha de Chile](#lista-pública-con-la-fecha-de-chile)), y un creador con ER de 100 % o más
   dice "Engagement —" en la lista y "a revisar" en el Radar (punto 3 de la verificación de [Lista pública sin ER
   imposible](#lista-pública-sin-er-imposible)).
9. **Reporte final:** de una campaña con resultados, **Imprimir / PDF** muestra la vista previa sin media página en blanco y el
   **.pptx** se descarga y abre.
10. **Celular:** con el teléfono o la vista móvil del navegador (390 px), Clientes con la columna del nombre fija y los
    botones de la campaña cómodos al tacto.
11. **Salir:** con una propuesta de Scouting recién editada, **Salir** guarda antes de salir (al volver a entrar, la
    propuesta tiene el último cambio).
12. **Cerrar con un cambio que no se guardó:** abre (o guarda) una propuesta de Scouting de prueba, no la de un cliente.
    En las herramientas del navegador, pestaña Red, cambia "Sin limitación" por **Sin conexión**. Cambia el nombre de
    la campaña en el brief: al segundo la barra de guardado dice "Sin conexión: no se guardó la propuesta. Haz clic
    aquí para reintentar". Intenta recargar (F5) o cerrar la pestaña: el navegador pregunta si quieres salir → elige
    **quedarte** (sin red, la página no volvería a cargar). Vuelve a **Sin limitación**: la barra dice "Sin guardar: la
    propuesta. Haz clic aquí para reintentar" y, al rato, **Guardado** (Scouting vuelve a guardar solo). Recarga: **ya
    no pregunta**, y la propuesta tiene el cambio. Antes de las mejoras, con el guardado fallido no preguntaba y el
    cambio se perdía.
13. **Reintentar y Guardar con la propuesta abierta:** con la misma propuesta de prueba abierta, pon otra vez **Sin
    conexión** y cambia el brief. Haz clic en el aviso de la barra: lo vuelve a intentar (sin red, vuelve a decir lo
    mismo). Aprieta **Guardar propuesta**: la nota dice "La propuesta no quedó guardada." (antes creaba otra propuesta
    igual). Vuelve a **Sin limitación**: al rato, **Guardado**. Aprieta otra vez **Guardar propuesta**: la nota dice
    "Guardada. … Para empezar otra, aprieta Limpiar.", y en **Propuestas guardadas** hay una sola con ese nombre.

- **Si falla:** anota la pantalla y el paso; mira [cuándo volver atrás](#cuándo-volver-atrás). Un problema de un solo
  paquete se corrige con un PR, sin volver atrás todo.

### 9. Vigía, respaldo y los PR abiertos

**Quién:** dev.

```bash
gh workflow run vigilancia-produccion.yml -R von-raab/von-radar --ref main
gh workflow run respaldo-semanal.yml -R von-raab/von-radar --ref main
gh run list -R von-raab/von-radar -L 3
gh run watch <id de la vigía> -R von-raab/von-radar --exit-status
gh run watch <id del respaldo> -R von-raab/von-radar --exit-status
```

- **Verificar:** los dos en verde. Desde las mejoras, la vigía además abre sin sesión `/p/lista/<token inventado>` y
  `/manual.html` (`docs/runbook.md` §7); el monitor externo gratuito de esa sección se configura si todavía no está.
- **PR abiertos con `automerge`:** desde este merge, el merge automático exige `chequeos`. Un PR cuya CI corrió con el
  `ci.yml` de antes no lo tiene y un Re-run no lo agrega: dale un push nuevo (por ejemplo, un merge de `main`).
  Dependabot pasa a abrir sus PR una vez al mes, agrupados.

### 10. Respaldo con rol propio (opcional, otro día)

**Quién:** dev, **no** el mismo día de la migración. Ver [Respaldo con rol propio](#respaldo-con-rol-propio): cambia el
secreto `SUPABASE_DB_URL` a un rol que solo lee. No toca la app.

### 11. Cierre

**Quién:** dev.

1. `npx supabase logout` y `gh auth logout` si el computador no es tuyo.
2. **Documentos al día** (un PR de docs): `docs/runbook.md` anexo A (la migración ya está en producción), `CLAUDE.md`
   ("Plan vigente": las mejoras están en producción) y, si se hizo el paso 10, `docs/operacion.md`.
3. Avísale al equipo y al dueño que terminó.

---

## Cuándo volver atrás

| Señal | Qué hacer |
|---|---|
| El paso 2 o el 3 no quedan en verde | No empieces. No hay nada que deshacer |
| El paso 5 falla | No mergees. La v4 sigue andando. Paso 4 y "La base", abajo |
| Después del paso 7 el Radar no carga para nadie y no se arregla en 10 minutos | "El frontend", abajo |
| Una pantalla falla con "permission denied" (42501) | "La base": no es motivo para volver atrás el frontend |
| Un paquete puntual falla (por ejemplo, la ficha no trae el contacto) | Un PR que lo corrija; si es grave, "El frontend" |

## Vuelta atrás

**El punto de partida es la etiqueta `antes-de-mejoras`** (el `main` con la v4). La base no tiene "down", pero no hace
falta: la v4 funciona igual sobre la base con `permisos_minimos` (no usa nada de lo que quita).

**El frontend (Vercel).** Vercel → `von-radar` → **Deployments** → el despliegue de Production que anotaste en el paso 7
(el de la v4) → **⋯ → Instant Rollback** → **Confirm Rollback**. Verifica que el Radar abre. Mientras dure, Vercel no
publica los merges nuevos de `main`: arregla con un PR (por ejemplo `git revert -m 1 <commit del merge>` en una rama
nueva) y, ya en `main`, en Vercel → la tarjeta de Production → **Manage** → el despliegue nuevo → **Confirm**. Ojo:
volver a la v4 vuelve a pedir las fuentes a Google, con la CSP de la v4 (que las permite): está bien.

**Las Edge Functions.** Nada (no se desplegó nada en el paso 6). Si se desplegó `admin-usuarios`, no hace falta
volverla: es el mismo código.

**La base.** Corregir hacia adelante: una migración nueva por PR, con CI, aplicada como en el paso 5. Por ejemplo, una
función nueva sin su `grant execute` (falla con 42501) se arregla con ese grant; reponer las políticas de contactos o
despachos, con las de `20261014135548_esquema_base_y_rls.sql`. El respaldo del paso 3 es el último recurso, siempre en un
proyecto nuevo (`docs/salida-v4.md`, "Vuelta atrás general", "La base").

**El respaldo con rol propio (paso 10).** La vuelta atrás está en su sección: volver a poner la URI de `postgres` en
`SUPABASE_DB_URL`.

Nunca: `npx supabase db reset --linked`, `db push --include-seed`, `npx supabase config push` ni editar a mano el
historial de migraciones.

---

# Detalle de lo que cambia la base

## Permisos mínimos en la base

**Migración:** `supabase/migrations/20261118121443_permisos_minimos.sql`. Solo quita permisos; no toca datos ni
columnas, y ninguna pantalla usa lo que quita.

| Qué | Antes | Después |
|---|---|---|
| Función nueva que crea `postgres` (en `public` o `private`) | nace con EXECUTE para `anon` y `authenticated` (por PUBLIC y por los privilegios por defecto de `public`) | nace sin EXECUTE para nadie salvo su dueño: cada migración escribe su `grant execute` |
| Tabla o secuencia nueva en `public` | nace con TRUNCATE/REFERENCES/TRIGGER (tablas) y UPDATE (secuencias) para `anon` y `authenticated` | nace sin nada para ellos |
| Las 13 secuencias de `public` | `anon=w`, `authenticated=w` (setval) | nada para `anon` ni `authenticated`. Todas son de columnas identity: los INSERT siguen andando |
| `contactos` | el equipo lee, agrega, edita y borra (también en masa) | lee y agrega (el alta manual) |
| `despachos` | el equipo lee, agrega, edita y borra | solo lee (los escribe el importador) |
| `cuentas` | 2 políticas de INSERT y 2 de UPDATE (la de "solo admin corrige el usuario" no frenaba nada) | una por comando; el freno al cambio de usuario sigue siendo el trigger `cuentas_normalizar` |

Las RPC de las páginas públicas (`confirmar_lista`, `enlace_publico_estado`, `enviar_formulario`, `formulario_publico`,
`lista_publica`, `reporte_publico`, `responder_lista`) siguen abiertas a `anon` por su GRANT explícito. Borrar una
persona manual sigue llevándose su contacto en cascada y dejando sus despachos sin persona.

### Prevuelo (solo lectura)

En el SQL Editor de producción. Ninguna consulta lee filas de personas: solo catálogos.

```sql
-- 1. Las secuencias de public: todas tienen que ser de una columna identity (deptype 'i'). Si alguna sale '-' o 'a'
--    (serial), DETENTE: quitarle el permiso rompería los INSERT de esa tabla. Pide que la migración la excluya.
select c.relname, coalesce((select d.deptype::text from pg_depend d where d.objid = c.oid
         and d.classid = 'pg_class'::regclass and d.refclassid = 'pg_class'::regclass and d.deptype in ('i', 'a')), '-') as tipo
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'S' order by 1;

-- 2. Las políticas que la migración borra tienen que existir con estos nombres (si no, el db push falla y no aplica nada).
select tablename, policyname, cmd from pg_policies
 where schemaname = 'public' and tablename in ('contactos', 'despachos', 'cuentas') order by 1, 3, 2;

-- 3. Lo que anon puede ejecutar en public hoy: las 7 RPC públicas y ninguna más.
select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE') order by 1;
```

Lo que se vio el **2026-11-18** (producción con las 27 migraciones de `main`, antes de la v4):

1. 13 secuencias, **todas `i`** (identity). Con la v4 se suma `responsables_id_seq`, también identity (en local: 14, todas `i`).
2. `contactos`: leen, agregan, editan, borran. `despachos`: leen, agregan, editan, borran. `cuentas`: leen, "agregan a
   personas manuales", "agregan redes sin cifras", "editan audiencia manual y link", "solo admin corrige el usuario",
   "borran las de personas manuales". Son los nombres que espera la migración.
3. Las 7 RPC públicas, ninguna más.
4. Privilegios por defecto de `postgres` en `public`: funciones `anon=X, authenticated=X`, tablas `anon=Dxtm,
   authenticated=Dxtm`, secuencias `anon=w, authenticated=w`. Es lo que la migración quita. (Los de `storage` no se tocan.)

**Antes del push, en el repo:** que ninguna migración de `mejoras` posterior a `20261118121443` cree una función sin su
`grant execute` (desde esta migración nace cerrada). El pgTAP `19_privilegios_por_defecto` y los demás lo cubren en la
CI; si una política usa un helper nuevo de `private` sin `grant execute … to authenticated`, sus pgTAP fallan con 42501.

### Riesgo en la ventana

**Bajo.** Entre el `db push` y el merge, ni la versión publicada (la v4) ni la de `mejoras` editan o borran contactos o
despachos, ni agregan despachos (`src/datos` solo inserta contactos en el alta, `guardarAltas`), y ninguna depende de
la política "solo admin corrige el usuario". El `drop policy`/`create policy` toma un bloqueo exclusivo de un instante
sobre `contactos`, `despachos` y `cuentas`: una escritura que coincida espera milisegundos. El importador usa la clave
secreta (salta la RLS) y `enviar_formulario` es security definer: no cambian. La migración se puede aplicar antes del
merge sin avisar al equipo.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # tiene que listar 20261118121443_permisos_minimos.sql, 20261118122449_lista_publica_fecha_chile.sql y 20261118133549_lista_publica_er_imposible.sql
npx supabase db push --linked
```

### Verificación

1. Repite las consultas 1 a 3 del prevuelo: (1) las secuencias ya no dan nada; mírala con
   `select relname, relacl from pg_class where relkind = 'S' and relnamespace = 'public'::regnamespace;` (solo `postgres`
   y `service_role`); (2) `contactos` queda con leen y agregan, `despachos` con leen, `cuentas` con leen, agregan,
   editan audiencia manual y link, borran las de personas manuales; (3) siguen las 7.
2. Los privilegios por defecto no nombran a `anon` ni a `authenticated` (tiene que dar 0):
   ```sql
   select count(*) from pg_default_acl d, aclexplode(d.defaclacl) a
    where d.defaclrole = 'postgres'::regrole and d.defaclnamespace in (0, 'public'::regnamespace)
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole);
   ```
3. **Advisors → Performance Advisor** (o `npx supabase db advisors --linked --type performance`): ya no aparece
   `multiple_permissive_policies` en `cuentas`. El **Security Advisor** muestra los mismos avisos esperados que antes
   (`docs/runbook.md` §9): esta migración no suma ninguno.
4. En el Radar, con una cuenta `equipo`: dar de alta un creador de prueba con teléfono (se guarda), abrir su ficha (se
   ve el contacto) y agregarle una red o editar su link (se guarda). Con una cuenta admin: corregir el usuario de una
   red (se guarda). Un enlace público de lista o reporte abre. El creador de prueba lo borra después un admin desde
   Supabase (Table Editor → `personas`, la fila `man:…`): su contacto se va en cascada.

### Vuelta atrás

No hace falta volver atrás por la app: nada de lo que quita lo usa una pantalla. Si apareciera algo que sí lo necesita
(por ejemplo, una función nueva sin su GRANT, que falla con "permission denied for function", 42501), el arreglo es una
migración nueva con ese `grant execute`, no un rollback. Para reponer lo de contactos y despachos (solo si una pantalla
nueva lo necesitara), una migración con las políticas de la base (`20261014135548_esquema_base_y_rls.sql`, sección
"Tablas de trabajo con CRUD completo para miembros").

## Respaldo con rol propio

**Migración:** ninguna. Es un cambio a mano en la base y en un secreto de GitHub: crear el rol `respaldo` (solo lee,
con `bypassrls`) y poner su URI en `SUPABASE_DB_URL`. No va en una migración porque la clave no puede ir al repo. El paso
a paso, con su vuelta atrás y la checklist, está en `docs/operacion.md`, "Un rol propio para el respaldo". El workflow
`respaldo-semanal.yml` no cambia. El pgTAP `20_rol_respaldo` (sí entra con `mejoras`) prueba ese mismo rol en la CI.

**Cuándo:** después de la v4 y fuera de la ventana entre `db push` y merge de cualquier despliegue (el respaldo de antes
de migrar tiene que salir con un secreto que ya se sabe que anda). Conviene con Actions andando, para hacer la última
verificación (un **Run workflow** del respaldo) el mismo día.

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos, ninguna fila de personas.

```sql
select
  (select row(rolsuper, rolcreaterole, rolbypassrls)::text from pg_roles where rolname = current_user) as yo,
  (select string_agg(r.rolname || ' admin=' || m.admin_option, ', ') from pg_auth_members m
     join pg_roles r on r.oid = m.member where m.roleid = 'pg_read_all_data'::regrole) as miembros_pg_read_all_data,
  (select count(*) from pg_roles where rolname = 'respaldo') as existe_respaldo,
  current_setting('password_encryption') as cifrado_claves,
  (select string_agg(n.nspname, ', ') from pg_namespace n, aclexplode(n.nspacl) a
    where a.grantee = 0 and a.privilege_type = 'CREATE') as esquemas_donde_todos_crean,
  (select string_agg(n.nspname || '.' || c.relname || ' ' || a.privilege_type, ', ')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) a
    where a.grantee = 0 and a.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
      and n.nspname not in ('pg_catalog', 'information_schema')) as tablas_donde_todos_escriben;
```

Lo que se vio el **2026-11-18**:

- `yo` = `(f,t,t)`: el SQL Editor corre como `postgres`, que no es superusuario pero tiene `createrole` y `bypassrls`
  (sin `bypassrls` no podría crear un rol con `bypassrls`) y es miembro de `pg_read_all_data` con `admin=true` (sin eso
  no podría darlo). Si cambia, **detente**: el paso 1 fallaría.
- `existe_respaldo` = 0 (si sale 1, alguien ya lo creó: revisa sus atributos con la primera consulta de la
  verificación antes de seguir). `cifrado_claves` = `scram-sha-256`, lo que pide Supavisor.
- Nadie crea en ningún esquema por ser PUBLIC; la única tabla que todos pueden tocar es `cron.job_run_details DELETE`
  (de Supabase, dueño `supabase_admin`: no se cambia como `postgres`). Por eso el rol puede borrar el historial de
  `pg_cron`; está dicho en `docs/operacion.md`. Si aparece otra, anótala ahí antes de seguir.
- Ninguna función `security definer` que pueda llamar cualquiera en `public`, `private`, `auth`, `cron`, `storage` ni
  `extensions`: el rol no hereda nada que escriba por esa vía.
- Postgres 17.11; 47 tablas en `public`, `private` y `auth`, 36 con RLS (las que obligan a `bypassrls`).

### Riesgo en la ventana

**Ninguno para la app**: el Radar no usa `SUPABASE_DB_URL` ni el rol. Lo único que cambia de dueño es el respaldo
semanal. Si el secreto queda mal (usuario o clave), el respaldo termina en **rojo** con un error de conexión y no se
hace: por eso la checklist prueba la URI desde la terminal (`respaldo.sh contar`) antes de cargarla en GitHub, y la
vuelta atrás es volver a poner la URI de `postgres`. Si Supavisor no reconociera `respaldo.<ref>` (no está probado
contra producción: Supavisor busca la clave con `pgbouncer.get_auth`, que existe), el error sale en ese mismo paso.

### Verificación

La checklist de `docs/operacion.md`, "Un rol propio para el respaldo": el rol con `false, false, false, true, true` y
solo `pg_read_all_data`; los mismos conteos con `respaldo` y con `postgres`; `delete … where false` y `create table x
()` con permiso denegado; **Respaldo semanal** en verde con `auth.users: 1` y las mismas entradas que la última
corrida con `postgres`.

## Lista pública con la fecha de Chile

**Migración:** `supabase/migrations/20261118122449_lista_publica_fecha_chile.sql`. Un `create or replace` de
`public.lista_publica(text)` igual a la de la v4 (`20261116170103_lista_publica_fundidos.sql`) salvo una línea: la fecha
de la propuesta pasa de `pr.created_at::date` a `(pr.created_at at time zone 'America/Santiago')::date`. Supabase corre
en UTC, así que hoy una propuesta creada después de las 21:00 (verano) o de las 20:00 (invierno) dice "Propuesta del"
el día siguiente en la página del cliente. Misma firma, mismas claves, security definer, `search_path = ''`; se vuelven
a fijar el mismo `revoke`, `grant` (execute solo a `anon` y `authenticated`) y `comment`. No toca datos.

Tiene que ir **después** de `20261116170103_lista_publica_fundidos.sql` (v4): si se aplicara sobre la versión de `main`,
la reemplaza por la de fundidos completa, que es lo que se quiere igual, pero el orden normal es v4 primero.

### Prevuelo (solo lectura)

```sql
select current_setting('TimeZone') as zona,                                                   -- UTC
  (select count(*) from pg_timezone_names where name = 'America/Santiago') as tz_santiago,      -- 1
  (select prosrc like '%clave_usuario%' from pg_proc
    where oid = to_regprocedure('public.lista_publica(text)')) as version_fundidos,             -- true (ya está la v4)
  (select prosrc like '%pr.created_at::date%' from pg_proc
    where oid = to_regprocedure('public.lista_publica(text)')) as usa_utc,                      -- true (lo que se arregla)
  has_function_privilege('anon', 'public.lista_publica(text)', 'EXECUTE') as anon_exec;          -- true
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4): zona `UTC`, `America/Santiago` existe (hoy
UTC-3), `lista_publica` existe con `usa_utc = true` y `anon` la ejecuta; `version_fundidos` todavía `false`, como se
espera antes de la v4 (después de la v4 tiene que dar `true`). 0 propuestas y 0 enlaces de lista: no hay ninguna
propuesta cuya fecha cambie.

### Riesgo en la ventana

**Muy bajo.** La respuesta tiene las mismas claves y el mismo formato (`fecha` sigue siendo `AAAA-MM-DD`); solo cambia
el día en las propuestas creadas de noche. La página publicada (v4) y la de `mejoras` la leen igual (`fechaLarga` la
lee a mediodía local). `create or replace` toma un bloqueo de un instante sobre la función: un cliente que abre su
lista en ese momento espera milisegundos. Se puede aplicar antes del merge sin avisar al equipo.

### Verificación

1. Repite el prevuelo: `usa_utc` da `false`, `version_fundidos` y `anon_exec` siguen en `true`, y
   `select prosrc like '%America/Santiago%' from pg_proc where oid = 'public.lista_publica(text)'::regprocedure` da `true`.
2. `select p.oid::regprocedure, p.proacl from pg_proc p where p.oid = 'public.lista_publica(text)'::regprocedure;`
   muestra `anon=X` y `authenticated=X` (más `postgres`), y nada para PUBLIC ni `service_role`.
3. Un enlace de lista abre y dice "Propuesta del" con el día en que se creó la propuesta en Chile. Si se puede, crea
   una propuesta de prueba después de las 21:00 y comprueba que su enlace dice ese mismo día.

### Vuelta atrás

No hace falta: si algo fallara, una migración nueva con la función de `20261116170103_lista_publica_fundidos.sql` deja
la fecha en UTC como antes.

## Lista pública sin ER imposible

**Migración:** `supabase/migrations/20261118133549_lista_publica_er_imposible.sql` (paquete er-imposible-a-revisar;
hallazgos datos-y-calculos-2 y hueco-entregables-al-cliente-3). Un `create or replace` de `public.lista_publica(text)`
igual a la de `20261118122449_lista_publica_fecha_chile.sql` salvo dos cosas: (1) `er` sale `null` cuando el ER que se
iba a mandar (el de la fila o el ponderado de una persona fundida) es 1 o más, es decir 100 % o más; (2) el ponderado de
una fundida deja fuera las cuentas con ER de 1 o más, como `fundirPersonas` en el Radar. Un ER sobre el tope del Radar
(25 %) pero bajo 100 % sigue llegando. Misma firma, mismas claves (la clave `er` sigue, con `null`), security definer,
`search_path = ''`; se vuelven a fijar el mismo `revoke`, `grant` (execute solo a `anon` y `authenticated`) y `comment`.
**No toca datos**: `personas.er` y `cuentas.er` quedan como están. pgTAP: `21_lista_publica_er_imposible.test.sql`.

Lo demás del paquete no toca la base y llega con el merge: dentro del Radar un ER de 100 % o más dice "a revisar" con
el porqué (ficha, plantilla de Creadores, lista de Creadores, campañas, Clientes, Audiencia, Home), el Excel "Creadores
elegidos" deja la celda vacía, la propuesta de Scouting (impresa o copiada) y lo que se copia de una ficha o un informe
dicen «—», y no entra en promedios ni ajustes (`erOkDe`, `fundirPersonas`, `fitER`, Estadística, Audiencia). La
proyección (`proyeccion.js`, Scouting) no usa el ER de las personas: no cambia. El ER de las piezas (reporte final,
Clientes) tampoco: es medido por pieza sobre los seguidores y una pieza viral puede pasar de 100 %; hoy hay 0.

Va **después** de `20261118122449_lista_publica_fecha_chile.sql` (trae su fecha de Chile), como lista el paso 5.

### Prevuelo (solo lectura)

```sql
select
  (select count(*) from public.personas where er >= 1) as personas_er_imposible,          -- 72
  (select count(*) from public.cuentas where er >= 1) as cuentas_er_imposible,            -- 72
  (select count(*) from public.personas where er > 0.25 and er < 1) as sobre_tope_posibles, -- 277 (siguen llegando)
  (select count(*) from public.piezas where er >= 1) as piezas_er_imposible,              -- 0
  (select count(*) from public.propuestas) as propuestas,                                 -- 0
  (select count(*) from public.enlaces_publicos where tipo = 'lista') as enlaces_lista,   -- 0
  (select prosrc like '%clave_usuario%' from pg_proc
    where oid = to_regprocedure('public.lista_publica(text)')) as version_fundidos,        -- true con la v4
  (select prosrc like '%o.er < 1%' from pg_proc
    where oid = to_regprocedure('public.lista_publica(text)')) as ya_filtra,              -- false (lo que se arregla)
  has_function_privilege('anon', 'public.lista_publica(text)', 'EXECUTE') as anon_exec;   -- true
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4; solo conteos): 72 personas y 72 cuentas con ER de
1 o más (el máximo, 30,75: "3.075 %"), 277 personas entre 25 % y 100 %, 0 piezas con ER de 1 o más, 0 propuestas y 0
enlaces de lista (ningún cliente vio todavía un ER imposible). Ninguna persona fundida (dos filas del mismo usuario)
tiene una cuenta con ER imposible. `version_fundidos` todavía `false` (después de la v4, `true`), `ya_filtra` `false`
y `anon` la ejecuta. 27 migraciones, la última `20261110140035`.

### Riesgo en la ventana

**Muy bajo.** La respuesta tiene las mismas claves; solo cambia el valor de `er` de quien tiene un ER imposible (de un
número a `null`). Las dos páginas lo leen bien: la de `mejoras` y la publicada (v4) escriben «—» con `null` (`erTexto`).
Al revés, si el merge llegara antes que la migración, la página de `mejoras` tampoco escribe un ER imposible que le
llegue (`erTexto` usa `erParaCliente`): el cliente no lo ve en ningún orden. `create or replace` toma un bloqueo de un
instante sobre la función: un cliente que abre su lista en ese momento espera milisegundos. Se puede aplicar antes del
merge sin avisar al equipo.

### Verificación

1. Repite el prevuelo: `ya_filtra` da `true`, `version_fundidos` y `anon_exec` siguen en `true`, los conteos de ER no
   cambiaron (no se borra nada) y `select prosrc like '%America/Santiago%' from pg_proc where oid =
   'public.lista_publica(text)'::regprocedure` sigue en `true` (no se perdió la fecha de Chile).
2. `select p.oid::regprocedure, p.proacl from pg_proc p where p.oid = 'public.lista_publica(text)'::regprocedure;`
   muestra `anon=X` y `authenticated=X` (más `postgres`), y nada para PUBLIC ni `service_role`.
3. Después del merge, en el Radar (B): busca un creador con ER de 100 % o más (Creadores, ordenar por engagement: van al
   final) y abre su ficha: Eng/100 y Eng/1000 dicen "a revisar", con el porqué arriba ("Engagement a revisar. Guardado:
   …"). Si se puede, arma una propuesta de prueba con él, compártela y abre el enlace en una ventana privada: su tarjeta
   dice "Engagement —". Borra después la propuesta de prueba.

### Vuelta atrás

No hace falta: no toca datos. Si algo fallara, una migración nueva con la función de
`20261118122449_lista_publica_fecha_chile.sql` vuelve a mandar el ER tal cual (el cliente vería otra vez la cifra en
una página publicada que no tenga `erParaCliente`).
