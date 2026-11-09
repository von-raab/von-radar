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

## Notas de ejecución

- **H-bug 18.** `kf` redondea a la precisión de cada unidad antes de elegirla (999.950 → "1M", 999,6 → "1K", y en B
  999,96 millones → "1 mil M"). `clpk` ahora es `'$' + kf(n)`: mismo criterio (un decimal bajo 10 mil, punto de
  miles), así que `clpk(1500)` da "$1,5K" y `clpk(999.6)` da "$1K" (redondeado antes de elegir la unidad, no "$1.000").
  `nf`, `kf`, `pf`, `p0`, `clp` y `clpk` con NaN dan "—". Es un helper compartido: el cambio se ve también en A (los
  tests de Node cuentan como A); ningún E2E de A dependía de los textos viejos.
- **H-bug 16.** `numCL(s, {decimal: true})`: un único punto sin coma es la coma decimal. Sin la opción, nada cambia
  ("150.000" sigue siendo 150 mil; lo usan Audiencia y otros). En Ajustes solo los cuatro campos de porcentaje
  (`CFG_PCT`) leen así, y solo en B (`esB()`), igual que el aviso: un valor que no es número o queda fuera de rango
  marca su campo ("Fuera de rango: no se guardó." / "No es un número.", `role="alert"`) y **no se guarda nada** hasta
  corregirlo, para no aplicar media configuración. En A se comporta como antes (descarta en silencio), por la regla de
  no tocar A. El campo es en %: "0.230" es 0,23 % (0,0023 en `CFG`), y el campo vuelve a mostrar "0,23".
- **H-bug 17.** `esLinkCorto` reconoce `vm.`/`vt.tiktok.com/…` y `tiktok.com/t/…` (con o sin https://, www. o m.);
  `handleDeUrl` da null y `parsearHandles` los marca `corto: true` sin handle. `resolverHandles` devuelve una lista
  nueva `cortos` (aparte de `no`), y la vista pinta "ese link corto no trae el usuario. Ábrelo y pega el link del
  perfil, o escribe el @." sin el botón "Agregar a mano". No se resuelve el redireccionamiento (sería red externa).
- E2E: `pruebas/s67-formatos-y-handles.spec.mjs` (B). El de Ajustes contesta el PATCH de `config_equipo` sin tocar la
  base y mira lo que se mandó. Cambios en `mas.js` limitados a la lectura de los campos numéricos de `cfgSave` y su
  aviso (S66 toca textos de ese archivo).
