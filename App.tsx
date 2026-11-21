import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Dimensions,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import UraniumNative, { WolLogEntry, WolSettings } from './modules/uranium-native';

type ButtonState = 'idle' | 'sending' | 'ok' | 'error';

type WaState = 'starting' | 'connecting' | 'need-link' | 'connected' | 'error';

type WaStatus = {
  state: WaState;
  qr: { size: number; rows: string[] } | null;
  pairingCode: string | null;
  me: string | null;
  error: string | null;
  config: WolSettings & {
    pcUrls: string;
    triggerShutdown: string;
    triggerRestart: string;
    pcSecretSet: boolean;
    shutdownPassSet: boolean;
  };
  log: WolLogEntry[];
  node: string;
};

type PcResult = { ok: boolean; status: number; message: string };

type PcForm = {
  pcUrls: string;
  triggerShutdown: string;
  triggerRestart: string;
  pcSecret: string;
  shutdownPass: string;
};

function formatTime(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

async function nodeRequest<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<T> {
  const info = UraniumNative.getNodeInfo();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`http://127.0.0.1:${info.port}${path}`, {
      method,
      headers: { 'x-token': info.token, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

function phoneFromJid(jid: string | null): string {
  if (!jid) return '';
  return '+' + jid.split('@')[0].split(':')[0];
}

export default function App() {
  const [btn, setBtn] = useState<ButtonState>('idle');
  const [btnMsg, setBtnMsg] = useState('');
  const [listening, setListening] = useState(false);
  const [nativeLog, setNativeLog] = useState<WolLogEntry[]>([]);
  const [settings, setSettings] = useState<WolSettings>(() => UraniumNative.getSettings());
  const [showSettings, setShowSettings] = useState(false);
  const [saved, setSaved] = useState(false);
  const [wa, setWa] = useState<WaStatus | null>(null);
  const [waDown, setWaDown] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [pairBusy, setPairBusy] = useState(false);
  const [pairError, setPairError] = useState('');
  const [batteryOk, setBatteryOk] = useState(true);
  const [pcForm, setPcForm] = useState<PcForm>({
    pcUrls: '',
    triggerShutdown: '',
    triggerRestart: '',
    pcSecret: '',
    shutdownPass: '',
  });
  const pcFormLoaded = useRef(false);
  const [pcBusy, setPcBusy] = useState<string | null>(null);
  const [pcResult, setPcResult] = useState<{ ok: boolean; text: string } | null>(null);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(() => {
    setListening(UraniumNative.isListenerEnabled());
    setNativeLog(UraniumNative.getLog());
    setBatteryOk(UraniumNative.isIgnoringBatteryOptimizations());
    nodeRequest<WaStatus>('/status')
      .then((s) => {
        setWa(s);
        setWaDown(null);
        if (!pcFormLoaded.current) {
          pcFormLoaded.current = true;
          setPcForm((f) => ({
            ...f,
            pcUrls: s.config.pcUrls,
            triggerShutdown: s.config.triggerShutdown,
            triggerRestart: s.config.triggerRestart,
          }));
        }
      })
      .catch(() => {
        const err = UraniumNative.getNodeInfo().startError;
        setWaDown(err ?? 'Layanan background belum jalan');
      });
  }, []);

  // Start the background WhatsApp service (ask for notification permission first on Android 13+).
  useEffect(() => {
    (async () => {
      try {
        if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
          await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        }
      } catch {
        /* user can still use the app without the permission */
      }
      try {
        UraniumNative.startNode();
      } catch (e) {
        setWaDown(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    const interval = setInterval(refresh, 2500);
    return () => {
      sub.remove();
      clearInterval(interval);
    };
  }, [refresh]);

  const onWake = async () => {
    if (btn === 'sending') return;
    if (resetTimer.current) clearTimeout(resetTimer.current);
    setBtn('sending');
    setBtnMsg('Mengirim sinyal...');
    try {
      const count = await UraniumNative.sendMagicPacket();
      setBtn('ok');
      setBtnMsg(`Terkirim (${count} paket). Tunggu ±1 menit sampai PC nyala.`);
    } catch (e) {
      setBtn('error');
      setBtnMsg(`Gagal: ${e instanceof Error ? e.message : String(e)}`);
    }
    refresh();
    resetTimer.current = setTimeout(() => {
      setBtn('idle');
      setBtnMsg('');
    }, 8000);
  };

  const onSave = async () => {
    UraniumNative.saveSettings(settings.mac, settings.targets, settings.trigger, settings.sender);
    const next = UraniumNative.getSettings();
    setSettings(next);
    try {
      await nodeRequest('/config', 'POST', { ...next, ...pcForm });
      setPcForm((f) => ({ ...f, pcSecret: '', shutdownPass: '' }));
    } catch (e) {
      Alert.alert('Gagal menyimpan', e instanceof Error ? e.message : String(e));
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    refresh();
  };

  const runPc = async (cmd: 'status' | 'restart-nic' | 'restart' | 'shutdown' | 'abort') => {
    if (pcBusy) return;
    setPcBusy(cmd);
    setPcResult(null);
    try {
      const r = await nodeRequest<PcResult>('/pc', 'POST', { cmd });
      setPcResult({ ok: r.ok, text: r.message });
    } catch (e) {
      setPcResult({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setPcBusy(null);
      refresh();
    }
  };

  const confirmPc = (cmd: 'restart' | 'shutdown') => {
    const what = cmd === 'shutdown' ? 'MATIKAN' : 'RESTART';
    Alert.alert(
      `${what} PC Uranium?`,
      cmd === 'shutdown'
        ? 'PC akan mati dalam 30 detik. Untuk menyalakan lagi pakai tombol hijau (Wake-on-LAN).'
        : 'PC akan restart dalam 30 detik.',
      [
        { text: 'Batal', style: 'cancel' },
        { text: what, style: 'destructive', onPress: () => runPc(cmd) },
      ]
    );
  };

  const onPair = async () => {
    setPairBusy(true);
    setPairError('');
    try {
      await nodeRequest('/pair', 'POST', { phone });
      refresh();
    } catch (e) {
      setPairError(e instanceof Error ? e.message : String(e));
    } finally {
      setPairBusy(false);
    }
  };

  const onLogout = async () => {
    try {
      await nodeRequest('/logout', 'POST', {});
    } catch {
      /* ignore */
    }
    refresh();
  };

  const onClearLog = async () => {
    UraniumNative.clearLog();
    try {
      await nodeRequest('/clear-log', 'POST', {});
    } catch {
      /* ignore */
    }
    refresh();
  };

  const log = [...nativeLog, ...(wa?.log ?? [])]
    .sort((a, b) => b.t - a.t)
    .filter((l, i, arr) => arr.findIndex((x) => x.t === l.t && x.source === l.source) === i)
    .slice(0, 30);

  const label =
    btn === 'sending' ? 'MENGIRIM...' : btn === 'ok' ? 'TERKIRIM ✓' : btn === 'error' ? 'GAGAL ✗' : 'NYALAIN\nPC URANIUM';

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Uranium WOL</Text>

        <Pressable
          onPress={onWake}
          style={({ pressed }) => [
            styles.bigButton,
            btn === 'ok' && styles.bigButtonOk,
            btn === 'error' && styles.bigButtonError,
            pressed && styles.bigButtonPressed,
          ]}
        >
          <Text style={styles.bigButtonText}>{label}</Text>
        </Pressable>
        <Text style={styles.btnMsg}>{btnMsg || ' '}</Text>

        <WhatsAppCard
          wa={wa}
          down={waDown}
          trigger={settings.trigger}
          phone={phone}
          setPhone={setPhone}
          pairBusy={pairBusy}
          pairError={pairError}
          onPair={onPair}
          onLogout={onLogout}
        />

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Kontrol PC (lewat WiFi rumah)</Text>
          {wa && !wa.config.pcSecretSet ? (
            <Text style={styles.cardHint}>
              Belum aktif: isi "Secret PC" di Pengaturan dulu (dikasih Marcelino). Tombol Wake di atas tetap jalan tanpa
              ini.
            </Text>
          ) : null}
          <View style={styles.row}>
            <Pressable
              style={[styles.smallButton, styles.rowItem, pcBusy !== null && styles.disabled]}
              disabled={pcBusy !== null}
              onPress={() => runPc('status')}
            >
              <Text style={styles.smallButtonText}>{pcBusy === 'status' ? '...' : 'Cek PC'}</Text>
            </Pressable>
            <Pressable
              style={[styles.smallButton, styles.rowItem, pcBusy !== null && styles.disabled]}
              disabled={pcBusy !== null}
              onPress={() => runPc('restart-nic')}
            >
              <Text style={styles.smallButtonText}>{pcBusy === 'restart-nic' ? '...' : 'Restart jaringan'}</Text>
            </Pressable>
          </View>
          <View style={styles.row}>
            <Pressable
              style={[styles.dangerButton, styles.rowItem, pcBusy !== null && styles.disabled]}
              disabled={pcBusy !== null}
              onPress={() => confirmPc('restart')}
            >
              <Text style={styles.smallButtonText}>Restart PC</Text>
            </Pressable>
            <Pressable
              style={[styles.dangerButton, styles.rowItem, pcBusy !== null && styles.disabled]}
              disabled={pcBusy !== null}
              onPress={() => confirmPc('shutdown')}
            >
              <Text style={styles.smallButtonText}>Matikan PC</Text>
            </Pressable>
          </View>
          <Pressable
            style={[styles.smallButtonGhost, pcBusy !== null && styles.disabled]}
            disabled={pcBusy !== null}
            onPress={() => runPc('abort')}
          >
            <Text style={styles.smallButtonGhostText}>Batalkan matiin/restart yang lagi jalan</Text>
          </Pressable>
          {pcResult ? (
            <Text style={[styles.pcResult, pcResult.ok ? styles.okText : styles.errorText]}>{pcResult.text}</Text>
          ) : null}
        </View>

        {!batteryOk && (
          <View style={[styles.card, styles.cardWarn]}>
            <Text style={styles.cardTitle}>Biar tetap jalan di background</Text>
            <Text style={styles.cardText}>
              Matikan penghematan baterai untuk app ini, kalau nggak Android bisa menghentikan koneksi WhatsApp pas
              layar mati.
            </Text>
            <Pressable style={styles.smallButton} onPress={() => UraniumNative.requestIgnoreBatteryOptimizations()}>
              <Text style={styles.smallButtonText}>Izinkan tanpa batasan baterai</Text>
            </Pressable>
          </View>
        )}

        <View style={[styles.card, listening ? styles.cardOk : styles.cardMuted]}>
          <Text style={styles.cardTitle}>
            {listening ? 'Cadangan: baca notifikasi WhatsApp AKTIF' : 'Cadangan: baca notifikasi WhatsApp (opsional)'}
          </Text>
          {listening ? (
            <Text style={styles.cardText}>
              Kalau tautan WhatsApp di atas bermasalah, chat berisi "{settings.trigger}" yang muncul sebagai notifikasi
              tetap bisa nyalain PC.
            </Text>
          ) : (
            <>
              <Text style={styles.cardText}>
                Opsional. Kasih akses notifikasi supaya app bisa baca notifikasi WhatsApp sebagai cadangan.
              </Text>
              <Pressable style={styles.smallButton} onPress={() => UraniumNative.openListenerSettings()}>
                <Text style={styles.smallButtonText}>Buka pengaturan akses notifikasi</Text>
              </Pressable>
              <Text style={styles.cardHint}>
                Kalau switch-nya abu-abu (Android 13+): buka Info Aplikasi, titik tiga kanan atas, "Izinkan setelan
                terbatas", lalu balik ke sini.
              </Text>
              <Pressable style={styles.smallButtonGhost} onPress={() => UraniumNative.openAppInfo()}>
                <Text style={styles.smallButtonGhostText}>Buka Info Aplikasi</Text>
              </Pressable>
            </>
          )}
        </View>

        <Pressable onPress={() => setShowSettings((v) => !v)}>
          <Text style={styles.sectionToggle}>{showSettings ? '▾ Pengaturan' : '▸ Pengaturan'}</Text>
        </Pressable>
        {showSettings && (
          <View style={styles.card}>
            <Field
              label="MAC address PC"
              value={settings.mac}
              onChange={(v) => setSettings({ ...settings, mac: v })}
              autoCapitalize="characters"
            />
            <Field
              label="Alamat broadcast (pisah koma)"
              value={settings.targets}
              onChange={(v) => setSettings({ ...settings, targets: v })}
            />
            <Field
              label="Kata pemicu di chat"
              value={settings.trigger}
              onChange={(v) => setSettings({ ...settings, trigger: v })}
            />
            <Field
              label="Hanya dari nomor/nama (kosong = semua chat)"
              value={settings.sender}
              onChange={(v) => setSettings({ ...settings, sender: v })}
            />
            <Text style={styles.settingsHeading}>Kontrol PC</Text>
            <Field
              label="Alamat PC (pisah koma; LAN dulu, lalu Tailscale)"
              value={pcForm.pcUrls}
              onChange={(v) => setPcForm({ ...pcForm, pcUrls: v })}
            />
            <Field
              label={`Secret PC, 64 karakter hex${wa?.config.pcSecretSet ? ' (sudah tersimpan, isi untuk mengganti)' : ''}`}
              value={pcForm.pcSecret}
              onChange={(v) => setPcForm({ ...pcForm, pcSecret: v })}
              secure
            />
            <Field
              label={`Kata sandi perintah WhatsApp${wa?.config.shutdownPassSet ? ' (sudah tersimpan, isi untuk mengganti)' : ''}`}
              value={pcForm.shutdownPass}
              onChange={(v) => setPcForm({ ...pcForm, shutdownPass: v })}
              secure
            />
            <Field
              label="Kata pemicu matiin PC (diikuti kata sandi)"
              value={pcForm.triggerShutdown}
              onChange={(v) => setPcForm({ ...pcForm, triggerShutdown: v })}
            />
            <Field
              label="Kata pemicu restart PC (diikuti kata sandi)"
              value={pcForm.triggerRestart}
              onChange={(v) => setPcForm({ ...pcForm, triggerRestart: v })}
            />
            <Pressable style={styles.smallButton} onPress={onSave}>
              <Text style={styles.smallButtonText}>{saved ? 'Tersimpan ✓' : 'Simpan'}</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.logHeader}>
          <Text style={styles.sectionToggle}>Riwayat</Text>
          <Pressable onPress={onClearLog}>
            <Text style={styles.clear}>Hapus</Text>
          </Pressable>
        </View>
        {log.length === 0 ? (
          <Text style={styles.empty}>Belum ada.</Text>
        ) : (
          log.map((l) => (
            <View key={`${l.t}-${l.source}`} style={styles.logRow}>
              <Text style={[styles.logDot, l.ok ? styles.dotOk : styles.dotErr]}>●</Text>
              <View style={styles.logBody}>
                <Text style={styles.logMsg}>
                  {l.source}: {l.message}
                </Text>
                <Text style={styles.logTime}>{formatTime(l.t)}</Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

function WhatsAppCard(props: {
  wa: WaStatus | null;
  down: string | null;
  trigger: string;
  phone: string;
  setPhone: (v: string) => void;
  pairBusy: boolean;
  pairError: string;
  onPair: () => void;
  onLogout: () => void;
}) {
  const { wa, down } = props;

  if (!wa) {
    return (
      <View style={[styles.card, styles.cardWarn]}>
        <Text style={styles.cardTitle}>WhatsApp langsung: belum jalan</Text>
        <Text style={styles.cardText}>{down ?? 'Menyalakan layanan background...'}</Text>
      </View>
    );
  }

  if (wa.state === 'connected') {
    return (
      <View style={[styles.card, styles.cardOk]}>
        <Text style={styles.cardTitle}>WhatsApp langsung: TERHUBUNG</Text>
        <Text style={styles.cardText}>
          Akun {phoneFromJid(wa.me)} tertaut sebagai perangkat. Chat apa pun berisi "{props.trigger}" otomatis nyalain
          PC, tanpa tergantung notifikasi.
        </Text>
        <Pressable style={styles.smallButtonGhost} onPress={props.onLogout}>
          <Text style={styles.smallButtonGhostText}>Putuskan WhatsApp</Text>
        </Pressable>
      </View>
    );
  }

  if (wa.state === 'need-link') {
    return (
      <View style={[styles.card, styles.cardWarn]}>
        <Text style={styles.cardTitle}>WhatsApp langsung: belum ditautkan</Text>
        <Text style={styles.cardText}>
          HP ini nggak bisa scan QR di layarnya sendiri, jadi pakai kode pairing: masukin nomor WhatsApp HP ini, lalu
          ketik kode yang muncul di WhatsApp (Setelan, Perangkat tertaut, Tautkan perangkat, "Tautkan dengan nomor
          telepon").
        </Text>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Nomor WhatsApp (pakai kode negara, contoh 6281234567890)</Text>
          <TextInput
            style={styles.input}
            value={props.phone}
            onChangeText={props.setPhone}
            keyboardType="phone-pad"
            placeholder="62812..."
            placeholderTextColor="#6b7280"
          />
        </View>
        <Pressable style={[styles.smallButton, props.pairBusy && styles.disabled]} onPress={props.onPair} disabled={props.pairBusy}>
          <Text style={styles.smallButtonText}>{props.pairBusy ? 'Meminta kode...' : 'Minta kode pairing'}</Text>
        </Pressable>
        {props.pairError ? <Text style={styles.errorText}>{props.pairError}</Text> : null}
        {wa.pairingCode ? (
          <View style={styles.codeBox}>
            <Text style={styles.codeLabel}>Kode pairing</Text>
            <Text style={styles.code}>{wa.pairingCode}</Text>
          </View>
        ) : null}
        {wa.qr ? (
          <>
            <Text style={styles.cardHint}>
              Atau scan QR ini dari HP lain (WhatsApp, Perangkat tertaut, Tautkan perangkat). QR berganti tiap ±20 detik.
            </Text>
            <QrView matrix={wa.qr} />
          </>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.card, wa.state === 'error' ? styles.cardWarn : styles.cardMuted]}>
      <Text style={styles.cardTitle}>
        {wa.state === 'error' ? 'WhatsApp langsung: error' : 'WhatsApp langsung: menyambungkan...'}
      </Text>
      <Text style={styles.cardText}>{wa.error ?? 'Tunggu sebentar.'}</Text>
    </View>
  );
}

function QrView({ matrix }: { matrix: { size: number; rows: string[] } }) {
  const width = Dimensions.get('window').width;
  const pad = 12;
  const cell = Math.max(2, Math.floor((width - 40 - 32 - pad * 2) / matrix.size));
  return (
    <View style={[styles.qrBox, { padding: pad }]}>
      {matrix.rows.map((row, r) => {
        const runs: { dark: boolean; len: number }[] = [];
        for (let c = 0; c < row.length; c++) {
          const dark = row[c] === '1';
          const last = runs[runs.length - 1];
          if (last && last.dark === dark) last.len++;
          else runs.push({ dark, len: 1 });
        }
        return (
          <View key={r} style={{ flexDirection: 'row', height: cell }}>
            {runs.map((run, i) => (
              <View key={i} style={{ width: run.len * cell, height: cell, backgroundColor: run.dark ? '#000' : '#fff' }} />
            ))}
          </View>
        );
      })}
    </View>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoCapitalize?: 'none' | 'characters';
  secure?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{props.label}</Text>
      <TextInput
        style={styles.input}
        value={props.value}
        onChangeText={props.onChange}
        autoCapitalize={props.autoCapitalize ?? 'none'}
        autoCorrect={false}
        secureTextEntry={props.secure}
        placeholderTextColor="#6b7280"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b0f14' },
  scroll: { padding: 20, paddingTop: 56, paddingBottom: 48 },
  title: { color: '#e5e7eb', fontSize: 18, fontWeight: '600', textAlign: 'center', marginBottom: 20 },
  bigButton: {
    backgroundColor: '#16a34a',
    borderRadius: 28,
    minHeight: 260,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    elevation: 6,
  },
  bigButtonOk: { backgroundColor: '#2563eb' },
  bigButtonError: { backgroundColor: '#dc2626' },
  bigButtonPressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  bigButtonText: { color: '#fff', fontSize: 38, fontWeight: '800', textAlign: 'center', lineHeight: 46 },
  btnMsg: { color: '#9ca3af', textAlign: 'center', marginTop: 12, marginBottom: 16, fontSize: 14, minHeight: 20 },
  card: { backgroundColor: '#141a22', borderRadius: 16, padding: 16, marginBottom: 16 },
  cardOk: { borderWidth: 1, borderColor: '#166534' },
  cardWarn: { borderWidth: 1, borderColor: '#a16207' },
  cardMuted: { borderWidth: 1, borderColor: '#27303b' },
  cardTitle: { color: '#f3f4f6', fontSize: 15, fontWeight: '700', marginBottom: 6 },
  cardText: { color: '#cbd5e1', fontSize: 14, lineHeight: 20 },
  cardHint: { color: '#94a3b8', fontSize: 12, lineHeight: 18, marginTop: 12 },
  errorText: { color: '#f87171', fontSize: 13, marginTop: 8 },
  smallButton: {
    backgroundColor: '#2563eb',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 12,
    alignItems: 'center',
  },
  disabled: { opacity: 0.5 },
  row: { flexDirection: 'row', gap: 10 },
  rowItem: { flex: 1 },
  dangerButton: {
    backgroundColor: '#b91c1c',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 12,
    alignItems: 'center',
  },
  pcResult: { fontSize: 13, marginTop: 10, lineHeight: 18 },
  okText: { color: '#4ade80' },
  settingsHeading: { color: '#e5e7eb', fontSize: 14, fontWeight: '700', marginTop: 8, marginBottom: 10 },
  smallButtonText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  smallButtonGhost: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginTop: 8,
    alignItems: 'center',
  },
  smallButtonGhostText: { color: '#cbd5e1', fontSize: 13 },
  codeBox: { backgroundColor: '#0b0f14', borderRadius: 12, padding: 16, marginTop: 14, alignItems: 'center' },
  codeLabel: { color: '#94a3b8', fontSize: 12 },
  code: { color: '#fff', fontSize: 36, fontWeight: '800', letterSpacing: 4, marginTop: 4 },
  qrBox: { backgroundColor: '#fff', alignSelf: 'center', marginTop: 10, borderRadius: 8 },
  sectionToggle: { color: '#e5e7eb', fontSize: 15, fontWeight: '600', marginVertical: 8 },
  field: { marginBottom: 12 },
  fieldLabel: { color: '#94a3b8', fontSize: 12, marginBottom: 4 },
  input: {
    backgroundColor: '#0b0f14',
    borderWidth: 1,
    borderColor: '#27303b',
    borderRadius: 8,
    color: '#f3f4f6',
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  logHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  clear: { color: '#94a3b8', fontSize: 13 },
  empty: { color: '#6b7280', fontSize: 13 },
  logRow: { flexDirection: 'row', paddingVertical: 6 },
  logDot: { fontSize: 10, marginRight: 8, marginTop: 4 },
  dotOk: { color: '#22c55e' },
  dotErr: { color: '#ef4444' },
  logBody: { flex: 1 },
  logMsg: { color: '#e5e7eb', fontSize: 13 },
  logTime: { color: '#6b7280', fontSize: 11, marginTop: 2 },
});
