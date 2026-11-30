# S13 — Extraer el núcleo: `calculo/` y `ui/`, con tests unitarios

**Ola B · P0 · Rama:** `s13-nucleo` · **Requiere:** S12 · **Paralelo con:** nada

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S13`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§4 y §7) y `docs/historia/slices/S13-nucleo-calculo-ui.md`, y ejecuta el slice S13. Cero cambios de comportamiento, salvo 13.4. Commits de un solo propósito: mover código por un lado, tests nuevos por otro. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Qué hacer

### 13.1 `src/calculo/`: lógica pura, sin DOM ni red
Mueve, en módulos por tema:
- `personas.js`: `fundirPersonas`, `normU0`, `tramoDe`, `TIER`, `TRAMO_LBL` y el orden de tramos. Une `TRAMO_ORDEN`,
  `TRAMOS_Q` y `TR_ORD` en una sola constante.
- `engagement.js`: `erOkDe`, `erDesdePct`, `percentilEmp`, `erBin`.
- `estadistica.js`: `logStats`, `mediana`, `erf`, `Phi`, `ajusteLineal`, `fitER` (recibe sus datos y su `CFG` por
  parámetro; no lee globales).
- `scouting.js`: la selección de `scProponer` como función pura `seleccionar(candidatos, brief, cfg)`.
- `proyeccion.js`: `proyectar`.
- `formulas.js`: ver 13.4.
- `rut.js`: `rutValido`.

Cada función pública lleva un tipo JSDoc. Activa `checkJs` (con `jsconfig.json` o `// @ts-check`) en `calculo/`.

### 13.2 `src/ui/`: helpers compartidos
- `esc`, `urlSegura`, `nf`, `kf`, `pf`, `clp`, `sinAc`, `hoyISO`, `diaMas`, `isoMas`.
- **`store`:** un `get` y un `set` con `try/catch` que reemplacen los ~20 accesos repetidos a `localStorage`.
- **`copiarBtn`:** reemplaza los 4 botones de "Copiar" duplicados.
- **`modal`:** la cabecera `nfotop` + cerrar, que hoy está repetida.

### 13.3 Tests unitarios (Vitest)
- Al menos un test por función pública de `calculo/`, con los casos borde que encontraron las revisiones de la fase 1:
  - empates en `percentilEmp`;
  - n par en `mediana`;
  - n−1 en `logStats`;
  - `'0.045'` y `'-3'` en `erDesdePct`;
  - las combinaciones de presupuesto, piezas y canje en `seleccionar`.
- Sin datos personales: fixtures sintéticos.

### 13.4 Evaluador de fórmulas sin `new Function` (seguridad, prepara la CSP de S22)
- Hoy las fórmulas editables se evalúan con `new Function`, protegidas por una lista blanca.
- Reemplázalo por un parser propio y pequeño: números, variables permitidas, `+ - * /`, paréntesis y las funciones que
  ya acepta la lista blanca.
- Mismos resultados para las fórmulas por defecto y para las guardadas.
- Acepta notación científica (`1e5`), que hoy se rechaza.
- Tests de equivalencia contra el evaluador viejo con todas las fórmulas por defecto.

## Criterios de aceptación
- [ ] `src/calculo/` no importa nada de `ui/`, `vistas/` ni `datos/`, y no usa `document` ni `window`. Verifícalo con
      una regla de ESLint (`no-restricted-imports` / `no-restricted-globals`) para esa carpeta.
- [ ] Vitest: ≥ 1 test por función pública; todos en verde.
- [ ] `grep -c "new Function" -r src` da 0.
- [ ] Los E2E pasan sin cambiar ninguna aserción. `npm run lint` tiene menos warnings que después de S12.

## Riesgo de conflicto
Alto: mueve mucho código de `main.js`. Se lanza solo.

## Notas de ejecución
- **Módulos:** `src/calculo/`: `personas.js`, `engagement.js`, `estadistica.js`, `scouting.js`, `proyeccion.js`,
  `formulas.js` y `rut.js`, con `// @ts-check`, JSDoc y `jsconfig.json` (`checkJs` y `strictNullChecks`, sin las
  librerías del DOM). `npx -p typescript tsc -p src/calculo/jsconfig.json` da 0 errores; no corre en la CI, para no
  sumar dependencias. `src/ui/`: `formato.js`, `fechas.js`, `store.js`, `copiar.js` y `modal.js`. `main.js` pasa
  de ~5.500 a ~5.200 líneas.
- **Firmas:** `fitER(personas, cfg)` y `proyectar(sel, personas, brief, cfg, calc)` quedan puras en `calculo/`, y
  `main.js` conserva `fitER()` (con su caché) y `proyectar()` (lee la pantalla) con el nombre de siempre, porque
  los usan los E2E y el resto del código. `alcEsp(p)` sigue en `main.js` sobre `alcanceEsperado(p, cfg)`;
  `scProponer` llama a `seleccionar(candidatos, brief, cfg)`; `costoDe` es el `scCosto` puro; `erOkDe` recibe la
  configuración. Se movieron también `p0` y `clpk`, y se fueron los duplicados `EDADES0` y `TRAMO_LBL0`.
  `TRAMO_ORDEN` reemplaza a `TRAMOS_Q` y a `TR_ORD` (que se usa dado vuelta).
- **Puente de pruebas:** sin cambios. Lo que usan los E2E se importa con su nombre; en el build, Rolldown conserva
  los nombres de `main.js` (el módulo con el eval) y, si chocan, renombra los del otro módulo (`fitER$1`).
- **13.4:** `evaluar` (un tokenizador y un parser recursivo) reemplaza a `new Function`; `grep -c "new Function" -r src`
  da 0. El evaluador viejo queda tal cual en `pruebas/formulas-viejo.mjs`, fuera de `src/`, solo para comparar. Las
  6 fórmulas por defecto con 500 juegos de valores y 32 editadas con 200 dan el mismo número, bit a bit. Además, en
  1,86 millones de fórmulas armadas al azar, cuando los dos aceptan dan siempre lo mismo; el nuevo acepta de más
  solo la notación científica, y rechaza lo que el viejo aceptaba por ser JavaScript: `--x` (un decremento), `x--`,
  la coma, octales como `010`, comentarios `//`, paréntesis que cerraban el envoltorio, propiedades (`a.b`) y
  funciones sin llamar. Acepta `%` y `**`, como el viejo, aunque la pantalla no los nombre. Los avisos de carácter
  no permitido, variable desconocida y resultado que no es número son los mismos; el de fórmula mal escrita ahora
  está en español.
- **store:** reemplaza 38 de los 51 accesos directos: los pares Leer/Guardar de configuración, personalidad, altas, ediciones,
  audiencia, noticias, propuestas, campañas, fórmulas, uso y equipo; tema, sonido, tendencias, entrada y tutorial;
  y el resumen y el paquete del exportador. Quedan directos las dos migraciones de una vez y la lista de claves
  del exportador (`Object.keys(localStorage)`).
- **copiarBtn y cabeceraModal:** el doc hablaba de 4 botones de copiar; había 7 con el mismo patrón y se
  reemplazaron todos, con sus textos y tiempos. Las cabeceras eran 7; dos (el panel del "?" y exportar) no estiraban
  el título y siguen igual (`ancho: false`).
- **Tests:** 185 unitarios nuevos (155 de `calculo/` y 30 de `ui/`), más los 2 de humo. 26 mutaciones de prueba:
  todas las atrapan los tests salvo una, que mostró un chequeo que sobraba en `evaluar` (se sacó).
- **Lint:** de 68 avisos a 23. Se fueron los `catch(e)` de `localStorage` y de los botones de copiar.
- **Verificación:** los 150 E2E pasan sin cambiar aserciones. Además se comparó el build de `main` con el de la
  rama: texto de las 8 vistas, Configuración con la vista previa de las fórmulas, 6 modales, 7 paneles del "?", 4
  propuestas de scouting, 3 proyecciones, la estadística y 3 botones de copiar (portapapeles y texto del botón).
  Todo idéntico, y la consola sin errores.
