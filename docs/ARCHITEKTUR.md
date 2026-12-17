# NutriTrack – Architektur, Datenmodell & Roadmap

> Arbeitstitel. Der Funktionsumfang orientiert sich an etablierten Kalorien-Trackern
> (Tagebuch, Mahlzeiten, Suche, Barcode, Rezepte, Wasser, Gewicht, Statistik, Fasten).
> Name, Design und Inhalte sind eigenständig, es werden keine fremden Marken, Texte oder Assets übernommen.
> **Kernunterschied:** Tagesprofile für unterschiedliche Trainingslast (Ruhetag / 1× / 2× Training …),
> per Wochenplan vorbelegt und pro Tag mit einem Tipp umschaltbar.

---

## 1. Leitplanken

| Anforderung | Umsetzung |
|---|---|
| Plattformübergreifend | Eine TypeScript-Codebasis für iOS, Android und Web (Expo / React Native) |
| Offline-fähig | Lokale SQLite-DB ist die Quelle der Wahrheit; jede Funktion außer Online-Produktsuche geht offline |
| Optionale Cloud | Sync ist ein Zusatzmodul; ohne Konto bleibt alles lokal |
| Große Produktdatenbank | Open Food Facts (Markenprodukte, Barcode) + BLS 4.0 (generische Lebensmittel, viele Mikros) + eigene Lebensmittel |
| Kalorien, Makros, Mikros | Nährstoff-Registry mit 26 Nährstoffen, erweiterbar; Ziele für Makros und optional Mikros |
| Tagesziele individuell | Tagesprofile + Wochenplan + Tagesauswahl + kcal-Anpassung pro Tag |
| Moderne, einfache UI | Wenige Tabs, große Zahlen, Profilwechsel mit einem Tipp, Dark Mode |

## 2. Tech-Stack

| Ebene | Wahl | Begründung |
|---|---|---|
| App | **Expo SDK 58**, React Native 0.88, TypeScript, Expo Router | iOS/Android/Web aus einer Codebasis, iOS-Builds über EAS ohne eigenen Mac, OTA-Updates |
| Lokale DB | **expo-sqlite + Drizzle ORM** (iOS/Android), **sql.js + IndexedDB** (Web) | Typisiertes Schema, generierte Migrationen, gleiche Drizzle-API auf allen Plattformen; eigener `useLiveQuery`-Hook aktualisiert die UI bei Schreibzugriffen. Im Web wird die SQLite-Datei in IndexedDB gespeichert – ohne SharedArrayBuffer/Sonder-Header, daher auch in Safari auf dem iPhone |
| Web-App | **PWA**: Manifest, Service Worker (Precache aller Build-Dateien), GitHub Pages per GitHub Actions | Installierbar über „Zum Home-Bildschirm“, vollständig offline nutzbar |
| Barcode | **expo-camera** | EAN-13/EAN-8/UPC-A/UPC-E, in Expo Go enthalten |
| Cloud (optional) | **Supabase** (Postgres, Auth, Row-Level-Security, Edge Functions) | Gleiche Sprache (TS) für Server-Logik; Postgres erlaubt eigene Sync-RPCs |
| Produktdaten-Backend | Eigener kleiner Food-Service (Edge Function oder Container) + Suchindex (Postgres-FTS oder Meilisearch) | OFF-API ist für Massenabfragen nicht gedacht (siehe §6) |
| Tests | Vitest + sql.js | Domäne und Repositories laufen ohne Gerät gegen eine echte SQLite-DB |

*Alternative:* Flutter + Drift wäre gleichwertig. TypeScript gewinnt hier, weil App, Import-Skripte, Sync-RPCs und Edge Functions dieselbe Sprache und dieselben Domänentypen teilen.

## 3. Architekturüberblick

```
┌──────────────────────────── App (Expo / React Native) ─────────────────────────────┐
│  UI  (src/app – Expo Router Screens, src/components)                               │
│    │  Hooks: useDay(), useProfiles()  ──►  useLiveQuery (reaktiv auf Tabellen)      │
│    ▼                                                                               │
│  Repositories  (src/data)  – synchrone Funktionen auf `AppDb`, keine React-Abh.     │
│    ▼                                                                               │
│  Domäne  (src/domain)  – pures TypeScript: Ziele, Tagesprofile, Portionen,          │
│           Barcode, OFF-Mapping, IDs. Keine DB-/RN-Abhängigkeit → voll testbar       │
│    ▼                                                                               │
│  SQLite + Drizzle – Quelle der Wahrheit, Migrationen in /drizzle                    │
│    iOS/Android: expo-sqlite (client.ts) · Web: sql.js + IndexedDB (client.web.ts)    │
│  Sync-Engine  (Schritt 5)  – dirty-Flag als Outbox, Pull per Server-Revision        │
└───────────────┬───────────────────────────────────────────────┬────────────────────┘
                │ HTTPS (nur mit Konto)                           │ HTTPS (bei Suche/Scan)
     ┌──────────▼───────────┐                         ┌───────────▼────────────────────┐
     │ Supabase             │                         │ Food-Service                    │
     │ Auth · Postgres · RLS│                         │ /barcode/:gtin · /search?q=     │
     │ sync_push / sync_pull│                         │ OFF-Dump (DACH) + BLS importiert│
     └──────────────────────┘                         │ Fallback: OFF-API je Barcode    │
                                                      └─────────────────────────────────┘
```

**Abhängigkeitsregel:** `domain` ← `data` ← `hooks` ← `app`. Die Domäne kennt weder React noch SQLite.

## 4. Datenmodell

### 4.1 Lokale Tabellen (umgesetzt in Schritt 1, `src/db/schema.ts`)

Alle nutzerbezogenen Tabellen tragen die Sync-Spalten `created_at`, `updated_at` (Last-Write-Wins je Zeile), `deleted_at` (Tombstone) und `dirty` (noch nicht hochgeladen). IDs sind **UUIDv7**: offline erzeugbar, kollisionsfrei, zeitlich sortiert.

| Tabelle | Schlüssel | Wichtige Felder | Zweck |
|---|---|---|---|
| `foods` | `id` | `source` (off/bls/user), `source_id`, `barcode`, `name`, `brand`, `base_unit` (g/ml), `per100` (JSON NutrientMap), `servings` (JSON), `search_text`, `use_count`, `last_used_at` | Lokaler Produkt-Cache + eigene Lebensmittel. Nur `source='user'` wird synchronisiert |
| `goal_profiles` | `id` | `name`, `emoji`, `sort_order`, `spec` (JSON GoalSpec), `archived_at` | Tagesprofile („Ruhetag“, „1× Training“, „2× Training“ …) |
| `day_plans` | `date` (YYYY-MM-DD) | `profile_id`, `snapshot` (JSON DaySnapshot), `energy_delta_kcal`, `note` | Nur Tage mit Abweichung oder eingefrorenen Zielen |
| `diary_entries` | `id` | `date`, `meal`, `food_id`, `name`, `brand`, `amount`, `base_unit`, `serving_label`, `serving_count`, `nutrients` (JSON, bereits skaliert), `logged_at` | Tagebuch. Nährwerte als **Snapshot**, damit Historie stabil bleibt und Sync ohne Produktdaten auskommt |
| `body_weights` | `date` | `weight_kg` | Gewichtsverlauf; Basis für g/kg-Ziele |
| `settings` | `key` | `value` (JSON) | Wochenplan (`weekSchedule`), Standardprofil (`defaultProfileId`) |
| `sync_state` | `key` | `value` | Lokaler Sync-Cursor (wird nicht synchronisiert) |

**Warum JSON-Spalten für Nährwerte und Ziele?** Abgefragt wird nach Datum, Barcode und Suchtext – nie nach „Vitamin C > x“. JSON hält das Schema stabil, wenn Nährstoffe dazukommen, und bildet die Domänentypen 1:1 ab. Auswertungen (Statistik) laufen über die bereits summierten Tageswerte in TypeScript.

### 4.2 Zentrale Domänentypen (`src/domain`)

```ts
type NutrientMap = Partial<Record<NutrientKey, number>>;  // fehlend = unbekannt, nicht 0

type MacroTarget =
  | { mode: 'grams';   value: number }   // feste Grammzahl
  | { mode: 'percent'; value: number }   // % der Tagesenergie
  | { mode: 'perKg';   value: number }   // g pro kg Körpergewicht
  | { mode: 'remainder' };               // füllt die restliche Energie

interface GoalSpec {
  energyKcal: number;
  protein: MacroTarget; carbs: MacroTarget; fat: MacroTarget;
  fiberG?: number; waterMl?: number;
  micros?: Partial<Record<NutrientKey, { min?: number; max?: number }>>;
}

interface DayPlan { date; profileId | null; snapshot: DaySnapshot | null; energyDeltaKcal }
interface DaySnapshot { profileName; emoji; spec: GoalSpec; bodyWeightKg?; takenAt }
```

### 4.3 Geplante Tabellen (spätere Schritte)

| Tabelle | Schritt | Inhalt |
|---|---|---|
| `foods_fts` (FTS5) | 2 | Volltextindex über `search_text` |
| `recipes`, `recipe_items` | 3 | Eigene Rezepte (Zutaten → Nährwerte pro Portion) |
| `meal_templates`, `favorites` | 3 | „Mein Frühstück“ mit einem Tipp eintragen |
| `water_logs` | 3 | Wasser in ml pro Tag |
| `activities` | 6 | Training/Schritte (manuell oder HealthKit/Health Connect) |
| `fasting_sessions` | 6 | Intervallfasten (Start/Ende/Plan) |
| `nutrient_references` | 4 | DGE-Referenzwerte (nach Alter/Geschlecht) als Vorschlag für Mikro-Ziele |

## 5. Tagesprofile – Auflösung der Tagesziele

Implementiert in `src/domain/day-plan.ts` (`resolveDayTargets`), getestet in `tests/day-plan.test.ts`.

1. **Snapshot des Tages** – eingefrorene Ziele (entsteht beim ersten Eintrag oder bei expliziter Profilwahl)
2. **Explizit für den Tag gewähltes Profil**
3. **Wochenplan** (z. B. Mo/Mi/Fr = 1× Training)
4. **Standardprofil**
5. **Eingebauter Fallback** (2000 kcal, 20 % P, 30 % F, Rest KH)

Dazu kommt optional eine **kcal-Anpassung nur für diesen Tag** (±). Sie fließt in das flexible Makro (Rest oder %); sind alle Makros fest in Gramm, wandert sie in die Kohlenhydrate.

**Warum Snapshots?** Ändert man das Profil „1× Training“ im März, sollen die Januar-Tage weiterhin gegen ihre damaligen Ziele ausgewertet werden. Bearbeitet man ein Profil, wird nur „heute“ aktualisiert (falls heute dieses Profil gilt), alle künftigen Tage folgen automatisch.

**Beispiel (80 kg, Standardprofile):**

| Profil | kcal | Protein | Fett | Kohlenhydrate |
|---|---|---|---|---|
| 🛋️ Ruhetag | 2200 | 1,8 g/kg → 144 g | 30 % → 73 g | Rest → 241 g |
| 🏋️ 1× Training | 2700 | 2,0 g/kg → 160 g | 25 % → 75 g | Rest → 346 g |
| 🔥 2× Training | 3200 | 2,0 g/kg → 160 g | 25 % → 89 g | Rest → 440 g |

Die Startwerte sind nur Platzhalter und werden in der App angepasst.

## 6. Produktdatenbank & Barcode-Scanner

**Ablauf Scan → Eintrag (Schritt 2):**

```
Kamera (expo-camera) → normalizeBarcode() [Prüfziffer, UPC→EAN-13]
  → lokaler Cache (foods.barcode)            ── Treffer → Portion wählen → Eintrag
  → Food-Service /barcode/:gtin (oder OFF-API) ── Treffer → mapOffProduct() → Cache → Eintrag
  → nicht gefunden → „Produkt anlegen“ (Nährwerttabelle abtippen, optional an OFF melden)
```

**Datenquellen**

| Quelle | Inhalt | Hinweise |
|---|---|---|
| Open Food Facts | Mehrere Mio. Markenprodukte, stark in DE/FR, Barcode-Zuordnung | Lizenz ODbL (Namensnennung, Share-Alike für die Datenbank), Bilder CC BY-SA. API-Limits: 100 Produktabfragen/min; für die Suche gelten deutlich niedrigere Limits, und für Massenabfragen verweist OFF auf die Daten-Exporte. Pflicht: aussagekräftiger User-Agent. Mikronährstoffe fehlen bei vielen Produkten |
| BLS 4.0 (Max Rubner-Institut) | > 7.000 generische Lebensmittel mit bis zu 138 Nährstoffen | Seit Dezember 2025 kostenfrei. **Vor der Einbindung die genauen Nutzungs-/Weitergabebedingungen prüfen** |
| Eigene Lebensmittel | Vom Nutzer angelegt | Werden synchronisiert |

**Strategie für „sehr groß“ und schnell:** Der Food-Service importiert regelmäßig den OFF-Export (gefiltert auf DACH-Produkte mit Nährwerten) plus BLS in Postgres und bietet Suche und Barcode-Lookup an. Die App fragt diesen Dienst an, nur als Fallback direkt die OFF-API (ein Barcode pro Scan liegt weit unter dem Limit). Offline helfen der lokale Cache aller je genutzten Produkte, Favoriten/Zuletzt verwendet sowie ein optionales Offline-Paket (BLS + die häufigsten DACH-Produkte als SQLite-Asset).

**Mikros ehrlich anzeigen:** `sumNutrients` zählt pro Nährstoff, wie viele Einträge einen Wert hatten (`coverage`). Die UI zeigt z. B. „Vitamin C: 45 mg (3 von 7 Einträgen mit Angabe)“, statt fehlende Werte als 0 zu werten.

## 7. Cloud-Sync (optional, Schritt 5)

- **Prinzip:** local-first. Die App funktioniert vollständig ohne Konto; Sync spiegelt nur.
- **Push:** alle Zeilen mit `dirty = 1` werden gebündelt an `sync_push` (Postgres-RPC) gesendet. Upsert mit Last-Write-Wins-Schutz: `… ON CONFLICT (user_id, id) DO UPDATE … WHERE excluded.updated_at > t.updated_at`. Danach `dirty = 0`.
- **Pull:** Jede Server-Zeile bekommt per Trigger eine monoton steigende `server_rev` (bigserial). Der Client holt `WHERE server_rev > :cursor` und speichert den neuen Cursor in `sync_state`.
- **Löschen:** nur Tombstones (`deleted_at`), damit Löschungen auf allen Geräten ankommen.
- **Sicherheit:** Row-Level-Security `user_id = auth.uid()` auf allen Tabellen.
- **Konflikte:** Für einen Nutzer mit mehreren Geräten genügt LWW je Zeile; Tagebucheinträge sind praktisch append-only. Bei Problemen durch Uhrabweichung später Hybrid Logical Clocks statt `Date.now()`.
- **Nicht synchronisiert:** OFF/BLS-Cache (wird neu geladen). Einträge enthalten ihre Nährwerte selbst, das andere Gerät braucht das Produkt also nicht.
- **Alternative:** PowerSync oder ElectricSQL als fertige Sync-Schicht, falls der Eigenbau zu aufwendig wird.

## 8. UI-Konzept

- **Tabs:** Tagebuch · Suche/Scan (Schritt 2) · Statistik (Schritt 4) · Profile
- **Tagebuch:** Datum wischen/blättern, **Profil-Chip oben** (ein Tipp → Sheet mit Profilen und kcal-Anpassung), große „kcal übrig“-Zahl, Makrobalken, vier Mahlzeiten mit „+“.
- **Ziel beim Eintragen:** gescanntes Produkt in höchstens drei Tipps im Tagebuch (Scan → Menge → Hinzufügen).
- **Profile:** Profile anlegen/duplizieren/archivieren, Makros wahlweise in g, %, g/kg oder „Rest“ mit Live-Vorschau; Wochenplan als Emoji-Raster; Körpergewicht.
- Dark Mode, Screenreader-Labels, keine Farbinformation ohne Text.

Screenshots aus Schritt 1 (Web-Build, 390 × 844): siehe `docs/screenshots/`.

## 9. Roadmap

| Schritt | Inhalt | Fertig, wenn … |
|---|---|---|
| **1 ✅** | Fundament: Projekt, Domänenkern, SQLite-Schema + Migrationen, Tagesprofile, Wochenplan, Tagebuch mit Schnelleintrag, Tests | Profile umschaltbar, Ziele korrekt, Daten bleiben nach Neustart erhalten |
| 2 | Lebensmittelsuche (lokal FTS5 + Online), Barcode-Scanner, Portionsauswahl, Zuletzt verwendet/Favoriten | Produkt scannen und in ≤ 3 Tipps eintragen |
| 3 | Eigene Lebensmittel, Rezepte, Mahlzeit-Vorlagen, Wasser, Gewichtsverlauf, Eintrag bearbeiten/kopieren | Typischer Tag ohne Schnelleintrag erfassbar |
| 4 | Statistik (Woche/Monat, Ziel-Erfüllung je Profil), Mikronährstoff-Übersicht mit Coverage, DGE-Vorschläge | Wochenbericht, Mikros pro Tag sichtbar |
| 5 | Konto + Cloud-Sync (Supabase), Export/Import (JSON/CSV) | Zwei Geräte bleiben konsistent, offline-Änderungen werden nachgezogen |
| 6 | Food-Service mit OFF-Import + BLS, Health-Integration (Aktivität → optionaler Profilvorschlag), Fasten-Timer, Erinnerungen | Suche über den eigenen Index < 300 ms, Profilvorschlag aus Trainingsdaten |

## 10. Schritt 1 im Detail (umgesetzt)

| Bereich | Dateien |
|---|---|
| Domäne | `src/domain/nutrients.ts`, `goals.ts`, `day-plan.ts`, `diary.ts`, `barcode.ts`, `openfoodfacts.ts`, `dates.ts`, `ids.ts` |
| DB | `src/db/schema.ts`, `src/db/client.ts` (nativ), `src/db/client.web.ts` + `web-persistence.ts` (Web), `src/db/live.ts` + `changes.ts` (reaktive Abfragen), `drizzle/0000_init.sql` |
| Web-App | `scripts/pwa.mjs` (Manifest, Service Worker, iOS-Meta-Tags), `public/icons/`, `.github/workflows/deploy-web.yml` |
| Repositories | `src/data/profiles.ts`, `day-plans.ts`, `diary.ts`, `foods.ts`, `settings.ts`, `weights.ts`, `seed.ts` |
| UI | `src/app/(tabs)/index.tsx` (Tagebuch), `(tabs)/profiles.tsx`, `day-profile.tsx`, `add-entry.tsx`, `profile/[id].tsx` |
| Tests | `tests/*.test.ts` – 33 Tests (Änderungsverfolgung, Zielberechnung, Profil-Auflösung, Snapshots, Barcode inkl. UPC-E, OFF-Mapping, Repositories gegen echte SQLite-Migration) |

Barcode-Normalisierung, OFF-Mapping und Produkt-Cache (`upsertOffFood`, `findFoodByBarcode`, `addFoodEntry`) sind bereits implementiert und getestet; in Schritt 2 kommen Kamera-Screen, Netzwerkzugriff und Such-UI dazu.
