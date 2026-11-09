import { describe, test, expect } from 'vitest';
import { revisar } from './chequeo-datos.js';

// Los casos que deben fallar se arman por partes: este archivo también lo revisa el chequeo.
describe('chequeo de datos personales (S23)', () => {
  test('un texto limpio pasa', () => {
    expect(revisar('src/x.js', 'const a = "equipo@vonraab.com"; // RUT de ejemplo 12.345.678-5')).toEqual([]);
  });
  test('un RUT que no es de ejemplo falla, y el mensaje no lo repite', () => {
    const p = revisar('docs/x.md', `persona ${['7', '654', '321'].join('.')}-3`);
    expect(p).toEqual(['1 patrón(es) de RUT']);
  });
  test('una versión de paquete o de action no es un correo', () => {
    expect(revisar('ci.yml', 'uses: actions/setup-node@v7.1.0')).toEqual([]);
    expect(revisar('index.ts', "import x from 'npm:@supabase/supabase-js@2.118.0';")).toEqual([]);
    expect(revisar('a.js', 'react@18.3.1 y lodash@4')).toEqual([]);
  });

  test('un correo fuera de @vonraab.com falla', () => {
    expect(revisar('a.js', `x@${'gmail'}.com y y@${'hotmail'}.cl`)).toEqual(['2 correo(s) fuera de @vonraab.com y de los dominios de ejemplo']);
  });
  test('los dominios de ejemplo y sus subdominios pasan', () => {
    expect(revisar('a.js', 'a@example.com b@ejemplo.cl c@vonraab.com.example.com')).toEqual([]);
  });
  test('un xlsx o un datos.json falla aunque esté vacío', () => {
    expect(revisar('export/lefty.xlsx', '')).toHaveLength(1);
    expect(revisar('src/datos/datos.json', '{}')).toHaveLength(1);
    expect(revisar('src/datos/datos.js', '')).toEqual([]);
  });
});
