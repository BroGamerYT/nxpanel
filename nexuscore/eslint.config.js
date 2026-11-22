import tseslint from 'typescript-eslint';

// Pruefung fuer den Core: die empfohlenen Regeln von typescript-eslint, ohne Stilregeln (Formatierung gibt es hier nicht).
// "error" = bricht die CI ab (echte Fehlerquellen), "warn" = sichtbar, aber ohne Abbruch.
export default tseslint.config(
  { ignores: ['dist/**', 'dist-package/**', 'node_modules/**', 'helper/**'] },
  {
    files: ['src/**/*.ts', 'tests/**/*.ts', 'scripts/**/*.ts'],
    extends: [tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      'no-console': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
);
