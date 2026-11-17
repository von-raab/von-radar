// S59: las reglas puras de la gestión de usuarios (las usa la Edge Function admin-usuarios y la pantalla de B).
import { describe, test, expect } from 'vitest';
import { emailDeUsuario as emailDelLogin } from '../../../src/calculo/usuario.js';
import { CLAVE_MINIMA, emailDeUsuario, usuarioDeEmail, validarUsuario, validarClave, validarRol, limpiarNombre,
  origenPermitido, cabecerasCors, origenesDeEntorno, aalDelToken, TIPOS_REGISTRO, ENLACES_POR_HORA } from './reglas.js';

describe('emailDeUsuario', () => {
  test('sin @ agrega @vonraab.com, en minúsculas y sin espacios', () => {
    expect(emailDeUsuario('  Ana.Prueba ')).toBe('ana.prueba@vonraab.com');
  });
  test('con @ queda tal cual (en minúsculas)', () => {
    expect(emailDeUsuario('Ana@VonRaab.com')).toBe('ana@vonraab.com');
  });
  test('es la misma regla que la del login (src/calculo/usuario.js)', () => {
    for (const t of ['ana', ' ANA.B ', 'x@vonraab.com', 'x@example.com', '', null, undefined]) {
      expect(emailDeUsuario(t)).toBe(emailDelLogin(t));
    }
  });
  test('usuarioDeEmail devuelve lo de antes de la @', () => {
    expect(usuarioDeEmail('ana.prueba@vonraab.com')).toBe('ana.prueba');
  });
});

describe('validarUsuario', () => {
  test('vacío pide escribirlo', () => {
    expect(validarUsuario('  ')).toMatch(/Escribe el usuario/);
  });
  test('un usuario simple o con el correo @vonraab.com vale', () => {
    expect(validarUsuario('ana.prueba')).toBe('');
    expect(validarUsuario('ana_prueba-2@vonraab.com')).toBe('');
  });
  test('otro dominio no vale', () => {
    expect(validarUsuario('ana@example.com')).toMatch(/@vonraab\.com/);
  });
  test('espacios o tildes en el medio no valen', () => {
    expect(validarUsuario('ana prueba')).toMatch(/letras sin tildes/);
    expect(validarUsuario('andrés')).toMatch(/letras sin tildes/);
  });
});

describe('validarClave: solo el largo (decisión del equipo)', () => {
  test('el mínimo es 6, el de Supabase', () => {
    expect(CLAVE_MINIMA).toBe(6);
  });
  test('5 caracteres no alcanza', () => {
    expect(validarClave('abcde')).toMatch(/al menos 6 caracteres/);
  });
  test('6 caracteres, solo minúsculas, vale', () => {
    expect(validarClave('abcdef')).toBe('');
    expect(validarClave('123456')).toBe('');
  });
  test('más de 72 no (el límite de bcrypt)', () => {
    expect(validarClave('a'.repeat(73))).toMatch(/hasta 72/);
  });
  test('vacía o sin clave pide escribirla', () => {
    expect(validarClave('')).toMatch(/Escribe la contraseña/);
    expect(validarClave(undefined)).toMatch(/Escribe la contraseña/);
  });
});

describe('validarRol y limpiarNombre', () => {
  test('solo equipo o admin', () => {
    expect(validarRol('equipo')).toBe('');
    expect(validarRol('admin')).toBe('');
    expect(validarRol('dueño')).toMatch(/equipo o admin/);
  });
  test('el nombre se recorta, vacío es null y tiene tope', () => {
    expect(limpiarNombre('  Ana Prueba ')).toBe('Ana Prueba');
    expect(limpiarNombre('   ')).toBeNull();
    expect(limpiarNombre(undefined)).toBeNull();
    expect(limpiarNombre('x'.repeat(200))).toHaveLength(80);
  });
});

describe('CORS', () => {
  test('el Radar de producción, sus previews y local están permitidos', () => {
    expect(origenPermitido('https://von-radar.vercel.app')).toBe(true);
    expect(origenPermitido('https://von-radar-git-s59-vonraab.vercel.app')).toBe(true);
    expect(origenPermitido('http://127.0.0.1:4173')).toBe(true);
    expect(origenPermitido('http://localhost:5173')).toBe(true);
  });
  test('cualquier otro origen no', () => {
    expect(origenPermitido('https://evil.example.com')).toBe(false);
    expect(origenPermitido('https://von-radar.vercel.app.evil.com')).toBe(false);
    expect(origenPermitido('http://von-radar.vercel.app')).toBe(false);
    expect(origenPermitido(null)).toBe(false);
  });
  test('se pueden sumar orígenes por configuración', () => {
    expect(origenPermitido('https://radar.vonraab.com', ['https://radar.vonraab.com'])).toBe(true);
  });
  test('S70 · RADAR_ORIGENES (el secreto de la función) se lee como orígenes exactos, aunque traiga / o rutas', () => {
    expect(origenesDeEntorno(' https://radar.example.com/ ,https://otro.example.com/app,, ')).toEqual(
      ['https://radar.example.com', 'https://otro.example.com']);
    expect(origenesDeEntorno('no es una url, https://radar.example.com')).toEqual(['https://radar.example.com']);
    expect(origenesDeEntorno('')).toEqual([]);
    expect(origenesDeEntorno(undefined)).toEqual([]);
    expect(origenPermitido('https://radar.example.com', origenesDeEntorno('https://radar.example.com/'))).toBe(true);
  });
  test('las cabeceras devuelven el origen solo si está permitido', () => {
    expect(cabecerasCors('https://von-radar.vercel.app')['Access-Control-Allow-Origin']).toBe('https://von-radar.vercel.app');
    expect(cabecerasCors('https://evil.example.com')['Access-Control-Allow-Origin']).toBeUndefined();
    expect(cabecerasCors('https://von-radar.vercel.app')['Access-Control-Allow-Headers']).toMatch(/authorization/);
  });
});

// S76: el nivel de la sesión (aal1 = solo la clave, aal2 = clave + código) sale del JWT que la función ya validó con
// Auth (getUser). Se lee el payload sin volver a verificar la firma: getUser ya lo hizo.
const b64url = (texto) => btoa(String.fromCharCode(...new TextEncoder().encode(texto))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (payload) => ['e30', b64url(JSON.stringify(payload)), 'firma'].join('.');

describe('aalDelToken (S76)', () => {
  test('lee el aal del payload del JWT', () => {
    expect(aalDelToken(jwt({ sub: 'x', aal: 'aal2' }))).toBe('aal2');
    expect(aalDelToken(jwt({ sub: 'x', aal: 'aal1' }))).toBe('aal1');
  });
  test('sin aal, o un token que no es JWT, da aal1 (nunca más de lo que se probó)', () => {
    expect(aalDelToken(jwt({ sub: 'x' }))).toBe('aal1');
    expect(aalDelToken('no-es-un-jwt')).toBe('aal1');
    expect(aalDelToken('a.%%%.c')).toBe('aal1');
    expect(aalDelToken(jwt({ aal: 'aal3' }))).toBe('aal1');
    expect(aalDelToken('')).toBe('aal1');
  });
  test('acepta base64url con caracteres - y _ y sin relleno', () => {
    const t = jwt({ aal: 'aal2', nombre: '???>>>' });
    expect(t.split('.')[1]).toMatch(/[-_]/);
    expect(aalDelToken(t)).toBe('aal2');
  });
});

describe('TIPOS_REGISTRO (S76)', () => {
  test('cada acción que cambia algo deja su tipo admin_*; listar no', () => {
    expect(TIPOS_REGISTRO).toEqual({ crear: 'admin_crear', cambiar_clave: 'admin_cambiar_clave',
      cambiar_rol: 'admin_cambiar_rol', eliminar: 'admin_eliminar', quitar_factor: 'admin_quitar_factor',
      enviar_enlace: 'admin_enviar_enlace' });
  });
  test('S80 · el tope de correos con enlace por usuario es 5 por hora', () => {
    expect(ENLACES_POR_HORA).toBe(5);
  });
});
