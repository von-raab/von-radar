// S46: las vistas que se cargan recién al abrirlas, cada una en su propio archivo del build (import()). Lo usa
// vistas/perezosas.js. En el build de test (vite build --mode test) vite.config.js cambia este archivo por
// cargadores-test.js, que las importa de forma estática: así quedan en el mismo archivo que main.js y el puente de
// pruebas (el eval del final de main.js) sigue viendo sus nombres. Una vista nueva va en los dos archivos.
export const CARGADORES = {
  kalai: () => import('./kalai.js'),             // Kal.AI (sus poses, ui/kal/*.webp, se piden al abrirlo)
  est: () => import('./estadistica.js'),         // Estadística (y ui/graficos.js)
  aud: () => import('./audiencia.js'),           // Audiencia
  rep: () => import('./reportes.js'),            // Reportes (y ui/exportar-google.js; pptxgenjs y write-excel-file, al exportar)
  mas: () => import('./mas.js'),                 // Ajustes, Despacho, Auditoría, glosario, exportar e importar
  efic: () => import('./eficiencia.js'),         // Eficiencia (solo admin, solo en B)
  equipo: () => import('./equipo.js'),           // S81: las responsabilidades de cada persona (solo admin, solo en B)
  midia: () => import('./midia.js'),             // S88: Mi día, lo que le toca a cada persona (todos, solo en B)
  clientes: () => import('./clientes.js'),       // S58: el panel por cliente o marca (solo en B)
  repfinal: () => import('./reporte-final.js'),  // S57: el reporte final de una campaña (solo en B)
};
