// S46: lo mismo que cargadores.js, pero estático: solo para el build de test (vite.config.js, alias en modo test).
// Todo queda en el archivo de main.js y el puente de pruebas ve los nombres de estas vistas (pintarEst, aInforme,
// repCartera, PREG…), como antes. El orden y la forma de cargarlas (cargarVista, montar al cargar) no cambia.
import * as kalai from './kalai.js';
import * as est from './estadistica.js';
import * as aud from './audiencia.js';
import * as rep from './reportes.js';
import * as mas from './mas.js';
import * as efic from './eficiencia.js';
import * as equipo from './equipo.js';
import * as midia from './midia.js';
import * as clientes from './clientes.js';
import * as repfinal from './reporte-final.js';

export const CARGADORES = {
  kalai: () => Promise.resolve(kalai),
  est: () => Promise.resolve(est),
  aud: () => Promise.resolve(aud),
  rep: () => Promise.resolve(rep),
  mas: () => Promise.resolve(mas),
  efic: () => Promise.resolve(efic),
  equipo: () => Promise.resolve(equipo),
  midia: () => Promise.resolve(midia),
  clientes: () => Promise.resolve(clientes),
  repfinal: () => Promise.resolve(repfinal),
};
