import type { AuthAdapter } from '../kernel/ports/AuthPort';
import { LocalAuthAdapter } from '../infrastructure/persistence/LocalAuthAdapter';

import { CloudflareAuthAdapter } from '../infrastructure/cloudflare/auth/CloudflareAuthAdapter';
import { runtimeMode, type RuntimeMode } from './runtimeMode';

export function createAuthAdapter(mode: RuntimeMode = runtimeMode): AuthAdapter {
  return mode === 'cloudflare' ? new CloudflareAuthAdapter() : new LocalAuthAdapter();
}

/** Injectable identity provider; production can replace this with a Cloudflare-backed adapter. */
export let authAdapter: AuthAdapter = createAuthAdapter();

export function setAuthAdapter(adapter: AuthAdapter): void {
  authAdapter = adapter;
}
