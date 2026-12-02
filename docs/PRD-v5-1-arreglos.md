# PRD — Radar v5.1 "Arreglos": lo que la revisión total encontró en la v5

**Fecha:** 2026-11-30 · **Estado:** plan de arreglos pedido por el usuario ("arregla todo, haz un PRD, luego las slices
correspondientes"); se implementa en la rama `v5` y sale a producción con ella (`docs/salida-v5.md`) · **Slices:**
S103–S109 · **Base:** `origin/v5` (S83–S102, los pulidos y la revisión final) · **Entrada:** la revisión total del
código del 2026-11-30, con cada hallazgo verificado por un segundo agente (36 confirmados, 4 descartados).

> **Prompt para Conductor (en cada slice):** el paso 0 es `bash scripts/prerrequisitos.sh SXX`. Si no dice
> `LISTO`, detente y reporta el mensaje. La v5.1 se evalúa contra `origin/v5`, como la v5.

## 1. Intención y por qué

La v5 está construida y todavía no sale a producción. Antes de llevarla, una revisión total (errores, seguridad de la
base, resiliencia y accesibilidad) la recorrió en `origin/v5` (commit `79d0219`), con 4.216 tests de Vitest y 58
archivos pgTAP en verde y una base local con las 59 migraciones. Encontró problemas que los tests no veían porque
nadie los había escrito: **un Deshacer que no deshace**, **una dirección de envío que se corrompe en el formulario
público**, **permisos de la base más anchos que lo que la app usa** y **mensajes que no dicen la verdad cuando la base
está en pausa**, que es justo lo que pasa hoy.

La v5.1 arregla todo lo que el verificador confirmó y que se puede arreglar con código, **antes** de la salida de la
v5, para que lo que llegue a producción cumpla las dos promesas de la v5: **nada se pierde** (Deshacer siempre
restaura) y **cada pantalla dice la verdad**. Lo que necesita una decisión del dueño (respaldo, pausa de Supabase,
consentimiento del formulario, acceso a contactos) no se esconde: está en §6 con lo que hace falta para cerrarlo.

**Cómo se lee la gravedad:** manda el veredicto del verificador, no el del revisor. Donde el verificador la bajó, se
usa la suya (y se dice).

## 2. Los problemas, por tema

Cada uno con su id de la revisión (lo usan los slices), la gravedad del verificador y el escenario, sin datos de
personas. "@x" es un creador cualquiera.

### 2.1 Errores: Deshacer, aprobación y el creador fundido

| Id | Gravedad | Qué pasa | Escenario |
|---|---|---|---|
| **C1** | Alta | Quitar una pieza comprometida (o quitar a un creador de la campaña, que se lleva sus piezas) y apretar **Deshacer** pierde para siempre lo de la aprobación: estado, link del borrador, quién y cuándo revisó y **todos los comentarios, también los del cliente** (se borran en cascada). Deshacer la recrea "Pendiente" y vacía. Si ya estaba publicada, vuelve como "Publicada sin aprobar", una alarma falsa. `quitar_de_campana` se escribió antes de la aprobación (S96) y nadie la puso al día. | El cliente aprueba el Reel de @x desde su enlace y comenta. Alguien aprieta "Quitar" por error y al tiro "Deshacer": la pieza vuelve sin link ni comentarios y hay que pedirle al cliente que la apruebe de nuevo. |
| **C2** | Media | Al registrar o asignar una publicación, la base la vincula con la pieza pendiente de **fecha más cercana**, sin mirar si está aprobada. | @x tiene el Reel A (5 dic, Aprobada) y el Reel B (12 dic, Pendiente). Publica A el 10: la base lo pega a B, que queda "Publicada sin aprobar", y A sigue "Aprobada" sin publicar y vencida. No hay cómo revincular a mano. |
| **C3** | Media | En un creador **fundido** (filas `ig:` y `tt:` del mismo usuario) el id de la ficha es el de la cuenta con más seguidores, y **cambia** cuando un import da vuelta las cifras. Notas, Historial, favorito, recordatorios y etiquetas de personalidad quedan colgando del id viejo. Además, la ficha nunca muestra lo anotado con el otro id. | La cuenta de Instagram tiene más seguidores; el equipo deja notas, la marca favorita y le pone un recordatorio. El import de la semana deja a TikTok arriba: el Historial sale vacío, la estrella apagada y el recordatorio dice "un creador". No se pierde nada, pero no se encuentra. |
| **C4** | Baja (el verificador la bajó) | El link del borrador se puede cambiar con la pieza "Aprobada" y sigue aprobada: la aprobación queda pegada a un contenido que nadie revisó. | El cliente aprueba el corte A; alguien pega el corte B con "Cambiar link"; se publica B y el Radar lo muestra como aprobado. |
| **C5** | Baja | Deshacer un "Asignar a…" en lote le manda "Te asignaron N creadores" al responsable de antes, por algo que nunca dejó de ser suyo. | Alguien asigna por error 10 creadores de otra persona y deshace: esa persona recibe un aviso falso. |
| **C6** | Baja (el verificador la bajó) | Mi día usa dos "hoy": la fecha del aparato para pasos y piezas, y la de Chile para recordatorios. | Un computador con la hora de Europa a las 21:00 de Chile: las piezas de hoy salen como vencidas "ayer" y los recordatorios, bien. |

### 2.2 Seguridad de la base y de las funciones

| Id | Gravedad | Qué pasa | Escenario |
|---|---|---|---|
| **SB-01** | Media (el verificador la bajó) | Cualquier cuenta `equipo` puede **borrar por la API todas las campañas importadas**, y el borrado se lleva en cascada creadores, piezas comprometidas, notas, pasos, enlaces, respuestas del formulario e historial, sin rastro. La app nunca borra campañas: solo archiva. `respuestas_formulario` también tiene una política de borrar que nada usa. S81 lo dejó así a propósito ("como antes"); este plan lo revierte. | Una contraseña de equipo robada (al equipo no se le exige código) o la cuenta de la vigía hace `DELETE /rest/v1/campanas?origen=eq.import`. Se pierde el trabajo de todas las campañas importadas y no hay respaldo (SB-02). |
| **SB-05** | Media (el verificador la bajó) | Cualquier `equipo` puede leer por la API **nombre, RUT, teléfono y comuna de todos los despachos**. Desde el 2026-11-18 la app solo los baja para admin y nunca pide el teléfono: la regla quedó en la pantalla y no en la base. | `GET /rest/v1/despachos?select=nombre,rut,telefono,comuna` con una cuenta equipo se lleva todo de una vez. |
| **SB-08** | Baja (el verificador la bajó) | El permiso de editar `campanas` cubre **todas las columnas** (`origen`, `created_at`, `carga`…). Un responsable puede cambiar `origen` de `import` a `radar` y la campaña desaparece para el resto del equipo, sin rastro en el Historial. Crear también acepta `origen = 'import'`. | Un `PATCH {origen:'radar'}` sobre una importada: para los demás desaparecen la campaña y, por la RLS, sus creadores y piezas. |
| **SB-04** | Baja (el verificador la bajó) | `admin-usuarios` y `captura` piden el código (aal2) solo si "Exigir código" está encendido. La base, en cambio, trata como no miembro a quien **tiene** un código verificado y entra sin él. Con la exigencia apagada, la contraseña de un admin que ya activó su código basta para crear otro admin. El manual promete lo contrario. | Entre el paso 14 de `salida-v4.md` (cada admin activa su código) y el momento de encender "Exigir código", o si un admin la apaga. |

### 2.3 Resiliencia: red, pausa, deploys y la copia local

| Id | Gravedad | Qué pasa | Escenario |
|---|---|---|---|
| **R1** | Media | Con Supabase en pausa, el Radar **nunca dice "en pausa"** a quien vuelve después de una hora: "La base tardó más de 15 segundos", "Reintentar" lo manda a Entrar (aunque la sesión sigue guardada) y Entrar dice "Revisa tu conexión". El mensaje que ya existe ("puede que la base esté en pausa") solo sale con el token todavía vigente. | Hoy: el proyecto está en pausa y cualquiera que abra el Radar lo vive. |
| **R2** | Baja (el verificador la bajó) | En Safari e iPhone, un pedido que no llega (`TypeError: Load failed`) no se reconoce como falta de red: "La base respondió con un error", "No pudimos revisar tu acceso" y la barra no pasa a "Sin conexión". | Un iPhone con wifi sin internet, en el metro. |
| **R7** | Baja (el verificador la bajó) | Después de un deploy, los `import()` que no pasan por `irA` quedan rotos hasta recargar: Kal.AI no abre (en silencio) y los Excel, el .pptx e Importar cifras dicen "Prueba de nuevo" para siempre. | Vienen tres deploys seguidos (v4, mejoras y v5) con sesiones de 30 días y la pestaña abierta. |
| **R8** | Baja | Si la renovación del token falla con un error reintentable y el token ya venció, supabase-js manda el pedido **como anónimo**: el guardado falla como "permiso" (definitivo), sin Reintentar y sin aviso al cerrar la pestaña. El cambio se pierde. | Un notebook que despierta con el wifi tardando más de 25 s y la persona guarda dentro del minuto. |
| **R9** | Baja | La copia local (~6 MB) se reescribe entera en IndexedDB 1 s después de **cada** guardado y de cada cambio en vivo; el clon corre en el hilo principal: tirones de ~280 ms en equipos de gama media. | Escribir el brief en Scouting con pausas: la tecla se congela justo al retomar. |
| **R10** | Baja | El tope de 20/60 s de cada pedido se suelta al llegar las cabeceras: un cuerpo que se corta a medias espera para siempre, y un guardado colgado traba los cambios en vivo. | Una conexión medio abierta a mitad de la relectura grande tras reconectar Realtime. |

### 2.4 La captura con Apify (apagada)

| Id | Gravedad | Qué pasa | Escenario |
|---|---|---|---|
| **R4** | Baja | El gasto del mes y de la campaña solo suma corridas terminadas: lo comprometido en vuelo no cuenta entre pedidos distintos y los topes se pueden pasar. | Dos personas aprietan "Actualizar cifras" en tres campañas en el mismo minuto con US$1 de saldo: se comprometen US$3. |
| **R5** | Baja | "Actualizar cifras" resuelve los links cortos de TikTok de a uno (5 s cada uno) antes de crear la fila. El Radar corta a los 60 s y ofrece reintentar; el reintento pasa el "una cada 6 h" porque la primera todavía no existe: **dos corridas pagadas**. | Veinte links `vm.tiktok.com` lentos. |
| **R6** | Baja | Tres caminos en que Apify cobra una corrida que el Radar anota con costo 0 o sin `run_id`: reintentar un POST que no es idempotente, la falla al guardar el `run_id` y pedidos sin tope de tiempo. | Un 502 justo después de que Apify aceptó la corrida. |

Con la captura apagada nada de esto cuesta hoy. Se arregla ahora porque el día de encenderla no habrá un slice de
por medio.

### 2.5 Accesibilidad y uso

| Id | Gravedad | Qué pasa | Escenario |
|---|---|---|---|
| **P1** | Alta | El formulario del creador **parte en silencio una calle cuyo nombre termina en número** ("Pasaje 7", "Calle 2", "Ruta 68"): el número del nombre se va al campo Número y la dirección queda corrupta, pero pasa la validación. | En el celular, un creador escribe "Pasaje 7", toca Número y escribe 1520: Número queda "71520" y el courier recibe "Pasaje 71520". |
| **P3** | Media | "No, gracias" muestra "Gracias por avisar" **antes de enviar**: el creador cree que ya respondió y cierra. | La campaña lo sigue viendo como Invitado sin responder y el equipo lo persigue. |
| **P4** | Media | En las páginas públicas todo el `<main>` es una región viva: el lector lee de corrido la lista entera o el reporte, y en el formulario el resumen de errores (`role=alert`) se vuelve a anunciar mientras se escribe. | Un cliente con VoiceOver abre su lista y escucha las 20 tarjetas sin parar. |
| **P5** | Media | En la revisión y en la lista del cliente el foco se pierde al actuar y "Guardando…" o "No se guardó · Reintentar" no se anuncian. | El cliente aprueba con teclado, falla la red y no sabe que hay un Reintentar. |
| **P6** | Media | En las páginas públicas los bordes de los campos quedan bajo 3:1 y la opción elegida (Sí, No, la talla) se distingue **solo por un amarillo de 1,41:1**. El arreglo de bordes se hizo solo en la app. | Al sol, el creador no distingue cuál talla marcó. |
| **P8** | Media | En el panel de una pieza, el comentario a medio escribir **pasa de "Internos" a "Con el cliente"** al cambiar de pestaña, y se manda al cliente. | Un comentario interno sobre un creador termina en el enlace del cliente; Deshacer llega tarde si ya lo vio. |
| **P7** | Baja | En Creadores con "Vista lista" las filas no se abren con el teclado. | Quien usa teclado no puede abrir ninguna ficha desde la lista. |
| **P9** | Baja | En Campañas, las pestañas Lista/Calendario y los botones de mes botan el foco al body, y las pestañas no responden a las flechas. | Cada mes que se avanza, volver con Tab desde arriba. |
| **P10** | Baja | El combobox (la comuna del formulario, la ciudad y las keywords) no anuncia cuántas opciones hay ni que no hay ninguna. | Un creador ciego escribe una comuna de otra región y no oye nada hasta que lo escrito se borra. |
| **P11** | Baja | Casillas y enlaces chicos al tacto: elegir en las tarjetas de Creadores (22×22, sobre la tarjeta que abre la ficha), elegir pieza (16×16) y "Reintentar" de la lista pública (~20 px). | Al celular, querer elegir y abrir la ficha. |
| **P12** | Baja | En oscuro, texto blanco sobre el rojo de peligro da 3,56:1 (bajo 4,5:1): "Borrar" de filtros, el botón de peligro de Usuarios y el número de vencidas del calendario. | Un admin con tema oscuro casi no lee el botón de borrar. |
| **P13** | Baja | El indicador de guardado es un `<button role="status">`: el lector no lo encuentra como botón, aunque dice "Haz clic aquí para reintentar". | Quien navega por botones no halla cómo reintentar. |
| **P14** | Baja | Nombres accesibles pobres: 50 botones "comparar" sin el creador (y pasan a "elegido"), tres "Quitar" iguales en el dock, el buscador sin etiqueta. | Con lector, la lista de botones de Creadores no sirve. |

### 2.6 Operación y decisiones del dueño (no son código)

| Id | Gravedad | Qué pasa |
|---|---|---|
| **SB-02** | Media | **No existe ningún respaldo real de producción**: el respaldo semanal no corre desde el 2026-11-10 (Actions sin minutos) y el plan gratis no tiene respaldos automáticos. `pg_dump` 17, `gpg` y `scripts/respaldo.sh` ya están en el Mac. |
| **SB-03** | Media | Lo único que evita la pausa del plan gratis ("Supabase sin pausas" y la vigía) depende de GitHub Actions. Por eso el proyecto está pausado hoy; si se reactiva sin cambiar nada, se vuelve a pausar tras ~7 días sin uso. |
| **SB-06** | Media | El formulario copia teléfono y dirección del creador a `contactos`, que lee todo el equipo y no se borra nunca, mientras el texto que el creador acepta dice "solo para enviarme el producto de esta campaña" y "Los ve solo el equipo que coordina el envío". La Ley 21.719 entra en vigencia el 1 de diciembre de 2026. |
| **SB-07** | Baja | `contactos` completo se puede leer por la API desde cualquier `equipo`. Es el modelo elegido (el equipo ve el contacto de cualquier ficha): cerrarlo cambia el producto. |

Los 4 descartados (copia local sin base, tope de 15 s de la carga, CSS sin minificar y la lista de comunas sobre
Calle) ya estaban decididos y documentados: no se tocan.

## 3. Objetivos (medibles en los tests, no en opiniones)

1. **Deshacer restaura de verdad (C1, C5, P8):** tras Quitar → Deshacer, una pieza vuelve con su estado, borrador,
   revisión, `extra` y **todos** sus comentarios, con el mismo id (pgTAP); Deshacer "Asignar a…" no deja avisos nuevos
   (pgTAP); un borrador de comentario nunca cambia de destinatario al cambiar de pestaña (Vitest).
2. **La base cierra lo que la app no usa (SB-01, SB-05, SB-08, SB-04):** como `equipo`, borrar una campaña, leer un
   despacho y cambiar `origen` dan **0 filas** (pgTAP); un admin con código y sesión sin código recibe 403 en
   `admin-usuarios` y `captura` con la exigencia apagada (Vitest).
3. **El formulario no corrompe ni engaña (P1, P3):** "Pasaje 7", "Calle 2" y "Ruta 68" escritos a mano no se parten
   (Vitest); "Gracias por avisar" solo aparece después de enviar.
4. **Cada error dice lo que pasó (R1, R2, R8, R10):** con la base en pausa (fetch rechazado o HTTP 540), el arranque y
   Entrar dicen "puede que la base esté en pausa" y no mandan a Entrar con la sesión guardada; "Load failed" es falta
   de red; un pedido como anónimo con sesión guardada nunca sale; un cuerpo colgado se corta a los 20/60 s. Un test
   por caso.
5. **Accesible en lo que se toca (P4–P7, P9–P14):** bordes de controles ≥ 3:1 y texto ≥ 4,5:1 en claro y oscuro,
   también en las páginas públicas (test de contraste); 0 elementos con `data-accion` sin manera de llegar con teclado
   (test que escanea `src/`); objetivos táctiles ≥ 44 px en `pointer: coarse` (test de CSS).
6. **Topes de la captura que no se pasan (R4–R6):** dos pedidos simultáneos no comprometen más que el saldo (pgTAP);
   ningún camino deja una corrida de Apify sin fila o con costo 0 (Vitest con Apify de mentira).
7. **Rápido como hoy:** abrir el Radar, Creadores y una campaña no empeora; la copia local se escribe a lo más cada
   60 s o al ocultar la pestaña (R9).

## 4. Historias de uso (las que mueven el plan)

- Como **persona del equipo**, quiero que Deshacer devuelva una pieza tal como estaba, para no pedirle al cliente que
  apruebe de nuevo por un clic errado.
- Como **cliente con lector de pantalla**, quiero oír solo lo que cambió y no perder el foco al aprobar, para saber si
  se guardó.
- Como **creador en el celular**, quiero que mi dirección llegue como la escribí y saber cuándo mi respuesta ya llegó.
- Como **admin**, quiero que una contraseña robada de equipo no alcance para borrar campañas ni bajar despachos, y que
  mi código me proteja aunque "Exigir código" esté apagado.
- Como **persona que vuelve al Radar después de días**, quiero que me diga que la base está en pausa, no que revise
  mi conexión.

## 5. Las decisiones que este plan toma (supuestos, reversibles)

1. **C1: restaurar, no bloquear.** La revisión ofrecía A (no dejar quitar piezas con aprobación) o B (restaurar todo).
   Se elige **B**, porque A deja sin salida quitar a un creador con piezas aprobadas y la v5 promete que Deshacer
   restaura. Lo quitado va a una **papelera privada** (`private.piezas_quitadas`, fila + comentarios), y una RPC
   `restaurar_piezas_plan` la devuelve **con el mismo id**, solo a quien la quitó y dentro de 24 h; un pg_cron limpia
   la papelera a los 7 días. Así la base no acepta comentarios "del cliente" inventados.
2. **C4: cambiar el link de una pieza aprobada la vuelve a "Por revisar"** (no se rechaza): es lo que significa
   "borrador nuevo" en el flujo de S96. En "Por revisar" el link se puede cambiar como hoy.
3. **C3: id estable + toda la familia.** La base del creador fundido se elige de forma estable (no por seguidores) y
   lo que se guarda por persona se busca por **todos** sus ids (`PID` para cada id, la línea de tiempo con
   `private.familia`, que ya existe).
4. **C6: "hoy" es la fecha de Chile en toda la app**, en `hoyISO` (no solo en Mi día), como pidió el verificador.
5. **SB-01: solo un admin borra campañas** (política nueva); revierte la decisión de S81 en ese punto. Nadie borra
   respuestas del formulario por la API.
6. **SB-05: despachos, solo admin**, con permiso por columna **sin el teléfono**.
7. **SB-08: editar campañas por columna**: solo las que la app escribe (el slice las confirma con `grep` antes).
8. **P1: no partir lo escrito a mano.** El formulario solo separa el número cuando el texto llegó por el
   autocompletar; si lo escribió la persona, a lo más ofrece "¿El 1520 es el número? Pasarlo a Número".
9. **Captura (R4–R6):** el gasto en vuelo cuenta (`tope_usd` mientras está pendiente o corriendo), la fila se crea
   antes de resolver links, POST a Apify no se reintenta y todo pedido a Apify lleva tope de tiempo.

## 6. Lo que NO se hace (y por qué)

**Necesita una decisión del dueño (no hay código que lo cierre):**

- **SB-02, el respaldo de producción.** Sacarlo requiere la cadena de conexión de producción y una frase de cifrado,
  que no pasan por un agente. **Lo que falta:** que el dueño corra `scripts/respaldo.sh volcar` y `verificar` desde el
  Mac antes de cualquier salida y guarde el archivo fuera del repo. S104 deja la sección "Respaldo sin GitHub
  Actions" en el runbook, con los comandos, para que sea copiar y pegar. Mientras no exista, **ninguna salida avanza**
  (ya lo dicen `salida-v4.md` paso 6 y `salida-v5.md` paso 3).
- **SB-03, la pausa de Supabase.** Opciones: plan Pro (definitivo) o un ping externo dos veces por semana (cron de
  Vercel, servicio de cron o recordatorio manual). Es gasto o un servicio externo: lo elige el dueño. El uso diario
  del equipo también la evita.
- **SB-06, consentimiento y retención de lo que deja el creador.** Dos caminos: (A) dejar de copiar a `contactos` y
  que Despacho lea `respuestas_formulario`, o (B) cambiar el texto del consentimiento para que cubra la ficha y otras
  campañas; en los dos, un plazo de borrado de `respuestas_formulario`. Es una decisión legal y de producto, con la
  Ley 21.719 vigente desde el 1 de diciembre de 2026: **conviene decidirla antes de la salida de la v5**. Cuando se
  decida, es un slice chico (S110).
- **SB-07, acceso a `contactos`.** Cerrarlo cambia el modelo ("el equipo ve el contacto de cualquier ficha"), y una
  RPC con tope no impide sacarlo en un bucle: solo agrega rastro. Se deja como está salvo que el dueño quiera el
  rastro (y entonces, como mínimo, darle a la vigía un rol sin acceso a `contactos`). **Decidido el 2026-12-02: sí,
  se cierra (S119): de a pocos por RPC, con registro y tope por hora.** La vigía no lee `contactos`.

**Fuera por tamaño o porque no rinde:**

- **Revincular a mano una publicación con otra pieza** (lo que pediría C2 en el peor caso): C2 se arregla eligiendo
  bien la pieza; una pantalla para mover el vínculo es otro producto.
- **Soft delete general de piezas y campañas:** la papelera de C1 cubre solo lo que Deshacer promete.
- **Comparar el hash de `index.html` al volver a la pestaña** (la versión "mejor todavía" de R7): basta con el aviso
  "Hay una versión nueva del Radar · Recargar" cuando falla un `import()`.
- **Copia local por tabla** (la versión fina de R9): con escribir menos seguido alcanza.
- **Leer el gasto de Apify de corridas sin fila** (`GET /actor-runs` en `reconciliar`, R6): con no perder el `run_id`
  basta; si igual se quiere, va con la activación de la captura.
- **Lo descartado por el verificador** (R3, R11, R12, P2): decidido antes y documentado.

## 7. Slices

Tamaño: **S** ≈ 1 día de agente, **M** ≈ 2, **L** ≈ 3. Agrupados por los archivos que tocan para que vayan **todos en
paralelo**: dos slices no editan la misma función ni el mismo bloque.

| Slice | Qué | Hallazgos | Tamaño | Base | Requiere | Evidencia de HECHO (en `origin/v5`) |
|---|---|---|---|---|---|---|
| S103 | Piezas y campaña: Deshacer que restaura | C1, C2, C4, C5, P8 | L | Sí | la v5 (S97, S102) | `pruebas/s103-*.spec.mjs` |
| S104 | Base y funciones: cerrar lo que la app no usa | SB-01, SB-05, SB-08, SB-04 (admin-usuarios), SB-02 (runbook) | M | Sí | la v5 | `supabase/tests/database/*solo_admin*.test.sql` |
| S105 | Páginas públicas y formulario del creador | P1, P3, P4, P5, P6, P10, P11 (lista pública) | M | No | la v5 | `pruebas/s105-*.spec.mjs` |
| S106 | Red, pausa y deploys: mensajes que dicen la verdad | R1, R2, R7, R8, R9, R10 | L | No | la v5 | `src/calculo/red.test.js` |
| S107 | Teclado, lector y contraste en la app | P7, P9, P11 (app), P12, P13, P14 | M | No | la v5 | `pruebas/s107-*.spec.mjs` |
| S108 | El creador fundido y el "hoy" de Chile | C3, C6 | M | Sí | la v5 | `supabase/tests/database/*historial_familia*.test.sql` |
| S109 | Captura: topes y corridas que no se escapan | R4, R5, R6, SB-04 (captura) | M | Sí | la v5 | `supabase/tests/database/*captura_gasto_en_vuelo*.test.sql` |

"La v5" = S97 y S102 hechos en `origin/v5` (ya lo están): `scripts/prerrequisitos.sh` lo revisa.

## 8. Orden y dependencias

- **Una sola ola, los siete en paralelo.** Ningún slice necesita lo de otro. Si hay que elegir agentes, el orden por
  gravedad es **S103 y S105** (las dos altas: C1 y P1), luego **S104** (seguridad), **S106** (lo que se vive hoy con
  la pausa), **S108**, **S107** y al final **S109** (la captura está apagada).
- **Archivos compartidos sin pisarse** (funciones o bloques distintos; el rebase los junta):
  - `src/datos/trabajo.js`: S103 (`restaurarCreadores`, `COLUMNAS_PLAN`) y S106 (`traducir`, la detección de red).
  - `src/vistas/publicaciones.js`: S106 (el `import()` de Importar cifras) y S109 (`pedirCifras` tras el corte).
  - `supabase/functions/*/manejador.js`: S104 solo `admin-usuarios`; S109 solo `captura`. Cada uno agrega su
    `tieneCodigo` en su `repo.js`.
  - CSS: S105 solo `src/estilos/formulario-publico.css`, `publico-lista.css` y `publico-revision.css` (y su test
    nuevo `contraste-publico.test.js`); S107 solo `src/estilos/b/` y `contraste-b.test.js`.
  - `docs/salida-v5.md`: los cuatro con base (S103, S104, S108, S109) agregan su sección y suben la cuenta de
    migraciones en "Datos fijos". El que empuja después rebasea y suma la suya; las secciones van en el orden de las
    migraciones.
  - `docs/manual-del-radar.md`: capítulos distintos (S103 campaña y piezas; S105 páginas públicas; S107 lo que cambie
    de nombre).
- **Migraciones:** `npx supabase migration new <nombre> < /dev/null` con timestamp **posterior a la última de
  `origin/v5`**; si otro empujó antes, `git mv` a un timestamp nuevo antes del push.
- **Códigos de error:** el próximo libre es **VR015**; si S103 necesita uno, es suyo. Ningún otro slice crea códigos.

## 9. Riesgos

| Riesgo | Qué tan probable | Qué se hace |
|---|---|---|
| Cerrar permisos rompe algo que la app sí usa (SB-05, SB-08) | Media | Antes de la migración, `grep` de cada escritura y lectura (`src/`, RPC invoker, triggers, importador, vigía); el pgTAP prueba lo que la app hace además de lo que se cierra; prevuelo de solo lectura en producción (conteos) |
| La papelera de C1 abre una puerta para insertar comentarios falsos | Baja | `security definer` en `private`, solo restaura filas de la papelera, solo a quien quitó y dentro de 24 h; pgTAP con otro usuario y con un id que no es suyo |
| `hoyISO` con la zona de Chile cambia tests que dependían de la zona del aparato (C6) | Media | Tests con `TZ` distinta y relojes falsos; el cambio en un solo lugar |
| Cambiar la base del creador fundido (C3) reordena listas o ids que otros guardaron | Media | La base nueva se elige estable y, para lo ya guardado, `PID` resuelve todos los ids; test con seguidores que se cruzan |
| Dos slices con migración empujan casi a la vez | Alta | Rebase justo antes del push; renombrar el timestamp con `git mv`; repetir `base-local.sh todo` si el rebase trajo migraciones |
| El kit visual cambia en muchas pantallas (contraste, objetivos táctiles) | Media | Cada slice explica cada par que cambie; nada de desbordes nuevos a 390 px |
| Sin CI, los E2E no corren | Alta mientras siga la pausa | Se escriben para la CI (`npx playwright test --list` sin errores); todo lo local en verde |

## 10. Criterios de aceptación generales (todos los slices)

- **Paso 0:** `bash scripts/prerrequisitos.sh S1NN` dice `LISTO`.
- **Tests primero** (`superpowers:test-driven-development`): por cada hallazgo, primero el test que falla y muestra
  el problema (Vitest, pgTAP o E2E), después el arreglo. Los ids (C1, P1…) van en el nombre o el comentario del test.
- **Todo en verde antes de empujar:** `npm run lint`, `npm run typecheck`, `npx vitest run --testTimeout=120000`,
  `npm run build`, `npm run build:test`, `node scripts/chequeo-datos.js`, `node scripts/puente-libres.mjs` y, si tocó
  `supabase/`, `bash scripts/base-local.sh todo`. Los E2E en `pruebas/`, con `npx playwright test --list` sin errores.
- **Base:** RLS una política por comando (modelo S81), lo nuevo en `public` sin permisos salvo `grant` explícito,
  funciones `security definer` solo en `private` con `search_path = ''`, pgTAP en `supabase/tests/database/`, sección
  en `docs/salida-v5.md` (prevuelo de solo lectura, riesgo, aplicar, verificación, vuelta atrás) y la cuenta de
  migraciones al día. Producción no se toca: solo lectura (catálogos y conteos) para el prevuelo.
- **Datos:** todo lo que cambia datos pasa por `guardando()` y avisa con `{deshacer, que}`; clics con `data-accion`;
  textos en español de Chile, cortos (`design:ux-copy`).
- **Lo visual:** `npm run revision-visual -- origin/v5 [--vistas …] [--anchos …] --detalle`, mirar las capturas y
  explicar en las notas **cada par que cambie**; **sin desbordes** a 390 px ni montados nuevos; claro y oscuro.
- **Docs al día:** el área en `docs/arquitectura/`, el manual si cambia lo que se ve, `docs/ESTADO.md` si cambia el
  estado, `CLAUDE.md` solo si cambia el mapa; el porqué va a "Notas de ejecución" del slice.
- **Sin datos personales** en código, tests, commits ni mensajes; fixtures sintéticos.
- Commits en español con la línea `Co-Authored-By`; push directo a `v5` (`git fetch origin && git rebase origin/v5
  && git push origin HEAD:v5`), sin PR mientras la CI siga en pausa. Al final, servidores apagados y worktree y rama
  local borrados.

## 11. Preguntas para el dueño

Ninguna bloquea los slices: se construye con lo de §5. Las de §6 (respaldo, pausa, consentimiento y contactos) sí
bloquean **la salida a producción** en lo que a cada una le toca:

1. **Respaldo (SB-02):** ¿lo sacas tú desde el Mac con la sección nueva del runbook antes de la salida de la v4?
2. **Pausa (SB-03):** ¿plan Pro o ping externo? Mientras tanto, entrar al Radar al menos una vez por semana.
3. **Consentimiento (SB-06):** ¿dejar de copiar a `contactos` (A) o cambiar el texto (B)? ¿Cuántos días después del
   fin de la campaña se borran las respuestas del formulario (se propone 90)? **Decidido el 2026-12-01: A, y las
   respuestas no se borran nunca. Hecho en S110.**
4. **Contactos (SB-07):** ¿se deja como está? **Decidido el 2026-12-02: no, se cierra. Hecho en S119.**

## 12. Revisión final (2026-11-30): qué quedó resuelto

Revisión de `79d0219..origin/v5` con los siete slices adentro (S103–S109; no faltó ninguno). Todo en verde en local:
lint, typecheck, Vitest (4.398 tests), los dos builds, `chequeo-datos`, `puente-libres`, `base-local.sh todo` (62
archivos pgTAP, 2.614 aserciones) y `npx playwright test --list` (550 tests en 115 archivos). Los E2E nuevos
(`pruebas/s103-*`, `s104-*`, `s105-*`, `s107-*`) no han corrido: esperan Docker o la CI.

**Kit visual** (`79d0219` contra `origin/v5`): con `--detalle`, 76 pares y 64 iguales; con `--anchos
320,360,390,414,600,768,1024 --temas claro`, 133 pares y 112 iguales. Sin desbordes, sin montados y 0 errores de
consola. Lo distinto es solo lo esperado: el panel de una pieza (la nota "Cambiar el link la vuelve a Por revisar" de C4
y "Lo verá el cliente" de P8; a 320 px cabe en una fila), el formulario público ("Sí, acepto" y "No, gracias" con borde
a 3:1, P6) y la lista pública (borde a 3:1 y la opción elegida con ✓, P6).

**Resuelto** quiere decir: el arreglo está en `origin/v5` y su test (pgTAP, Vitest o E2E escrito) lo cubre. Nada de
esto está en producción todavía: sale con `docs/salida-v5.md`.

| Id | ¿Resuelto? | Cómo (y lo que queda) |
|---|---|---|
| C1 | Sí | S103: papelera `private.piezas_quitadas` (trigger antes de borrar) y `restaurar_piezas_plan`: vuelve con el mismo id, estado, borrador, revisión y comentarios (pgTAP 39). Solo quien quitó, 24 h; pg_cron limpia a los 7 días |
| C2 | Sí | S103: `private.vincular_pieza` elige primero la aprobada, después la por revisar, después la fecha (pgTAP 39) |
| C3 | Sí | S108: id estable del fundido (`baseEstable`: el alta manual o el menor id), `PID` con todos sus ids y `linea_de_tiempo` con `private.familia` (pgTAP 38_historial_familia, Vitest) |
| C4 | Sí | S103: un link nuevo en una aprobada la vuelve a Por revisar (trigger); Deshacer devuelve link y estado |
| C5 | Sí | S103: el Deshacer de "Asignar a…" no avisa al de antes y descuenta el aviso sin leer del que la recibió (pgTAP 39) |
| C6 | Sí, en lo que pedía | S108: `hoyISO` es la fecha de Chile en toda la app (Mi día, alertas, recordatorios). Quedan con la hora del aparato textos relativos ("ayer" del Historial, la bandeja, Eficiencia): no deciden vencimientos |
| SB-01 | Sí | S104: solo un admin borra campañas; nadie borra `respuestas_formulario` por la API (pgTAP 38_solo_admin) |
| SB-05 | Sí | S104: `despachos` solo admin y por columna, sin el teléfono. La revisión final arregló `scripts/supabase-acceso-api.mjs` (CI de la base), que todavía pedía `select=*` |
| SB-08 | Sí | S104: editar `campanas` por columna (las siete que escribe la app) y crear solo con `origen = 'radar'` |
| SB-04 | Sí | S104 (`admin-usuarios`) y S109 (`captura`): con un código verificado y sesión aal1, 403 aunque "Exigir código" esté apagado (Vitest) |
| R1 | Sí (sin probar contra la pausa real) | S106: sonda `/auth/v1/health` y "puede que la base esté en pausa"; con la sesión guardada no manda a Entrar. Probado con Vitest y una URL inventada, no con el 540 real |
| R2 | Sí | S106: `calculo/red.js` reconoce "Load failed" y status 0 como falta de red |
| R7 | Sí | S106: "Hay una versión nueva del Radar · Recargar" en los `import()` fuera de `irA` y en `vite:preloadError` |
| R8 | Sí | S106: nada sale como anónimo con sesión guardada; se rechaza como falta de red (reintentable) |
| R9 | Sí | S106: la copia local a lo más cada 60 s, en reposo, y al ocultar la pestaña o salir |
| R10 | Sí | S106: el tope de 20/60 s cubre también el cuerpo de la respuesta |
| R4 | Sí | S109: lo en vuelo cuenta (`tope_usd`) y `reservar_captura` reserva con candado (pgTAP 40) |
| R5 | Sí | S109: la fila de "Actualizar cifras" nace antes de resolver links; índice único en vuelo; links de a 8 con 20 s en total |
| R6 | Sí | S109: POST a Apify sin reintento, 20 s por pedido, el run_id se reintenta y nunca queda costo 0 con corrida cobrada |
| P1 | Sí | S105: lo escrito a mano no se parte; "¿El 1520 es el número? Pasarlo a Número" |
| P3 | Sí | S105: "No, gracias" dice "Toca Enviar respuesta…"; el agradecimiento va en Recibido |
| P4 | Sí (sin lector real) | S105: el `<main>` ya no es región viva; el resumen de errores se escribe solo al enviar |
| P5 | Sí (sin lector real) | S105: el foco no se pierde y "Guardando…"/"No se guardó · Reintentar" se anuncian |
| P6 | Sí | S105: bordes ≥ 3:1 y la opción elegida con marca, no solo color (`contraste-publico.test.js`) |
| P7 | Sí | S107: la fila de "Vista lista" abre la ficha con Enter |
| P8 | Sí | S103: un borrador por pestaña; en la del cliente, "Lo verá el cliente" |
| P9 | Sí | S107: pestañas y meses de Campañas devuelven el foco; flechas, Inicio y Fin en las pestañas |
| P10 | Sí | S105: el combobox dice cuántas opciones calzan o que no hay ninguna |
| P11 | Sí | S105 (Reintentar de la lista pública) y S107 (casillas de Creadores y de las piezas): 44 px al tacto |
| P12 | Sí | S107: el texto sobre el rojo de peligro llega a 4,5:1 en oscuro |
| P13 | Sí | S107: el indicador es `role="status"` y "Reintentar"/"Cerrar" es un botón aparte |
| P14 | Sí | S107: "comparar" dice el creador, los "Quitar" del dock dicen de quién son y el buscador tiene etiqueta |
| SB-02 | No (decisión del dueño) | Sin respaldo real de producción. El runbook tiene "Respaldo sin GitHub Actions (desde el Mac)": falta que el dueño lo corra |
| SB-03 | No (decisión del dueño) | Plan Pro o ping externo. Sin decidir |
| SB-06 | **Sí (S110, 2026-12-01)** | El dueño eligió A y que las respuestas no se borren nunca. Migración `formulario_sin_contactos`: `enviar_formulario` ya no copia a `contactos` (lo ya copiado no se toca); el despacho lee `respuestas_formulario`. pgTAP `42_formulario_sin_contactos` (PRD v5.2 §2.1) |
| SB-07 | **Sí (S119, 2026-12-02)** | El dueño dijo que sí a cerrarlo. Migración `contactos_de_a_uno`: la Data API ya no da el RUT, el teléfono, la dirección, el correo ni `extra` de `contactos` (grant por columna); la ficha lee por `contacto_de` (hasta 20 ids, registro en Auditoría y tope de 200 personas por hora, VR016) y los conteos por `contar_con_dato`. pgTAP `48_contactos_de_a_uno` |
