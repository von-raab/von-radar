# `supabase/migrations/`

El esquema de la base en orden: cada archivo `<fecha y hora>_<nombre>.sql` se aplica una vez, después del anterior.
Lo que está en producción es lo que dice [docs/ESTADO.md](../../docs/ESTADO.md) (cuántas y cuál es la última).

## Qué hay aquí

- Tablas, RLS (una política por comando), RPC, triggers, jobs de pg_cron y lo que Realtime publica.
- Las funciones `security definer` viven en el esquema `private`, con `search_path = ''` y su `grant` escrito.

## Qué NO va aquí

- **Editar una migración ya aplicada en producción:** nunca. Un cambio es una migración nueva, creada con
  `npx supabase migration new <nombre> < /dev/null`.
- Datos reales o de prueba: los de prueba van en `../seed.sql`, sintéticos; los reales, por el importador.
- Una migración sin su pgTAP (`../tests/database/`) ni sin rehacer los tipos de la app:
  `node scripts/tipos-de-la-base.mjs` y `src/datos/tipos-de-la-base.js` en el mismo commit (la CI no lo revisa).
- `select *` hacia afuera, `serial` en vez de identity o una función sin `grant execute … to …`.

## Más

- El paso a paso de una migración: [EMPEZAR-AQUI.md](../../docs/EMPEZAR-AQUI.md), "El flujo de una migración".
- Las reglas de la base: [reglas-del-codigo.md](../../docs/arquitectura/reglas-del-codigo.md), "La base", y
  [permisos-y-roles.md](../../docs/arquitectura/permisos-y-roles.md).
- Se aplican a producción **antes** de mergear: [runbook.md](../../docs/runbook.md) §9 y el `salida-*.md` de turno.
