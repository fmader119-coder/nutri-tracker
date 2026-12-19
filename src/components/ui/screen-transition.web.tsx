import { useFocusEffect } from 'expo-router';
import { useCallback, useState, type PropsWithChildren } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';

import { useReduceMotion } from '@/hooks/use-reduce-motion';

export type TransitionKind = 'tab' | 'push' | 'modal';

/**
 * Seitenwechsel im Web. Jede Art von Wechsel hat eine eigene, gleichbleibende Bedeutung:
 * - tab:   kurzes Überblenden ohne Richtung – Tabs sind gleichrangig, nichts „schiebt“ sich davor.
 * - push:  von rechts herein – eine Ebene tiefer (z. B. Profil bearbeiten).
 * - modal: von unten herein – eine vorübergehende Aufgabe (Eintrag, Tagesprofil).
 * Kurz (≤ 0,3 s) und ohne Wartezeit: Der Inhalt ist sofort bedienbar.
 * Bei „Bewegung reduzieren“ bleibt nur ein sehr kurzes Überblenden ohne Verschieben.
 */
const OFFSET: Record<TransitionKind, { x: number; y: number; duration: number }> = {
  tab: { x: 0, y: 6, duration: 200 },
  push: { x: 28, y: 0, duration: 280 },
  modal: { x: 0, y: 40, duration: 300 },
};

const EASE_OUT = Easing.bezier(0.2, 0.8, 0.2, 1);

export function ScreenTransition({ kind, children }: PropsWithChildren<{ kind: TransitionKind }>) {
  const reduceMotion = useReduceMotion();
  const progress = useState(() => new Animated.Value(0))[0];
  const { x, y, duration } = OFFSET[kind];

  useFocusEffect(
    useCallback(() => {
      progress.setValue(0);
      const anim = Animated.timing(progress, {
        toValue: 1,
        duration: reduceMotion ? 120 : duration,
        easing: EASE_OUT,
        useNativeDriver: false,
      });
      anim.start();
      return () => anim.stop();
    }, [progress, reduceMotion, duration]),
  );

  const move = (from: number) =>
    progress.interpolate({
      inputRange: [0, 1],
      outputRange: [reduceMotion ? 0 : from, 0],
    });

  return (
    <Animated.View
      style={[
        styles.fill,
        {
          opacity: progress,
          transform: [{ translateX: move(x) }, { translateY: move(y) }],
        },
      ]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
