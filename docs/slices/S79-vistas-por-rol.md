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
