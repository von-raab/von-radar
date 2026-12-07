// Test de humo de Vitest: que corra y que resuelva los módulos de src/ igual que el build.
// Desde S13, lo que se sacó de main.js (tramoDe, logStats, esc…) tiene sus tests al lado de su
// módulo, en src/calculo/ y src/ui/.
// Las aserciones comparan números y booleanos: si fallan, el log no muestra datos de nadie.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { KAL } from '../ui/kal.js';

// Rendimiento (2026-11-16): las 12 poses de Kal.AI son archivos aparte (ui/kal/*.webp) que Vite publica con hash; la
// carita del botón de la barra sigue incrustada (ui/kal-cara.js: se ve al entrar, sin esperar nada).
test('las 12 poses de Kal.AI son archivos webp de ui/kal/ y la carita sigue incrustada', () => {
  const poses = Object.keys(KAL).filter(p => p !== 'cara');
  expect(poses).toHaveLength(12);
  expect(KAL.cara.startsWith('data:image/webp;base64,')).toBe(true);
  for (const pose of poses) {
    expect(KAL[pose], pose).toMatch(new RegExp(`/ui/kal/${pose}\\.webp$`));
    const archivo = readFileSync(fileURLToPath(KAL[pose]));
    expect(archivo.subarray(0, 4).toString('latin1'), pose).toBe('RIFF');
    expect(archivo.subarray(8, 12).toString('latin1'), pose).toBe('WEBP');
  }
});
