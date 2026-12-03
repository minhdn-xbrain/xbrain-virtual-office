import type { AuthAdapter } from '../kernel/ports/AuthPort';
import { LocalAuthAdapter } from '../infrastructure/persistence/LocalAuthAdapter';

/** Injectable identity provider; production can replace this with a Cloudflare-backed adapter. */
export let authAdapter: AuthAdapter = new LocalAuthAdapter();

export function setAuthAdapter(adapter: AuthAdapter): void {
  authAdapter = adapter;
}
