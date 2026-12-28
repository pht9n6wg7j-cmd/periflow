import type { SurgicalCase, TimelineEvent } from './types';

/** Events in force: superseded versions are kept in the case but not used for logic. */
export const liveEvents = (c: SurgicalCase): TimelineEvent[] => {
  const replaced = new Set(c.events.map((e) => e.corrects).filter(Boolean));
  return c.events.filter((e) => !replaced.has(e.id)).sort((a, b) => a.eventTime - b.eventTime || a.documentedAt - b.documentedAt);
};
export const hasEvent = (c: SurgicalCase, key: string) => liveEvents(c).some((e) => e.key === key);
export const eventAt = (c: SurgicalCase, key: string) => liveEvents(c).find((e) => e.key === key)?.eventTime;
