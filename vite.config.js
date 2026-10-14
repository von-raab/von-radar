import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// npm run build       → dist/index.html, un solo archivo: lo que se publica (Vercel y el artifact).
// npm run build:test  → dist-test/index.html, igual pero con el puente de pruebas (ver main.js).

// vite-plugin-singlefile deja el script en el <head>. Se mueve al final del <body>, donde estaba
// antes: es un módulo y corre igual al terminar de leer la página, pero así el navegador puede
// pintar la intro y el loader mientras todavía baja el resto del archivo (~4,8 MB).
const scriptAlFinal = () => ({
  name: 'radar:script-al-final',
  enforce: 'post',
  generateBundle(_, bundle) {
    const html = bundle['index.html'];
    const src = String(html.source);
    const ini = src.indexOf('<script type="module"');
    // singlefile escapa todo "</script>" dentro del código, así que el primero es el cierre.
    const fin = ini === -1 ? -1 : src.indexOf('</script>', ini);
    const cierre = src.lastIndexOf('</body>');
    if (ini === -1 || fin === -1 || cierre < fin) this.error('no encontré el script del Radar en index.html');
    const script = src.slice(ini, fin + '</script>'.length);
    const antes = src.slice(0, ini).replace(/[ \t]+$/, '');
    html.source = antes + src.slice(fin + '</script>'.length, cierre) + script + '\n' + src.slice(cierre);
  },
});

export default defineConfig(({ mode }) => ({
  plugins: [viteSingleFile(), scriptAlFinal()],
  // src/datos/datos.json (~3 MB) entra entero como JSON.parse("…"), igual que antes salía del
  // <script id="datos">: sin esto Vite lo convierte en ~180.000 líneas de objetos literales.
  json: { stringify: true, namedExports: false },
  build: {
    outDir: mode === 'test' ? 'dist-test' : 'dist',
    // Sin minificar, tampoco en producción: los E2E corren contra el build de test, así que el
    // de producción no debe pasar por una transformación que ellos no ven. Además el puente de
    // pruebas es un eval directo y necesita los nombres de siempre (P, tramoDe…).
    minify: false,
    // Todo va en un solo archivo, no hay módulos que precargar.
    modulePreload: { polyfill: false },
    rollupOptions: {
      // Vite 8 convierte los const/let de primer nivel en var. Se dejan como están: un const
      // usado antes de tiempo tiene que seguir fallando con ReferenceError, como antes.
      output: { topLevelVar: false },
    },
  },
  // Vitest: los tests unitarios de src/ y los del importador (S17). Los E2E de pruebas/ son de Playwright.
  test: { include: ['src/**/*.test.js', 'importador/**/*.test.js'] },
}));
