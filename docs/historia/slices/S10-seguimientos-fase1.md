# S10 — Seguimientos de la fase 1

**Ola A · P1 · Rama:** `s10-seguimientos` · **Requiere:** nada · **Paralelo con:** S9, S11

> **Prompt para Conductor:**
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§7) y `docs/historia/slices/S10-seguimientos-fase1.md`, y ejecuta el slice S10. Un commit por punto, cada uno con su test que primero falla. Los tests usan `abrirRadar` y `enRadar`. El plan ya está aprobado; no hace falta diseño previo.

Son detalles que las revisiones de la fase 1 encontraron fuera del alcance de cada slice.

## Qué hacer

**10.1 "∞×" en el reporte de costos.**
- Dónde: `repCostos`, sección `REPORTES`.
- Hoy: divide el EMV por seguidor de dos categorías y puede dar `Infinity`.
- Esperado: el mismo criterio que el Home tras S6 (`Number.isFinite(x) && x > 0`); si no se cumple, no muestra la comparación.

**10.2 Frase rota en Audiencia.**
- Dónde: `aInforme`. Ubícala con `grep -n "Ese cruce sí" index.html`.
- Esperado: que se entienda; redáctala según el contexto.

**10.3 Controles ocultos que siguen pesando en Estadística.**
- Dónde: `pintarEst`.
- Hoy: en modo `promesa` aparece "Y el costo…" calculado con el `eCosto` oculto, y el `ePz` oculto multiplica la
  columna "Para N seguidores" del tarifario.
- Esperado: usar `aplicaAlModo` (creado en S4) para ignorar todo control que no aplica al modo actual, igual que
  `eTramo`.

**10.4 "ER mediano" mal calculado en el reporte de cartera.**
- Dónde: `repCartera`.
- Hoy: usa `ers[Math.floor(n/2)]`, que con n par no es la mediana.
- Esperado: usar el helper `mediana()` (S4).

**10.5 Alcance de personas fusionadas con seguidores editados.**
- Dónde: `alcEsp`, `proyectar` y "Por red" de `repCartera`.
- Hoy: suman `cuentas[].seg` e ignoran el total que el equipo editó (S3 dejó `p.seg` editado sin tocar las cuentas).
  Esto afecta el alcance esperado de la propuesta de scouting (`scAlcance`).
- Esperado: si `p.editado` incluye `seg` y la persona tiene varias cuentas, escalar cada cuenta por
  `p.seg / Σ c.seg`. Sin edición, nada cambia.

**10.6 Propuesta guardada con textos de la anterior.**
- Dónde: el manejador que abre una propuesta guardada.
- Hoy: "Calzan N…" y la pista de M1 quedan con los datos de la propuesta anterior. Además, si se cambia el brief sin
  volver a proponer, la nota mezcla datos de dos momentos.
- Esperado: al abrir una propuesta, recalcular "Calzan N" y la pista con su propio brief. Si el brief en pantalla
  difiere del que generó la selección, mostrar "Cambiaste el brief: vuelve a proponer" en lugar del desglose.

**10.7 Cerrar el riesgo residual de la migración de engagement (S3).**
- Esperado: guardar los engagements nuevos con **coma** decimal (alta y editor). La migración `radar_er_v2` nunca
  convierte valores con coma, así que un valor nuevo ya no puede reinterpretarse.

## Criterios de aceptación
- [ ] 7 tests nuevos, uno por punto (10.2 puede ser un test de texto). Cada uno falla antes de su arreglo.
- [ ] 10.5: sin ediciones, el alcance de todas las personas es idéntico al de antes. Compáralo en un test con `enRadar`.
- [ ] `npm test` en verde.

## Riesgo de conflicto
Medio con S9 en `pintarEst`. Mergear S10 después de S9 y resolver conservando los dos cambios.
