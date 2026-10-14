// Test de humo de Vitest: que corra y que resuelva los módulos de src/ igual que el build.
// Desde S13, lo que se sacó de main.js (tramoDe, logStats, esc…) tiene sus tests al lado de su
// módulo, en src/calculo/ y src/ui/.
// Las aserciones comparan números y booleanos: si fallan, el log no muestra datos de nadie.
import { test, expect } from 'vitest';
import datos from './datos/datos.json';
import { KAL } from './ui/kal.js';

test('los datos traen las 6.513 personas que anuncia su meta', () => {
  expect(datos.meta.n_personas).toBe(6513);
  expect(datos.personas.length).toBe(datos.meta.n_personas);
});

test('las 13 poses de Kal.AI son imágenes webp incrustadas', () => {
  expect(Object.keys(KAL).length).toBe(13);
  expect(Object.values(KAL).every((pose) => pose.startsWith('data:image/webp;base64,'))).toBe(true);
});
