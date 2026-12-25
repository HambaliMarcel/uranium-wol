import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { uranium, type Chat, type Word } from 'uranium-native';

import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card, Row, ToggleRow } from '@/components/card';
import { confirm } from '@/components/dialog';
import { Field, FieldRow } from '@/components/field';
import { PairingCode } from '@/components/pairing-code';
import { Qr } from '@/components/qr';
import { Notice, Screen, Section } from '@/components/screen';
import { Segmented } from '@/components/segmented';
import { Spinner } from '@/components/spinner';
import { Text } from '@/components/text';
import { t } from '@/i18n';
import { useAppState } from '@/lib/app-state';
import { chatBadge } from '@/lib/chat-badge';
import { askForNotifications } from '@/lib/notifications';
import { PAGE, space, useTheme } from '@/theme';

const WORDS: Word[] = ['wake', 'status', 'restart', 'shutdown'];

export default function WhatsApp() {
  const { settings, chat, access } = useAppState();

  // WhatsApp is only asked for a linking code while this screen is open
  const linkable = settings.enabled && chat.state === 'unlinked';
  useFocusEffect(
    useCallback(() => {
      if (!linkable) return;
      uranium.setLinking(true);
      return () => uranium.setLinking(false);
    }, [linkable]),
  );

  const enable = (enabled: boolean) => {
    uranium.saveChat({ enabled });
    if (enabled && !access.notifications) askForNotifications();
  };

  return (
    <Screen title={t.whatsapp.title}>
      <Card>
        <ToggleRow title={t.whatsapp.enable} detail={t.whatsapp.enableHelp} value={settings.enabled} onChange={enable} />
        {settings.enabled && chat.state !== 'unlinked' && <Account chat={chat} />}
        {settings.enabled && !(access.battery && access.notifications) && (
          <Row icon="shield" tone="warn" title={t.home.access} detail={t.home.accessDetail} onPress={() => router.push('/settings/access')} />
        )}
      </Card>
      {linkable && <Notice>{t.whatsapp.risk}</Notice>}
      {settings.enabled && chat.phone && <Unlink />}
      {linkable && <Link chat={chat} />}
      <Commands />
      <Card>
        <ToggleRow title={t.whatsapp.react} detail={t.whatsapp.reactHelp} value={settings.react} onChange={(react) => uranium.saveChat({ react })} />
        <ToggleRow title={t.whatsapp.fallback} detail={t.whatsapp.fallbackHelp} value={access.notificationAccess} onChange={() => uranium.open('notification-access')} />
      </Card>
    </Screen>
  );
}

function Account({ chat }: { chat: Chat }) {
  return (
    <Row
      icon="phone"
      title={chat.phone ? `+${chat.phone}` : t.whatsapp.account}
      detail={chat.error ? t.whatsapp.error[chat.error] ?? chat.error : undefined}
      right={<Badge {...chatBadge(chat.state)} />}
    />
  );
}

function Unlink() {
  const unlink = async () => {
    if (await confirm(t.confirm.unlink, t.whatsapp.unlink)) uranium.unlink();
  };
  return <Button kind="danger" icon="unlink" label={t.whatsapp.unlink} onPress={unlink} />;
}

function Link({ chat }: { chat: Chat }) {
  const [elsewhere, setElsewhere] = useState(0);
  return (
    <Section title={t.whatsapp.link} help={chat.error ? t.whatsapp.error[chat.error] : undefined}>
      <Segmented options={[t.whatsapp.here, t.whatsapp.elsewhere]} selected={elsewhere} onSelect={setElsewhere} />
      {elsewhere ? <LinkByQr chat={chat} /> : <LinkByCode chat={chat} />}
    </Section>
  );
}

function LinkByCode({ chat }: { chat: Chat }) {
  const [phone, setPhone] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [copied, setCopied] = useState(false);
  const [again, setAgain] = useState(false);

  const getCode = () => {
    const digits = phone.replace(/\D/g, '');
    const wrong = digits.length < 8 || digits.startsWith('0');
    setInvalid(wrong);
    if (wrong) return;
    setCopied(false);
    setAgain(false);
    uranium.pair(digits);
  };
  const copy = async (code: string) => {
    await Clipboard.setStringAsync(code.replace('-', ''));
    setCopied(true);
  };

  // Codes run out, and numbers get mistyped
  if (chat.code && !again) {
    return (
      <>
        <Text tone="muted">{t.whatsapp.codeSteps}</Text>
        <PairingCode code={chat.code} />
        <View style={styles.pair}>
          <View style={styles.half}><Button icon={copied ? 'check' : 'copy'} label={copied ? t.whatsapp.copied : t.whatsapp.copy} onPress={() => copy(chat.code!)} /></View>
          <View style={styles.half}><Button kind="primary" label={t.whatsapp.openApp} onPress={() => uranium.open('whatsapp')} /></View>
        </View>
        <Button label={t.whatsapp.newCode} onPress={() => setAgain(true)} />
      </>
    );
  }
  return (
    <>
      <Field
        code
        label={t.whatsapp.phone}
        value={phone}
        onChange={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        error={invalid ? t.whatsapp.phoneError : chat.codeError ? t.whatsapp.codeFailed : undefined}
      />
      <Button kind="primary" label={chat.codePending ? t.whatsapp.gettingCode : t.whatsapp.getCode} busy={chat.codePending} onPress={getCode} />
    </>
  );
}

function LinkByQr({ chat }: { chat: Chat }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  if (!chat.qr) {
    return (
      <View style={styles.wait}>
        <Spinner color={theme.accent} />
        <Text tone="muted">{t.whatsapp.qrWait}</Text>
      </View>
    );
  }
  return (
    <>
      <Text tone="muted">{t.whatsapp.qrSteps}</Text>
      <Qr text={chat.qr} label={t.whatsapp.qrSteps} size={Math.min(width - 2 * (PAGE + space.l), 300)} />
    </>
  );
}

function Commands() {
  const { settings } = useAppState();
  const [words, setWords] = useState(settings.words);
  const [allow, setAllow] = useState(settings.allow.join('\n'));
  const [passphrase, setPassphrase] = useState('');
  const [saved, setSaved] = useState(false);

  const edit = <T,>(set: (value: T) => void) => (value: T) => {
    setSaved(false);
    set(value);
  };
  const save = () => {
    uranium.saveChat({
      words: Object.fromEntries(WORDS.map((word) => [word, words[word].trim().split(/\s+/)[0]])) as Record<Word, string>,
      allow: allow.split(/[\n,]/).map((line) => line.replace(/\D/g, '')).filter((digits) => digits.length >= 8),
      ...(passphrase.trim() && { passphrase }),
    });
    setPassphrase('');
    setSaved(true);
  };

  return (
    <Section title={t.whatsapp.commands} help={t.whatsapp.commandsHelp}>
      <Card>
        {WORDS.map((word) => (
          <FieldRow key={word} label={t.whatsapp.word[word]} value={words[word]} onChange={edit((value: string) => setWords({ ...words, [word]: value }))} maxLength={40} />
        ))}
      </Card>
      <Field
        code
        label={t.whatsapp.passphrase}
        value={passphrase}
        onChange={edit(setPassphrase)}
        maxLength={80}
        help={settings.hasPassphrase ? `${t.whatsapp.passphraseSaved} ${t.whatsapp.passphraseUse(words.shutdown)}` : t.whatsapp.passphraseMissing}
      />
      <Field code multiline keyboardType="phone-pad" label={t.whatsapp.allow} value={allow} onChange={edit(setAllow)} help={t.whatsapp.allowHelp} />
      <Button kind="primary" icon={saved ? 'check' : undefined} label={t.save} onPress={save} />
    </Section>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  wait: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.m, minHeight: 120 },
});
