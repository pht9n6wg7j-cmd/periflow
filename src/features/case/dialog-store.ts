import { create } from 'zustand';
import type { ChecklistKey, ConsentKind, FindingCategory, Gate, ReadinessKey, ReportKind } from '@/domain/types';
export type Dlg =
  | { t: 'review'; findingId: string } | { t: 'request'; preset?: FindingCategory[] } | { t: 'clearance'; kind: 'station' | 'pflege' | 'anaesthesie' }
  | { t: 'deviation'; key?: ReadinessKey } | { t: 'emergency' } | { t: 'refusal' } | { t: 'liftRefusal'; id: string } | { t: 'withdraw'; kind?: ConsentKind }
  | { t: 'conflict'; key: string } | { t: 'postpone' } | { t: 'cancel' } | { t: 'urgency' }
  | { t: 'discrepancy'; list: ChecklistKey; item: string } | { t: 'resolve'; list: ChecklistKey; item: string }
  | { t: 'event'; correct?: string; preset?: { key?: string; title: string; category: import('@/domain/types').EventCategory; note?: string } }
  | { t: 'retro'; gate: Gate } | { t: 'followup'; id: string } | { t: 'procedure' } | { t: 'emergence' } | { t: 'handover' } | { t: 'amend'; kind: ReportKind } | { t: 'close' };
export const useDialog = create<{ dlg: Dlg | null; open: (d: Dlg) => void; close: () => void }>((set) => ({ dlg: null, open: (dlg) => set({ dlg }), close: () => set({ dlg: null }) }));
