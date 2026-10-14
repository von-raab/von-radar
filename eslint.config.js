import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'dist-test/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser } },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': 'warn',
      // Todo acceso a localStorage va en try/catch y, si falla, no hay nada que hacer: el
      // catch vacío es a propósito (ver CLAUDE.md). Los demás bloques vacíos siguen siendo error.
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    // calculo/ es lógica pura (PRD fase 2, §4): no depende de ui/, vistas/, datos/ ni main.js, y
    // no toca el DOM ni el navegador. Lo que necesite de afuera lo recibe por parámetro.
    files: ['src/calculo/**/*.js'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        group: ['**/ui', '**/ui/**', '**/vistas', '**/vistas/**', '**/datos', '**/datos/**', '**/main.js'],
        message: 'calculo/ no depende de ui/, vistas/, datos/ ni main.js: recibe lo que necesita por parámetro.',
      }] }],
      'no-restricted-globals': ['error',
        ...['document', 'window', 'localStorage', 'sessionStorage', 'navigator', 'fetch'].map((name) => ({
          name, message: 'calculo/ es lógica pura: sin DOM, sin navegador y sin red.',
        }))],
    },
  },
  {
    // corren en Node: configuración, E2E, scripts, importador y los tests unitarios de src/ (Vitest)
    files: ['*.config.js', '*.config.mjs', 'pruebas/**', 'scripts/**', 'importador/**', 'src/**/*.test.js'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Las funciones que se pasan a enRadar() corren dentro del módulo del Radar, donde P,
    // tramoDe, CFG, etc. sí existen: desde acá ESLint no puede verlas.
    files: ['pruebas/**'],
    rules: { 'no-undef': 'off' },
  },
];
