import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, useColorScheme, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { loadBasics, loadPopular } from '@/data/food-db';
import { seedDefaults } from '@/data/seed';
import { releasePlannedKcal } from '@/data/day-plans';
import { seedTemplates } from '@/data/trainings';
import { Colors } from '@/constants/theme';
import { initDb } from '@/db/client';

SplashScreen.preventAutoHideAsync();

/** Navigationsfarben passend zu den App-Farben (gruppierter Hintergrund, Akzent für Zurück-Pfeile). */
function navTheme(dark: boolean) {
  const base = dark ? DarkTheme : DefaultTheme;
  const c = Colors[dark ? 'dark' : 'light'];
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: c.accentText,
      background: c.background,
      card: c.background,
      text: c.text,
      border: c.separator,
    },
  };
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { ready, error } = useDatabaseReady();

  useEffect(() => {
    if (ready || error) SplashScreen.hideAsync();
  }, [ready, error]);

  // Lebensmittel-Datenbank kurz nach dem Start holen: dann ist sie bei der ersten Suche da – auch offline
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      loadBasics()
        .then(loadPopular)
        .catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [ready]);

  return (
    <ThemeProvider value={navTheme(colorScheme === 'dark')}>
      {error ? (
        <View style={styles.center}>
          <ThemedText type="smallBold">Datenbank konnte nicht geöffnet werden</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {error.message}
          </ThemedText>
        </View>
      ) : !ready ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : (
        <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal', headerShadowVisible: false }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="day-profile"
            options={{ presentation: 'formSheet', title: 'Tagesprofil', sheetAllowedDetents: [0.7, 1] }}
          />
          <Stack.Screen name="meal/[meal]" options={{ title: 'Mahlzeit' }} />
          <Stack.Screen name="add-entry" options={{ presentation: 'modal', title: 'Lebensmittel hinzufügen' }} />
          <Stack.Screen name="food/[id]" options={{ presentation: 'modal', title: 'Lebensmittel' }} />
          <Stack.Screen name="food-new" options={{ presentation: 'modal', title: 'Neues Produkt' }} />
          <Stack.Screen name="quick-entry" options={{ presentation: 'modal', title: 'Selbst eintragen' }} />
          <Stack.Screen name="profile/[id]" options={{ title: 'Profil' }} />
          <Stack.Screen name="phase/[id]" options={{ title: 'Trainingsphase' }} />
          <Stack.Screen name="log-training" options={{ presentation: 'modal', title: 'Training loggen' }} />
          <Stack.Screen name="weight-import" options={{ presentation: 'modal', title: 'Gewicht importieren' }} />
          <Stack.Screen name="ai-settings" options={{ title: 'KI' }} />
          <Stack.Screen name="training/[id]" options={{ title: 'Training' }} />
          <Stack.Screen name="sport/[sport]" options={{ title: 'Sportart' }} />
        </Stack>
      )}
    </ThemeProvider>
  );
}

/** DB öffnen, Migrationen ausführen und beim ersten Start Beispielprofile anlegen. */
function useDatabaseReady() {
  const [state, setState] = useState<{ ready: boolean; error?: Error }>({ ready: false });
  useEffect(() => {
    initDb()
      .then((db) => {
        seedDefaults(db);
        seedTemplates(db);
        releasePlannedKcal(db);
        setState({ ready: true });
      })
      .catch((error: Error) => setState({ ready: false, error }));
  }, []);
  return state;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
});
