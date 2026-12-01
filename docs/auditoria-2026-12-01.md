# Auditoría del 2026-12-01: lo que queda por arreglar

Cinco auditorías de solo lectura sobre la punta de `orden-archivos` (`349ce14`, que contiene toda la `v5`): seguridad,
bugs, UX/UI y accesibilidad, carga y rendimiento, y calidad del código. Cada hallazgo pasó por un intento de refutarlo y
trae su escenario concreto; los bugs, además, un test o una consulta que lo reproduce. **Nada de esto estaba arreglado
ese día;** lo que se arregló después lo dice su fila ("Resuelto (S…)"). No hay nada crítico, y la reorganización del 2026-11-30 (vistas y CSS partidos, typecheck) no rompió nada.

Esfuerzo: S (horas), M (un día), L (varios días). Los ids sirven para nombrar el arreglo en commits y slices.

**El plan para arreglarlo:** [PRD v5.2](PRD-v5-2.md) (S110–S117), con la revisión posterior PT-1..PT-4 (al final de
este documento) y las decisiones del dueño del 2026-12-01.

## Orden recomendado

1. **En el panel de Supabase, sin código:** SEG-2 (borrar el comodín de Redirect URLs) y SEG-3 (encender el CAPTCHA de
   Auth). Son pasos 2 y 6 de [despliegue.md](despliegue.md).
2. **Antes de la salida de la v5, en `v5`:** BUG-1, BUG-2, BUG-4, SEG-1, UX-1, UX-2 y CAR-4a (afectan datos o dejan
   a alguien sin poder trabajar).
3. **Después de las salidas, en `orden-archivos` o una rama nueva desde `main`:** el resto de lo S y M.
4. **Con la CI andando (los E2E tienen que correr):** COD-3 (ciclo entre vistas), COD-8 (funciones largas), COD-9 (una
   sola forma de enganchar clics) y CAR-7 (partir el trozo grande).

## Seguridad

| Id | Gravedad | Qué | Dónde | Arreglo | Esf. |
|---|---|---|---|---|---|
| SEG-1 | media | **Resuelto (S112, 2026-12-01):** el editor corrige RUT, teléfono, correo y dirección en `contactos` (RPC `guardar_contacto`, con Deshacer); `ediciones` los rechaza (check `ediciones_sin_contacto`); la carga no los pide; `CAMPOS_PERSONALES` = `private.campos_sensibles()`. El editor guarda RUT, teléfono, correo y dirección como filas de `ediciones`, con todo su historial. La carga baja `ediciones` entera a cada miembro, y cualquier `equipo` la lee por la API. Nunca se borra (Borrar todo lo editado agrega una fila vacía). Hoy hay 0 filas de esos campos en producción: el riesgo empieza con la primera corrección. | `src/vistas/alta-editor/editor.js` (`ED_DE_CONTACTOS`), `src/datos/cargar.js` (`ediciones`), política "ediciones: miembros leen" | Escribir los campos de contacto en `contactos` (RPC o política acotada), o excluir los sensibles de `ediciones` en la carga y en la RLS, con retención de lo viejo. Igualar `CAMPOS_PERSONALES` (`calculo/cache.js`) con `private.campo_sensible`. | M |
| SEG-2 | media (alta si el comodín sigue) | **Código resuelto (S112, 2026-12-01):** plantilla propia `enlace-magico.html` sin enlace ni código, en `config.toml` y en `configurar-correo-produccion.sh`. **Falta el panel** (dueño, `salida-v5.md` paso 9b): subir la plantilla con el script y borrar el comodín. Si Auth acepta `https://von-radar-*-vonraab.vercel.app/**` como Redirect URL, cualquiera crea un proyecto de Vercel con ese nombre, pide un Magic Link (`/auth/v1/otp`, `create_user:false`) para un correo del equipo con `redirect_to` a su dominio y se queda con la sesión cuando la víctima hace clic. La plantilla de Magic Link es la de Supabase (`{{ .ConfirmationURL }}`). | Panel de Auth; `supabase/config.toml` (plantillas); `docs/despliegue.md` paso 2 | Borrar el comodín y confirmarlo en el panel. Plantilla propia de Magic Link sin `ConfirmationURL` ("pídele un enlace a un admin"), en `config.toml` y en el panel. Opcional: `otp_expiry` más corto. | S |
| SEG-3 | baja | Sin sesión, alguien agota los 30 correos por hora del proyecto con `/otp` o `/recover`; invitar y "Enviar enlace" responden 429 mientras tanto. | `supabase/config.toml` `[auth.rate_limit]` | Encender el CAPTCHA de Auth (`despliegue.md` paso 6). | S |

Revisado y bien: RLS en las 34 tablas, una política por comando, UPDATE con USING y WITH CHECK, 47 funciones definer
con `search_path=''`, RPC públicas con token sha256 y topes, Storage privado, Edge Functions (JWT, admin, aal2, CORS
inofensivo sin JWT), 1.529 interpolaciones escapadas, CSP sin `unsafe-inline` en scripts, sin claves en `dist/`.
No verificado: la configuración de Auth en producción (comodín, plantillas, SMTP, CAPTCHA), que no se lee por SQL.

## Bugs

| Id | Gravedad | Qué | Dónde | Arreglo | Esf. |
|---|---|---|---|---|---|
| BUG-1 | media | **Resuelto (S111, 2026-12-01):** `quitar_piezas_creadas` quita solo las que siguen como se crearon y el aviso dice cuántas se quedan y por qué. Deshacer "Armar las piezas comprometidas" o "Agregar pieza" borra también las que después se aprobaron, comentaron o publicaron, y no deja otro Deshacer (descarta los ids de papelera). | `src/vistas/plan.js` `quitarVarias`; RPC `quitar_piezas_plan` | Quitar solo las que siguen como se crearon, con una RPC con candado como `quitar_agregados` que diga cuántas se quedan y por qué. | S–M |
| BUG-2 | media | **Resuelto (S111, 2026-12-01):** `revisar_pieza` recibe `p_borrador` y responde `borrador_cambio`. El cliente aprueba un borrador que no vio: si el equipo cambia el link de una pieza en Por revisar con la página del cliente abierta, Aprobar aprueba el link nuevo. | `public.revisar_pieza`; `src/publico/revision.js` `decidir` | Que la RPC reciba el `borrador_link` visto y responda `borrador_cambio` si no coincide; la página lo maneja con `ponerAlDia`. pgTAP y Vitest. | S–M |
| BUG-3 | media | **Resuelto (S110, 2026-12-01):** `filaContacto` no manda lo vacío y `TABLAS.contactos.siLasTrae`. Reimportar deja en null el teléfono y la dirección que el creador dejó en el formulario. | `importador/mapeo.js` `filaContacto`; `importador/tablas.js` | No mandar columnas null o comparar campo por campo. Se cruza con SB-06. | S |
| BUG-4 | baja | **Resuelto (S111, 2026-12-01):** VR015 `sin_creador`. Deshacer devuelve una pieza a una campaña de la que el creador ya salió: queda invisible en el Radar pero cuenta en `cruzar_publicaciones` y la ve el cliente. | `private.restaurar_piezas_plan` | Exigir la fila del creador (`private.familia`) o responder VR015. pgTAP. | S |
| BUG-5 | baja | **Resuelto (S117, 2026-12-01):** los que no volvieron por la red quedan en una entrada nueva de Deshacer con su aviso; si no vuelve ninguno, el error va al indicador. Deshacer "Quitar" en lote se traga una falla de red a medio camino ("1 no volvió.") y gasta la entrada de Deshacer. | `src/vistas/campana-lote.js` `devolverLote` | Dejar una entrada nueva con los que fallaron, o la falla en la barra con Reintentar. | S |
| BUG-6 | baja | **Resuelto (S117, 2026-12-01):** `QUITANDO_RESP`, un `Set` de ids en curso. Doble clic en Quitar responsable deja la barra en un error falso de permisos. | `src/vistas/responsables.js` `respQuitar` | Un `Set` de ids en curso, como `QUITANDO`. | S |
| BUG-7 | baja | **Resuelto (S116, 2026-12-01):** `origenEscritura` recibe si ya se escribió a mano en el campo; la página lo lleva en `escritaCalle`. El corrector del navegador ("Psaje 7" → "Pasaje 7") se toma como autocompletar y separa calle y número. | `src/calculo/formulario.js` `origenEscritura` | Autocompletar solo si nadie tecleó antes en el campo. | S |
| BUG-8 | baja | **Resuelto (S110, 2026-12-01):** `fecha` y `fechaDeDatos` usan `fechaRara`. El importador deja pasar fechas imposibles (`2026-02-30`); Postgres las rechaza y la carga queda a medias. | `importador/mapeo.js` `fecha` | Usar la validación de `fechaRara`. | S |
| BUG-9 | baja | **Resuelto (S112, 2026-12-01):** `lanzarPosts` deja la fila `fallida` con costo 0 si algo falla antes de pasar a una corrida. Captura (apagada): un error antes de llamar a Apify deja el candado de "Actualizar cifras" hasta el `reconciliar` diario. | `supabase/functions/captura/manejador.js` `lanzarPosts` | try/finally que deje la fila `fallida` con costo 0. | S |
| BUG-10 | baja | **Resuelto (S112, 2026-12-01):** si `borrarCuenta` falla, `eliminar` le devuelve el rol de admin. Eliminar a un admin con Auth caído lo deja como `equipo`. | `supabase/functions/admin-usuarios/manejador.js` `eliminar` | Devolverle el rol si `borrarCuenta` falla. | S |
| BUG-11 | baja | **Resuelto (S116, 2026-12-01):** `venceFormulario` usa `instanteChile` del día siguiente a las 0:00, que corre hacia adelante la hora que no existe en septiembre. El enlace del formulario vence una hora antes el día que termina el horario de verano. | `src/calculo/formulario.js` `venceFormulario` | `instanteChile`. | S |
| BUG-12 | baja | **Resuelto (S116, 2026-12-01):** `rangoPeriodo` parte en `instanteChile` del primer día de Chile. Auditoría y Eficiencia cuentan "hoy", 7, 30 y 90 días desde la medianoche del aparato, no la de Chile. | `src/calculo/actividad.js` `rangoPeriodo` | Medianoche de Chile. | S |

Revisado y bien: guardado, Deshacer y lote en general, vivo, papelera, permisos por columna, doble envío público,
reintentos, la reorganización de vistas (estado compartido, orden de módulos, puente de 133 nombres).

## UX/UI y accesibilidad

| Id | Gravedad | Qué | Dónde | Arreglo | Esf. |
|---|---|---|---|---|---|
| UX-1 | alta | **Resuelto (S113, 2026-12-01):** el error con su botón también en `#guardadoFranja`, arriba del contenido y encima de la ficha; "Aprieta" en el escritorio. Desde 1100 px el aviso "No se guardó… Reintentar" vive al fondo de la barra lateral y queda fuera de la pantalla (1280×860, 1440×900); en el celular queda tapado por la ficha abierta. | `src/ui/guardado.js`, `.hcta` | Los errores también en una franja fija arriba del contenido (o `.hcta` sticky) y visibles con la ficha abierta. "Toca" → "Aprieta" en escritorio. | M |
| UX-2 | alta | **Resuelto (S113, 2026-12-01):** con un `dialog[open]`, `tecla` deja Tab, Enter y Escape al diálogo. "Recordarme" desde la ficha (o con H) no se usa con teclado: Tab no sale del campo y Enter no guarda. | `src/ui/capa.js` `tecla`; `#recDlg` en `src/vistas/recordatorios.js` | En `tecla`, salir si hay un `dialog[open]`; el diálogo dentro de un `<form>`. | S |
| UX-3 | media | **Resuelto (S117, 2026-12-01):** el pie de la barra es sticky desde 1100 px y "Vista lista" va con Comparar y Crear campaña. "Vista lista", tu menú, el "?" y Kal.AI quedan bajo el pliegue de la barra lateral a 1280×860. | `.hcta` | "Vista lista" a la fila de Comparar / Crear campaña; pie de la barra sticky. | S–M |
| UX-4 | media | **Resuelto (S117, 2026-12-01):** `visibility:hidden` sin `.on`; el foco vuelve a "Comparar". La barra de comparar invisible (`opacity:0`) recibe el foco. | `index.html` `#cmpdock`; `estilos/radar/creadores-y-ficha.css` | `visibility:hidden` o `inert` sin `.on`. | S |
| UX-5 | media | **Resuelto (S117, 2026-12-01):** el foco vuelve a donde estaba, al botón del panel o a `.lotemsg`. Tras "Agregar los N" el foco cae en el body. | `src/vistas/lote.js` `cerrarPanel` | Devolver el foco al botón o a `.lotemsg`. | S |
| UX-6 | media | **Resuelto (S117, 2026-12-01).** Tras Deshacer, la barra del lote sigue diciendo "3 agregados a «…»". | `src/vistas/lote.js` (`msg`) | Limpiar `.lotemsg` al deshacer. | S |
| UX-7 | media | **Resuelto (S117, 2026-12-01):** Buscar lleva al título de los resultados con el foco ahí (el teclado se cierra). En el celular, Buscar no lleva a los resultados: los filtros ocupan la pantalla. | Creadores a 390 px | `scrollIntoView` a los resultados y cerrar el teclado; luego plegar filtros. | S / M |
| UX-8 | baja | **Resuelto (S117, 2026-12-01):** bajo 700 px sin la plantilla y con saltos a Contacto e Historial. La ficha en el celular repite la tarjeta y las cifras antes del nombre; Contacto queda a 2 pantallas. | `src/vistas/ficha.js` | Bajo 700 px, ocultar la tarjeta y saltos a Contacto e Historial. | S |
| UX-9 | baja | **Resuelto (S117, 2026-12-01):** `<article>` con el botón del nombre (abre un diálogo: botón, no enlace); el clic en la tarjeta sigue. La tarjeta de creador es `role="button"` con enlaces adentro; el lector oye solo "Plantilla de…, botón". | `src/vistas/creadores/resultados.js` | `<article>` con enlace estirado. | M |
| UX-10 | baja | **Resuelto (S117, 2026-12-01):** `aria-label` en todos; `revisiones/accesibilidad.test.js` lo vigila. Botones de un símbolo sin nombre útil ("+", "✕", "?"). | `campanas/invitados.js`, `home.js`, `estadistica/pantalla.js` | `aria-label` con a quién o qué. | S |
| UX-11 | baja | **Resuelto (S117, 2026-12-01):** " · " solo para lectores. Opciones de recordatorio con el texto pegado ("1 horahoy 13:00"). | `src/vistas/recordatorios.js` | Separador antes del `<span>`. | S |
| UX-12 | baja | **Resuelto (S117, 2026-12-01).** El pie del Home dice que las flechas son una demostración; ya no lo son. | `src/vistas/home.js` | Texto nuevo. | S |
| UX-13 | baja | **Resuelto (S117, 2026-12-01):** la palabra de `ESTADO_LBL` en la lista; los grupos, "Sin terminar" y "Terminadas"; "1 pool". El estado de una campaña tiene otros nombres en la lista (Activa, Finalizada) que en el Home (En curso, Terminada); "1 pools". | `src/vistas/campanas/lista.js` vs `src/calculo/campanas.js` | Una palabra por estado. | S |
| UX-14 | baja | **Resuelto (S117, 2026-12-01):** `fechaTxt` en la lista, el Home y las noticias (`fechaComoISO` lee las viejas). Cinco formatos de fecha distintos. | `campanas/lista.js`, Home, Noticias | `fechaTxt` en todas partes. | S |
| UX-15 | baja | **Resuelto (S117, 2026-12-01).** Globo de "Likes collab" roto: "likes promedio de sin piezas…". | `src/vistas/creadores/resultados.js` | Quitar el prefijo. | S |
| UX-16 | baja | **Resuelto (S117, 2026-12-01):** `role="alert"` arriba del paso 2 y el foco ahí. "Crear campaña" sin creadores no da señal. | `src/vistas/campanas/crear.js` | `role="alert"` y llevar al paso 2. | S |
| UX-17 | baja | **Resuelto (S117, 2026-12-01):** "Id de Lefty", al final de "Más datos". "MetaId ig:…" (id interno de Lefty) en la cabecera de la ficha. | `src/vistas/ficha.js` | Moverlo a "Más datos". | S |

Revisado y bien: orden del teclado, Ctrl+K, contraste ≥ 4,5:1 en claro y oscuro, Deshacer a la vista, errores del
formulario público, Mi día, "Mover a…" en el tablero, 44 px al tacto. No verificado: lector de pantalla real, rol
`equipo` con un usuario de verdad, páginas públicas de revisión y reporte, zoom 200 %.

## Carga y rendimiento

Medido con Chromium y throttling (4G lenta: 150 ms, 1,6 Mbps, CPU ×4) contra 6.504 creadores sintéticos del mismo
ancho que producción. Los scripts de medición no están en el repo.

| Id | Impacto | Qué | Dónde | Arreglo | Ganancia | Esf. |
|---|---|---|---|---|---|---|
| CAR-1 | medio | **Resuelto (S115, 2026-12-01):** plugin `css-sin-comentarios` en `generateBundle`; `index-*.css` 603 → 490 KB (87 → 55 KB br). El CSS que bloquea el primer pintado (599 KB, 88,6 KB br) trae 109 KB de comentarios (32 KB br). | `vite.config.js` (`minify:false`) | Plugin en `generateBundle` que borre `/*…*/` respetando strings. | primer pintado −420 ms | S |
| CAR-2 | medio | **Resuelto (S115, 2026-12-01):** `precargarRadar` (modulepreload, sin ejecutar) al comenzar `abrirConSesion`; Home 4G lenta ~7,6 → ~6,8 s. `main.js` y su trozo (~210 KB br) se piden recién al terminar la carga de datos. | `src/app/arranque.js` (`import('./main.js')`) | Dispararlo sin esperar al comienzo de `abrirConSesion`. | Home −0,8 s en 4G | S |
| CAR-3 | medio | **Resuelto (S115, 2026-12-01), sin la RPC única:** el trozo junto con el estado y `preconnect`; `/p/form` ~1,55 → ~1,08 s. Las páginas públicas hacen 3 pasos en cadena (estado → trozo → datos) y no hay `preconnect`. | `src/publico/main.js`; `publico.html` | `preconnect` a Supabase y el trozo en paralelo con el estado; luego una sola RPC. | −0,4 a 0,6 s | S (M la RPC) |
| CAR-4 | medio | **(a) resuelto (S113, 2026-12-01):** el tope es 15 s sin avanzar (se reinicia con cada pedido que termina); (b) y (c) siguen. Cada apertura vuelve a bajar todo (41 pedidos, 562 KB gzip); en 3G usa ~12 de los 15 s de tope: con algo peor de señal, "El Radar no está respondiendo". | `src/datos/cargar.js` (`CARGA_TIMEOUT_MS`) | (a) tope "15 s sin avanzar"; (b) RPC con `count` y `max(updated_at)` para no rebajar `personas` y `cuentas`; (c) no guardar en `extra` lo derivable (~200 KB). | (a) sin falsos errores; (b) −540 KB por apertura | S / M / S |
| CAR-5 | bajo | Cuatro idas y vueltas en cadena antes de pedir datos. | `arranque.js` `abrirConSesion` | `leerSeguridad` y `estadoCodigo` en paralelo con la membresía (decisión: cambia el criterio de S76/S18). | −150 a 300 ms | S |
| CAR-6 | bajo | **Resuelto (S115, 2026-12-01):** la primera suscripción no relee si la carga terminó hace < 2 s. Relectura de 7 tablas justo después de la carga al suscribirse a vivo. | `src/vistas/vivo.js`, `src/datos/vivo.js` | Saltarla si la carga terminó hace < 2 s. | 7 pedidos | S |
| CAR-7 | bajo | El trozo llamado "scouting" es en realidad el núcleo (127 KB br). | lo que `main.js` importa estático | Pieza, tablero y lotes a carga aparte. | −0,3 s en frío | M |
| CAR-8 | bajo | **No se hizo (S115, 2026-12-01):** con un solo peso (600) la marca "Von Raab" y las iniciales cambian en la revisión visual (PRD v5.2 §11: lo decide el dueño). Las páginas públicas cargan dos pesos de Barlow. | `src/estilos/publico.css` | Un solo peso. | −15 KB | S |
| CAR-9 | bajo | **Resuelto (S115, 2026-12-01):** reexportadas a 170 px, 14–30 KB cada una (559 → 232 KB). Las 12 poses de Kal.AI pesan 34–87 KB y se muestran a ~84 px. | `src/ui/kal/*.webp` | Reexportar a ~170 px de ancho. | ~35 KB por pose | S |
| CAR-10 | bajo | `ediciones` se carga entera (0 filas hoy). Ver SEG-1 (desde S112 sin los campos sensibles; la última por campo no entra, PRD v5.2 §5.5). | `src/datos/cargar.js` | Solo la última por persona y campo. | escala | M |

Bien: con copia local el Home aparece a 1,1 s en 4G lenta; buscar en 6.504 creadores no traba; ninguna FK sin índice;
las 87 políticas envuelven sus funciones en `(select …)`; consultas de la carga en 1–5 ms; caché de Vercel correcta.

## Calidad del código

| Id | Valor | Qué | Dónde | Arreglo | Esf. |
|---|---|---|---|---|---|
| COD-1 | alto | **Resuelto (S114, 2026-12-01):** borrados con su test; "Lo que no se deshace" está en `vivo-y-guardado.md`. `ACCIONES_DESHACER` y `admiteDeshacer` no los usa nadie; su test se comprueba a sí mismo, pero los docs los presentan como lo que decide qué se deshace. | `src/calculo/avisos.js`; `docs/arquitectura/` (README, vivo-y-guardado, historial-avisos-mi-dia) | Borrarlos y pasar "No se deshacen" a `vivo-y-guardado.md`, o un test en `revisiones/` que los haga reales. | S |
| COD-2 | alto | **Resuelto (S116, 2026-12-01):** dos proyectos de Vitest (`unidad` y `shell` con 30 s), Postgres solo con `BASE_LOCAL=1`, `vivo.test.js` con reloj falso y el fixture importado una vez; `npx vitest run` pasa con el tope por defecto. La suite se pasa de tiempo con el Mac cargado: Postgres se levanta 3 veces (`base-local.test.js`, `tipos-de-la-base.test.js`), `limpiar-ramas.test.js` arma un repo por test, `vivo.test.js` espera tiempos reales, `importador/cargar.test.js` importa el fixture 48 veces. | `scripts/*.test.js`, `src/vistas/vivo.test.js`, `importador/cargar.test.js` | Tests de Postgres solo con `BASE_LOCAL=1`; proyecto de Vitest aparte para shell y git con `testTimeout` 30 s; `vi.useFakeTimers`; base ya cargada que se clona. | S–M |
| COD-3 | alto | Un ciclo de imports de 26 archivos entre vistas (creadores, ficha, alta-editor, campanas, campana, lote, scouting, alertas…); 308 `vi.mock` en 61 tests. | `alta-editor/personalidad.js` (personalidad en una vista), `abrirCampanaVista`/`abrir`/`render` importados entre vistas, `vistas/alertas.js`, `SEL` | (a) personalidad a `app/`; (b) navegación registrada en `ui/navegacion.js`; (c) datos de alertas fuera de la vista; un test "sin ciclos entre vistas". Con la CI andando. | L |
| COD-4 | alto | **Resuelto (S115, 2026-12-01):** sin los nombres con B ni los "(B)"; `B` → `BENCH`; `un-solo-diseno.test.js` los vigila. Quedan ~20 nombres del diseño B: `crearCampanaEnB` (16 E2E), `#briefB`, `#fCiudadB`, `#pegarB`, `#fPersB`, `.brief-b`, `contactoBHTML/Texto/Valores`, `TUT_B`, `ponerEnMarchaB`, `cifrasB`, `ED_FUERA_B`, `statsB`, `pintarSelB`, `pintarFiltrosB`, `filtrosB`, `persB`, `avisoErB`; `B` (el benchmark) en `app/estado.js`; 28 comentarios "(B)"; `ROTULO_B` en docs. | varios | Un commit de renombre (`B` → `BENCH`) y sumarlos a `VIEJOS` de `src/revisiones/un-solo-diseno.test.js`. | S–M |
| COD-5 | medio | **Resuelto (S115, 2026-12-01):** borradas las 72; `estilos/radar-sin-pisar.test.js` las vigila. 72 declaraciones de `src/estilos/radar/` que siempre pisa `pantallas/` (menú Más, `.cmpdock`, `.miclave`, `.ptit`, `.aviso`, `.loader`…), demostrado sin capturas. El fondo blanco de impresión nunca aplicó. | `estilos/radar/*.css` | Borrarlas (con el kit); si se quiere fondo blanco al imprimir, en `pantallas/`. | S |
| COD-6 | medio | **Resuelto (S117, 2026-12-01):** `leerBrief()`; el nombre vacío no se acepta al crear ni al editar. La validación del brief está duplicada en crear y editar, y ya difiere con el nombre vacío. | `campanas/brief.js` `guardarEdicion`, `campanas/crear.js` `crearCampana` | Un `leerBrief()` y decidir la regla del nombre. | S |
| COD-7 | medio | **Resuelto (S115, 2026-12-01):** `montarBotonTema` en `tema-y-barra.js`. El tema vive en dos archivos. | `app/tema-y-barra.js`, `app/main.js` | `montarBotonTema()` en `tema-y-barra.js`. | S |
| COD-8 | medio | Funciones de 120–230 líneas: `pintarEst`, `crearBarra`, `abrirEditor`, `aInforme`, `abrir` (ficha), `itemsMiDia`, `pintarCfg`, `scPintar`. | varios | Extraer pasos con nombre al tocarlas. | M c/u |
| COD-9 | medio | Tres formas de enganchar clics: 99 `.onclick =`, 69 `addEventListener('click')`, 260 `data-accion`. | sobre todo `app/main.js` y `alta-editor/editor.js` | Terminar la migración a `data-accion` en esos dos. | M |
| COD-10 | medio | **Resuelto (S116, 2026-12-01):** el barrido encontró 11 archivos (no 14); 9 se mudan a `revisiones/` y 2 pasan a probar comportamiento; `revisiones/tests-de-comportamiento.test.js` lo vigila. 14 tests fuera de `revisiones/` leen código por ruta y comparan texto. | p. ej. `vistas/referencia.test.js`, `ui/permisos.test.js`, `datos/memoria.test.js` | Tests de comportamiento o moverlos a `revisiones/`. | M |
| COD-11 | bajo | **Resuelto (S115, 2026-12-01):** borrados. Exports sin uso: `ordenarFavoritos`, `TIPOS_NUM`. | `datos/favoritos.js`, `ui/formato.js` | Borrar. | S |
| COD-12 | bajo | **Resuelto (S115, 2026-12-01):** `pantallas/reporte-final-radar.css`. Dos `reporte-final.css` con el mismo nombre. | `src/estilos/` y `src/estilos/pantallas/` | Renombrar uno. | S |
| COD-13 | bajo | **Resuelto (S114, 2026-12-01):** los tres docs al día; `09_listas_cliente` y `09_reporte_publico` pasan a `45_` y `46_`. Docs que ya no describen el código: `diseno.js` en reglas-del-codigo, "ya no dicen en B" en estilos-y-ui, el ciclo no mencionado en capas-y-arranque, tres pgTAP con prefijo `09_`. | `docs/arquitectura/` | Al día. | S |
| COD-14 | bajo | **Resuelto (S115, 2026-12-01):** `fila`. Una `F` local tapa a la `F` de filtros. | `src/vistas/duelo.js` | Renombrar a `fila`. | S |
| COD-15 | bajo | **Resuelto (S115, 2026-12-01).** `sharp` en `dependencies` aunque solo lo usa Node. | `package.json` | A `devDependencies`. | S |

Bien: lint, typecheck y 4.715 tests en verde; casi sin código repetido; todas las dependencias y scripts en uso; sin
clases CSS huérfanas; `calculo/` puro.

## Revisión posterior (PT)

Una revisión más, después de las cinco, buscó lo repetido y lo que la CI no revisa. Mismo formato.

| Id | Valor | Qué | Dónde | Arreglo | Esf. |
|---|---|---|---|---|---|
| PT-1 | alto | **Resuelto (S116, 2026-12-01):** `src/calculo/fechas.js` y las copias borradas; `revisiones/una-sola-hora-de-chile.test.js` lo vigila. Las de la captura (Edge Function) quedan en `supabase/functions/captura/` (PRD §5.12: sin tocar funciones). La fecha y la hora de Chile se calculan en 9 archivos: 7 copias de "sumar días" con 4 nombres, 3 formateadores `FECHA_CHILE`/día y 2 desfases con signo opuesto. Es la causa de BUG-11 y BUG-12: cada arreglo de fechas toca un lugar y deja los otros. | `src/ui/fechas.js`, `src/calculo/{midia,formulario,recordatorios,plan,seguimiento,clientes,cruce,captura}.js` | Un solo `src/calculo/fechas.js` (`hoyChile`, `sumarDias`, `partesChile`, `instanteChile`) y borrar las copias; las Edge Functions mantienen la suya en `_compartido/`. | M |
| PT-2 | medio | **Resuelto en código (S116, 2026-12-01):** `--url` en el script y el paso en `ci.yml` (actionlint en verde); su primera corrida en GitHub Actions queda pendiente (ver notas de S116). La CI no revisa que `src/datos/tipos-de-la-base.js` esté al día: el test se salta sin el Postgres de Homebrew, así que una migración sin los tipos rehechos pasa. | `scripts/tipos-de-la-base.mjs`, `.github/workflows/ci.yml` | `--url` en el script y `ci.yml` lo corre con `--revisar` contra el Postgres de `supabase start`. | S |
| PT-3 | — | La captura con Apify (apagada) son ~5.400 líneas. | `supabase/functions/captura/`, `src/calculo/captura.js`, vistas y base | **Decisión del dueño (2026-12-01): se queda.** No se toca. | — |
| PT-4 | — | "Importar mis datos" del menú Más (el rescate de la versión sin login) son ~460 líneas. | `src/vistas/mas/migracion.js` y lo que usa de `datos/` (en `v5`, dentro de `mas.js`) | **Decisión del dueño (2026-12-01): se queda por ahora.** No se toca. | — |
