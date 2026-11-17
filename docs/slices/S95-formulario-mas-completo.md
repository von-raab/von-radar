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
(Las escribe quien ejecuta el slice.)
