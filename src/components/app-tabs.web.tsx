import { Tabs, TabList, TabTrigger, TabSlot, TabTriggerSlotProps, TabListProps } from 'expo-router/ui';
import { createContext, useContext, useEffect, useRef, useState, type ComponentProps } from 'react';
import { Animated, Pressable, StyleSheet, useWindowDimensions, View, type LayoutRectangle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { useTheme } from '@/hooks/use-theme';

/**
 * Tab-Leiste fürs Web, nach Apples Vorgaben für Tab-Leisten:
 * schwebt über dem Inhalt, Symbol über kurzer Beschriftung, nur zur Navigation,
 * Akzentfarbe nur für den gewählten Tab. Glas-Optik und Fallbacks stehen in global.css (#nt-tabbar).
 *
 * Bewegung (kurz, unterbrechbar, bei „Bewegung reduzieren“ aus):
 * - Die Auswahl-Kapsel gleitet mit einer Feder zum gewählten Tab.
 * - Ein Tab gibt beim Antippen leicht nach (wie Glas unter dem Finger).
 * - Das Symbol des neu gewählten Tabs hüpft einmal kurz.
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
          <TabTrigger name="calendar" href="/calendar" asChild>
            <TabButton icon="calendar">Kalender</TabButton>
          </TabTrigger>
          <TabTrigger name="training" href="/training" asChild>
            <TabButton icon="training">Training</TabButton>
          </TabTrigger>
          <TabTrigger name="profiles" href="/profiles" asChild>
            <TabButton icon="profiles">Profile</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

type IconName = 'diary' | 'calendar' | 'training' | 'profiles';

/** Tabs melden ihre Position und ob sie gewählt sind, damit die Kapsel weiß, wohin sie gleiten soll. */
const TabLayoutContext = createContext<{
  report: (name: IconName, layout: LayoutRectangle) => void;
  focus: (name: IconName) => void;
} | null>(null);

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> &
  Pick<ComponentProps<typeof Pressable>, 'ref'> & { icon: IconName };

export function TabButton({ children, isFocused, icon, onPressIn, onPressOut, ...props }: TabButtonProps) {
  const theme = useTheme();
  const ctx = useContext(TabLayoutContext);
  const reduceMotion = useReduceMotion();
  // Vier Tabs passen auch auf sehr schmale Handys
  const width = Math.min(84, (useWindowDimensions().width - 32) / 4);
  const press = useState(() => new Animated.Value(1))[0];
  const bounce = useState(() => new Animated.Value(1))[0];
  const wasFocused = useRef(isFocused);
  const color = isFocused ? theme.accentText : theme.text;

  useEffect(() => {
    if (isFocused) ctx?.focus(icon);
    // Nur beim Wechsel auf diesen Tab hüpfen, nicht beim ersten Anzeigen
    if (isFocused && !wasFocused.current && !reduceMotion) {
      bounce.setValue(0.82);
      Animated.spring(bounce, {
        toValue: 1,
        speed: 22,
        bounciness: 12,
        useNativeDriver: false,
      }).start();
    }
    wasFocused.current = isFocused;
  }, [isFocused, icon, ctx, reduceMotion, bounce]);

  const animatePress = (to: number) => {
    if (reduceMotion) return;
    Animated.spring(press, {
      toValue: to,
      speed: 40,
      bounciness: 6,
      useNativeDriver: false,
    }).start();
  };

  return (
    <Pressable
      {...props}
      role="tab"
      aria-selected={!!isFocused}
      accessibilityState={{ selected: !!isFocused }}
      onLayout={(e) => ctx?.report(icon, e.nativeEvent.layout)}
      onPressIn={(e) => {
        animatePress(0.9);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animatePress(1);
        onPressOut?.(e);
      }}
      style={[styles.tab, { width }]}>
      <Animated.View style={[styles.tabInner, { transform: [{ scale: press }] }]}>
        <Animated.View style={{ transform: [{ scale: bounce }] }}>
          <TabIcon name={icon} color={color} />
        </Animated.View>
        <Animated.Text style={[styles.label, { color }]} numberOfLines={1}>
          {children}
        </Animated.Text>
      </Animated.View>
    </Pressable>
  );
}

export function CustomTabList({ children, ...props }: TabListProps) {
  const theme = useTheme();
  // Abstand zur Home-Leiste des iPhones, wenn die App vom Home-Bildschirm gestartet wird
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 12);
  const reduceMotion = useReduceMotion();

  const [layouts, setLayouts] = useState<Partial<Record<IconName, LayoutRectangle>>>({});
  const [focused, setFocused] = useState<IconName | null>(null);
  const x = useState(() => new Animated.Value(0))[0];
  const width = useState(() => new Animated.Value(0))[0];
  const placed = useRef(false);

  const [ctx] = useState(() => ({
    report: (name: IconName, layout: LayoutRectangle) =>
      setLayouts((prev) =>
        prev[name]?.x === layout.x && prev[name]?.width === layout.width ? prev : { ...prev, [name]: layout },
      ),
    focus: (name: IconName) => setFocused(name),
  }));

  const target = focused ? layouts[focused] : undefined;
  useEffect(() => {
    if (!target) return;
    if (!placed.current || reduceMotion) {
      // Erste Platzierung (und bei „Bewegung reduzieren“): ohne Animation
      x.setValue(target.x);
      width.setValue(target.width);
      placed.current = true;
      return;
    }
    // Feder statt fester Dauer: lässt sich jederzeit von einem neuen Antippen übernehmen
    Animated.parallel([
      Animated.spring(x, {
        toValue: target.x,
        speed: 16,
        bounciness: 7,
        useNativeDriver: false,
      }),
      Animated.spring(width, {
        toValue: target.width,
        speed: 16,
        bounciness: 7,
        useNativeDriver: false,
      }),
    ]).start();
  }, [target, reduceMotion, x, width]);

  return (
    <TabLayoutContext.Provider value={ctx}>
      <View nativeID="nt-tabbar-edge" pointerEvents="none" style={[styles.edge, { height: bottom + 96 }]} />
      <View style={[styles.dock, { bottom }]} pointerEvents="box-none">
        <View {...props} nativeID="nt-tabbar" role="tablist" style={styles.bar}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pill,
              {
                backgroundColor: theme.fill,
                opacity: target ? 1 : 0,
                width,
                transform: [{ translateX: x }],
              },
            ]}
          />
          {children}
        </View>
      </View>
    </TabLayoutContext.Provider>
  );
}

/** Gefüllte Symbole in der Art der SF Symbols „book.fill“, „calendar“, „dumbbell.fill“ und „slider.horizontal.3“. */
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
      ) : name === 'calendar' ? (
        <>
          <Rect x={7} y={2.5} width={2} height={4} rx={1} fill={color} />
          <Rect x={15} y={2.5} width={2} height={4} rx={1} fill={color} />
          <Path
            fill={color}
            fillRule="evenodd"
            d="M6 4.5h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-10a3 3 0 0 1 3-3zM5 9.5v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8z"
          />
          <Rect x={7} y={11.5} width={2.6} height={2.4} rx={0.7} fill={color} />
          <Rect x={10.7} y={11.5} width={2.6} height={2.4} rx={0.7} fill={color} />
          <Rect x={14.4} y={11.5} width={2.6} height={2.4} rx={0.7} fill={color} />
          <Rect x={7} y={14.8} width={2.6} height={2.4} rx={0.7} fill={color} />
          <Rect x={10.7} y={14.8} width={2.6} height={2.4} rx={0.7} fill={color} />
        </>
      ) : name === 'training' ? (
        <>
          <Rect x={1.5} y={9.5} width={3} height={5} rx={1} fill={color} />
          <Rect x={4.5} y={6.5} width={3.5} height={11} rx={1.2} fill={color} />
          <Rect x={8} y={11} width={8} height={2} fill={color} />
          <Rect x={16} y={6.5} width={3.5} height={11} rx={1.2} fill={color} />
          <Rect x={19.5} y={9.5} width={3} height={5} rx={1} fill={color} />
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
  pill: { position: 'absolute', top: 4, bottom: 4, left: 0, borderRadius: 999 },
  tab: { minHeight: 54, borderRadius: 999 },
  tabInner: {
    flex: 1,
    paddingHorizontal: 4,
    paddingVertical: 5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  label: { fontSize: 11, lineHeight: 13, fontWeight: 600 },
});
