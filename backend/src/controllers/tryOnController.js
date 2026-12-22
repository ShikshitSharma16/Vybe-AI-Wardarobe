import mongoose from 'mongoose';
import Garment from '../models/Garment.js';
import TryOnJob, { TRYON_JOB_TTL_MS } from '../models/TryOnJob.js';
import { buildUserFilter } from '../middleware/userContext.js';
import { getOrCreateUserProfile } from '../services/personalizationService.js';
import { parseStrictBooleanFlag } from '../services/visionStylingService.js';
import {
  BUILTIN_TRYON_MODELS,
  checkTryOnUserRateLimit,
  evaluateTryOnOutfitCompleteness,
  getTryOnConfigSummary,
  isTryOnProviderConfigured,
  logTryOnDiagnostic,
  runSequentialTryOnInference,
  validatePersonPhotoBuffer,
  validateTryOnGenerationInputs,
} from '../services/virtualTryOnService.js';

const activeJobAbortControllers = new Map();

const parseGarmentIdList = (raw) => {
  if (raw === undefined || raw === null || raw === '') return [];
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      list = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  if (!Array.isArray(list)) return null;
  const cleaned = [...new Set(list.map((id) => String(id || '').trim()).filter(Boolean))];
  return cleaned;
};

const isSafePublicHttpsUrl = (raw) => {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
};

export const parseAndValidateUnownedItems = (raw) => {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, items: [] };
  }
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return { ok: false, status: 400, message: 'Invalid unownedItems JSON payload.' };
    }
  }
  if (!Array.isArray(list)) {
    return { ok: false, status: 400, message: 'unownedItems must be an array.' };
  }
  if (list.length > 10) {
    return { ok: false, status: 400, message: 'Maximum 10 temporary items allowed.' };
  }

  const normalized = [];
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (!entry || typeof entry !== 'object') {
      return { ok: false, status: 400, message: 'Each temporary item must be an object.' };
    }
    const name = String(entry.name || '').trim().slice(0, 160);
    const category = String(entry.category || '').trim().slice(0, 60);
    const color = String(entry.color || '').trim().slice(0, 40);
    const imageUrl = String(entry.imageUrl || '').trim();
    const tempId = String(entry.tempId || `temp-${i + 1}`).trim().slice(0, 64);

    if (!name || !category) {
      return {
        ok: false,
        status: 400,
        message: 'Each temporary item requires a name and category.',
      };
    }
    if (!isSafePublicHttpsUrl(imageUrl)) {
      return {
        ok: false,
        status: 400,
        message: 'Each temporary item requires a valid public https image URL.',
      };
    }

    normalized.push({
      _id: tempId,
      name,
      category,
      color: color || 'Neutral',
      imageUrl,
      ownership: 'unowned',
      isTemporary: true,
    });
  }
  return { ok: true, items: normalized };
};

const verifyAndLoadOwnedGarments = async (userId, garmentIds, { allowEmpty = false } = {}) => {
  if (!Array.isArray(garmentIds) || (!allowEmpty && garmentIds.length === 0)) {
    return { ok: false, status: 400, message: 'At least one garmentId is required.' };
  }
  if (garmentIds.length === 0 && allowEmpty) {
    return { ok: true, allUserGarments: [], selectedGarments: [] };
  }
  if (garmentIds.length > 10) {
    return { ok: false, status: 400, message: 'Maximum 10 garments can be evaluated at once.' };
  }

  for (const id of garmentIds) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return { ok: false, status: 400, message: 'Invalid garment identifier.' };
    }
  }

  const allUserGarments = await Garment.find(buildUserFilter(userId)).lean();
  const garmentById = new Map(allUserGarments.map((g) => [String(g._id), g]));

  const selectedGarments = [];
  for (const id of garmentIds) {
    const found = garmentById.get(id);
    if (!found) {
      return {
        ok: false,
        status: 404,
        message: 'One or more selected garments were not found in your wardrobe.',
      };
    }
    selectedGarments.push(found);
  }

  return { ok: true, allUserGarments, selectedGarments };
};

const toSanitizedJobDto = (jobDoc) => {
  const obj = typeof jobDoc?.toObject === 'function' ? jobDoc.toObject() : jobDoc;
  if (!obj) return null;
  return {
    _id: String(obj._id),
    modelType: obj.modelType,
    builtinModelId: obj.builtinModelId || null,
    outfitId: obj.outfitId || null,
    outfitTitle: obj.outfitTitle,
    occasion: obj.occasion,
    selectedGarmentIds: obj.selectedGarmentIds || [],
    supportedItems: obj.supportedItems || [],
    unsupportedItems: obj.unsupportedItems || [],
    status: obj.status,
    provider: obj.provider,
    progress: obj.progress || { currentStep: 0, totalSteps: 0, activeLayer: null },
    resultImagePath:
      obj.status === 'completed' && obj.resultImageBase64
        ? `/api/tryon/jobs/${obj._id}/result-image`
        : null,
    creditsRemaining:
      typeof obj.creditsRemaining === 'number' &&
      Number.isFinite(obj.creditsRemaining)
        ? obj.creditsRemaining
        : null,
    errorCode: obj.errorCode || null,
    errorMessage: obj.errorMessage || null,
    createdAt: obj.createdAt,
    expiresAt: obj.expiresAt,
  };
};

export const getTryOnConfig = (req, res) => {
  res.json({
    success: true,
    ...getTryOnConfigSummary(),
    builtinModels: BUILTIN_TRYON_MODELS,
  });
};

export const evaluateTryOnOutfit = async (req, res) => {
  try {
    const garmentIds = parseGarmentIdList(req.body?.garmentIds);
    const owned = await verifyAndLoadOwnedGarments(req.userId, garmentIds);
    if (!owned.ok) {
      return res.status(owned.status).json({
        success: false,
        message: owned.message,
      });
    }

    const profile = await getOrCreateUserProfile(req.userId);
    const occasion =
      typeof req.body?.occasion === 'string' && req.body.occasion.trim()
        ? req.body.occasion.trim()
        : 'Casual';
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : 'Selected Outfit';

    const rawLocation =
      typeof req.body?.location === 'string' ? req.body.location.trim() : '';
    const effectiveLocation =
      rawLocation || String(profile?.defaultLocation || '').trim() || null;

    const hasCoords =
      req.body?.lat !== undefined &&
      req.body?.lon !== undefined &&
      req.body?.lat !== null &&
      req.body?.lon !== null;

    const evaluation = await evaluateTryOnOutfitCompleteness({
      allGarments: owned.allUserGarments,
      selectedGarments: owned.selectedGarments,
      profile,
      occasion,
      title,
      weatherParams:
        hasCoords || effectiveLocation
          ? {
              lat: req.body?.lat ?? null,
              lon: req.body?.lon ?? null,
              location: effectiveLocation,
              targetDay: req.body?.targetDay === 'tomorrow' ? 'tomorrow' : 'today',
              departureHour: req.body?.departureHour ?? null,
            }
          : null,
    });

    res.json({
      success: true,
      occasion,
      title,
      ...evaluation,
    });
  } catch (error) {
    console.error('Try-On evaluate error:', error?.message || error);
    res.status(500).json({
      success: false,
      message: 'Unable to evaluate outfit completeness right now.',
    });
  }
};

export const createTryOnJob = async (req, res) => {
  try {
    const modelType = String(req.body?.modelType || '').trim().toLowerCase();
    if (modelType !== 'builtin' && modelType !== 'personal') {
      return res.status(400).json({
        success: false,
        code: 'TRYON_INVALID_MODEL_TYPE',
        message: 'modelType must be either "builtin" or "personal".',
      });
    }

    const builtinModelId =
      modelType === 'builtin'
        ? String(req.body?.builtinModelId || '').trim() || null
        : null;
    if (
      modelType === 'builtin' &&
      !BUILTIN_TRYON_MODELS.some((m) => m.id === builtinModelId)
    ) {
      return res.status(400).json({
        success: false,
        code: 'TRYON_INVALID_BUILTIN_MODEL',
        message: 'Unsupported built-in studio model identifier.',
      });
    }

    const photoConsentGranted = parseStrictBooleanFlag(
      req.body?.photoConsentGranted
    );
    const fitDisclaimerAccepted = parseStrictBooleanFlag(
      req.body?.fitDisclaimerAccepted
    );

    if (
      modelType === 'personal' &&
      (!photoConsentGranted || !fitDisclaimerAccepted)
    ) {
      return res.status(400).json({
        success: false,
        code: 'TRYON_CONSENT_REQUIRED',
        message:
          'Explicit consent and AI fit disclaimer confirmation are required before processing a personal photograph.',
      });
    }

    if (!req.file || !Buffer.isBuffer(req.file.buffer)) {
      return res.status(400).json({
        success: false,
        code: 'TRYON_MISSING_PERSON_IMAGE',
        message: 'A person image file is required in "personImage".',
      });
    }

    const imageValidation = validatePersonPhotoBuffer(
      req.file.buffer,
      req.file.mimetype
    );
    if (!imageValidation.ok) {
      return res.status(400).json({
        success: false,
        code: imageValidation.code || 'TRYON_INVALID_IMAGE',
        message: imageValidation.message,
      });
    }

    const garmentIds = parseGarmentIdList(req.body?.selectedGarmentIds);
    const unownedParsed = parseAndValidateUnownedItems(req.body?.unownedItems);
    if (!unownedParsed.ok) {
      return res.status(unownedParsed.status).json({
        success: false,
        code: 'TRYON_INVALID_UNOWNED_ITEMS',
        message: unownedParsed.message,
      });
    }
    const unownedItems = unownedParsed.items;
    if ((garmentIds?.length || 0) + unownedItems.length === 0) {
      return res.status(400).json({
        success: false,
        code: 'TRYON_NO_ITEMS_SELECTED',
        message: 'Select at least one owned or temporary garment to generate a try-on.',
      });
    }
    if ((garmentIds?.length || 0) + unownedItems.length > 10) {
      return res.status(400).json({
        success: false,
        code: 'TRYON_TOO_MANY_ITEMS',
        message: 'Maximum 10 garments can be tried on together.',
      });
    }

    const owned = await verifyAndLoadOwnedGarments(req.userId, garmentIds || [], {
      allowEmpty: unownedItems.length > 0,
    });
    if (!owned.ok) {
      return res.status(owned.status).json({
        success: false,
        message: owned.message,
      });
    }

    const combinedGarments = [...owned.selectedGarments, ...unownedItems];

    const rateCheck = checkTryOnUserRateLimit(req.userId);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        success: false,
        code: 'TRYON_RATE_LIMITED',
        message: `Too many Virtual Try-On requests. Please wait ${rateCheck.retryAfterSeconds}s.`,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
    }

    if (!isTryOnProviderConfigured()) {
      const { provider } = getTryOnConfigSummary();
      const requiredVar =
        provider === 'fashn' ? 'FASHN_API_KEY' : 'WEARO_API_KEY';
      return res.status(503).json({
        success: false,
        code: 'TRYON_PROVIDER_NOT_CONFIGURED',
        integrationStatus: 'not_configured',
        message: `Virtual Try-On inference requires server-side ${requiredVar} configuration.`,
      });
    }

    const validation = validateTryOnGenerationInputs({
      modelType,
      builtinModelId,
      selectedGarments: combinedGarments,
      photoConsentGranted,
      fitDisclaimerAccepted,
    });
    if (!validation.ok) {
      return res.status(validation.status).json({
        success: false,
        code: validation.code,
        message: validation.message,
        ...(validation.unsupportedItems
          ? { unsupportedItems: validation.unsupportedItems }
          : {}),
      });
    }

    const { supportedItems, unsupportedItems } = validation;

    const personImageBase64 = req.file.buffer.toString('base64');
    const personImageMime = imageValidation.mimeType;

    const job = await TryOnJob.create({
      userId: req.userId,
      modelType,
      builtinModelId,
      outfitId:
        typeof req.body?.outfitId === 'string' && req.body.outfitId.trim()
          ? req.body.outfitId.trim()
          : null,
      outfitTitle:
        typeof req.body?.outfitTitle === 'string' && req.body.outfitTitle.trim()
          ? req.body.outfitTitle.trim()
          : 'Curated Look',
      occasion:
        typeof req.body?.occasion === 'string' && req.body.occasion.trim()
          ? req.body.occasion.trim()
          : 'Casual',
      selectedGarmentIds: garmentIds,
      supportedItems: supportedItems.map(
        ({ passOrder: _p, imageHost: _h, subcategory: _s, clothingType: _c, ...rest }) => rest
      ),
      unsupportedItems,
      consent: {
        photoConsentGranted,
        fitDisclaimerAccepted,
        consentedAt:
          photoConsentGranted && fitDisclaimerAccepted ? new Date() : null,
      },
      personImageMime,
      personImageBase64: modelType === 'personal' ? personImageBase64 : null,
      status: 'queued',
      provider: getTryOnConfigSummary().provider,
      progress: {
        currentStep: 0,
        totalSteps: supportedItems.length,
        activeLayer: null,
      },
      expiresAt: new Date(Date.now() + TRYON_JOB_TTL_MS),
    });

    const jobId = String(job._id);
    logTryOnDiagnostic('job_created', {
      jobId,
      provider: job.provider,
      modelType,
      builtinModelId,
      selectedGarmentIds: garmentIds,
      layers: supportedItems.map((l) => ({
        garmentId: l.garmentId,
        category: l.category,
        subcategory: l.subcategory,
        clothingType: l.clothingType,
        slot: l.slot,
        passOrder: l.passOrder,
        imageHost: l.imageHost,
      })),
      unsupportedItems: unsupportedItems.map((u) => ({
        garmentId: u.garmentId,
        category: u.category,
        slot: u.slot,
      })),
    });
    const abortController = new AbortController();
    activeJobAbortControllers.set(jobId, abortController);

    // Execute inference asynchronously so HTTP returns quickly and supports polling/cancellation
    void (async () => {
      try {
        await TryOnJob.updateOne(
          { _id: job._id },
          { $set: { status: 'processing' } }
        );

        const inferenceResult = await runSequentialTryOnInference({
          personImageBase64,
          personImageMime,
          supportedLayers: supportedItems,
          signal: abortController.signal,
          onProgress: async (progressUpdate) => {
            await TryOnJob.updateOne(
              { _id: job._id, status: { $in: ['queued', 'processing'] } },
              { $set: { progress: progressUpdate } }
            );
          },
        });

        await TryOnJob.updateOne(
          { _id: job._id, status: { $ne: 'cancelled' } },
          {
            $set: {
              status: 'completed',
              resultImageBase64: inferenceResult.resultImageBase64,
              resultImageMime: inferenceResult.resultImageMime,
              providerPredictionIds: inferenceResult.predictionIds,
              creditsRemaining: inferenceResult.creditsRemaining ?? null,
              personImageBase64: null, // Drop personal source buffer immediately after inference finishes
              personImageMime: null,
              expiresAt: new Date(Date.now() + TRYON_JOB_TTL_MS),
            },
          }
        );
        logTryOnDiagnostic('job_completed', {
          jobId,
          provider: job.provider,
          totalPasses: supportedItems.length,
        });
      } catch (err) {
        const cancelled =
          err?.code === 'TRYON_CANCELLED' || abortController.signal.aborted;
        logTryOnDiagnostic('job_failed', {
          jobId,
          provider: job.provider,
          providerStatus: cancelled ? 'cancelled' : 'failed',
          errorCode: err?.code || 'TRYON_FAILED',
        });
        await TryOnJob.updateOne(
          { _id: job._id },
          {
            $set: {
              status: cancelled ? 'cancelled' : 'failed',
              errorCode: err?.code || 'TRYON_FAILED',
              errorMessage:
                err?.message || 'Virtual Try-On preview failed. Please retry.',
              personImageBase64: null,
              personImageMime: null,
            },
          }
        ).catch(() => {});
      } finally {
        activeJobAbortControllers.delete(jobId);
      }
    })();

    return res.status(202).json({
      success: true,
      job: toSanitizedJobDto(job),
    });
  } catch (error) {
    console.error('Create Try-On job error:', error?.message || error);
    return res.status(500).json({
      success: false,
      message: 'Unable to start Virtual Try-On job.',
    });
  }
};

export const getTryOnJobStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid job ID.' });
    }

    const job = await TryOnJob.findOne({
      _id: id,
      ...buildUserFilter(req.userId),
    }).lean();

    if (!job) {
      return res.status(404).json({
        success: false,
        message: 'Virtual Try-On job not found or expired.',
      });
    }

    return res.json({
      success: true,
      job: toSanitizedJobDto(job),
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve Try-On job status.',
    });
  }
};

export const getTryOnJobResultImage = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid job ID.' });
    }

    const job = await TryOnJob.findOne({
      _id: id,
      ...buildUserFilter(req.userId),
    }).lean();

    if (!job || job.status !== 'completed' || !job.resultImageBase64) {
      return res.status(404).json({
        success: false,
        message: 'Generated preview is not available or has expired.',
      });
    }

    const buffer = Buffer.from(job.resultImageBase64, 'base64');
    res.setHeader('Content-Type', job.resultImageMime || 'image/png');
    res.setHeader('Cache-Control', 'no-store, private');
    return res.send(buffer);
  } catch {
    return res.status(500).json({
      success: false,
      message: 'Unable to stream generated Try-On image.',
    });
  }
};

export const deleteTryOnJob = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid job ID.' });
    }

    const abortController = activeJobAbortControllers.get(String(id));
    if (abortController) {
      abortController.abort();
      activeJobAbortControllers.delete(String(id));
    }

    const deleted = await TryOnJob.findOneAndDelete({
      _id: id,
      ...buildUserFilter(req.userId),
    });

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Virtual Try-On session not found.',
      });
    }

    return res.json({
      success: true,
      deleted: true,
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: 'Failed to delete Virtual Try-On artifacts.',
    });
  }
};
