// Fuente única de las cabeceras de seguridad del Radar.
//
// De este archivo salen tres cosas, y por eso no se escriben a mano en ningún otro lado:
//   1. `vercel.json`, que es lo que Vercel aplica de verdad (npm run seguridad:generar);
//   2. el servidor de pruebas (pruebas/servidor-cabeceras.mjs), que reproduce las mismas
//      cabeceras en local;
//   3. el test E2E (pruebas/cabeceras.spec.mjs), que recorre las 8 vistas y exige 0
//      violaciones de la CSP que se está aplicando.
// Si cambias algo acá, corre `npm run seguridad:generar`; si no, el test lo marca.

// Referencia del proyecto de Supabase (la parte <ref> de https://<ref>.supabase.co).
// Es pública -- va en el bundle del navegador igual que la publishable key -- así que puede
// vivir en el repo. Mientras sea null, la CSP no abre ningún origen de Supabase: hoy el
// Radar no habla con nadie. La define S16; al llenarla, corre `npm run seguridad:generar`.
export const SUPABASE_REF = null;

const supabaseHttps = SUPABASE_REF ? [`https://${SUPABASE_REF}.supabase.co`] : [];
const supabaseWss = SUPABASE_REF ? [`wss://${SUPABASE_REF}.supabase.co`] : [];

// El script-src al que apunta el slice S22: nada de código en línea, nada de eval.
export const GUION_ESTRICTO = ["'self'"];

// El script-src que el Radar necesita HOY. Las dos excepciones tienen dueño:
//   'unsafe-inline': todo el JS es un <script> en línea y quedan 4 onclick= en el HTML.
//                    Lo resuelven S12 (bundle en dist/) y S14 (quitar los onclick).
//   'unsafe-eval':   formEval() arma las fórmulas editables con new Function(). Lo resuelve
//                    S13, que saca el cálculo a calculo/ con un evaluador propio.
// Cuando esas dos deudas estén pagadas, esta constante pasa a ser GUION_ESTRICTO y la
// política estricta deja de ir en modo "solo informar" para pasar a aplicarse.
export const GUION_ACTUAL = ["'self'", "'unsafe-inline'", "'unsafe-eval'"];

export const estrictaYaEsLaActual = () =>
  GUION_ACTUAL.join(' ') === GUION_ESTRICTO.join(' ');

// Arma la CSP con el script-src que se le pase; el resto de las directivas no cambia,
// porque ya se cumplen hoy tal como están.
export const csp = (guion) => Object.entries({
  'default-src': ["'self'"],
  'script-src': guion,
  'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  'font-src': ['https://fonts.gstatic.com'],
  // data: son las fotos que el equipo sube (se guardan como data URL) y las poses de Kal.AI;
  // blob: es el archivo que arma "Exportar mis datos".
  'img-src': ["'self'", 'data:', 'blob:', ...supabaseHttps],
  'connect-src': ["'self'", ...supabaseHttps, ...supabaseWss],
  'frame-ancestors': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'object-src': ["'none'"],
}).map(([directiva, valores]) => `${directiva} ${valores.join(' ')}`).join('; ');

// Las cabeceras que se aplican a todas las rutas, en el orden en que quedan en vercel.json.
export const cabeceras = () => {
  const lista = [
    // La CSP que se aplica de verdad. Hoy es la de GUION_ACTUAL: aun con las dos excepciones
    // de script-src, ya bloquea lo que más importa con datos personales dentro -- mandar
    // datos a un tercero (connect-src), cargar scripts de otro dominio y que alguien
    // enmarque el Radar.
    { key: 'Content-Security-Policy', value: csp(GUION_ACTUAL) },
    // La CSP a la que vamos, en modo "solo informar": no rompe nada y deja ver en los tests
    // y en la consola qué falta para poder aplicarla. Desaparece sola cuando las dos
    // políticas se igualan.
    ...(estrictaYaEsLaActual()
      ? []
      : [{ key: 'Content-Security-Policy-Report-Only', value: csp(GUION_ESTRICTO) }]),
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // Redundante con frame-ancestors, pero gratis y lo entienden navegadores más viejos.
    { key: 'X-Frame-Options', value: 'DENY' },
    {
      key: 'Permissions-Policy',
      value: [
        'accelerometer', 'camera', 'display-capture', 'geolocation', 'gyroscope',
        'magnetometer', 'microphone', 'midi', 'payment', 'usb',
      ].map((f) => `${f}=()`).join(', '),
    },
    // El Radar es interno: no tiene nada que hacer en un buscador, ni siquiera con login.
    { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
  ];
  return lista;
};

// La ruta a la que se le aplican: todas.
export const RUTA_TODAS = '/(.*)';
