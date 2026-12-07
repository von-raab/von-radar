// S115 (CAR-2): main.js y sus trozos (~210 KB con brotli) se pedían recién al terminar la carga de datos. Ahora se
// piden (sin ejecutarse: precarga-radar.js) apenas empieza abrirConSesion, mientras se revisa el acceso y llegan los
// datos; main.js se importa igual que antes, con los datos ya en memoria. Sin DOM: la página es de mentira y la capa
// de datos, mocks.
import { describe, test, expect, vi, beforeAll } from 'vitest';

const h = vi.hoisted(() => {
  let soltar;
  return {
    orden: [],
    filas: new Promise(ok => { soltar = ok; }),
    soltarFilas: () => soltar({ personas: [] }),
  };
});

vi.mock('../datos/cliente.js', () => ({
  configurado: true, mantenerSesion: () => false, elegirMantener: vi.fn(), inicioGuardado: () => null,
  anotarInicio: vi.fn(), olvidarInicio: vi.fn(), anotarSesionVencida: vi.fn(), tomarAvisoVencida: () => null,
}));
vi.mock('../datos/sesion.js', () => ({
  sesionActual: async () => ({ user: { id: 'u-1', email: 'ficticio@example.com' } }), entrar: vi.fn(), alSalir: vi.fn(),
  salir: vi.fn(), mandarPendiente: vi.fn(), miMembresia: async () => ({ rol: 'equipo', email: 'ficticio@example.com' }),
}));
vi.mock('../datos/cargar.js', () => ({
  cargarFilas: () => { h.orden.push('cargarFilas'); return h.filas.then(f => { h.orden.push('filas'); return f; }); },
  conSonda: async x => x,
}));
vi.mock('../datos/adaptador.js', () => ({ adaptar: () => ({ meta: {}, personas: [] }) }));
vi.mock('../datos/memoria.js', () => ({
  fijarDatos: () => h.orden.push('fijarDatos'), prepararSalida: vi.fn(), actualizarDatos: vi.fn(), fijarFilas: vi.fn(),
  filasActuales: vi.fn(), empezarCarga: vi.fn(), terminarCarga: vi.fn(), marcarCargaCompleta: vi.fn(),
}));
vi.mock('../datos/vivo.js', () => ({ dejarDeEscuchar: vi.fn() }));
vi.mock('../datos/cache.js', () => ({ leerCopia: async () => null, guardarCopia: vi.fn(), descartarCopia: vi.fn(), borrarCopia: vi.fn() }));
vi.mock('../datos/errores.js', () => ({ capturarErrores: vi.fn(), activarErrores: vi.fn(), vaciarErrores: vi.fn() }));
vi.mock('../datos/codigo.js', () => ({
  estadoCodigo: async () => ({ actual: 'aal1', siguiente: 'aal1' }), empezarActivacion: vi.fn(), confirmarCodigo: vi.fn(),
}));
vi.mock('../datos/seguridad.js', () => ({ leerSeguridad: async () => ({ exigir: false, horas: 8, dias: 30 }) }));
vi.mock('../sesion/captcha-perezoso.js', () => ({ crearVerificacion: () => ({ preparar: vi.fn(), verificacion: () => ({}) }) }));
vi.mock('../sesion/inactividad.js', () => ({
  vigiaInactividad: () => ({ marcarAhora: vi.fn(), arrancar: () => true }), anotarCierrePorInactividad: vi.fn(),
  tomarAvisoInactividad: () => false,
}));
vi.mock('../sesion/salida.js', () => ({ crearSalida: () => ({ salirYRecargar: vi.fn(), alCerrarse: vi.fn() }) }));
vi.mock('./tema-y-barra.js', () => ({ limpiarDisenoViejo: vi.fn(), aplicarTema: vi.fn(), temaGuardado: () => null }));
vi.mock('./precarga-radar.js', () => ({ precargarRadar: () => h.orden.push('precargarRadar') }));
vi.mock('./main.js', () => { h.orden.push('main.js'); return {}; });

// La página de mentira: cada id es un elemento que acepta lo que arranque.js le hace.
const elemento = () => ({
  dataset: {}, style: {}, hidden: false, textContent: '', checked: false, title: '',
  classList: { add: vi.fn(), remove: vi.fn() }, addEventListener: vi.fn(), focus: vi.fn(), querySelector: () => null,
});
const pagina = new Map();
const esperar = async (cond) => { for (let i = 0; i < 200 && !cond(); i++) await new Promise(r => setTimeout(r, 5)); };

beforeAll(async () => {
  vi.stubGlobal('document', {
    getElementById: id => pagina.get(id) || pagina.set(id, elemento()).get(id),
    body: elemento(), documentElement: elemento(),
  });
  await import('./arranque.js');
});

describe('CAR-2: el Radar se pide mientras llegan los datos', () => {
  test('la precarga sale antes de que cargarFilas resuelva, y main.js se importa recién con los datos', async () => {
    await esperar(() => h.orden.includes('cargarFilas'));
    expect(h.orden).toEqual(['precargarRadar', 'cargarFilas']);
    h.soltarFilas();
    await esperar(() => h.orden.includes('main.js'));
    expect(h.orden).toEqual(['precargarRadar', 'cargarFilas', 'filas', 'fijarDatos', 'main.js']);
  });
});
