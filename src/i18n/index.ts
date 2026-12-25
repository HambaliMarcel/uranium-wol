import { en, type Strings } from './en';
import { id } from './id';
import { locale } from './locale';

export { locale };
export const t: Strings = locale === 'id' ? id : en;
