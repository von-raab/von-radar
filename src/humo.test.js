// Test de humo de Vitest: que corra y que resuelva los módulos de src/ igual que el build.
// tramoDe todavía no se puede importar: vive en main.js, que al importarse arranca el Radar
// entero (DOM, localStorage). Cuando S13 lo saque a src/calculo/, sus tests van ahí.
// Las aserciones comparan números y booleanos: si fallan, el log no muestra datos de nadie.
import { test, expect } from 'vitest';
import datos from './datos/datos.json';
import { KAL } from './ui/kal.js';

test('los datos traen las 6.513 personas que anuncia su meta', () => {
  expect(datos.meta.n_personas).toBe(6513);
  expect(datos.personas.length).toBe(datos.meta.n_personas);
});

test('las 15 poses de Kal.AI son imágenes webp incrustadas', () => {
  expect(Object.keys(KAL).length).toBe(15);
  expect(Object.values(KAL).every((pose) => pose.startsWith('data:image/webp;base64,'))).toBe(true);
});
