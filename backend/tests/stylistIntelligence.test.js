import test from 'node:test';
import assert from 'node:assert/strict';

import Garment from '../src/models/Garment.js';
import UserProfile from '../src/models/UserProfile.js';
import { createGarment, updateGarment } from '../src/controllers/garmentController.js';
import { getProfile, updateProfile } from '../src/controllers/profileController.js';
import { fetchApprovedCatalogProducts } from '../src/services/shoppingService.js';
import {
  buildPairsWithSummaryText,
  enrichOutfitWithStylistIntelligence,
  evaluateAccessoryGuidance,
  evaluateFabricCompatibility,
  normalizeFabricValue,
  recommendFragranceProfile,
  suggestFabricFromGarmentCues,
} from '../src/services/stylistIntelligenceService.js';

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

test('1. Fabric compatibility evaluates hot, cold, formal, and never penalizes Unknown/empty fabric', () => {
  const unknown = evaluateFabricCompatibility({
    items: [{ garment: { _id: '1', name: 'White Shirt', fabric: '' } }],
    occasion: 'Office',
  });
  assert.equal(unknown.status, 'neutral');
  assert.equal(unknown.scoreDelta, 0);

  const hotLinen = evaluateFabricCompatibility({
    items: [{ garment: { _id: '2', name: 'White Shirt', fabric: 'Linen' } }],
    occasion: 'Casual',
    weatherContext: { flags: { isHot: true } },
  });
  assert.equal(hotLinen.status, 'great');
  assert.ok(hotLinen.scoreDelta > 0);

  const formalDenim = evaluateFabricCompatibility({
    items: [{ garment: { _id: '3', name: 'Blue Jeans', fabric: 'Denim' } }],
    occasion: 'Formal',
  });
  assert.equal(formalDenim.status, 'caution');
  assert.ok(formalDenim.scoreDelta < 0);

  const coldWool = evaluateFabricCompatibility({
    items: [{ garment: { _id: '4', name: 'Charcoal Sweater', fabric: 'Wool' } }],
    occasion: 'Office',
    weatherContext: { flags: { isCold: true } },
  });
  assert.equal(coldWool.status, 'great');
});

test('2. Option C fabric suggestion returns uncertain hint and garmentController persists canonical fabric', async () => {
  const suggestion = suggestFabricFromGarmentCues({
    name: 'White Linen Summer Shirt',
    category: 'Shirt',
    season: 'Summer',
  });
  assert.equal(suggestion.suggestedFabric, 'Linen');
  assert.equal(suggestion.uncertain, true);
  assert.equal(normalizeFabricValue('cotton blend'), 'Cotton blend');

  const origCreate = Garment.create;
  const origUpdate = Garment.findOneAndUpdate;
  let capturedCreate = null;
  let capturedUpdate = null;

  Garment.create = async (data) => {
    capturedCreate = data;
    return { _id: 'g-new', ...data };
  };
  Garment.findOneAndUpdate = async (_filter, update) => {
    capturedUpdate = update.$set;
    return { _id: 'g-new', ...update.$set };
  };

  try {
    const res1 = createMockRes();
    await createGarment(
      {
        userId: 'u1',
        body: {
          name: 'Linen Shirt',
          category: 'Shirt',
          color: 'White',
          fabric: 'linen',
          imageUrl: 'https://cdn.example.com/1.jpg',
        },
      },
      res1
    );
    assert.equal(res1.statusCode, 201);
    assert.equal(capturedCreate.fabric, 'Linen');

    const res2 = createMockRes();
    await updateGarment(
      {
        userId: 'u1',
        params: { id: '507f1f77bcf86cd799439011' },
        body: { fabric: 'wool blend' },
      },
      res2
    );
    assert.equal(res2.statusCode, 200);
    assert.equal(capturedUpdate.fabric, 'Wool blend');
  } finally {
    Garment.create = origCreate;
    Garment.findOneAndUpdate = origUpdate;
  }
});

test('3. Accessory & fragrance intelligence adapt to occasion/weather without assuming fragrance ownership', () => {
  const allGarments = [
    { _id: 'a1', name: 'Silver Watch', category: 'Watch', color: 'Silver' },
    { _id: 'a2', name: 'Beaded Bracelet', category: 'Bracelet', color: 'Brown' },
  ];

  const casual = evaluateAccessoryGuidance({
    allGarments,
    outfitItems: [{ garment: { _id: 't1', name: 'White Tee', category: 'T-shirt' } }],
    occasion: 'Casual',
  });
  assert.ok(casual.items.some((i) => i.kind === 'watch' && i.owned === true));
  assert.ok(casual.items.some((i) => i.kind === 'bracelet' && i.owned === true));

  const gym = evaluateAccessoryGuidance({
    allGarments,
    outfitItems: [],
    occasion: 'Gym',
  });
  assert.equal(gym.items.length, 0);

  const fragNoOwned = recommendFragranceProfile({
    occasion: 'Wedding',
    weatherContext: { flags: { isCold: true } },
    profile: { fragrancePreferences: { avoidNotes: ['Oud'], ownedFragrances: [] } },
  });
  assert.equal(fragNoOwned.ownedMatch, null);
  assert.ok(!fragNoOwned.notes.includes('Oud'));
  assert.match(fragNoOwned.ownedAssumptionWarning, /Profile suggestion only/i);

  const fragOwned = recommendFragranceProfile({
    occasion: 'Office',
    profile: { fragrancePreferences: { ownedFragrances: ['Bleu de Chanel'] } },
  });
  assert.equal(fragOwned.ownedMatch, 'Bleu de Chanel');
  assert.equal(fragOwned.ownedAssumptionWarning, null);
});

test('4. enrichOutfitWithStylistIntelligence attaches pairsWithOwned cleanly on incomplete wardrobes', () => {
  const enriched = enrichOutfitWithStylistIntelligence({
    outfit: {
      occasion: 'Office',
      items: [
        { slot: 'top', garment: { _id: 'g1', name: 'White Shirt', category: 'Shirt', color: 'White', fabric: 'Cotton' } },
        { slot: 'bottom', garment: { _id: 'g2', name: 'Navy Trousers', category: 'Trousers', color: 'Navy', fabric: 'Wool blend' } },
      ],
      missingItems: [
        { slot: 'shoes', label: 'Formal Dress Shoes', reason: 'Completes formal tailoring.', priority: 'high' },
      ],
    },
    allGarments: [],
  });

  assert.ok(enriched.fabricGuidance);
  assert.ok(enriched.accessoryGuidance);
  assert.ok(enriched.fragranceGuidance);
  assert.equal(enriched.missingItems[0].pairsWithOwned.length, 2);
  assert.match(
    buildPairsWithSummaryText(enriched.missingItems[0].pairsWithOwned),
    /White Shirt.*Navy Trousers/
  );
});

test('5. Fragrance preferences persist cleanly in profileController, preserve unrelated fields, isolate users, and drive recommendations', async () => {
  const origFindOne = UserProfile.findOne;
  const origCreate = UserProfile.create;
  const profileStore = new Map();

  const wrapDoc = (data) => ({
    ...data,
    save: async function save() {
      profileStore.set(this.userId, { ...this });
    },
  });

  UserProfile.findOne = async ({ userId }) => {
    const existing = profileStore.get(userId);
    return existing ? wrapDoc(existing) : null;
  };
  UserProfile.create = async ({ userId }) => {
    const fresh = {
      userId,
      name: 'VYBE Stylist Demo',
      stylePreferences: ['Smart Casual'],
      favoriteColors: ['Navy'],
      dislikedColors: [],
      preferredOccasions: ['Office'],
      preferredSeason: 'All-Season',
      budgetPreference: '2000-5000',
      personalizationEnabled: true,
      fragrancePreferences: {
        preferredNotes: [],
        avoidNotes: [],
        ownedFragrances: [],
      },
    };
    profileStore.set(userId, fresh);
    return wrapDoc(fresh);
  };

  try {
    // Save preferred, avoided, and owned fragrances for user-1 while preserving unrelated fields
    const updateRes = createMockRes();
    await updateProfile(
      {
        userId: 'user-1',
        body: {
          fragrancePreferences: {
            preferredNotes: ['Citrus', 'Fresh'],
            avoidNotes: ['Woody'],
            ownedFragrances: ['Acqua di Gio'],
          },
        },
      },
      updateRes
    );
    assert.equal(updateRes.statusCode, 200);
    assert.deepEqual(updateRes.payload.profile.stylePreferences, ['Smart Casual']);
    assert.deepEqual(updateRes.payload.profile.fragrancePreferences.preferredNotes, ['Citrus', 'Fresh']);
    assert.deepEqual(updateRes.payload.profile.fragrancePreferences.avoidNotes, ['Woody']);
    assert.deepEqual(updateRes.payload.profile.fragrancePreferences.ownedFragrances, ['Acqua di Gio']);

    // User-2 stays isolated with empty preferences
    const otherRes = createMockRes();
    await updateProfile(
      {
        userId: 'user-2',
        body: {
          fragrancePreferences: {
            preferredNotes: [],
            avoidNotes: [],
            ownedFragrances: [],
          },
        },
      },
      otherRes
    );
    assert.equal(otherRes.payload.profile.fragrancePreferences.ownedFragrances.length, 0);

    // Preferred note included, avoided Woody family excluded, owned bottle recognized
    const rec = recommendFragranceProfile({
      occasion: 'Office',
      profile: updateRes.payload.profile,
    });
    assert.equal(rec.ownedMatch, 'Acqua di Gio');
    assert.equal(rec.ownedAssumptionWarning, null);
    assert.ok(rec.notes.some((n) => n === 'Citrus' || n === 'Fresh'));
    assert.ok(!rec.notes.some((n) => /cedar|sandalwood|vetiver|oud/i.test(n)));
    assert.match(rec.reason, /preferred/i);

    // Preferred notes alone NEVER imply an owned bottle
    const recPrefOnly = recommendFragranceProfile({
      occasion: 'Casual',
      profile: {
        fragrancePreferences: {
          preferredNotes: ['Citrus'],
          avoidNotes: [],
          ownedFragrances: [],
        },
      },
    });
    assert.equal(recPrefOnly.ownedMatch, null);
    assert.ok(recPrefOnly.ownedAssumptionWarning);
  } finally {
    UserProfile.findOne = origFindOne;
    UserProfile.create = origCreate;
  }
});

test('6. Fabric status distinguishes Confirmed/Estimated/Not specified and shoppingService filters owned fragrances, avoided notes & irrelevant items', async () => {
  const fabricEval = evaluateFabricCompatibility({
    items: [
      { garment: { _id: 'g1', name: 'White Shirt', fabric: 'Cotton' } },
      { garment: { _id: 'g2', name: 'Linen Blend Trousers', fabric: '' } },
      { garment: { _id: 'g3', name: 'Blue Jacket', fabric: '' } },
    ],
    occasion: 'Office',
  });
  assert.deepEqual(
    fabricEval.garmentFabrics.map((g) => g.statusLabel),
    ['Confirmed', 'Estimated', 'Not specified']
  );

  // Accessory product discovery via mocked SerpApi
  const beltResult = await fetchApprovedCatalogProducts({
    slot: 'belt',
    label: 'Leather Dress Belt',
    occasion: 'Formal',
    catalogFetcher: async () => ({
      integrationStatus: 'configured',
      provider: 'serpapi',
      products: [
        {
          id: 'b1',
          title: 'Van Heusen Men Black Leather Formal Belt',
          brand: 'Van Heusen',
          price: '₹1,299',
          retailer: 'Amazon India',
          productUrl: 'https://www.amazon.in/dp/B0BELT123',
          imageUrl: 'https://m.media-amazon.com/images/I/belt.jpg',
        },
        {
          id: 'b-bad',
          title: 'Cotton Ankle Socks Pack',
          price: '₹299',
          retailer: 'Flipkart',
          productUrl: 'https://www.flipkart.com/socks',
          imageUrl: 'https://rukminim2.flixcart.com/socks.jpg',
        },
      ],
    }),
  });
  assert.equal(beltResult.products.length, 1);
  assert.equal(beltResult.products[0].title, 'Van Heusen Men Black Leather Formal Belt');
  assert.equal(beltResult.products[0].priceInr, 1299);
  assert.equal(beltResult.products[0].retailer, 'Amazon India');

  // Fragrance product discovery excludes owned fragrances & avoided notes
  const fragResult = await fetchApprovedCatalogProducts({
    slot: 'fragrance',
    label: 'Citrus Aromatic',
    searchQuery: 'citrus aromatic eau de parfum',
    occasion: 'Office',
    excludeTitles: ['Acqua di Gio'],
    avoidTerms: ['Woody'],
    catalogFetcher: async () => ({
      integrationStatus: 'configured',
      provider: 'serpapi',
      products: [
        {
          id: 'f-owned',
          title: 'Giorgio Armani Acqua di Gio Eau de Parfum',
          price: '₹4,500',
          retailer: 'Myntra',
          productUrl: 'https://www.myntra.com/acqua-di-gio',
          imageUrl: 'https://assets.myntassets.com/acqua.jpg',
        },
        {
          id: 'f-avoid',
          title: 'Intense Woody Cedar Cologne 100ml',
          price: '₹2,200',
          retailer: 'Amazon India',
          productUrl: 'https://www.amazon.in/dp/B0WOODY',
          imageUrl: 'https://m.media-amazon.com/images/I/woody.jpg',
        },
        {
          id: 'f-bad-link',
          title: 'Invalid Citrus Perfume',
          price: '₹1,999',
          retailer: 'Unknown',
          productUrl: 'javascript:alert(1)',
        },
        {
          id: 'f-ok',
          title: 'Nautica Voyage Fresh Citrus Eau de Toilette',
          brand: 'Nautica',
          price: '₹1,850',
          retailer: 'Amazon India',
          productUrl: 'https://www.amazon.in/dp/B0NAUTICA',
          imageUrl: 'https://m.media-amazon.com/images/I/nautica.jpg',
        },
      ],
    }),
  });
  assert.equal(fragResult.products.length, 1);
  assert.equal(fragResult.products[0].id, 'f-ok');
  assert.equal(fragResult.products[0].priceInr, 1850);

  // Empty SerpApi fragrance result handled cleanly
  const emptyFrag = await fetchApprovedCatalogProducts({
    slot: 'fragrance',
    label: 'Fresh Aquatic',
    occasion: 'Casual',
    catalogFetcher: async () => ({
      integrationStatus: 'configured',
      provider: 'serpapi',
      products: [],
    }),
  });
  assert.equal(emptyFrag.products.length, 0);
});
