export type Phase = 'checking' | 'off' | 'waking' | 'on' | 'stopping' | 'restarting' | 'unknown';

export type Pc = {
  phase: Phase;
  /** Epoch ms when this phase began. */
  since: number;
  /** waking: when it gives up. stopping, restarting: when the computer goes down. */
  until: number;
  /** waking: how long this computer usually takes. */
  expectedMs: number;
  /** 0 when unknown. */
  bootedAt: number;
  host: string;
  /** False when the phone is not on Wi-Fi or Ethernet. */
  onLan: boolean;
  /** Why the last command failed, or an empty string. */
  problem: string;
};

export type Chat = {
  state: 'off' | 'starting' | 'connecting' | 'unlinked' | 'connected' | 'error';
  phone?: string | null;
  qr?: string | null;
  error?: string | null;
  code?: string | null;
  codeError?: string | null;
  codePending?: boolean;
};

export type Word = 'wake' | 'shutdown' | 'restart' | 'status';

export type Settings = {
  name: string;
  mac: string;
  hosts: string[];
  hasSecret: boolean;
  enabled: boolean;
  words: Record<Word, string>;
  allow: string[];
  hasPassphrase: boolean;
  react: boolean;
};

export type Access = { notifications: boolean; battery: boolean; notificationAccess: boolean };

export type LogEntry = {
  id: number;
  action: string;
  source: 'button' | 'whatsapp' | 'notification';
  /** A phone number, a contact name, "self", or empty. */
  from: string;
  ok: boolean;
  code: string;
  detail: string;
  ms: number;
};

export type AppState = {
  pc: Pc;
  chat: Chat;
  settings: Settings;
  access: Access;
  lastEvent: LogEntry | null;
  eventCount: number;
};

export type HostTest = { host: string; ok: boolean; ms?: number; error?: string };

/** Fields that are left out keep their value. Secrets only travel towards the native side. */
export type PcChange = Partial<{ name: string; mac: string; hosts: string[]; secret: string }>;
export type ChatChange = Partial<{
  enabled: boolean;
  words: Record<Word, string>;
  allow: string[];
  passphrase: string;
  react: boolean;
}>;

export type Command = 'shutdown' | 'restart' | 'restart-nic' | 'abort';
export type SystemScreen = 'wifi' | 'battery' | 'notification-access' | 'whatsapp' | 'app';

export interface Uranium {
  getState(): AppState;
  subscribe(listener: (state: AppState) => void): () => void;
  getEvents(): LogEntry[];
  clearEvents(): void;
  wake(): void;
  run(command: Command): void;
  savePc(change: PcChange): void;
  saveChat(change: ChatChange): void;
  testHosts(hosts: string[]): Promise<HostTest[]>;
  setLinking(on: boolean): void;
  pair(phone: string): void;
  unlink(): void;
  open(screen: SystemScreen): void;
}
