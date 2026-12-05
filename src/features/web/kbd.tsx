import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { useTheme } from '@/hooks/use-theme';

/** A keyboard key, as a hint next to what it does ("N", "Esc"). */
export function Kbd({ children, color }: { children: ReactNode; color?: string }) {
  const theme = useTheme();
  const tint = color ?? theme.textSecondary;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.key, { borderColor: tint }]}>
      <Text style={[styles.label, { color: tint }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  key: {
    minWidth: 20,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderRadius: 5,
    alignItems: 'center',
    opacity: 0.8,
  },
  label: { fontSize: 11, fontWeight: '700', lineHeight: 14 },
});
