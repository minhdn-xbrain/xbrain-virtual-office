/**
 * Deterministic 32-bit FNV-1a hash for stable object-ID-based material/variant selection.
 * Never uses Math.random().
 */
export function hashStringDeterministic(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
