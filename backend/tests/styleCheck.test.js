import test from 'node:test';
import assert from 'node:assert/strict';

import Garment from '../src/models/Garment.js';
import { checkOutfitStyling } from '../src/controllers/outfitController.js';
import { evaluateOutfitStyling } from '../src/services/outfitFeedbackService.js';

const G_SHIRT = '6b0a86c99ae135ee51993433';
const G_TROUSERS = '6b0a8a819ae135ee51993438';
const G_BLAZER = '6b0a8a819ae135ee51993439';
const G_SHOES = '6b0a8a819ae135ee51993440';

const STYLE_GARMENTS = [
  { _id: G_SHIRT, userId: 'style-user', name: 'White Dress Shirt', category: 'Shirt', color: 'White' },
  { _id: G_TROUSERS, userId: 'style-user', name: 'Navy Trousers', category: 'Trousers', color: 'Navy' },
  { _id: G_BLAZER, userId: 'style-user', name: 'Charcoal Blazer', category: 'Blazer', color: 'Charcoal' },
  { _id: G_SHOES, userId: 'style-user', name: 'Black Formal Shoes', category: 'Formal Shoes', color: 'Black' },
];

const createChainableQuery = (result) => ({
  lean() {
    return Promise.resolve(result);
  },
});

const createMockRes = () => ({
  statusCode: 200,
  payload: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.payload = body;
    return this;
  },
});

test('No-photo style check reports metadata-review with explicit provenance and zero visual analysis claims', () => {
  const result = evaluateOutfitStyling({
    garments: STYLE_GARMENTS,
    occasion: 'Formal',
    hasPhoto: false,
    notes: 'Evening awards dinner',
  });

  assert.equal(result.mode, 'metadata-review');
  assert.equal(result.analysisSource, 'metadata-review');
  assert.equal(result.analysisLabel, 'Metadata Review');
  assert.equal(result.photoSupplied, false);
  assert.equal(result.visualAnalysisPerformed, false);
  assert.deepEqual(result.analyzedInputs, [
    'wardrobe_garment_metadata',
    'occasion',
    'user_notes',
  ]);
  assert.match(result.metadataSourceNotice, /saved wardrobe metadata/i);
  assert.match(result.metadataSourceNotice, /not image recognition/i);
  assert.equal(result.feedbackAreas.length, 3);
  assert.ok(result.stylingScore >= 60 && result.stylingScore <= 96);
});

test('Photo-attached style check reports metadata-fallback-review honestly without claiming visual inspection', () => {
  const withoutPhoto = evaluateOutfitStyling({
    garments: STYLE_GARMENTS,
    occasion: 'Formal',
    hasPhoto: false,
  });
  const withPhoto = evaluateOutfitStyling({
    garments: STYLE_GARMENTS,
    occasion: 'Formal',
    hasPhoto: true,
  });

  assert.equal(withPhoto.mode, 'metadata-fallback-review');
  assert.equal(withPhoto.analysisSource, 'metadata-fallback-review');
  assert.equal(withPhoto.analysisLabel, 'Photo Attached — Visual Analysis Unavailable');
  assert.equal(withPhoto.photoSupplied, true);
  assert.equal(withPhoto.visualAnalysisPerformed, false);
  assert.equal(
    withPhoto.analyzedInputs.some((input) => input.includes('photo') || input.includes('image')),
    false
  );
  assert.notEqual(withPhoto.mode, 'photo-assisted-heuristic-review');
  assert.match(withPhoto.metadataSourceNotice, /visual pixel analysis is currently unavailable/i);
  assert.ok(
    withPhoto.limitations.some((l) => /pixels were not analyzed/i.test(l))
  );
  // Photo presence alone must never alter styling score
  assert.equal(withPhoto.stylingScore, withoutPhoto.stylingScore);
});

test('Missing garment metadata limitations and existing color/occasion/balance rules stay intact', () => {
  const minimalWithPhoto = evaluateOutfitStyling({
    garments: [],
    occasion: 'Interview',
    hasPhoto: true,
  });

  assert.equal(minimalWithPhoto.mode, 'metadata-fallback-review');
  assert.equal(minimalWithPhoto.visualAnalysisPerformed, false);
  assert.doesNotMatch(
    minimalWithPhoto.feedbackAreas[0].observation,
    /Outfit photo received for styling review/i
  );
  assert.match(
    minimalWithPhoto.feedbackAreas[0].observation,
    /not visually inspected yet/i
  );
  assert.ok(minimalWithPhoto.limitations.some((l) => /No wardrobe garments/i.test(l)));
  // Formal/Interview missing outerwear suggestion preserved
  assert.match(
    minimalWithPhoto.feedbackAreas[1].suggestion,
    /structured blazer or tailored coat/i
  );

  // High-contrast color penalty preserved
  const contrastRes = evaluateOutfitStyling({
    garments: [
      { category: 'T-shirt', color: 'Orange' },
      { category: 'Jeans', color: 'Purple' },
    ],
    occasion: 'Casual',
    hasPhoto: false,
  });
  assert.match(contrastRes.feedbackAreas[0].observation, /high-contrast mix/i);
  assert.ok(contrastRes.stylingScore >= 60 && contrastRes.stylingScore <= 96);
});

test('checkOutfitStyling controller preserves backward-compatible API and enforces user ownership', async () => {
  const originalFind = Garment.find;
  let capturedQuery = null;

  try {
    Garment.find = (query) => {
      capturedQuery = query;
      return createChainableQuery(STYLE_GARMENTS.slice(0, 2));
    };

    const jsonReqRes = createMockRes();
    await checkOutfitStyling(
      {
        userId: 'style-user',
        body: {
          occasion: 'Office',
          garmentIds: [G_SHIRT, G_TROUSERS],
          notes: 'Client presentation',
        },
        file: null,
      },
      jsonReqRes
    );
    assert.equal(jsonReqRes.statusCode, 200);
    assert.equal(jsonReqRes.payload.success, true);
    assert.equal(jsonReqRes.payload.evaluation.mode, 'metadata-review');
    assert.equal(jsonReqRes.payload.evaluation.photoSupplied, false);
    assert.equal(jsonReqRes.payload.evaluation.visualAnalysisPerformed, false);
    assert.equal(capturedQuery.userId, 'style-user');

    // Multipart request with attached photo still returns HTTP 200 and metadata-fallback-review
    const photoReqRes = createMockRes();
    await checkOutfitStyling(
      {
        userId: 'style-user',
        body: {
          occasion: 'Office',
          garmentIds: JSON.stringify([G_SHIRT, G_TROUSERS]),
        },
        file: {
          mimetype: 'image/jpeg',
          size: 12345,
          buffer: Buffer.from([0xff, 0xd8, 0xff]),
        },
      },
      photoReqRes
    );
    assert.equal(photoReqRes.statusCode, 200);
    assert.equal(photoReqRes.payload.success, true);
    assert.equal(
      photoReqRes.payload.evaluation.mode,
      'metadata-fallback-review'
    );
    assert.equal(photoReqRes.payload.evaluation.photoSupplied, true);
    assert.equal(photoReqRes.payload.evaluation.visualAnalysisPerformed, false);
    assert.equal(
      photoReqRes.payload.evaluation.analysisLabel,
      'Photo Attached — Visual Analysis Unavailable'
    );
  } finally {
    Garment.find = originalFind;
  }
});

