# S79 — Vistas por rol

**Rama:** `s79-vistas-por-rol` · **Base:** `integracion-v4` (main + #95 #93 #94 #92)

## Qué hacer (pedido del usuario, 2026-11-16)
- **Estadística, Reportes y Más son solo para admin.** Un usuario `equipo` no las ve en la barra de B, ni en ⌘K, ni
  en los atajos, ni llega por `irA()` (lo manda al Home), ni se le precargan (`precargarEnReposo`). Incluye lo que
  cuelga de Más: Ajustes, Auditoría, Eficiencia, Despacho, Audiencia, glosario, migración.
- **Para todos siguen visibles:** "Cambiar mi contraseña", "Mi cuenta" (S76), "Atajos y ayuda", el manual, "Tutorial
  guiado" y "Salir". En B, el `equipo` las tiene en un menú de sesión propio (el mismo botón Más, que para `equipo`
  se rotula "Mi cuenta" y solo trae esas entradas); en el celular (S72), igual.
- **Crear usuarios** sigue en Ajustes → Usuarios, solo admin (ya es así; comprobar con test).
- La regla vive en un solo lugar puro (`src/calculo/permisos.js`: `puedeVer(vista, rol)`, `VISTAS_SOLO_ADMIN`) y la
  usan la navegación, la paleta, los atajos, la ayuda y el tutorial de B (que no debe mostrar pasos de vistas que el
  `equipo` no tiene).
- Es una regla de pantalla: los datos que alimentan Estadística los carga cualquier miembro. Dilo en las notas; lo
  que sí es solo de admin en la base (actividad, errores, config) ya lo protege la RLS.

## Criterios
- [ ] Unitarios de `permisos.js`; E2E `pruebas/s79-*.spec.mjs` con `equipo` y `admin` a 1440 y 390 px.
- [ ] Los E2E existentes que entran como `equipo` a Estadística, Reportes o Más pasan a `admin` (lista en las notas).
- [ ] Manual cap. 3 y 12 al día. A (Diseño clásico) no cambia.

## Notas de ejecución

**Qué quedó.** La regla vive en `src/calculo/permisos.js` (pura, con test): `VISTAS_SOLO_ADMIN` = `est`, `rep`, `aud`,
`cfg`, `desp`, `audit`, `efic`; `ZONAS_SOLO_ADMIN` = `preferencias`, `migracion`; `puedeVer(vista, rol)` y lo que sale
de ella (`vistaPermitida`, `filtrarVistas`, `modulosPermitidos`, `entradaVisible`, `rotuloMenu`, `preguntaVisible`,
`pasosPermitidos`). `src/ui/permisos.js` le suma quién entró y que **solo vale en B**; la usan `irA`, ⌘K
(`vistasPaleta`), la precarga, Kal.AI (recorrido y preguntas), la ficha ("Analizar audiencia") y `marcarPermisos()`,
que deja `data-sin-permiso` en la barra, los atajos de Más y el menú para que el CSS de B los esconda.

**El menú de sesión del equipo** (el botón de siempre, rotulado "Mi cuenta", con ícono de persona): Tutorial guiado,
Atajos y ayuda, Manual del Radar (entrada nueva, `#bManualM`, en B para todos), y en "Tu sesión": Mi cuenta, Cambiar
mi contraseña y Salir. En el celular la barra del equipo queda de seis botones (Home, Creadores, Campañas, Clientes,
Scouting, Mi cuenta): sin Audiencia, Estadística ni Reportes, la fila que desplegaba "Más" solo habría traído
Clientes, así que Clientes bajó a la barra y todo queda a un toque. El admin sigue con cinco y la fila de "Más".

**Es una regla de pantalla, no de seguridad.** Los datos que alimentan Estadística, Reportes o Audiencia (creadores,
cuentas, campañas, piezas) los carga cualquier miembro: los necesita para Creadores, Campañas y Scouting. Lo que sí es
solo de admin en la base ya lo protege la RLS y la función `admin-usuarios`: la actividad de los demás, los errores,
la bitácora de cargas, guardar la configuración y administrar usuarios. Alguien con la consola del navegador podría
pintar una vista escondida, pero no leería nada que la base no le dé ya.

**Supuestos que tomé (decisión del usuario si alguno no era la idea; cada uno se cambia en una línea de
`calculo/permisos.js`):**
- **Audiencia es de admin**, como dice la lista del slice ("lo que cuelga de Más": en el celular está en esa fila).
  Por eso, para el equipo en B, la ficha ya no ofrece "Analizar audiencia" (llevaría al Home).
- **"Solo trae esas entradas" se tomó al pie de la letra:** el equipo ya no tiene en su menú Tema, Efectos de sonido,
  Entrada al abrir ni Ver la entrada ahora. Su tema sigue al sistema (o queda como lo tenía guardado en ese aparato).
  Para devolverle Tema basta sumar `bTema` a `ENTRADAS_DE_SESION`.
- **En A (Diseño clásico) la regla no se aplica** ("A no cambia"): solo un admin puede pasar un navegador a A, así que
  en la práctica no es una puerta para el equipo.
- **Kal.AI → Pregúntame:** las seis preguntas que explican una pantalla de admin (reportes, despachos, audiencia,
  datos que faltan, modo claro u oscuro, cambiar las fórmulas) no se le ofrecen al equipo; las que solo *llevaban* a
  una pantalla de admin (EMV, tramos, "¿se guarda lo que hago?", las de datos) se responden igual, sin "Llévame ahí".
- **El "?" del Home** (`[data-nfo]`) sigue abriendo su explicación para todos: es una ayuda, no la vista Estadística
  (baja su módulo al apretarlo). Abrir Kal.AI también baja el módulo de Estadística (lo importa para sus respuestas).
  Lo que se quitó es la **precarga** en reposo.
- El botón y una entrada del menú se llaman igual ("Mi cuenta" → "Mi cuenta", la de S76 con el código y las sesiones).
  El slice pide ese rótulo; si molesta, lo natural es renombrar la entrada de S76 a "Código y sesiones".

**E2E existentes que pasaron de `equipo` a `admin`** (todos en B; los que corren en A no cambian porque A no cambia):
- `diseno-ab.spec.mjs`: "en B se abren todas las vistas sin errores y sin desbordar…".
- `s22-csp.spec.mjs`: 22.4 (las 8 vistas con la CSP; abre en B con `ponerSesion`).
- `s31-home-v2.spec.mjs`: "«Dónde rinde mejor cada seguidor»… en Estadística → Rendimiento".
- `s39-reportes-google.spec.mjs`: 39.1, 39.2, 39.3 y 39.4.
- `s41-buscador-global.spec.mjs`: "la paleta abre una campaña… y las vistas y acciones" (Ajustes) y "cada tecla busca
  en menos de 50 ms…" (Estadística).
- `s46-cargar-por-vista.spec.mjs`: `abrir()` entra como admin (46.1 en A y en B, 46.2); se sumaron dos tests de S79
  como `equipo` (en B no se le bajan `estadistica`, `audiencia`, `mas`, `reportes` ni `eficiencia`; en A sí).
- `s72-navegacion-celular.spec.mjs`: las 8 vistas en 2 toques, los 44 px, la fila entre 700 y 1100 px y "sobre 1100
  px" (la barra completa es la del admin). "La barra no tapa…" sigue como `equipo`.

**E2E existentes que siguen como `equipo` y cambiaron lo que afirman:**
- `s40-fallos-b.spec.mjs`: "un miembro del equipo no ve Eficiencia en su menú": en B ya tampoco ve Despacho.
- `s59-usuarios-admin.spec.mjs`: "un miembro equipo no llega a Ajustes ni a Usuarios en B, y la función le responde
  403" (antes entraba a Ajustes y no veía Usuarios). Es la comprobación de "crear usuarios, solo admin", junto con el
  primer test del archivo (el admin crea un usuario).
- `s60-b-por-defecto.spec.mjs`: "equipo no ve el interruptor «Diseño clásico»: en B ni siquiera tiene Ajustes".

**Verificación.** No hay Docker en la máquina donde se hizo: los E2E no corrieron contra el Supabase local. Para no
entregarlos a ciegas se corrieron contra un Supabase de mentira (un servidor Node de usar y tirar, fuera del repo:
Auth mínimo y la Data API de solo lectura sirviendo el fixture sintético del importador, sin el seed). En verde ahí:
`s79-vistas-por-rol` (11 de 11), `s72`, `diseno-ab`, `s46` (contra `dist/`), `s39`, `s60`, `s40`, `s66`,
`kalai-cierre`, `kalai-preg`, `humo`, `s30`, `s45` y lo de `s18`, `s31` y `s75` que no escribe en la base. Lo que
necesita el seed, Storage o la Edge Function no puede pasar ahí y lo confirma la CI cuando vuelva: `s41` (busca la
campaña del seed), `s22-csp` 22.4 (recorre las 8 vistas en verde y se cae recién en la foto de Storage) y `s59` (la
parte nueva, que el equipo no llega a Ajustes, pasa; se cae en el 403 de la función, que ahí no existe).

### 2026-11-16 · Los supuestos, resueltos por el usuario

- **Audiencia:** también la usa el equipo. Sale de `VISTAS_SOLO_ADMIN` y de `MODULOS_SOLO_ADMIN`: la ficha le ofrece
  "Analizar audiencia", `irA('aud')` la abre, ⌘K la trae y se le precarga en reposo (con el código de Estadística, que
  Audiencia importa). Kal.AI le vuelve a ofrecer "¿Cómo veo la audiencia de alguien?", con la respuesta corregida:
  apunta a "Analizar audiencia" en la plantilla, no a la barra. **No va en su barra**, ni en el escritorio ni en el
  celular (el usuario dijo que basta la entrada desde la ficha): regla nueva `enLaBarra` con
  `BARRA_SOLO_ADMIN = ['aud']`, y su barra de seis queda igual. En ⌘K sí aparece: la paleta ofrece todo lo que el rol
  puede abrir y no le quita lugar a nada. Los datos ya le llegaban: `cuentas` (con `audiencia` y `audiencia_manual`) la
  lee cualquier miembro y la RLS le deja editar `audiencia_manual` (pgTAP `03_acceso`, "equipo: puede editar la
  audiencia manual"); no hubo cambios de base.
- **Tema:** el equipo lo tiene en su menú (`bTema` en `ENTRADAS_DE_SESION`); Efectos de sonido y Entrada al abrir
  siguen siendo del admin, y el grupo sigue sin el título "Preferencias" para el equipo (es parcial). La pregunta de
  Kal.AI sobre el modo claro u oscuro vuelve, con la respuesta según el rol (al equipo lo manda a "Mi cuenta", con
  `nombreMenu()` de `ui/permisos.js`; al admin, a "Más", con el sonido y la entrada).
- **El rótulo:** la entrada de S76 se llama "Código y sesiones" (con la pista "verificación y otros aparatos") y el
  diálogo que abre, igual; el botón del menú del equipo sigue siendo "Mi cuenta".
- **"En A la regla no se aplica"** sigue así en el código, pero A ya no existe para las personas: solo en el build de
  pruebas (notas de S60 del 2026-11-16).
- **E2E que cambiaron:** `s79-vistas-por-rol` (la ficha del equipo abre el informe de ese creador; irA, ⌘K y Kal.AI
  llegan a Audiencia; la barra sigue sin ella; Tema en su menú, en escritorio y en el celular; las preguntas del tema y
  de la audiencia vuelven; "Código y sesiones" por su nombre), `s46-cargar-por-vista` (al equipo se le precarga
  Audiencia y no Ajustes, Reportes ni Eficiencia) y `s76-sesiones` (el diálogo por su nombre). Contra el Supabase de
  mentira pasan `s79` (11 de 11), `s46`, `s72`, `kalai-preg`, `kalai-cierre`, `s66` y `humo`; `s76-sesiones` crea
  cuentas con la Edge Function y queda para la CI.
