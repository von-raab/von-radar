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

## Notas de ejecución

- **Migraciones (una por tema):** `cuentas_red_valida`, `confirmar_lista_solo_abierta`, `enlaces_solo_por_rpc`,
  `siempre_un_admin` y `lista_publica_sin_foto`, cada una con su pgTAP `10_*.test.sql`. Se ajustaron
  `08_enlaces_publicos` (`crear_enlace_publico` ahora es definer), `09_listas_cliente` (sin `foto`) y el comentario de
  `01_estructura` (que ya cubre a `crear_enlace_publico` con su revisión de `search_path` y EXECUTE). No hay Docker
  local: los pgTAP y los E2E se vieron fallar/pasar solo en la CI.
- **H-seg 6:** `usoRed(red)` en `ui/redes.js` (lo usan `logo` y la grilla de Creadores) escapa la red. El test de
  `redes` además revisa que `vistas/creadores.js` no vuelva a armar `#l-${…}` a mano.
- **H-seg 8 + H-bug 12:** se eligió la condición en el trigger en vez de una columna aparte. `confirmar_lista` pone la
  variable de transacción `radar.cambio_del_cliente` alrededor de su UPDATE y `private.tocar_version`, solo en
  `propuestas` y solo si lo único que cambió es el estado (más la firma y la fecha), no sube la versión. `updated_by`
  sigue quedando null (el cambio no fue del equipo). Por la Data API no se pueden fijar variables de sesión, así que
  nadie más activa esa excepción. Confirmar una propuesta `descartada` no falla para el cliente: la confirmación
  queda registrada y la propuesta sigue descartada.
- **H-seg 9:** la vigencia máxima de 90 días se **recorta** en vez de rechazar (una fecha más lejana queda en 90 días
  y la respuesta trae la fecha real): así una diferencia de reloj del navegador no hace fallar el enlace. Una fecha
  pasada sí se rechaza (22023), igual que un tipo desconocido; sin membresía, 42501. `venceFormulario` bajó su tope de
  365 a 90 días para que el texto "Vence el…" coincida. Los enlaces que ya existen no se tocan. `datos/enlaces.js` no
  insertaba directo (crea por la RPC y solo hace UPDATE de `revocado_en` para revocar): no cambió.
- **H-seg 10:** el trigger toma `pg_advisory_xact_lock` antes de contar, para la carrera de dos admins. El error es
  SQLSTATE `VR001`; la Edge Function lo traduce a "Tiene que quedar al menos un admin." y, al eliminar a un admin,
  primero le quita el rol (si la base lo frena, no se borró la cuenta). **La función hay que volver a desplegarla**
  (`npx supabase functions deploy admin-usuarios`): lo hace el usuario, no el slice.
- **H-seg 11:** `inicialesDe` en `calculo/listas.js`; la página pública ya no tiene `fotoSegura` ni la regla CSS de la
  imagen.
- **H-seg 12:** teléfonos = grupos de dígitos con espacio, punto, guion o paréntesis que suman 8 a 15 dígitos (sin
  separadores ya los tapaba la regla de 6+ dígitos; las fechas ISO no cuentan). Tokens = 43 caracteres base64url
  exactos, sueltos o en la ruta de una URL.
- **E2E:** `pruebas/s64-base-mas-cerrada.spec.mjs` (INSERT directo rechazado, enlace por RPC que abre con iniciales y
  sin `<img>`, confirmar sin subir la versión); `s54` sin `foto` en las llaves.
- **Fuera:** advisors de Supabase no se corrieron (sin base local ni remota, por regla); las funciones nuevas siguen el
  patrón que ya revisan las pruebas de `01_estructura`.
