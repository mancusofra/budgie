import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { QrCode } from '@/components/ui/qr-code';
import { Surface } from '@/components/ui/surface';
import { Text } from '@/components/ui/text';
import { useSyncConfig } from '@/features/sync/hooks';
import { useStackHeader } from '@/hooks/use-stack-header';
import { useTheme } from '@/hooks/use-theme';
import { pairingText } from '@/sync/sync';
import { Radius, Spacing } from '@/theme';

/** QR and text that connect another device: server address + sync code. */
export default function PairScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const header = useStackHeader(t('sync.pairTitle'));
  const config = useSyncConfig();
  const { width } = useWindowDimensions();
  const [copied, setCopied] = useState(false);
  const size = Math.min(width - Spacing.three * 6, 300);

  const text = config?.url && config.code ? pairingText(config.url, config.code) : null;

  const copy = async () => {
    if (!text) return;
    await Clipboard.setStringAsync(text);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
  };

  return (
    <>
      <Stack.Screen options={header} />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}>
        <Text color="textSecondary" style={styles.center}>
          {t('sync.pairHint')}
        </Text>
        {text && (
          <>
            {/* Always dark on white: scanners read it best */}
            <View style={styles.qr} accessibilityLabel={t('sync.pairTitle')}>
              <QrCode value={text} size={size} />
            </View>
            <Surface style={styles.textBox}>
              <Text variant="caption" selectable numberOfLines={3} style={styles.flex}>
                {text}
              </Text>
              <Button
                title={copied ? t('sync.copied') : t('sync.copy')}
                icon={
                  <MaterialCommunityIcons
                    name={copied ? 'check' : 'content-copy'}
                    size={18}
                    color={theme.primary}
                  />
                }
                onPress={copy}
              />
            </Surface>
          </>
        )}
        <View style={styles.warning}>
          <MaterialCommunityIcons name="shield-key-outline" size={20} color={theme.warning} />
          <Text variant="caption" color="textSecondary" style={styles.flex}>
            {t('sync.pairWarning')}
          </Text>
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.four, alignItems: 'stretch' },
  center: { textAlign: 'center' },
  qr: {
    alignSelf: 'center',
    padding: Spacing.two,
    borderRadius: Radius + 4,
    backgroundColor: '#FFFFFF',
  },
  textBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius + 4,
    padding: Spacing.three,
  },
  warning: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' },
  flex: { flex: 1 },
});
