import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const ITERATIONS = 100_000; // Maximum supported by Workers Web Crypto.
const SCHEME = `pbkdf2-sha256:${ITERATIONS}`;
const SALT_BYTES = 16;
const KEY_BYTES = 32;
const HASH_FORMAT = new RegExp(`^${SCHEME}:[a-f0-9]{${SALT_BYTES * 2}}:[a-f0-9]{${KEY_BYTES * 2}}$`);
const DUMMY_HASH = `${SCHEME}:${'00'.repeat(SALT_BYTES)}:${'00'.repeat(KEY_BYTES)}`;

async function derive(password: string, salt: Uint8Array<ArrayBuffer>): Promise<Buffer> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt },
    key,
    KEY_BYTES * 8,
  );
  return Buffer.from(bits);
}

// Called via internal RPC on the SQLite Durable Object, which has its own CPU budget.
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(Buffer.alloc(SALT_BYTES));
  const hash = await derive(password, salt);
  return `${SCHEME}:${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, encoded: string | null): Promise<boolean> {
  const valid = encoded !== null && HASH_FORMAT.test(encoded);
  const [, , salt, hash] = (valid ? encoded : DUMMY_HASH).split(':');
  const actual = await derive(password, Buffer.from(salt, 'hex'));
  const matches = timingSafeEqual(actual, Buffer.from(hash, 'hex'));
  return valid && matches;
}
