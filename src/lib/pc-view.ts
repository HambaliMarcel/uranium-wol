import type { AppState } from 'uranium-native';

import { t } from '@/i18n';
import { moment } from '@/lib/format';

/** How long "sent" stays up when there is no address to check. */
const SENT_MS = 180_000;
/** How long the first packets take. */
const SEND_MS = 2_500;

export type PcView = {
  word: string;
  detail: string;
  /** What the drawn computer has on its screen. */
  screen: 'dark' | 'busy' | 'boot' | 'booted' | 'sent' | 'clock' | 'count' | 'alert' | 'add';
  /** The cable between the button and the computer. */
  cable: 'still' | 'sending' | 'cut' | 'none';
  control: 'set-up' | 'working' | 'cancel' | 'power' | 'wifi' | 'wake' | 'none';
  /** The step it is at while it works. */
  step: string;
  /** Epoch ms when it began to start. */
  bootedFrom: number;
};

/** Turns the state of the computer into what the first screen shows. `won` is true right after it answered. */
export function viewOf({ pc, settings, lastEvent }: AppState, now: number, won: boolean): PcView {
  const { phase } = pc;
  const goingDown = (phase === 'stopping' || phase === 'restarting') && now < pc.until;
  const booting = phase === 'waking' || (phase === 'restarting' && !goingDown);
  const bootedFrom = phase === 'restarting' ? pc.until : pc.since;
  const problem = pc.problem && (t.problem[pc.problem] ?? t.problem.other);
  const view = (word: string, detail: string, rest: Pick<PcView, 'screen' | 'cable' | 'control'>, step = ''): PcView => ({
    word,
    detail: problem || detail,
    step,
    bootedFrom,
    ...rest,
  });

  if (settings.mac === '') return view(t.state.empty, t.detail.empty, { screen: 'add', cable: 'still', control: 'set-up' });

  if (won) return view(t.state.on, t.detail.on, { screen: 'booted', cable: 'still', control: 'working' }, t.step.answered);

  if (goingDown) return view(t.state[phase], t.detail[phase], { screen: 'count', cable: 'still', control: 'cancel' });

  if (booting) {
    const elapsed = now - bootedFrom;
    const detail = elapsed < pc.expectedMs * 1.4 ? t.detail.usually(pc.expectedMs) : t.detail.longer;
    const step = phase === 'waking' && elapsed < SEND_MS ? t.step.sending : t.step.waiting;
    return view(t.state[phase], detail, { screen: 'boot', cable: 'sending', control: 'working' }, step);
  }

  if (phase === 'stopping') return view(t.state.stopping, t.detail.goingDown, { screen: 'busy', cable: 'none', control: 'none' });

  if (phase === 'on') {
    const detail = pc.bootedAt ? t.detail.onSince(moment(pc.bootedAt)) : t.detail.on;
    return view(t.state.on, detail, { screen: 'clock', ...(settings.hasSecret ? { cable: 'still', control: 'power' } : { cable: 'none', control: 'none' }) });
  }

  // Without the home network nobody can tell whether it is off
  const reach = pc.onLan ? ({ cable: 'still', control: 'wake' } as const) : ({ cable: 'cut', control: 'wifi' } as const);

  if (phase === 'checking') return view(t.state.checking, t.detail.checking, { screen: 'busy', ...reach });

  if (!pc.onLan) return view(t.state.away, t.problem['no-lan'], { screen: 'dark', ...reach });

  if (phase === 'unknown' && lastEvent?.code === 'sent' && now - lastEvent.id < SENT_MS) {
    return view(t.state.sent, t.detail.sent, { screen: 'sent', ...reach });
  }

  return view(t.state[phase], t.detail[phase as 'off' | 'unknown'], { screen: problem ? 'alert' : 'dark', ...reach });
}
