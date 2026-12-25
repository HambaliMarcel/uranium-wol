const { defineConfig, globalIgnores } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  globalIgnores(['dist/', '.expo/', 'whatsapp/node_modules/', 'modules/uranium-native/android/']),
  expo,
  {
    files: ['whatsapp/**/*.js', 'scripts/**/*.js', '*.config.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { require: 'readonly', module: 'writable', process: 'readonly', Buffer: 'readonly', __dirname: 'readonly', __filename: 'readonly', console: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', AbortSignal: 'readonly' },
    },
    rules: { 'import/no-unresolved': 'off' },
  },
  { files: ['test/**/*.mjs'], languageOptions: { globals: { Buffer: 'readonly' } } },
]);
