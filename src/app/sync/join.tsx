import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { count } from 'drizzle-orm';
import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { db } from '@/db/client';
import { transactions } from '@/db/schema';
import { backupBeforeReplacing, syncAction, syncErrorMessage } from '@/features/sync/actions';
import { deviceLabel } from '@/features/sync/sync-manager';
import { useStackHeader } from '@/hooks/use-stack-header';
import { useTheme } from '@/hooks/use-theme';
import { checkVault, hasOwnData, joinVault, parsePairing, type JoinMode } from '@/sync/sync';
import { Radius, Spacing } from '@/theme';

type Pairing = { url: string; code: string };

/** Connects this device: QR or pasted text, then (if it has data) how to merge. */
export default function JoinScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const header = useStackHeader(t('sync.joinTitle'));
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [localCount, setLocalCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const checking = useRef(false);

  const join = async (target: Pairing, mode: JoinMode) => {
    setBusy(true);
    try {
      if (mode === 'server' && localCount > 0) await backupBeforeReplacing();
      await syncAction(() =>
        joinVault(db, target.url, target.code, mode, { deviceName: deviceLabel() }),
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (e) {
      Alert.alert(t('sync.title'), syncErrorMessage(t, e));
      setBusy(false);
    }
  };

  /** A scanned or pasted text: check it, then join or ask how. */
  const submit = async (text: string) => {
    if (checking.current) return;
    const parsed = parsePairing(text);
    if (!parsed) {
      Alert.alert(t('sync.invalidPairing'));
      return;
    }
    checking.current = true;
    setBusy(true);
    try {
      await checkVault(db, parsed.url, parsed.code, { deviceName: deviceLabel() });
      if (await hasOwnData(db)) {
        const row = await db.select({ n: count() }).from(transactions).get();
        setLocalCount(row?.n ?? 0);
        setPairing(parsed);
        setBusy(false);
      } else {
        // Only the default data here: just download
        await join(parsed, 'server');
      }
    } catch (e) {
      Alert.alert(t('sync.title'), syncErrorMessage(t, e));
      setBusy(false);
    } finally {
      checking.current = false;
    }
  };

  return (
    <>
      <Stack.Screen options={header} />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={theme.primary} size="large" />
            <Text color="textSecondary">{t('sync.joining')}</Text>
          </View>
        ) : pairing ? (
          <ChooseMode count={localCount} onChoose={(mode) => join(pairing, mode)} />
        ) : (
          <EnterPairing onSubmit={submit} />
        )}
      </ScrollView>
    </>
  );
}

function EnterPairing({ onSubmit }: { onSubmit: (text: string) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  // No camera scanning in the browser: paste the text copied on the other device
  const [paste, setPaste] = useState(Platform.OS === 'web');
  const [text, setText] = useState('');
  const scanned = useRef(false);

  if (!paste) {
    return (
      <>
        <Text color="textSecondary">{t('sync.scanHint')}</Text>
        {permission?.granted ? (
          <View style={styles.camera}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                if (scanned.current) return;
                scanned.current = true;
                onSubmit(data);
                setTimeout(() => (scanned.current = false), 2000);
              }}
            />
          </View>
        ) : (
          <Surface style={styles.noCamera}>
            <MaterialCommunityIcons name="camera-outline" size={32} color={theme.textSecondary} />
            {permission && !permission.canAskAgain ? (
              <Text color="textSecondary" style={styles.center}>
                {t('sync.cameraDenied')}
              </Text>
            ) : (
              <Button filled title={t('sync.allowCamera')} onPress={requestPermission} />
            )}
          </Surface>
        )}
        <Button title={t('sync.pasteInstead')} onPress={() => setPaste(true)} />
      </>
    );
  }

  return (
    <>
      <Text color="textSecondary">
        {Platform.OS === 'web' ? t('sync.pasteHint') : t('sync.scanHint')}
      </Text>
      <View style={styles.section}>
        <Text variant="overline" color="textSecondary">
          {t('sync.pasteLabel')}
        </Text>
        <Surface style={styles.inputBox}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t('sync.pastePlaceholder')}
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            style={[styles.input, { color: theme.text }]}
            accessibilityLabel={t('sync.pasteLabel')}
          />
          <Pressable
            onPress={async () => setText(await Clipboard.getStringAsync())}
            accessibilityRole="button"
            accessibilityLabel={t('sync.pasteFromClipboard')}
            hitSlop={8}>
            <MaterialCommunityIcons name="content-paste" size={22} color={theme.primary} />
          </Pressable>
        </Surface>
      </View>
      <Button
        filled
        title={t('sync.connect')}
        disabled={!text.trim()}
        onPress={() => onSubmit(text)}
      />
      {Platform.OS !== 'web' && (
        <Button title={t('sync.scanInstead')} onPress={() => setPaste(false)} />
      )}
    </>
  );
}

const MODES: {
  mode: JoinMode;
  title: string;
  hint: string;
  icon: 'merge' | 'cloud-download-outline' | 'cellphone-arrow-down';
}[] = [
  { mode: 'merge', title: 'sync.modeMerge', hint: 'sync.modeMergeHint', icon: 'merge' },
  {
    mode: 'server',
    title: 'sync.modeServer',
    hint: 'sync.modeServerHint',
    icon: 'cloud-download-outline',
  },
  {
    mode: 'local',
    title: 'sync.modeLocal',
    hint: 'sync.modeLocalHint',
    icon: 'cellphone-arrow-down',
  },
];

function ChooseMode({ count, onChoose }: { count: number; onChoose: (mode: JoinMode) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [mode, setMode] = useState<JoinMode>('merge');

  return (
    <>
      <View style={styles.section}>
        <Text variant="subtitle">{t('sync.hasDataTitle')}</Text>
        <Text color="textSecondary">{t('sync.hasDataCount', { count })}</Text>
      </View>
      <View style={styles.section}>
        {MODES.map((m) => {
          const selected = m.mode === mode;
          return (
            <Pressable
              key={m.mode}
              onPress={() => setMode(m.mode)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}>
              <Surface
                interactive
                style={[styles.option, { borderColor: selected ? theme.primary : 'transparent' }]}>
                <MaterialCommunityIcons
                  name={m.icon}
                  size={24}
                  color={selected ? theme.primary : theme.textSecondary}
                />
                <View style={styles.flex}>
                  <Text style={styles.optionTitle}>{t(m.title)}</Text>
                  <Text variant="caption" color="textSecondary">
                    {t(m.hint)}
                  </Text>
                </View>
                <MaterialCommunityIcons
                  name={selected ? 'radiobox-marked' : 'radiobox-blank'}
                  size={22}
                  color={selected ? theme.primary : theme.textSecondary}
                />
              </Surface>
            </Pressable>
          );
        })}
      </View>
      <Button filled title={t('sync.continue')} onPress={() => onChoose(mode)} />
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.four },
  section: { gap: Spacing.two },
  busy: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.six },
  camera: {
    aspectRatio: 1,
    borderRadius: Radius + 8,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  noCamera: {
    aspectRatio: 1.4,
    borderRadius: Radius + 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  center: { textAlign: 'center' },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    borderRadius: Radius + 4,
    padding: Spacing.three,
  },
  input: { flex: 1, fontSize: 15, minHeight: 72, textAlignVertical: 'top' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius + 4,
    padding: Spacing.three,
    borderWidth: 2,
  },
  optionTitle: { fontWeight: '600' },
  flex: { flex: 1, gap: Spacing.half },
});
