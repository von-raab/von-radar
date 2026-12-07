// S115 (CAR-9): las 12 poses de Kal.AI (src/ui/kal/*.webp) pesaban 34–87 KB y se muestran a ~84 px de ancho (#tutCard
// .kalimg: 190 % de 44 px). Se reexportaron a ~170 px (el doble, para pantallas de alta densidad): cada una pesa 40 KB
// o menos y sigue teniendo transparencia. Se leen con sharp, no como texto.
import { describe, test, expect } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const DIR = join(import.meta.dirname, '..', 'src', 'ui', 'kal');
const POSES = readdirSync(DIR).filter(f => f.endsWith('.webp'));

describe('las poses de Kal.AI', () => {
  test('son 12', () => { expect(POSES).toHaveLength(12); });
  for (const f of POSES) {
    test(`${f}: 40 KB o menos, ~170 px de ancho y con transparencia`, async () => {
      expect(statSync(join(DIR, f)).size).toBeLessThanOrEqual(40 * 1024);
      const m = await sharp(join(DIR, f)).metadata();
      expect(m.format).toBe('webp');
      expect(m.width).toBeGreaterThanOrEqual(168);
      expect(m.width).toBeLessThanOrEqual(180);
      expect(m.hasAlpha).toBe(true);
    });
  }
});
