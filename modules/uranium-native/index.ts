import { requireNativeModule } from 'expo';

export type WolSettings = {
  mac: string;
  targets: string;
  trigger: string;
  sender: string;
};

export type WolLogEntry = {
  t: number;
  source: string;
  message: string;
  ok: boolean;
};

export type NodeInfo = {
  port: number;
  token: string;
  enabled: boolean;
  startError: string | null;
};

interface UraniumNativeType {
  getSettings(): WolSettings;
  saveSettings(mac: string, targets: string, trigger: string, sender: string): void;
  sendMagicPacket(): Promise<number>;
  isListenerEnabled(): boolean;
  openListenerSettings(): void;
  openAppInfo(): void;
  startNode(): void;
  getNodeInfo(): NodeInfo;
  isIgnoringBatteryOptimizations(): boolean;
  requestIgnoreBatteryOptimizations(): void;
  getLog(): WolLogEntry[];
  clearLog(): void;
}

export default requireNativeModule<UraniumNativeType>('UraniumNative');
