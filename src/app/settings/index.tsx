import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';

import { Badge } from '@/components/badge';
import { Card, Row } from '@/components/card';
import { Screen } from '@/components/screen';
import { t } from '@/i18n';
import { useAppState } from '@/lib/app-state';
import { chatBadge } from '@/lib/chat-badge';

const SOURCE = 'https://github.com/HambaliMarcel/uranium-wol';

export default function Settings() {
  const { settings, chat, access } = useAppState();
  const allowed = access.battery && access.notifications;
  return (
    <Screen title={t.settings}>
      <Card>
        <Row icon="computer" title={settings.name || t.computer.title} detail={settings.mac || t.action.setUp} onPress={() => router.push('/settings/computer')} />
        <Row icon="chat" title={t.whatsapp.title} right={<Badge {...chatBadge(chat.state)} />} onPress={() => router.push('/settings/whatsapp')} />
        {settings.enabled && (
          <Row
            icon="shield"
            title={t.access.title}
            right={<Badge tone={allowed ? 'ok' : 'warn'} label={allowed ? t.access.allowed : t.access.missing} />}
            onPress={() => router.push('/settings/access')}
          />
        )}
      </Card>
      <Card>
        <Row
          icon="info"
          title={t.about.source}
          detail={t.about.version(Constants.expoConfig?.version ?? '')}
          arrow="open"
          onPress={() => Linking.openURL(SOURCE)}
        />
      </Card>
    </Screen>
  );
}
