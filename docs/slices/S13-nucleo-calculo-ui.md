# S13 — Extraer el núcleo: `calculo/` y `ui/`, con tests unitarios

**Ola B · P0 · Rama:** `s13-nucleo` · **Requiere:** S12 · **Paralelo con:** nada

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S13`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/PRD-fase2-solido-seguro-supabase.md` (§4 y §7) y `docs/slices/S13-nucleo-calculo-ui.md`, y ejecuta el slice S13. Cero cambios de comportamiento, salvo 13.4. Commits de un solo propósito: mover código por un lado, tests nuevos por otro. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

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
