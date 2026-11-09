# S74 — Documentación de entrega

**Rama:** `s74-documentacion-de-entrega` · **Requiere:** S60 S61 S62 S63 S64 S65 S66 S67 S68 S69 S70 S71 S72

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S74`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v4-entrega.md`, `docs/operacion.md`, `docs/despliegue.md`, `docs/supabase.md` y este
> archivo. Skill `engineering:documentation`. Escribe para **personas de la agencia que no programan**, en español,
> con pasos numerados y capturas descritas en texto (sin imágenes). Lee el código para no inventar: cada botón que
> nombres tiene que existir en B. Sin datos personales, claves ni URLs con tokens.

## Qué hacer (U9, U10, U12, U17; P6 P7 P11 P12 P15 P16; H-seg 14, 17)
1. **`README.md`** (una pantalla): qué es el Radar, dónde está (producción), los tres documentos de abajo, y "si
   algo falla, empieza por el runbook §3".
2. **`docs/manual-del-radar.md`**, 12 capítulos: 1 qué es y cómo entrar (usuario, clave, celular); 2 olvidé mi clave
   (un admin la cambia; cambiar la propia); 3 la pantalla: menú, buscador Ctrl+K, atajos, el "?"; 4 buscar y comparar
   creadores; 5 agregar o corregir un creador; 6 propuesta de scouting y compartirla con el cliente (qué ve el
   cliente, cuánto dura el enlace, cómo revocarlo); 7 crear una campaña: brief, qué sí/qué no, invitados, formulario
   para creadores; 8 seguir la campaña: estados, publicaciones, cifras, editar y archivar; 9 reporte final y panel de
   Clientes; 10 enlaces públicos; 11 qué se guarda, quién lo ve, deshacer, "cambios de otra persona"; 12 para
   admins: Usuarios, Ajustes y fórmulas, Auditoría, Eficiencia, migración desde la versión sin login.
3. **`docs/runbook.md`**, 12 secciones: 1 cuentas y dueños (tabla: servicio, titular, suplente, qué paga, dónde llegan
   las alertas; con los campos en blanco para que el usuario los llene, y los pasos de transferencia de GitHub, Vercel
   y Supabase); 2 crear, cambiar o dar de baja un usuario (desde el Radar y desde Supabase); 3 "nadie puede entrar":
   diagnóstico en 5 minutos (Supabase pausado, Vercel caído, variable borrada, sin admin); 4 Supabase pausado: cómo
   reactivarlo y cómo evitarlo (Pro); 5 cargar datos nuevos (el importador paso a paso por terminal, con Node 24 y un
   `.env` nuevo; y S73 si existe); 6 respaldos: dónde están, cómo bajarlos, restaurar con `scripts/restaurar-respaldo.sh`
   y un simulacro trimestral; 7 la vigía y los issues automáticos; 8 revocar enlaces y "el cliente dice que el link no
   abre"; 9 desplegar, volver atrás (Instant Rollback de Vercel) y el merge automático; 10 cambiar el dominio;
   11 costos mensuales y límites del plan gratis (qué pasa al superarlos); 12 soporte y cómo escalar. Más dos anexos:
   **"Día 1 de la entrega"** (los 10 pasos del PRD §4.1 como checklist) y **"Qué rotar cuando alguien se va"** (secret
   key, clave de la base y `SUPABASE_DB_URL`, `RESPALDO_CLAVE`, `VIGIA_CLAVE`, tokens de CLI/MCP, su usuario admin).
4. **`docs/operacion.md`**: valores esperados del panel de Auth (P15: clave mínima 6 sin requisitos, registro cerrado,
   JWT 1 h, Redirect URLs sin comodín, CAPTCHA si se activó), "si producción se rompe" (P16), dónde mirar los logs y
   cuánto duran (P11), Realtime "Private channels only" (H-seg 17), mínimo de colaboradores y 2FA (H-seg 14).
5. Marca en `docs/despliegue.md` el estado real de cada "pendiente" (pregunta al usuario lo que no puedas verificar y
   déjalo como "[confirmar]").

## Criterios de aceptación
- [ ] Los tres documentos nuevos existen y los enlaza el README; `scripts/chequeo-datos.js` en verde (sin correos ni
  RUT); cada botón o pantalla que nombran existe en el código (deja en "Notas de ejecución" cómo lo verificaste).
- [ ] La evidencia de HECHO es que existen `docs/manual-del-radar.md` y `docs/runbook.md` en `main`. CI en verde.
  `CLAUDE.md` apunta a los tres documentos.
