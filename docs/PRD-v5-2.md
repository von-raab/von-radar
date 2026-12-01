# PRD — Radar v5.2 "Arreglos y orden": la auditoría del 2026-12-01 y el repo listo para quien llega

**Fecha:** 2026-12-01 · **Estado:** plan pedido por el dueño ("arregla todo con PRD y después las slices; y ordena el
proyecto en general con carpetas, .md y notas para los siguientes programadores") · **Slices:** S110–S117 · **Base:**
`origin/v5` (S110–S113, salen con la v5) y `origin/orden-archivos` (S114–S117, salen con el paso 4 de "Mañana" de
[ESTADO](ESTADO.md)) · **Entrada:** [auditoría del 2026-12-01](auditoria-2026-12-01.md) (SEG, BUG, UX, CAR, COD) y la
revisión posterior PT-1..PT-4, que está en la misma auditoría.

> **Prompt para Conductor (en cada slice):** el paso 0 es el del doc del slice (dos comandos: la rama al día y lo que
> requiere). `scripts/prerrequisitos.sh` no conoce S110–S117 ni la rama `orden-archivos` (§8): no lo uses para estos.
> Si el paso 0 no da lo esperado, detente y reporta.

## 1. Intención y por qué

El dueño deja el repo a otra persona. Dos cosas tienen que estar listas para ese día:

1. **Lo que sale a producción con la v5 no puede perder ni exponer datos.** La auditoría del 2026-12-01 (cinco
   revisiones de solo lectura sobre `orden-archivos`, que contiene toda la `v5`) no encontró nada crítico, pero sí un
   Deshacer que borra trabajo de otros, un cliente que aprueba algo que no vio, RUT y teléfonos que quedarían en un
   historial que lee todo el equipo, un enlace de acceso que se podría desviar, un aviso de error que no se ve y un
   tope de carga que salta con mala señal. Además, la Ley 21.719 rige desde hoy: el formulario del creador copia su
   teléfono y su dirección a una tabla que no promete (SB-06).
2. **Quien llega mañana tiene que orientarse en 10 minutos.** Hoy el repo tiene ~900 archivos en `src/`, `pruebas/`,
   `scripts/`, `supabase/` e `importador/` y ninguna carpeta dice qué va en ella; las reglas de "qué va dónde" viven en
   `CLAUDE.md` (~300 líneas, escrito para agentes) y en `docs/arquitectura/`; quedan nombres que mienten (los "B" de un
   diseño que ya es el único), código muerto que los docs presentan como vivo y la fecha de Chile calculada en nueve
   archivos con dos desfases de signo opuesto.

La v5.2 arregla **todo lo de la auditoría que se arregla con código y no necesita la CI andando**, en dos tandas: lo que
el dueño pidió antes de la salida de la v5 va en `v5`; el resto, en `orden-archivos`, donde ya está la estructura de
carpetas nueva. Lo grande que necesita los E2E corriendo y lo que el dueño decidió dejar va en §6, con su porqué.

## 2. Los problemas, por tema

Cada uno con su id de la auditoría (lo usan los slices y los commits), la gravedad de la auditoría y el escenario, sin
datos de personas. "@x" es un creador cualquiera. El detalle técnico (dónde, arreglo, esfuerzo) está en la auditoría:
aquí va lo que hace falta para entender el plan.

### 2.1 Antes de la salida de la v5: datos del creador (SB-06)

| Id | Gravedad | Qué pasa | Escenario |
|---|---|---|---|
| **SB-06** | Media (urgente por la ley) | Al responder "Sí" en el formulario público, `enviar_formulario` copia teléfono y dirección a `contactos`, que lee todo el equipo y no se borra; el texto que el creador acepta dice "solo para enviarme el producto de esta campaña". | @x acepta para la campaña A; meses después su teléfono sigue en su ficha y alguien lo usa para otra campaña. |
| **BUG-3** | Media | Reimportar deja en null el teléfono y la dirección que el formulario ya copió a `contactos` (el importador manda columnas null). | Tras el import semanal, la ficha de @x pierde la dirección que dejó en el formulario el mes pasado. |
| **BUG-8** | Baja | El importador deja pasar fechas imposibles (`2026-02-30`); Postgres las rechaza y la carga queda a medias. | Una planilla con un día mal escrito corta el import a mitad de camino. |

**Decisión del dueño (2026-12-01): opción A.** El formulario deja de copiar a `contactos`; lo que el equipo necesita
para despachar a esa campaña se lee de `respuestas_formulario` de esa campaña. **Lo ya copiado no se toca.** **Las
respuestas del formulario no se borran nunca** (sin plazo de borrado, sin pg_cron). BUG-3 y BUG-8 van con SB-06 porque
son el mismo archivo del importador y BUG-3 borraría justo lo que "no se toca".

### 2.2 Antes de la salida de la v5: piezas y la revisión del cliente

| Id | Gravedad | Qué pasa | Escenario |
|---|---|---|---|
| **BUG-1** | Media | Deshacer "Armar las piezas comprometidas" o "Agregar pieza" borra también las que después se aprobaron, comentaron o publicaron, y no deja otro Deshacer. | Se arman 6 piezas; el cliente aprueba 2 y comenta 1; alguien aprieta el Deshacer que seguía en la barra: se van las 6 con la aprobación y el comentario. |
| **BUG-2** | Media | El cliente aprueba un borrador que no vio: si el equipo cambia el link con la página del cliente abierta, Aprobar aprueba el link nuevo. | El cliente mira el corte A; el equipo pega el corte B; el cliente aprieta Aprobar y queda aprobado B. |
| **BUG-4** | Baja | Deshacer devuelve una pieza a una campaña de la que el creador ya salió: invisible en el Radar, pero cuenta en el cruce y la ve el cliente. | Se quita una pieza de @x, después se quita a @x de la campaña, y alguien deshace lo primero. |

### 2.3 Antes de la salida de la v5: datos de contacto y el acceso

| Id | Gravedad | Qué pasa | Escenario |
|---|---|---|---|
| **SEG-1** | Media | El editor guarda RUT, teléfono, correo y dirección como filas de `ediciones`, con historial; la carga baja `ediciones` entera a cada miembro y nunca se borra. Hoy hay 0 filas de esos campos en producción: el riesgo empieza con la primera corrección. | Alguien corrige el teléfono de @x en la ficha: el número viejo y el nuevo quedan para siempre en la copia local de todo el equipo. |
| **SEG-2** | Media (alta si el comodín sigue) | Con el comodín de previews en las Redirect URLs, cualquiera crea un proyecto de Vercel con ese nombre, pide un Magic Link para un correo del equipo y se queda con la sesión. La plantilla de Magic Link es la de Supabase. | Un correo "Tu enlace para entrar" que alguien del equipo no pidió, con un enlace que lleva a otro dominio. |
| **BUG-9** | Baja | Captura (apagada): un error antes de llamar a Apify deja trabado "Actualizar cifras" hasta el día siguiente. | El día que se encienda, un error de red en el primer paso bloquea la campaña 24 h. |
| **BUG-10** | Baja | Eliminar a un admin con Auth caído lo deja como `equipo`. | Un admin intenta eliminar a otro durante una caída de Auth: queda una cuenta a medio borrar con otro rol. |

SEG-2 tiene dos partes: **el panel** (borrar el comodín; paso 2 de [despliegue.md](despliegue.md)), que hace el dueño
sin código, y **el código** (una plantilla propia de Magic Link sin el enlace de Supabase y los pasos del panel al día),
que va en S112. BUG-9 y BUG-10 van con la v5 porque la salida de la v5 ya despliega `captura` y `admin-usuarios`: en
`orden-archivos` obligarían a un despliegue de funciones que esa rama no tiene.

### 2.4 Antes de la salida de la v5: lo que se ve cuando algo falla

| Id | Gravedad | Qué pasa | Escenario |
|---|---|---|---|
| **UX-1** | Alta | Desde 1100 px de ancho, "No se guardó · Reintentar" vive al fondo de la barra lateral y queda fuera de la pantalla; en el celular, tapado por la ficha abierta. | En un notebook de 1440×900 alguien guarda una nota sin red: no ve el aviso, cierra la pestaña y la nota se pierde. |
| **UX-2** | Alta | "Recordarme" desde la ficha (o con H) no se usa con teclado: Tab no sale del campo y Enter no guarda. | Quien trabaja con teclado no puede ponerse un recordatorio. |
| **CAR-4a** | Media | La carga tiene un tope de 15 s en total; con 3G usa ~12 s, y con algo peor de señal sale "El Radar no está respondiendo" aunque los datos vienen llegando. | En un auto con señal débil el Radar se rinde a los 15 s con la carga al 90 %. |

### 2.5 Una sola hora de Chile (PT-1)

| Id | Gravedad | Qué pasa | Escenario |
|---|---|---|---|
| **PT-1** | Media (causa de BUG-11 y BUG-12) | La fecha y la hora de Chile se calculan en 9 archivos (`ui/fechas.js` y ocho de `calculo/`): 7 copias de "sumar días" con 4 nombres, 3 formateadores y 2 desfases con signo opuesto. Cada arreglo de fechas toca un lugar y deja los otros. | Un cambio del horario de verano se arregla en recordatorios y sigue mal en el formulario. |
| **BUG-11** | Baja | El enlace del formulario vence una hora antes el día que termina el horario de verano. | Un creador abre su enlace a las 23:30 del último día y ya venció. |
| **BUG-12** | Baja | Auditoría y Eficiencia cuentan "hoy", 7, 30 y 90 días desde la medianoche del aparato, no la de Chile. | Un admin de viaje en Europa ve el "hoy" de Auditoría corrido. |
| **BUG-7** | Baja | El corrector del navegador ("Psaje 7" → "Pasaje 7") se toma como autocompletar y separa calle y número. | Un creador con el corrector encendido termina con la calle partida. |

BUG-7 va aquí porque vive en `calculo/formulario.js`, que PT-1 también toca (`venceFormulario`).

### 2.6 Pruebas y CI que revisan lo que prometen

| Id | Gravedad | Qué pasa |
|---|---|---|
| **PT-2** | Media | La CI no revisa que `src/datos/tipos-de-la-base.js` esté al día: el test se salta sin el Postgres de Homebrew. Una migración sin tipos rehechos pasa la CI y tsc revisa contra una base vieja. |
| **COD-2** | Alto (valor) | La suite se pasa de tiempo con el Mac cargado: Postgres se levanta 3 veces, `limpiar-ramas.test.js` arma un repo por test, `vivo.test.js` espera tiempos reales, el fixture del importador se importa 48 veces. Hoy se corre con `--testTimeout=120000`. |
| **COD-10** | Medio | 14 tests fuera de `revisiones/` leen código por ruta y comparan texto: se rompen al mover un archivo y no prueban comportamiento. |

### 2.7 Uso, teclado y textos que quedan

UX-3 a UX-11 (la barra lateral bajo el pliegue, la barra de comparar invisible que recibe el foco, el foco que cae en el
body tras el lote, el mensaje del lote que no se limpia al deshacer, Buscar en el celular, la ficha en el celular, la
tarjeta con enlaces adentro, botones de un símbolo sin nombre, el texto pegado de los recordatorios), BUG-5 (Deshacer
"Quitar" en lote se traga una falla de red) y BUG-6 (doble clic en Quitar responsable). Escenarios y lugares: tabla
"UX/UI y accesibilidad" y "Bugs" de la auditoría. Todos S salvo UX-9 (M).

### 2.8 Carga que no se ve

CAR-1 (109 KB de comentarios en el CSS que bloquea el primer pintado), CAR-2 (`main.js` se pide recién al terminar la
carga), CAR-3 (las páginas públicas encadenan tres pasos y no hay `preconnect`), CAR-6 (siete tablas se releen justo
después de la carga), CAR-8 (dos pesos de Barlow en las páginas públicas) y CAR-9 (poses de Kal.AI de 34–87 KB para
84 px). Ninguna cambia lo que se ve salvo, quizás, CAR-8; juntas restan ~1 s al Home en 4G lenta.

### 2.9 Orden para el que llega

Lo pidió el dueño explícitamente. **Qué le falta hoy a una persona nueva para orientarse en 10 minutos** (revisado en
`origin/orden-archivos`, que tiene la estructura final):

1. **Ninguna carpeta de código dice qué va en ella.** `src/calculo/` tiene 145 entradas, `src/vistas/` 91 (y 9
   subcarpetas de vistas partidas), `src/datos/` 76, `src/ui/` 67, `pruebas/` 125, `scripts/` 37 (respaldo, vigía,
   base local, tipos, revisión visual… sin índice), `importador/` 30. Las reglas que deciden dónde va algo
   (`calculo/` es puro; `datos/` es lo único que habla con Supabase; `sesion/` no importa `ui/`; `publico/` no usa
   supabase-js; `revisiones/` son los tests que leen todo `src/`) están solo en `CLAUDE.md` y en
   `docs/arquitectura/reglas-del-codigo.md`. Quien abre la carpeta en GitHub o en el editor no las ve.
2. **Hay cuatro puertas y ningún camino.** `README.md` → `docs/ESTADO.md` → `CLAUDE.md` → `docs/arquitectura/README.md`
   → 18 archivos de área. Los tres flujos que más se repiten (**una migración, un slice, una salida**) están repartidos
   entre `CLAUDE.md`, `docs/supabase.md`, los `salida-*.md` (708 a 2.595 líneas), el runbook §9 y el §10 de cada PRD.
   No hay una página que diga "haz esto, en este orden, y el detalle está aquí".
3. **Las decisiones no tienen dirección.** Lo que decidió el dueño está en ESTADO y en el §5 de cada PRD; el porqué de
   una pieza de código, en "Notas de ejecución" de un slice entre 110; lo que se decidió **no** hacer (la captura
   apagada que se queda, "Importar mis datos"), en ninguna parte. Nadie sabe dónde buscar "¿esto fue a propósito?".
4. **Nombres y docs que mienten.** ~20 nombres con la B de un diseño que ya es el único y `B` como nombre del
   benchmark (COD-4); `ACCIONES_DESHACER`, que nadie usa y los docs presentan como lo que decide qué se deshace
   (COD-1); docs que describen código que ya no está (COD-13); dos `reporte-final.css` (COD-12); 72 declaraciones CSS
   que nunca aplican (COD-5); exports sin uso (COD-11); una `F` local que tapa la de filtros (COD-14); el tema en dos
   archivos (COD-7); la validación del brief duplicada y distinta (COD-6); `sharp` en `dependencies` (COD-15).
5. **Textos que la persona ve con dos nombres** (UX-12 a UX-17): el pie del Home que habla de una demostración, el
   estado de una campaña con dos palabras, cinco formatos de fecha, un globo roto, "Crear campaña" sin señal, el id
   interno de Lefty en la cabecera de la ficha.

**Lo que se hace** (S114, con lo de código en S115 y S117):

- **Un `README.md` corto en cada carpeta principal:** `src/`, `src/app/`, `src/datos/`, `src/calculo/`, `src/vistas/`,
  `src/ui/`, `src/publico/`, `src/sesion/`, `src/estilos/`, `src/revisiones/`, `supabase/`, `supabase/migrations/`,
  `supabase/functions/`, `pruebas/`, `scripts/`, `importador/` y `docs/` (17). Cada uno, **30 líneas o menos**, con
  tres partes fijas: **Qué hay aquí** (los grupos y el archivo de entrada, no la lista de archivos, que envejece),
  **Qué NO va aquí** (y adónde va) y **Más** (el enlace al área de `docs/arquitectura/` y al test que vigila la regla).
  **Enlazan, no repiten:** una regla de `CLAUDE.md` se nombra en una línea con su enlace. Excepción a "sin listas":
  `scripts/README.md` y `supabase/functions/README.md` traen una tabla de una línea por script o función, porque son
  comandos que alguien corre o despliega; un test revisa que la tabla esté completa. No llevan README las subcarpetas
  de vistas partidas (`vistas-partidas.test.js` ya dice su regla), `src/crear-clave/`, `pruebas/vigia/`,
  `supabase/tests/` ni `supabase/templates/`: las cubre el README de su carpeta madre.
- **`docs/EMPEZAR-AQUI.md`** (no un `CONTRIBUTING.md`: el repo es en español y un solo archivo evita dos puertas):
  los primeros 10 minutos (qué leer y en qué orden), instalar, correr y probar (enlazando los comandos de `CLAUDE.md`,
  sin copiarlos), **el flujo de una migración, de un slice y de una salida** como listas numeradas de pasos cortos con
  el enlace al detalle de cada uno, **dónde está cada decisión** (una tabla: del dueño, de diseño del código, el porqué
  de algo, lo que no se hace) y "Lo que sabemos que falta" (enlace a §6 de este PRD y a la auditoría).
- **`README.md` raíz** que apunte bien: qué es, `docs/ESTADO.md` primero (el test lo exige), `docs/EMPEZAR-AQUI.md`
  segundo, los documentos de la agencia y nada más de desarrollo (hoy repite comandos de `CLAUDE.md`). `CLAUDE.md`
  suma una línea en "Por dónde empezar" que nombra `EMPEZAR-AQUI.md` y los README de carpeta.
- **La limpieza barata de la auditoría:** COD-1, COD-13 (S114); COD-4, COD-5, COD-7, COD-11, COD-12, COD-14, COD-15
  (S115); COD-6 y UX-12 a UX-17 (S117).

### 2.10 Decisiones del dueño que este plan solo registra

| Id | Qué | Decisión |
|---|---|---|
| **PT-3** | La captura con Apify (apagada) son ~5.400 líneas entre la función `captura`, sus fixtures, `calculo/captura.js`, las vistas y la base. | **Se queda** (2026-12-01). No se toca ni se borra; sigue apagada sin `APIFY_TOKEN`. |
| **PT-4** | "Importar mis datos" del menú Más (rescate de la versión sin login, ~460 líneas). | **Se queda por ahora** (2026-12-01). No se toca. |
| **SB-06** | Consentimiento del formulario. | Opción A y sin plazo de borrado (§2.1). |
| — | Qué va antes de la salida de la v5. | S110 (SB-06), BUG-1, BUG-2, BUG-4, SEG-1, SEG-2 (código), UX-1, UX-2 y CAR-4a. |

## 3. Objetivos (medibles en los tests, no en opiniones)

1. **El formulario no copia (SB-06):** tras `enviar_formulario` con "Sí", `contactos` queda con **0 filas nuevas y 0
   cambiadas** (pgTAP); "Descargar envíos" y todo lo que el equipo usa para despachar a esa campaña muestra el
   teléfono y la dirección de `respuestas_formulario` (Vitest); `respuestas_formulario` no tiene política de borrar
   ni job de limpieza (pgTAP). Reimportar no deja en null un campo de `contactos` que la fuente trae vacío (BUG-3) y
   una fecha imposible se rechaza antes de escribir (BUG-8), con un test cada uno.
2. **Deshacer no borra trabajo ajeno y el cliente aprueba lo que vio (BUG-1, BUG-2, BUG-4):** deshacer "Armar" con una
   pieza aprobada, una comentada y una publicada deja esas 3 y dice cuántas se quedan (pgTAP + Vitest); aprobar con un
   link que ya cambió responde `borrador_cambio` y la página se pone al día (pgTAP + Vitest); restaurar una pieza de
   un creador que ya salió responde VR015 (pgTAP).
3. **Ningún dato de contacto en `ediciones` (SEG-1):** la base rechaza una fila de `ediciones` con un campo de
   `private.campo_sensible` y el editor guarda esos campos en `contactos` (pgTAP + Vitest); `CAMPOS_PERSONALES` y
   `private.campo_sensible` traen la misma lista (test). La plantilla de Magic Link del repo no usa
   `{{ .ConfirmationURL }}` (test en `scripts/`) (SEG-2).
4. **El error se ve y la carga no se rinde antes de tiempo (UX-1, UX-2, CAR-4a):** a 1280×860, 1440×900 y 390 px con
   la ficha abierta, "No se guardó · Reintentar" está dentro de la pantalla (E2E); "Recordarme" se llena y se guarda
   solo con teclado (E2E); una carga que avanza cada 5 s durante 30 s no da error y una que no avanza en 15 s sí
   (Vitest con reloj falso).
5. **Una sola hora de Chile (PT-1):** `src/calculo/fechas.js` es el único lugar de `src/` que define "hoy", sumar días
   y las partes de una fecha en Chile (un test en `revisiones/` lo busca); BUG-11 y BUG-12 con su test en la semana
   del cambio de horario y con `TZ` distinta.
6. **La CI revisa lo que promete (PT-2, COD-2, COD-10):** `ci.yml` corre `node scripts/tipos-de-la-base.mjs --revisar`
   contra el Postgres de `supabase start` y falla si el archivo no está al día; `npx vitest run` sin `BASE_LOCAL=1`
   no levanta Postgres y pasa con el `testTimeout` por defecto; 0 tests fuera de `revisiones/` leen código por ruta.
7. **Quien llega se orienta en 10 minutos (§2.9):** las 17 carpetas tienen su README de ≤ 30 líneas con "Qué hay aquí"
   y "Qué NO va aquí", sus enlaces llegan, y la tabla de `scripts/` y la de `supabase/functions/` están completas (test
   en `scripts/docs-enlaces.test.js`); `README.md` enlaza `ESTADO.md` y después `EMPEZAR-AQUI.md`; 0 nombres de COD-4
   en `src/` y `pruebas/` (`un-solo-diseno.test.js`, lista `VIEJOS`).
8. **Rápido como hoy o más:** el CSS del primer pintado sin comentarios; `main.js` pedido antes de que termine la carga;
   cada pose de Kal.AI ≤ 40 KB. Nada de esto cambia un umbral de tiempo de los E2E.

## 4. Historias de uso

- Como **creador**, quiero que mi teléfono y mi dirección se usen para el envío de esa campaña y nada más, como dice
  lo que acepté.
- Como **persona del equipo**, quiero que un Deshacer tardío no se lleve lo que el cliente ya aprobó, y ver el aviso de
  "No se guardó" aunque tenga la ficha abierta en un notebook.
- Como **cliente**, quiero que mi aprobación quede pegada al borrador que vi.
- Como **admin**, quiero que corregir un RUT no lo deje en la copia local de todo el equipo para siempre, y que nadie
  pueda desviar un enlace de acceso a otro dominio.
- Como **programador nuevo**, quiero abrir cualquier carpeta y saber en un minuto qué va ahí y qué no, y tener una
  página con los pasos de una migración, un slice y una salida.

## 5. Las decisiones que este plan toma (supuestos, reversibles)

1. **SB-06, dónde lee el despacho:** "Descargar envíos" (S95) ya lee `respuestas_formulario`; S110 revisa con `grep`
   todo lo que lea `contactos.telefono` o `contactos.direccion` para despachar a una campaña y lo pasa a la última
   respuesta del creador en esa campaña. La ficha sigue mostrando `contactos` (lo que el equipo cargó), sin lo del
   formulario. El texto del consentimiento no cambia: con A, dice la verdad.
2. **BUG-1:** una RPC con candado, como `quitar_agregados`, quita solo las piezas que siguen como se crearon
   (pendientes, sin borrador, sin comentarios, sin publicación vinculada) y devuelve cuántas se quedan y por qué; el
   aviso lo dice.
   No se ofrece un Deshacer del Deshacer.
3. **BUG-2:** `revisar_pieza` recibe el `borrador_link` que vio el cliente; si no coincide, responde `borrador_cambio`
   y la página lo maneja con `ponerAlDia`. Como `revisar_pieza` llega con la v5 y no está en producción, se cambia la
   firma sin dejar la vieja.
4. **BUG-4:** `private.restaurar_piezas_plan` exige que el creador siga en la campaña (`private.familia`) o responde
   VR015 con un mensaje nuevo (`sin_creador`). Ningún slice crea un código VR nuevo; si S111 lo necesita, es VR016.
5. **SEG-1:** el editor escribe los campos de contacto en `contactos` (una RPC o una política acotada; hoy
   `datos/contactos.js` solo lee), con el historial que enmascara los sensibles; `ediciones` los rechaza con un check
   sobre `private.campo_sensible` (hoy 0 filas en producción: el prevuelo lo confirma). CAR-10 (la última edición por
   campo) no entra: con SEG-1 `ediciones` ya no trae lo sensible y tiene 0 filas.
6. **SEG-2:** plantilla propia `supabase/templates/enlace-magico.html` que no trae enlace ("Para entrar al Radar, pídele
   a un admin que te mande un enlace"), en `config.toml` y en `scripts/configurar-correo-produccion.sh` (que ya sube
   invitación y recuperación); `otp_expiry` no cambia.
7. **UX-1:** los errores de guardado se muestran también en una franja fija arriba del contenido, visible con la ficha
   abierta; "Toca" → "Aprieta" en escritorio. **CAR-4a:** el tope pasa a "15 s sin avanzar" (ningún pedido de la carga
   terminó en 15 s), sin tope total nuevo: cada pedido ya tiene el suyo de 20/60 s (R10 de la v5.1).
8. **PT-1:** un solo `src/calculo/fechas.js` (`hoyChile`, `sumarDias`, `partesChile`, `instanteChile`), puro y con su
   test; `ui/fechas.js` queda como fachada de la UI (`hoyISO`, `isoMas`, `diaMas`) que lo usa, o desaparece si nadie
   lo necesita; las Edge Functions mantienen la suya en `supabase/functions/_compartido/` (Deno no importa `src/`).
9. **PT-2:** `scripts/tipos-de-la-base.mjs` acepta `--url` (una base ya levantada) y `ci.yml` lo corre con `--revisar`
   contra el Postgres de `supabase start`; sin `--url` sigue como hoy (la base local de Homebrew).
10. **COD-1:** se borran `ACCIONES_DESHACER` y `admiteDeshacer`; "Lo que no se deshace" pasa a
    `docs/arquitectura/vivo-y-guardado.md`. Hacerlos reales duplicaría lo que ya decide cada vista.
11. **COD-4:** `B` (el benchmark) → `BENCH`; el resto de los nombres, sin la B; todos a `VIEJOS`. **COD-6:** un solo
    `leerBrief()` y el nombre vacío no se acepta ni al crear ni al editar. **UX-13:** la palabra de cada estado es la
    de `calculo/campanas.js`, en la lista, el Home y el manual.
12. **Los slices de `orden-archivos` no tocan la base ni las Edge Functions**, para que el paso 4 de "Mañana" siga
    siendo un merge sin migraciones ni despliegue de funciones.

## 6. Lo que NO se hace (y por qué)

**Lo grande, con la CI andando** (los E2E tienen que correr, porque cambia cómo se enganchan las vistas):

- **COD-3**, el ciclo de imports de 26 archivos entre vistas (L): mover personalidad a `app/`, registrar la navegación
  en `ui/navegacion.js`, sacar los datos de alertas de la vista y un test "sin ciclos". Sin E2E, romper la navegación
  no se ve.
- **COD-8**, las funciones de 120–230 líneas (M cada una): se parten al tocarlas, no en una pasada.
- **COD-9**, terminar `data-accion` en `app/main.js` y `alta-editor/editor.js` (M): cambia cada clic de esas pantallas.
- **CAR-7**, partir el trozo "scouting", que es el núcleo (M): cambia qué carga aparte.

**Por decisión del dueño:** PT-3 (la captura con Apify se queda) y PT-4 ("Importar mis datos" se queda por ahora).

**Para la ola siguiente, desde `main`** (tocan la base o el formato de la copia local; §5.12):

- **CAR-4b**, una RPC con `count` y `max(updated_at)` para no rebajar `personas` y `cuentas` (−540 KB por apertura):
  es una migración nueva y un cambio de la carga.
- **CAR-4c**, no guardar en `extra` lo derivable (~200 KB): cambia el importador y la copia local a la vez.
- **CAR-3, la parte de una sola RPC** para las páginas públicas: S115 hace el `preconnect` y el trozo en paralelo.

**Necesita una decisión:** **CAR-5** (pedir seguridad y código en paralelo con la membresía) cambia el criterio de
S76/S18 sobre qué se revisa antes de mostrar datos. **CAR-10** no rinde con 0 filas y SEG-1 (§5.5).

**No es código:** **SEG-3** (encender el CAPTCHA de Auth) y la parte de panel de **SEG-2** (borrar el comodín):
pasos 6 y 2 de [despliegue.md](despliegue.md), del dueño. **SB-02, SB-03, SB-07** siguen en
[ESTADO](ESTADO.md), "Decisiones pendientes".

**Fuera de alcance:** sumar S110–S117 y la rama `orden-archivos` a `scripts/prerrequisitos.sh` (cada slice trae su
paso 0 a mano y la rama se borra con la salida); mover los docs de la v5.2 a `docs/historia/` (lo hace el cierre de
cada salida, como siempre).

## 7. Slices

Tamaño: **S** ≈ 1 día de agente, **M** ≈ 2, **L** ≈ 3. Agrupados por los archivos que tocan.

| Slice | Qué | Hallazgos | Rama | Tamaño | Base | Requiere | Evidencia de HECHO (en la rama) |
|---|---|---|---|---|---|---|---|
| [S110](slices/S110-formulario-sin-copiar-contactos.md) | El formulario no copia a contactos | SB-06, BUG-3, BUG-8 | `v5` | M | Sí | — | `supabase/tests/database/*formulario_sin_contactos*.test.sql` |
| [S111](slices/S111-piezas-deshacer-y-revision.md) | Piezas: Deshacer sin borrar trabajo y aprobar lo que se vio | BUG-1, BUG-2, BUG-4 | `v5` | M | Sí | — | `supabase/tests/database/*borrador_visto*.test.sql` |
| [S112](slices/S112-contactos-y-enlaces.md) | Contacto fuera de `ediciones`, enlace mágico y funciones | SEG-1, SEG-2 (código), BUG-9, BUG-10 | `v5` | M | Sí | — | `supabase/tests/database/*ediciones_sin_contacto*.test.sql` |
| [S113](slices/S113-errores-a-la-vista.md) | El error a la vista, Recordarme con teclado y la carga sin rendirse | UX-1, UX-2, CAR-4a | `v5` | M | No | — | `pruebas/s113-*.spec.mjs` |
| [S114](slices/S114-orden-para-el-que-llega.md) | Orden para el que llega | §2.9 (README, EMPEZAR-AQUI), COD-1, COD-13 | `orden-archivos` | M | No | — | `docs/EMPEZAR-AQUI.md` |
| [S115](slices/S115-nombres-restos-y-carga.md) | Nombres, restos y carga que no se ve | COD-4, COD-5, COD-7, COD-11, COD-12, COD-14, COD-15, CAR-1, CAR-2, CAR-3, CAR-6, CAR-8, CAR-9 | `orden-archivos` | L | No | — | `pruebas/` sin `crearCampanaEnB` |
| [S116](slices/S116-hora-de-chile-y-ci.md) | Una sola hora de Chile y una CI que revisa los tipos | PT-1, BUG-7, BUG-11, BUG-12, PT-2, COD-2, COD-10 | `orden-archivos` | L | No | — | `src/calculo/fechas.js` |
| [S117](slices/S117-textos-teclado-y-uso.md) | Textos, teclado y uso | UX-3 a UX-17, COD-6, BUG-5, BUG-6 | `orden-archivos` | L | No | S113 y S115 en `orden-archivos` | `pruebas/s117-*.spec.mjs` |

## 8. Orden y dependencias

- **Ola 1, `v5` (antes de la salida de la v5): S110, S111, S112 y S113 en paralelo.** Ninguno necesita lo de otro. Se
  empujan a `v5` como la v5.1 (`git fetch origin && git rebase origin/v5 && git push origin HEAD:v5`; si la CI ya
  tiene minutos y el dueño lo prefiere, PR hacia `v5`). La salida de la v5 ([salida-v5.md](salida-v5.md)) espera a
  los cuatro.
- **Ola 2, `orden-archivos`: S114, S115 y S116 en paralelo; S117 después de S115** (renombra en los mismos archivos de
  campañas y creadores) **y de que S113 haya llegado a `orden-archivos`** con el merge de `v5` (UX-3 toca el mismo
  bloque `.hcta` que UX-1). Se empujan con `git fetch origin && git rebase origin/orden-archivos && git push origin
  HEAD:orden-archivos`. Pueden empezar ya: no esperan a las salidas; el paso 4 de "Mañana" lleva lo que esté hecho.
- **El merge de `v5` a `orden-archivos`** lo hace quien lo esté haciendo hoy (el agente de los E2E). Lo que cambia de
  lugar entre las dos ramas, para llevar los cambios de la ola 1:

| En `v5` | En `orden-archivos` |
|---|---|
| `src/vistas/alta-editor.js` (`ED_DE_CONTACTOS`, guardar del editor) | `src/vistas/alta-editor/editor.js` |
| `src/vistas/mas.js` (Despacho) · `src/vistas/campana.js` | `src/vistas/mas/despacho.js` · `src/vistas/campana/*.js` |
| `src/estilos/radar.css`, `src/estilos/pantallas/base.css` (`.hcta`) | `src/estilos/radar/base-home-y-barra.css`, `src/estilos/pantallas/base-*.css` |
| tokens `--b-*` | tokens `--app-*` |
| `src/datos/trabajo.js` | `trabajo.js` (entrada) + `pedir.js`, `trabajo-creadores.js`, `trabajo-campanas.js` |
| una migración que cambia tablas o RPC | además, `node scripts/tipos-de-la-base.mjs` y `src/datos/tipos-de-la-base.js` en el commit del merge |

  Cada slice de la ola 1 deja en sus notas, bajo "Para orden-archivos", las funciones que cambió y dónde viven allá.
- **Archivos compartidos sin pisarse** (funciones distintas; el rebase los junta):
  - `src/datos/cargar.js`: S112 (`ediciones` en la carga) y S113 (`CARGA_TIMEOUT_MS`, el tope).
  - `docs/salida-v5.md`: S110, S111 y S112 agregan su sección y suben la cuenta de "Datos fijos"; S112 además la fila
    de Edge Functions y el paso de la plantilla. Las secciones van en el orden de las migraciones.
  - `docs/manual-del-radar.md`: S110 (Despacho y envíos, si cambia lo que se ve), S113 (el aviso de guardado), S117
    (estados de campaña y lo que cambie de nombre).
  - `docs/arquitectura/`: S114 (COD-13, COD-1) y S115/S116/S117 en las secciones de lo que cada uno toca.
  - `src/vistas/vivo.test.js`: S115 (CAR-6) y S116 (COD-2, reloj falso).
  - `src/revisiones/`: S115 (`un-solo-diseno.test.js`) y S116 (el test de una sola hora de Chile y lo de COD-10).
- **Migraciones (ola 1):** `npx supabase migration new <nombre> < /dev/null` con timestamp posterior a la última de
  `origin/v5`; si otro empujó antes, `git mv` a uno nuevo antes del push. **pgTAP:** S110 usa `42_`, S111 `43_`,
  S112 `44_`. **Códigos VR:** ninguno nuevo; si S111 lo necesita, VR016.

## 9. Riesgos

| Riesgo | Qué tan probable | Qué se hace |
|---|---|---|
| El merge de `v5` a `orden-archivos` choca en los archivos partidos | Alta | La tabla de §8 y las notas "Para orden-archivos" de cada slice; la ola 1 toca lo mínimo fuera de la base |
| Dejar de copiar a `contactos` deja sin datos algo que sí los usaba para despachar | Media | `grep` de cada lectura de `telefono` y `direccion` antes de la migración; Vitest de "Descargar envíos" con la respuesta y sin contacto |
| El check de `ediciones` rechaza algo que el editor sí manda | Baja | El editor deja de mandarlos en el mismo slice; prevuelo de solo lectura: 0 filas sensibles en producción |
| Cambiar la firma de `revisar_pieza` rompe una página abierta | Baja | Todavía no está en producción: llega con la v5 |
| Tres slices con migración empujan a `v5` casi a la vez | Alta | Rebase justo antes del push, `git mv` del timestamp y `base-local.sh todo` de nuevo |
| Los renombres de S115 rompen un E2E que no corre | Media | `npx playwright test --list` sin errores, `puente-libres.mjs` y `un-solo-diseno.test.js`; los E2E corren en la CI cuando el agente de E2E los deja en verde |
| Juntar las fechas en un archivo mueve tests de fechas | Media | Tests con `TZ` distinta y reloj falso; se arregla un test solo si probaba la zona del aparato, nunca un umbral |
| Los README envejecen | Media | Sin listas de archivos (salvo `scripts/` y `functions/`, con test); cada uno enlaza su área |

## 10. Criterios de aceptación generales (todos los slices)

- **Paso 0** del doc del slice en verde (rama al día y lo que requiere, hecho).
- **Tests primero** (`superpowers:test-driven-development`): por cada hallazgo, primero el test que falla y muestra el
  problema (Vitest, pgTAP o E2E), después el arreglo. El id (SB-06, BUG-1, PT-1…) va en el nombre o el comentario.
- **Todo en verde antes de empujar:** la lista de "Antes de empujar" de `CLAUDE.md` (`npm run lint`, `npm run
  typecheck`, `npx vitest run`, los dos builds, `puente-libres.mjs`, `chequeo-datos.js`) y, si tocó `supabase/`,
  `bash scripts/base-local.sh todo` (en `orden-archivos`, también `node scripts/tipos-de-la-base.mjs --revisar`). Los
  E2E nuevos, con `npx playwright test --list` sin errores.
- **E2E en verde en la CI:** un slice está terminado cuando su E2E (y los que tocó) pasan en la CI de su rama. Si la CI
  no corrió, el slice lo dice en sus notas y queda "sin E2E corrido", no "hecho".
- **Kit visual sin diferencias no explicadas:** `npm run revision-visual -- origin/<rama> [--vistas …] [--anchos …]
  --detalle`, mirar las capturas y explicar en las notas **cada par que cambie**; los slices que no deben verse
  distintos (S114, S115 salvo CAR-8, S116) dan 0 pares distintos. **Sin desbordes** a 390 px ni montados nuevos, en
  claro y oscuro.
- **Base (ola 1):** RLS una política por comando, funciones `security definer` solo en `private` con `search_path =
  ''`, `grant` explícito, pgTAP, sección en `docs/salida-v5.md` (prevuelo de solo lectura, riesgo, aplicar,
  verificación, vuelta atrás). Producción: **solo lectura** (catálogos y conteos) para el prevuelo.
- **Datos:** lo que cambia datos pasa por `guardando()` y avisa con `{deshacer, que}`; clics con `data-accion`; textos
  en español de Chile, cortos, una palabra por concepto (`design:ux-copy`).
- **Docs al día:** el área en `docs/arquitectura/`, el manual si cambia lo que se ve, `docs/ESTADO.md` si cambia el
  estado, `CLAUDE.md` solo si cambia el mapa, el README de la carpeta si cambia lo que va en ella; el porqué, en
  "Notas de ejecución" del slice.
- **Sin datos personales** en código, tests, commits ni mensajes; fixtures sintéticos.
- Commits en español con la línea `Co-Authored-By`. Al final, servidores apagados, worktree y rama local borrados.

## 11. Preguntas para el dueño

Ninguna bloquea los slices. Para después: **CAR-5** (¿se pide seguridad y código en paralelo con la membresía, aunque
cambie el orden de S76?) y, si S115 encuentra que **CAR-8** (un solo peso de Barlow en las páginas públicas) cambia
cómo se ven los títulos, ¿se acepta o se deja?
