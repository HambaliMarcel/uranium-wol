/* Lets Node run the app's own modules: its `@/` alias, imports without an extension, and a phone set to English. */
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';

const source = new URL('../src/', import.meta.url);
const phone = 'data:text/javascript,export const getLocales = () => [{ languageCode: "en" }]';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'expo-localization') return { url: phone, shortCircuit: true };
    const base = specifier.startsWith('@/') ? new URL(specifier.slice(2), source) : specifier.startsWith('.') && new URL(specifier, context.parentURL);
    const file = base && ['', '.ts', '/index.ts'].map((end) => base.href + end).find((url) => /\.\w+$/.test(url) && existsSync(new URL(url)));
    if (!file) return next(specifier, context);
    return { url: file, format: file.endsWith('.ts') ? 'module-typescript' : undefined, shortCircuit: true };
  },
});
