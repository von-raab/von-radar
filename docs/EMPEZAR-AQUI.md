# Empezar aquí

Para una persona que llega a trabajar el código del Radar: orientarte en 10 minutos. El mapa para agentes de IA es
[CLAUDE.md](../CLAUDE.md) (sirve igual para personas). Esta página enlaza, no repite: el detalle vive en cada enlace.

## Los primeros 10 minutos

1. **[ESTADO.md](ESTADO.md)** (2 min): qué está en producción, qué falta subir y en qué orden, cómo se empuja hoy y
   qué espera una decisión del dueño. Es el único lugar con el estado.
2. **Las "Reglas que no se pueden romper"** de [CLAUDE.md](../CLAUDE.md) (3 min): datos personales, producción de
   solo lectura, secretos, no instalar nada y todo en verde antes de empujar.
3. **El `README.md` de la carpeta que vas a tocar** (1 min): qué va ahí, qué no y adónde va. Desde
   [src/](../src/README.md) llegas a cada carpeta del código; además [supabase/](../supabase/README.md),
   [pruebas/](../pruebas/README.md), [scripts/](../scripts/README.md), [importador/](../importador/README.md) y
   [docs/README.md](README.md).
4. **Su área en [arquitectura/](arquitectura/README.md)** (4 min): la tabla "Dónde está cada área" de `CLAUDE.md`
   dice cuál. Las palabras de la casa (B, slice, VRnnn, el puente…) están en el glosario de ese índice.

Dónde va algo nuevo: una función pura, en `src/calculo/` con su test al lado; una pantalla, en `src/vistas/` (y a la
revisión visual y al manual); pedir o guardar en la base, en `src/datos/`; lo que comparten dos vistas, en `src/ui/`;
una tabla o una RPC, en una migración nueva.

## Instalar, correr y probar

- Node 24 (`.nvmrc`) y `npm ci`. Nada más: no instales programas en el Mac sin un sí explícito del dueño.
- `.env` a partir de `.env.example`: `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` para abrir la app.
- **Ojo:** `npm run dev` sin un Supabase local apunta a **producción**, con datos personales reales: solo con tu
  propio usuario y para mirar.
- Qué hace cada comando: [CLAUDE.md](../CLAUDE.md), "Comandos". La lista que queda en verde antes de empujar:
  "Antes de empujar, todo en verde", en el mismo archivo.
- La base sin Docker: `bash scripts/base-local.sh todo` (el Postgres 17 de Homebrew con pgTAP; si falta, lo dice).
  Detalle: [supabase.md](supabase.md), "Probar la base".
- Cómo se ven las pantallas, sin Docker ni Supabase: `npm run revision-visual -- origin/<rama> --detalle`
  ([pruebas.md](arquitectura/pruebas.md), "Revisión visual"). Tras una limpieza o un cambio de CSS: 0 pares distintos.
- Los E2E: con Docker (`npx supabase start`; [supabase.md](supabase.md), "Los E2E de la app") o en la CI. Sin
  ninguno, `npx playwright test --list` revisa al menos que carguen.

## El flujo de una migración

1. Créala: `npx supabase migration new <nombre> < /dev/null`. Una ya aplicada no se edita nunca
   ([supabase/migrations/](../supabase/migrations/README.md)).
2. Escríbela con las reglas de la base: RLS, `grant` escrito, `security definer` solo en `private`
   ([reglas-del-codigo.md](arquitectura/reglas-del-codigo.md), "La base", y
   [permisos-y-roles.md](arquitectura/permisos-y-roles.md)).
3. Su pgTAP en `supabase/tests/database/`, con el número que sigue al más alto (`ls supabase/tests/database`):
   primero falla, después la migración.
4. `bash scripts/base-local.sh todo` en verde.
5. Si toca tablas o RPC que la app usa: `node scripts/tipos-de-la-base.mjs` y `src/datos/tipos-de-la-base.js` en el
   mismo commit (la CI no lo revisa; [el script](../scripts/tipos-de-la-base.mjs) dice cómo).
6. Una tabla o RPC nueva va también a la base de mentira de la revisión visual
   ([pruebas.md](arquitectura/pruebas.md), "Revisión visual").
7. Su sección en el `salida-*.md` de la rama: prevuelo de solo lectura, riesgo, aplicar, verificación y vuelta atrás
   (ejemplo: [salida-v5.md](salida-v5.md), "Historial y notas (S85)").
8. A producción **antes** del merge, con la CLI enlazada al proyecto (`npx supabase link`, con un token acotado:
   [supabase.md](supabase.md), paso 3): `npx supabase db push --dry-run` y después sin `--dry-run`; el PR lleva la
   etiqueta `migraciones-aplicadas` ([runbook.md](runbook.md) §9). Nunca por el MCP de Supabase: es de solo lectura.

## El flujo de un slice

1. Su doc está en `docs/slices/S<NN>-….md` y su plan en un `PRD-*.md` (§7: rama, tamaño, evidencia de HECHO).
   Ejemplo terminado: [S103](historia/slices/S103-deshacer-que-restaura.md).
2. Paso 0: el que trae su doc o `bash scripts/prerrequisitos.sh S<NN>`. Si no está LISTO, no se empieza.
3. Un worktree propio desde su rama al día (la dice su doc) y `npm ci`.
4. Tests primero: el test que falla y muestra el problema, después el arreglo ([PRD v5.2](PRD-v5-2.md) §10).
5. La lista de "Antes de empujar" de `CLAUDE.md` en verde; `base-local.sh` si tocó `supabase/`; la revisión visual
   si algo puede verse distinto.
6. Docs al día: el área en `arquitectura/`, el manual si cambia lo que se ve, el `README.md` de la carpeta si cambia
   qué va en ella; `CLAUDE.md`, solo si cambia el mapa.
7. El porqué, en "Notas de ejecución" de su doc; si cerró un hallazgo, "Resuelto" en la
   [auditoría](auditoria-2026-12-01.md).
8. Se empuja como dice [ESTADO.md](ESTADO.md), "Cómo se empuja hoy". Al final, `git worktree remove` y
   `git branch -D` de la rama local.

### Un arreglo suelto (que no es un slice)

```bash
git fetch origin && git worktree add ../von-radar-arreglo -b arreglo origin/<rama> && cd ../von-radar-arreglo && npm ci
# primero el test que muestra el problema, después el arreglo; commits de un solo propósito
# la lista de "Antes de empujar" de CLAUDE.md, en verde (y base-local.sh si tocas supabase/)
git fetch origin && git rebase origin/<rama> && git push origin HEAD:<rama>    # o un PR: lo dice ESTADO.md
```

`<rama>` y si va con PR o directo: [ESTADO.md](ESTADO.md), "Cómo se empuja hoy". Si el rebase trajo cambios, corre
la lista de nuevo. Después, `git worktree remove` y `git branch -D`. Si cambia algo que la persona ve, el manual va en
el mismo commit.

## El flujo de una salida

Llevar una rama a producción. Cada salida tiene su `salida-*.md` con todo, en orden y con quién lo hace; este es su
esqueleto (ejemplo: [salida-v5.md](salida-v5.md)):

1. Requisitos, la etiqueta de antes y el PR de la rama hacia `main`.
2. La CI del PR, toda en verde. Sin CI en verde no se mergea.
3. **[Dueño]** Un respaldo de la base ([runbook.md](runbook.md) §6). Sin respaldo no se toca la base.
4. El prevuelo de las migraciones: solo lectura y `--dry-run`.
5. La ventana: aplicar las migraciones y desplegar las Edge Functions que cambiaron ([runbook.md](runbook.md) §9).
6. Mergear a mano, con merge commit, y esperar a que Vercel publique.
7. La prueba de humo en producción.
8. El cierre: [ESTADO.md](ESTADO.md) al día y los docs de la salida a [historia/](historia/README.md).

Si algo sale mal: "Cuándo volver atrás" y "Vuelta atrás", en el mismo `salida-*.md`.

## Dónde está cada decisión

| Busco… | Está en |
|---|---|
| Lo que decidió (o tiene que decidir) el dueño | [ESTADO.md](ESTADO.md), "Decisiones pendientes", y el §5 de cada PRD |
| Cómo está diseñado el código de un área | Su archivo en [arquitectura/](arquitectura/README.md) |
| ¿Fue a propósito? | Las "Notas de ejecución" de su slice ([slices/](slices/) o [historia/slices/](historia/slices/)) |
| El porqué de antes del 2026-11-18 | [historia-por-slice.md](historia/historia-por-slice.md) |
| Lo que se decidió **no** hacer | El §6 de cada PRD; PT-3 y PT-4, en el [PRD v5.2](PRD-v5-2.md) §2.10 |
| Lo pendiente del código | [auditoria-2026-12-01.md](auditoria-2026-12-01.md) |

PT-3 y PT-4 son la captura con Apify (apagada) y "Importar mis datos": se quedan, por decisión del dueño.

Para llegar del código a su slice: `git log --format='%h %s' -- <archivo>`; el título del commit suele nombrar el
slice (S##) o el hallazgo (BUG-1, COD-1…).

## Lo que sabemos que falta

Lo grande que espera a la CI (el ciclo entre vistas, las funciones largas, los clics viejos) y lo que necesita una
decisión: [PRD v5.2](PRD-v5-2.md) §6. Lo chico, con su id y dónde está: la [auditoría](auditoria-2026-12-01.md).
