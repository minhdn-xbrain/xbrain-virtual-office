import assert from 'node:assert/strict';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../../../shared/http/officeEndpoints';
import { assertLocalBrowserOrigin } from './browserHarness';

export async function createOfficeAccountFixtures(origin: string) {
  assertLocalBrowserOrigin(origin);
  const admin = {
    username: 'browser-qa-admin',
    displayName: 'QA Office Admin',
    password: 'browser-qa-admin-password-2026',
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
  };
  const employee = {
    username: 'browser-qa-employee',
    displayName: 'QA Office Employee',
    password: 'browser-qa-employee-password-2026',
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
  };
  const headers = { Origin: origin, 'Content-Type': 'application/json' };
  const bootstrap = await fetch(origin + api.bootstrapAdmin, {
    method: 'POST',
    headers: {
      ...headers,
      Authorization: `Bearer ${process.env.FIRST_ADMIN_SECRET ?? 'xbrain-local-browser-test-secret'}`,
    },
    body: JSON.stringify(admin),
  });
  assert.equal(bootstrap.status, 201, 'use fresh disposable local D1 for this browser suite');
  const login = await fetch(origin + api.login, {
    method: 'POST',
    headers,
    body: JSON.stringify({ username: admin.username, password: admin.password }),
  });
  assert.equal(login.status, 200, 'fixture administrator must be able to sign in');
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie, 'fixture administrator must have a session cookie');
  const create = await fetch(origin + api.employees, {
    method: 'POST',
    headers: { ...headers, Cookie: cookie },
    body: JSON.stringify({ ...employee, role: 'employee' }),
  });
  assert.equal(create.status, 201, 'fixture employee must be created');
  const { employee: record } = await create.json();
  assert.deepEqual(record.roles, ['employee']);
  return { admin, employee };
}
