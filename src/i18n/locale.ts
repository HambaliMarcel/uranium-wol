import { getLocales } from 'expo-localization';

/** The language of the phone, or the one picked for this app in Android's settings. */
export const locale = getLocales()[0]?.languageCode === 'id' ? 'id' : 'en';
