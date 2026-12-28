import type { Person, Role } from '@/domain/types';
// Entirely fictional staff.
export const PEOPLE: Person[] = [
  { id: 'chir', name: 'Dr. Miriam Albrecht', role: 'chirurgie', function: 'Oberärztin Viszeralchirurgie', physician: true },
  { id: 'anae', name: 'Dr. Jonas Seidel', role: 'anaesthesie', function: 'Facharzt für Anästhesiologie', physician: true },
  { id: 'anpf', name: 'Lea Reuter', role: 'anaesthesie', function: 'Fachpflegerin Anästhesie', physician: false },
  { id: 'stat', name: 'Dr. Pavel Novak', role: 'stationsarzt', function: 'Stationsarzt Chirurgie', physician: true },
  { id: 'pfl', name: 'Sabine Thiele', role: 'stationspflege', function: 'Pflegefachfrau Station', physician: false },
  { id: 'koord', name: 'Markus Engel', role: 'op_koordination', function: 'OP-Koordinator', physician: false },
  { id: 'op', name: 'Daria Kowalski', role: 'op_pflege', function: 'Fachpflegerin OP', physician: false },
  { id: 'awr', name: 'Timo Brandt', role: 'aufwachraum', function: 'Fachpfleger Aufwachraum', physician: false },
];
export const SYSTEM: Person = { id: 'sys', name: 'Laborschnittstelle', role: 'op_koordination', function: 'Simulierte Schnittstelle', physician: false };
export const person = (id: string) => PEOPLE.find((p) => p.id === id) ?? PEOPLE[0];
export const personFor = (r: Role) => PEOPLE.find((p) => p.role === r)!;
