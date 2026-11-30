# S14 — Extraer vistas A: home, creadores, ficha, duelo, alta y editor

**Ola B · P1 · Rama:** `s14-vistas-a` · **Requiere:** S13 · **Paralelo con:** S15

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S14`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§4 y §7) y `docs/historia/slices/S14-vistas-a.md`, y ejecuta el slice S14. Cero cambios de comportamiento. Commits separados: mover código por un lado, borrar código muerto por otro. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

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

## Notas de ejecución
- **Módulos:** `src/estado.js` (el estado compartido; el comentario de arriba explica el patrón para S15) y
  `src/vistas/`: `home.js`, `creadores.js`, `ficha.js`, `duelo.js` y `alta-editor.js`, cada una con su `montar…()`.
  Los helpers que usan van a `src/ui/`: `dom.js` (`$`), `redes.js` (`RED`, `logo`), `sonido.js`, `tendencias.js`,
  `cargar.js`, `navegacion.js` y `acciones.js`. `main.js` pasa de ~5.200 a ~3.500 líneas.
- **Orden del arranque:** `main.js` llama a cada `montar…()` donde estaba su código. Los manuales y las ediciones
  entran a `P` en `montarAltaEditor`, antes que Crear campaña, y Creadores se monta donde estaban sus controles. Las
  etiquetas y `ciudadesTop` se calculan al importar `creadores.js`, con la base antes de los manuales, como antes.
- **Lo que otro módulo no puede reasignar** pasa por una función: `cfgRestablecer` (Configuración), `invalidarFitER`
  (`invalidarCachesER`), `primeraPagina` (alta, inventario y Kal.AI) y `agregarPersona` para los manuales al
  arrancar. `irA` sigue en `main.js`; las vistas usan el de `ui/navegacion.js`, que llama a ese.
- **Además de `P`, `PID`, `CFG`, `F` y `USO`**, `estado.js` tiene las campañas (`cpsLeer`, `cpsGuardar`, `HOY`,
  `estadoCamp`, `todasCampanas`), porque el Home las cuenta y así ninguna vista importa `main.js`.
- **Clics:** el doc hablaba de tres listeners en `document`/`body`; había nueve. Los de estas vistas (abrir la
  ficha; contacto y comparar; noticias; inventario; y la parte de personalidad del de auditoría) quedan en un solo
  despachador por `data-accion` (`ui/acciones.js`). Las filas y los nombres de Crear campaña y Scouting que abren la
  ficha también llevan `data-accion="ficha"`. Siguen en `main.js`, para S15, los de audiencia, el "?", auditoría,
  scouting y el menú "Más".
- **`onclick` en línea:** los 4 pasan a `data-accion` (`red` e `imprimir`); `grep -c ' onclick="'` da 0.
- **Código muerto:** lo de la lista, confirmado con grep. `tramo_lbl` y `fee` salen del alta y del editor;
  `fundirPersonas` (`calculo/`) sigue escribiendo `tramo_lbl` porque su test lo afirma. Además, la variable sin usar
  de los `catch` del sonido y de las migraciones.
- **CSS:** una regla por selector para `.item`, `.hfila`, `.carta`, `.kpi` y `.cstats`, con el valor que mandaba en
  cada propiedad. De estas vistas, la única clase sin referencia era `.chip`; las otras sin referencia son de S15.
- **Lint:** de 23 a 12 avisos; los 11 de `main.js` son de la zona de S15.
- **Verificación:** los 150 E2E en verde después de cada grupo de commits, y los 187 de Vitest. Además, un recorrido
  de 45 pasos comparado contra el build de `main` (mismo HTML y mismo `localStorage`, sin errores de consola) y, para
  el CSS, los estilos calculados iguales en 52.743 comparaciones de elementos (claro, oscuro y movimiento reducido).
