import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { ClearTop } from '@/components/clear-top';
import { ThemedText } from '@/components/themed-text';
import { loadBasics, loadPopular } from '@/data/food-db';
import { seedDefaults } from '@/data/seed';
import { raiseProteinGoal, releasePlannedKcal } from '@/data/day-plans';
import { recalcClimbing } from '@/data/training-log';
import { seedTemplates } from '@/data/trainings';
import { Colors, type ThemeName } from '@/constants/theme';
import { initDb } from '@/db/client';
import { loadDesign, useThemeName } from '@/hooks/use-design';

SplashScreen.preventAutoHideAsync();

/** Navigationsfarben passend zu den App-Farben (gruppierter Hintergrund, Akzent für Zurück-Pfeile). */
function navTheme(name: ThemeName) {
  const base = name === 'light' ? DefaultTheme : DarkTheme;
  const c = Colors[name];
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
  const themeName = useThemeName();
  const { ready, error } = useDatabaseReady();

  useEffect(() => {
    if (ready || error) SplashScreen.hideAsync();
  }, [ready, error]);

  // Web: global.css und die Browser-Leiste folgen dem Design
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    document.documentElement.dataset.theme = themeName;
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((m) => m.setAttribute('content', Colors[themeName].background));
  }, [themeName]);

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
    <ThemeProvider value={navTheme(themeName)}>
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
        <ClearTop>
          <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal', headerShadowVisible: false }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen
              name="day-profile"
              options={{ presentation: 'formSheet', title: 'Tagesprofil', sheetAllowedDetents: [0.7, 1] }}
            />
            <Stack.Screen name="meal/[meal]" options={{ title: 'Mahlzeit' }} />
            <Stack.Screen name="add-entry" options={{ presentation: 'modal', title: 'Lebensmittel hinzufügen' }} />
            <Stack.Screen name="scan" options={{ presentation: 'modal', title: 'Barcode scannen' }} />
            <Stack.Screen name="photo-food" options={{ presentation: 'modal', title: 'Essen vom Foto' }} />
            <Stack.Screen name="add-more" options={{ presentation: 'modal', title: 'Mehr' }} />
            <Stack.Screen name="collection" options={{ presentation: 'modal', title: 'Anlegen' }} />
            <Stack.Screen name="food/[id]" options={{ presentation: 'modal', title: 'Lebensmittel' }} />
            <Stack.Screen name="food-new" options={{ presentation: 'modal', title: 'Neues Produkt' }} />
            <Stack.Screen name="quick-entry" options={{ presentation: 'modal', title: 'Selbst eintragen' }} />
            <Stack.Screen name="profile/[id]" options={{ title: 'Profil' }} />
            <Stack.Screen name="phase/[id]" options={{ title: 'Trainingsphase' }} />
            <Stack.Screen name="log-training" options={{ presentation: 'modal', title: 'Training loggen' }} />
            <Stack.Screen name="weight-import" options={{ presentation: 'modal', title: 'Gewicht importieren' }} />
            <Stack.Screen
              name="nutrition-import"
              options={{ presentation: 'modal', title: 'Alte Werte importieren' }}
            />
            <Stack.Screen name="settings" options={{ title: 'Einstellungen' }} />
            <Stack.Screen name="ai-settings" options={{ title: 'KI' }} />
            <Stack.Screen name="training/[id]" options={{ title: 'Training' }} />
            <Stack.Screen name="sport/[sport]" options={{ title: 'Sportart' }} />
          </Stack>
        </ClearTop>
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
        loadDesign();
        seedDefaults(db);
        seedTemplates(db);
        releasePlannedKcal(db);
        raiseProteinGoal(db);
        recalcClimbing(db);
        setState({ ready: true });
      })
      .catch((error: Error) => setState({ ready: false, error }));
  }, []);
  return state;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
});
