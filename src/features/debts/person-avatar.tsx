import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';

/** Same colors as the category palette, picked from the name: a person keeps theirs. */
const COLORS = ['#5B7BE0', '#D9822B', '#8E5BD0', '#2E9C6A', '#D0566C', '#2F8FB0', '#B0892F'];

function colorOf(name: string) {
  let hash = 0;
  for (const ch of name.trim().toLocaleLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length];
}

/** Round initial of a person. */
export function PersonAvatar({ name, size = 40 }: { name: string; size?: number }) {
  const initial = name.trim().charAt(0).toLocaleUpperCase() || '?';
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: colorOf(name) },
      ]}>
      <Text style={[styles.initial, { fontSize: size * 0.42 }]}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  initial: { color: '#FFFFFF', fontWeight: '700' },
});
