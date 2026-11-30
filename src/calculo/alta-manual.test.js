// El alta a mano de un creador (Agregar creador): la persona que se arma con lo escrito en el formulario y el
// engagement como se guarda. Datos inventados.
import { describe, test, expect } from 'vitest';
import { manAPersona, erGuardable, linkDeRed } from './alta-manual.js';

describe('manAPersona', () => {
  test('arma la persona con su cuenta, su tramo y el contacto escrito', () => {
    const p = manAPersona({ u: '@ficticia_uno ', nom: 'Nombre Ficticio', red: 'INSTA', seg: '25000', er: '4,5',
      comuna: 'Comuna X', telefono: '1', rut: 'r', direccion: 'd', tarifa: '300000', email: 'e' });
    expect(p.id).toBe('man:ficticia_uno');
    expect(p.u).toBe('ficticia_uno');
    expect(p.ini).toBe('FI');
    expect(p.seg).toBe(25000);
    expect(p.tramo).toBe('Micro');
    expect(p.er).toBeCloseTo(0.045);
    expect(p.er_decl).toBe(1);
    expect(p.redes).toEqual(['INSTA']);
    expect(p.cuentas[0]).toMatchObject({ red: 'INSTA', u: 'ficticia_uno', link: 'https://www.instagram.com/ficticia_uno/',
      seg: 25000, tramo: 'Micro', sc: 1 });
    expect(p.contacto).toEqual({ telefono: '1', email: 'e', rut: 'r', direccion: 'd', comuna: 'Comuna X',
      nombre_ficha: 'Nombre Ficticio', tarifa: 300000, rut_ok: null, origen: 'Alta manual' });
    expect(p.ficha_envio).toBe(1);
    expect(p.tiene_email).toBe(1);
    expect(p).toMatchObject({ manual: 1, sc: 1, n_camp: 0, activado: 0, marcas: [], hist: [] });
  });
  test('sin red va a TikTok; sin engagement ni contacto, queda vacío', () => {
    const p = manAPersona({ u: 'x', seg: '500' });
    expect(p.redes).toEqual(['TIK_TOK']);
    expect(p.cuentas[0].link).toBe('https://www.tiktok.com/@x');
    expect(p.er).toBeNull();
    expect(p.er_decl).toBe(0);
    expect(p.contacto).toEqual({ origen: 'Alta manual' });
    expect(p.ficha_envio).toBe(0);
    expect(p.ini).toBe('X');
  });
});

describe('erGuardable', () => {
  test('siempre con coma decimal', () => {
    expect(erGuardable('4')).toBe('4,0');
    expect(erGuardable('4.5')).toBe('4,5');
    expect(erGuardable('4,5 %')).toBe('4,5');
    expect(erGuardable('.8')).toBe('0,8');
  });
  test('lo que no es un número queda como venía', () => {
    expect(erGuardable('mucho')).toBe('mucho');
    expect(erGuardable(null)).toBe('');
  });
});

describe('linkDeRed', () => {
  test('el enlace de cada red; una red desconocida va como TikTok', () => {
    expect(linkDeRed('YOUTUBE', 'a')).toBe('https://www.youtube.com/@a');
    expect(linkDeRed('TWEET', 'a')).toBe('https://x.com/a');
    expect(linkDeRed('OTRA', 'a')).toBe('https://www.tiktok.com/@a');
  });
});
