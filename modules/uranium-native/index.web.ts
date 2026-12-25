/*
 * A pretend phone for `npm run preview`, so the screens can be worked on in a browser. It never reaches the APK.
 *
 *   ?scene=off|waking|on|stopping|failed|no-wifi|empty|no-address|broken   ?link=unlinked|code|qr
 */
import type { AppState, LogEntry, Uranium } from './types';

export * from './types';

const query = new URLSearchParams(globalThis.location?.search);
const scene = query.get('scene') ?? 'off';
const link = query.get('link') ?? 'connected';
const now = Date.now();
const MINUTE = 60_000;

let events: LogEntry[] = [
  { id: now - 12 * MINUTE, action: 'wake', source: 'whatsapp', from: '6281234567890', ok: true, code: 'on', detail: '192.168.0.20:8750', ms: 48_000 },
  { id: now - 95 * MINUTE, action: 'shutdown', source: 'whatsapp', from: '6281234567890', ok: true, code: 'off', detail: '', ms: 41_000 },
  { id: now - 98 * MINUTE, action: 'shutdown', source: 'whatsapp', from: '6281234567890', ok: false, code: 'denied-passphrase', detail: '', ms: 0 },
  {
    id: now - 26 * 60 * MINUTE, action: 'wake', source: 'button', from: '', ok: false, code: 'no-answer', ms: 181_000,
    detail: '192.168.0.20:8750  no answer in time\n192.168.0.21:8750  No route to host',
  },
  { id: now - 27 * 60 * MINUTE, action: 'wake', source: 'notification', from: 'Budi', ok: true, code: 'already-on', detail: '192.168.0.20:8750', ms: 1300 },
];
if (scene === 'empty') events = [];

let state: AppState = {
  pc: { phase: 'off', since: now, until: 0, expectedMs: 52_000, bootedAt: 0, host: '', onLan: scene !== 'no-wifi', problem: '' },
  chat: { state: 'connected', phone: '6285550123456' },
  settings: {
    name: 'Uranium', mac: '3C:52:82:4F:10:AB', hosts: ['192.168.0.20:8750', '192.168.0.21:8750', '100.64.0.7:8750'], hasSecret: true,
    enabled: true, words: { wake: '/wake', shutdown: '/shutdown', restart: '/restart', status: '/status' }, allow: ['6281234567890'],
    hasPassphrase: true, react: true,
  },
  access: { notifications: true, battery: true, notificationAccess: false },
  lastEvent: events[0] ?? null,
  eventCount: events.length,
};

const listeners = new Set<(state: AppState) => void>();
function set(change: Partial<AppState>) {
  state = { ...state, ...change, lastEvent: events[0] ?? null, eventCount: events.length };
  listeners.forEach((listener) => listener(state));
}
const pc = (change: Partial<AppState['pc']>) => set({ pc: { ...state.pc, problem: '', since: Date.now(), ...change } });
const log = (action: string, code: string, ok = true, ms = 0) =>
  (events = [{ id: Date.now(), action, source: 'button', from: '', ok, code, detail: '192.168.0.20:8750', ms }, ...events]);

let timer: ReturnType<typeof setTimeout>;
function boot(ms: number) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    log('wake', 'on', true, ms);
    pc({ phase: 'on', bootedAt: Date.now() - 4000 });
  }, ms);
}

const scenes: Record<string, () => void> = {
  waking: () => pc({ phase: 'waking', since: now - 24_000 }),
  winning: () => (pc({ phase: 'waking', since: now - 45_000 }), boot(3000)),
  on: () => pc({ phase: 'on', bootedAt: now - 194 * MINUTE }),
  stopping: () => pc({ phase: 'stopping', until: now + 27_000 }),
  failed: () => pc({ phase: 'off', problem: 'no-answer' }),
  'no-address': () => set({ pc: { ...state.pc, phase: 'unknown' }, settings: { ...state.settings, hosts: [], hasSecret: false } }),
  empty: () => set({ pc: { ...state.pc, phase: 'unknown' }, chat: { state: 'off' }, settings: { ...state.settings, name: '', mac: '', hosts: [], hasSecret: false, hasPassphrase: false, enabled: false, allow: [] } }),
  broken: () => set({ chat: { state: 'error', error: 'replaced' }, access: { notifications: true, battery: false, notificationAccess: false } }),
};
scenes[scene]?.();
if (link !== 'connected') {
  set({ chat: { state: 'unlinked', code: link === 'code' ? 'K7QP-3M9X' : null, qr: '2@Xq0Zb9T1hJwq8yV3mN5rL7sK2dF4gH6jP8tR0uW1eY3iO5aS7,Qm9vZGVkQnlBUHJldGVuZFBob25lRm9yVGhlUHJldmlldw==,c2FtcGxlIGlkZW50aXR5IGtleSBmb3IgcHJldmlldw==,1' }, settings: { ...state.settings, hasPassphrase: false } });
}

export const uranium: Uranium = {
  getState: () => state,
  subscribe: (listener) => (listeners.add(listener), () => listeners.delete(listener)),
  getEvents: () => events,
  clearEvents: () => ((events = []), set({})),
  wake: () => {
    pc({ phase: 'waking', expectedMs: 9000 });
    boot(8000);
  },
  run: (command) => {
    clearTimeout(timer);
    if (command === 'abort') log(state.pc.phase === 'restarting' ? 'restart' : 'shutdown', 'cancelled');
    if (command === 'restart-nic') log(command, 'done');
    if (command === 'abort' || command === 'restart-nic') return pc({ phase: 'on', bootedAt: now - 194 * MINUTE });
    const until = Date.now() + 30_000;
    pc({ phase: command === 'restart' ? 'restarting' : 'stopping', until });
  },
  savePc: ({ secret, ...change }) => set({ settings: { ...state.settings, ...change, hasSecret: state.settings.hasSecret || Boolean(secret) } }),
  saveChat: ({ passphrase, ...change }) =>
    set({
      settings: { ...state.settings, ...change, hasPassphrase: state.settings.hasPassphrase || Boolean(passphrase) },
      chat: change.enabled === undefined ? state.chat : { state: change.enabled ? 'unlinked' : 'off' },
    }),
  testHosts: async (hosts) => hosts.map((host, i) => (i === 1 ? { host, ok: false, error: 'No route to host' } : { host, ok: true, ms: 18 + i * 37 })),
  setLinking: () => {},
  pair: () => {
    set({ chat: { ...state.chat, codePending: true } });
    setTimeout(() => set({ chat: { ...state.chat, codePending: false, code: 'K7QP-3M9X' } }), 1200);
  },
  unlink: () => set({ chat: { state: 'unlinked' } }),
  open: (screen) => console.log(`open ${screen}`),
};
