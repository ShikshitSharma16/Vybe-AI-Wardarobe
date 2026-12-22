/**
 * Safe, idempotent backfill script for generating transparent RGBA cutouts
 * for existing VYBE wardrobe garments.
 *
 * Defaults to --dry-run and a conservative batch size (--limit=5).
 * Never deletes original Cloudinary images, never alters garment ownership,
 * and never creates duplicate garments.
 *
 * Usage:
 *   node scripts/backfillWardrobeCutouts.js --dry-run --limit=10
 *   node scripts/backfillWardrobeCutouts.js --apply --limit=5 --userId=<id>
 */

import dns from 'node:dns';
import mongoose from 'mongoose';
import '../src/config/cloudinary.js';
import Garment from '../src/models/Garment.js';
import {
  generateCataloguePresentationForGarment,
  isFreeCatalogueGeneratorConfigured,
} from '../src/services/garmentCatalogueService.js';

dns.setServers(['8.8.8.8']);

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const dryRun = !apply || args.includes('--dry-run');
const limitArg = args.find((a) => a.startsWith('--limit='));
const limit = Math.max(1, Math.min(50, Number(limitArg?.split('=')[1]) || 5));
const userIdArg = args.find((a) => a.startsWith('--userId='));
const userId = userIdArg ? userIdArg.split('=')[1]?.trim() || null : null;

export const selectGarmentsForCutoutBackfill = async ({
  GarmentModel = Garment,
  limitCount = limit,
  targetUserId = userId,
} = {}) => {
  const filter = {
    ...(targetUserId ? { userId: targetUserId } : {}),
    $or: [
      { catalogueImageUrl: null },
      { catalogueImageUrl: '' },
      { cataloguePresentationStatus: { $in: ['not_generated', 'unavailable', 'failed'] } },
    ],
  };
  return GarmentModel.find(filter).sort({ createdAt: -1 }).limit(limitCount).lean();
};

const main = async () => {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is required.');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);

  const candidates = await selectGarmentsForCutoutBackfill();
  console.log(
    JSON.stringify({
      mode: dryRun ? 'dry-run' : 'apply',
      limit,
      userScoped: Boolean(userId),
      eligibleCount: candidates.length,
      generatorConfigured: isFreeCatalogueGeneratorConfigured(),
    })
  );

  if (dryRun) {
    for (const g of candidates) {
      console.log(`DRY-RUN eligible garment=${g._id} category=${g.category} status=${g.cataloguePresentationStatus}`);
    }
    await mongoose.disconnect();
    return;
  }

  let succeeded = 0;
  let failed = 0;
  let skipped = 0;

  for (const g of candidates) {
    const res = await generateCataloguePresentationForGarment(g._id, {
      userId: g.userId,
      forceRetry: g.cataloguePresentationStatus === 'failed',
    });
    if (res?.skipped) skipped += 1;
    else if (res?.status === 'ready') succeeded += 1;
    else failed += 1;
  }

  console.log(JSON.stringify({ succeeded, failed, skipped }));
  await mongoose.disconnect();
};

const isDirectExecution =
  process.argv[1] && process.argv[1].endsWith('backfillWardrobeCutouts.js');
if (isDirectExecution) {
  main().catch(async (err) => {
    console.error('Backfill failed:', err?.message || err);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
}
