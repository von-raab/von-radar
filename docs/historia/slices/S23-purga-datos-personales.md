# S23 — Sacar los datos personales del repo y de su historial

**Ola C · P0 (irreversible: requiere aprobación explícita del usuario) · Rama:** `s23-purga` · **Requiere:** S17 verificado en producción y S18 mergeado

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S23`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§5) y `docs/historia/slices/S23-purga-datos-personales.md`, y ejecuta **solo la parte 1**. La parte 2 reescribe el historial y requiere que el usuario lo apruebe por escrito en el PR. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Parte 1: el repo deja de contener datos reales (PR normal)
1. Antes de borrar, comprueba que la base de producción tiene los conteos esperados (salida del importador S17) y
   que existe un respaldo cifrado fuera del repo. Dónde guardarlo lo define el usuario.
2. Borra `src/datos/datos.json` y cualquier copia de los datos reales del repo. El importador lee la fuente desde una
   ruta fuera del repo, configurada en `.env`.
3. Agrega reglas en `.gitignore` (por ejemplo `*.xlsx` y `datos/*.json` de origen) y un chequeo en la CI que falle si
   aparece un archivo de datos o un patrón de RUT o email real en los archivos versionados.

## Parte 2: el historial (solo con aprobación escrita)
1. En un clon espejo nuevo, `git filter-repo` elimina de **todos** los commits los archivos de datos y el bloque
   `<script id="datos">` de los `index.html` históricos.
2. Verifica que ningún objeto alcanzable contiene datos reales. Busca patrones de RUT y email con
   `git log --all -p | grep`, contando coincidencias sin imprimirlas.
3. `git push --force` de `main` y borrado de toda rama remota antigua.
4. **Vercel:** cada despliegue viejo guarda una copia del `index.html` con los datos. Lista los despliegues anteriores
   a S18 y deja al usuario el comando o los pasos para borrarlos (`vercel remove <url>` o desde el dashboard).
5. Antes de terminar, avisa al usuario:
   - las páginas de los PR cerrados en GitHub siguen mostrando los diffs viejos. Para eliminarlos de verdad hay que
     pedirlo al soporte de GitHub (eliminación de datos sensibles), indicando el repo;
   - todos los clones y workspaces de Conductor deben borrarse y volver a clonarse.

## Criterios de aceptación
- [ ] Parte 1: el chequeo de la CI falla con un archivo de prueba que simula datos reales, y pasa sin él.
- [ ] Parte 2 (si se aprueba): 0 coincidencias de patrones de datos personales en `git log --all -p`; `main` sigue
      pasando la CI.
- [ ] El usuario recibió la lista de pasos manuales (soporte de GitHub, re-clonar).
