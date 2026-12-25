import type { Chat } from 'uranium-native';

import { t } from '@/i18n';
import type { Tone } from '@/theme';

const TONES: Record<Chat['state'], Tone> = { off: 'neutral', starting: 'info', connecting: 'info', unlinked: 'warn', connected: 'ok', error: 'danger' };

/** The state of the WhatsApp link, as a badge. */
export const chatBadge = (state: Chat['state']) => ({
  label: t.whatsapp.state[state],
  tone: TONES[state],
  live: state === 'starting' || state === 'connecting',
});
