# Permisos, roles y reglas de la base

Quién ve qué: en la pantalla (`calculo/permisos.js`) y en la base (RLS, responsables, permisos mínimos, firmas). La
tabla de tablas y políticas está en `docs/supabase.md`.

## Roles

- `admin` y `equipo`, en la tabla `miembros`. `private.rol_actual()` da el rol de quien llama; `private.es_miembro()` si
  es miembro.
- Con "Exigir código" encendido, un admin sin `aal2` cuenta como equipo (S76). Quien ya activó su código (un factor
  verificado) y entra sin él no es miembro para la base (`es_miembro`), con la exigencia encendida o apagada; la
  función `admin-usuarios` hace lo mismo desde S104 (SB-04: `repo.tieneCodigo`).
- Y solo con su sesión viva (S118): la del JWT sigue en `auth.sessions`, es suya, no pasó su `not_after` ni tiene más
  de `sesion_dias` días (`docs/arquitectura/acceso-y-sesion.md`, "La sesión se valida en la base").

## Vistas por rol en la pantalla (S79)

- `calculo/permisos.js` (con `ui/permisos.js`): qué ve cada rol. Una vista, un atajo o una entrada del menú que sea de
  admin se agrega ahí.
- `VISTAS_SOLO_ADMIN` y `cargaDespachos` (solo un admin baja `despachos`); `modulosQueVe` de `ui/permisos.js` (qué
  vistas precargar).
- Es una regla de pantalla: lo que el `equipo` no puede tocar lo cierra la RLS.
- El recorrido por pantalla: `docs/historia/historia-por-slice.md`, "Vistas por rol (S79, solo en B)".

## Responsables (S81): quién ve qué en la base

### La tabla y la regla

- Migración `responsables`: tabla `responsables` (`campana_id` o `propuesta_id`, `user_id`, `agregado_por` firmado por
  la base; sin UPDATE).
- Quien crea una campaña o propuesta queda a cargo (trigger `responsable_al_crear`).
- RLS:
  - `admin` (por `private.rol_actual()`) ve y edita todo, y es el único que borra una campaña (S104, abajo);
  - `equipo` ve las campañas que creó (`created_by`), las propuestas suyas (`owner`), las que tiene a cargo, **las
    campañas `origen = 'import'`** (el historial de los creadores: todo el equipo) y lo que cuelga de ellas:
    `campana_creadores`, `campana_pasos`, `piezas` (las sin campaña, todos), `respuestas_formulario`,
    `enlaces_publicos`, `respuestas_cliente`, `confirmaciones_cliente`.
- Los responsables los cambia quien creó el recurso o un admin, y solo se asigna a gente de `miembros`.
- **Borrar campañas: solo admin** (S104, `campanas: solo admin borra`). **Revierte S81 en ese punto**: S81 dejaba
  borrar por la API a quien editaba (también las importadas, "como antes"). La app nunca borra una campaña (archiva:
  `archivada_en`), y un borrado se lleva en cascada sus creadores, piezas comprometidas, notas, pasos, enlaces,
  respuestas del formulario e historial, sin rastro. Ver "Lo que la app no usa (S104)".

### Los helpers

- `private.campanas_a_cargo()`, `campanas_visibles()`, `propuestas_a_cargo()`, `propuestas_visibles()`,
  `es_del_equipo(uuid)`: stable, security definer, `search_path = ''`.
- En las políticas van siempre dentro de `(select …)` o `in (select …)`, y siempre después de
  `(select private.es_miembro())` (S76 sigue mandando).
- `ve_campana`/`ve_propuesta` para las RPC definer: `crear_enlace_publico` y `renovar_enlace` piden ver el recurso.
- Las RPC públicas no dependen de esto; `guardar_estado_creador` (invoker) queda cubierta por la RLS.

### Borrar en `campana_creadores`

- Migración `no_acepto_y_quitar`: admin, o `equipo` en las campañas que creó o tiene a cargo
  (`private.campanas_propias()`; no las importadas que no tiene a cargo: la importación volvería a poner la fila).
- La RPC `quitar_creador(campaña, ids)` (invoker) además no deja con publicaciones en la campaña (VR002) ni en una del
  export (VR003). pgTAP `18_no_acepto_y_quitar.test.sql`.

### `equipo_asignable()`

- RPC definer, solo miembros: `{user_id, nombre}` para el selector, sin correos ni roles (un `equipo` no lee las filas
  ajenas de `miembros`).
- Trae a todo el que tiene cuenta, también a quien fue invitado (S80) y todavía no crea su contraseña: se le asigna
  antes de que entre (pgTAP `17_eliminar_usuario`).

### Reglas para código nuevo

- **Una tabla nueva que cuelgue de una campaña o propuesta lleva su política con `campanas_visibles()` /
  `propuestas_visibles()`.**
- **Un test pgTAP que cree campañas o propuestas como postgres deja a su equipo en `responsables`.**
- Realtime publica `responsables`.

### En el Radar

- `calculo/responsables.js`: `responsablesDe`, `idsACargo`, `puedeCambiarResponsables`, `personasACargo`, `porAsignar`,
  `efectoAsignacion`, `textoAsignacion`, `panelEquipo`, `VISTA_EQUIPO`.
- `datos/responsables.js`: `leerEquipo`, `agregarResponsable`, `quitarResponsable`; dejan las filas al día con
  `anotarFilas`/`quitarFilas` de `memoria.js`. `equipoYaLeido()` dice si la lista de `equipo_asignable` ya llegó, sin
  pedirla.
- `T.responsables`: la tabla va en la carga (opcional: si no existe llega vacía, `faltaLaTabla`), en la copia local y en
  `TABLAS_VIVO`.
- `vistas/responsables.js`: el bloque "Responsables" (`.resp[data-resp-tipo][data-resp-id]` en `#cvResp` de la vista de
  campaña y `#scResp` de Scouting); `responsablesHTML`, `pintarResponsables`, `repintarResponsables`,
  `montarResponsables`. Quitar a alguien pasa por un `Set` de ids en curso (`QUITANDO_RESP`, S117 BUG-6): con doble
  clic, el segundo no pide borrar otra vez una fila que la base ya no tiene (contestaba como una falta de permiso).
- `vistas/equipo.js`: la vista **Equipo**, solo admin, carga aparte con la clave `equipo` (`#vEquipo`, `pintarEquipo`;
  entradas `[data-ir-atajo="equipo"]`, `.mit[data-ir="equipo"]` y ⌘K). Que sea solo de admin lo dice
  `VISTAS_SOLO_ADMIN`.
- El Home: "Tus campañas" = creadas o a cargo, con `.asig` "Te asignaron".
- En vivo: `alCambioResponsables` de `vistas/vivo.js` ([vivo-y-guardado.md](vivo-y-guardado.md)).
- CSS en `pantallas/responsables.css`. pgTAP `16_responsables.test.sql`; E2E `pruebas/s81-responsables.spec.mjs` (roles
  `equipo`, `equipo2` del seed y `admin`; `asignar()` de `sesiones.mjs`).
- El responsable de cada creador dentro de una campaña (S84) está en [campanas.md](campanas.md).

## La carpeta `supabase/`

- Migraciones (`migrations/`, con `npx supabase migration new <nombre> < /dev/null`), `seed.sql` sintético y pgTAP
  (`tests/database/`).
- Los pgTAP corren en la CI (`.github/workflows/supabase.yml`) y en local, sin Docker, con
  `bash scripts/base-local.sh todo` sobre la imitación mínima de Supabase de `tests/imitacion.sql`
  ([pruebas.md](pruebas.md)).
- `campana_pasos` (S32): los pasos manuales de cada campaña, con RLS para miembros y la firma de "hecho" puesta por la
  base; prueba `05_campana_pasos.test.sql`.
- `functions/`: `admin-usuarios`, `captura` (apagada sin `APIFY_TOKEN`, [captura-apify.md](captura-apify.md)) y
  `_compartido`, que `src/calculo/` reexporta. `templates/`: los
  correos de Auth.

## Firmas y cuentas borradas

- Migración `firmas_de_cuentas_borradas`, pgTAP `17_eliminar_usuario.test.sql`.
- Toda FK de `public` a `auth.users` es `on delete set null` (o `cascade`).
- Un trigger de firma que repone el valor anterior en un UPDATE (`private.firmar_cambio` repone `created_by`,
  `private.firmar_paso_hecho` repone `hecho_por`) deja pasar el null solo si `private.cuenta_borrada(id)` (security
  definer: el trigger corre como quien escribe o, en la cascada, como el dueño de la tabla). Si no, eliminar a esa
  persona falla (23503) o deja la firma huérfana.
- **Una firma nueva que la base reponga en un UPDATE hace lo mismo**; el pgTAP recorre todas las FK a `auth.users`.

## Permisos mínimos

Migración `permisos_minimos` (`20261118121443_permisos_minimos.sql`); pgTAP `19_privilegios_por_defecto`, `03_acceso` y
`06_cuentas_y_estado`.

1. **Funciones, tablas y secuencias nuevas nacen sin permisos.** Una función nueva que crea postgres **no nace con
   EXECUTE para nadie** (revocación global a PUBLIC, también en `private`, y por esquema a anon/authenticated en
   public); las tablas y secuencias nuevas de public, tampoco.
   - **Toda función nueva lleva su `grant execute … to …` escrito, y un helper nuevo de `private` que use una política
     RLS necesita `grant execute … to authenticated`** (sin él, la política falla con 42501).
   - Las secuencias de public no dan nada a anon ni authenticated: son todas de columnas `generated … as identity`
     (nextval no pide permiso); una tabla nueva usa identity, no `serial`.
   - Lo nuevo en public: GRANT explícito, RLS con una política por comando que combine `TO authenticated` con la regla
     de quién ve qué.
2. `contactos`: el equipo lee y agrega (el alta, `guardarAltas`); `despachos`: solo un admin lee desde S104 (los
   escribe el importador). Sin políticas de editar ni borrar: afectan 0 filas. **S112 (SEG-1):** el editor corrige
   RUT, teléfono, correo y dirección solo con la RPC `guardar_contacto` (security definer en `private`, cualquier
   miembro, solo esas cuatro columnas; la tarifa y `extra` no); `ediciones` rechaza los campos sensibles (check
   `ediciones_sin_contacto` sobre `private.campo_sensible`, que lee `private.campos_sensibles()`; las dos con EXECUTE
   para `authenticated` y `service_role`, porque el check corre con el rol de quien escribe). pgTAP
   `44_ediciones_sin_contacto`. Borrar una persona manual se lleva su
   contacto en cascada y deja `despachos.persona_id` en null. **S119 (SB-07):** `authenticated` lee de `contactos`
   solo `persona_id`, `tarifa` y las fechas (grant por columna; lo demás da 42501, también para filtrar). La fila
   completa va por `contacto_de(ids)` (hasta 1000 ids, solo miembros; anota cada persona en
   `private.lecturas_contacto`). **Ajuste del 2026-12-02:** los creadores de las campañas que quien llama ve
   (`private.campanas_visibles()`, la regla de S81) y todo lo de un admin no tienen tope; fuera de esas campañas,
   pasadas 2000 personas distintas en la última hora, VR016 (migración `contactos_sin_tope_en_campanas`, con el
   porqué del número; pgTAP `49_contactos_sin_tope_en_campanas`). Los conteos van por `contar_con_dato(campo, fuera)`
   (rut, telefono, direccion o email). `contactos_vistos(user, desde)`: solo admin (Auditoría). Las tres de public son
   invoker y llaman a su par security definer de `private`. pgTAP `48_contactos_de_a_uno`.
3. `cuentas`: una política por comando (`cuentas: miembros agregan` une las de INSERT; no hay política "solo admin
   corrige el usuario"). **El único freno al cambio de usuario es el trigger `cuentas_normalizar`
   (`private.normalizar_cuenta`): no se borra.**

## Lo que la app no usa (S104)

Migración `solo_admin_borra_y_lee` (`20261130135510_solo_admin_borra_y_lee.sql`); pgTAP
`38_solo_admin_borra_y_lee.test.sql`; E2E `pruebas/s104-base-cerrada.spec.mjs`. La RLS decide quién ve qué, no lo que
baja la app: lo que ninguna pantalla hace queda cerrado en la base.

- **`campanas`, borrar:** `campanas: solo admin borra` (`es_miembro()` y `rol_actual() = 'admin'`). SB-01: la app
  archiva; un borrado se lleva el trabajo y el historial en cascada.
- **`campanas`, editar por columna:** `nombre, cliente, desde, hasta, redes, extra, archivada_en`, lo que escribe
  `editarCampana` (editar, cerrar, tope de la captura, archivar). SB-08: `origen`, `created_at`, `carga`… dan 42501.
- **`campanas`, crear:** `campanas: miembros crean del Radar` (`origen = 'radar'`). SB-08: las importadas las crea
  solo el importador, con la clave secreta.
- **`despachos`, leer:** `despachos: solo admin lee`, con permiso por columna sin `telefono`. SB-05: nombre, RUT y
  comuna de quien recibe; solo Despacho (admin) los usa. `select=*` da 42501.
- **`respuestas_formulario`, borrar:** sin DELETE para `authenticated` ni política. SB-01: ninguna pantalla borra; el
  borrado en cascada de una campaña o una persona sigue.

- `version`, `updated_at` y `updated_by` los ponen los triggers: no necesitan permiso de columna.
- **Una columna nueva de `campanas` que la app edite lleva su `grant update (columna) … to authenticated`**; una que
  `cargaDespachos` lea, su `grant select (columna)`. Sin eso el guardado da 42501.
- Los E2E borran sus campañas como admin (`borrarCampana` de `sesiones.mjs`, por defecto `admin`).
- Las pruebas de la CI contra la API (`scripts/supabase-acceso-api.mjs`) piden `despachos` con columnas que la base da
  (`SELECT_DE`): con `select=*` la cuenta sin membresía recibiría 42501 en vez de 0 filas. `permisos-base.test.js` lo
  amarra.

## Otras reglas de la base

- Sin `select *` hacia afuera; las RPC devuelven columnas explícitas.
- Nada de security definer salvo que haga falta; si hace falta, en `private` o con chequeo de `auth.uid()` y
  `search_path` vacío.
- Lo que una ficha cuenta (`historial`) lo anota un trigger con `private.anotar`, nunca el cliente
  ([historial-avisos-mi-dia.md](historial-avisos-mi-dia.md)).
- Códigos de error propios (`VRnnn`): VR001 (tiene que quedar al menos un admin), VR002 y VR003 (quitar), VR004
  (responsable), VR010 (tope de lote), VR011 (no está en la campaña), VR012 (recordatorios), VR013 (favoritos), VR014
  (aprobación), VR015 (Deshacer de piezas quitadas: `no_es_tuya`, `vencida`, `no_existe` y, desde S111,
  `sin_creador`; S103, en [campanas.md](campanas.md)), VR016 (tope de contactos leídos por hora fuera de las
  campañas de quien lee, S119: "Por seguridad, los contactos de creadores fuera de tus campañas quedaron en
  pausa…"). Cada uno se explica en su área.
