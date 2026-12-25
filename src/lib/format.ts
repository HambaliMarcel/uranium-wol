import { locale, t } from '@/i18n';

export const time = (ms: number) => new Date(ms).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });

/** Without AM or PM, the way a computer shows it on its lock screen. */
export const wallClock = (ms: number) => time(ms).replace(/\s*[AP]M$/i, '');

export function day(ms: number) {
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(new Date(ms))) / 86_400_000);
  if (days === 0) return t.log.today;
  if (days === 1) return t.log.yesterday;
  return new Date(ms).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
}

/** "08.12" today, "Kemarin, 08.12" or "Senin 4 Mei, 08.12" before that. */
export const moment = (ms: number) => (day(ms) === t.log.today ? time(ms) : `${day(ms)}, ${time(ms)}`);

export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
