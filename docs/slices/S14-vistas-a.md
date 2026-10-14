# S14 — Extraer vistas A: home, creadores, ficha, duelo, alta y editor

**Ola B · P1 · Rama:** `s14-vistas-a` · **Requiere:** S13 · **Paralelo con:** S15

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S14`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/PRD-fase2-solido-seguro-supabase.md` (§4 y §7) y `docs/slices/S14-vistas-a.md`, y ejecuta el slice S14. Cero cambios de comportamiento. Commits separados: mover código por un lado, borrar código muerto por otro. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Qué hacer
1. Mueve a `src/vistas/`, un módulo por vista, cada uno con una función `montar…()` y sus listeners:
   - `home.js`: `pintarHome`, `pintarHCards`, inventario.
   - `creadores.js`: búsqueda, filtros, grilla, carta, badges.
   - `ficha.js`: la ficha de perfil y su contacto.
   - `duelo.js`: comparar.
   - `alta-editor.js`: alta manual, personalidad y editor de plantilla.

   Los helpers vienen de `ui/` y la lógica de `calculo/`.
2. **Estado compartido:** `P`, `PID`, `CFG`, `F`, `USO` pasan a un módulo `src/estado.js` con exportaciones explícitas.
   No se vuelve a crear ninguna global en `window`.
3. **Delegación de clics:** hoy hay tres listeners de `click` sobre `document`/`body`. Une los de estas vistas en un
   solo despachador por `data-accion`.
4. **Código muerto de esta zona.** Confírmalo con grep antes de borrar:
   - en `pintarHome`: `porCre`, `porTramo`, `maxT`, `porRed`, `maxR`, `ciu`, `maxC`, `noPub`;
   - `comunasTop`;
   - los filtros `F.flag` 'medido'/'solof' y `F.ciudad`/`F.comuna`, que nunca se llenan;
   - el campo `tramo_lbl` (se escribe y no se lee);
   - `fee`;
   - `M.fundidas`.
5. **Los 4 `onclick="…"` en línea** (`grep -n ' onclick="' index.html src -r`): pásalos a `addEventListener`.
   Prepara la CSP de S22.
6. **CSS:** borra las clases sin referencia de estas vistas (verifícalo con grep sobre `src/` y `index.html`). Une
   los selectores duplicados de la zona: `.hfila`, `.carta`, `.kpi`, `.cstats`, `.item`.

## Criterios de aceptación
- [ ] Los E2E pasan sin cambiar aserciones. Hay 0 errores de consola recorriendo las 8 vistas.
- [ ] `grep -rn "window\.\(P\|CFG\|F\|USO\)\b" src` da 0.
- [ ] `grep -c ' onclick="'` da 0 en `index.html` y en `src/`.
- [ ] Menos warnings de `no-unused-vars` que después de S13. El PR lista lo borrado, con la evidencia de grep.

## Riesgo de conflicto
Medio con S15: los dos tocan las importaciones de `main.js` y `estado.js`. Al mergear el segundo, conserva las
importaciones de ambos.
