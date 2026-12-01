# S115 — Nombres, restos y la carga que no se ve

**Rama:** `s115-nombres-restos-y-carga` · **Base:** `orden-archivos` · **Requiere:** que `v5` con este doc ya esté en
`orden-archivos` · **Tamaño:** L · **Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** en el worktree, desde `origin/orden-archivos`:
> ```bash
> git fetch origin && git merge-base --is-ancestor origin/orden-archivos HEAD && echo "rama al día"
> git ls-tree -r --name-only origin/orden-archivos docs/slices | grep -q '^docs/slices/S115-' && echo "doc en la rama"
> git grep -q crearCampanaEnB origin/orden-archivos -- pruebas src || echo "YA HECHO"
> ```
> Si falta "rama al día" o "doc en la rama", o sale "YA HECHO", detente y reporta.
> Lee `CLAUDE.md`, `docs/PRD-v5-2.md` (§2.8, §2.9, §5.11 y §8), `docs/arquitectura/estilos-y-ui.md`,
> `docs/arquitectura/capas-y-arranque.md`, `docs/arquitectura/pruebas.md` (el puente y la revisión visual) y este
> archivo, y ejecuta el slice S115.
> Skills: `refactoring-patterns`, `clean-code`, `superpowers:test-driven-development`, `high-perf-browser`.

## Por qué
Quien llega lee nombres que mienten (la B de un diseño que ya es el único; `B` como nombre del benchmark), CSS que
nunca aplica, exports que nadie usa, dos archivos con el mismo nombre y el tema repartido en dos lugares (COD-4, 5, 7,
11, 12, 14, 15). Y el Radar tarda más de lo necesario por cosas que no se ven: comentarios en el CSS que bloquea el
primer pintado, `main.js` pedido tarde, las páginas públicas en cadena, una relectura justo después de la carga, un
peso de fuente de más y poses de Kal.AI grandes (CAR-1, 2, 3, 6, 8, 9). **Nada de esto cambia lo que se ve** (salvo,
quizás, CAR-8): por eso van juntos y el kit visual tiene que dar 0 pares distintos.

## Qué hacer
Un commit por hallazgo (el id en el mensaje), para que cada uno se pueda revisar y revertir solo.

### Nombres y restos
- **COD-4:** los ~20 nombres con B de la auditoría (`crearCampanaEnB` en los E2E, `#briefB`, `#fCiudadB`, `#pegarB`,
  `#fPersB`, `.brief-b`, `contactoBHTML/Texto/Valores`, `TUT_B`, `ponerEnMarchaB`, `cifrasB`, `ED_FUERA_B`, `statsB`,
  `pintarSelB`, `pintarFiltrosB`, `filtrosB`, `persB`, `avisoErB`), los ~28 comentarios "(B)" y `ROTULO_B` de los
  docs; `B` (el benchmark, `src/app/estado.js`) → `BENCH`. Cada nombre viejo a `VIEJOS` de
  `src/revisiones/un-solo-diseno.test.js`. Un nombre que usan los E2E por el puente se renombra en los dos lados
  (`node scripts/puente-libres.mjs`). `<html data-diseno="b">` y el prefijo `:root[data-diseno="b"]` **se quedan**.
- **COD-5:** las 72 declaraciones de `src/estilos/radar/` que `pantallas/` siempre pisa (menú Más, `.cmpdock`,
  `.miclave`, `.ptit`, `.aviso`, `.loader`…). El fondo blanco de impresión que nunca aplicó **no** se agrega.
- **COD-7:** `montarBotonTema()` pasa de `src/app/main.js` a `src/app/tema-y-barra.js`.
- **COD-11:** borrar `ordenarFavoritos` (`datos/favoritos.js`) y `TIPOS_NUM` (`ui/formato.js`), tras `grep`.
- **COD-12:** uno de los dos `reporte-final.css` (`src/estilos/` y `src/estilos/pantallas/`) cambia a un nombre que diga
  qué es (el de la página impresa o el de la pantalla); al día `src/estilos/app.css`, `hojas.js` y quien lo importe.
- **COD-14:** la `F` local de `src/vistas/duelo.js` → `fila`.
- **COD-15:** `sharp` a `devDependencies` (`package.json` y `npm install --package-lock-only`, sin instalar nada
  nuevo; después `npm ci`). Confirma que solo lo usan scripts de Node y que `npm run build` no lo necesita en Vercel.

### La carga que no se ve
- **CAR-1:** un plugin en `vite.config.js` (`generateBundle`) que borra los `/* … */` del CSS respetando strings y
  `url()`; `minify:false` se queda (decisión de la v5.1).
- **CAR-2:** `src/app/arranque.js` pide `import('./main.js')` al comienzo de `abrirConSesion`, sin esperar la carga;
  monta igual que hoy cuando llegan los datos. No importes `ui/` ni `vistas/` desde `arranque.js`.
- **CAR-3:** `publico.html` con `preconnect` a Supabase (la URL del build) y `src/publico/main.js` pide el trozo de la
  página en paralelo con el estado. **Sin** la RPC única (PRD v5.2 §6).
- **CAR-6:** `src/vistas/vivo.js` / `src/datos/vivo.js`: al suscribirse, si la carga terminó hace menos de 2 s, no se
  releen las siete tablas.
- **CAR-8:** `src/estilos/publico.css` con un solo peso de Barlow. Si los títulos se ven distintos en la revisión
  visual, déjalo como estaba y anótalo (PRD v5.2 §11).
- **CAR-9:** las 12 poses `src/ui/kal/*.webp` reexportadas a ~170 px de ancho con `sharp` (un comando de una vez; no
  un script nuevo). **No las leas con Read** (binarios: `CLAUDE.md`).

## Test primero
- `un-solo-diseno.test.js` con los nombres nuevos en `VIEJOS` (falla antes del renombre).
- Vitest de `scripts/`: el CSS de `dist/` no trae comentarios `/*` (salvo los que el plugin deba dejar, si hay);
  cada pose de `src/ui/kal/` pesa ≤ 40 KB; `sharp` está en `devDependencies`.
- Vitest de `src/app/arranque.js`: `import('./main.js')` se pide antes de que `cargarFilas` resuelva.
- Vitest de `vivo`: con la carga recién terminada no hay relectura; con más de 2 s, sí (reloj falso).
- Vitest de `src/publico/main.js`: el trozo y el estado se piden en paralelo.

## Cómo verificar
- La lista de "Antes de empujar" de `CLAUDE.md`, con `node scripts/puente-libres.mjs` y `npx playwright test --list`
  sin errores.
- `npm run revision-visual -- origin/orden-archivos --detalle` y con `--anchos 320,390,768,1280`: **0 pares
  distintos**, salvo CAR-8 y CAR-9 si se notan (explica cada par). Sin desbordes, claro y oscuro.
- `du -sh dist/assets/*.css` antes y después (anótalo).

## Para no pisarse
S117 corre **después** (renombra cosas en los mismos archivos de campañas, creadores y la ficha). S116 corre en
paralelo: comparten `src/vistas/vivo.test.js` (aquí CAR-6, allá el reloj falso de COD-2) y `src/revisiones/`; funciones
y tests distintos, el rebase los junta. S114 corre en paralelo: si un doc de `docs/arquitectura/` nombra algo que
renombras, al día en el mismo commit.

## Criterios de aceptación
- [ ] 0 nombres de COD-4 en `src/` y `pruebas/`; `B` se llama `BENCH`; el test los vigila.
- [ ] Sin las 72 declaraciones muertas, sin exports sin uso, un solo `reporte-final.css` por nombre, el tema en un
      archivo, `sharp` en `devDependencies`.
- [ ] CSS sin comentarios, `main.js` pedido antes, públicas en paralelo y con `preconnect`, sin relectura inmediata,
      poses ≤ 40 KB.
- [ ] Kit visual sin pares distintos no explicados.
- [ ] La evidencia de HECHO: `git grep crearCampanaEnB origin/orden-archivos -- pruebas src` no encuentra nada.

## Notas de ejecución
