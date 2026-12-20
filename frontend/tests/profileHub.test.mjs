import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');

test('Profile hub delegates cleanly to Edit Profile, My Style, My Activity, and Account & Settings routes', () => {
  const layoutSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src', 'app', '_layout.tsx'), 'utf8');
  const profileSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src', 'app', '(tabs)', 'profile.tsx'), 'utf8');
  const editSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src', 'app', 'edit-profile.tsx'), 'utf8');
  const styleSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src', 'app', 'my-style.tsx'), 'utf8');
  const activitySrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src', 'app', 'my-activity.tsx'), 'utf8');
  const settingsSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src', 'app', 'account-settings.tsx'), 'utf8');

  for (const routeName of ['edit-profile', 'my-style', 'my-activity', 'account-settings']) {
    assert.match(layoutSrc, new RegExp(`name="${routeName}"`));
    assert.match(profileSrc, new RegExp(`/${routeName}`));
  }

  assert.match(profileSrc, /Your preferences, colours and personal identity\./);
  assert.match(profileSrc, /Your wardrobe, outfits and shopping activity\./);
  assert.match(profileSrc, /Manage your account and app preferences\./);
  assert.match(profileSrc, /ConfirmationDialog/);
  assert.match(editSrc, /updateProfile/);
  assert.match(styleSrc, /FRAGRANCE_NOTES/);
  assert.match(activitySrc, /\/shopping-intelligence/);
  assert.match(settingsSrc, /Detect Current City/);
  assert.match(settingsSrc, /GOOGLE_CLIENT_ID/);

  for (const src of [profileSrc, editSrc, styleSrc, activitySrc, settingsSrc]) {
    assert.doesNotMatch(src, /<TextInput\b/);
    assert.doesNotMatch(src, /Alert\.alert\b/);
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/);
  }
});
