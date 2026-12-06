export const OFFICE_MOMENT_KINDS = [
  'gift-received',
  'collection-completed',
  'seasonal-completed',
  'badge-unlocked',
  'desk-published',
  'desk-milestone',
] as const;
export type OfficeMomentKind = (typeof OFFICE_MOMENT_KINDS)[number];
export const MAX_OFFICE_MOMENTS = 24;

/** Public audience projection, deliberately limited to activity and timestamp. */
export interface OfficeMoment {
  id: string;
  kind: OfficeMomentKind;
  occurredAt: number;
}
