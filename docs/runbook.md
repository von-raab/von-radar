# Runbook del Radar

Qué hacer cuando algo falla y cómo mantener el Radar andando sin la persona que lo construyó. Para quien administra
las cuentas de la agencia (GitHub, Vercel, Supabase). Algunos pasos necesitan una terminal: están escritos para
copiarlos tal cual, y cada uno dice qué debería salir.

**Reglas que valen para todo el documento:**

- Ninguna clave va a un chat, un correo, un issue, un PR ni un commit. Las claves viven en el gestor de contraseñas
  de la agencia y en los paneles de cada servicio.
- Lo marcado **[confirmar]** no se pudo comprobar desde el repositorio: revísalo en el panel correspondiente.
- Los detalles técnicos están en `docs/operacion.md`, `docs/despliegue.md` y `docs/supabase.md`; acá va el paso a
  paso y se enlaza el resto.

**Índice**

1. Cuentas y dueños
2. Crear, cambiar o dar de baja un usuario
3. Nadie puede entrar: diagnóstico en 5 minutos
4. Supabase pausado
5. Cargar datos nuevos
6. Respaldos
7. La vigía y los issues automáticos
8. Revocar enlaces y "el cliente dice que el link no abre"
9. Desplegar, volver atrás y el merge automático
10. Cambiar el dominio
11. Costos mensuales y límites del plan gratis
12. Soporte y cómo escalar

Anexos: **A. Día 1 de la entrega** · **B. Qué rotar cuando alguien se va** · **C. Activar la captura automática** · **D. Arreglos únicos en producción**

---

## 1. Cuentas y dueños

El Radar depende de tres servicios. Cada uno tiene que quedar **a nombre de la agencia**, con **dos dueños** (para
que la salida de una persona no deje la cuenta sin acceso) y con **verificación en dos pasos (2FA)** en las dos
cuentas personales.

Llena esta tabla el día de la entrega y guárdala junto a las claves (no en el repo si trae correos personales):

| Servicio | Para qué | Titular | Suplente | Qué paga | Dónde llegan las alertas |
|---|---|---|---|---|---|
| GitHub (repositorio `von-radar`) | El código, la CI, los respaldos y la vigía | | | | |
| Vercel (proyecto `von-radar`) | Publica el Radar en internet | | | | |
| Supabase (proyecto `von-radar`) | La base de datos y los usuarios | | | | |
| Cloudflare (solo si se activa el CAPTCHA) | El CAPTCHA del login | | | | |
| Dominio (solo si se compra) | La dirección propia | | | | |
| Gestor de contraseñas | Las claves de todo lo anterior | | | | |

**Estado al 2026-11-09:** el repositorio es de una **cuenta personal** de GitHub en plan gratis, con un solo
colaborador. Vercel y Supabase: **[confirmar con el usuario]** a nombre de quién están (no se ha verificado). En los
tres servicios **falta un segundo dueño** (`docs/operacion.md`, "Colaboradores y 2FA").

### Transferir GitHub a una organización de la agencia

1. Crea la organización: github.com → tu foto → **Your organizations → New organization** (plan Free o Team; Team
   permite proteger `main`, ver §11).
2. En la organización: **Settings → Authentication security → Require two-factor authentication**.
3. Invita al segundo dueño: **People → Invite member**, rol **Owner**.
4. En el repositorio: **Settings → General → Danger Zone → Transfer ownership**, elige la organización y confirma
   escribiendo el nombre del repo. **El repo sigue privado.**
5. Revisa después de transferir:
   - **Settings → Secrets and variables → Actions:** los secretos y variables viajan con el repo, pero confírmalo.
   - Las etiquetas `automerge` y `vigia` siguen ahí.
   - Vercel sigue conectado al repo (Vercel → el proyecto → **Settings → Git**). Si no, reconéctalo.
   - Cambia en `CLAUDE.md` y en `index.html` (el enlace "Manual del Radar" del panel "?") el nombre `von-raab` por el
     de la organización, en un PR.

### Transferir Vercel a un team de la agencia

1. Crea el team (Vercel → selector de cuenta → **Create Team**) y agrega al segundo dueño como **Owner**.
2. En el proyecto: **Settings → General → Transfer Project** → elige el team. **[confirmar]** que el plan del team
   permite uso comercial (§11).
3. **Ojo:** si el nombre del team cambia, cambian las direcciones de los previews y hay que actualizar
   `vercel.json` y `scripts/cabeceras-vercel.js` (ver `docs/despliegue.md`, "Si cambia el equipo de Vercel"). La
   dirección de producción `von-radar.vercel.app` no cambia.
4. Revisa que las variables de entorno sigan (**Settings → Environment Variables**) y haz un **Redeploy**.

### Transferir Supabase a una organización de la agencia

1. Crea la organización (supabase.com/dashboard → **New organization**) y agrega al segundo dueño como **Owner**.
2. En el proyecto: **Project Settings → General → Transfer project** → elige la organización. El proyecto, sus datos,
   su dirección y sus claves no cambian. **[confirmar]** el plan de destino antes de transferir (§11).
3. Activa 2FA en las dos cuentas personales (**Account → Security**).

Después de transferir todo: anexo B, "Qué rotar cuando alguien se va", para la persona que entregó.

## 2. Crear, cambiar o dar de baja un usuario

### Desde el Radar (lo normal)

Lo hace un admin en **Ajustes y fórmulas → Usuarios**. Está explicado en el manual, capítulo 12:

- **Crear:** usuario (su correo de la agencia), nombre y rol → **Crear y enviar correo**. A la persona le llega un
  correo con un enlace para crear su contraseña (24 horas, un solo uso). Sin correo: **Sin correo: definir una
  contraseña ahora** → contraseña (6 o más) → **Crear usuario**.
- **Alguien olvidó su contraseña, o su enlace venció:** **Enviar enlace** en su fila. Hasta 5 por persona por hora.
- **Cambiar la contraseña de alguien a mano:** **Cambiar contraseña** → **Guardar contraseña**. Cierra todas sus
  sesiones.
- **Cambiar rol:** **Hacer admin** / **Pasar a equipo**.
- **Dar de baja:** **Eliminar → Sí, eliminar**. Pierde el acceso de inmediato, también en una pestaña que tenga
  abierta (S118: la base mira que su sesión exista). **Antes** (S81): abre **Equipo**, mira
  qué tiene a cargo y, en cada campaña y propuesta que deba seguir alguien, agrégale otro responsable. Lo que esa
  persona creó y queda sin responsables no se pierde, pero lo ven solo los admins hasta que asignen a alguien.
  Todo lo que creó, editó o marcó (campañas, propuestas, creadores, tareas, enlaces) se queda, sin su nombre: la base
  borra su firma (migración `firmas_de_cuentas_borradas`; antes de ella, eliminar a quien había creado algo fallaba con
  "No se pudo eliminar la cuenta"). Quien tenga el Radar abierto en ese momento puede ver avisos "Alguien cambió…" por
  esas campañas y propuestas, y si alguien estaba editando una de ellas, su próximo guardado le pide recargar.
  Si sale "No se pudo eliminar la cuenta. Vuelve a intentar." (Auth no respondió), no cambió nada: un admin sigue
  siendo admin (BUG-10, S112) y se vuelve a intentar en un rato.
- **Alguien perdió el teléfono con su código de verificación:** **Quitar código → Sí, quitar** en su fila (dice **Con
  código**). Se borran sus códigos y se cierran todas sus sesiones (el teléfono perdido queda afuera); entra con su
  clave y, si es admin, activa uno nuevo con el QR **en ese momento** (hasta que lo haga, cualquiera con su clave podría
  activar uno en su lugar). El propio código no se quita desde acá: lo hace otro admin.
- **Alguien ve "Tu código de verificación" sin haberlo activado, o no está seguro de haberlo hecho:** alguien con su
  contraseña pudo activar un código en su lugar. Primero **Cambiar contraseña** (cierra todas sus sesiones y deja
  afuera al intruso), después **Quitar código**, y la persona entra con la contraseña nueva y activa el suyo al tiro.
  Solo "Quitar código" no basta: el intruso volvería a entrar con la contraseña de siempre y activaría otro.

Siempre tiene que quedar al menos un admin: la base no deja quitar el último.

**Qué ve cada rol (S79).** El rol decide también las pantallas: **Estadística**, **Reportes** y todo lo del menú
**Más** (Seguimiento de despacho, Auditoría, Eficiencia, Ajustes y fórmulas, los efectos de sonido, la entrada al
abrir y la migración) son solo de **admin**. Un `equipo` trabaja con Home, Creadores, Campañas, Clientes y Scouting, y
su menú se llama **Mi cuenta** (tema, tutorial, ayuda, manual, **Código y sesiones**, su contraseña y Salir). **Audiencia** la usa
también el equipo (decisión del 2026-11-16, como el tema): no está en su barra, se abre desde la plantilla de un
creador (**Analizar audiencia**) o con Ctrl K. Si alguien del equipo dice "no encuentro
Reportes" o "no me aparece Ajustes", no es una falla: o se lo pide a un admin, o un admin le cambia el rol con **Hacer
admin** (y vuelve a **Pasar a equipo** cuando termine); el cambio se ve al recargar. Es una regla de lo que se muestra,
no de los datos: creadores y campañas los lee cualquier miembro, y lo que sí es solo de admin en la base (actividad,
errores, usuarios, guardar la configuración) lo cierra la base. La regla está en `src/calculo/permisos.js`. Una
excepción desde el 2026-11-18: los **despachos** (nombre, RUT y comuna de quien recibe) el navegador de alguien del
equipo ya no los baja, porque solo los usa Seguimiento de despacho; si un admin pasa a alguien a `equipo`, al recargar
deja de bajarlos (y al revés). La base sigue dejando leer la tabla a cualquier miembro. Y, desde las mejoras después
de la v4, los **contactos** (celular, mail, RUT, dirección) nadie los baja de todos al entrar: llegan solo las tarifas,
y la plantilla de un creador pide los suyos al abrirse. Si alguien dice "la plantilla dice que no se pudieron cargar
los datos de contacto", es la conexión o la base: **Reintentar** en la misma plantilla; si sigue, revisar que la base
responda (la carga de los demás datos también fallaría).

**Código de verificación (S76).** Con **Ajustes → Seguridad → Exigir código a los admins** encendido (lo normal una vez
desplegado), un admin entra con su clave y un código de 6 números (TOTP de Supabase Auth, gratis) y solo con esa sesión
(`aal2`) administra: la función `admin-usuarios` responde 403 "Confirma tu código de verificación…" a una sesión sin
código, y la base cuenta a ese admin como `equipo` (no cambia la configuración, no lee la actividad ni a los demás
miembros). Y para cualquiera que tenga su código activado (admin o equipo), **la clave sola no sirve para nada**: la
base no lo cuenta como miembro (ni contactos, ni campañas, ni propuestas, ni fotos) hasta que confirma el código, y
`admin-usuarios` le responde el mismo 403 aunque la exigencia esté apagada (S104). Cada acción de Usuarios (crear, cambiar clave o rol, eliminar, quitar código) queda en **Auditoría → Acciones de
admin**, con quién la hizo y a qué usuario. Para que nadie quede afuera conviene tener **siempre dos admins con su
código activado**.
**Al desplegar S76 la exigencia queda apagada** (la migración la deja así): ese mismo día **cada admin entra y activa su
código en Más → Código y sesiones**, y cuando todos lo tengan, un admin enciende **Ajustes → Seguridad → Exigir código a los
admins** (§9). Hasta que cada uno activa el suyo, cualquiera con su contraseña podría activar uno propio en su lugar (así
funciona la primera activación de cualquier app de códigos); lo mismo pasa al crear un admin nuevo o al quitarle el
código a alguien: que lo active apenas entre. Con un código ya activo, Auth no deja agregar otro sin el código.
La cuenta de la vigía (`VIGIA_USUARIO`, §7) tiene que ser `equipo` y sin código: un admin, con la exigencia
encendida, se queda en la pantalla del código.

Si la pantalla **Usuarios** dice que no puede leer la lista, la función `admin-usuarios` no está desplegada o no
está al día: anexo A, paso 2.

### El correo de bienvenida (S80)

Los correos **no los manda el Radar ni la función: los manda Supabase Auth** por el SMTP del proyecto, desde el buzón de
la agencia (Google Workspace). La función `admin-usuarios` solo le pide a Auth la invitación (al crear) o la
recuperación (**Enviar enlace** a quien ya tiene cuenta; a quien nunca usó su invitación se la manda de nuevo). El
enlace del correo abre `/crear-clave` del Radar, que verifica el token recién cuando la persona aprieta **Crear
contraseña** (un antivirus que abre el enlace no lo gasta). Cómo se configura: `docs/despliegue.md`, paso 7.

| Lo que dice el Radar al admin | Qué pasa | Qué hacer |
|---|---|---|
| "El correo no está configurado en Supabase (falta el SMTP)" | El proyecto no tiene SMTP propio: el remitente por defecto de Supabase solo le escribe a los miembros de la organización | `docs/despliegue.md`, paso 7. Mientras tanto: **Sin correo: definir una contraseña ahora** |
| "Supabase no deja mandar más correos por ahora (tope de envíos)" | Se llegó al tope de correos por hora de Auth (30 con SMTP propio; **Authentication → Rate Limits**), o pasó menos de un minuto desde el correo anterior a esa persona | Espera y reintenta; si pasa seguido, sube el tope en Rate Limits |
| "Ya se enviaron 5 enlaces a … en la última hora" | El tope propio del Radar por persona | Espera, o **Cambiar contraseña** |
| "No se pudo enviar el correo" | El SMTP rechazó el envío: contraseña de aplicación revocada o cambiada, Gmail llegó a su límite diario, o el buzón está bloqueado | Revisa **Authentication → Logs** en Supabase (busca `mail` o `smtp`) y el buzón remitente; renueva la contraseña de aplicación (paso 7). Mientras tanto, clave a mano |
| La persona dice que no le llegó | Spam, o el dominio no tiene SPF/DKIM | Que revise spam; **Enviar enlace** de nuevo; revisa SPF y DKIM del dominio en Google Workspace |
| "Este enlace ya no sirve" | Venció (24 h), ya se usó, o se pidió otro después (solo sirve el último) | **Enviar enlace** de nuevo |

Si al crear un usuario el correo falla, **no queda nada creado** (ni la cuenta ni su fila). Cada envío queda en
**Auditoría → Acciones de admin** ("Le envió a … el enlace para crear su contraseña"). El enlace nunca pasa por la
función ni queda en sus logs. Quien tiene código de verificación lo necesita igual para cambiar la contraseña con el
enlace; si además perdió el teléfono: **Quitar código** y después **Enviar enlace**.

### Desde Supabase (si no queda ningún admin que pueda entrar)

1. Supabase → el proyecto → **SQL Editor**. Para darle rol admin a alguien que ya está en el equipo:

   ```sql
   update public.miembros set rol = 'admin' where email = 'nombre.apellido@vonraab.com';
   ```

   Para agregar a alguien nuevo como admin (el correo tiene que ser del dominio de la agencia):

   ```sql
   insert into public.miembros (email, rol, nombre) values ('nombre.apellido@vonraab.com', 'admin', 'Nombre');
   ```

2. Si esa persona todavía no tiene cuenta: **Authentication → Users → Add user → Create new user**, el mismo correo,
   una contraseña temporal de 6 o más y **Auto Confirm User** marcado.
3. Si tiene cuenta pero olvidó la clave: en **Authentication → Users**, la fila → menú **⋯** → cambiar la contraseña
   **[confirmar el nombre exacto de la opción en el panel]**.
4. La persona entra al Radar y cambia la clave en su menú (**Más**, por ser admin) **→ Cambiar mi contraseña**.

Para dar de baja a mano: borra su fila de `miembros` (deja de ver datos al instante) y después su usuario en
**Authentication → Users**. Más detalle: `docs/supabase.md`, paso 5.

### El único admin perdió el teléfono con su código (S76)

Si no hay otro admin con código que pueda apretar **Quitar código**, quien administra Supabase lo hace en el **SQL
Editor** (corre como dueño de la base, así que no le pide código):

```sql
-- 1. Quitarle los códigos (la próxima vez que entre activa uno nuevo con el QR)
delete from auth.mfa_factors
 where user_id = (select id from auth.users where email = 'nombre.apellido@vonraab.com');
-- 2. Cerrar las sesiones que le queden abiertas
select public.cerrar_sesiones((select id from auth.users where email = 'nombre.apellido@vonraab.com'));
```

Si hace falta entrar sin código mientras tanto (por ejemplo, nadie tiene el teléfono a mano), apaga la exigencia y
vuelve a encenderla apenas se arregle, desde **Ajustes → Seguridad** o acá:

```sql
update public.config_equipo set exigir_codigo_admins = false where id;   -- apagar
update public.config_equipo set exigir_codigo_admins = true where id;    -- volver a encender
```

Si los códigos no se pueden activar ("Los códigos de verificación no están activados en Supabase"): **Authentication
→ Multi-Factor** (o **Sign In / Providers → Multi-Factor**) → **TOTP (App Authenticator)** habilitado para
inscribir y verificar. Viene habilitado por defecto en los proyectos de Supabase.

### Sesiones e inactividad (S76, S82)

- **"Mantener mi sesión iniciada en este aparato" (S82)**, la casilla de la pantalla de entrar, viene marcada y cada
  aparato recuerda cómo se dejó.
  - **Marcada:** la sesión queda guardada en el navegador, no se cierra por inactividad y dura **Ajustes → Seguridad
    → Pedir la contraseña de nuevo después de estos días** (30 por defecto, de 1 a 90) desde que se entró con la
    clave; después se cierra en ese aparato con "Pasaron 30 días: vuelve a entrar.".
  - **Sin marcar:** la sesión vive solo en esa pestaña (se va al cerrar el navegador) y corre el cierre por
    inactividad de abajo. Tampoco deja la copia local de los datos.
  - Lo hace el Radar en el navegador de cada aparato; no depende del plan de Supabase. Si alguien dice "me pide la
    clave cada vez que abro el Radar": tiene la casilla desmarcada, o su navegador borra los datos del sitio al
    cerrarse (modo privado, o "borrar cookies al salir").
- Cada sesión **sin mantener**, sin clics ni teclas por más de **Ajustes → Seguridad → horas sin uso** (12 por
  defecto, de 1 a 72), se cierra en ese aparato con "Cerramos tu sesión por inactividad". También si el computador
  estuvo suspendido más que eso: el primer clic al volver cierra la sesión, no la renueva.
- **Salir sin internet:** **Salir** borra la sesión de ese navegador aunque no haya red o Supabase no conteste (espera
  unos segundos como mucho). En ese caso la sesión sigue viva en el servidor hasta que vence o la borra la limpieza de
  abajo, pero en ese aparato ya no está: nadie entra sin la clave. Para cortarla también en el servidor, **Código y
  sesiones → Cerrar mis otras sesiones** desde otro aparato, o un admin le cambia la clave.
- **Limpieza en la base (S82):** cada día a las 03:40 UTC, `pg_cron` corre `private.limpiar_sesiones_viejas()`, que
  borra de Auth las sesiones que nadie usa hace más de 30 días (o más de los días de arriba, si son más de 30), para
  que no se acumulen. Una sesión en uso renueva su token cada hora y nunca cae ahí, pero igual deja de leer a los
  `sesion_dias` días de creada: la base lo revisa en cada consulta (S118). Se ve en Supabase →
  **Integrations → Cron** (job `limpiar-sesiones-viejas`). Para correrla a mano o ver cuántas borraría, en el SQL
  Editor: `select private.limpiar_sesiones_viejas();` (devuelve cuántas borró).
- **Código y sesiones → Cerrar mis otras sesiones** (en el menú de cada persona: el botón **Mi cuenta**, o **Más**
  para un admin) cierra la cuenta en los otros aparatos de esa persona (por ejemplo,
  un computador prestado). Cambiarle la clave desde Usuarios cierra **todas** sus sesiones.

## 3. Nadie puede entrar: diagnóstico en 5 minutos

Primero, ¿es una persona o son todos? Si es una sola, casi siempre es la clave (§2) o que no está en el equipo
("No tienes acceso"). Si son todos, sigue en orden:

| # | Qué revisar | Síntoma | Arreglo |
|---|---|---|---|
| 1 | **Vercel caído o protegido.** Abre la dirección del Radar en una ventana privada | No carga, error de Vercel, o pide iniciar sesión **en Vercel** (no en el Radar) | Vercel → el proyecto → **Deployments**: ¿el último de producción está **Ready**? Si falló, §9 (volver atrás). Si pide sesión de Vercel: **Settings → Deployment Protection** → **Standard Protection** (`docs/despliegue.md`, paso 3) |
| 2 | **Supabase pausado o caído.** Supabase → el proyecto | Al abrir el Radar o al entrar dice **"El Radar no está respondiendo. Si sigue así, avísale a un admin (puede que la base esté en pausa)."**, con "Reintentar" (que ya no manda a Entrar si la sesión sigue guardada; desde S106, también a quien vuelve después de días con el token vencido). Con el aparato en línea ya no dice "Revisa tu conexión"; "La base tardó más de 15 segundos" queda solo si la base sí responde pero lenta. El panel dice **Paused** | §4 |
| 3 | **Una variable borrada.** | El Radar dice **"El Radar no está bien instalado"** | Vercel → **Settings → Environment Variables**: tienen que estar `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (y `VITE_TURNSTILE_SITE_KEY` solo si el CAPTCHA está activo). Corrígelas y haz **Redeploy** (`docs/despliegue.md`, paso 1) |
| 4 | **El CAPTCHA.** | La verificación no aparece ("No se pudo cargar la verificación…") o "No pudimos completar la verificación" | Si se activó hace poco, probablemente el orden quedó al revés: apágalo en Supabase (**Authentication → Attack Protection**) y revisa `docs/despliegue.md`, paso 6 |
| 5 | **Sin ningún admin.** | Todos entran pero nadie puede crear usuarios ni cambiar claves | §2, "Desde Supabase" |
| 6 | **Supabase con problemas generales.** | Nada de lo anterior | Mira status.supabase.com y vercel-status.com; si hay un incidente, espera y avisa al equipo |

Si nada calza: §12.

## 4. Supabase pausado

**Por qué pasa:** en el plan gratis, Supabase pausa un proyecto que pasa unos días sin actividad **[confirmar el
plazo vigente; hoy son 7 días]**. Con el proyecto pausado, nadie entra al Radar y los enlaces públicos no abren.

**El síntoma:** el Radar dice "El Radar no está respondiendo… (puede que la base esté en pausa)", al abrirlo y al
entrar. Antes de decirlo le pregunta a la base si responde (`/auth/v1/health`, hasta 5 s más), así que el mensaje
puede tardar unos 20 s en aparecer. "Reintentar" no bota la sesión guardada: después de reactivar el proyecto, basta
con apretarlo (o recargar).

**Lo que ya lo evita:** el workflow **Supabase sin pausas** consulta la base los lunes y jueves, y la vigía entra
todos los días (`docs/operacion.md`). Si esos workflows están en rojo (por ejemplo, porque faltan variables), no
están evitando la pausa.

**Reactivarlo:**

1. Supabase → el proyecto. Si dice **Paused**, aprieta **Restore project** (o **Resume**).
2. Espera a que termine (unos minutos). Entra al Radar para comprobar.
3. Revisa en GitHub → **Actions** por qué no corrió **Supabase sin pausas** y arréglalo (`docs/operacion.md`).

**Evitarlo para siempre:** pasar el proyecto al plan **Pro** (§11). En Pro no se pausa.

## 5. Cargar datos nuevos

**Hoy la carga de datos de creadores se hace solo por terminal**, con el importador del repositorio
(`npm run importar`). No hay una pantalla de importar en el Radar para esto (el botón **Importar un archivo** del menú
Más es otra cosa: la migración desde la versión sin login).

**Qué lee el importador:** un archivo **JSON con la forma de los datos del Radar** (`{meta, personas}`; el formato
exacto, con un ejemplo sintético, está en `docs/formato-json.md`). Ese archivo
hoy lo produce quien entregó el proyecto, fuera del repositorio. **Leer directo un export completo de Lefty no está
implementado:** `--fuente lefty` se detiene con un aviso. Las únicas fuentes que funcionan son `json` (la de siempre)
y `lefty-fotos` (solo las fotos de perfil, desde un export de Lefty). Si la agencia necesita cargar exports de Lefty
directo, hace falta desarrollo (está planificado como S73 y necesita un export de ejemplo).

**Qué necesitas:** un computador con Mac o Linux, acceso al repositorio, **Node 24**, la clave secreta de Supabase
y el archivo JSON.

1. **Node 24.** En la terminal, `node --version` tiene que decir `v24…`. Si no: instálalo desde nodejs.org (versión
   24) o con `nvm install 24`.
2. **El repositorio.** `git clone` del repo (necesitas acceso de GitHub) y, dentro de la carpeta, `npm ci`.
3. **La clave secreta.** Supabase → **Project Settings → API Keys → Secret keys → Create new secret key**, nombre
   `importador`. Empieza con `sb_secret_`. **Salta todos los permisos:** no la pegues en ningún lado más que en el
   `.env`, y bórrala en el panel cuando termines si no se usará pronto.
4. **Un `.env` nuevo** en la raíz del repo: `cp .env.example .env` y completa solo estas líneas (el `.env` no se
   sube nunca al repo):

   ```bash
   SUPABASE_URL=https://<ref>.supabase.co
   SUPABASE_SECRET_KEY=sb_secret_…
   IMPORTADOR_ARCHIVO=/ruta/fuera/del/repo/datos.json
   ```

   El archivo JSON va **fuera de la carpeta del repo** (por ejemplo en Documentos), nunca adentro.
5. **Mira qué haría, sin escribir nada:**

   ```bash
   npm run importar -- --dry-run
   ```

   Imprime por tabla cuántas filas crearía, actualizaría y dejaría igual. Antes revisa el archivo: **se detiene** si a
   una persona le falta el id o el usuario, o a una cuenta la red (corrige el archivo y vuelve a correr), y **avisa sin
   detenerse** de ER de 100 % o más, 0 seguidores, números escritos como texto (`"15.000"`) y fechas raras. Los avisos de
   ER sobre 100 % son normales con los datos actuales (piezas virales); los demás conviene corregirlos en el archivo.
   También dice cuántas piezas nuevas quedarán con su campaña (solo cuando el creador está en una sola campaña cuyo
   período incluye la fecha) y cuántas sin asignar: esas se asignan desde "Publicaciones" de la campaña.
6. **Cárgalo:**

   ```bash
   npm run importar
   ```

   Tiene que terminar con `Listo: la base coincide con el JSON en las 8 tablas.` Si se corta, vuelve a correrlo: no
   duplica nada. El importador nunca pisa el trabajo del equipo (estados, ediciones, propuestas, campañas armadas en
   el Radar) y no borra lo que el JSON dejó de traer. Si una fila del JSON chocaría con algo del equipo, no escribe
   nada y sale con error, con cuántas filas chocan en cada tabla: hay que revisarlo a mano. Que en el export nuevo
   cambie cuál de las cuentas de un creador tiene más seguidores ya no es un choque: el creador sigue siendo el mismo.

   **El cruce con las campañas (S94).** Si la verificación cuadra, el importador llama al final a la función de la
   base `cruzar_publicaciones()` e imprime una línea: `Cruce con las campañas: N publicaciones asignadas (M piezas
   comprometidas quedaron publicadas), D dudosas …; V piezas vencidas sin post, X sin #ad, Y sin hashtag y Z sin
   mención.` Lo que hace: a un post que llegó sin campaña le pone la campaña cuando su creador está en ella (Aceptó o
   Publicó), la fecha es del período (más los días de gracia de Ajustes) y el post usa una keyword de la campaña o
   menciona una de sus "Cuentas de la marca"; si calza con dos campañas no lo asigna ("dudosa": se asigna a mano en
   "Publicaciones" de la campaña). Revisa además cada publicación de campaña (#ad, hashtag, mención). Correrlo otra
   vez no cambia nada. El resumen queda en la corrida (Eficiencia → Cargas hechas, `detalle.cruce`). Si dice
   `cruce: no se pudo cruzar (PGRST202)`, falta aplicar la migración `cruzar_publicaciones` (§9): la carga igual quedó
   bien. Con `--dry-run` no cruza nada. El mismo cruce, para una sola campaña, es el botón **Revisar publicaciones**.
   Del texto de cada post se guardan solo los hashtags, las menciones y si declara la publicidad (`extra.texto`).
7. **Fotos de perfil (opcional):** exporta desde Lefty las cuentas con su foto (xlsx o csv), pon la ruta en
   `LEFTY_EXPORT=` del `.env` y corre `npm run importar -- --fuente lefty-fotos --dry-run` y luego sin `--dry-run`.
   Las URLs de foto de Lefty vencen en horas: exporta justo antes.
8. Comprueba en el Radar, como admin, **Eficiencia → Cargas hechas**: la corrida aparece con sus conteos.

Detalle de opciones y códigos de salida: `docs/supabase.md`, "Cargar los datos: el importador".

## 6. Respaldos

**Dónde están:** el workflow **Respaldo semanal** corre cada domingo a las 06:00 UTC, saca una copia de la base y de
los usuarios, la **cifra** con la frase `RESPALDO_CLAVE` y la guarda como archivo privado de la corrida en GitHub →
**Actions → Respaldo semanal**, por **90 días**. **No incluye las fotos** (Storage): después de restaurar, los
creadores salen con sus iniciales. Las que vinieron de Lefty se vuelven a subir desde un export nuevo con
`npm run importar -- --fuente lefty-fotos --reemplazar` (§5, paso 7; **con `--reemplazar`**, si no el importador no
sube ninguna porque todas "ya tienen foto"); las que el equipo subió a mano desde el editor no están en ningún
export y se pierden. Si esas fotos importan, hay que bajarlas aparte del bucket `fotos` (Supabase → **Storage**) de
vez en cuando.

**Para que funcione** necesita los secretos `SUPABASE_DB_URL` y `RESPALDO_CLAVE`. Sin ellos termina en **rojo** a
propósito. **Estado al 2026-11-12:** los dos están cargados (`SUPABASE_DB_URL` desde el 2026-11-10), pero **todavía
no hay un respaldo real**: la corrida del 2026-11-10 no llegó a partir porque GitHub Actions está en pausa (cuota del
mes; ver §7 y `docs/operacion.md`). Cuando Actions vuelva, corre **Respaldo semanal** a mano y revisa que termine en
verde. La frase `RESPALDO_CLAVE` tiene que estar en el gestor de contraseñas: sin ella los respaldos no se pueden
abrir.

**Con qué usuario lee** (segundo despliegue, `docs/salida-mejoras.md`): `SUPABASE_DB_URL` debe tener el rol propio
`respaldo` (usuario `respaldo.<ref>`), que solo lee, y no `postgres`, que lo puede todo. Cómo crearlo y verificarlo:
`docs/operacion.md`, "Un rol propio para el respaldo". Ese rol igual lee todos los datos personales: el secreto se
cuida igual. Para restaurar se usa la URI de `postgres` del proyecto nuevo, nunca la del respaldo.

### Respaldo sin GitHub Actions (desde el Mac)

Mientras Actions esté en pausa **no existe ningún respaldo de producción** (SB-02), y ninguna salida (`salida-v4.md`
paso 6, `salida-v5.md` paso 3) toca la base sin uno. Lo saca el dueño desde el Mac con lo que ya está instalado:
`pg_dump` 17 (`/opt/homebrew/opt/postgresql@17/bin`) y `gpg`. Unos 5 minutos, con el mismo script que usa el
workflow (`scripts/respaldo.sh`).

**Antes:** la dirección de la base (la del rol `respaldo` si ya existe; si no, la de `postgres`: Supabase →
**Connect** → "Session pooler", que anda sin IPv6) y la frase `RESPALDO_CLAVE`, las dos del gestor de contraseñas.
Ninguna va a un chat, a un archivo del repo ni a un commit.

1. Abre una Terminal y entra a la carpeta de respaldos, **fuera del repo** y de cualquier carpeta que se sincronice:

   ```bash
   mkdir -p ~/radar-respaldos && chmod 700 ~/radar-respaldos && cd ~/radar-respaldos
   ```

2. Pon las variables sin que queden en el historial (pega cada valor cuando lo pida; no se ve en pantalla). `RADAR` es
   la carpeta del repo en el Mac:

   ```bash
   read -rs SUPABASE_DB_URL && export SUPABASE_DB_URL
   read -rs RESPALDO_CLAVE && export RESPALDO_CLAVE
   export PG_BIN=/opt/homebrew/opt/postgresql@17/bin RADAR=~/von-radar
   ```

3. Saca el respaldo, cifrado (el volcado sin cifrar nunca toca el disco):

   ```bash
   bash "$RADAR/scripts/respaldo.sh" volcar "$SUPABASE_DB_URL" "radar-$(date +%F).dump.gpg"
   ```

   Dice `Cifrado: radar-AAAA-MM-DD.dump.gpg (N bytes)`. Si falla, no sigue ninguna salida.

4. Ábrelo para comprobar que la frase sirve (solo muestra conteos, ningún dato):

   ```bash
   bash "$RADAR/scripts/respaldo.sh" verificar "radar-$(date +%F).dump.gpg"
   ```

   Tiene que decir `El respaldo trae N entradas, M con datos de tablas (auth.users: 1).`, sin `::error`.

5. Cierra la Terminal (las variables se van con ella). Copia el `.gpg` a un segundo lugar que no sea el repo (un
   disco externo o la carpeta de la agencia en la nube: va cifrado) y anota en el gestor de contraseñas, junto a la
   frase, la fecha y dónde quedó.

Como el del workflow, **no incluye las fotos** (Storage) y se restaura como dice "Restaurar", abajo.

**Bajar uno:**

1. GitHub → **Actions → Respaldo semanal** → la corrida (en verde) → abajo, **Artifacts** → `respaldo-<n>`.
2. Se baja un `.zip` con el archivo `.gpg`. Guárdalo **fuera** de la carpeta del repo.

**Restaurar:** se restaura sobre un proyecto de Supabase **nuevo y vacío**, nunca encima del que está en uso (el script
se niega). El paso a paso completo, con los comandos, está en `docs/operacion.md`, "Restaurar un respaldo". En
resumen:

1. Instala el cliente de Postgres 17 y `gpg`.
2. Crea un proyecto nuevo en Supabase, misma región.
3. Aplica el esquema del Radar en ese proyecto (`npx supabase link` y `npx supabase db push`).
4. Corre `bash scripts/restaurar-respaldo.sh <archivo .gpg> '<dirección de la base nueva>'` con la frase en la
   variable `RESPALDO_CLAVE`.
5. Compara los conteos que imprime con los del respaldo y entra al Radar apuntando al proyecto nuevo.
6. Si se adopta el proyecto nuevo: cambia las variables de Vercel y de GitHub, las URLs de Auth y vuelve a desplegar
   la función `admin-usuarios`.
7. **Captura automática (S98), si estaba activada:** Vault no se puede descifrar en otro proyecto. Vuelve a crear los
   dos secretos de Vault de la captura (`captura_url`, con la URL de la función del proyecto **nuevo**, y
   `captura_cron_secret`, igual al secreto `CAPTURA_CRON_SECRET` de las Edge Functions de ese proyecto), como en
   `docs/captura-automatica.md` §11, paso 7, y vuelve a poner los tres secretos de la función (paso 6). Mientras no
   estén, los jobs `captura-*` no hacen nada y `captura_config.ultimo_aviso` queda en `falta_vault`. Si la captura estaba apagada, no hace falta.
8. **Historias capturadas (S100):** las imágenes viven en Storage (bucket `historias`), no en el respaldo de la base:
   en el proyecto nuevo las filas de `historias_capturadas` quedan sin su archivo y la campaña muestra el recuadro con
   la fecha. Para que no apunten a nada: `update public.historias_capturadas set imagen = null;` (las filas, con su
   creador, fecha y qué coincidió, siguen sirviendo).

**Simulacro trimestral** (una vez cada tres meses, una hora):

- [ ] Baja el último respaldo y ábrelo sin restaurar:
  `RESPALDO_CLAVE=… bash scripts/respaldo.sh verificar <archivo .gpg>` (muestra solo conteos). Si la frase no abre el
  archivo, se descubre hoy y no el día de la emergencia.
- [ ] Una vez al año, restaura completo en un proyecto de prueba (y bórralo después).
- [ ] Anota la fecha y el resultado en la tabla del §1.

Además, en el plan **Pro**, Supabase guarda respaldos diarios propios (**Database → Backups**) **[confirmar al
contratar]**.

## 7. La vigía y los issues automáticos

**Qué es:** el workflow **Vigilancia de producción** corre todos los días (11:00 UTC). Primero, **sin sesión**, abre
lo que abren los clientes: una página pública con un enlace inventado (tiene que decir **"Enlace no válido"**, lo que
prueba que Vercel sirve la página y que la base contesta) y el **manual** (`/manual.html`, que tiene que cargar), las
dos sin errores. Después entra al Radar de producción con un usuario de prueba de rol `equipo`, recorre las 5
pantallas que ve el equipo (Creadores, Campañas, Clientes, Scouting y Home; desde S79 Estadística y Reportes son solo
de admin) sin escribir nada y cuenta los errores de la app de las últimas 24 horas.

**Qué hace si algo falla:** abre un **issue** en GitHub con la etiqueta `vigia` (o comenta el que ya está abierto)
con la pantalla (o **Página pública** / **Manual**), el tipo de falla y el mensaje, sin datos personales. Si los errores de la app pasan de 20 en un día,
avisa con la etiqueta `errores`. Una corrida en rojo llega por correo a quien tenga activadas las notificaciones de
Actions en GitHub (cada dueño: github.com → **Settings → Notifications → Actions**).

**Qué hacer con un issue `vigia`:**

1. Léelo: dice qué pantalla y qué falló.
2. Abre el Radar y repite el recorrido. Si también falla para ti, sigue el §3.
3. Si es un error de la app, un admin ve el detalle en **Eficiencia → Errores de la app**.
4. Cuando quede arreglado, **cierra el issue**. La próxima falla abre otro.

**La vigía todavía no ha tenido una corrida verde de verdad (al 2026-11-18).** En la lista de Actions se ven corridas
verdes del 4 al 8 de noviembre, pero **ninguna vigiló nada**: faltaban los secretos (`RADAR_PROD_URL`,
`VIGIA_USUARIO`, `VIGIA_CLAVE`) y el workflow de entonces terminaba en verde con el aviso "Faltan los secretos… No se
vigiló producción" (desde S69 eso es rojo). La **única corrida real**, la `42701609557` del **2026-11-09**, **falló**:
al entrar, **producción mandaba a vercel.com** (la protección de Vercel; el workflow no tenía `VERCEL_BYPASS`) y abrió
el issue `vigia` **#89** ("Vigilancia de producción: algo falla en la versión B"). La protección se resolvió el
**2026-11-12** al pasar Vercel a **Standard Protection** (anexo A, paso 3: producción responde `200` sin sesión de
Vercel), pero desde el **2026-11-10** GitHub Actions está en pausa (cuota del mes agotada: las corridas terminan en
rojo en segundos, sin llegar a partir, con el mensaje "The job was not started because recent account payments have
failed or your spending limit needs to be increased"), así que la vigía no ha vuelto a correr.

**La primera corrida verde hay que lanzarla a mano** cuando Actions vuelva (GitHub → **Settings → Billing**, o el mes
nuevo): GitHub → **Actions → Vigilancia de producción → Run workflow**. No esperes a la corrida de las 11:00 UTC: si
algo falla, mejor saberlo con alguien mirando. Abre la corrida y revisa que diga `vigía: 0 fallo(s)` en el paso
"Recorrer producción" (un verde con el aviso del CAPTCHA no recorrió las pantallas con sesión: ver más abajo). Si
termina en verde, **cierra el #89** y anota la fecha y el número de la corrida acá, en lugar de este párrafo.

**Lo que necesita:** secretos `RADAR_PROD_URL`, `VIGIA_USUARIO`, `VIGIA_CLAVE` (cargados), más las variables
`VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (cargadas). `VERCEL_BYPASS` es **opcional** y hoy no hace
falta: producción está abierta con **Standard Protection** (responde `200` sin sesión de Vercel); el workflow sin él
solo avisa y sigue. `VIGIA_USUARIO` es una cuenta de rol **equipo** creada solo para esto.

**Si se activa el CAPTCHA, la vigía no puede entrar** (es un robot y Supabase no deja eximir a un usuario). Desde S75
no queda en rojo por eso: revisa sin sesión que la página carga y que la base responde, y la corrida lo dice con el
aviso "CAPTCHA activo: la vigía no entra con sesión". Lo que ya no revisa (las vistas con sesión y los errores de la
app) míralo a mano en **Eficiencia** de vez en cuando. Ver `docs/despliegue.md`, paso 6.

### Sin monitor externo

No hay monitor externo (decisión del usuario, 2026-11-24): quien avisa si el Radar se cae es la vigía, cuando
GitHub Actions tenga minutos; mientras esté en pausa, nadie vigila producción.

### Logins fallidos: se miran a mano (S78)

La vigía **no** cuenta los intentos de entrar con una clave equivocada, y no hay alerta automática. Se investigó en
S78 (2026-11-10) y no hay una vía sin un secreto nuevo: Supabase no anota los logins fallidos en la tabla
`auth.audit_log_entries` (solo eventos como `login`, `logout` o `user_modified`; no existe una acción de "login
fallido"), y además en este proyecto esa tabla está vacía (Auth guarda su auditoría fuera de la base). Los fallidos
quedan solo en los logs de Auth, que se leen con el panel o con la API de gestión de Supabase, y eso pediría guardar un
token de acceso a la cuenta en GitHub: más riesgo que el que cubre.

**Cómo mirarlo (una vez por semana, o si alguien avisa que no puede entrar o que le cambiaron la clave):**

1. Supabase → el proyecto → **Logs & Analytics** (o **Logs**) → fuente **Auth**, últimas 24 horas (en Free no hay más).
2. Busca `invalid_credentials` (clave equivocada) y `over_request_rate_limit` (Supabase frenó por demasiados intentos).
   O en el **Logs Explorer**, con SQL:
   `select count() from logs where source = 'auth_logs' and event_message ilike '%invalid_credentials%'`.
3. Unos pocos al día son normales (alguien se equivocó de clave). **Más de 30 en 24 horas**, o muchos seguidos contra
   la misma cuenta, es alguien probando claves: cambia la clave de esa cuenta (§2), revisa en **Auditoría** qué hizo
   la cuenta, y considera activar el CAPTCHA (`docs/despliegue.md`, paso 6).
4. No copies correos ni IP de los logs a issues, PRs ni chats: anota solo el conteo y la hora.

## 8. Revocar enlaces y "el cliente dice que el link no abre"

**Revocar un enlace** (un cliente que ya no corresponde, un link reenviado a quien no debía):

1. En el Radar, abre donde se creó: Scouting → la propuesta → **Compartir con el cliente**; la campaña → **Enviar
   formulario** del creador; o **Reporte final → Compartir reporte**.
2. En la lista de enlaces, **Revocar → Sí, desactivar el enlace**. Deja de abrir al instante y no se puede deshacer.
3. Solo quien lo creó o un admin puede revocarlo. A cualquier otra persona del equipo el Radar no le muestra el
   botón: ve "Lo creó …: solo … o un admin puede desactivarlo". Si quien lo creó no está, que lo haga un admin.

**"El cliente dice que el link no abre":** pregúntale qué ve.

| Lo que ve | Causa | Qué hacer |
|---|---|---|
| "Este enlace venció" | Pasaron sus días (en listas y reportes, los que se eligieron en **Vence en** al crearlo: 14 si no se cambió, de 7 a 90, más lo que haya sumado **Renovar**; en formularios, el fin de la campaña o, sin fecha de fin, 30 días) | Crea uno nuevo y mándalo (**Renovar** solo aparece mientras el enlace sirve) |
| "Enlace no válido" … "se desactivó" | Alguien lo revocó | Si corresponde, crea uno nuevo |
| "Enlace no válido" … "Revisa que lo hayas copiado completo" | El link llegó cortado (pasa en algunos correos y chats) | Mándalo de nuevo, como texto plano |
| "Este enlace ya se usó" | El formulario ya recibió sus 3 envíos | Revisa la respuesta en la campaña; si hace falta, crea otro |
| "No pudimos abrir el enlace" | Conexión (también si la página no terminó de bajar en el celular), o Supabase pausado | Que toque **Reintentar** (vuelve a cargar la página); si a todos les pasa, §3 y §4 |
| En la lista, una tarjeta dice "Este creador ya no está en la selección" | El equipo lo sacó de la propuesta con la lista abierta | Nada: no cuenta para confirmar. Si debía estar, vuelve a agregarlo en Scouting y que el cliente recargue |
| En el formulario, "Revisa N datos: …" y no se envía | Falta un dato o no tiene la forma pedida (S95): la comuna tiene que ser de la lista de la región elegida, el número solo dígitos o S/N, el celular +56 9 y 8 dígitos, una opción de cada variante y, si la campaña lo pide, la casilla de aprobación | Que mire el error bajo cada campo marcado. Si su comuna no aparece, que revise la región. Si dice "Revisa los datos marcados" sin marcar nada, tiene abierta la página de antes de S95: que recargue |
| Le pide iniciar sesión en Vercel | Producción sigue detrás de la protección de Vercel | Anexo A, paso 3 (Standard Protection) |

Recuerda: el enlace se muestra una sola vez (sigue a la vista mientras no se recargue la página del Radar). Si nadie
lo copió, no se puede recuperar: se crea otro.

**Lo que deja el creador en el formulario** (S110, decisión del dueño del 2026-12-01): queda solo en las respuestas de
esa campaña (`respuestas_formulario`), de donde salen **Descargar envíos** y el diálogo **Formulario**. No pasa a la
ficha del creador (`contactos`): para despachar a otra campaña, se le manda otro formulario. **Las respuestas no se
borran nunca**: no hay botón, política ni job que las borre (solo caen si se borra la campaña o la persona). Lo que el
formulario copió a la ficha antes de S110 se quedó como estaba.

## 9. Desplegar, volver atrás y el merge automático

> **La salida de la v4 (`integracion-v4` → `main`) tiene su propio paso a paso: `docs/salida-v4.md`.** Ahí está, en
> orden, todo lo de esta sección aplicado a la v4 (respaldo antes de migrar, las 11 migraciones, la función, el merge,
> el correo de Auth con `scripts/configurar-correo-produccion.sh`, la prueba de humo, los códigos y la vuelta atrás).
> Úsalo ese día en vez de juntar los pasos de acá.

**Cómo se despliega:** cada cambio que entra a la rama `main` de GitHub se publica solo en producción (Vercel). Los
cambios llegan por **pull request** (PR): la CI los prueba y, si está en verde, se mergean. Un cambio que solo toca
documentos no genera un despliegue nuevo, salvo el manual (`docs/manual-del-radar.md`, que se publica en `/manual.html`).

**Regla de oro: base y función antes que el merge.** Vercel publica `main` al instante, pero **no toca la base ni
las Edge Functions**. Si un PR trae migraciones (archivos nuevos en `supabase/migrations/`) o cambia una función
(`supabase/functions/`: `admin-usuarios`, `captura` o `_compartido`), **antes de mergearlo**:

1. Aplica las migraciones a producción: `npx supabase db push --dry-run` y después `npx supabase db push`.
2. Si cambió una función, despliega esa: `npx supabase functions deploy admin-usuarios --project-ref <ref>` o
   `npx supabase functions deploy captura --project-ref <ref>` (`captura` también si cambió `_compartido/` o
   `admin-usuarios/reglas.js`, que importa). `captura` se
   despliega aunque la captura esté apagada: sin el secreto `APIFY_TOKEN` responde "no configurado" y no llama a nada
   (`docs/captura-automatica.md`).
3. Recién entonces mergea (o ponle `automerge`) y ponle la etiqueta `migraciones-aplicadas`: sin ella el merge automático no mergea un PR que toca `supabase/migrations/` o `supabase/functions/` (S75).

**S76 (el código de verificación):** la migración `segundo_factor_admins` deja **Exigir código a los admins apagado**
en la fila existente, a propósito: si se encendiera al aplicarla, entre el `db push` y el deploy del frontend ningún
admin podría administrar (las sesiones son solo con clave y el Radar viejo no tiene pantalla para activar el código).
El orden es: (1) `db push` y `functions deploy admin-usuarios`, (2) merge y deploy, (3) cada admin entra, abre **Más →
Código y sesiones → Activar código** y lo activa, (4) con todos listos, un admin enciende **Ajustes → Seguridad → Exigir
código a los admins** (§2). Entre (1) y (2) nada cambia para nadie.

**S82 ("Mantener mi sesión iniciada"):** la migración `mantener_sesion` agrega `config_equipo.sesion_dias` (30) y el
job diario `limpiar-sesiones-viejas`. Se aplica **antes** del merge, como siempre; si el frontend llegara primero, el
Radar igual abre (usa 30 días y lee la seguridad de S76 como antes), pero **Ajustes → Seguridad** no podría guardar
los días. La primera corrida del job borra las sesiones de Auth sin uso hace más de 30 días: quien no abría el Radar
hace más de un mes tendrá que entrar de nuevo. Después del `db push`, revisa en Supabase → **Integrations → Cron**
que estén los dos jobs (`limpiar-errores-cliente` y `limpiar-sesiones-viejas`).

**S81 (responsables):** la migración `responsables` cambia **quién ve qué** apenas se aplica, también para el Radar
ya publicado: desde el `db push`, un miembro `equipo` ve solo las campañas y propuestas que creó (la migración deja a
cada creador como responsable de lo suyo), las que le asignen y las importadas de Lefty; un admin, todo. Con el Radar
anterior todavía publicado no hay dónde asignar a nadie (el selector llega con el deploy), así que: (1) avísale al
equipo, (2) `npx supabase db push --dry-run` y `npx supabase db push`, (3) merge y deploy al tiro, (4) un admin abre
**Equipo** y reparte lo que haga falta (por ejemplo, las campañas que varias personas trabajaban juntas). Lo que no
tiene autor en la base (campañas del Radar creadas por alguien ya eliminado) queda solo para admins: se asigna desde
su vista. Si hubiera que volver atrás, no basta el rollback de Vercel: hace falta una migración que reponga las
políticas "miembros leen / editan" de antes (están en las migraciones de S16, S32, S53, S54 y S55). Comprobación
después del push, en el SQL Editor: `select count(*) from public.responsables;` (una fila por campaña o propuesta con
autor) y `select tablename, policyname from pg_policies where tablename in ('campanas','propuestas') order by 1, 2;`.
En **Database → Publications**, `supabase_realtime` tiene que incluir `responsables` (la migración la agrega).

**Eliminar a quien firmó cosas (rama `bugs-sesion`):** la migración `firmas_de_cuentas_borradas` solo cambia dos
triggers de la base (`private.firmar_cambio`, `private.firmar_paso_hecho`) y agrega `private.cuenta_borrada`; no toca
datos salvo las firmas que hubieran quedado apuntando a una cuenta ya borrada (las deja en null). No depende del
frontend: se aplica antes del merge, como siempre, y desde ese momento **Usuarios → Eliminar** funciona para quien creó
campañas, dio de alta creadores o marcó tareas. Comprobación después del push, en el SQL Editor (tiene que dar 0):
`select count(*) from public.campanas c where c.created_by is not null and not exists (select 1 from auth.users u where u.id = c.created_by);`.

**Personalidad de a una etiqueta (bug #16):** la migración `cambiar_personalidad` solo agrega la función
`public.cambiar_personalidad` (no cambia tablas ni permisos), así que aplicarla antes no afecta al Radar publicado. Va
**antes** del merge, como siempre: el Radar nuevo marca y quita etiquetas con ella, y sin la función esas etiquetas no
se guardan ("No se guardó la personalidad… código PGRST202"). Comprobación después del push, en el SQL Editor:
`select proname, prosecdef from pg_proc where proname = 'cambiar_personalidad';` (una fila, `prosecdef` en false).

**Permisos mínimos (mejoras, después de la v4):** la migración `permisos_minimos` solo quita permisos que ninguna
pantalla usa: el equipo deja de poder editar y borrar `contactos` y `despachos` (y de agregar despachos; agregar el
contacto de un alta sigue), `cuentas` queda con una política por comando y las funciones, tablas y secuencias nuevas
ya no nacen abiertas a `anon` ni a `authenticated`. Se aplica antes del merge, como siempre; el paso a paso, el
prevuelo y las comprobaciones están en `docs/salida-mejoras.md`. **Desde ella, quien escriba una función nueva le
pone su `grant execute … to …`**, y un helper nuevo de `private` que use una política RLS necesita
`grant execute … to authenticated`: si falta, la pantalla que lo usa falla con "permission denied for function"
(42501) y el arreglo es una migración con ese GRANT, no un rollback.

**ER imposible (mejoras, er-imposible-a-revisar):** la migración `lista_publica_er_imposible` solo cambia lo que
devuelve `lista_publica`: un ER de 100 % o más sale `null` (la tarjeta del cliente dice «—») y el ER de una persona
fundida se pondera sin esas cuentas. No borra nada: en producción quedan 72 personas con ER de 1 o más (hasta 30,75),
que el Radar muestra como "a revisar" con el porqué. Se corrigen en la fuente de donde vinieron; mientras, no entran en
promedios, rankings ni ajustes. Se aplica antes del merge, como siempre (`docs/salida-mejoras.md`, "Lista pública sin
ER imposible"). Para contarlas (solo lectura): `select count(*) from public.personas where er >= 1;`.

Si no, la app publicada puede quedar **sin cargar para todos** hasta que se apliquen: el Radar nuevo pide a la base
algo que todavía no existe. Pasó el 2026-11-09: se publicó un cambio que pedía la columna de campañas archivadas antes
de crearla en la base, y la carga falló para quien entraba hasta aplicar la migración. Si una migración quita algo
que la versión publicada todavía usa (una columna, un permiso), pide a quien la escribió el orden correcto antes de
aplicarla.

**Los avisos esperados del Security Advisor.** Después de un `db push`, Supabase → **Advisors → Security Advisor**
(o `npx supabase db advisors --linked --type security`) **no** dice "No issues found": hay avisos esperados. Al
2026-11-17 producción muestra **17** (todas las filas menos la de `renovar_enlace` y `equipo_asignable`); con las
migraciones de la v4 son **19**. Lo que hay que mirar es si aparece uno que **no** esté acá.

| Aviso | Funciones | Por qué está bien |
|---|---|---|
| `anon_security_definer_function_executable` (7) y `authenticated_security_definer_function_executable` (las mismas 7) | `confirmar_lista`, `enlace_publico_estado`, `enviar_formulario`, `formulario_publico`, `lista_publica`, `reporte_publico`, `responder_lista` | Son las RPC de las páginas públicas (`/p/…`): las abre un cliente o un creador sin cuenta. Cada una busca el token por su hash (la base no guarda el token) y revisa vigencia y usos (`private.validar_enlace`; `enlace_publico_estado` solo dice si el enlace sirve, sin datos del recurso). Todas con `search_path = ''` |
| `authenticated_security_definer_function_executable` (2 antes de la v4) | `crear_enlace_publico`, `errores_recientes` | Solo `authenticated`; validan que quien llama sea miembro (`es_miembro`) o su rol antes de hacer nada |
| `authenticated_security_definer_function_executable` (2 que suma la v4) | `renovar_enlace`, `equipo_asignable` | Solo `authenticated`; `renovar_enlace` acepta solo a quien creó el enlace o a un admin, y `equipo_asignable` solo responde a miembros (id y nombre, sin correos ni roles) |
| `auth_leaked_password_protection` (1) | Auth | Pendiente: la protección contra contraseñas filtradas requiere el plan **Pro** de Supabase (§11) |

**Ojo:** revocar `EXECUTE` a `anon` en esas funciones (lo que sugiere el aviso) **rompe la lista para el cliente, el
formulario de creadores y el reporte público**. No lo hagas. Esto deja atrás la regla de S16 ("nada de `SECURITY
DEFINER` en `public`"): desde S53 las páginas públicas necesitan funciones `security definer`. En la CI (`db advisors --local`, workflow
`supabase`) estos avisos no salen y se sigue exigiendo cero.

**El merge automático:** a un PR con la CI en verde se le pone la etiqueta `automerge` y se mergea solo
(`docs/operacion.md`, "Merge automático"). Para frenarlo, se le saca la etiqueta.

**Volver atrás (Instant Rollback de Vercel)** si un despliegue rompió producción:

1. Vercel → el proyecto → **Deployments**.
2. Busca el último despliegue de **Production** que andaba bien (el anterior al problemático).
3. Su menú **⋯ → Instant Rollback** (o **Promote**, según el plan) **[confirmar el nombre en el panel]** y confirma.
   En segundos producción vuelve a esa versión.
4. Comprueba en una ventana privada.
5. Vercel deja de publicar solo los despliegues nuevos mientras dure la vuelta atrás **[confirmar]**: cuando el
   arreglo esté en `main`, promuévelo a producción desde **Deployments** (o deshaz la vuelta atrás).
6. El arreglo de fondo: un PR que revierta el cambio que rompió (`git revert` del merge) o que lo corrija.

Si lo que rompió fue una **migración de la base**, volver atrás en Vercel no deshace la base: hace falta una migración
nueva que lo corrija, o restaurar un respaldo (§6). Por eso las migraciones se aplican con `--dry-run` primero.

### Limpiar las ramas ya mergeadas

`bash scripts/limpiar-ramas.sh` lista las ramas de GitHub (origin) que ya están enteras en `main`, sin contar `main`
ni las que pases como argumento (por ejemplo, `bash scripts/limpiar-ramas.sh v5`). No borra nada. Con `--borrar` las
lista, pide escribir `si` y las borra de GitHub; las etiquetas (`antes-de-v4`…) nunca se tocan. Lo decide el dueño.

## 10. Cambiar el dominio

Todo el paso a paso está en `docs/despliegue.md`, "Agregar un dominio propio". En resumen, sin tocar código:

1. Vercel → **Settings → Domains → Add**, asignado a Production, y el registro DNS que pida Vercel.
2. Supabase → **Edge Functions → Secrets**: `RADAR_ORIGENES` con la dirección nueva (para que funcione **Usuarios**).
3. Supabase → **Authentication → URL Configuration**: **Site URL** y **Redirect URLs** con la dirección nueva, sin
   comodines.
4. GitHub → secreto `RADAR_PROD_URL` con la dirección nueva (la vigía).
5. Si el CAPTCHA está activo: agrega el dominio al widget de Cloudflare.
6. Prueba: entra, recorre las pantallas y, como admin, abre **Ajustes y fórmulas → Usuarios**.
7. Los enlaces públicos que ya se mandaron con la dirección vieja siguen funcionando mientras esa dirección exista.

## 11. Costos mensuales y límites del plan gratis

Valores de referencia del 2026-11; **confirmar al contratar** (los precios cambian).

| Servicio | Plan recomendado | Costo de referencia | Qué aporta |
|---|---|---|---|
| Supabase | Pro | USD 25/mes por organización (incluye créditos de cómputo para un proyecto chico) | Sin pausas, respaldos diarios propios, logs de 7 días, protección contra contraseñas filtradas |
| Vercel | Pro | USD 20/mes por asiento (persona con acceso al panel) | Uso comercial permitido, más logs, protección de previews |
| GitHub | Pro (cuenta) u organización Team | USD 4/mes (Pro) o USD 4/mes por usuario (Team) | Proteger la rama `main` (que nadie mergee con la CI en rojo) |
| Dominio propio | — | ~USD 1/mes (pago anual) | Una dirección propia de la agencia |
| Correo (SMTP) | El buzón de la agencia en Google Workspace (S80) | 0 extra | Los correos para crear la contraseña salen por Supabase Auth con ese buzón (`docs/despliegue.md`, paso 7). Google limita los envíos por día de cada buzón (del orden de 2.000 en Workspace **[confirmar el vigente]**): sobra para el equipo |
| Cloudflare Turnstile | Gratis | 0 | El CAPTCHA, si se activa |
| Apify (captura automática, S98–S102) | Starter, solo si se activa (anexo C) | USD 19/mes (incluye USD 19 de uso) | Las cifras de las publicaciones, las historias de Instagram y los seguidores, solas. Apagada no cuesta nada |

**Total de referencia:** unos USD 50/mes con un asiento de Vercel, más el dominio (USD 69 con Apify Starter).

**La captura automática (Apify), si se activa** (PRD v5 §9, con el volumen de la base del 2026-11-17: 6.551 cuentas):

| Concepto | Escenario base (4 campañas de 30 creadores) | USD/mes |
|---|---|---|
| Posts y videos (los lunes y al cierre) | 720 lecturas | ≈ 2 |
| Historias de Instagram (todos los días) | ~96 creadores por día | ≈ 11 |
| Perfiles de campañas activas y propuestas (los lunes) | ~190 cuentas por semana | ≈ 3 |
| **Subtotal** | | **≈ 16** |
| Toda la base cada 90 días (apagada por defecto) | ~2.180 cuentas por mes | + 7,4 |

Escenario bajo (2 campañas de 15, sin rotación) ≈ USD 6; alto (8 de 40, con rotación) ≈ USD 46. Los topes los fija un
admin en **Ajustes → Captura automática** (por defecto USD 20 al mes, 6 por campaña y 2 por corrida; una campaña puede
tener el suyo) y el panel muestra lo gastado y, al lado de cada tipo, su costo aproximado con lo que hay ese día. La
segunda barrera es el límite mensual de la cuenta de Apify (tope del mes + 25 %, USD 25). Con el plan Free de Apify
(USD 5) alcanzan las cifras de las piezas y los perfiles de campañas activas, no las historias. Supabase no cambia: unas
150 invocaciones al mes y ~350 MB de imágenes de historias en régimen (180 días), dentro del plan gratis.

**Límites del plan gratis y qué pasa al superarlos** **[confirmar los números vigentes en cada sitio]**:

| Servicio | Límite gratis (referencia) | Qué pasa |
|---|---|---|
| Supabase Free | Pausa tras ~7 días sin actividad; 500 MB de base; 1 GB de archivos; 5 GB de transferencia/mes; respaldos no incluidos | Pausado: nadie entra (§4). Al pasarse de tamaño o transferencia, Supabase avisa y puede restringir el proyecto |
| Vercel Hobby | Solo uso **no comercial**; ~100 GB de transferencia/mes | El uso de una agencia es comercial: corresponde Pro. Al pasarse, Vercel puede pausar el proyecto |
| GitHub Free (repo privado) | ~2.000 minutos de Actions al mes; sin protección de ramas | Al acabarse los minutos, la CI, el respaldo y la vigía dejan de correr hasta el mes siguiente |

## 12. Soporte y cómo escalar

**Dentro de la agencia** (llenar el día de la entrega):

| Nivel | Quién | Cuándo |
|---|---|---|
| 1 | Un admin del Radar: | Claves, usuarios, enlaces, dudas de uso (manual) |
| 2 | Quien administra las cuentas (titular del §1): | Nadie entra, Supabase pausado, despliegues, respaldos (este runbook) |
| 3 | Desarrollador externo (si se contrata): | Errores del código, cambios, cargas de Lefty, migraciones |

**Qué mandar al escalar** (sin claves ni datos de personas): qué pantalla, qué se apretó, qué mensaje salió (texto
exacto), desde cuándo, si les pasa a todos; y si es un error de la app, la fila copiada de **Eficiencia → Errores de
la app**.

**Soporte de los servicios:**

- Supabase: supabase.com/dashboard → **Support** (en Pro, soporte por correo). Estado: status.supabase.com.
- Vercel: vercel.com/help. Estado: vercel-status.com.
- GitHub: support.github.com. Estado: githubstatus.com.

**Para un desarrollador nuevo:** `docs/EMPEZAR-AQUI.md` dice qué leer primero, cómo instalar, probar y abrir la app
y los pasos de una migración, un slice y una salida; `CLAUDE.md` explica cómo está armado el código, los comandos y cómo probar (el detalle, en
`docs/arquitectura/README.md` y un archivo por área); `docs/ESTADO.md` dice qué está en producción y qué falta; los
`docs/historia/slices/` y `docs/historia/historia-por-slice.md` cuentan qué se hizo en cada etapa y por qué.

---

## Anexo A. Día 1 de la entrega

Checklist para el día que la agencia toma el Radar. Hazlo en este orden; marca cada casilla. Lo que dice "hoy" es el
estado comprobado el 2026-11-09.

1. [ ] **Aplicar la migración que falta en producción.** **Al 2026-11-16 ya no falta** (el prevuelo de la v4 vio en
   producción las 27 migraciones de `main`, la última `20261110140035`); las 11 de la v4 y la función van con
   `docs/salida-v4.md`. Lo de abajo queda como estaba: el 2026-11-09 se aplicaron 9 de las 10 migraciones de ese
   día; faltaba `20261109170140_enlaces_solo_por_rpc` (quita permisos: los enlaces públicos solo se crean por la función
   de la base), y el historial ya está reparado, así que `db push` aplica solo esa. Con el token y la clave de la base
   (`docs/supabase.md`, paso 3):

   ```bash
   npx supabase link --project-ref <ref>
   npx supabase migration list          # debe faltar solo enlaces_solo_por_rpc
   npx supabase db push --dry-run       # qué aplicaría
   npx supabase db push
   ```

   Nunca `db push --include-seed` ni `db reset --linked`. Prueba: en el Radar, crea un enlace de una propuesta
   (**Compartir con el cliente → Crear enlace**) y ábrelo en una ventana privada.
2. [ ] **Volver a desplegar la función de Usuarios.** La publicada es la de S59; la de `main` trae los cambios de S64
   (al menos un admin), S65 (cambiar la clave cierra sesiones) y S70 (dominio propio):
   `npx supabase functions deploy admin-usuarios --project-ref <ref>`. Prueba: como admin, **Ajustes y fórmulas →
   Usuarios** carga la lista.
3. [x] **Abrir producción en Vercel:** **Settings → Deployment Protection → Standard Protection**. **Hecho** (al
   2026-11-12 producción responde `200` sin sesión de Vercel; los enlaces `/p/…` abren). Si alguna vez vuelve a pedir
   sesión de Vercel: revisa las variables (paso 1 de `docs/despliegue.md`) y sigue los pasos 3a–3c de ese documento.
4. [ ] **Supabase → Authentication:** borra la Redirect URL con comodín (`https://von-radar-*-vonraab.vercel.app/**`)
   y revisa que todo coincida con los "Valores esperados del panel de Auth" de `docs/operacion.md`.
5. [ ] **Secretos y variables de GitHub** (**Settings → Secrets and variables → Actions**):
   - [ ] `SUPABASE_DB_URL` (cargado el 2026-11-10). Si hay que sacarlo de nuevo: `docs/operacion.md`.
   - [ ] `RESPALDO_CLAVE` (cargado): confirma que la frase está en el gestor de contraseñas de la agencia.
   - [ ] `VIGIA_USUARIO`, `VIGIA_CLAVE`, `RADAR_PROD_URL` (cargados).
   - [ ] `VERCEL_BYPASS`: no está y no hace falta (paso 3 hecho: producción responde `200`).
   - [ ] Variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (cargadas).
   - [ ] Corre a mano **Respaldo semanal**, **Vigilancia de producción** y **Supabase sin pausas** (GitHub → Actions →
     el workflow → **Run workflow**) y verifica que terminen en verde. La vigía nunca ha tenido una corrida verde
     real (§7): esa primera corrida a mano es la que cuenta; si termina en verde, cierra el issue #89.
6. [ ] **Supabase → Realtime, "Private channels only":** **no lo actives todavía**: con el código de hoy apagaría las
   actualizaciones en vivo. Ver `docs/operacion.md`, "Realtime".
7. [ ] **Planes:** Supabase **Pro**; plan de Vercel acorde a uso comercial; GitHub Pro u organización con Team, y
   después la protección de `main` (`docs/despliegue.md`, paso 4a). Activa también Dependabot (paso 4b; hoy está
   apagado).
8. [ ] **Cuentas a nombre de la agencia:** organización de GitHub con 2FA obligatorio, team de Vercel, organización de
   Supabase, **dos dueños en cada una** (§1). Llena la tabla del §1.
9. [ ] **Decidir el CAPTCHA y el dominio:** CAPTCHA (`docs/despliegue.md`, paso 6: Vercel primero, Supabase después;
   ojo con la vigía, §7) y dominio propio si se quiere (`docs/despliegue.md`, "Agregar un dominio propio").
10. [ ] **Rotar todo lo del dueño actual** (anexo B) y comprobar que los dos dueños nuevos entran a cada servicio y que
    hay al menos dos admins en el Radar.

## Anexo B. Qué rotar cuando alguien se va

Cuando una persona con acceso técnico deja la agencia (o el día de la entrega, para el dueño anterior). Hazlo el
mismo día.

- [ ] **Lo que tenía a cargo en el Radar** (S81): **Equipo** → su ficha → en cada campaña activa y propuesta abierta,
  agrega a quien la va a seguir en **Responsables**. Hazlo antes de eliminarlo.
- [ ] **Su usuario del Radar:** **Ajustes y fórmulas → Usuarios → Eliminar** (si era admin, primero confirma que
  quedan otros dos). Eliminarlo ya corta su acceso, también en las pestañas que tenga abiertas (S118).
- [ ] **Su acceso a los servicios:** sácalo de la organización de GitHub, del team de Vercel y de la organización de
  Supabase (y de Cloudflare, si aplica).
- [ ] **Secret key de Supabase** (la del importador u otras): **Project Settings → API Keys → Secret keys**, crea una
  nueva si hace falta y **borra** las que conocía.
- [ ] **Clave de la base de datos** (la de `postgres`): **Project Settings → Database → Reset database password**.
  Si `SUPABASE_DB_URL` todavía tiene el usuario `postgres.<ref>`, actualiza ese secreto con la clave nueva (si no, el
  respaldo queda en rojo). Si ya usa el rol propio (`respaldo.<ref>`; `docs/operacion.md`,
  "Un rol propio para el respaldo"), el respaldo no se entera: no hay que tocarlo.
- [ ] **Clave del rol `respaldo`** (si existe; es la que va en `SUPABASE_DB_URL`): desde tu terminal, conectado como
  `postgres`, `\password respaldo` con una clave nueva del gestor, y actualiza `SUPABASE_DB_URL` con
  `gh secret set SUPABASE_DB_URL -R von-raab/von-radar` (misma URI con usuario `respaldo.<ref>`, solo cambia la clave).
  Después corre **Respaldo semanal** a mano y revisa que termine en verde. El rol solo lee, pero lee todo (datos
  personales y sesiones abiertas): su clave se rota igual que las demás.
- [ ] **`RESPALDO_CLAVE`:** crea una frase nueva, guárdala en el gestor y cámbiala en GitHub. Los respaldos viejos
  siguen abriéndose solo con la frase vieja: guárdala también, marcada con la fecha, mientras existan (90 días).
- [ ] **Contraseña de aplicación del buzón que manda los correos (S80):** si la persona la conocía o tenía acceso a ese
  buzón, revócala en la cuenta de Google (Seguridad → Contraseñas de aplicaciones), crea otra y cárgala en Supabase →
  **Authentication → Emails → SMTP Settings**. Prueba con **Usuarios → Enviar enlace** a tu propio usuario.
- [ ] **`VIGIA_CLAVE`:** cámbiale la contraseña al usuario vigía en **Usuarios → Cambiar contraseña** y actualiza el
  secreto.
- [ ] **Tokens de la CLI y del MCP de Supabase:** **Account → Access Tokens**: revoca los suyos (los tokens son
  personales: si la cuenta se va de la organización, igual revócalos).
- [ ] **Tokens de GitHub y Vercel** que haya creado para automatizaciones: revócalos.
- [ ] **`VERCEL_BYPASS`**, si todavía existe: revócalo en Vercel y bórralo de GitHub.
- [ ] **Turnstile** (si está activo): rota la Secret Key en Cloudflare y cárgala en Supabase.
- [ ] **Captura automática (Apify), si está activada** (`docs/captura-automatica.md` §11, "Rotar el token o los
  secretos"): crea un token nuevo en Apify (pasos 5 y 6) y revoca el viejo; cambia `CAPTURA_WEBHOOK_SECRET` y
  `CAPTURA_CRON_SECRET` (paso 6) y, con el mismo valor del de cron, el secreto de Vault
  (`select vault.update_secret((select id from vault.secrets where name = 'captura_cron_secret'), '<nuevo>');`). Si la
  persona tenía acceso a la cuenta de Apify, sácala del equipo de Apify. Al terminar, **Ajustes → Captura automática →
  Probar conexión** dice el plan. Una corrida lanzada antes del cambio de `CAPTURA_WEBHOOK_SECRET` la recoge
  `captura-reconciliar` a las 2 h.
- [ ] **Su `.env` local:** pídele que lo borre (trae la clave secreta).
- [ ] Anota la fecha de la rotación en la tabla del §1.

## Anexo C. Activar la captura automática

La captura automática (Apify) llega construida y **apagada** con la v5: sin el token de Apify, Ajustes → **Captura
automática** dice "No configurada: falta el token de Apify" y nada llama a Apify. El paso a paso exacto, con lo que se
comprueba antes y después, está en `docs/captura-automatica.md` §11 (~40 min, un admin del Radar con acceso a
Supabase). En resumen:

1. Comprobar que la base, la función `captura` y las historias están y apagadas (§11, el bloque "Lo que ya dejó…").
2. Crear la cuenta de Apify de la agencia (plan Starter para tener historias), aceptar los actores y revisar sus
   precios (§11, pasos 1 a 3); fijar el límite mensual de la cuenta en el tope del mes + 25 % (paso 4).
3. Crear el token con permisos limitados y cargar los tres secretos de la función y los dos de Vault (pasos 5 a 7).
4. **Ajustes → Captura automática** → **Probar conexión** ("Conectado · plan Starter"), revisar los topes y encender
   **Captura automática** y cada tipo (paso 9).
5. Verificar con **Actualizar cifras** en una campaña de prueba y, al día siguiente, en **Últimas corridas** (paso 10).

**Apagar:** el interruptor **Captura automática** en Ajustes (o, en seco, sacar `APIFY_TOKEN`: §11, paso 11). Los costos
están en el §11 de este runbook; qué rotar cuando alguien se va, en el anexo B.

## Anexo D. Arreglos únicos en producción

El registro de los cambios hechos **una sola vez y a mano** sobre los datos de producción (SQL Editor), fuera de una
migración o del importador. Cada uno se hace con el sí del usuario, se anota acá con lo que había antes, lo que se hizo y
su vuelta atrás, y sin datos de personas (solo ids, conteos y códigos de campaña).

| Fecha | Qué y por qué | Lo que se hizo | Vuelta atrás |
|---|---|---|---|
| 2026-11-19 | 28 publicaciones del export sin campaña (auditoría datos-y-calculos-1). Antes: las piezas con id 1 a 28 tenían `campana_id` null; eran de 27 creadores que están solo en la campaña importada `venus-pop-up-parque-arauco`, con fechas del 30 de julio al 3 de agosto de 2026, dentro de su período. Con el sí del usuario | `update piezas set campana_id = 'venus-pop-up-parque-arauco' where campana_id is null and id between 1 and 28;` → 28 filas | `update piezas set campana_id = null where id between 1 and 28;` |

**De aquí en adelante lo hace el Radar solo.** Desde la v5 (S94), el importador llama al final de cada carga a
`cruzar_publicaciones()`, que asigna a su campaña cada publicación que llegó sin campaña cuando el creador está en ella,
la fecha cae en su período y el post usa una keyword o menciona una cuenta de la marca (§5, "El cruce con las
campañas"); para una sola campaña, el botón **Revisar publicaciones**. Lo que calza con dos campañas queda como dudoso y
se asigna a mano. Un arreglo como el de arriba solo vuelve a hacer falta si el cruce no puede decidir (dudosas) o con
datos cargados antes de la v5.
