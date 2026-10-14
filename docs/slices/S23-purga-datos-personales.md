# S23 — Sacar los datos personales del repo y de su historial

**Ola C · P0 (irreversible: requiere aprobación explícita del usuario) · Rama:** `s23-purga` · **Requiere:** S17 verificado en producción y S18 mergeado

> **Prompt para Conductor:**
> Lee `CLAUDE.md`, `docs/PRD-fase2-solido-seguro-supabase.md` (§5) y `docs/slices/S23-purga-datos-personales.md`, y ejecuta **solo la parte 1**. La parte 2 reescribe el historial y requiere que el usuario lo apruebe por escrito en el PR. El plan ya está aprobado; no hace falta diseño previo.

## Estado al 2026-10-14

De la parte 1 solo se hizo el punto 3 (`.gitignore` + chequeo en la CI). Los puntos 1 y 2 siguen
bloqueados: S12, S16, S17 y S18 no están mergeados, así que no existen ni `src/datos/datos.json` ni la
base de producción contra la cual comparar conteos, y los datos siguen embebidos en `index.html`, que
es de donde el Radar los lee. Borrarlos hoy dejaría la herramienta sin datos. Cuando S17 esté
verificado en producción y S18 mergeado, se retoman los puntos 1 y 2 en otro PR.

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
