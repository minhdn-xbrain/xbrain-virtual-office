// IMPORTANT: only load this entry point for the named acceptance Preview.
// Its scoped asset upload must set assets.run_worker_first to the boolean true.
import application from '../index';
import type { Env } from '../env';
import { wrapAcceptanceFetch } from './previewHostGuard';

// Keep the same bound class identity and name as the standard Worker.
export { OfficeRoomDurableObject } from '../index';

export default {
  ...application,
  fetch: wrapAcceptanceFetch(application.fetch),
} satisfies ExportedHandler<Env>;
