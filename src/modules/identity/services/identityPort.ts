import type { IdentityPort } from '../../../kernel/contracts/IdentityPort';
import type { SessionUser } from '../../../kernel/types/identity';
import { hasPermission } from '../domain/permissionPolicy';

export function createIdentityPort(readSession: () => SessionUser | null): IdentityPort {
  const port: IdentityPort = {
    currentActor() {
      const user = readSession();
      if (!user) return null;
      const role = user.roles.includes('admin')
        ? 'admin'
        : (user.roles.find((candidate) => candidate !== user.accountType) ?? user.accountType);
      return { actorId: user.id, role };
    },
    getSession(actorId) {
      const user = readSession();
      return user?.id === actorId ? user : null;
    },
    hasPermission(actorId, permission) {
      return hasPermission(port.getSession(actorId), permission);
    },
  };
  return port;
}
