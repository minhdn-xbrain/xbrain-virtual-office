import { CloudflareNetworkAdapter } from '../infrastructure/cloudflare/network/CloudflareNetworkAdapter';
import { createMockOfficeNetwork } from './localNetwork';
import { runtimeMode, type RuntimeMode } from './runtimeMode';

export function createOfficeNetwork(mode: RuntimeMode = runtimeMode) {
  return mode === 'cloudflare' ? new CloudflareNetworkAdapter() : createMockOfficeNetwork();
}
