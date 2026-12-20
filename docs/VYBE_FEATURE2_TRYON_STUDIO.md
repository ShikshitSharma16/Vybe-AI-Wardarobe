# VYBE — Feature 2: AI Virtual Try-On Studio

**Repository:** `D:\Projects\VYBE-AI-Wardrobe`  
**Target Hardware:** Samsung Galaxy A34 5G (`Expo Go`, Expo SDK 57)

---

## 1. Feature Overview & User Workflow

**Flow:** **Outfits Studio (`Try On` CTA)** -> **Model Selection (Built-in Studio Model A/B or Consented Full-Body Photo)** -> **Outfit Review & Customization** -> **Sequential Multi-Garment AI Try-On Synthesis** -> **4-Group Completeness & SerpApi Shopping Panel**.

```mermaid
flowchart LR
  Outfits["Outfits Studio / Saved Looks"] -->|"setPendingTryOnSeed + /tryon"| Studio["Try-On Studio (tryon.tsx)"]
  Studio -->|"POST /api/tryon/evaluate"| Eval["evaluateTryOnOutfitCompleteness()"]
  Eval -->|"Tasks 21E-21F Logic"| Panel["TryOnCompletionPanel (4 Groups)"]
  Panel -->|"Missing Essentials / Optional"| SerpApi["Existing SerpApi Pipeline (/api/shopping/products)"]
  Studio -->|"POST /api/tryon/jobs (multipart)"| Job["TryOnJob (MongoDB TTL 30m)"]
  Job -->|"Sequential Multi-Garment Pass"| Fashn["FASHN AI REST API (tryon-v1.6)"]
  Fashn -->|"GET /api/tryon/jobs/:id/result-image"| Studio
```

---

## 2. AI Model & Provider Evaluation

| Candidate | Multi-Garment Support | License / Commercial Terms | Hosting & Cost | Privacy / Retention | Decision |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FASHN AI REST API (`tryon-v1.6`)** | Sequential multi-pass (`bottoms` -> `tops` -> `tops` outerwear layer); full-body, tops, bottoms, one-pieces; footwear/accessories flagged as display-only | Commercial API usage license on generated assets | Hosted REST API; pay-as-you-go **$0.075 / credit** (~1 credit/pass; failed runs unbilled); zero GPU server needed | Private by default; **no training on user uploads without opt-in**; ~3-day provider CDN purge | **Selected** |
| **IDM-VTON (Self-Hosted / Weights)** | Single-garment diffusion per pass; requires custom sequential masking for multi-garment | **CC BY-NC-SA 4.0** (**NonCommercial** + ShareAlike restriction) | Requires dedicated 16–24GB VRAM GPU server | Depends on self-hosting | Rejected due to NC/SA license + GPU hosting |
| **Google Vertex AI `virtual-try-on-001`** | Max 2 input images (1 person + 1 garment); scheduled deprecation **March 15, 2027** | Google Cloud commercial ToS | Requires GCP billing & IAM setup (~$0.06/image) | C2PA / GCP enterprise terms | Rejected due to single-garment cap & 2027 deprecation |
| **fal.ai (Generic Wrapper)** | Wraps FASHN / CatVTON | Per-model licensing | Compute/per-image billing | 7-day default CDN unless lifecycle headers passed | Prefer direct FASHN API cleanly isolated behind backend adapter |

---

## 3. Architecture, Storage, Privacy & Consent

- **Backend Model:** `backend/src/models/TryOnJob.js` with MongoDB TTL index (`expireAfterSeconds: 0`, `TRYON_JOB_TTL_MS = 30 * 60 * 1000`).
- **Ephemeral Personal Photo Lifecycle:**
  - Personal photographs are **never** uploaded to public Cloudinary URLs and **never** alter existing `Garment` records.
  - Uploaded `personImage` is validated server-side (`MIME` allowlist JPEG/PNG/WebP, `<= 5 MB`, magic bytes, minimum `256×384px` full-body dimensions) and held in ephemeral MongoDB TTL state only until async inference starts/completes, then **`personImageBase64` is immediately nulled** upon completion/failure.
  - Generated output bytes are served exclusively via authenticated, ownership-checked `GET /api/tryon/jobs/:id/result-image` with `Cache-Control: no-store, private`, and users can delete any session immediately via `DELETE /api/tryon/jobs/:id` (`Clear Session` / trash action).
- **Explicit Consent:** Requests with `modelType: 'personal'` strictly require both `photoConsentGranted === true` and `fitDisclaimerAccepted === true` (server-enforced HTTP `400 TRYON_CONSENT_REQUIRED`).

---

## 4. Backend API Contracts (`/api/tryon/*`)

- `GET /api/tryon/config` — Returns provider configuration status (`configured: boolean`, `integrationStatus`), built-in studio models, supported/unsupported categories, and privacy guarantees.
- `POST /api/tryon/evaluate` — Evaluates `garmentIds` using `evaluateTryOnOutfitCompleteness()` -> classifies:
  1. `selectedItems` (`A · IN THIS LOOK`)
  2. `availableAlternatives` (`B · AVAILABLE IN YOUR WARDROBE`)
  3. `missingEssentials` (`C · MISSING ESSENTIALS`)
  4. `optionalAdditions` (`D · OPTIONAL ADDITIONS`)
  + authoritative `purchaseStatus`, `weather`, and `tryOnCompatibility` (`supportedCount`, `unsupportedItems`).
- `POST /api/tryon/jobs` (`multipart/form-data`) — Validates consent, image dimensions/signature, garment ownership, rate limit (`6 req / 60s`), and `FASHN_API_KEY` (`503 TRYON_PROVIDER_NOT_CONFIGURED` if unset); returns `202` with `TryOnJob` DTO.
- `GET /api/tryon/jobs/:id` — Returns sanitized job status, multi-pass progress (`currentStep / totalSteps`), and protected `resultImagePath`.
- `GET /api/tryon/jobs/:id/result-image` — Streams generated image bytes to authorized owner only (`no-store, private`).
- `DELETE /api/tryon/jobs/:id` — Aborts active provider polling and immediately purges temporary session artifacts.

---

## 5. Supported vs. Unsupported Garment Categories

- **Supported (`FASHN tryon-v1.6`):**
  - `tops`: Shirt, T-shirt, Top, Blouse, Polo, Sweater, Hoodie, Sweatshirt, Jacket, Blazer, Coat, Cardigan, Overshirt, Trench (jacket/blazer/coat run after base top).
  - `bottoms`: Trousers, Jeans, Pants, Trackpants, Joggers, Shorts, Skirt, Chinos, Slacks (executed first in `bottom -> top -> outerwear` order).
  - `one-pieces`: Dress, Kurta, Kurti, Saree, Suit, Sherwani, Jumpsuit, Traditional.
- **Unsupported (Truthfully Flagged, Never Silently Fabricated):**
  - `shoes`, `sneakers`, `boots`, `watch`, `belt`, and accessories are shown honestly in `unsupportedItems` notice banners and `TryOnCompletionPanel` (`DISPLAY ONLY` badge).

---

## 6. Environment & External Credentials Required

- **Required Backend Env Var (`backend/.env`):** `FASHN_API_KEY=<your-fashn-api-key>` (optional `TRYON_TIMEOUT_MS`, default `60000`).
- **Blocked Without Key:** Live remote FASHN AI image synthesis returns `503 TRYON_PROVIDER_NOT_CONFIGURED` cleanly until `FASHN_API_KEY` is added; all completeness evaluation, wardrobe add/remove, consent gates, built-in model previews, and SerpApi shopping continue working normally.

---

## 7. Manual Verification Steps (Expo Go · Galaxy A34 5G)

1. Start backend (`cd backend && npm start`) and frontend (`cd frontend && npx expo start -c`).
2. Open **Outfits Studio** -> generate or view a saved outfit -> tap **`Try On`**.
3. Switch between **Studio Model A**, **Studio Model B**, and **My Photo** (test photo upload + consent checkboxes + delete button).
4. Add/remove garments from **B · AVAILABLE IN YOUR WARDROBE** and verify **C · MISSING ESSENTIALS** & **D · OPTIONAL ADDITIONS** update live without mixing optional items into essentials.
5. Tap **Tap to Find Products** on a missing item to verify live SerpApi results + retailer links.
6. Set `FASHN_API_KEY` in `backend/.env` and tap **Generate Try-On Preview** -> verify progress, `AI VIRTUAL TRY-ON PREVIEW` badge, regeneration, and **Clear Session** deletion.
