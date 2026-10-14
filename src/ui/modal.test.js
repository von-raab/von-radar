// cabeceraModal: el título, la bajada y la ✕ de cerrar que llevan arriba todos los modales.
import { test, expect } from 'vitest';
import { cabeceraModal } from './modal.js';

test('arma la cabecera con título, bajada y la ✕ que cierra el modal del duelo', () => {
  const h = cabeceraModal('El duelo', 'Fila por fila');
  expect(h.replace(/\s+/g, ' ')).toBe('<div class="nfotop"><div style="flex:1"><h3>El duelo</h3> '
    + '<div class="de">Fila por fila</div></div> '
    + '<button class="cerrar" id="cmpX" aria-label="Cerrar">✕</button></div>');
});

test('la ✕ puede tener otro id, y el título puede no estirarse', () => {
  const h = cabeceraModal('Glosario', 'Qué es cada métrica', { idCerrar: 'nfoX', ancho: false });
  expect(h).toContain('<div class="nfotop"><div><h3>Glosario</h3>');
  expect(h).toContain('id="nfoX"');
  expect(h).not.toContain('flex:1');
});

test('título y bajada van tal cual: quien llama los escapa', () => {
  expect(cabeceraModal('Editar <b>x</b>', 'a &amp; b')).toContain('<h3>Editar <b>x</b></h3>');
});
