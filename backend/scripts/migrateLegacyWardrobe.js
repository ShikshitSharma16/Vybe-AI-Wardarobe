import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import User from '../src/models/User.js';
import Garment from '../src/models/Garment.js';
import Outfit from '../src/models/Outfit.js';
import PreferenceFeedback from '../src/models/PreferenceFeedback.js';
import StylingConversation from '../src/models/StylingConversation.js';
import TryOnJob from '../src/models/TryOnJob.js';
import UserProfile from '../src/models/UserProfile.js';
import WearHistory from '../src/models/WearHistory.js';
import { DEFAULT_USER_ID } from '../src/middleware/userContext.js';
import { normalizeEmail } from '../src/services/authService.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, '../.env') });

const COLLECTIONS = [
  { name: 'garments', model: Garment },
  { name: 'outfits', model: Outfit },
  { name: 'preferenceFeedback', model: PreferenceFeedback },
  { name: 'stylingConversations', model: StylingConversation },
  { name: 'tryOnJobs', model: TryOnJob },
  { name: 'userProfiles', model: UserProfile },
  { name: 'wearHistory', model: WearHistory },
];

export const LEGACY_FILTER = {
  $or: [
    { userId: DEFAULT_USER_ID },
    { userId: { $exists: false } },
    { userId: null },
  ],
};

export async function runLegacyWardrobeMigration({
  ownerEmail,
  apply = false,
  allowMultiUser = false,
  backupFile = null,
}) {
  const email = normalizeEmail(ownerEmail);
  if (!email) {
    throw new Error('Missing --owner-email <email>.');
  }

  const owner = await User.findOne({ email }).lean();
  if (!owner) {
    throw new Error(`Owner account not found for email: ${email}. Register the owner account first.`);
  }
  const ownerId = String(owner._id);

  // Inspect existing non-legacy userIds to detect ambiguous ownership
  const distinctNonLegacy = new Set();
  for (const { model } of COLLECTIONS) {
    const ids = await model.distinct('userId', {
      userId: { $nin: [DEFAULT_USER_ID, null, ownerId] },
    });
    for (const id of ids) {
      if (id) distinctNonLegacy.add(String(id));
    }
  }

  if (distinctNonLegacy.size > 0 && !allowMultiUser) {
    throw new Error(
      `Ambiguous database state: found ${distinctNonLegacy.size} other non-default userId(s). Re-run with --allow-multi-user only after verifying ownership.`
    );
  }

  const summary = {};
  const backupSnapshot = {
    createdAt: new Date().toISOString(),
    ownerEmail: email,
    ownerId,
    collections: {},
  };

  for (const { name, model } of COLLECTIONS) {
    const legacyDocs = await model.find(LEGACY_FILTER).lean();
    summary[name] = { found: legacyDocs.length, updated: 0 };
    backupSnapshot.collections[name] = legacyDocs.map((d) => ({
      _id: String(d._id),
      previousUserId: d.userId ?? null,
    }));
  }

  if (apply) {
    const resolvedBackup =
      backupFile ||
      resolve(__dirname, `../migration-backup-${Date.now()}.json`);
    fs.mkdirSync(path.dirname(resolvedBackup), { recursive: true });
    fs.writeFileSync(resolvedBackup, JSON.stringify(backupSnapshot, null, 2));
    summary.backupPath = resolvedBackup;

    for (const { name, model } of COLLECTIONS) {
      if (summary[name].found === 0) continue;
      // Handle UserProfile unique userId collision safely if owner already has a profile
      if (name === 'userProfiles') {
        const existingOwnerProfile = await model.findOne({ userId: ownerId }).lean();
        if (existingOwnerProfile) {
          continue;
        }
      }
      const res = await model.updateMany(LEGACY_FILTER, {
        $set: { userId: ownerId },
      });
      summary[name].updated = res.modifiedCount ?? res.nModified ?? 0;
    }
  }

  return { apply, ownerId, email, summary };
}

const isCli =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : null;
  };
  const ownerEmail = getArg('--owner-email');
  const apply = args.includes('--apply');
  const allowMultiUser = args.includes('--allow-multi-user');
  const backupFile = getArg('--backup');

  mongoose
    .connect(process.env.MONGODB_URI)
    .then(() =>
      runLegacyWardrobeMigration({ ownerEmail, apply, allowMultiUser, backupFile })
    )
    .then((result) => {
      console.log(JSON.stringify({ ok: true, ...result }, null, 2));
      return mongoose.disconnect();
    })
    .catch(async (err) => {
      console.error('Migration aborted:', err?.message || err);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    });
}
