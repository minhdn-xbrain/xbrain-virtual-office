import { pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const SCHEME = 'pbkdf2-sha256:600000';
const ITERATIONS = 600_000;
const KEY_BYTES = 32;

function derive(password: string, salt: Uint8Array): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    pbkdf2(password, salt, ITERATIONS, KEY_BYTES, 'sha256', (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

// Called via internal RPC on the SQLite Durable Object, which has its own CPU budget.
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return `${SCHEME}:${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, encoded: string | null): Promise<boolean> {
  const [algorithm, iterations, salt = '', hash = ''] = encoded?.split(':') ?? [];
  const valid = `${algorithm}:${iterations}` === SCHEME &&
    /^[a-f0-9]{32}$/.test(salt) && /^[a-f0-9]{64}$/.test(hash);
  const actual = await derive(password, valid ? Buffer.from(salt, 'hex') : new Uint8Array(16));
  const matches = timingSafeEqual(actual, valid ? Buffer.from(hash, 'hex') : new Uint8Array(KEY_BYTES));
  return valid && matches;
}
