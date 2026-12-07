import { describe, test, expect } from 'vitest';
import {
  ESTADOS_REVISION, ROTULO_REVISION, COMENTARIO_MAX_CLIENTE, resumenRevision, textoResumenRevision, ordenarParaRevisar,
  quienDijo, linkBorrador, motivoDecision, textoErrorRevision, lineaPieza,
} from './revision.js';

const p = (id, estado, extra = {}) => ({ id, estado, formato: 'Reel', fecha: null, borrador_link: null,
  creador: { usuario: 'sintetica', red: 'INSTA' }, comentarios: [], ...extra });

describe('S97 · la revisión del cliente (lo puro)', () => {
  test('los tres estados que ve el cliente, con su rótulo', () => {
    expect(ESTADOS_REVISION).toEqual(['por_revisar', 'cambios', 'aprobada']);
    expect(ROTULO_REVISION).toEqual({ por_revisar: 'Por revisar', cambios: 'Cambios pedidos', aprobada: 'Aprobada' });
    expect(COMENTARIO_MAX_CLIENTE).toBe(1000);
  });

  test('el resumen cuenta cada estado y dice solo lo que hay', () => {
    const r = resumenRevision([p(1, 'por_revisar'), p(2, 'por_revisar'), p(3, 'por_revisar'), p(4, 'aprobada'), p(5, 'aprobada')]);
    expect(r).toEqual({ por_revisar: 3, cambios: 0, aprobada: 2, total: 5 });
    expect(textoResumenRevision(r)).toBe('3 por revisar · 2 aprobadas');
    expect(textoResumenRevision(resumenRevision([p(1, 'cambios'), p(2, 'aprobada')])))
      .toBe('1 con cambios pedidos · 1 aprobada');
    expect(textoResumenRevision(resumenRevision([p(1, 'por_revisar')]))).toBe('1 por revisar');
    expect(textoResumenRevision(resumenRevision([]))).toBe('');
  });

  test('un estado que no es de la revisión no cuenta', () => {
    expect(resumenRevision([p(1, 'pendiente'), p(2, 'publicada')]).total).toBe(0);
  });

  test('primero lo que falta revisar, después los cambios y al final lo aprobado (sin cambiar el orden dentro)', () => {
    const l = ordenarParaRevisar([p(1, 'aprobada'), p(2, 'por_revisar'), p(3, 'cambios'), p(4, 'por_revisar')]);
    expect(l.map(x => x.id)).toEqual([2, 4, 3, 1]);
  });

  test('el equipo firma como Von Raab, nunca con su nombre; el cliente es "Tú"', () => {
    expect(quienDijo('equipo')).toBe('Von Raab');
    expect(quienDijo('cliente')).toBe('Tú');
    expect(quienDijo('otro')).toBe('Von Raab');
  });

  test('el link del borrador solo si es http o https', () => {
    expect(linkBorrador('https://example.com/borrador')).toBe('https://example.com/borrador');
    expect(linkBorrador('http://example.com/b')).toBe('http://example.com/b');
    expect(linkBorrador('javascript:alert(1)')).toBeNull();
    expect(linkBorrador('data:text/html,hola')).toBeNull();
    expect(linkBorrador('  ')).toBeNull();
    expect(linkBorrador(null)).toBeNull();
  });

  test('pedir cambios exige comentario; aprobar no; hasta 1.000', () => {
    expect(motivoDecision('cambios', '  ')).toBe('Escribe qué hay que cambiar para pedir cambios.');
    expect(motivoDecision('cambios', 'Sube el logo')).toBe('');
    expect(motivoDecision('aprobada', '')).toBe('');
    expect(motivoDecision('cambios', 'x'.repeat(1001))).toBe('El comentario puede tener hasta 1.000 caracteres.');
  });

  test('cada error de la base dice qué pasó y qué hacer, sin jerga', () => {
    expect(textoErrorRevision('demasiadas_respuestas')).toBe('Vas muy rápido: espera un momento');
    expect(textoErrorRevision('pieza_no_por_revisar')).toMatch(/cambió/);
    expect(textoErrorRevision('pieza_ajena')).toMatch(/ya no está/);
    // S111 (BUG-2): el equipo cambió el link con la página abierta
    expect(textoErrorRevision('borrador_cambio')).toBe('El borrador cambió mientras lo mirabas. Revisa el nuevo antes de decidir.');
    expect(textoErrorRevision('falta_comentario')).toMatch(/Escribe/);
    expect(textoErrorRevision(null)).toBe('No se guardó');
    expect(textoErrorRevision('cualquier_cosa')).toBe('No se guardó');
  });

  test('la línea de la pieza: formato, red y fecha en palabras', () => {
    expect(lineaPieza(p(1, 'por_revisar', { fecha: '2027-05-10' }))).toBe('Reel · Instagram · 10 de mayo');
    expect(lineaPieza(p(1, 'por_revisar', { creador: { usuario: 'x', red: null } }))).toBe('Reel');
    expect(lineaPieza(p(1, 'por_revisar', { formato: 'Video TikTok', creador: { usuario: 'x', red: 'TIK_TOK' } })))
      .toBe('Video TikTok · TikTok');
  });
});
