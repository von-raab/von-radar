# S18 — Login y capa `datos/`: la app lee de Supabase

**Ola C · P0 · Rama:** `s18-login-datos` · **Requiere:** S15 y S16 · **Paralelo con:** S17

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S18`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§4, §5 y §7) y `docs/historia/slices/S18-login-y-capa-datos.md`, y ejecuta el slice S18. Revisa la documentación vigente de supabase-js y Auth antes de implementar. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Qué hacer
1. **Cliente:** `src/datos/cliente.js` con supabase-js (versión fijada).
   - Usa `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (la publishable, **nunca** la secreta).
   - Es el único lugar del frontend que importa supabase-js. Haz que lo cumpla una regla de ESLint.
2. **Login:**
   - Pantalla de entrada con **email y contraseña**, "¿Olvidaste tu contraseña?" (correo de restablecimiento de
     Supabase), sesión persistente y "Salir". **No hay registro en la app:** las cuentas las crea el admin.
   - **Ajuste de S16 (decisión del 2026-10-14: sin Google):**
     - en `supabase/config.toml`, desactiva `[auth.external.google]`;
     - contraseña mínima de 10 caracteres, con requisitos;
     - el hook "before user created" sigue exigiendo que el email esté en `miembros` (quita la exigencia de
       `@vonraab.com`);
     - actualiza las pruebas de S16 y `docs/supabase.md`: cómo crea el admin una cuenta (dashboard → Authentication →
       Add user, con email y contraseña temporal) y cómo activar la protección contra contraseñas filtradas.
   - Un usuario autenticado que no está en `miembros` ve "No tienes acceso" y nada más.
   - El rol se lee de `miembros` y la UI oculta lo que el rol no permite. La seguridad real la da la RLS; la UI solo
     acompaña.
3. **Carga de datos con adaptador:**
   - `src/datos/cargar.js` trae `personas` + `cuentas` (paginado), `campanas`, `campana_creadores`, `piezas` y
     `config_equipo`.
   - Arma **las mismas estructuras en memoria que usan hoy las vistas** (`P`, `M`, `B`). Así las vistas casi no
     cambian.
   - `contactos` y `despachos` se cargan para cualquier miembro.
4. **Estados de carga reales:**
   - Reemplazan cualquier resto de `cargar()`: progreso real, error con "Reintentar" y timeout de 15 s.
   - Si la red falla a mitad de la carga, no queda una pantalla a medias.
5. **Sacar los datos del bundle:**
   - Borra `src/datos/datos.json` del bundle (el archivo sigue disponible para el importador hasta S23).
   - Quita `vite-plugin-singlefile`: desde aquí no se publica en el artifact.
6. **E2E contra Supabase local:**
   - Playwright corre con `supabase start` + `seed.sql` sintético, con un login de prueba por rol (helper en
     `pruebas/`). En los tests, la sesión se crea con usuarios del seed, sin Google.
   - Los tests que verificaban conteos reales (por ejemplo 6.504) pasan a verificar conteos del seed, **con la misma
     intención**. El PR lista cada test ajustado y por qué.
   - La CI levanta Supabase local.

## Criterios de aceptación
- [ ] Sin sesión, no se carga ningún dato. Lo comprueba un test con interceptación de red: 0 respuestas de datos antes
      del login.
- [ ] Un usuario autenticado sin membresía no recibe ninguna fila (verificado en la red). Un miembro de `equipo` ve
      la app completa.
- [ ] `grep -r "service_role\|SUPABASE_SECRET" src` da 0, y el bundle no contiene datos del JSON (busca un id real
      conocido en `dist/`).
- [ ] Error de red simulado → mensaje y "Reintentar", sin errores de consola no manejados.
- [ ] E2E y pruebas de RLS en verde en la CI.

## Riesgo de conflicto
Alto en `main.js` y `estado.js`: mergear antes de S19–S21.

## Notas de ejecución

- **Entrada nueva:** `src/arranque.js` (login, recuperar contraseña, "No tienes acceso", carga con "Reintentar",
  "Salir"). `main.js` se importa recién con los datos en memoria, así que `estado.js` y las vistas casi no cambian:
  `D` sale de `datos/memoria.js` en vez de `datos.json`. `cargar()` de `ui/` sigue para el trabajo local de las vistas
  (S9); la carga del arranque (antes `MSGS_BOOT`) es la real.
- **La API admin no pasa por el hook** `before_user_created` (lo mostró la CI): una cuenta creada con "Add user" sin
  fila en `miembros` existe, pero ve "No tienes acceso" y la RLS no le da filas (probado en
  `scripts/supabase-acceso-api.mjs`). Por eso `docs/supabase.md` pide agregar primero a `miembros`.
- **`miembros` mantiene su CHECK `@vonraab.com`**: el hook ya no mira el dominio, la tabla sí. Abrirlo a otros
  dominios queda como decisión aparte.
- **Datos de los E2E:** `seed.sql` (usuarios por rol con contraseña sintética, y casos borde al final) **más** el
  fixture sintético del importador (~1.235 personas con la forma real), cargado con `npm run importar` en la CI. Las
  campañas del seed cambiaron de nombre para no chocar con las del fixture.
- **supabase-js reintenta** un GET que falla por la red (1 + 2 + 4 s): el error con "Reintentar" llega después de esos
  reintentos, siempre dentro del tope de 15 s.
- **Rol en la UI:** la Auditoría (lee `actividad`, solo admin) se oculta a `equipo`. Configuración sigue local hasta S19.
- **Tests ajustados (misma intención):**
  - `humo` "carga con 6.513 → 6.504": ahora `D.personas`, `P` y `M.n_personas` igualan el conteo de la base (las
    personas ya llegan fusionadas). "el index.html publicado no trae el puente": revisa todos los archivos de `dist/`.
  - `s12-build` "un solo archivo": ahora `index.html` + `assets/` locales + `robots.txt`; "sin puente ni eval":
    sobre todos los archivos de `dist/` (y el puente en `dist-test/`).
  - `s22a` "la app carga con las cabeceras": pone la sesión de `equipo`; el servidor del test sirve `.js` y `.css` con
    su tipo (con `nosniff`, si no, no corren).
  - `s3` 3.4: el valor original se lee de la base por la Data API (`leerBase`), no del JSON.
  - `reportes-campanas`: la campaña base es la del fixture (`camp-sintetica-uno`) en vez de Venus.
  - `s9` "intro una vez al día" (`abrirSinPreferencia`): pone la sesión antes de abrir.
  - `estadistica` (3 tests del tope), `s3` I1 (2) y `scouting` (2 del prefijo): sin cambios en el test; el seed suma
    los casos que antes traían los datos reales (engagement entre 25 y 50 % y entre 12 y 25 %, una fusionada dudosa y
    un usuario que es prefijo de otro).
