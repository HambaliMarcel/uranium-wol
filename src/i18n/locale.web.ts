/** `?lang=id` in the browser preview. */
export const locale: 'id' | 'en' = new URLSearchParams(globalThis.location?.search).get('lang') === 'id' ? 'id' : 'en';
