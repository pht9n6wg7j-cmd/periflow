// Typed domain model. No UI, no framework.

export type Role =
  | 'chirurgie' | 'anaesthesie' | 'stationsarzt' | 'stationspflege'
  | 'op_koordination' | 'op_pflege' | 'aufwachraum';

export interface Person { id: string; name: string; role: Role; function: string; physician: boolean }

/** seed = initial demo data, manual = clicked by the presenter, simulated = checkpoint or simulator */
export type Origin = 'seed' | 'manual' | 'simulated';

/** Attributable signature. Every clinical statement carries one. */
export interface Sig { personId: string; name: string; role: Role; function: string; at: number; origin: Origin }

export type Phase = 1 | 2 | 3 | 4 | 5 | 6;
export type Urgency = 'elektiv' | 'dringlich' | 'notfall';
export type ItemStatus =
  | 'offen' | 'in_bearbeitung' | 'erfuellt' | 'pruefung' | 'blockiert' | 'nicht_zutreffend' | 'abweichung';

export interface Allergy { substance: string; reaction: string }
export interface Patient {
  id: string; name: string; sex: 'm' | 'w'; birthDate: string; ward: string;
  allergies: Allergy[]; history: string[]; medication: string[]; source: string;
}

export interface FindingValue { label: string; value: string; unit?: string; previous?: string; reference?: string; abnormal?: boolean }
export type FindingCategory = 'blutbild' | 'gerinnung' | 'blutgruppe' | 'elektrolyte' | 'bildgebung' | 'ekg' | 'echokardiografie';
export interface Finding {
  id: string; category: FindingCategory; title: string; values: FindingValue[]; text?: string;
  source: string; receivedAt: number; requestId?: string;
  /** null = imported only. Importing never counts as clinical review. */
  review: (Sig & { assessment: string }) | null;
}
export interface DiagnosticRequest {
  id: string; tests: FindingCategory[]; reason: string; requested: Sig; arranged?: Sig; resultAt?: number;
}

export type ConsentKind = 'chirurgisch' | 'anaesthesiologisch';
export interface Consent { status: 'offen' | 'erteilt' | 'widerrufen'; sig?: Sig; note?: string }

export type ClearanceKind = 'station' | 'pflege' | 'anaesthesie';
export interface Clearance {
  id: string; kind: ClearanceKind; granted: boolean; sig: Sig; note?: string; basedOn: string[];
  /** Set when a relevant change arrives. The original record is preserved. */
  superseded?: { at: number; reason: string };
}

export interface Resource { key: 'personal' | 'saal' | 'geraete' | 'bett'; label: string; detail: string; status: 'offen' | 'verfuegbar' | 'konflikt'; sig?: Sig; source: string }

export type ChecklistKey = 'station' | 'pflege' | 'signin1' | 'signin2' | 'timeout' | 'abschluss';
export interface Discrepancy { note: string; reported: Sig; resolved?: Sig & { resolution: string } }
export interface CheckEntry { status: 'offen' | 'bestaetigt' | 'nicht_zutreffend' | 'abweichung'; sig?: Sig; discrepancies: Discrepancy[] }
export interface ChecklistRun { version: number; itemIds: string[]; entries: Record<string, CheckEntry> }

export type ReadinessKey = 'chir_einw' | 'anae_einw' | 'befunde' | 'station' | 'pflege' | 'ressourcen' | 'anae_freigabe';
export interface Deviation {
  id: string; key: ReadinessKey; reason: string; risk: string; measures: string; responsible: string; sig: Sig;
}

export type Gate = 'termin' | 'freigabe_op' | 'bereitschaft' | 'op_start' | 'timeout' | 'abschluss' | 'signout' | 'verlegung';
/** regulaer = all requirements verified, notfall = emergency pathway, retrospektiv = already happened, documented afterwards */
export type GateMode = 'regulaer' | 'notfall' | 'retrospektiv';
export interface Missing { key: string; label: string; role: Role }
export interface GateRecord { gate: Gate; mode: GateMode; sig: Sig; performedAt: number; reason?: string; missing: Missing[] }

export interface FollowUp {
  id: string; title: string; role: Role; phase: Phase; origin: 'abweichung' | 'notfall' | 'diskrepanz'; createdAt: number; context: string;
  resolution?: Sig & { outcome: 'durchgefuehrt' | 'nicht_durchgefuehrt'; performedAt?: number; note: string };
}

export interface Refusal {
  id: string; scope: 'eingriff' | 'massnahme'; subject: string; basis: string; sig: Sig;
  lifted?: Sig & { basis: string; note: string };
}

export type EventCategory = 'monitoring' | 'medikament' | 'anaesthesie' | 'chirurgie' | 'pflege' | 'ereignis' | 'komplikation' | 'zeitpunkt' | 'verlauf';
export interface TimelineEvent {
  id: string; key?: string; category: EventCategory; title: string; note?: string;
  eventTime: number; documentedAt: number; source: 'manuell' | 'geraet' | 'system'; sig: Sig;
  corrects?: string; correctionReason?: string; flag?: string;
}

export interface Implant { name: string; lot: string; udi: string }
export interface Specimen { label: string; destination: string }
export interface PostopOrder { id: string; kind: 'Medikation' | 'Überwachung' | 'Mobilisation' | 'Diagnostik' | 'Ernährung' | 'Kontrolle'; text: string }
export type Destination = 'aufwachraum' | 'its_imc' | 'station';

export interface HandoverSection { key: string; title: string; lines: string[] }
export interface Handover {
  sections: HandoverSection[]; prepared: Sig; note?: string; destination: Destination; destinationReason?: string;
  reviewed: Record<string, Sig>; accepted?: Sig;
}

export type ReportKind = 'op' | 'anaesthesie';
export interface Report { status: 'ausstehend' | 'entwurf' | 'finalisiert'; text: string; drafted?: Sig; finalized?: Sig; amendments: { sig: Sig; text: string }[] }

export interface AuditEntry { id: string; command: string; label: string; detail?: string; sig: Sig; phase: Phase; source?: string }

export interface SurgicalCase {
  id: string; caseNo: string; scenario?: 'A' | 'B' | 'C'; patient: Patient;
  procedure: string; indication: string; site: string; siteMarking: string; specialty: string; urgency: Urgency; asa: string;
  room: string; start: number; durationMin: number; ward: string;
  team: { surgeon: string; anaesthetist: string; nurse: string };
  airway: string; aspiration: string; anaesthesiaType: string; fasting: string; screening: string; bloodProducts: string;
  scheduling: 'angemeldet' | 'eingeplant' | 'verschoben' | 'abgesagt'; schedulingNote?: string;
  phase: Phase;
  resources: Resource[];
  emergency?: { reason: string; sig: Sig };
  refusals: Refusal[];
  consents: Record<ConsentKind, Consent>;
  requiredFindings: FindingCategory[];
  findings: Finding[]; requests: DiagnosticRequest[]; clearances: Clearance[];
  checklists: Partial<Record<ChecklistKey, ChecklistRun>>;
  deviations: Deviation[]; gates: GateRecord[]; followUps: FollowUp[];
  arrival?: Sig; events: TimelineEvent[];
  planned: { implants: Implant[]; specimens: Specimen[] };
  implants: (Implant & { sig: Sig })[]; specimens: (Specimen & { sig: Sig })[];
  performed?: { procedure: string; deviationNote?: string; orders: PostopOrder[]; destination: Destination; sig: Sig };
  emergence?: { status: 'extubiert' | 'beatmet' | 'spontan'; note?: string; sig: Sig };
  handover?: Handover; reports: Record<ReportKind, Report>; closed?: Sig;
  audit: AuditEntry[];
  /** Material for simulators only. Never read by clinical rules. */
  demo: { newFinding?: Omit<Finding, 'id' | 'receivedAt' | 'review'>; script: { offset: number; role: Role; key?: string; category: EventCategory; title: string; note?: string; device?: boolean }[]; orders: PostopOrder[]; destination: Destination };
}

export interface Config {
  templates: Record<ChecklistKey, { version: number; disabled: string[] }>;
  monitored: FindingCategory[];
  signIn1Role: Role; signIn2Role: Role; twoPersons: boolean;
}

export interface Notice { id: string; caseId: string; at: number; roles: Role[]; readBy: Role[]; text: string; level: 'info' | 'warnung' | 'kritisch'; phase: Phase }
