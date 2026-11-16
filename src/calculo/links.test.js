// Links de publicaciones (S56): reconocer la red, el tipo, el usuario (si el link lo trae) y el id de una
// publicación, y dejar el link sin parámetros de seguimiento. Todos los links son sintéticos.
import { describe, test, expect } from 'vitest';
import { reconocerLink, partirLinks, limpiarLink } from './links.js';

describe('reconocerLink: Instagram', () => {
  test('una publicación /p/ no trae usuario', () => {
    expect(reconocerLink('https://www.instagram.com/p/AbC123xyz/?igsh=MTIz&utm_source=ig_web_copy_link')).toEqual({
      red: 'INSTA', tipo: 'post', usuario: null, id: 'AbC123xyz', linkNormalizado: 'https://www.instagram.com/p/AbC123xyz/',
    });
  });
  test('reel y reels quedan como reel', () => {
    expect(reconocerLink('instagram.com/reel/Rr_9-z')).toMatchObject({ red: 'INSTA', tipo: 'reel', id: 'Rr_9-z',
      linkNormalizado: 'https://www.instagram.com/reel/Rr_9-z/' });
    expect(reconocerLink('https://instagram.com/reels/Rr9z/')).toMatchObject({ tipo: 'reel', id: 'Rr9z',
      linkNormalizado: 'https://www.instagram.com/reel/Rr9z/' });
  });
  test('tv es igtv', () => {
    expect(reconocerLink('https://m.instagram.com/tv/Tv123/')).toMatchObject({ red: 'INSTA', tipo: 'igtv', id: 'Tv123',
      linkNormalizado: 'https://www.instagram.com/tv/Tv123/' });
  });
  test('una historia trae el usuario', () => {
    expect(reconocerLink('https://www.instagram.com/stories/Cuenta.Prueba/3141592653589793?utm_medium=share')).toEqual({
      red: 'INSTA', tipo: 'story', usuario: 'cuenta.prueba', id: '3141592653589793',
      linkNormalizado: 'https://www.instagram.com/stories/cuenta.prueba/3141592653589793/',
    });
  });
  test('el formato nuevo /usuario/p/id trae el usuario', () => {
    expect(reconocerLink('https://www.instagram.com/cuenta_prueba/reel/Abc1/')).toMatchObject({
      tipo: 'reel', usuario: 'cuenta_prueba', id: 'Abc1', linkNormalizado: 'https://www.instagram.com/reel/Abc1/' });
  });
  test('un perfil no es una publicación', () => {
    expect(reconocerLink('https://www.instagram.com/cuenta_prueba/')).toBeNull();
    expect(reconocerLink('https://www.instagram.com/')).toBeNull();
    expect(reconocerLink('https://www.instagram.com/stories/cuenta_prueba/')).toBeNull();
  });
});

describe('reconocerLink: TikTok', () => {
  test('el link largo trae usuario e id', () => {
    expect(reconocerLink('https://www.tiktok.com/@Cuenta.Prueba/video/7300000000000000001?is_from_webapp=1&sender_device=pc')).toEqual({
      red: 'TIK_TOK', tipo: 'video', usuario: 'cuenta.prueba', id: '7300000000000000001',
      linkNormalizado: 'https://www.tiktok.com/@cuenta.prueba/video/7300000000000000001',
    });
  });
  test('un carrusel de fotos es foto', () => {
    expect(reconocerLink('https://m.tiktok.com/@prueba/photo/7300000000000000002')).toMatchObject({
      tipo: 'foto', usuario: 'prueba', linkNormalizado: 'https://www.tiktok.com/@prueba/photo/7300000000000000002' });
  });
  test('los cortos vm., vt. y /t/ no traen usuario', () => {
    expect(reconocerLink('https://vm.tiktok.com/ZMabc123/')).toEqual({
      red: 'TIK_TOK', tipo: 'video', usuario: null, id: 'ZMabc123', linkNormalizado: 'https://vm.tiktok.com/ZMabc123/' });
    expect(reconocerLink('vt.tiktok.com/ZSxyz9')).toMatchObject({ usuario: null, id: 'ZSxyz9',
      linkNormalizado: 'https://vt.tiktok.com/ZSxyz9/' });
    expect(reconocerLink('https://www.tiktok.com/t/ZTq1w2/')).toMatchObject({ usuario: null, id: 'ZTq1w2',
      linkNormalizado: 'https://www.tiktok.com/t/ZTq1w2/' });
  });
  test('un perfil de TikTok no es una publicación', () => {
    expect(reconocerLink('https://www.tiktok.com/@prueba')).toBeNull();
  });
});

describe('reconocerLink: YouTube', () => {
  test('watch, con el id en v y sin el resto de los parámetros', () => {
    expect(reconocerLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s&si=abc&feature=share')).toEqual({
      red: 'YOUTUBE', tipo: 'video', usuario: null, id: 'dQw4w9WgXcQ',
      linkNormalizado: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });
  });
  test('shorts', () => {
    expect(reconocerLink('https://youtube.com/shorts/Ab12Cd34Ef5?si=xyz')).toMatchObject({
      tipo: 'short', id: 'Ab12Cd34Ef5', linkNormalizado: 'https://www.youtube.com/shorts/Ab12Cd34Ef5' });
  });
  test('youtu.be y m.youtube.com', () => {
    expect(reconocerLink('https://youtu.be/Zz9_-Yy8Xx7?si=1')).toMatchObject({ tipo: 'video', id: 'Zz9_-Yy8Xx7',
      linkNormalizado: 'https://www.youtube.com/watch?v=Zz9_-Yy8Xx7' });
    expect(reconocerLink('m.youtube.com/watch?v=Qq1Ww2Ee3Rr')).toMatchObject({ id: 'Qq1Ww2Ee3Rr' });
  });
  test('un canal no es una publicación', () => {
    expect(reconocerLink('https://www.youtube.com/@canal')).toBeNull();
    expect(reconocerLink('https://www.youtube.com/watch')).toBeNull();
  });
});

describe('reconocerLink: otros', () => {
  test('X trae usuario e id', () => {
    expect(reconocerLink('https://x.com/Cuenta/status/1700000000000000000?s=20')).toEqual({
      red: 'TWEET', tipo: 'post', usuario: 'cuenta', id: '1700000000000000000',
      linkNormalizado: 'https://x.com/cuenta/status/1700000000000000000' });
    expect(reconocerLink('https://twitter.com/cuenta/status/17')).toMatchObject({ red: 'TWEET',
      linkNormalizado: 'https://x.com/cuenta/status/17' });
  });
  test('cualquier otra página: red OTRA, sin tracking ni #', () => {
    expect(reconocerLink('https://blog.example.com/nota?utm_source=a&id=3&fbclid=zz#arriba')).toEqual({
      red: 'OTRA', tipo: 'link', usuario: null, id: null, linkNormalizado: 'https://blog.example.com/nota?id=3' });
  });
  test('lo que no es link es null', () => {
    for (const t of ['', '   ', 'hola', 'ftp://example.com/x', 'javascript:alert(1)', 'https://', null, undefined, 42])
      expect(reconocerLink(/** @type {any} */ (t))).toBeNull();
  });
  test('un escape roto no rompe', () => {
    expect(reconocerLink('https://www.instagram.com/p/%E0/')).toBeNull();
  });
});

describe('limpiarLink', () => {
  test('saca utm_*, fbclid, gclid, igsh, igshid, si y el #, y conserva lo demás', () => {
    expect(limpiarLink('https://example.com/a/?utm_campaign=x&b=2&igshid=1&gclid=2&si=3&igsh=4#h'))
      .toBe('https://example.com/a/?b=2');
  });
  test('sin URL válida devuelve null', () => { expect(limpiarLink('nada')).toBeNull(); });
});

describe('partirLinks', () => {
  test('varios links pegados, separados por líneas, espacios o comas, sin repetir', () => {
    const r = partirLinks(`Mira: https://www.instagram.com/p/A1/?igsh=x, y https://vm.tiktok.com/ZM1/
      https://www.instagram.com/p/A1/
      (https://youtu.be/Yy1Yy1Yy1Yy)`);
    expect(r.links.map(l => l.linkNormalizado)).toEqual([
      'https://www.instagram.com/p/A1/', 'https://vm.tiktok.com/ZM1/', 'https://www.youtube.com/watch?v=Yy1Yy1Yy1Yy']);
    expect(r.repetidos).toBe(1);
    expect(r.ignorados).toEqual([]);
  });
  test('los links que no son publicaciones quedan en ignorados; el texto suelto no', () => {
    const r = partirLinks('https://www.instagram.com/perfil/ hola instagram.com/reel/R1 www.tiktok.com/@solo');
    expect(r.links.map(l => l.id)).toEqual(['R1']);
    expect(r.ignorados).toEqual(['https://www.instagram.com/perfil/', 'www.tiktok.com/@solo']);
  });
  test('nada pegado', () => {
    expect(partirLinks('')).toEqual({ links: [], ignorados: [], repetidos: 0 });
    expect(partirLinks(/** @type {any} */ (null))).toEqual({ links: [], ignorados: [], repetidos: 0 });
  });
});

// Revisión de código 2026-11-16, #5: los usuarios que empiezan con "_" son válidos en Instagram, TikTok y X. Antes el
// link caía en "ignorados" y la pieza no se podía registrar.
describe('usuarios que empiezan con "_" (#5)', () => {
  test('TikTok, una historia de Instagram, el formato /usuario/reel/ y X traen el usuario', () => {
    expect(reconocerLink('https://www.tiktok.com/@_ana.paz/video/7300000000000000003')).toEqual({
      red: 'TIK_TOK', tipo: 'video', usuario: '_ana.paz', id: '7300000000000000003',
      linkNormalizado: 'https://www.tiktok.com/@_ana.paz/video/7300000000000000003' });
    expect(reconocerLink('https://www.instagram.com/stories/_ana/3141592653589794/')).toMatchObject({
      red: 'INSTA', tipo: 'story', usuario: '_ana', linkNormalizado: 'https://www.instagram.com/stories/_ana/3141592653589794/' });
    expect(reconocerLink('https://www.instagram.com/__ana_/reel/Abc2/')).toMatchObject({ tipo: 'reel', usuario: '__ana_' });
    expect(reconocerLink('https://x.com/_Ana/status/1700000000000000001')).toMatchObject({
      red: 'TWEET', usuario: '_ana', linkNormalizado: 'https://x.com/_ana/status/1700000000000000001' });
  });
  test('pegados en Publicaciones, ya no quedan en ignorados', () => {
    const r = partirLinks('https://www.tiktok.com/@_ana.paz/video/7300000000000000003 https://x.com/_ana/status/17');
    expect(r.links.map(l => l.usuario)).toEqual(['_ana.paz', '_ana']);
    expect(r.ignorados).toEqual([]);
  });
  test('un usuario que empieza con punto o guion sigue sin ser un usuario', () => {
    expect(reconocerLink('https://www.tiktok.com/@.ana/video/7300000000000000004')).toBeNull();
    expect(reconocerLink('https://x.com/-ana/status/17')).toBeNull();
  });
});
