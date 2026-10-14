# PRD fase 2 — Radar sólido, seguro y con backend (Supabase)

**Estado:** listo para ejecutar las olas A y B · la ola C espera las respuestas de la §9 · **Fecha:** 2026-10-14
**Base:** `main` en `2f5a1b9` (fase 1 cerrada: S0–S8 mergeados, 110 tests en verde)

## 0. Estado al 2026-10-14: el Radar ya está en Vercel

- El repo está conectado a Vercel (equipo `vonraab`): cada push a `main` despliega a producción y cada PR genera un
  preview.
- **Incidente:** el 2026-10-14 a las 13:09 UTC, `https://von-radar.vercel.app` quedó **público** con el `index.html`
  completo, es decir, con los datos personales embebidos. Los previews sí quedaron protegidos por Vercel.
- **Regla desde ya:** producción no puede ser pública mientras no exista el login (S18) y los datos personales sigan
  en el bundle. Mientras tanto se usa la protección de despliegue de Vercel para **todos** los despliegues, o se
  retira el dominio de producción.
- Consecuencias en el plan:
  - **S22a** (nuevo, ola A): cabeceras básicas, `noindex` y la checklist de protección. Se hace ya.
  - **S12** configura el build de Vite en Vercel, para que los despliegues no se rompan al pasar a `src/`.
  - **S22** queda para la CSP estricta y la apertura de producción con login.
  - **S23** borra también los despliegues viejos de Vercel que contienen datos.
  - La pregunta 4 de la §9 (hosting) queda respondida: Vercel.

## 1. Problema

El Radar ya entrega números correctos (fase 1), pero sigue siendo un prototipo de un solo archivo con cinco problemas
estructurales:

1. **Lentitud fingida.** Al abrir hay ~5,2 s de espera artificial: la intro de 4,3 s y el loader de arranque. Armar o
   crear una campaña suma ~3,5 s más. La función `cargar()` solo hace pasar mensajes con temporizadores; los datos ya
   están en memoria. Los buscadores recalculan 6.504 personas en cada tecla.
2. **El trabajo del equipo no se comparte y se puede perder.** Lo que el equipo produce vive en 17 claves de
   `localStorage`, en el navegador de cada persona: ediciones, altas manuales, campañas, propuestas de scouting,
   configuración, uso. Si alguien cambia de computador o limpia el navegador, lo pierde, y nadie más lo ve.
3. **Datos personales sin control de acceso.** RUT, teléfono, dirección y email viajan dentro del HTML. Cualquiera que
   abra el archivo los tiene.
4. **Código difícil de mantener.** Son 7.264 líneas en un archivo: ~250 KB de JS dentro de un IIFE, código duplicado,
   código muerto y 117 `innerHTML` armados a mano. No tiene lint ni CI.
5. **Actualizar datos exige volver a publicar** un HTML de 4,3 MB con el JSON incrustado.

## 2. Objetivos

| # | Objetivo | Cómo se mide |
|---|---|---|
| G1 | El Radar abre y responde al instante | Home usable en < 1,5 s; ninguna espera artificial; buscador sin recálculo por tecla |
| G2 | El trabajo del equipo se guarda en el servidor y se comparte | 0 datos de trabajo en `localStorage` (solo preferencias del dispositivo); "seguir donde quedé" por usuario |
| G3 | Los datos personales solo se ven con login y rol | RLS probada por rol; 0 datos personales en el bundle, el repo y los tests |
| G4 | Código ordenado y protegido contra regresiones | Módulos por dominio; lint + unit + E2E en CI obligatorios para mergear |
| G5 | Los datos se actualizan sin republicar | Importador idempotente desde los exports; la app solo lee de Supabase |

## 3. Fuera de alcance

| Fuera | Por qué |
|---|---|
| Migrar a React, Vue u otro framework | La UI funciona; reescribirla es riesgo sin beneficio para un equipo interno. Se conserva el JS vanilla con template strings |
| Migrar a TypeScript completo | Se usa JSDoc + `checkJs` en `calculo/` y `datos/`: chequeo de tipos sin reescribir |
| Backend propio (Node/Express) | Supabase cubre base de datos, auth, storage y reglas de acceso; un servidor propio sería más superficie a mantener y asegurar |
| Reducir el peso de los datos | Queda en espera por decisión del usuario; con Supabase deja de importar, porque los datos ya no viajan en el HTML |
| Rediseño visual | Solo cambian los estados de carga, que pasan a ser reales |

## 4. Arquitectura objetivo

```
von-radar/
├── index.html                  ← solo el esqueleto y el contenedor de las vistas
├── src/
│   ├── main.js                 ← arranque: sesión, carga de datos, navegación
│   ├── calculo/                ← LÓGICA PURA (sin DOM ni red): fusión de personas, tramos, ER,
│   │                             estadística, scouting, proyección, fórmulas → tests unitarios (Vitest)
│   ├── datos/                  ← ÚNICA capa que habla con Supabase (cliente, consultas, guardado)
│   ├── vistas/                 ← home, creadores, ficha, duelo, scouting, campañas, audiencia,
│   │                             estadística, reportes, más (config, auditoría, despacho, Kal.AI)
│   ├── ui/                     ← helpers compartidos (esc, urlSegura, nf, clp…), carta, gráficos, modales
│   └── estilos/                ← el CSS actual, separado por bloque
├── supabase/
│   ├── migrations/             ← tablas, índices, RLS, storage (CLI de Supabase)
│   ├── tests/                  ← pruebas de RLS por rol (pgTAP)
│   └── seed.sql                ← datos SINTÉTICOS para desarrollo y CI (sin datos personales reales)
├── importador/                 ← carga desde los exports a Supabase (corre local o en CI, nunca en el navegador)
├── pruebas/                    ← E2E con Playwright (los 110 actuales + los nuevos)
└── .github/workflows/ci.yml    ← lint + unit + E2E + pruebas de RLS en cada PR
```

**Reglas de dependencia:** `vistas → ui, calculo, datos`; `datos → calculo`. `calculo` no depende de nada. Nadie fuera
de `datos/` importa supabase-js.

### Decisiones técnicas

| Decisión | Elección | Por qué (y alternativa descartada) |
|---|---|---|
| Build | **Vite** (+ `vite-plugin-singlefile` durante la transición) | Estándar, rápido, salida estática. El single-file permite seguir publicando el artifact hasta tener hosting con login |
| Lenguaje | **JS en módulos ES + JSDoc + `checkJs`** en `calculo/` y `datos/` | Atrapa errores de tipo sin reescribir 7.000 líneas (TS completo, descartado por costo y riesgo) |
| Calidad | **ESLint** (flat config, reglas recomendadas + `no-unused-vars`, `no-undef`) | Detecta el código muerto y las variables sin definir que hoy existen |
| Tests | **Vitest** (unit, `calculo/`) + **Playwright** (E2E, ya existe) + **pgTAP** (RLS) | Cada capa con la herramienta adecuada; unit es 100× más rápido que E2E |
| Backend | **Supabase**: Postgres + Auth + RLS + Storage | Cubre todo lo que falta, sin servidor propio. Ya hay MCP y experiencia en el ecosistema |
| Auth | **Magic link por correo + lista blanca** (tabla `miembros`); registro público desactivado | Sin contraseñas que filtrar. Solo entra quien está en `miembros`. Google Workspace queda como opción |
| Roles | `admin`, `editor`, `lector` en `miembros` (nunca en `user_metadata`) | Los datos personales (contactos, despachos) solo los ven `admin` y `editor` |
| Hosting | **Vercel** (estático, preview por PR, protección de despliegue) | Gratis para este uso, se integra con GitHub. **Prohibido publicar antes de tener login (S18)** |
| Claves | Frontend: solo la **publishable key**. La clave secreta solo en el importador local/CI | La clave secreta salta RLS: nunca va al navegador ni al repo |
| Concurrencia | Columna `version` + `updated_at`; guardar exige la versión leída | Dos personas editando la misma propuesta no se pisan en silencio |

### Modelo de datos (resumen; el detalle lo define S16)

| Tabla | Contenido | Quién lee / escribe |
|---|---|---|
| `miembros` | `user_id`, email, rol | Lee: el propio miembro y los admin; escribe: admin |
| `personas`, `cuentas` | Creadores y sus cuentas por red (seguidores, ER, audiencia en `jsonb`) | Lee: miembros; escribe: importador y editores (vía `ediciones`) |
| `contactos` | RUT, teléfono, dirección, email, tarifa (**datos personales, tabla aparte**) | admin/editor |
| `campanas`, `campana_creadores`, `piezas` | Campañas, participación y resultados | Lee: miembros; escribe: editores |
| `propuestas` | Brief, selección y piezas de scouting; `estado`, `owner`, `version` | Lee: miembros; escribe: editores |
| `ediciones` | Cambios hechos a mano sobre una persona, con autor y fecha (historial) | Lee: miembros; escribe: editores |
| `despachos` | Envíos de producto (**datos personales**) | admin/editor |
| `config_equipo` | `CFG`, fórmulas, noticias | Lee: miembros; escribe: admin |
| `actividad` | Quién hizo qué y cuándo (reemplaza `radar_uso`) | Inserta: el propio usuario; lee: admin |
| Storage `fotos` (privado) | Fotos de influencers | Lee: miembros; sube: editores (INSERT + SELECT + UPDATE) |

**Se quedan en `localStorage`**, porque son del dispositivo y no del trabajo: tema, sonido y modo de la intro.

## 5. Riesgos de integración y cómo se cubren

| Riesgo | Cobertura |
|---|---|
| **Pérdida del trabajo guardado en los navegadores del equipo** al cambiar de dominio (artifact → Vercel); `localStorage` no viaja entre dominios | S11: botón "Exportar mis datos" en el artifact **antes** de migrar. S19: "Importar mis datos" en la app nueva |
| Publicar los datos personales en internet sin login | No hay despliegue público hasta S18. S22: protección de despliegue en previews; checklist de seguridad |
| RLS mal escrita: un miembro ve lo que no debe, o un UPDATE falla en silencio | S16: pruebas pgTAP por rol (lector, editor, admin, anónimo) para cada tabla; advisors de Supabase sin alertas |
| Romper comportamiento al ordenar el código | Ola B: cero cambios de comportamiento; los 110 E2E deben pasar sin tocarlos (salvo el puente de pruebas) |
| Importar duplicados o pisar ediciones del equipo | S17: upsert idempotente por (red, usuario normalizado); las ediciones viven en `ediciones` y se aplican encima, nunca se sobrescriben |
| Fuga de la clave secreta | S16/S17: `.env` en `.gitignore`, `.env.example` sin valores, escaneo de secretos en CI |
| Datos personales en el historial de git | S23: purga del historial (con aprobación explícita, porque requiere force-push) |
| Semántica de números (ER en fracción vs %, CLP) | Base de datos en fracción `numeric`; la UI formatea; tests unitarios en `calculo/` |

## 6. Slices

Cada slice tiene su archivo en `docs/slices/` con un prompt listo para Conductor, la ubicación, el comportamiento
esperado, los criterios de aceptación y el riesgo de conflicto.

| Slice | Tema | Ola | Depende de | Paralelo con |
|---|---|---|---|---|
| [S9](slices/S9-sin-esperas-falsas.md) | Sin esperas falsas + búsqueda fluida | **A** | — | S10, S11 |
| [S10](slices/S10-seguimientos-fase1.md) | Los 6 seguimientos de la fase 1 | **A** | — | S9, S11 |
| [S11](slices/S11-exportar-datos-locales.md) | Exportar mis datos locales (prepara la migración) | **A** | — | S9, S10 |
| [S22a](slices/S22a-vercel-cabeceras-ya.md) | Vercel ya: cabeceras básicas, `noindex` y checklist de protección | **A (urgente)** | — | S9 |
| [S12](slices/S12-vite-lint-ci.md) | Vite + ESLint + Vitest + CI, sin dividir el código aún | **B** | Ola A mergeada | — |
| [S13](slices/S13-nucleo-calculo-ui.md) | Extraer `calculo/` y `ui/` con tests unitarios | **B** | S12 | — |
| [S14](slices/S14-vistas-a.md) | Extraer vistas A: home, creadores, ficha, duelo, alta y editor | **B** | S13 | S15 |
| [S15](slices/S15-vistas-b.md) | Extraer vistas B: scouting, campañas, audiencia, estadística, reportes, más | **B** | S13 | S14 |
| [S16](slices/S16-supabase-esquema-rls.md) | Esquema + RLS + Storage + pruebas de RLS | **C** | §9 respondida | S12–S15 |
| [S17](slices/S17-importador.md) | Importador: datos actuales → Supabase; luego exports de Lefty | **C** | S16 | S18 |
| [S18](slices/S18-login-y-capa-datos.md) | Login + capa `datos/` + quitar el JSON del bundle | **C** | S15, S16 | S17 |
| [S19](slices/S19-trabajo-compartido.md) | Trabajo compartido: ediciones, altas, campañas, propuestas con autosave e "Importar mis datos" | **C** | S18 | S20, S21 |
| [S20](slices/S20-actividad-auditoria.md) | Actividad por usuario + configuración del equipo | **C** | S18 | S19, S21 |
| [S21](slices/S21-fotos-storage.md) | Fotos de influencers en Storage | **C** | S18 | S19, S20 |
| [S22](slices/S22-vercel-seguridad.md) | Despliegue en Vercel + cabeceras de seguridad + protección de `main` | **C** | S18 | S19–S21 |
| [S23](slices/S23-purga-datos-personales.md) | Sacar los datos personales del repo y de su historial | **C** | S17 verificado | — |

**Ejecución en Conductor:** el mismo flujo de la fase 1. Cada slice va en su propio workspace desde `origin/main`
actualizado, con un PR. Antes de mergear: actualizar la rama con `main` y tener la CI en verde. Las olas A y B se
pueden lanzar hoy; la ola C, cuando esté respondida la §9.

## 7. Restricciones globales (aplican a todos los slices)

- **Pruebas:** primero el test que falla, después el arreglo. Un commit por propósito. La CI en verde es obligatoria
  para mergear.
- **Ola B:** cero cambios de comportamiento. Los E2E existentes no se modifican, salvo el puente de pruebas (S12).
- **Datos personales:** nunca en tests, fixtures, logs, commits ni PRs. Los fixtures son **sintéticos** y deterministas.
- **Secretos:** nunca en el repo. `.env.example` con nombres, sin valores. En el frontend, solo la publishable key.
- **Dependencias:** versiones fijadas y lockfile commiteado.
- **Supabase:**
  - antes de implementar, revisar `https://supabase.com/changelog.md` y la documentación vigente (la API cambia);
  - migraciones con la CLI (`supabase migration new`);
  - correr los advisors antes de cerrar;
  - RLS en todas las tablas del esquema `public`;
  - autorización por rol en `miembros`, nunca por `user_metadata`;
  - políticas de UPDATE con `USING` + `WITH CHECK`;
  - vistas con `security_invoker`;
  - nada de `SECURITY DEFINER` en `public`.
- **UI:** en español, mismo tono; se conserva el estilo actual (JS vanilla, template strings). Todo dato que se
  inyecta en HTML pasa por `esc`, y todo `href` por `esc(urlSegura())`.
- **Git:** los commits van como `von-raab <digital@vonraab.com>`, que ya es la configuración global.

## 8. Métricas de éxito

| Métrica | Hoy | Meta |
|---|---|---|
| Tiempo hasta el Home usable | ~5,7 s | < 1,5 s |
| Esperas artificiales | 9 | 0 |
| Datos de trabajo en `localStorage` | 17 claves | 0 (solo preferencias de dispositivo) |
| Datos personales en el bundle, el repo y los tests | sí | 0 |
| Cobertura de RLS | — | 100 % de las tablas, probadas por rol |
| CI obligatoria para mergear a `main` | no | sí |
| Tests unitarios de `calculo/` | 0 | ≥ 1 por función pública |

## 9. Información que falta (bloquea solo la ola C)

| # | Pregunta | Respuesta por defecto si no hay otra |
|---|---|---|
| 1 | ¿Proyecto de Supabase **nuevo y dedicado** al Radar? El MCP conectado apunta a `steftsmfogetiiljbqpq` (¿de otra app?) | Proyecto nuevo `von-radar`, región São Paulo, creado por ti; el MCP y la CLI con un token acotado a ese proyecto |
| 2 | ¿Cómo se entra: magic link por correo o Google Workspace? ¿Quiénes son y con qué rol (quién ve RUT y teléfono)? | Magic link + lista blanca en `miembros`; tú `admin`, el resto `editor` |
| 3 | ¿Dónde está el **"motor"** que hoy genera el JSON desde los exports de Lefty, despachos y la BD de desglose, y cada cuánto se actualiza? | S17 parte cargando el JSON actual; el importador de exports se escribe cuando estén el motor o los archivos de ejemplo |
| 4 | Hosting y dominio | Vercel, con un subdominio tipo `radar.vonraab.com` |
| 5 | ¿Qué pasa con el artifact de claude.ai? | Queda publicado hasta S22 y después se retira (o se deja como demo sin datos personales) |
