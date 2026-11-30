# S95 — Formulario del creador más completo

**Rama:** `s95-formulario-completo` · **Base:** `v5` · **Requiere:** S92, S93 y S94 (fin de "después") ·
**Tamaño:** M · **Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S95`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S55 formulario para creadores, S53 páginas públicas, S77), `docs/PRD-v5-trabajo-diario.md` y este
> archivo, y ejecuta el slice S95.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `marketing-skills:form-cro`,
> `design:ux-copy`, `ux-heuristics`, `design:accessibility-review`.

## Por qué
Decisión U10. Las quejas de Aspire: el creador publica sin esperar la aprobación y los pedidos fallan por direcciones
mal escritas. Se agrega: aceptar **"no publico sin aprobación"**, elegir **talla o variante** y una **dirección
validada** para el despacho. **Sin botón "Negociar"** (el usuario lo descartó: lo que pidió en su lugar son las notas
del Historial, S85–S86).

## Qué hacer

### 1. El brief (S36, `calculo/brief.js`)
- **"Requiere aprobación antes de publicar"** (`campanas.extra.aprobacion`, boolean; lo usa también S96).
- **"Variantes del producto"** (`campanas.extra.variantes`: hasta 3, cada una `{nombre: 'Talla', opciones: ['S',
  'M', 'L']}`, hasta 20 opciones de ≤ 40 caracteres). Tests de `extraBrief`.

### 2. La base (pgTAP primero), migración `formulario_v2`
- Tabla **`comunas_cl`** (`cut text primary key`, `comuna`, `region`, `region_cut`): las 346 comunas de Chile con su
  región, de la lista oficial de Códigos Únicos Territoriales (SUBDERE/INE; dato público, no personal; cita la fuente
  y la fecha en la migración). Solo lectura: `select` para `anon` y `authenticated` (es pública y la página la usa).
  La misma lista en `src/calculo/comunas-cl.js` con un test que compara las dos (que no se desfasen).
- `respuestas_formulario`: columnas nuevas `region text`, `comuna_cut text` (FK `comunas_cl`), `numero text`, `depto
  text`, `referencia text`, `variantes jsonb` (`{Talla: 'M'}`), `acepta_aprobacion boolean`; ajustar los checks de
  largo y `respuestas_formulario_coherente` (si no acepta, ninguno de los datos nuevos).
- `enviar_formulario` (`create or replace`, misma firma de retorno `{ok}` / `{ok: false, motivo, campos}`):
  valida comuna de esa región, número (dígitos o "S/N"), teléfono chileno (`+56 9` y 8 dígitos; acepta con o sin
  espacios y sin el +56), variantes dentro de las opciones de la campaña, y **`acepta_aprobacion` obligatorio si la
  campaña lo pide**. `contactos` se completa como hoy, solo donde está vacío (dirección = calle + número, `depto`,
  `comuna`, `region`). `formulario_publico` devuelve además `aprobacion` y `variantes` (y nunca contacto).
- pgTAP: `09_formulario_creadores.test.sql` y `15_formulario_fundido.test.sql` siguen verdes (ajustados) + casos nuevos
  (comuna de otra región, variante inventada, sin aceptar la aprobación, teléfono raro).

### 3. La página pública (`src/publico/formulario.js`, `src/calculo/formulario.js`; tests primero)
- `validarCampo` / `validarEnvio` con los campos nuevos y mensajes que dicen cómo arreglarlo ("Elige la comuna de la
  lista", "El número de la calle: solo dígitos o S/N").
- **Región** (`select`) → **Comuna** (combobox filtrado por región; escribir "provi" encuentra Providencia sin
  tildes), **Calle**, **Número**, **Depto / casa** (opcional), **Referencia para el courier** (opcional),
  **Teléfono** (teclado numérico, `autocomplete="tel"`), una pregunta por variante, y, si la campaña lo pide, la
  casilla **"Entiendo que no publico nada sin la aprobación de la marca"**. `autocomplete` correcto en cada campo
  (`address-line1`, `address-level1`, `address-level2`). Validación al salir del campo, errores junto al campo con
  `aria-describedby`, y un resumen arriba si falla el envío.
- Mobile-first a 360 px.

### 4. El Radar (solo B)
- El `<dialog>` "Formulario" de la campaña (`vistas/formulario-creador.js`) muestra variante, dirección completa
  (región y comuna) y "Aceptó no publicar sin aprobación".
- **"Descargar envíos"** en la campaña (admin y responsables): un .xlsx con quienes aceptaron (nombre, dirección,
  comuna, región, teléfono, variante), con `registrar('descarga_envios')`. Es dato personal: el botón lo dice ("Trae
  direcciones y teléfonos: compártelo solo con el courier").
- Manual cap. 7 y 10.

## Criterios de aceptación
- [ ] Un creador completa el formulario en el celular con región, comuna, variante y la casilla; uno con comuna de
  otra región o sin número recibe el error junto al campo y no se envía.
- [ ] Sin `aprobacion` en la campaña, la casilla no aparece; sin variantes, tampoco las preguntas.
- [ ] Unitarios, Vitest de la página y pgTAP en verde; E2E `pruebas/s95-*.spec.mjs` escrito (y `s55` ajustado).
- [ ] La evidencia de HECHO es `pruebas/s95-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
- **2026-11-19.** Lo empezó un agente que se cortó (el Mac se durmió) con lo puro, la migración y los pgTAP sin commit;
  se revisó, se guardó y se rebaseó sobre `v5` (que ya tenía S96, S97, S102 y la revisión final). La migración quedó
  `20261119161348_formulario_v2.sql` (la última de la v5) y su pgTAP `37_formulario_v2` (el 35 ya era de S102).
- **Sin botón "Negociar"** (el usuario pidió en su lugar el Historial, que ya estaba).
- **`comunas_cl` no la lee `anon`** (el slice decía `select` para `anon` y `authenticated`): la regla de la casa
  (`01_estructura`, `permisos_minimos`) es que `anon` no toca tablas de `public`. La página pública trae la misma lista
  en `src/calculo/comunas-cl.js` y `comunas-cl.test.js` compara las dos (346 comunas, 16 regiones, CUT vigente desde
  Ñuble, 2018); `enviar_formulario` (definer) valida contra la tabla. Los miembros la leen (política `to authenticated`
  con `es_miembro`).
- **Qué se guarda:** `direccion` pasa a ser la calle, `comuna` el nombre de la lista y `region` el nombre de la región
  (con `comuna_cut` como FK); el teléfono y el número quedan escritos siempre igual (`+56 9 5555 0101`, `S/N`). La
  "Talla o nota" de S55 se reemplazó por las variantes y la **Referencia para el courier**; la columna `nota` queda
  para las respuestas de antes. `contactos` se completa (solo lo vacío) con la dirección entera: calle y número, depto,
  comuna y región.
- **Compatibilidad en la ventana:** el formulario de antes manda la dirección escrita a mano y la v2 lo rechaza (motivo
  `datos`, no gasta usos); un "no" sigue entrando. Está en `docs/salida-v5.md` (riesgo y vuelta atrás: con el frontend
  de vuelta en `antes-de-v5`, decir que sí no anda hasta sacar esta migración).
- **El interruptor de S96:** "Requiere aprobación antes de publicar" en el brief de B (`#cAprob`, un `.ay-sw`) escribe
  `campanas.extra.aprobacion` por `extraBrief` (siempre `true` o `false`), y con él se encienden los chips, el panel y
  la revisión del cliente de S96/S97. El E2E de S96 ya lo usa en vez de escribir la llave por la API.
- **La comuna:** `combobox` suma el modo `completar` (`opcionAlConfirmar`): Enter elige la primera que se ve; salir del
  campo (blur o Tab) solo si calza una. Cambiar la región vacía la comuna si no es de la nueva. El autocompletar del
  celular que deja "Calle 123" en la calle se separa al salir del campo (`separarNumero`).
- **Errores:** cada uno bajo su campo, unido con `aria-describedby`, con cómo arreglarlo; si el envío no pasa, arriba
  "Revisa N datos: …" (`resumenErrores`), que se va actualizando a medida que se arregla y desaparece al final. Lo que
  rechaza la base (`campos`) se marca igual (`marcasDelServidor`; `variantes` marca cada pregunta).
- **Descargar envíos:** el botón sale en la vista de la campaña con creadores; lo pueden usar quienes ven la campaña
  (admin, quien la creó y sus responsables: la RLS de `respuestas_formulario` desde S81), sin otra restricción en la
  pantalla. Toma la última respuesta de cada creador (la persona fundida, junta) y solo si aceptó; nunca RUT ni correo.
  Queda en la actividad (`descarga_envios`, con la campaña y cuántos). No cambia datos: no entra a Deshacer.
- **Verificado en local:** lint, typecheck, Vitest completo, los dos builds, `chequeo-datos`, `puente-libres` y
  `base-local.sh todo` (58 pgTAP). Pantallas revisadas con Chromium (build de test, `vite preview` y una base de
  mentira con `page.route`) a 1280 y 390 px, en claro y oscuro: la página pública (vacía, con errores, llena, con el
  rechazo de la base y "Recibido"), el brief con el interruptor, la vista de la campaña con las variantes y la
  aprobación, la descarga y el diálogo. Los E2E (`pruebas/s95-formulario-completo.spec.mjs`, y `s55`, `s92`, `s96`
  ajustados) están escritos para la CI y no corrieron aquí.
- **Prevuelo de producción (solo lectura, 2026-11-19):** 27 migraciones, `comunas_cl` no existe, `respuestas_formulario`
  con las 12 columnas de S55 y sus dos checks con esos nombres, 0 respuestas y ninguna campaña con `aprobacion` o
  `variantes`.
