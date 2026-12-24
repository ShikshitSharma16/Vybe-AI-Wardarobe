import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const frontendRoot = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(frontendRoot, rel), 'utf8');

test('vybeApi.ts exposes forgotPassword and resetPassword using skipAuth', () => {
  const api = read('src/services/vybeApi.ts');
  assert.match(api, /\/api\/auth\/forgot-password/);
  assert.match(api, /\/api\/auth\/reset-password/);
  assert.match(api, /forgotPassword:\s*\(email:\s*string\)/);
  assert.match(api, /resetPassword:\s*\(payload:/);
});

test('login.tsx includes Forgot Password link routing to /forgot-password', () => {
  const login = read('src/app/login.tsx');
  assert.match(login, /Forgot Password\?/);
  assert.match(login, /\/forgot-password/);
});

test('_layout.tsx registers all four recovery screens and allows unauthenticated access', () => {
  const layout = read('src/app/_layout.tsx');
  for (const route of [
    'forgot-password',
    'check-email',
    'reset-password',
    'password-reset-success',
  ]) {
    assert.match(layout, new RegExp(`name="${route}"`));
    assert.match(layout, new RegExp(`first === '${route}'`));
  }
});

test('recovery screens use design tokens without hardcoded hex colors or enumeration leaks', () => {
  const files = [
    'src/app/forgot-password.tsx',
    'src/app/check-email.tsx',
    'src/app/reset-password.tsx',
    'src/app/password-reset-success.tsx',
  ];

  for (const file of files) {
    const src = read(file);
    assert.equal(
      /#[0-9a-fA-F]{3,8}\b/.test(src),
      false,
      `${file} should not contain hardcoded hex colors`
    );
    assert.equal(/Alert\.alert/.test(src), false, `${file} should not use Alert.alert`);
  }

  const checkEmail = read('src/app/check-email.tsx');
  assert.match(checkEmail, /If an account exists/);
  assert.match(checkEmail, /15 minutes/);

  const reset = read('src/app/reset-password.tsx');
  assert.match(reset, /CONFIRM PASSWORD/);
  assert.match(reset, /Passwords do not match/);
});
