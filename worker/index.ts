import type { Env } from './env';
import { reconcileExpiredCommerce } from './services/commerceMaintenance';
import { routeRequest } from './router';

export { OfficeRoomDurableObject } from './realtime/OfficeRoomDurableObject';

export default {
  fetch: routeRequest,
  scheduled: (_controller, env, ctx) => {
    ctx.waitUntil(reconcileExpiredCommerce(env));
  },
} satisfies ExportedHandler<Env>;
