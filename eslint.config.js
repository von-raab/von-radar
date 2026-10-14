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
    files: ['*.config.js', '*.config.mjs', 'pruebas/**', 'scripts/**', 'importador/**'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Las funciones que se pasan a enRadar() corren dentro del módulo del Radar, donde P,
    // tramoDe, CFG, etc. sí existen: desde acá ESLint no puede verlas.
    files: ['pruebas/**'],
    rules: { 'no-undef': 'off' },
  },
];
