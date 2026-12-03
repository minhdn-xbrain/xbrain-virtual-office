import type { EmployeeId } from '../../../../kernel/types/actor';
import type { GameResultProof } from '../../../../kernel/types/activity';
import type { EconomyCommandEnvelope } from '../../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../../kernel/contracts/OfficeClientPort';

export function createMinigamesActions(resolveClient: () => OfficeClientPort) {
  return {
    submitGameResult: async (proof: GameResultProof, playerName: string, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'minigame.play')) {
        const errorVi = client.permissionDeniedReason('minigame.play');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      if (!client.identity.hasPermission(actorId, 'economy.earn')) {
        client.notify(actorId, 'Chế độ Khách: chơi thử không lưu điểm OC', 'info');
        return {
          ok: true,
          coinsDelta: 0,
          profile: client.profile(actorId),
          world: client.world(actorId),
          meta: { guestPractice: true },
        };
      }
      const cmd: EconomyCommandEnvelope<'SUBMIT_GAME_SCORE', { proof: GameResultProof; playerName: string }> = {
        idempotencyKey: client.makeCommandKey(`game-${proof.gameId}`, actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'SUBMIT_GAME_SCORE',
        payload: { proof, playerName },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok && (res.coinsDelta ?? 0) > 0) {
        client.play(actorId, 'playCoinEarned');
        client.notify(actorId, `+${res.coinsDelta} OC từ Trung tâm Game!`, 'success');
      }
      return res;
    },
  };
}
