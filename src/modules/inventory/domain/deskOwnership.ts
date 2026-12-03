import type { OfficeWorldState } from '../../../kernel/ports/officeSave';

export function buildDeskOwnerRegistry(deskLayouts: OfficeWorldState['deskLayouts']): OfficeWorldState['deskOwners'] {
  return Object.fromEntries(
    Object.entries(deskLayouts).map(([deskId, layout]) => [
      deskId,
      { ownerId: layout.ownerId, ownerName: layout.ownerName },
    ]),
  );
}
