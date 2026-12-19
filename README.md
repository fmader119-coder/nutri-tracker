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

## Design

Die Oberfläche folgt Apples Human Interface Guidelines (Skill `apple-design` unter `.claude/skills/`):
gruppierter grauer Hintergrund mit weißen Karten, großer Titel, Kalorien-Ring wie im App-Icon und eine
schwebende Tab-Leiste mit Glas-Effekt. Der vorherige Stand liegt im Branch `design-v1`; zurück geht es mit
`git checkout design-v1 -- src scripts app.json`.

## Essen hinzufügen

- **Barcode zuerst:** „+“ öffnet direkt den Scanner (EAN-13/-8, UPC). Gefundene Produkte kommen aus [Open Food Facts](https://world.openfoodfacts.org) und werden lokal gespeichert – beim nächsten Mal auch offline.
- Im Web (iPhone/Safari) erkennt ZXing als WebAssembly die Codes; die Datei wird mit der App ausgeliefert (kein CDN).
- Darunter: Suche (lokal + Open Food Facts), zuletzt verwendet, Barcode eintippen.
- **Unbekannter Barcode:** Produkt einmal anlegen – optional per Foto der Nährwerttabelle (die KI liest die Werte). Danach wird der Barcode sofort erkannt.
- **Selbst eintragen** (nur kcal/Makros) bleibt als Ausnahme.

## Training, Waage & KI

- **Trainingstage:** Vorlagen wie „Klettern vormittags + Kraft nachmittags“ (und umgekehrt), Bouldern, Kraft. Basis ist das Standardprofil (Ruhetag), der geschätzte Mehrverbrauch kommt als kcal-Anpassung dazu.
- **Energie-Schätzung:** eigene kcal/min aus hochgeladenen Trainings (Median je Sportart), sonst MET-Werte aus dem [Adult Compendium of Physical Activities 2024](https://pacompendium.com/sports/): netto = (MET − 1) × kg × h.
- **FIT-Upload** (Suunto, Garmin …) mit dem [FIT JavaScript SDK](https://github.com/garmin/fit-javascript-sdk): Sportart, Dauer, kcal, Herzfrequenz, Zeit in Zonen (% HFmax), Trainingslast (Edwards-TRIMP), Verlauf über 12 Wochen je Sportart.
- **KI** (Profile → KI; Schlüssel nur auf dem Gerät gespeichert): wandelt eine Tagesbeschreibung in Einheiten um, schätzt Trainings ein und liest Nährwerttabellen ab.
  - **Gemini (Standard, kostenlos):** Schlüssel in [Google AI Studio](https://aistudio.google.com/apikey) erstellen. Die App wählt beim Speichern automatisch das neueste verfügbare Flash-Modell. Kostenloses Kontingent mit Tageslimits; Google kann Eingaben im Gratis-Kontingent zur Produktverbesserung nutzen.
  - **Claude (optional, kostenpflichtig):** eigener Anthropic-Schlüssel, Modell `claude-opus-5-5`, serverseitige Fallbacks aktiv.
- **Waage (Xiaomi Home):** Xiaomi Home synchronisiert nach Apple Health; ein iOS-Kurzbefehl kopiert die Werte als „Datum;kg“ – Import unter Profile → Körpergewicht.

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

### Web-App (PWA)

Die App läuft auch als installierbare Web-App: im Handy-Browser öffnen, „Zum Home-Bildschirm“ wählen,
danach startet sie wie eine normale App – auch offline. Die Daten liegen im Browser des Geräts
(SQLite als WebAssembly, gespeichert in IndexedDB).

```bash
npm run build:web                                   # Ausgabe in dist/
EXPO_BASE_URL=/nutri-tracker npm run build:web      # für einen Unterpfad, z. B. GitHub Pages
```

**Veröffentlichen über GitHub Pages:** Der Workflow `.github/workflows/deploy-web.yml` baut und veröffentlicht
die App bei jedem Push auf `main`. Einmalig im Repository unter *Settings → Pages → Source* „GitHub Actions“
wählen. Adresse danach: `https://<github-name>.github.io/nutri-tracker/`.
GitHub Pages ist für private Repositories nur mit einem kostenpflichtigen GitHub-Plan verfügbar.

**Hinweise:**
- Daten bleiben auf dem jeweiligen Gerät bzw. Browser (Cloud-Sync folgt in Schritt 5).
- Auf dem iPhone die App über *Teilen → Zum Home-Bildschirm* installieren: Safari kann Daten von Websites,
  die länger nicht besucht wurden, sonst automatisch löschen.

## Datenquellen & Lizenzen (ab Schritt 2)

- [Open Food Facts](https://world.openfoodfacts.org) – ODbL / Bilder CC BY-SA; Namensnennung in der App nötig
- BLS 4.0 (Max Rubner-Institut) – seit 12/2025 kostenfrei; Nutzungsbedingungen vor Einbindung prüfen
