import type { DeskId, EmployeeId, ItemId } from '../../../kernel/types/actor';

// TODO(future) Wire these contracts when the feature is implemented.
export type DeskLevel = 1 | 2 | 3 | 4 | 5;

export interface DeskUpgrade {
  deskId: DeskId;
  ownerId: EmployeeId;
  level: DeskLevel;
}

export interface RoomTheme {
  owner: { kind: 'room' | 'team'; id: string };
  themeId: string;
  decorations: readonly ItemId[];
}
