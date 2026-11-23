# Arquitectura del Radar

Cómo está armado el Radar **hoy**, por área. Para un desarrollador nuevo y para agentes de IA: secciones cortas, con los
nombres exactos de archivos, funciones, tablas y RPC.

- `CLAUDE.md` es el mapa corto y las reglas de siempre; esta carpeta es el detalle.
- Cómo se llegó a cada cosa (slices, fechas, lo que había antes): `docs/historia-por-slice.md`.
- Qué está en producción y qué falta subir: `docs/ESTADO.md`.

## Glosario

Las palabras de la casa que aparecen en el código, los commits y los docs:

- **B** (y **A**): B es el diseño del Radar, el único que queda; A, el "Diseño clásico", se retiró el 2026-11-19. Donde
  un doc dice "en B", es "en la app".
- **S##** (S46, S83…): un *slice*, un trozo de trabajo con su doc en `docs/slices/` y su PR o su push. Los planes que
  los agrupan son los PRD (`docs/PRD-*.md`): la v4 (S60–S82), las mejoras de la auditoría y la v5 (S83–S102).
- **`main`, `mejoras`, `v5`**: `main` es producción; `mejoras` y `v5` esperan su salida, en el orden de
  `docs/ESTADO.md`.
- **VRnnn** (VR001…VR014): los códigos de error propios de la base; la lista está en
  [permisos-y-roles.md](permisos-y-roles.md), al final.
- **Kal.AI**: el asistente del Radar (botón arriba a la derecha) con el tutorial y las preguntas
  ([estilos-y-ui.md](estilos-y-ui.md#kalai)).
- **El puente** (de pruebas): `window.__radar`, un `eval` que solo existe en el build de test para que los E2E lean el
  estado del módulo ([pruebas.md](pruebas.md#el-puente-de-pruebas)).
- **La imitación**: `supabase/tests/imitacion.sql`, lo mínimo de Supabase (roles, `auth.uid()`…) para probar la base con
  un Postgres local, sin Docker (`scripts/base-local.sh`).
- **Equipo** y **aparato**: `equipo` es el rol que no es admin; el computador o celular de alguien es un "aparato".
- **Contraseña** y **clave**: en pantalla siempre "contraseña"; en el código y los nombres de archivo quedó `clave`
  (`crear-clave.html`, `CLAVE_MINIMA`, `vistas/mi-clave.js`).

## Las capas en una mirada

```text
index.html ─► src/arranque.js ─► (login, código, carga) ─► src/main.js ─► src/vistas/*  (montar…, pintar…)
                     │                                          │                │
                     ▼                                          ▼                ▼
               src/datos/*  ◄──────────────────────────  src/estado.js     src/ui/*  (helpers, guardado, avisos)
            (única capa con                               (D, P, T, CFG…)        │
             supabase-js)                                                        ▼
                     │                                                    src/calculo/*  (lógica pura, sin DOM)
                     ▼
        Supabase: Postgres (RLS, RPC, triggers), Auth, Storage, Realtime, Edge Functions

publico.html ─► src/publico/*  ─► rpcPublica (fetch, sin supabase-js) ─► RPC públicas security definer
crear-clave.html ─► src/crear-clave/main.js ─► cliente-auth-publico.js
importador/ (Node, fuera del navegador, clave secreta) ─► Supabase
```

- `src/calculo/` no importa nada de las otras capas; todas pueden importarlo.
- `src/datos/` es lo único que habla con Supabase. `src/vistas/` pinta y engancha; `src/ui/` comparte helpers.
- La base decide quién ve qué (RLS); la pantalla solo esconde lo que un rol no usa.

## Por dónde empezar

1. [capas-y-arranque.md](capas-y-arranque.md): las entradas, el arranque, el estado y el mapa de módulos.
2. [reglas-del-codigo.md](reglas-del-codigo.md): las reglas antes de tocar nada.
3. [pruebas.md](pruebas.md): cómo probar sin Docker y cómo se escriben los E2E.
4. El archivo del área que vas a tocar.

## Los archivos

- [capas-y-arranque.md](capas-y-arranque.md): entradas de Vite, arranque, `main.js`, `estado.js`, mapas de `vistas/` y
  `calculo/`, vistas que cargan aparte, `vite.config.js`, `vercel.json`, ESLint.
- [reglas-del-codigo.md](reglas-del-codigo.md): estilo, helpers, `store`, guardar en Supabase, `calculo/` puro, puente,
  clics, CSP, descargas.
- [acceso-y-sesion.md](acceso-y-sesion.md): login, código (2FA), mantener la sesión, inactividad, salir, CAPTCHA, crear
  la contraseña.
- [datos-y-carga.md](datos-y-carga.md): `datos/cliente.js` y sus topes, carga paginada, contactos a pedido, copia local,
  configuración, actividad, errores, fotos.
- [vivo-y-guardado.md](vivo-y-guardado.md): `datos/trabajo.js`, el indicador de guardado, avisos breves y Deshacer,
  cambios en vivo.
- [permisos-y-roles.md](permisos-y-roles.md): vistas por rol, responsables, firmas, permisos mínimos, la carpeta
  `supabase/`, códigos de error.
- [creadores-y-scouting.md](creadores-y-scouting.md): personas, ER, Creadores, ficha, editor, Audiencia, Scouting,
  selección múltiple y lote.
- [campanas.md](campanas.md): Home, alertas, Crear campaña y proyección, la vista de campaña, lote, tablero, piezas
  comprometidas, aprobación.
- [publicaciones-y-cruce.md](publicaciones-y-cruce.md): piezas, Publicaciones, importar cifras, fuentes, el cruce con el
  export.
- [analitica-y-reportes.md](analitica-y-reportes.md): Estadística, Reportes y descargas, Eficiencia, fórmulas, Más.
- [historial-avisos-mi-dia.md](historial-avisos-mi-dia.md): Historial y notas, Mi día, recordatorios, favoritos y
  recientes, la bandeja de avisos.
- [paginas-publicas-y-formulario.md](paginas-publicas-y-formulario.md): `/p/…`, enlaces públicos, lista para el cliente,
  formulario del creador, reporte y revisión.
- [importador.md](importador.md): el importador: comandos, reglas, id estable, seguidores, cruce y bitácora.
- [captura-apify.md](captura-apify.md): la captura con Apify (apagada): base, función, historias, perfiles, Ajustes.
- [estilos-y-ui.md](estilos-y-ui.md): CSS y fuentes, helpers de `ui/`, atajos de teclado, Kal.AI.
- [pruebas.md](pruebas.md): Vitest, pgTAP sin Docker, E2E y sus helpers, el puente de pruebas, la CSP.
- [ci-y-operacion.md](ci-y-operacion.md): workflows, merge automático, respaldo, vigía, detector de claves, scripts de
  producción.

## Cómo mantener esta carpeta

- Solo el presente. Lo que cambió y por qué va a "Notas de ejecución" del slice y, si es de antes, a
  `docs/historia-por-slice.md`.
- Un archivo por área; si un área crece mucho, se parte en dos y se agrega aquí.
- Líneas de máximo ~120 caracteres; listas antes que tablas con celdas largas.
- Un enlace a esta carpeta apunta al archivo del área (por ejemplo `docs/arquitectura/importador.md`), nunca al viejo
  archivo único de arquitectura, que ya no existe (`scripts/docs-enlaces.test.js` lo revisa).
