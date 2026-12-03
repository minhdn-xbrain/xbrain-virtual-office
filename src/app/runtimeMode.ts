export type RuntimeMode = 'local' | 'cloudflare';

export function resolveRuntimeMode(value?: string): RuntimeMode {
  return value === 'cloudflare' ? 'cloudflare' : 'local';
}

export const runtimeMode = resolveRuntimeMode(import.meta.env?.VITE_RUNTIME_MODE);
