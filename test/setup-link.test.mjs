import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isHost, isMac, readSetupLink } from '@/lib/setup-link';

const good = { name: 'Studio', mac: '00:00:5e:00:53:af', hosts: ['192.168.0.20:8750', '100.64.0.7:8750'], secret: 'AB'.repeat(32) };
const link = (data) => `uraniumwol://setup?d=${Buffer.from(JSON.stringify(data)).toString('base64url')}`;

test('reads the link the agent prints', () => {
  assert.deepEqual(readSetupLink(`  ${link(good)}\n`), { ...good, mac: '00:00:5E:00:53:AF', secret: 'ab'.repeat(32) });
});

test('refuses a link with anything out of place', () => {
  const broken = [
    { mac: 'nope' },
    { secret: 'ab' },
    { hosts: 'http://example.com' },
    { hosts: ['http://example.com/path'] },
    { hosts: ['user@example.com'] },
    { hosts: Array(9).fill('10.0.0.1') },
    { name: 7 },
  ];
  for (const change of broken) assert.equal(readSetupLink(link({ ...good, ...change })), null, JSON.stringify(change));
  for (const text of ['', 'uraniumwol://setup?d=', 'https://example.com/?d=abc', `${link(good)} and more`]) assert.equal(readSetupLink(text), null, text);
});

test('keeps names short', () => {
  assert.equal(readSetupLink(link({ ...good, name: 'x'.repeat(400) })).name.length, 40);
});

test('knows an address when it sees one', () => {
  for (const mac of ['00:00:5e:00:53:af', '00-00-5E-00-53-AF', ' 00:00:5e:00:53:af ']) assert.ok(isMac(mac), mac);
  for (const mac of ['00005e0053af', '00:00:5e:00:53', '00:00:5e:00:53:ag']) assert.ok(!isMac(mac), mac);
  for (const host of ['192.168.0.20', '192.168.0.20:8750', 'http://studio.local:8750/', '[fd7a::1]:8750']) assert.ok(isHost(host), host);
  for (const host of ['', 'a b', 'host/path', 'host:port']) assert.ok(!isHost(host), host);
});
