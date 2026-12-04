import type { EmployeeId } from '../../../kernel/types/actor';
import type { EquippedPetLoadout } from '../../../kernel/types/inventory';
import type { EconomyCommandEnvelope } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';

export function createInventoryActions(resolveClient: () => OfficeClientPort) {
  return {
    equipPet: async (loadout: EquippedPetLoadout | null, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'pet.manage')) {
        const errorVi = client.permissionDeniedReason('pet.manage');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const prevProfile = client.profile(actorId);
      const prevPet = prevProfile.equippedPet;
      const cmd: EconomyCommandEnvelope<'EQUIP_PET', EquippedPetLoadout | null> = {
        idempotencyKey: client.makeCommandKey('equip-pet', actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'EQUIP_PET',
        payload: loadout,
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok && !res.deduplicated) {
        client.play(actorId, 'playWave');
        let msg = 'Đã cất thú cưng vào kho.';
        if (loadout) {
          if (prevPet && prevPet.petId === loadout.petId && prevPet.accessoryId !== loadout.accessoryId) {
            msg = loadout.accessoryId
              ? `Đã đeo phụ kiện cho ${loadout.nickname}!`
              : `Đã tháo phụ kiện cho ${loadout.nickname}.`;
          } else {
            msg = `Đã dẫn ${loadout.nickname} đi cùng trong văn phòng!`;
          }
        }
        client.notify(actorId, msg, 'success');
      } else if (res.errorVi) {
        client.notify(actorId, res.errorVi, 'warning');
      }
      return res;
    },
  };
}
