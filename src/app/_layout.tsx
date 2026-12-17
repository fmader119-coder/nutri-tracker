import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, useColorScheme, View } from 'react-native';

import migrations from '../../drizzle/migrations';

import { ThemedText } from '@/components/themed-text';
import { seedDefaults } from '@/data/seed';
import { initDb } from '@/db/client';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { ready, error } = useDatabaseReady();

  useEffect(() => {
    if (ready || error) SplashScreen.hideAsync();
  }, [ready, error]);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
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
        <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="day-profile"
            options={{ presentation: 'formSheet', title: 'Tagesprofil', sheetAllowedDetents: [0.7, 1] }}
          />
          <Stack.Screen name="add-entry" options={{ presentation: 'modal', title: 'Eintrag hinzufügen' }} />
          <Stack.Screen name="profile/[id]" options={{ title: 'Profil' }} />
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
      .then(async (db) => {
        await migrate(db, migrations);
        seedDefaults(db);
        setState({ ready: true });
      })
      .catch((error: Error) => setState({ ready: false, error }));
  }, []);
  return state;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
});
