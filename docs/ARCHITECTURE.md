# VYBE AI Wardrobe Intelligence — Architecture & Viva Guide

## 1. System Overview

VYBE is structured as a modular three-tier application so the mobile app, API server, database, and AI services stay cleanly separated:

```text
VYBE-AI-Wardrobe/
├── frontend/     React Native + Expo + Expo Router (Android, iOS, Web)
├── backend/      Node.js + Express REST API + MongoDB Atlas (Mongoose) + Cloudinary
├── ai-service/   Python FastAPI garment classification microservice
└── docs/         Architecture, API reference, and local testing guide
```

---

## 2. Feature Status Breakdown

### Fully Implemented Core Features
- **Digital Wardrobe Management:** Add items via gallery or camera, preview images, store rich metadata (`name`, `category`, `color`, `brand`, `style`, `season`, `notes`), filter by category, search, view details, edit, mark as worn, and delete.
- **Image Storage:** Multer validates JPEG/PNG/WebP images (up to 5 MB) in memory and streams them to Cloudinary (`vybe/garments`), storing only secure URLs in MongoDB.
- **AI Category Suggestion (`POST /api/ai/predict` → `aiController.js` → `ai-service/main.py`):** Accepts user-cropped single-garment images from `add.tsx` (`expo-image-picker` with user-guided cropping) and proxies them in memory to the Python FastAPI service running a locally bundled fine-tuned `ViTForImageClassification` model (`google/vit-base-patch16-224-in21k` backbone in `ai-service/models/clothing-classifier/best_model/`, loaded offline via `local_files_only=True`, `224 × 224` RGB preprocessing). Classifies 6 labels (`pants → trousers`, `shirt → shirt`, `shoes → shoes`, `shorts → shorts`, `sweater → sweater`, `top → t-shirt`) with `CONFIDENCE_THRESHOLD = 0.65` and forced manual confirmation on `top` or uncertain predictions. Performs single-garment image classification (not instance segmentation); full-outfit photo critique is handled separately by Stage 3 consent-gated Gemini Vision.
- **Rule-Based + Personalized Outfit Generation:** Combines tops, bottoms, outerwear/layers, shoes, traditional wear, and accessories across 9 occasions (`Casual`, `College`, `Office`, `Formal`, `Party`, `Wedding`, `Interview`, `Gym`, `Other`), scoring color harmony, formality, seasonal fit, and wear rotation.
- **Complete Look Planning:** Separates **Available in Your Wardrobe** from **Suggested Missing Items**, explaining *why* each missing piece completes the look and offering static slot buying guidance plus optional on-demand product lookup.
- **Outfit Saving & Wear Tracking:** Save outfits, mark garments or outfits as worn, log date-stamped entries in `WearHistory`, log optional outfit ratings and reasons in `PreferenceFeedback`, and compute wardrobe insights (total wears, never-worn items, most/least worn).
- **User Profile & Adaptive Learning:** Stores style preferences, favorite/disliked colors, preferred occasions, preferred season, budget settings (`budgetPreference` tier plus optional `overallBudgetInr` and per-category `categoryBudgetsInr` overrides with `category > overall > tier` precedence), and updates `learnedSignals` and rejected-combination memory from user feedback.

### Stage 2 Additions — Hosted AI Stylist & Persistent Multi-Turn Assistant (Voice Deferred)
- **Conversational Styling & Grounded LLM Adapter (`assistantService.js`, `llmStylingService.js`, `StylingConversation.js`):** Supports persistent multi-turn sessions (`POST /api/assistant/conversations`, `POST /api/assistant/conversations/:id/messages`, and one-shot `POST /api/assistant/recommend`), surfaced alternatives, and follow-up constraints. Connects to the OpenAI Responses API using backend-only `OPENAI_API_KEY` and `OPENAI_STYLING_MODEL` (default `gpt-5.4-mini`) with strict JSON schemas; every garment ID is validated against owned `Garment` records, and provider timeouts, rate limits, malformed JSON, or unconfigured keys fall back cleanly to deterministic parsing and template replies.
- **Voice Assistant (Deferred):** Push-to-talk speech recognition and spoken TTS playback remain deferred to a future build phase so the mobile client stays lightweight and runs directly in standard Expo Go without a native development build.

### Stage 3 Additions — Visual Outfit Style Check (Gemini Vision + Consent Gates)
- **Constructive Outfit Style Check (`POST /api/outfits/style-check`):** Supports both linked wardrobe outfits and standalone clothing photos (`garmentIds: []`). Processes uploaded JPEG/PNG/WebP images (`<= 5 MB`, magic-byte verified) transiently in backend RAM (never saved to disk, Cloudinary, or MongoDB) and calls Google Gemini Free Tier (`gemini-2.5-flash` via native `fetch` in `visionStylingService.js`) **only** when both unchecked session confirmations are granted (`photoConsentGranted` and `nonPersonalImageConfirmed`, restricted by user attestation to non-personal clothing photos). Gemini Free Tier data-use terms (potential retention/model-improvement/human review) are disclosed before upload; declined confirmations, missing keys, invalid images, rate limits (`10 req/min/userId` + HTTP `429`), timeouts, or malformed/unsafe outputs fall back cleanly to deterministic metadata evaluation (`metadata-fallback-review`) with sanitized code-only logs. Evaluates strictly observable clothing and styling choices—never personal appearance. Known limitations include Free Tier quota limits (`RPM`/`TPM`/`RPD`), internet dependency, and reliance on user attestation for non-personal photo screening. Verified physically via Expo Go on Samsung Galaxy A34 5G.

### Stage 4 Additions — On-Demand Live Shopping Integration (SerpApi Google Shopping)
- **Explicit On-Demand Data Flow:**
  ```text
  Missing outfit item -> explicit user tap ("Find Products") -> frontend API request (ShoppingMissingItemRow.tsx / vybeApi.ts)
    -> authenticated backend POST /api/shopping/products (shoppingRoutes.js / shoppingController.js)
    -> server-authoritative UserProfile budget resolution (categoryBudgetsInr > overallBudgetInr > budgetPreference)
    -> catalogProviderService.js -> SerpApi Google Shopping -> validation & normalization (shoppingService.js)
    -> ephemeral frontend product display
  ```
- **On-Demand & Persistence Guarantees:** Live shopping requests execute **only** when the user explicitly taps `"Find Products"` (or `"Refresh Product Search"` / `"Retry Search"`). Outfit generation and AI Stylist turns never trigger SerpApi calls automatically. Returned products and volatile prices are never persisted in MongoDB or `AsyncStorage`; **Saved Looks** persist minimal missing-item metadata (`slot`, `label`, `reason`, `priority`) and fetch live shopping data only on explicit tap.
- **Provider Configuration (Backend Only):** Reads `SHOPPING_PROVIDER=serpapi`, `SERPAPI_API_KEY`, and `SHOPPING_TIMEOUT_MS` (default `8000` ms, clamped `1000–30000` ms) strictly in backend environment variables (`backend/.env`). `SERPAPI_API_KEY` must never appear in `frontend/.env`, `EXPO_PUBLIC_*`, API responses, logs, or documentation; a backend restart is required after environment edits. Queries `https://serpapi.com/search` with `engine=google_shopping`, `gl=in`, `google_domain=google.co.in`, `hl=en`, `direct_link=true`, and optional `min_price`/`max_price` derived from the user's profile budget.
- **Validation, Caching, Rate Limiting & Fallbacks:**
  - Enforces INR-only price parsing/validation (rejecting foreign currencies, ambiguous ranges, and zero/negative values), category relevance & negative-keyword filtering, direct merchant product page (`direct_product`) vs. Google Shopping/listing (`search_link`) distinction, optional rating/review rendering only when returned, image HTTPS validation with `"hanger"` placeholder fallback, and no stock, size, or guaranteed-price claims.
  - Uses a process-local **6-hour TTL / max 200-entry** bounded LRU cache, simultaneous in-flight request deduplication, and a **15 requests/minute per user** sliding-window rate limiter (`HTTP 429` with preserved fallback links); cache and rate-limit state reset on backend restart.
  - Distinguishes recognized SerpApi HTTP `200` zero-results messages (`empty_provider_results` -> configured empty state) from auth, quota, HTTP `200` error payloads (`provider_error_payload`), and thrown network exceptions (`errorName`, sanitized `errorCode` such as `ENOTFOUND`/`ETIMEDOUT`/`ECONNREFUSED`, controlled `errorCategory`) without logging keys, full URLs, or raw upstream error text.
  - Preserves verified Indian retailer fallback search links (**Amazon India**, **Flipkart**, **Myntra**, **Ajio**) across idle, empty, `not_configured`, `unavailable`, rate-limited, auth, and retryable network error states.
  - Verified in automated backend/frontend mocked test suites and live against SerpApi on a physical Samsung Galaxy A34 5G using Expo Go.
- **Deferred Shopping Scope:** Gender-aware shopping queries and filtering (planned to use future authenticated user registration/profile gender metadata) are **not implemented** in Stage 4. Current Stage 4 searches are not gender-filtered. Additional shopping providers and affiliate integrations also remain out of scope.

---

## 3. Authentication Readiness (`userId` Architecture)

Currently, VYBE runs with a single default demo user (`default-vybe-user`) via `backend/src/middleware/userContext.js` so the entire workflow can be tested immediately on a physical phone without login friction.

Every core model (`Garment`, `UserProfile`, `Outfit`, `WearHistory`, `PreferenceFeedback`) includes `userId` indexing. Adding JWT or OAuth authentication later only requires verifying the token in `userContext.js` and setting `req.userId`.

---

## 4. Backend Folder Structure (`backend/src/`)

- `config/cloudinary.js` — Cloudinary SDK configuration and startup validation.
- `middleware/` — `userContext.js`, `uploadMiddleware.js`, `errorHandler.js`.
- `models/` — `Garment.js`, `UserProfile.js`, `Outfit.js`, `WearHistory.js`, `PreferenceFeedback.js`, `StylingConversation.js`.
- `services/` — `recommendationEngine.js`, `personalizationService.js`, `assistantService.js`, `llmStylingService.js`, `visionStylingService.js`, `outfitFeedbackService.js`, `shoppingService.js`, `catalogProviderService.js`.
- `controllers/` — Request validation and response formatting per domain (including `shoppingController.js`).
- `routes/` — Express routers mounted under `/api/*` (including `shoppingRoutes.js` at `/api/shopping`).

---

## 5. Running on a Physical Phone (Expo Go)

A physical phone cannot reach `localhost` on your development PC. Use your computer's local Wi-Fi IP address:

1. Find your PC's IPv4 address (e.g., `192.168.1.x` via `ipconfig` on Windows).
2. Set `frontend/.env`:
   ```text
   EXPO_PUBLIC_API_URL=http://<YOUR_PC_LAN_IP>:3000
   ```
3. Start the backend (`backend/`):
   ```text
   npm start
   ```
   (The Express server binds to `0.0.0.0:3000` so LAN devices can connect.)
4. Optional AI Classifier (`ai-service/`):
   ```text
   python -m uvicorn main:app --host 0.0.0.0 --port 8000
   ```
5. Start Expo (`frontend/`):
   ```text
   npx expo start
   ```
   Scan the QR code with Expo Go on Android or Camera/Expo Go on iOS (same Wi-Fi network). Wardrobe, Outfit Studio, Style Check, the typed Styling Assistant, and on-demand Live Shopping all run directly in Expo Go without requiring Android Studio or a native development build.

