# NutriTrack (Arbeitstitel)

Plattformübergreifender Ernährungs- und Kalorien-Tracker (iOS, Android, Web) mit **Tagesprofilen**:
Ziele für Kalorien, Makros und optional Mikros je nach Trainingslast (Ruhetag / 1× / 2× Training …),
per Wochenplan vorbelegt und pro Tag mit einem Tipp umschaltbar. Offline-first mit lokaler SQLite-DB,
Cloud-Sync optional.

➡️ Architektur, Datenmodell und Roadmap: [`docs/ARCHITEKTUR.md`](docs/ARCHITEKTUR.md)

| Tagebuch | Tagesprofil wählen | Profil bearbeiten |
|---|---|---|
| ![Tagebuch](docs/screenshots/05-tagebuch-gefuellt.png) | ![Tagesprofil](docs/screenshots/03-tagesprofil-auswahl.png) | ![Editor](docs/screenshots/06-profil-editor.png) |

## Stand: Schritt 1 (Fundament)

- Domänenkern in reinem TypeScript (`src/domain`): Nährstoff-Registry, Zielberechnung (g / % / g/kg / Rest),
  Tagesprofil-Auflösung mit Snapshots, Portionen, Barcode-Normalisierung (EAN/UPC), Open-Food-Facts-Mapping
- Lokale DB: expo-sqlite + Drizzle ORM, Migrationen in `drizzle/`
- Screens: Tagebuch, Tagesprofil-Auswahl inkl. kcal-Anpassung, Schnelleintrag, Profile + Wochenplan + Körpergewicht, Profil-Editor
- 31 Tests (Vitest), u. a. Repositories gegen die echte Migration (sql.js)

## Entwickeln

```bash
npm install
npm test            # Vitest
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
npx expo start      # App in Expo Go / Simulator / Gerät öffnen
```

Schemaänderung: `src/db/schema.ts` anpassen, dann `npm run db:generate` – die Migration wird beim nächsten
App-Start automatisch angewendet.

### Web

expo-sqlite braucht im Browser `SharedArrayBuffer` und damit die Header
`Cross-Origin-Embedder-Policy: credentialless` und `Cross-Origin-Opener-Policy: same-origin`.
`metro.config.js` setzt sie für Metro-Anfragen, der Dev-Server liefert die HTML-Seite in SDK 58 aber ohne sie aus.
Zum Testen im Browser daher statisch exportieren und mit diesen Headern ausliefern:

```bash
npx expo export -p web   # Ausgabe in dist/, von einem Server mit den beiden Headern ausliefern
```

Für EAS Hosting sind die Header bereits im `expo-router`-Plugin in `app.json` hinterlegt.

## Datenquellen & Lizenzen (ab Schritt 2)

- [Open Food Facts](https://world.openfoodfacts.org) – ODbL / Bilder CC BY-SA; Namensnennung in der App nötig
- BLS 4.0 (Max Rubner-Institut) – seit 12/2025 kostenfrei; Nutzungsbedingungen vor Einbindung prüfen
