import { useSyncExternalStore } from 'react';

import { uranium, type AppState } from 'uranium-native';

let current = uranium.getState();
const listeners = new Set<() => void>();

uranium.subscribe((next) => {
  current = next;
  listeners.forEach((listener) => listener());
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The latest state from the native side. It pushes changes, so nothing here polls. */
export const useAppState = (): AppState => useSyncExternalStore(subscribe, () => current, () => current);
