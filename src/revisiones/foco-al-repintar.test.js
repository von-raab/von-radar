// Fallas 11, 40 y 3 (tercera corrida) de la CI de v5: un repintado reemplaza nodos y el foco caía al <body> o soltaba
// la tarjeta levantada del tablero. ui/foco.test.js y vistas/tablero.test.js prueban el comportamiento; aquí, que
// quien repinta lo use (se lee el código: las vistas tocan el DOM al importarse).
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = join(import.meta.dirname, '..');
const leer = archivo => readFileSync(join(src, archivo), 'utf8');

describe('el foco sobrevive al repintado', () => {
  test('main.js: repintarVista repinta con conservarFoco', () => {
    expect(leer('app/main.js')).toMatch(/const repintarVista = [\s\S]{0,400}conservarFoco\(\(\) => irA\(vistaActual\)\)/);
  });
  test('vistas/pieza.js: el panel de la pieza recuerda el foco al abrirse y lo devuelve al cerrarse', () => {
    const js = leer('vistas/pieza.js');
    expect(js).toMatch(/volver = recordarFoco\(document\.activeElement\)/);
    expect(js).toMatch(/addEventListener\('close', \(\) => \{[\s\S]{0,300}volverFoco\(volver\)/);
  });
  test('vistas/campana/pintar.js: pintarCampana pone su HTML dentro de pintandoCampana', () => {
    expect(leer('vistas/campana/pintar.js'))
      .toMatch(/export const pintarCampana = [\s\S]{0,8000}pintandoCampana\(\(\) => \{ cuerpo\.innerHTML = html; \}\)/);
  });
});
