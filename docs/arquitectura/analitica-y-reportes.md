# Analítica, reportes y Más

Estadística, Reportes y sus descargas (.pptx y .xlsx), Eficiencia, las fórmulas editables y el menú Más (Ajustes,
glosario, Auditoría, Despacho, exportar e importar datos). Todas cargan aparte (ver "Vistas que cargan aparte" en
[capas-y-arranque.md](capas-y-arranque.md)). El Reporte final (S57) y el panel por cliente (S58) están contados en
`docs/historia/historia-por-slice.md`.

## Estadística (`vistas/estadistica.js` y `vistas/estadistica/`)

- `estadistica.js` es la entrada (`montarEstadistica`) y reexporta lo de antes. Las partes, en `vistas/estadistica/`:
  - `variables.js`: `VARS`, `universo` con caché, `invalidarUniversos`, `Z`.
  - `pantalla.js`: los controles de cada pregunta (`EST_MODO`, `aplicarModo`; cambia con `ponerModo`) y `pintarEst`.
  - `panel.js`: el panel "?" (`NFO`, `abrirNfo`, `teoriaHTML`, `zDe`) con lo que dejó `pintarEst` en `EST_ST`
    (`guardarEstado`). `EST_MODO` y `EST_ST` los leen y asignan los E2E por el puente: no se renombran.
- La pestaña Rendimiento pinta `rendimientoHTML` de `home.js`.
- Lo puro, en `calculo/estadistica.js` ([creadores-y-scouting.md](creadores-y-scouting.md)); de esta pantalla,
  `calceDelModelo` (el modelo contra el dato real), `tarifaSugerida` (el tarifario) y `concentracion`.

## Reportes y descargas

- `vistas/reportes.js`: los reportes, entre ellos el "Reporte de campaña" (las piezas salen de `piezasDelReporte`).
- `calculo/exportar-reporte.js` (S39): `filasSheet`, `columnasSheet`, `laminas`, `celda`, `nombreArchivo`: un reporte
  leído como datos, vuelto filas de .xlsx y láminas de .pptx. Una tabla de 8 columnas o más va de a
  `FILAS_POR_LAMINA_ANCHA` (9) filas por lámina, y `anchos`/`vinculos` opcionales pasan a la lámina.
- `ui/exportar-google.js` (S39): `leerDoc`, `exportarSheets`, `exportarSlides`, `dibujarLaminas`, `botonesGoogle`: los
  reportes a Google Slides y Sheets como descarga de .pptx y .xlsx; carga con Reportes.
  - `pptxDe` escribe el .pptx y lo vuelve a comprimir con jszip: pptxgenjs 4.0.1 lo deja sin comprimir y su `write()`
    ignora `compression` si se le da `outputType`.
  - Las cifras toman el alto que hay, una tabla con `anchos` los usa y una columna marcada en `vinculos` va como «Ver
    publicación» con su link.
  - El Doc puede traer `archivo`, el nombre del archivo si no es el título.
- `ui/pptx-libs.js`: pptxgenjs y jszip juntas, en el archivo de pptxgenjs. jszip es CommonJS e, importada desde
  `exportar-google.js`, dejaría el runtime de Rolldown ahí y `main` lo importaría al entrar.
- `ui/descargar.js` (S46): `descargar`, el `<a download>` a un `blob:`; lo usan Reportes y Creadores. Regla de
  descargas: [reglas-del-codigo.md](reglas-del-codigo.md).
- `vistas/reporte-final.js`, `calculo/reporte-final.js`, `ui/reporte-final.js`: el reporte final de una campaña (S57).
  `vistas/clientes.js`, `calculo/clientes.js`: el panel por cliente (S58).

## Eficiencia (S33, solo admin)

- `vistas/eficiencia.js`: la pestaña Eficiencia, `pintarEficiencia`, con el panel de errores de la app.
- `calculo/eficiencia.js`: `semanasDe`, `usoPorPersona`, `resumirCargas`, `fmtDuracion`, `METRICAS`.
- `datos/eficiencia.js`: `leerActividadEquipo`, `leerCampanasCreadas`, `leerPropuestasCreadas`, `leerImportaciones` (la
  bitácora del importador, [importador.md](importador.md)).
- `calculo/actividad.js` (S20): `resumirActividad`, `rangoPeriodo`, `PERIODOS` (Auditoría). `rangoPeriodo` cuenta "hoy",
  7, 30 y 90 días desde la medianoche de Chile, no la del aparato (BUG-12, S116).

## Fórmulas editables

- `vistas/formulas.js` (S46): las fórmulas editables, `FORM_DEF`, `FORM`, `formCalc`; viene al entrar porque Crear
  campaña las usa. Ajustes las edita.
- `calculo/formulas.js`: `FORMULAS`, `evaluar`. `evaluar` vive en `supabase/functions/_compartido/formulas.js` y se
  reexporta.

## Más (`vistas/mas.js` y `vistas/mas/`)

- Configuración (Ajustes y fórmulas: `pintarCfg`, `pintarRefTramo`, la sección de captura `#cfgCaptura`), glosario,
  Auditoría, Despacho y exportar datos.
- `mas.js` es el archivo de entrada (lo pide `cargadores.js` al abrir Ajustes, Despacho o Auditoría): los exports de
  siempre y `montarMas`. Cada parte, en `vistas/mas/`:
  - `configuracion.js`: Ajustes (`pintarCfg`): los valores de `CFG`, "Cómo se declara la publicidad", "Alcance por pieza
    según tamaño" (`pintarRefTramo`) y las fórmulas; guardar (`cfgAplicar`, `cfgGuardarYa`) y el aviso por campo.
  - `despacho.js`: Despacho (`pintarDesp`, `despTabla`) y `bar`, la barra con cifra que usa también Auditoría.
  - `auditoria.js`: Auditoría (`pintarAudit`): quién hace qué, de dónde vienen los datos, la salud de la base y el uso
    por persona y período; `montarAuditoria` engancha el "Quitar" de "Quién hace qué".
  - `glosario.js`: el glosario de métricas (`gloPintar`).
  - `migracion.js`: Exportar de este navegador e Importar un archivo (`abrirExportar`, `abrirImportar`, `expPaquete`…).
- Los tres días de Mi día se ajustan aquí ([historial-avisos-mi-dia.md](historial-avisos-mi-dia.md)).
- Despacho lee `M.despachos` (solo admin): [datos-y-carga.md](datos-y-carga.md).
- **Exportar e Importar mis datos:** `calculo/trabajo.js` (S19): leer el archivo de "Exportar mis datos", la regla
  `radar_er_v2` y el plan de "Importar mis datos" sin duplicados.
