import test from 'node:test';
import assert from 'node:assert/strict';

import {
  generateCataloguePresentationForGarment,
  isFreeCatalogueGeneratorConfigured,
  resolveCategoryFraming,
} from '../src/services/garmentCatalogueService.js';

const createStubGarmentModel = (initialDocs = []) => {
  const docs = initialDocs.map((d) => ({ ...d }));
  return {
    docs,
    async findOne(filter) {
      const found = docs.find((d) =>
        Object.entries(filter).every(([k, v]) => d[k] === v)
      );
      if (!found) return null;
      return Object.assign(found, {
        async save() {
          return this;
        },
      });
    },
  };
};

test('resolveCategoryFraming assigns category-specific framing from metadata', () => {
  assert.equal(resolveCategoryFraming('T-shirt').framing, 'upper_body');
  assert.equal(resolveCategoryFraming('Shirt').framing, 'upper_body');
  assert.equal(resolveCategoryFraming('Trousers').framing, 'lower_body');
  assert.equal(resolveCategoryFraming('Jeans').framing, 'lower_body');
  assert.equal(resolveCategoryFraming('Trackpants').framing, 'lower_body');
  assert.equal(resolveCategoryFraming('Shorts').framing, 'waist_to_knee');
  assert.equal(resolveCategoryFraming('Hoodie').framing, 'three_quarter');
  assert.equal(resolveCategoryFraming('Jacket').framing, 'three_quarter');
  assert.equal(resolveCategoryFraming('Shoes').framing, 'footwear');
  assert.equal(resolveCategoryFraming('Accessories').framing, 'full_or_detail');
});

test('Catalogue presentation falls back to unavailable without consuming paid credits when no free generator is configured', async () => {
  const prevUrl = process.env.FREE_CATALOGUE_GENERATOR_URL;
  const prevKey = process.env.REMOVEBG_BD_API_KEY;
  delete process.env.FREE_CATALOGUE_GENERATOR_URL;
  delete process.env.REMOVEBG_BD_API_KEY;
  try {
    assert.equal(isFreeCatalogueGeneratorConfigured(), false);
    const GarmentModel = createStubGarmentModel([
      {
        _id: 'g-1',
        userId: 'user-a',
        category: 'Jacket',
        imageUrl: 'https://cdn.example.com/jacket-orig.jpg',
        catalogueImageUrl: null,
        cataloguePresentationStatus: 'not_generated',
      },
    ]);

    const res = await generateCataloguePresentationForGarment('g-1', {
      userId: 'user-a',
      GarmentModel,
    });

    assert.equal(res.status, 'unavailable');
    assert.equal(res.catalogueFraming, 'three_quarter');
    assert.equal(GarmentModel.docs[0].imageUrl, 'https://cdn.example.com/jacket-orig.jpg');
    assert.equal(GarmentModel.docs[0].catalogueImageUrl, null);
  } finally {
    if (prevUrl !== undefined) process.env.FREE_CATALOGUE_GENERATOR_URL = prevUrl;
    if (prevKey !== undefined) process.env.REMOVEBG_BD_API_KEY = prevKey;
  }
});

test('Catalogue presentation stores model-worn URL separately, avoids duplicate runs, handles failure, and enforces userId ownership', async () => {
  const GarmentModel = createStubGarmentModel([
    {
      _id: 'g-2',
      userId: 'user-a',
      category: 'Trousers',
      imageUrl: 'https://cdn.example.com/trousers-orig.jpg',
      catalogueImageUrl: null,
      cataloguePresentationStatus: 'not_generated',
    },
  ]);

  // Cross-user isolation
  const crossUser = await generateCataloguePresentationForGarment('g-2', {
    userId: 'user-b',
    GarmentModel,
    catalogueGeneratorFn: async () => ({ catalogueImageUrl: 'https://cdn.example.com/should-not-run.jpg' }),
  });
  assert.equal(crossUser, null);

  let callCount = 0;
  const okGen = async ({ framing }) => {
    callCount += 1;
    assert.equal(framing, 'lower_body');
    return { catalogueImageUrl: 'https://cdn.example.com/trousers-model.jpg', provider: 'free-test' };
  };

  const first = await generateCataloguePresentationForGarment('g-2', {
    userId: 'user-a',
    GarmentModel,
    catalogueGeneratorFn: okGen,
  });
  assert.equal(first.status, 'ready');
  assert.equal(first.catalogueImageUrl, 'https://cdn.example.com/trousers-model.jpg');
  assert.equal(GarmentModel.docs[0].imageUrl, 'https://cdn.example.com/trousers-orig.jpg');
  assert.equal(callCount, 1);

  // Idempotent: second call skips regeneration
  const second = await generateCataloguePresentationForGarment('g-2', {
    userId: 'user-a',
    GarmentModel,
    catalogueGeneratorFn: okGen,
  });
  assert.equal(second.skipped, true);
  assert.equal(callCount, 1);

  // Forced retry failure preserves original imageUrl and previously approved cutout
  const failed = await generateCataloguePresentationForGarment('g-2', {
    userId: 'user-a',
    forceRetry: true,
    GarmentModel,
    catalogueGeneratorFn: async () => {
      throw new Error('Generator offline');
    },
  });
  assert.equal(failed.status, 'ready');
  assert.equal(failed.preservedPrevious, true);
  assert.equal(GarmentModel.docs[0].imageUrl, 'https://cdn.example.com/trousers-orig.jpg');
  assert.equal(GarmentModel.docs[0].catalogueImageUrl, 'https://cdn.example.com/trousers-model.jpg');
});
