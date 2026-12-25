import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { uranium, type HostTest } from 'uranium-native';

import { Button } from '@/components/button';
import { Card, Row } from '@/components/card';
import { confirm } from '@/components/dialog';
import { Field } from '@/components/field';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { t } from '@/i18n';
import { useAppState } from '@/lib/app-state';
import { isHost, isMac, isSecret, readSetupLink } from '@/lib/setup-link';
import { space } from '@/theme';

const lines = (text: string) => text.split(/[\n,]/).map((line) => line.trim()).filter(Boolean);

export default function Computer() {
  const { settings } = useAppState();
  const [name, setName] = useState(settings.name);
  const [mac, setMac] = useState(settings.mac);
  const [hosts, setHosts] = useState(settings.hosts.join('\n'));
  const [secret, setSecret] = useState('');
  const [checked, setChecked] = useState(false);
  const [pasteFailed, setPasteFailed] = useState(false);
  const [results, setResults] = useState<HostTest[] | 'busy'>([]);

  const wrongHost = lines(hosts).find((host) => !isHost(host));
  const errors = {
    mac: isMac(mac) ? undefined : t.computer.macError,
    hosts: wrongHost && t.computer.hostsError(wrongHost),
    secret: secret && !isSecret(secret) ? t.computer.secretError : undefined,
  };

  const paste = async () => {
    const found = readSetupLink(await Clipboard.getStringAsync());
    setPasteFailed(!found);
    if (!found) return;
    setName(found.name);
    setMac(found.mac);
    setHosts(found.hosts.join('\n'));
    setSecret(found.secret);
  };

  const test = async () => {
    setResults('busy');
    setResults(await uranium.testHosts(lines(hosts)));
  };

  const save = () => {
    setChecked(true);
    if (errors.mac || errors.hosts || errors.secret) return;
    uranium.savePc({
      name: name.trim() || t.computer.title,
      mac: mac.trim().toUpperCase(),
      hosts: lines(hosts),
      ...(secret && { secret: secret.trim().toLowerCase() }),
    });
    router.back();
  };

  const restartNetwork = async () => {
    if (!(await confirm(t.confirm.network(settings.name), t.action.restart))) return;
    uranium.run('restart-nic');
    router.dismissTo('/');
  };

  return (
    <Screen title={t.computer.title}>
      <View style={styles.group}>
        <Button icon="paste" label={t.computer.paste} onPress={paste} />
        <Text kind="small" tone={pasteFailed ? 'danger' : 'muted'}>{pasteFailed ? t.computer.pasteNone : t.computer.pasteHelp}</Text>
      </View>
      <Field label={t.computer.name} value={name} onChange={setName} maxLength={40} />
      <Field code autoCapitalize="characters" label={t.computer.mac} value={mac} onChange={setMac} help={t.computer.macHelp} error={checked ? errors.mac : undefined} />
      <View style={styles.group}>
        <Field code multiline label={t.computer.hosts} value={hosts} onChange={setHosts} help={t.computer.hostsHelp} error={checked ? errors.hosts : undefined} />
        {lines(hosts).length > 0 && <Button icon="lan" label={t.computer.test} busy={results === 'busy'} disabled={Boolean(errors.hosts)} onPress={test} />}
        {results !== 'busy' && results.length > 0 && (
          <Card>
            {results.map(({ host, ok, ms, error }) => (
              <Row key={host} icon={ok ? 'check' : 'close'} tone={ok ? 'ok' : 'danger'} title={host} detail={ok ? t.computer.answered(ms ?? 0) : error} />
            ))}
          </Card>
        )}
      </View>
      <Field
        code
        label={t.computer.secret}
        value={secret}
        onChange={setSecret}
        help={settings.hasSecret ? t.computer.secretSaved : t.computer.secretHelp}
        error={checked ? errors.secret : undefined}
      />
      <Button kind="primary" label={t.save} onPress={save} />
      {settings.hasSecret && settings.hosts.length > 0 && (
        <Card>
          <Row icon="lan" title={t.computer.network} detail={t.computer.networkHelp} onPress={restartNetwork} />
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ group: { gap: space.m } });
