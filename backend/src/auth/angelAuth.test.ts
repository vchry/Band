import test from 'node:test';
import assert from 'node:assert/strict';
import { authenticator } from 'otplib';
import { AngelAuth, parseJwtExpiryMs } from './angelAuth.js';

test('parseJwtExpiryMs decodes exp claim in ms', () => {
  const expSec = 1_800_000_000;
  const payload = Buffer.from(JSON.stringify({ exp: expSec })).toString('base64url');
  const fakeJwt = `hdr.${payload}.sig`;
  assert.equal(parseJwtExpiryMs(fakeJwt), expSec * 1000);
  assert.equal(parseJwtExpiryMs('invalid'), null);
});

test('otplib generates 6-digit TOTP from base32 secret', () => {
  const token = authenticator.generate('JBSWY3DPEHPK3PXP');
  assert.match(token, /^\d{6}$/);
});

test('AngelAuth reports unconfigured when env vars are missing', async () => {
  const prev = { ...process.env };
  delete process.env.ANGEL_API_KEY;
  delete process.env.ANGEL_CLIENT_ID;
  delete process.env.ANGEL_PIN;
  delete process.env.ANGEL_TOTP_SECRET;

  try {
    const auth = new AngelAuth();
    const ok = await auth.login();
    assert.equal(ok, false);
    const health = auth.getHealth();
    assert.equal(health.loggedIn, false);
    assert.equal(health.status, 'unconfigured');
    assert.ok(health.error);
  } finally {
    process.env = prev;
  }
});
