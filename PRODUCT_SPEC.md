# PeriFlow: Product Specification

**Digitales perioperatives Workflow-Management** · interactive, non-clinical prototype
Status: **approved, version 1.1.** Includes the changes from the approval round (section 11).

Spec text is English; everything in „…" is literal German UI copy.
`[CASE]` = stated in the submitted case study · `[BRIEF]` = stated in the project brief · `[ASSUMPTION]` = my proposal, please check.

**Short on time?** Read section 3 (conflicts in the source material), section 6.4 (deviations and emergencies) and section 9 (demo journey).

---

## 1. Sources analyzed

| Source | Result |
|---|---|
| Case assignment (4 pages) | Fully read. Asks for actors, actions, entry/exit conditions, before/after and edge cases for each step. |
| Submitted case study (15 pages) | Fully read, including the diagrams on pp. 9–15. **Primary specification.** |
| Workflow diagram file (7 pages: overview + 6 workflows) | Fully read. Its embedded diagram source was also extracted, so nodes and connections were checked as data and not only by eye. |
| Visual reference (1672 × 941 image) | Analyzed in section 7. |

Nothing was unreadable. Two sources disagree with each other, see 3.1.

---

## 2. Extracted workflow logic

### 2.1 The six phases `[CASE]`

| # | Phase | Entry | Decision node | Exception path → returns to | Exit |
|---|---|---|---|---|---|
| 1 | OP-Planung | Surgical indication established | Required resources available? | Coordinator escalates, reallocates or postpones → resource review | Scheduled, or assigned to emergency pathway |
| 2 | Präoperative Vorbereitung | Surgical case created | Required clearances complete **and valid**? | Responsible clinician resolves, or documents justified emergency deviation → readiness status | Ward team releases patient for OR transfer |
| 3 | OP-Aufnahme und Sign-in | Patient released for transfer | Anesthesiologist confirms readiness? | Team resolves discrepancy, postpones or assesses emergency exception → risk display | Ready for anesthesia |
| 4 | Intraoperativer Verlauf | Sign-in complete, anesthesia readiness confirmed | Team confirms readiness for incision? | Team resolves discrepancy before proceeding, escalates → time-out | Procedure nearing completion |
| 5 | OP-Abschluss und Sign-out | Procedure nearing completion | All sign-out requirements met? | Team investigates and escalates per SOP → final count | Ready for postoperative transfer |
| 6 | Postoperative Übergabe und Fallabschluss | Ready for transfer | Required documentation complete? | System assigns missing documentation tasks → clinicians complete records | Case closed, care continues |

### 2.2 Order of steps inside each phase

1. **Planung:** surgeon registers procedure, site, urgency, resource needs → system creates case and tasks → coordinator reviews staff, room, equipment, postoperative capacity → *decision* → coordinator assigns date, room, team.
2. **Vorbereitung:** surgeon and anesthesiologist assess and obtain consent → **in parallel** ward physician (consent, labs, imaging, medication, allergies, blood products, site marking → medical clearance) and ward nurse (identity, fasting, preparation, belongings, screening, transport needs → nursing clearance) → shared readiness → *decision* → release.
3. **Sign-in:** transport and acceptance → **Sign-in 1**, designated staff (identity, wristband, procedure, site marking, consent) → **Sign-in 2**, anesthesiologist (identity, allergies, airway/aspiration risk, equipment) → risks displayed → *decision*.
4. **Intraoperativ:** monitoring and induction → anesthesiologist confirms readiness for surgery → clearance displayed → positioning, sterile setup → **time-out** (identity, site, procedure, risks, antibiotics, imaging, instruments, counts, sterility, implants) → *decision* → procedure with parallel documentation.
5. **Sign-out:** final count, implants, specimens → *decision* → surgeon documents actual procedure, orders, destination → team confirms sign-out → emergence or continued ventilation, transfer readiness.
6. **Übergabe:** destination determined with receiving team (AWR / ITS–IMC / Station) → receiving team accepts → surgical and anesthesia records approved → *decision* → closure.

### 2.3 Functional requirements carried into the prototype

| ID | Requirement | Source | Module |
|---|---|---|---|
| R1 | One shared case; role-specific tasks, owner, risks, next action | CASE cross-functional | all |
| R2 | OR schedule with resource conflicts, postoperative capacity, source and freshness | CASE 1 | 1 |
| R3 | Postpone, cancel, reprioritize only with a reason; time-sensitive items are reassessed | CASE 1 | 1 |
| R4 | Readiness identifies missing, expired or changed items and their owner | CASE 2, acceptance criterion | 3 |
| R5 | Relevant change after clearance triggers review, never silent retention | CASE acceptance criterion | 3 |
| R6 | Imported data shows source and time; import ≠ reviewed | CASE acceptance criterion | 3, 4, 7 |
| R7 | Diagnostic loop: anesthesia → surgeon → result → anesthesia reassesses | CASE "Anesthesia Clearance" | 3 |
| R8 | Two independent sign-in stages; the identity check is deliberately repeated | CASE 3, Swiss cheese model | 4 |
| R9 | Concurrent documentation without overwriting; event time ≠ entry time; corrections preserved | CASE 4 | 5 |
| R10 | Count, implant and specimen discrepancies stay visible and escalate | CASE 5 | 6 |
| R11 | Structured orders reused in the handover | CASE 5, 6 | 6, 7 |
| R12 | Transfer is separate from documentation closure; missing reports create tasks and do not block transfer | CASE 6, acceptance criterion | 7 |
| R13 | Drafts from templates, clinician review before finalization; amendments after closure | CASE 6 | 7, 8 |
| R14 | Justified, authorized, attributable deviations; no silent override | CASE safety | 3, 4 |
| R15 | Configurable, versioned checklists; historical records keep their version | CASE cross-functional | 4 |
| R16 | Audit trail of attributable actions | CASE data protection | all |

**In the case study but out of prototype scope:** downtime mode, real interfaces (HIS, devices, barcode), GDPR controls, patient portal, live prediction of remaining surgery time. The README will list them as limitations.

---

## 3. Conflicts, ambiguities and gaps

### 3.1 Conflicts between your documents

**C1: Two versions of Workflow 4.** The submitted case study (p. 13) contains two steps between induction and positioning that the separate diagram file does **not**: "Anesthesiologist confirms readiness for surgery" and "System records and displays anesthesia clearance". The case study PDF was created about three hours after the diagram file.
→ *I follow the submitted case study.* The step appears as „OP-Freigabe nach Einleitung". **Take the case study version into the interview.**

**C2: The „Anästhesiologische Freigabe" in phase 2 is not a node in Workflow 2.** The diagram has a ward physician and a nursing clearance. The anesthesia clearance loop is described only in the text, under "Expansion opportunities", and "deeper diagnostic request/result loops" are prioritized as **Next**, not MVP.
→ *I implement it as the brief demands.* **Expect the question** why the live demo centers on a non-MVP feature. A possible answer: it is the clearest demonstration of the MVP acceptance criterion "a change after clearance triggers review"; the full request loop is the extension on top.

**C3: The ward physician's clearance has no place in the brief.** Workflow 2 requires it, but it is not among the six readiness items and there is no ward physician role.
→ *Decided (D1):* „Ärztliche Stationsfreigabe" is a separate seventh readiness item with its own simulated role „Stationsärztlicher Dienst".

**C4: Who determines the destination?** Workflow 5: the surgeon. Workflow 6: the anesthesiologist with the receiving team.
→ *Modeled as two facts:* „Geplantes Verlegungsziel" (Chirurgie, phase 5) and „Bestätigtes Verlegungsziel" (Anästhesie, phase 6). If they differ, a reason is required and both remain visible.

### 3.2 Logic gaps in the workflows

| # | Gap | Resolution |
|---|---|---|
| G1 | In Workflow 3 the "Reassess" arrow returns to the risk display, **not** to the check that failed. A resolved identity discrepancy would not be re-verified. | The affected check must be actively confirmed again. |
| G2 | In Workflow 5 the decision "all sign-out requirements met?" comes before orders are written, but the text says sign-out needs checks **and** orders. | Two gates: „Abschlusskontrolle" (counts, implants, specimens), then „Sign-out" (adds procedure and orders). |
| G3 | "Document once, reuse" conflicts with deliberate repeated identity checks. | Data is reused, **confirmations never are**. Identity is shown at each stage but never pre-ticked. |
| G4 | No rule for a finding that arrives after phase 2. | Before incision: phase 2 gets „Klärungsbedarf" and the next gate is blocked. After incision: visible notice requiring acknowledgement, never blocking. `[ASSUMPTION]` |
| G5 | "Relevant" finding is undefined. | Deterministic rule: any new result in a monitored category (e.g. Blutbild, Gerinnung) after clearance triggers review. The system does not judge clinical significance. Trade-off: possible alert fatigue, so categories are configurable. `[ASSUMPTION]` |
| G6 | Who may deviate, and from what, is undefined. | Decided (D2), see 6.4. |
| G7 | Who prepares the handover and who closes the case is undefined. | Anästhesie prepares, receiving team accepts. Chirurgie closes, only once the system finds documentation complete. `[ASSUMPTION]` |
| G8 | Later transfer from recovery room to ward is not covered. | Out of scope. The exit is the first accepted handover, as in the case study. Recovery milestones can still be recorded. |
| G9 | Transport, diagnostics and blood bank are actors without a demo role. | Acceptance in the OR is recorded by OP-Pflege. Diagnostics are simulated in the demo panel. |

**Cosmetic, diagram file only:** Workflow 1 and Workflow 3 each contain a duplicate "No" connector, visible as a doubled arrowhead, and Workflow 6 has one connector with a loose end. Worth fixing if you show the file.

### 3.3 Problems in the visual reference

- The primary button „Freigabe bestätigen" is active although 2 of 6 prerequisites are open. This contradicts the case study. In PeriFlow it is disabled, with the reasons listed.
- Typo „Siigmaresektion"; mixed icons in the owner column; English terms („OP-Readiness", „Checklisten/Readiness"). PeriFlow uses „OP-Bereitschaft".
- Logo, product name and user initials are removed. Patient name and case number are replaced.

### 3.4 Color contrast (calculated, WCAG AA requires 4.5:1 for normal text)

| Proposed color | Issue | Resolution |
|---|---|---|
| Warning `#B7791F` | 3.6 on white, 3.3 on tint | Icons and borders only; text on tint uses `#8A5A12` (5.4) |
| Secondary text `#64748B` | 4.8 on white, but 4.4 on app background and 4.2 on light teal | On tinted surfaces use `#566476` (5.6 / 5.3) |
| Secondary teal `#008F83` | 4.0 on white | Icons, progress and graphics; not body text |
| Success `#16835F` | 4.7 on white, 4.2 on light teal | Text on tint uses `#0F6B4D` |
| Critical `#C53030` | 5.5 on white, 4.8 on tint | Passes, unchanged |

Your palette stays intact; only darker text companions are added.

---

## 4. Architecture

```
React UI ──command──▶ Zustand store ──▶ domain engine (pure TypeScript)
   ▲                       │              ├─ guards: allowed? if not, why?
   └──── selectors ◀───────┘              ├─ transitions
                           │              └─ audit events
                       localStorage
```

**Rules**

1. **All changes go through commands** (`requestDiagnostics`, `confirmClearance`, …). The engine returns either a new case with audit event, or a list of German reasons. The same reasons appear next to disabled buttons, so UI and rules cannot diverge.
2. **Status is derived, not stored.** Readiness, next action, phase flags and tasks are calculated from the case. „4 von 7" cannot become out of date.
3. **Documentation is append-only.** Corrections create a new version referencing the old one.
4. **Simulated clock.** Time starts at 07:05 on the current date and moves with actions, so every demo run looks identical.

**Stack:** React, TypeScript (strict), Vite, Tailwind CSS, shadcn/ui, Lucide, Recharts, Zustand, Vitest, Playwright. Inter is bundled locally; no network requests at runtime.

**Interview safety net:** besides the normal build, a **single HTML file** that opens by double-click without Node or a server.

```
src/
  domain/      types, engine, guards, readiness, tasks, templates (no React)
  data/        synthetic patients, staff, checklist templates, analytics
  store/       Zustand store, persistence, demo controls, clock
  components/  design system, shell, clinical building blocks
  features/    plan, case (phase1–phase6), tasks, patients, analytics, settings
tests/         unit (domain) and e2e (demo journey)
```

---

## 5. Domain model

| Entity | Key content |
|---|---|
| `Patient` | name, date of birth, sex, allergies, history, medication, each with provenance |
| `SurgicalCase` | patient, procedure, site, urgency, ASA, team, room, time, current phase, four status axes |
| `Finding` | category, values with previous value and unit, `source`, `receivedAt`, **`review`** (null, or by whom, when, assessment) |
| `DiagnosticRequest` | requested by, reason, tests, assigned role, `angefordert → veranlasst → Befund da → bewertet` |
| `Clearance` | type, clinician, time, **findings it was based on**, validity |
| `ReadinessItem` | *derived:* status, owner, timestamp, reason, source |
| `ChecklistRun` | template **and version**, items with reused data, confirmation (who/when), discrepancy and resolution |
| `Deviation` | affected requirement, reason, risk assessment, measures, responsible clinician, follow-up task |
| `TimelineEvent` | category, `eventTime`, `documentedAt`, role, source (manuell / Gerät simuliert / System), correction link |
| `PostopOrder`, `Handover` | structured orders; draft → prepared → accepted, planned and confirmed destination |
| `Report` | OP-Bericht, Anästhesieprotokoll: `Ausstehend → Entwurf → Finalisiert`, amendments |
| `Task`, `Notification` | *derived* from the case: owner role, due time, link to the exact place |
| `AuditEvent` | actor, role, time, action, before/after |

**Provenance:** „Importiert · Labor (simuliert) · 07:12 · **nicht geprüft**" versus „Geprüft · Dr. … · 07:18". Both are always text plus icon, never color alone.

---

## 6. State model

### 6.1 Four independent status axes

| Axis | States |
|---|---|
| Terminierung | Angemeldet · Eingeplant · Ressourcenkonflikt · Notfallpfad · Verschoben · Abgesagt |
| Klinische Bereitschaft *(derived)* | Unvollständig · Prüfung erforderlich · Blockiert · Bereit · Bereit mit begründeter Abweichung |
| Verlegung | Auf Station · Zum OP freigegeben · Im OP · Verlegungsbereit · Übergabe vorbereitet · Übernommen |
| Dokumentation | Offen · Entwurf · Teilweise finalisiert · Vollständig · Fall abgeschlossen |

### 6.2 Phase transitions (always an explicit action, never by viewing)

| Transition | Action | Role | Guard |
|---|---|---|---|
| 1 → 2 | „OP-Termin bestätigen" | OP-Koordination | staff, room, equipment, postoperative capacity reviewed; or emergency pathway |
| 2 → 3 | „Patient zum OP freigeben" | Stationspflege | every item Erfüllt, Nicht zutreffend or Begründete Abweichung; no unreviewed finding |
| 3 → 4 | „Anästhesiebereitschaft bestätigen" | Anästhesie | arrival accepted, Sign-in 1 and 2 complete, no open discrepancy, readiness still valid |
| *within 4* | „OP-Freigabe nach Einleitung erteilen" | Anästhesie | monitoring and induction documented |
| *within 4* | „Time-out bestätigen" | OP-Pflege, for the team | post-induction clearance, all items active, no open discrepancy. **Required for release of the incision.** An incision that already happened can always be documented and is flagged (6.5) |
| 4 → 5 | „OP-Abschluss einleiten" | Chirurgie | incision documented |
| 5 → 6 | „Verlegungsfähigkeit bestätigen" | Anästhesie | sign-out confirmed, orders reviewed, ventilation status documented |
| *within 6* | „Übergabe bestätigen" | Aufwachraum | handover prepared and sections reviewed. **Missing reports do not block** |
| *within 6* | „Fall abschließen" | Chirurgie | handover accepted, both reports finalized |

Stepper states: „Abgeschlossen", „Aktuelle Phase", „Ausstehend", and „Klärungsbedarf" as an overlay on any phase. Opening another phase shows a banner „Ansicht: Phase … Der Fall befindet sich in Phase …" with a return button.

### 6.3 Readiness items

| Item | Owner | Fulfilled when |
|---|---|---|
| Chirurgische Einwilligung | Chirurgie | documented and not withdrawn |
| Anästhesiologische Einwilligung | Anästhesie | documented and not withdrawn |
| Diagnostische Befunde | Anästhesie | required findings present, **all reviewed**, no open request |
| Ärztliche Stationsfreigabe | Stationsärztlicher Dienst | consent, labs, imaging, medication, allergies, blood products and site marking checked, clearance explicitly given **and** no newer monitored finding |
| Pflegerische Vorbereitung | Stationspflege | identity, fasting, preparation, belongings, screening, transport needs |
| Ressourcenverfügbarkeit | OP-Koordination | reused from phase 1, not entered again |
| Anästhesiologische Freigabe | Anästhesie | explicitly given **and** no newer monitored finding |

**Reassessment loop**

```
Alle Voraussetzungen gültig (7/7)
  └─ new monitored finding ─▶ Befunde: Prüfung erforderlich
                              Stationsfreigabe: Prüfung erforderlich
                              Anästhesiologische Freigabe: Prüfung erforderlich  (4/7)
       └─ „Befund prüfen" (Anästhesie)
            ├─ sufficient ───────────────▶ both clearances „Freigabe erneut prüfen" ─▶ 7/7
            ├─ „Diagnostik anfordern" ─▶ task Chirurgie „Diagnostik veranlassen"
            │     └─ result arrives (unreviewed) ─▶ task Anästhesie ─▶ back to „Befund prüfen"
            └─ „Freigabe nicht erteilen" ─▶ Blockiert, notifies Chirurgie and OP-Koordination
```

The original clearance is never deleted; it is shown as „Erteilt 06:48 · überholt durch neuen Befund 07:12".

### 6.4 Three pathways (decision D2)

| | Regulärer Ablauf | Begründete Abweichung | Zeitkritischer Notfallpfad |
|---|---|---|---|
| Purpose | Default | One named requirement cannot be met | Care cannot wait for digital documentation |
| Available for | all cases | Dringlich, Notfall | any case, activated by a physician with a reason |
| Effect | Gates require complete verification | The named item no longer blocks; the others still do | Gates no longer block because of missing documentation |
| Record | confirmed items | reason, risk assessment, measures, responsible clinician | every unmet item is stored as „Nicht bestätigt" |
| Afterwards | – | follow-up task | one follow-up task per unmet item |

- A check that was not performed is **never** shown as completed, in any pathway.
- **Refusal of treatment.** A documented, applicable refusal or a withdrawn consent is not lifted by the emergency pathway. If it covers the procedure, activation is refused. If it covers a single measure (e.g. transfusion), it stays visible in every phase and in the handover. Only a physician can document, with a stated basis, that a refusal was revoked or does not apply. The software does not judge applicability.
- **Known contradictions are not missing documentation.** A *reported* identity, procedure or site discrepancy must be clarified even in the emergency pathway. A check that has merely not been documented does not block it. `[ASSUMPTION]`
- For missing consent in an emergency, the UI records the clinician's stated basis. The system does not judge whether it applies.
- Discrepancy path for all checklists: „Abweichung melden" → gate blocked, clarification task → resolution documented → item confirmed again.

### 6.5 Prospective approval versus retrospective documentation

- **Approval** („Freigabe", „bestätigen") concerns something that is about to happen. It is refused while requirements are missing.
- **Retrospective documentation** („Bereits erfolgt? Nachträglich dokumentieren") records something that did happen. It is never refused because a confirmation is missing. It needs the actual time and a reason, does **not** create an approval, marks the discrepancy and creates follow-up tasks.
- Follow-up tasks are resolved as „durchgeführt um …" or „nicht durchgeführt", each with a note. The original gap remains visible.
- Open follow-up tasks block administrative closure only, never care or transfer.

### 6.6 Configurable responsibilities

Two independent sign-in stages remain. „Einstellungen" defines which professional role performs each stage and whether two different people are required (default: yes). Two physicians are not required. Defaults: Sign-in 1 OP-Pflege, Sign-in 2 Anästhesie, which may be a nurse anesthetist. Confirming anesthesia readiness remains a physician's action.

---

## 7. Design system

**From the reference, kept:** white patient header card, horizontal stepper, three-column workspace, readiness table with status pills, progress ring „x von 7", right rail with next steps and warnings, calm petrol on cool grey.
**Changed:** own brand, denser tables, disabled action with reasons, demo indicator, role in the top bar.

**Wordmark:** „PeriFlow" in Inter SemiBold. Icon: three nodes joined by one continuous path, representing connected phases. Own SVG.

**Layout at 1440 × 900**

```
┌ PeriFlow ─ Suche ─────── Demoumgebung · 🔔 · Rolle: Anästhesie ▾ ┐ 56
├ Nav 200 ┬ Patient header (sticky) ───────────────────────────────┤ 76
│         ├ Stepper, 6 phases ─────────────────────────────────────┤ 76
│         ├ Sections 180 ┬ Workspace ~700 ┬ Nächste Schritte 300 ──┤
└─────────┴──────────────┴────────────────┴────────────────────────┘
```

- **Type:** Inter 14 px base; 20 page title, 16 card title, 13 table, 12 metadata; tabular figures for times and values.
- **Spacing:** 4 px grid. Radius 10 px cards, 8 px controls. One light shadow level.
- **Buttons:** one petrol primary per workspace, always in the right rail; secondary outlined; destructive outlined in red.
- **Disabled actions** list what is missing, with a link to each item.
- **Status pill:** icon + German text + tint.
- **Keyboard:** full tab order, visible focus, space confirms a check, Ctrl/⌘ K opens search.

---

## 8. Screens

| Screen | Content |
|---|---|
| **Übersicht** | role-specific: my open tasks, my cases today, items needing clarification |
| **OP-Plan** | rooms over time and case table: procedure, start, team, Freigabestatus, open tasks, potential delays, conflicts |
| **Patient:innen** | searchable list, opens the case |
| **Aufgaben** | filter „Meine Rolle / Alle", owner, due time, jump to the exact place |
| **Fall → Phase 1–6** | persistent header and stepper. Sections: „Aktuelle Phase", „Fallübersicht", „Befunde", „Checklisten", „Dokumentation", „Verlauf" (audit) |
| **Auswertungen** | five KPIs, permanently labeled „Synthetische Demodaten – keine gemessenen klinischen Ergebnisse" |
| **Einstellungen** | checklist templates with versions; optional items can be switched, mandatory items are locked; monitored finding categories |
| **Demosteuerung** | separate, visually distinct drawer: the four controls from the brief plus „Zu Abschnitt springen" |

**Demo cases (all fictional)**

| | Case | Starting point |
|---|---|---|
| A | Karin Lindner, 52, elektive laparoskopische Cholezystektomie | phase 2, 7/7, ready for release |
| **B** | Thomas Hartwig, 64, elektive laparoskopische Sigmaresektion, ASA III, Latexallergie | phase 2, 7/7, clearance 06:48. Simulation: Hb 9,8 g/dl (previously 11,4), 07:12. Follow-up: Kontroll-Hb, Gerinnung, Blutgruppe/Antikörpersuchtest |
| C | Helga Krüger, 79, dringliche explorative Laparotomie bei mechanischem Ileus | phase 2, not fasted and echocardiography pending → documented deviation, elevated aspiration risk carried to sign-in. Documented refusal of blood transfusion |

Three background cases fill the OR plan, including one resource conflict and one case with accepted handover but a missing report. They use the same engine and can be opened.

---

## 9. Five-minute live demonstration (Scenario B)

| Time | Role | Action | Point made |
|---|---|---|---|
| 0:00 | OP-Koordination | OP-Plan → open Hartwig | One shared case, 7 von 7 |
| 0:30 | *Demosteuerung* | „Neuen Laborbefund simulieren" | 4 von 7, both clearances flagged, release blocked **with reasons** |
| 1:00 | Anästhesie | „Befund prüfen" → „Diagnostik anfordern" | Imported ≠ reviewed |
| 1:25 | Chirurgie | task is already there → „Diagnostik veranlassen" | Clear ownership across roles |
| 1:45 | *Demosteuerung*, then Anästhesie | result arrives → „Befund prüfen" → „Freigabe erneut prüfen" | Active reassessment |
| 2:05 | Stationsärztlicher Dienst | „Freigabe erneut prüfen" | The second clearance has to be renewed too, 7 von 7 |
| 2:20 | Stationspflege | „Patient zum OP freigeben" | Explicit transition |
| 2:30 | OP-Pflege | Sign-in: data is there, identity is **not** pre-ticked | Reuse data, not confirmations |
| 3:00 | *Checkpoint* | jump to surgery in progress | Timeline: three professions, event time vs. entry time |
| 3:30 | OP-Pflege | sign-out: report count discrepancy → blocked, escalated, resolved | Safety gate |
| 4:00 | Anästhesie → Aufwachraum | „Übergabe vorbereiten" → „Übergabe bestätigen" | Generated from existing data; accepted **although the OP-Bericht is missing** |
| 4:30 | Chirurgie | finalize draft → „Fall abschließen" | Transfer ≠ closure |
| 4:50 | – | Auswertungen, one sentence | What a pilot would measure |

**Why a checkpoint:** a full run needs roughly 25 individual safety confirmations. Skipping them silently would contradict the product, and clicking all of them would use up the interview. „Zu Abschnitt springen" in the demo panel replays the same commands through the same rules, attributed to simulated staff and marked „Demo" in the audit trail. The complete manual run remains possible.

---

## 10. Implementation plan

| Stage | Content | Done when |
|---|---|---|
| 1 | Domain engine, synthetic data, unit tests | scenario B runs start to finish in tests, without UI |
| 2 | Design system, shell, role switcher, demo panel, reset | screenshot compared with reference at 1440 × 900 |
| 3 | OP-Plan, case frame, **phase 2 with reassessment loop** | first half of the demo works live |
| 4 | Phases 3–6, handover, reports, closure | scenario B complete |
| 5 | Scenarios A and C, phase 1 actions, deviations | all three scenarios pass e2e |
| 6 | Tasks, patients, overview, analytics, settings | no dead navigation |
| 7 | Polish, accessibility, offline and branding check, German README, single-file build | all acceptance criteria checked |

If anything must give, it is the depth of stage 6, never the demo journey.

**Key automated tests:** new finding invalidates clearance · unreviewed finding blocks release · same clinician cannot do both sign-in stages · no incision before time-out · viewing a phase changes nothing · deviation impossible for elective cases · emergency pathway cannot override a refusal · unperformed checks stay „Nicht bestätigt" · an incision without time-out can be documented and is flagged · handover possible without reports · closure impossible without reports · correction preserves the original · reset restores the exact starting state · state survives role change and reload · no external requests · no third-party brand in the build.

---

## 11. Decisions

| | Decision |
|---|---|
| **D1** | „Ärztliche Stationsfreigabe" is the seventh readiness item; „Stationsärztlicher Dienst" is its own role. A new monitored finding therefore puts three items under review (4 von 7). |
| **D2** | Approved with refinements, see 6.4. |
| **D3** | „Zu Abschnitt springen" approved. Same engine, same rules. Simulated actions carry the label „Demo". |
| **R1** | Sign-in responsibilities configurable per SOP, see 6.6. |
| **R2** | Approval and retrospective documentation separated, see 6.5. The approval message ended mid-sentence at this point; it was read as "…rather than preventing truthful documentation". |
