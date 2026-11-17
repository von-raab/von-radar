# S97 — Aprobación de contenido: el enlace del cliente

**Rama:** `s97-revision-cliente` · **Base:** `v5` · **Requiere:** S96 · **Tamaño:** M · **Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S97`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S53 páginas públicas, S54 listas, S77 páginas acotadas, enlaces públicos),
> `docs/PRD-v5-trabajo-diario.md`, `docs/slices/S96-aprobacion-equipo.md` y este archivo, y ejecuta el slice S97.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `security-review` (o
> sus criterios), `design:ux-copy`, `ux-heuristics`, `design:accessibility-review`.

## Por qué
Decisión U11: el cliente revisa y aprueba **sin crear cuenta** (Later), con el mismo cuidado que la lista del cliente
(S54): solo lo de su enlace, nunca contactos, tarifas ni comentarios internos.

## Qué hacer

### 1. La base (pgTAP primero), migración `revision_publica`
- `enlaces_publicos`: el check de `tipo` suma **`revision`** (recurso: una campaña). `crear_enlace_publico` y
  `renovar_enlace` lo aceptan (piden `ve_campana`); vence a los 14 días por defecto, renovable (S77).
- RPC públicas (`security definer`, `search_path = ''`, `execute` solo `anon` y `authenticated`, validan con
  `private.validar_enlace(token, 'revision')` y suman con `private.usar_enlace`):
  - **`revision_publica(p_token)`** → `{disponible, campana: {nombre, cliente}, piezas: [{id, creador (usuario, red),
    formato, fecha, estado, borrador_link, comentarios: [{texto, origen, creado}]}]}`: solo piezas en Por revisar,
    Cambios pedidos o Aprobada; **solo comentarios `interno = false`**; el equipo aparece como "Von Raab", nunca un
    nombre ni un correo. Campaña archivada → `{disponible: false}`.
  - **`revisar_pieza(p_token, p_pieza bigint, p_decision text, p_comentario text)`**: la pieza tiene que ser de la
    campaña del enlace y estar en Por revisar; `cambios` exige comentario (≤ 1.000); deja el comentario `origen =
    'cliente'`, `interno = false`; 60 decisiones por enlace por minuto (como `responder_lista`, lanza
    `demasiadas_respuestas`).
- Avisos (S92): tipo nuevo **`cliente_reviso`** `{decision}`, agrupado por campaña, a los responsables (sin el
  comentario en el `detalle`). Historial (S85): "el cliente aprobó / pidió cambios".
- pgTAP `NN_revision_publica.test.sql`: token ajeno, vencido, revocado; pieza de otra campaña; internos nunca salen;
  sin contactos ni tarifas en la respuesta (revisa las claves del JSON); tope por minuto.

### 2. La página pública (`src/publico/revision.js` + `src/estilos/publico-revision.css`; tests primero)
- En `PAGINAS` de `src/publico/main.js` (`/p/revision/<token>`; `leerRutaPublica` lo reconoce). Mobile-first, estética
  de B, `noindex`, la CSP de siempre.
- Por pieza: creador, formato, fecha, **"Ver el borrador"** (abre en otra pestaña con `rel="noopener noreferrer"`;
  solo http/https), los comentarios anteriores, y **Aprobar** / **Pedir cambios** (el campo de comentario aparece y
  es obligatorio). Estado por tarjeta como la lista (guardando, guardado, error con "Reintentar", "Vas muy rápido").
  Arriba: "3 por revisar · 2 aprobadas".
- Estados del enlace de S53 (venció, no válido, no disponible).

### 3. El Radar (solo B)
- En "Piezas comprometidas", **"Compartir revisión con el cliente"** con el componente "Copiar enlace"
  (`montarEnlacePublico` con `tipo: 'revision'`, 7/14/30/90 días, "Vence pronto" y "Renovar").
- Lo que decide el cliente llega en vivo (comentario y estado) y a la bandeja de los responsables.
- Manual cap. 8 y 10 (enlaces públicos).

## Criterios de aceptación
- [ ] El cliente, sin cuenta, abre el enlace en el celular, aprueba una pieza y pide cambios en otra con comentario;
  el equipo lo ve en la campaña al instante y con un aviso.
- [ ] La respuesta de `revision_publica` no trae comentarios internos, contactos, tarifas ni nombres del equipo
  (pgTAP + test de la página).
- [ ] Unitarios, pgTAP y Vitest de la página en verde; E2E `pruebas/s97-*.spec.mjs` escrito.
- [ ] La evidencia de HECHO es `pruebas/s97-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)
