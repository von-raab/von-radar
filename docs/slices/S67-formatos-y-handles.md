# S67 — Formatos de número y handles

**Rama:** `s67-formatos-y-handles` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S67`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v4-entrega.md` y este archivo, y ejecuta S67. TDD: cada caso de abajo es un test antes del
> arreglo.

## Hallazgos que cierra
- **H-bug 18 (Bajo, reproducido).** `src/ui/formato.js`: `kf(999950)` da "1.000K" (debe dar "1M"); `clpk(1500)` da
  "$2K" mientras `kf` da "1,5K" (usar 1 decimal, mismo criterio); `clpk(999.6)` da "$1000" sin punto de miles;
  `nf(NaN)`, `kf(NaN)`, `pf(NaN)` dan "NaN" (devolver "—"). Redondear antes de elegir la unidad.
- **H-bug 16 (Bajo).** `numCL` lee "0.230" como 230: en Ajustes, `imp_seg` escrito con punto decimal se guarda 1.000
  veces más grande, y un "%" con 3 decimales se descarta en silencio. **Arreglo:** en campos de fracción o porcentaje
  (`src/vistas/mas.js`, Ajustes), no tratar un único punto seguido de 1–3 dígitos como miles cuando el campo es de
  fracción; avisar "fuera de rango" en vez de descartar en silencio.
- **H-bug 17 (Bajo).** `src/calculo/handles.js` (`handleDeUrl`): `vm.tiktok.com/ZMabc/` da el handle "zmabc" y
  `tiktok.com/t/XYZ` da "t"; "A quién invitamos" ofrece crear un creador falso. **Arreglo:** devolver `null` para
  `vm.`/`vt.` y para `/t/`, y que la UI diga "ese link corto no trae el usuario".

## Criterios de aceptación
- [ ] Tests unitarios con cada valor de arriba. Lint 0.
- [ ] E2E corto en B: en "A quién invitamos" pegar `https://vm.tiktok.com/ZMabc/` no ofrece crear un creador; en Ajustes
  escribir `0.230` en un campo de fracción guarda 0,23.
- [ ] La evidencia de HECHO es `pruebas/s67-*.spec.mjs` en `main`. CI en verde.
