import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(__dirname, '..');

test('1. Frontend auth uses expo-secure-store, Bearer token injection, single-flight refresh, and login/register route guards', () => {
  const authStorage = fs.readFileSync(
    resolve(frontendRoot, 'src/utils/authStorage.ts'),
    'utf8'
  );
  const vybeApi = fs.readFileSync(
    resolve(frontendRoot, 'src/services/vybeApi.ts'),
    'utf8'
  );
  const layout = fs.readFileSync(
    resolve(frontendRoot, 'src/app/_layout.tsx'),
    'utf8'
  );
  const login = fs.readFileSync(
    resolve(frontendRoot, 'src/app/login.tsx'),
    'utf8'
  );
  const register = fs.readFileSync(
    resolve(frontendRoot, 'src/app/register.tsx'),
    'utf8'
  );
  const profile = fs.readFileSync(
    resolve(frontendRoot, 'src/app/(tabs)/profile.tsx'),
    'utf8'
  );

  // SecureStore & zero AsyncStorage password storage
  assert.match(authStorage, /expo-secure-store/);
  assert.doesNotMatch(authStorage, /AsyncStorage/);

  // Bearer token + single-flight refresh
  assert.match(vybeApi, /Authorization.*Bearer/);
  assert.match(vybeApi, /tryRefreshSession/);
  assert.match(vybeApi, /\/api\/auth\/login/);
  assert.match(vybeApi, /\/api\/auth\/register/);
  assert.match(vybeApi, /\/api\/auth\/refresh/);
  assert.match(vybeApi, /\/api\/auth\/logout/);

  // Route guard & screens
  assert.match(layout, /AuthProvider/);
  assert.match(layout, /router\.replace\('\/login'/);
  assert.match(login, /VybeTextInput/);
  assert.match(register, /VybeTextInput/);
  assert.doesNotMatch(login, /Alert\.alert/);
  assert.doesNotMatch(register, /Alert\.alert/);
  assert.match(profile, /signOut/);
});
