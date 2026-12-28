# PeriFlow

**Digitales perioperatives Workflow-Management** · interaktiver, nicht-klinischer Prototyp

PeriFlow führt einen chirurgischen Fall durch sechs Phasen, von der OP-Planung bis zum Fallabschluss. Alle Berufsgruppen arbeiten am selben Fall. Personen, Befunde, Schnittstellen und Kennzahlen sind erfunden.

> Demoumgebung – nicht für den klinischen Einsatz. Kein Medizinprodukt, keine Aussage zu regulatorischer Konformität.

## Starten

**Ohne Installation:** `dist-single/index.html` doppelklicken (Chrome oder Edge). Die Datei enthält alles, auch die Schrift. Internet ist nicht nötig.

**Mit Node.js (ab Version 22):**

```bash
npm install
```
```bash
npm run build
```
```bash
npm start
```

Danach http://localhost:4173 öffnen. Internet wird nur für `npm install` gebraucht. Für die Entwicklung: `npm run dev`.

## Tests

| Befehl | Prüft |
|---|---|
| `npm run typecheck` | TypeScript, strict |
| `npm test` | Fachlogik: Freigaben, Abweichungen, Notfallpfad, Übergabe, Abschluss |
| `npm run e2e` | Vollständige Demoabläufe im Browser (vorher `npm run build`, einmalig `npx playwright install chromium`) |

## Fünf-Minuten-Demo (Szenario B)

**Vorher:** Demosteuerung → „Demo zurücksetzen“, Browser auf 100 %, Rolle OP-Koordination.
Unter „Nächster Schritt liegt bei …“ wechselt „Als diese Rolle fortfahren“ mit einem Klick die Rolle.

| Zeit | Rolle | Klicks | Kernaussage |
|---|---|---|---|
| 0:00 | OP-Koordination | OP-Plan → Hartwig, Thomas | „Ein gemeinsamer Fall. Sieben von sieben Voraussetzungen erfüllt.“ |
| 0:30 | *Demosteuerung* | „Neuen Laborbefund simulieren“ | „Hb 9,8 nach der Freigabe. Drei Punkte fallen zurück, die Freigabe bleibt nicht stillschweigend bestehen.“ |
| 0:50 | Anästhesie | „Befund prüfen“ → Weitere Diagnostik → Kontroll-Blutbild, Blutgruppe → anfordern | „Importiert ist nicht geprüft.“ |
| 1:20 | Chirurgie | „Diagnostik veranlassen“ | „Die Aufgabe hat eine verantwortliche Person.“ |
| 1:35 | *Demosteuerung* | „Angeforderte Befunde eintreffen lassen“ | |
| 1:45 | Anästhesie | zweimal „Befund prüfen“, dann „Freigabe erneut prüfen“ | „Die Entscheidung bleibt ärztlich.“ |
| 2:15 | Stationsärztlicher Dienst | Labor und Blutprodukte bestätigen, „Freigabe erneut prüfen“ | „Jede betroffene Freigabe wird einzeln erneuert.“ |
| 2:35 | Stationspflege | „Patient zum OP freigeben“ | „Phasenwechsel nur durch eine bewusste Aktion.“ |
| 2:45 | OP-Pflege | „Patient:in im OP übernehmen“, Sign-in 1 zeigen | „Daten werden wiederverwendet, Bestätigungen nie. Die doppelte Identitätsprüfung ist Absicht.“ |
| 3:10 | *Demosteuerung* | Springen: „Laufender Eingriff“ | „Drei Berufsgruppen dokumentieren parallel. Ereigniszeit und Dokumentationszeit sind getrennt.“ |
| 3:35 | *Demosteuerung* | Springen: „Postoperative Übergabe“ | |
| 3:40 | Anästhesie → Aufwachraum | „Übergabe vorbereiten“, Abschnitte prüfen, „Übergabe bestätigen“ | „Der OP-Bericht fehlt noch. Die Verlegung hält das nicht auf.“ |
| 4:25 | Chirurgie | „OP-Bericht vorbereiten“ | „Entwurf aus vorhandenen Daten, ärztlich zu prüfen. Klinische Übergabe und Fallabschluss sind getrennt.“ |
| 4:45 | – | Auswertungen | „Das würde ich in einer Pilotphase messen. Die Zahlen sind synthetisch.“ |

**Mit mehr Zeit:** Zähldifferenz im Sign-out melden (Phase 5, OP-Pflege). Oder Szenario C: Abweichung begründen, Notfallpfad, dokumentierte Transfusionsablehnung.

**Wenn etwas hakt:** „Demo zurücksetzen“ stellt den Ausgangszustand her. Mit „Zu Abschnitt springen“ kommen Sie zurück an die richtige Stelle.

## Fachlogik in Kürze

- **Drei Wege:** regulärer Ablauf, begründete Abweichung (nur dringlich oder Notfall) und zeitkritischer Notfallpfad. Nicht durchgeführte Prüfungen bleiben immer „Nicht bestätigt“.
- **Der Notfallpfad hebt nicht auf:** Behandlungsablehnung, widerrufene Einwilligung, gemeldete Abweichung bei Identität, Eingriff oder Eingriffsort.
- **Freigabe und Tatsache sind getrennt:** Ein erfolgter Schnitt ohne Time-out lässt sich dokumentieren. Er wird markiert und gilt nicht als Freigabe.
- **Sign-in:** zwei unabhängige Stufen, Zuständigkeit in den Einstellungen wählbar. Zwei ärztliche Personen sind nicht vorgeschrieben.

Die Begründungen stehen in `PRODUCT_SPEC.md`.

## Architektur

```
src/domain/     Fachlogik ohne React: Typen, Regeln (rules), Aktionen (engine), Vorlagen, Checkpoints (autoplay)
src/data/       erfundene Personen, Fälle und Kennzahlen
src/store/      Zustand-Store, Speicherung im Browser, Demozeit
src/components/ Designsystem, Navigation, Demosteuerung
src/features/   Seiten und die sechs Phasen
```

Jede Änderung läuft über `run()` in `engine.ts`. Oberfläche, Checkpoints und Tests nutzen dieselben Regeln. Die Begründung an einem deaktivierten Button stammt aus derselben Prüfung, die die Aktion ausführt.

React, TypeScript, Vite, Tailwind CSS, Radix-Bausteine nach shadcn/ui-Muster, Lucide, Recharts, Zustand.

## Grenzen

- Rollenwechsel ist eine Demofunktion, keine Anmeldung und kein Berechtigungskonzept.
- Das Protokoll liegt im Browser und ist nicht manipulationssicher.
- Nicht umgesetzt: Ausfallkonzept, echte Schnittstellen und Scanner, Datenschutzfunktionen, gleichzeitige Nutzung auf mehreren Geräten, Weiterverlegung vom Aufwachraum auf Station.
- Die Demozeit springt an einzelnen Stellen vor, damit der Ablauf zum OP-Plan passt.
- „Relevanter Befund“ heißt: neuer Befund in einer überwachten Kategorie. PeriFlow bewertet keine Befunde.
- Optimiert für Laptops ab 1440 × 900.
