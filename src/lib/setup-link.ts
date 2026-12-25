import type { PcChange } from 'uranium-native';

const MAC = /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i;
const HOST = /^(?:http:\/\/)?(?:\[[0-9a-f:]+\]|[a-z0-9._-]+)(?::\d{1,5})?\/?$/i;
const SECRET = /^[0-9a-f]{64}$/i;

export const isMac = (text: string) => MAC.test(text.trim());
export const isHost = (text: string) => HOST.test(text.trim());
export const isSecret = (text: string) => SECRET.test(text.trim());

/** Reads what `uranium_agent.py link` prints. Anything can open this app with a link, so every field is checked. */
export function readSetup(data: string | undefined): Required<PcChange> | null {
  try {
    const base64 = (data ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const { name, mac, hosts, secret } = JSON.parse(atob(base64));
    if (typeof name !== 'string' || !isMac(mac) || !isSecret(secret)) return null;
    if (!Array.isArray(hosts) || hosts.length > 8 || !hosts.every((host) => typeof host === 'string' && isHost(host))) return null;
    return { name: name.trim().slice(0, 40), mac: mac.toUpperCase(), hosts, secret: secret.toLowerCase() };
  } catch {
    return null;
  }
}

export function readSetupLink(text: string) {
  const match = /^\s*uraniumwol:\/\/setup\?d=([\w-]+)\s*$/.exec(text);
  return match ? readSetup(match[1]) : null;
}
