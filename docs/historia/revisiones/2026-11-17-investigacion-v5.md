# Investigación para la fase v5 (2026-11-17), resumen para los agentes

No versionado. Dos investigaciones en internet:
- **A:** plataformas tipo Lefty, con reseñas de G2 y Capterra.
- **B:** herramientas de trabajo diario como Linear, Notion, HubSpot, Asana, Superhuman, Slack y Figma, más estudios de NN/g.

## Lo que más ahorra tiempo (A y B coinciden)
1. **Selección múltiple y acciones en lote.**
   - Linear: X marca, Shift+flechas selecciona un rango, ⌘A elige toda la vista filtrada y aparece una barra abajo (https://linear.app/docs/select-issues).
   - NN/g, Bulk Actions (2025): botón de seleccionar todo, barra contextual que aparece solo al seleccionar, y feedback con Deshacer.
   - Modash: guardar en lote y "ocultar los ya guardados" (https://help.modash.io/en/articles/10484801-how-to-bulk-save-creators-to-lists).
   - Lefty: etiquetas en lote y campos propios.
2. **Historial por ficha.**
   - HubSpot: línea de tiempo por registro, filtrable, con tarea de seguimiento creada desde ahí (https://knowledge.hubspot.com/records/filter-activities-on-a-record-timeline).
   - Airtable: historial de revisiones mezclado con comentarios.
   - monday: Activity Log por ítem.
   - Recomendación: agrupar ediciones seguidas y ocultar por defecto los cambios del sistema.
3. **"Mi trabajo / Hoy".**
   - Asana My Tasks: Recién asignadas / Hoy / Próximas / Luego; las tareas suben solas según su fecha.
   - ClickUp My Work: Hoy / Vencidas / Próximas / Sin fecha / Recordatorios.
   - Aspire: "Asignados a mí".
4. **Recordatorios.**
   - Linear: H o "remind" en ⌘K; el recordatorio llega a la bandeja sin ocultar la ficha.
   - Notion: @remind.
   - Mostrar cuántas cosas hay pospuestas, para que nada quede escondido para siempre.
5. **"Siempre un próximo paso".** En Pipedrive, rojo es vencido, verde hoy y amarillo sin actividad; al cerrar una actividad propone la siguiente (se puede omitir).
6. **Avisos.**
   - Bandeja mínima dentro de la app, sin correo, solo con menciones, asignaciones, recordatorios y respuestas externas (cliente o creador).
   - Slack: "de qué me entero" separado de "cómo me llega".
   - Linear: te suscribe solo si creaste, te asignaron o te mencionaron.
   - Asana: no te avisa de tus propias acciones.
   - Evidencia del costo de las interrupciones: Mark et al. CHI 2008; Iqbal y Horvitz CSCW 2010.
7. **Atajos visibles.**
   - Grossman et al., CHI 2007: recordarle el atajo a la persona duplica con creces su uso.
   - NN/g Accelerators: atajos solo para lo frecuente, en tooltip y menú, y ⌘K muestra el atajo de cada comando; `?` con la hoja de atajos; no secuestrar los atajos nativos dentro de campos de texto.
8. **Favoritos y recientes** (Linear): una estrella que deja arriba en la barra y primero en ⌘K.
9. **Tablero kanban por campaña.** Heepsy: columnas editables, arrastrar y mover en lote; la tarjeta lleva tarifa, fecha y responsable (https://intercom.help/heepsy/en/articles/15273820-how-does-the-board-view-work).
10. **Cruce al importar.** Marcar como publicada la pieza cuando aparece su post, avisar si una pieza venció sin post o si falta #ad o la mención (como las alertas de Modash), y mostrar de qué fecha son los datos.
11. **Formulario del creador más completo.**
    - Aceptar "no publico sin aprobación" (queja de Aspire), talla o variante, dirección validada (en Aspire los pedidos fallan sin validar).
    - En HypeAuditor la respuesta cambia el estado sola.
12. **Aprobación de contenido.**
    - Estados Pendiente → Por revisar → Cambios pedidos (comentario obligatorio) → Aprobado → Publicado.
    - Enlace para que el cliente revise sin crear cuenta (Later).
    - Comentarios internos separados de los que ve el creador.
    - Aprobación automática a los N días hábiles (Aspire).

## Quejas que NO hay que copiar (reseñas de G2 y Capterra)
1. Lentitud y fallos: GRIN, Traackr, Aspire.
2. Interfaz sobrecargada y demasiados clics: CreatorIQ, Upfluence, HypeAuditor.
3. Datos viejos sin explicación: Traackr, Klear, Influencity.
4. Correo o CRM a medias, que obliga a volver a Gmail: Upfluence, Modash.
5. Reportes rígidos: Klear, HypeAuditor, GRIN.

## No recomendado
- Bandeja de correo integrada.
- Similares (lookalikes), porque requieren datos pagados.
- Pagos a creadores.

## Confirmaciones vs Deshacer
NN/g (2018): confirmar solo lo grave o lo que sale de la app; lo demás se resuelve con Deshacer. Los botones nombran el resultado.
