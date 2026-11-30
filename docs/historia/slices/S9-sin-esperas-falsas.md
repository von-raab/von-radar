# S9 — Sin esperas falsas y búsqueda fluida

**Ola A · P0 · Rama:** `s9-sin-esperas` · **Requiere:** nada · **Paralelo con:** S10, S11

> **Prompt para Conductor:**
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§7) y `docs/historia/slices/S9-sin-esperas-falsas.md`, y ejecuta el slice S9. Primero el test que falla, después el arreglo; un commit por punto. Los tests usan `abrirRadar` y `enRadar` de `pruebas/radar.mjs`. El plan ya está aprobado; no hace falta diseño previo.

## Contexto
`cargar(MSGS, ms)` (sección `CREAR CAMPAÑA`) no carga nada: muestra mensajes con temporizadores. Los datos ya están en
memoria desde el arranque. Medido: ~5,2 s de espera al abrir y ~3,5 s al armar o crear una campaña.

## Qué hacer

### 9.1 Quitar las esperas artificiales
Busca los llamados con `grep -n "await cargar(" index.html`. Hoy son 7:
- Armar (`$('bArmar')`), con `MSGS`
- Crear (`$('bCrear')`), con `MSGS_CREAR`
- Reportes: "Armando el reporte"
- Guardar fórmulas
- Aplicar configuración
- Búsqueda: "Buscando en la base"
- Arranque: `MSGS_BOOT`

**Esperado:**
- `cargar` pasa a recibir el trabajo real: `cargar(MSGS, trabajo)`. Ejecuta `trabajo()` sin espera artificial y
  muestra el loader **solo si el trabajo tarda más de 150 ms**.
- Los mensajes se conservan como textos de estado; ningún paso espera por tiempo.
- El sonido "listo" sigue sonando al terminar.

### 9.2 Intro que no bloquea
Hoy `INTRO_MODO` vale `'siempre'` por defecto y el arranque espera `setTimeout(r, 4300)`.

**Esperado:**
- El valor por defecto pasa a `'dia'`: la intro sale una vez al día.
- El Home se pinta **detrás** de la intro desde el primer momento.
- Cualquier clic o tecla cierra la intro.
- Quien ya eligió un modo lo conserva.

### 9.3 Búsqueda sin recálculo por tecla
Hoy cada tecla en `#q` normaliza el texto de las 6.504 personas con `sinAc` y vuelve a pintar.

**Esperado:**
- Texto normalizado precalculado una sola vez por persona (`p._txt`).
- La consulta se normaliza una sola vez por búsqueda.
- `render()` con debounce de 200 ms.
- El contador de búsquedas de S6 sigue funcionando: `contarBusqueda` y `qEscrita`.

### 9.4 Índice por id y debounce en Estadística
- Crea `PID = new Map(P.map(p => [p.id, p]))` y reemplaza los `P.find(x => x.id === id)`. Mantenlo al día cuando se
  agrega una persona: alta manual y migración de ids.
- Los `input` de Estadística (`eSeg`, `eCosto`…) llaman a `pintarEst` con debounce de 150 ms.

### 9.5 Código muerto
`MSGS_VISTA` está definido y no se usa: bórralo.

## Fuera de alcance
- El resto de la optimización de `pintarEst` (memoizar universos): eso va en la ola B.

## Criterios de aceptación
- [ ] Test: en un contexto nuevo, `#hKpis .hk` aparece en < 1.500 ms desde `goto`, con la intro visible.
- [ ] Test: Armar y Crear campaña terminan en < 500 ms.
- [ ] Test: 5 teclas rápidas en `#q` provocan 1 sola llamada a `render`. Espíalo con `enRadar`.
- [ ] Test: hacer clic sobre la intro la cierra. Con `radar_intro_modo='siempre'` guardado, se respeta.
- [ ] `grep -c "MSGS_VISTA" index.html` da 0, y no queda ningún `setTimeout` usado como espera de `cargar`.
- [ ] `npm test` en verde. Los tests de S6 (búsquedas) y de S1/S3 (alta manual) siguen pasando.

## Riesgo de conflicto
Medio con S10 en `pintarEst` (S9 toca los listeners; S10, la lógica de modos). Mergear S9 primero.
