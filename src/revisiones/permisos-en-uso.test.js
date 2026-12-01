// Quién usa la regla de los permisos (ui/permisos.js y calculo/permisos.js): main.js, Kal.AI y la ficha le preguntan
// a ese módulo, para que nadie vuelva a decidir por su cuenta qué ve cada rol. Es una regla del código y se revisa
// leyendo el texto (COD-10, S116: venía de ui/permisos.test.js, que prueba lo que hace la regla).
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const leer = ruta => readFileSync(join(import.meta.dirname, '..', ruta), 'utf8');

describe('quién usa la regla', () => {
  test('irA pasa por vistaQueAbre, ⌘K por vistasQueVe y la precarga por modulosQueVe', () => {
    const main = leer('app/main.js');
    expect(main).toMatch(/v = vistaQueAbre\(v\);/);
    // S81: quién abre Equipo lo decide la regla, no una condición propia con esAdmin()
    expect(main).not.toMatch(/VISTA_EQUIPO\.vista && !?\(?esAdmin\(\)/);
    expect(main).toMatch(/const vistasPaleta = \(\) => vistasQueVe\(\[/);
    expect(main).toMatch(/precargarEnReposo\(modulosQueVe\(\['est', 'aud', 'mas'\]\)\)/);
    expect(main).toMatch(/marcarPermisos\(\);/);
    expect(main).toMatch(/rotularMenu\(\);/);
  });
  test('Kal.AI filtra el recorrido y las preguntas, y no ofrece llevar adonde no se puede', () => {
    const kal = leer('vistas/kalai.js');
    expect(kal).toMatch(/pasosQueVe\(TUTORIAL\)/);
    expect(kal).toMatch(/\.filter\(preguntaQueVe\)/);
    expect(kal).toMatch(/el\.ir && ve\(el\.ir\)/);
  });
  test('la ficha ofrece "Analizar audiencia" a quien tiene Audiencia (desde el 2026-11-16, también el equipo)', () => {
    expect(leer('vistas/ficha.js')).toMatch(/id="fanal"\$\{ve\('aud'\) \? '' : ' hidden'\}/);
  });
  test('la barra se marca con enLaBarra: Audiencia, que el equipo abre, no va en la suya', () => {
    expect(leer('ui/permisos.js')).toMatch(/sinPermiso\(document\.getElementById\(id\), !enLaBarra\(vista, r\)\)/);
  });
});
