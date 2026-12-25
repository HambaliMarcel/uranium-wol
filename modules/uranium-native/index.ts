import { requireNativeModule } from 'expo';

import type { Uranium } from './types';

export * from './types';

/** JSON goes over the bridge. The Kotlin side is in UraniumNativeModule.kt. */
type Native = {
  addListener(event: 'onChange', listener: (event: { state: string }) => void): { remove(): void };
  getState(): string;
  getEvents(): string;
  clearEvents(): void;
  wake(): void;
  run(command: string): void;
  savePc(change: string): void;
  saveChat(change: string): Promise<void>;
  testHosts(hosts: string): Promise<string>;
  setLinking(on: boolean): void;
  pair(phone: string): void;
  unlink(): void;
  open(screen: string): void;
};

const native = requireNativeModule<Native>('UraniumNative');

export const uranium: Uranium = {
  getState: () => JSON.parse(native.getState()),
  subscribe: (listener) => {
    const subscription = native.addListener('onChange', (event) => listener(JSON.parse(event.state)));
    return () => subscription.remove();
  },
  getEvents: () => JSON.parse(native.getEvents()),
  clearEvents: () => native.clearEvents(),
  wake: () => native.wake(),
  run: (command) => native.run(command),
  savePc: (change) => native.savePc(JSON.stringify(change)),
  saveChat: (change) => void native.saveChat(JSON.stringify(change)),
  testHosts: async (hosts) => JSON.parse(await native.testHosts(JSON.stringify(hosts))),
  setLinking: (on) => native.setLinking(on),
  pair: (phone) => native.pair(phone),
  unlink: () => native.unlink(),
  open: (screen) => native.open(screen),
};
