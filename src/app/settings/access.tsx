import { uranium } from 'uranium-native';

import { Badge } from '@/components/badge';
import { Card, Row } from '@/components/card';
import { Screen } from '@/components/screen';
import { Text } from '@/components/text';
import { t } from '@/i18n';
import { useAppState } from '@/lib/app-state';
import { askForNotifications } from '@/lib/notifications';

export default function Access() {
  const { access } = useAppState();
  const state = (granted: boolean, ask: () => void) => ({
    right: <Badge tone={granted ? 'ok' : 'warn'} label={granted ? t.access.allowed : t.access.allow} />,
    onPress: granted ? undefined : ask,
  });
  return (
    <Screen title={t.access.title}>
      <Text tone="muted">{t.access.intro}</Text>
      <Card>
        <Row icon="bell" title={t.access.notifications} detail={t.access.notificationsHelp} {...state(access.notifications, askForNotifications)} />
        <Row icon="battery" title={t.access.battery} detail={t.access.batteryHelp} {...state(access.battery, () => uranium.open('battery'))} />
      </Card>
    </Screen>
  );
}
