import { Tabs, TabList, TabTrigger, TabSlot, TabTriggerSlotProps, TabListProps } from 'expo-router/ui';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

/**
 * Tab-Leiste fürs Web, nach Apples Vorgaben für Tab-Leisten:
 * schwebt über dem Inhalt, Symbol über kurzer Beschriftung, nur zur Navigation,
 * Akzentfarbe nur für den gewählten Tab. Glas-Optik und Fallbacks stehen in global.css (#nt-tabbar).
 */
export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="index" href="/" asChild>
            <TabButton icon="diary">Tagebuch</TabButton>
          </TabTrigger>
          <TabTrigger name="profiles" href="/profiles" asChild>
            <TabButton icon="profiles">Profile</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

type IconName = 'diary' | 'profiles';

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> &
  Pick<ComponentProps<typeof Pressable>, 'ref'> & { icon: IconName };

export function TabButton({ children, isFocused, icon, ...props }: TabButtonProps) {
  const theme = useTheme();
  const color = isFocused ? theme.accentText : theme.text;
  return (
    <Pressable
      {...props}
      role="tab"
      aria-selected={!!isFocused}
      accessibilityState={{ selected: !!isFocused }}
      style={({ pressed }) => [
        styles.tab,
        { backgroundColor: isFocused ? theme.fill : 'transparent', opacity: pressed ? 0.6 : 1 },
      ]}>
      <TabIcon name={icon} color={color} />
      <ThemedText style={[styles.label, { color }]} numberOfLines={1}>
        {children}
      </ThemedText>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  // Abstand zur Home-Leiste des iPhones, wenn die App vom Home-Bildschirm gestartet wird
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 12);
  return (
    <>
      <View nativeID="nt-tabbar-edge" pointerEvents="none" style={[styles.edge, { height: bottom + 96 }]} />
      <View style={[styles.dock, { bottom }]} pointerEvents="box-none">
        <View {...props} nativeID="nt-tabbar" role="tablist" style={styles.bar} />
      </View>
    </>
  );
}

/** Gefüllte Symbole in der Art der SF Symbols „book.fill“ und „slider.horizontal.3“. */
function TabIcon({ name, color }: { name: IconName; color: string }) {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" aria-hidden>
      {name === 'diary' ? (
        <>
          <Path
            fill={color}
            d="M11.25 6.6C9.6 5.4 7.2 4.75 4.5 4.75a.75.75 0 0 0-.75.75v11.5c0 .41.34.75.75.75 2.6 0 4.9.6 6.75 1.75V6.6z"
          />
          <Path
            fill={color}
            d="M12.75 6.6c1.65-1.2 4.05-1.85 6.75-1.85.41 0 .75.34.75.75v11.5a.75.75 0 0 1-.75.75c-2.6 0-4.9.6-6.75 1.75V6.6z"
          />
        </>
      ) : (
        <>
          <Rect x={3} y={5.1} width={18} height={1.8} rx={0.9} fill={color} />
          <Rect x={3} y={11.1} width={18} height={1.8} rx={0.9} fill={color} />
          <Rect x={3} y={17.1} width={18} height={1.8} rx={0.9} fill={color} />
          <Circle cx={15.5} cy={6} r={2.7} fill={color} />
          <Circle cx={8} cy={12} r={2.7} fill={color} />
          <Circle cx={13} cy={18} r={2.7} fill={color} />
        </>
      )}
    </Svg>
  );
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  dock: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  bar: { flexDirection: 'row', padding: 4, gap: 2, borderRadius: 999 },
  tab: {
    minWidth: 104,
    minHeight: 54,
    paddingHorizontal: 18,
    paddingVertical: 5,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  label: { fontSize: 11, lineHeight: 13, fontWeight: 600 },
});
