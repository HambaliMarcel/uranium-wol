import type { LogEntry } from 'uranium-native';

import type { IconName } from '@/components/icon';
import { t } from '@/i18n';
import { moment } from '@/lib/format';
import type { Tone } from '@/theme';

const ICONS: Record<string, IconName> = {
  wake: 'power',
  shutdown: 'power',
  restart: 'restart',
  'restart-nic': 'lan',
  status: 'info',
  link: 'unlink',
};

/** One activity entry in words. */
export function describe(entry: LogEntry): { icon: IconName; tone: Tone; result: string; by: string; brief: string } {
  const refused = !entry.ok && /denied|missing|locked|late/.test(entry.code);
  const action = t.log.action[entry.action] ?? entry.action;
  return {
    icon: refused ? 'lock' : entry.code === 'cancelled' ? 'close' : entry.ok ? ICONS[entry.action] ?? 'info' : 'error',
    tone: refused ? 'warn' : entry.ok ? 'neutral' : 'danger',
    result: (t.log.result[entry.code] ?? t.log.result.other)(action, entry.ms),
    by: t.log.by(entry.source, entry.from),
    brief: `${moment(entry.id)}, ${t.log.via[entry.source]}`,
  };
}
