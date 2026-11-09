# S64 — La base más cerrada

**Rama:** `s64-base-mas-cerrada` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S64`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v4-entrega.md`, `docs/supabase.md` y este archivo, y ejecuta S64. Carga las skills
> `supabase` y `supabase-postgres-best-practices`. Una migración por tema, con `npx supabase migration new`, y pgTAP.

## Hallazgos que cierra
- **H-seg 6 (Medio).** `src/ui/redes.js` (`logo` → `href="#l-${red}"` sin `esc`) y `src/vistas/creadores.js` (igual):
  un miembro puede crear por la API una cuenta con `red = '"/><img …>'` que se pinta sin escapar a todos. `cuentas.red`
  es texto libre sin CHECK. **Arreglo:** `esc(red)` en los dos lugares y `check (red in ('INSTA','TIK_TOK','YOUTUBE',
  'TWEET'))` (son los únicos valores que hay en producción y las llaves de `RED`). Test unitario y pgTAP.
- **H-seg 8 (Bajo) + H-bug 12 (base).** `confirmar_lista` (`20261105182954_listas_cliente.sql`) aprueba aunque la
  propuesta esté `descartada`, y sube `version` con `updated_by` null, lo que choca con el autoguardado del dueño.
  **Arreglo:** aprobar solo desde `borrador`/`enviada`; que el cambio de `estado` por el cliente no pase por
  `tocar_version` (columna aparte o condición en el trigger). pgTAP.
- **H-seg 9 (Bajo).** `enlaces_publicos`: `authenticated` tiene INSERT directo sobre `token_hash`, `expira_en`
  (hasta 366 días) y `max_usos`. **Arreglo:** quitar el INSERT directo; `crear_enlace_publico` pasa a security definer
  (`search_path = ''`), valida que quien llama es miembro, el tipo, y una vigencia máxima de 90 días. pgTAP: un
  INSERT directo falla, la RPC funciona, `revocar` sigue igual. Revisa que `src/datos/enlaces.js` no inserte directo.
- **H-seg 10 (Bajo).** La regla "siempre queda al menos un admin" solo vive en la Edge Function. **Arreglo:** trigger
  `BEFORE UPDATE OR DELETE` en `miembros` que falla si no queda ningún admin (también cubre la carrera de dos admins).
  pgTAP. La función sigue dando su mensaje claro; con el trigger, el error de la base se traduce igual.
- **H-seg 11 (Bajo).** `lista_publica` entrega `personas.foto` si es cualquier URL https (pixel de rastreo hacia un
  tercero en el navegador del cliente; la CSP de producción además la bloquea, así que nunca se ve). **Decisión del
  PRD:** la lista pública muestra **iniciales**, no foto: la RPC deja de devolver `foto` y `src/publico/lista.js` pinta
  iniciales siempre. pgTAP y E2E de S54 ajustados.
- **H-seg 12 (Bajo).** `src/calculo/errores.js` (`limpiarMensaje`) deja pasar teléfonos con separadores
  (`+56 9 1234 5678`) y segmentos de URL con un token (`/p/lista/<43 chars base64url>`). **Arreglo:** regex de teléfono
  con separadores y de token base64url de 43 caracteres. Tests.

## Criterios de aceptación
- [ ] pgTAP nuevo por migración; `01_estructura.test.sql` al día si cambia algo contable; advisors sin avisos nuevos.
- [ ] Unitarios de `redes`, `errores`. E2E de S53/S54 en verde con los cambios.
- [ ] La evidencia de HECHO es `pruebas/s64-*.spec.mjs` en `main` (un E2E corto: el enlace creado por la RPC abre, y la
  lista pública muestra iniciales). CI en verde. `CLAUDE.md` y `docs/supabase.md` al día.
