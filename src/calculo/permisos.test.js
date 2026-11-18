import { describe, it, expect } from 'vitest';
import { VISTA_EQUIPO } from './responsables.js';
import { VISTAS_SOLO_ADMIN, ZONAS_SOLO_ADMIN, MODULOS_SOLO_ADMIN, BARRA_SOLO_ADMIN, ENTRADAS_DE_SESION, puedeVer,
  vistaPermitida, filtrarVistas, modulosPermitidos, enLaBarra, entradaVisible, rotuloMenu, preguntaVisible,
  pasosPermitidos, cargaDespachos } from './permisos.js';

describe('puedeVer (S79)', () => {
  it('Estadística, Reportes, lo que cuelga de Más (salvo Audiencia) y Equipo (S81) son solo de admin', () => {
    expect([...VISTAS_SOLO_ADMIN].sort()).toEqual(['audit', 'cfg', 'desp', 'efic', 'equipo', 'est', 'rep']);
    VISTAS_SOLO_ADMIN.forEach(v => {
      expect(puedeVer(v, 'equipo'), v).toBe(false);
      expect(puedeVer(v, 'admin'), v).toBe(true);
    });
  });
  it('Audiencia la abre también el equipo (decisión del usuario, 2026-11-16)', () => {
    expect(puedeVer('aud', 'equipo')).toBe(true);
    expect(puedeVer('aud', 'admin')).toBe(true);
    expect(vistaPermitida('aud', 'equipo')).toBe('aud');
  });
  it('el trabajo de todos los días lo ve cualquiera', () => {
    ['home', 'busca', 'camps', 'camp', 'campana', 'scout', 'clientes', 'repfinal'].forEach(v => {
      expect(puedeVer(v, 'equipo'), v).toBe(true);
      expect(puedeVer(v, 'admin'), v).toBe(true);
    });
  });
  it('la vista Equipo de S81 la cierra esta regla, no una propia', () => {
    expect(VISTA_EQUIPO.soloAdmin).toBe(true);
    expect(VISTAS_SOLO_ADMIN).toContain(VISTA_EQUIPO.vista);
    expect(vistaPermitida(VISTA_EQUIPO.vista, 'equipo')).toBe('home');
    expect(vistaPermitida(VISTA_EQUIPO.vista, 'admin')).toBe('equipo');
    expect(filtrarVistas([{ id: 'home' }, { id: VISTA_EQUIPO.vista }], 'equipo')).toEqual([{ id: 'home' }]);
  });
  it('las preferencias y la migración del menú también son zonas de admin', () => {
    expect(ZONAS_SOLO_ADMIN).toEqual(['preferencias', 'migracion']);
    expect(puedeVer('preferencias', 'equipo')).toBe(false);
    expect(puedeVer('migracion', 'equipo')).toBe(false);
    expect(puedeVer('migracion', 'admin')).toBe(true);
  });
  it('un rol que no se conoce (o ninguno) cuenta como equipo', () => {
    expect(puedeVer('est', undefined)).toBe(false);
    expect(puedeVer('est', null)).toBe(false);
    expect(puedeVer('est', 'Admin')).toBe(false);
    expect(puedeVer('home', undefined)).toBe(true);
  });
});

describe('vistaPermitida (S79)', () => {
  it('a quien no puede ver la vista lo manda al Home', () => {
    expect(vistaPermitida('est', 'equipo')).toBe('home');
    expect(vistaPermitida('cfg', 'equipo')).toBe('home');
    expect(vistaPermitida('est', 'admin')).toBe('est');
    expect(vistaPermitida('scout', 'equipo')).toBe('scout');
  });
});

describe('filtrarVistas (S79): lo que ofrece ⌘K', () => {
  const lista = [{ id: 'home' }, { id: 'est' }, { id: 'nueva-propuesta' }, { id: 'cfg' }, { id: 'aud' }, { id: 'alta' }, { id: 'clientes' }];
  it('al equipo le saca las vistas de admin y le deja las acciones y Audiencia', () => {
    expect(filtrarVistas(lista, 'equipo').map(x => x.id)).toEqual(['home', 'nueva-propuesta', 'aud', 'alta', 'clientes']);
  });
  it('al admin no le saca nada, y no cambia la lista que recibe', () => {
    expect(filtrarVistas(lista, 'admin')).toEqual(lista);
    expect(lista).toHaveLength(7);
  });
});

describe('enLaBarra (2026-11-16): lo que la barra le muestra', () => {
  it('Audiencia no va en la barra del equipo: la abre desde la plantilla de un creador', () => {
    expect(BARRA_SOLO_ADMIN).toEqual(['aud']);
    expect(enLaBarra('aud', 'equipo')).toBe(false);
    expect(enLaBarra('aud', undefined)).toBe(false);
    expect(enLaBarra('aud', 'admin')).toBe(true);
  });
  it('lo que no puede abrir tampoco, y lo de todos los días sí', () => {
    expect(enLaBarra('est', 'equipo')).toBe(false);
    expect(enLaBarra('rep', 'equipo')).toBe(false);
    expect(enLaBarra('est', 'admin')).toBe(true);
    ['home', 'busca', 'camps', 'clientes', 'scout'].forEach(v => expect(enLaBarra(v, 'equipo'), v).toBe(true));
  });
});

describe('modulosPermitidos (S79): lo que se precarga', () => {
  it('al equipo no se le precarga el código de las vistas de admin; Audiencia sí (la abre desde la plantilla)', () => {
    expect(modulosPermitidos(['est', 'aud', 'mas'], 'equipo')).toEqual(['aud']);
    expect(modulosPermitidos(['est', 'clientes', 'kalai', 'repfinal', 'rep', 'efic'], 'equipo')).toEqual(['clientes', 'kalai', 'repfinal']);
  });
  it('al admin, todo, en el mismo orden', () => {
    expect(modulosPermitidos(['est', 'aud', 'mas'], 'admin')).toEqual(['est', 'aud', 'mas']);
  });
  it('cada módulo de admin corresponde a vistas de admin', () => {
    expect([...MODULOS_SOLO_ADMIN].sort()).toEqual(['efic', 'equipo', 'est', 'mas', 'rep']);
  });
});

describe('el menú de sesión (S79)', () => {
  it('el equipo tiene el tema (2026-11-16), su cuenta, la ayuda, el manual, el tutorial y Salir', () => {
    expect(ENTRADAS_DE_SESION).toEqual(['bTema', 'bTutM', 'bAyudaM', 'bManualM', 'bCuenta', 'bClave', 'bSalir']);
    ENTRADAS_DE_SESION.forEach(id => expect(entradaVisible(id, 'equipo'), id).toBe(true));
  });
  it('los efectos de sonido, la entrada al abrir y la migración siguen siendo del admin', () => {
    ['bSon', 'bIntroModo', 'bIntro', 'bImportar', 'bExportar', '', undefined].forEach(id =>
      expect(entradaVisible(id, 'equipo'), String(id)).toBe(false));
  });
  it('el admin las tiene todas', () => {
    ['bTema', 'bSon', 'bImportar', 'bCuenta', 'bSalir', ''].forEach(id => expect(entradaVisible(id, 'admin')).toBe(true));
  });
  it('para el equipo el botón se llama "Mi cuenta"; para el admin, "Más"', () => {
    expect(rotuloMenu('equipo')).toBe('Mi cuenta');
    expect(rotuloMenu(undefined)).toBe('Mi cuenta');
    expect(rotuloMenu('admin')).toBe('Más');
  });
});

describe('Kal.AI (S79)', () => {
  it('una pregunta sobre una pantalla de admin no se le ofrece al equipo; una de Audiencia, sí', () => {
    expect(preguntaVisible({ q: 'x', de: 'rep' }, 'equipo')).toBe(false);
    expect(preguntaVisible({ q: 'x', de: 'aud' }, 'equipo')).toBe(true);
    expect(preguntaVisible({ q: 'x', de: 'preferencias' }, 'equipo')).toBe(false);
    expect(preguntaVisible({ q: 'x', de: 'rep' }, 'admin')).toBe(true);
  });
  it('una que solo ofrece ir a una pantalla de admin sí: la respuesta le sirve igual', () => {
    expect(preguntaVisible({ q: 'x', ir: 'cfg' }, 'equipo')).toBe(true);
    expect(preguntaVisible({ q: 'x' }, 'equipo')).toBe(true);
  });
  it('el recorrido se salta los pasos de vistas que no tiene', () => {
    const pasos = [{ ir: 'home' }, { ir: 'est' }, { ir: 'clientes' }, { tit: 'sin vista' }];
    expect(pasosPermitidos(pasos, 'equipo')).toEqual([{ ir: 'home' }, { ir: 'clientes' }, { tit: 'sin vista' }]);
    expect(pasosPermitidos(pasos, 'admin')).toEqual(pasos);
  });
});

describe('cargaDespachos (2026-11-18): la carga trae los despachos solo para quien abre Despacho', () => {
  it('en B, solo un admin: el equipo no baja los despachos (nombre, RUT y comuna de quien recibe)', () => {
    expect(cargaDespachos('admin', true)).toBe(true);
    expect(cargaDespachos('equipo', true)).toBe(false);
    expect(cargaDespachos(null, true)).toBe(false);   // un rol desconocido cuenta como equipo
  });
  it('en A (solo en el build de pruebas) Despacho lo abre cualquiera: los trae para todos, como siempre', () => {
    expect(cargaDespachos('equipo', false)).toBe(true);
    expect(cargaDespachos('admin', false)).toBe(true);
  });
});
