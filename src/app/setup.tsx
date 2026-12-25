import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { uranium } from 'uranium-native';

import { Button } from '@/components/button';
import { Card, Row } from '@/components/card';
import { Notice, Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { t } from '@/i18n';
import { useAppState } from '@/lib/app-state';
import { readSetup } from '@/lib/setup-link';
import { space } from '@/theme';

/** Opened by a `uraniumwol://setup` link. Any app or web page can send one, so nothing is saved before a tap. */
export default function Setup() {
  const { settings } = useAppState();
  const { d } = useLocalSearchParams<{ d?: string }>();
  const found = readSetup(d);

  if (!found) {
    return (
      <Screen title={t.setup.title}>
        <Text>{t.setup.broken}</Text>
        <Button label={t.back} onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const save = () => {
    uranium.savePc(found);
    router.replace('/');
  };

  return (
    <Screen title={t.setup.title}>
      <Notice>{settings.mac ? `${t.setup.replace(settings.name)} ${t.setup.intro}` : t.setup.intro}</Notice>
      <Card>
        <Row icon="computer" title={found.name} detail={found.mac} />
        {found.hosts.map((host) => <Row key={host} icon="lan" title={host} />)}
      </Card>
      <View style={styles.actions}>
        <Button kind="primary" label={t.setup.use} onPress={save} />
        <Button label={t.cancel} onPress={() => router.replace('/')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ actions: { gap: space.m } });
