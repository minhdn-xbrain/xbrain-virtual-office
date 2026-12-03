import type { Env } from './env';
import { routeRequest } from './router';

export { OfficeRoomDurableObject } from './realtime/OfficeRoomDurableObject';

export default { fetch: routeRequest } satisfies ExportedHandler<Env>;
