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
- Screens: Tagebuch, Tagesprofil-Auswahl inkl. kcal-Anpassung, Schnelleintrag, Einstellungen (Profile, Wochenplan), Gewicht, Statistik, Profil-Editor
- 31 Tests (Vitest), u. a. Repositories gegen die echte Migration (sql.js)

## Design

Die Oberfläche folgt Apples Human Interface Guidelines (Skill `apple-design` unter `.claude/skills/`):
drei Designs (Hell, Schiefer, Nacht), Türkis nur für Fortschritt und Hauptaktionen, gezeichnete Symbole und eine
schwebende Tab-Leiste mit Glas-Effekt. Kern der Startseite ist der Tagesbogen (`src/components/ui/day-arc.tsx`): Jede
Mahlzeit ist ein Stück davon, so lang wie ihr Anteil am Tagesziel, und füllt sich mit dem, was eingetragen ist. Die Startseite passt ohne Scrollen auf einen Bildschirm (auf kleinen Geräten in
flacher Darstellung) und zeigt je Mahlzeit nur kcal und Makros gegen das Mahlzeiten-Ziel
(25 / 35 / 30 / 10 % des Tagesziels, `MEAL_SHARE` in `src/domain/diary.ts`); Produkte und Hinzufügen stehen in der
Mahlzeit selbst (`src/app/meal/[meal].tsx`). Der vorherige Stand liegt im Branch `design-v1`; zurück geht es mit
`git checkout design-v1 -- src scripts app.json`. Der Stand vor dem Tagesbogen ist Commit `260dc34`.

## Essen hinzufügen

- **Seite zum Hinzufügen** (`src/app/add-entry.tsx`): oben Kamera, Barcode und Mehr, darunter Suche und die gewohnten
  Lebensmittel (Häufig je Mahlzeit, Zuletzt, Eigene) mit der zuletzt gegessenen Menge. Plus trägt sofort ein, nochmal
  tippen nimmt es zurück.
- **Kamera** (`src/app/photo-food.tsx`): Foto vom Essen, die KI schätzt Bestandteile, Mengen, kcal und Makros. Alles ist
  vor dem Eintragen änderbar; das Foto wird nicht gespeichert.
- **Menge:** mit dem Finger über die Skala wischen (`src/components/ui/amount-ruler.tsx`) oder eintippen.
- **Kopieren:** in der Mahlzeit über „Auswählen“ einzelne Lebensmittel an einen anderen Tag oder in eine andere
  Mahlzeit übernehmen.
- **Rezepte** sind eigene Lebensmittel mit Zutaten (`foods.recipe`), **gespeicherte Mahlzeiten** Listen von
  Lebensmitteln (`meal_templates`). Beide entstehen im selben Editor (`src/app/collection.tsx`, Entwurf in `sync_state`).
- **Mitgelieferte Datenbank** (`public/fooddb`, funktioniert offline): 7.149 Grundnahrungsmittel und Gerichte aus dem
  Bundeslebensmittelschlüssel, davon 269 kuratiert mit Portionsgrößen und österreichischen Namen, dazu 472.542
  Markenprodukte aus AT/DE/CH aus Open Food Facts.
- **Suche:** eigene Lebensmittel → Grundnahrungsmittel → 50.000 beliebte Produkte → online bei Open Food Facts; dazu
  Stöbern nach Kategorien.
- **Barcode:** lokal → passendes Teilstück der Datenbank (512 Dateien nach Barcode) → live bei Open Food Facts.
- **Scanner im Web** (`src/components/barcode-scanner.web.tsx`): Full-HD-Bild, 2-fach-Zoom, Licht (sofern vom Gerät
  erlaubt) und Foto als Ausweg. ZXing läuft als WebAssembly und wird mit der App ausgeliefert (kein CDN).
- **Unbekannter Barcode:** Produkt einmal anlegen – optional per Foto der Nährwerttabelle (die KI liest die Werte). Danach wird der Barcode sofort erkannt.
- **Selbst eintragen** (nur kcal/Makros) bleibt als Ausnahme.

## Kalender & Trainingsphasen

- **Kalender:** Monatsansicht zum Wechseln des Tages (gemeinsam mit dem Tagebuch); farbige Bänder sind Phasen, Punkte
  die Einheiten eines Tages (gefüllt = geloggt).
- **Trainingsphase** (`training_phases`): Name, Farbe, Zeitraum und ein Wochenplan mit Einheiten (Sportart, Dauer,
  Intensität, Tageszeit), der sich jede Woche wiederholt. Phasen überschneiden sich nicht.
- **Tagesziel** in einer Phase = Standardprofil (Ruhetag) + kcal der **geloggten** Trainings + eigene Anpassung. Geplante
  Einheiten sind nur eine Vorschau. Außerhalb der Phasen gilt der Wochenplan der Profile.
- **Einzelne Tage** lassen sich abweichend festlegen (Vorlage, trainingsfrei, Profil). Beim ersten Eintrag
  wird das Ziel eingefroren; eine Planänderung wirkt ab heute, Vergangenes bleibt.

## Training, Waage & KI

- **Loggen** (`src/app/log-training.tsx`): Dauer und RPE 1–10 sind Pflicht, optional mit FIT-Datei. Erst dann zählt das Training zum kcal-Ziel; Basis ist das Standardprofil (Ruhetag).
- **Energie-Schätzung:** eigene kcal/min aus hochgeladenen Trainings (Median je Sportart), sonst MET-Werte aus dem [Adult Compendium of Physical Activities 2024](https://pacompendium.com/sports/): netto = (MET − 1) × kg × h. Klettern und Bouldern rechnen für die ganze Einheit inkl. Pausen (3,0–4,3 MET, Annahme: rund ein Drittel Kletterzeit), Uhrwerte zählen dort zu 70 %. Die Anstrengung (RPE 2 / 5 / 8 = locker / mittel / hart) wird dazwischen linear gerechnet.
- **FIT-Dateien** (Suunto, Garmin …) beim Loggen; der Verlauf steht unten im Tab Training. Die KI schätzt die Netto-kcal, übernommen wird höchstens ±30 % um Uhr- und RPE-Wert. Auswertung mit dem [FIT JavaScript SDK](https://github.com/garmin/fit-javascript-sdk): Sportart, Dauer, kcal, Herzfrequenz, Zeit in Zonen (% HFmax), Trainingslast (Edwards-TRIMP), Verlauf über 12 Wochen je Sportart.
- **KI** (Einstellungen → KI; Schlüssel nur auf dem Gerät gespeichert): wertet FIT-Trainings aus (kcal und Einschätzung), schätzt Essen auf Fotos und liest Nährwerttabellen ab.
  - **Gemini (Standard, kostenlos):** Schlüssel in [Google AI Studio](https://aistudio.google.com/apikey) erstellen. Die App wählt beim Speichern automatisch das neueste verfügbare Flash-Modell. Kostenloses Kontingent mit Tageslimits; Google kann Eingaben im Gratis-Kontingent zur Produktverbesserung nutzen.
  - **Claude (optional, kostenpflichtig):** eigener Anthropic-Schlüssel, Modell `claude-opus-5-5`, serverseitige Fallbacks aktiv.
- **Gewicht** (Tab): pro Tag eintragen, ändern, löschen; Verlauf über 30/90 Tage, 1 Jahr oder alles.
- **Statistik** (Tab, `src/domain/stats.ts`): Kalorien, Protein, Fett oder Kohlenhydrate für den ganzen Tag oder eine Mahlzeit über einen wählbaren Zeitraum, mit Ziel, Vergleich zum Zeitraum davor und Mahlzeiten im Vergleich. Tage ohne Einträge zählen nicht mit; ab 32 Tagen Wochendurchschnitte.
- **Alte Ernährungswerte** (Statistik → Alte Werte aus Apple Health): Tagessummen je Nährwert per Kurzbefehl; nur für die Statistik (Tabelle `nutrition_history`), eigene Tagebucheinträge haben Vorrang.
- **Einstellungen** (Zahnrad auf der Startseite): Design (Auto, Hell, Schiefer, Nacht; pro Gerät), Verteilung auf die Mahlzeiten, zweiter Snack, Tagesprofile, Wochenplan, KI.
- **Waage (Xiaomi Home):** Xiaomi Home synchronisiert nach Apple Health; ein iOS-Kurzbefehl kopiert die Werte als „Datum;kg“ – Import im Tab Gewicht.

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

## Datenquellen & Lizenzen

- **Bundeslebensmittelschlüssel (BLS) 4.0**, Max Rubner-Institut, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
  DOI [10.25826/Data20251217-134202-0](https://doi.org/10.25826/Data20251217-134202-0), Auszug über das npm-Paket
  `@thereforejs/foods`. Geändert: Brennwert nach EU-Verordnung 1169/2011 berechnet, einige Namen vereinfacht. Der Auszug
  enthält keine Vitamine und Mineralstoffe.
- **[Open Food Facts](https://world.openfoodfacts.org)**, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  `public/fooddb/popular.json` und `public/fooddb/b/` sind daraus abgeleitet und stehen ebenfalls unter der ODbL.

Datenbank neu bauen: siehe Kopf von `scripts/food-data/build.py`. Jeder Neubau vergrößert die Git-Historie um rund
20 MB, also nur gelegentlich.
