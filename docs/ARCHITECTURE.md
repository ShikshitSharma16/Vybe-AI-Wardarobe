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
- **AI Category Suggestion:** `POST /api/ai/predict` proxies uploaded garment photos to the Python FastAPI service (`wargoninnovation/wargon-clothing-classifier`) with a `0.65` confidence threshold and safe manual fallback.
- **Rule-Based + Personalized Outfit Generation:** Combines tops, bottoms, outerwear/layers, shoes, traditional wear, and accessories across 8 occasions (`Casual`, `College`, `Office`, `Formal`, `Party`, `Wedding`, `Interview`, `Other`), scoring color harmony, formality, and wear rotation.
- **Complete Look Planning:** Separates **Available in Your Wardrobe** from **Suggested Missing Items**, explaining *why* each missing piece completes the look.
- **Outfit Saving & Wear Tracking:** Save outfits, mark garments or outfits as worn, log date-stamped entries in `WearHistory`, and compute wardrobe insights (total wears, never-worn items, most/least worn).
- **User Profile & Adaptive Learning:** Stores style preferences, favorite colors, preferred occasions, budget tier (`Under ₹2,000`, `₹2,000–₹5,000`, `₹5,000+`, `Flexible`), and updates `learnedSignals` from accepted/rejected/saved/worn feedback.

### Structured Prototype Features (Extensible Interfaces)
- **Event & Styling Assistant (`POST /api/assistant/recommend`):** Parses natural-language requests (e.g., *"I have a formal event tomorrow"*) into occasion, color, and time hints, then delegates to the recommendation and personalization engines. Ready to be swapped for an LLM agent without changing the mobile API contract.
- **Constructive Outfit Style Check (`POST /api/outfits/style-check`):** Evaluates garment color harmony, occasion suitability, and outfit balance (with optional outfit photo upload). Evaluates **only** outfit and styling choices—never personal appearance.
- **Budget-Aware Shopping Guidance (`shoppingService.js`):** Provides buying tips tailored to the missing slot and user's budget tier. Contains an adapter (`fetchApprovedCatalogProducts`) that returns no fabricated links or prices until an approved shopping/affiliate API is connected.

---

## 3. Authentication Readiness (`userId` Architecture)

Currently, VYBE runs with a single default demo user (`default-vybe-user`) via `backend/src/middleware/userContext.js` so the entire workflow can be tested immediately on a physical phone without login friction.

Every core model (`Garment`, `UserProfile`, `Outfit`, `WearHistory`, `PreferenceFeedback`) includes `userId` indexing. Adding JWT or OAuth authentication later only requires verifying the token in `userContext.js` and setting `req.userId`.

---

## 4. Backend Folder Structure (`backend/src/`)

- `config/cloudinary.js` — Cloudinary SDK configuration and startup validation.
- `middleware/` — `userContext.js`, `uploadMiddleware.js`, `errorHandler.js`.
- `models/` — `Garment.js`, `UserProfile.js`, `Outfit.js`, `WearHistory.js`, `PreferenceFeedback.js`.
- `services/` — `recommendationEngine.js`, `personalizationService.js`, `assistantService.js`, `outfitFeedbackService.js`, `shoppingService.js`.
- `controllers/` — Request validation and response formatting per domain.
- `routes/` — Express routers mounted under `/api/*`.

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
   Scan the QR code with Expo Go on Android or Camera/Expo Go on iOS (same Wi-Fi network).

