# VYBE AI Wardrobe Intelligence — Software Requirements Specification (SRS) Addendum: Personalized AI Styling Agent

**Document Status:** Baseline & Target Specification Addendum  
**Project Root:** `C:\Users\hp\Projects\VYBE-AI-Wardrobe`  
**Date:** November 28, 2026  
**Scope Type:** Formal Requirements Baseline & Phase 2 Personalized AI Styling Agent Addendum  

---

## A. Introduction

### A.1 Project Purpose
**VYBE AI Wardrobe Intelligence** is a mobile-first digital wardrobe and outfit styling platform designed to help users organize the clothes they own, generate occasion- and season-appropriate outfits strictly grounded in their real wardrobe, learn from ongoing wear and preference signals, identify missing wardrobe pieces honestly, and receive constructive outfit styling feedback.

This SRS Addendum establishes a single formal requirements reference consolidating VYBE's verified Phase 1 implementation and defining the requirements, guardrails, architecture boundaries, fallback behaviors, and verification criteria for the planned **Personalized AI Styling Agent**.

### A.2 Scope of VYBE
VYBE encompasses:
- A cross-platform mobile client (`frontend/`, React Native + Expo Router targeting Android, iOS, and Web preview).
- A Node.js/Express REST API (`backend/`) backed by MongoDB Atlas (Mongoose) and Cloudinary media storage.
- A Python FastAPI vision classification microservice (`ai-service/`) serving a single-garment Vision Transformer (ViT) classifier.
- Future modular adapters for grounded conversational LLM styling, hosted multimodal outfit photo inspection, and approved missing-item product lookup.

### A.3 Intended Users
- **Primary End Users:** Individuals organizing personal wardrobes and seeking daily, event-based, or season-aware outfit guidance on Android or iOS mobile devices.
- **Project Maintainers & Evaluators:** Developers, QA engineers, and academic/technical reviewers auditing system behavior, AI boundaries, and incremental roadmap delivery.

### A.4 Definitions and Terminology
- **Wardrobe-Grounded Candidate:** An outfit combination assembled exclusively from existing `Garment` records owned by the active `userId`.
- **Canonical Slot:** One of the recommendation engine's six structural outfit positions (`top`, `bottom`, `outerwear`, `shoes`, `traditional`, `accessory`).
- **Closest Available Fallback:** An honest best-effort recommendation returned when the wardrobe lacks ideal formality or slot items for a requested occasion, explicitly capped in match score and labeled with wardrobe gaps.
- **Missing Item:** A wardrobe slot not satisfactorily filled by the user's existing garments for a complete occasion look, surfaced transparently alongside optional buying guidance.
- **Bounded Personalization:** Additive/subtractive ranking adjustments (`minDelta: -15`, `maxDelta: +10`) applied on top of normalized rule-engine scores (`0–90` base) so total outfit match scores remain comparable across occasions and strictly within `0–100`.
- **Single-Turn vs. Multi-Turn Styling:** Single-turn evaluates one isolated prompt (`{ prompt, occasion }`); multi-turn preserves conversational session history and iterative refinement constraints across messages.
- **TBD:** To Be Determined — marks design parameters, vendors, numeric SLAs, retention windows, or authentication policies not yet finalized.

### A.5 Relationship to Existing Project Documentation
Prior to this addendum, VYBE contained **no standalone SRS document**. Project goals and design notes were distributed across:
1. [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) — Modular 3-tier overview, feature breakdown, `userId` readiness, backend folder layout, and phone setup instructions.
2. [`docs/VYBE_Project_Implementation_Report.pdf`](./VYBE_Project_Implementation_Report.pdf) — Point-in-time implementation guide (November 12, 2026) covering layer connectivity, REST endpoints, Mongoose models, and initial prototype services.

Where minor historical statements in those earlier documents were superseded by subsequent Phase 1 implementation work (for example, expansion from 8 to 9 supported occasions, bounded `0–100` match-score normalization, bounded personalization deltas, and verified 6-class ViT taxonomy), **this SRS Addendum reflects the verified current system baseline** without rewriting earlier project artifacts.

---

## B. Existing System Baseline

The table and summaries below distinguish **Implemented** production behavior from **Structured Prototypes / Partially Implemented** paths and **Planned** features.

| Capability Area | Verified Current Implementation Status | Notes & Boundaries |
| :--- | :--- | :--- |
| **Wardrobe Management** | **Implemented** | Full CRUD (`GET/POST/PATCH/PUT/DELETE /api/garments`), search across name/category/color/brand/style, category filtering, detail view, wear counter (`wearCount`, `lastWornAt`), and mark-as-worn logging. |
| **Clothing Image Upload & Classification** | **Implemented** | Multer validates JPEG/PNG/WebP up to 5 MB in memory and streams to Cloudinary (`vybe/garments`). `POST /api/ai/predict` calls Python FastAPI `/predict` running CPU-only `google/vit-base-patch16-224-in21k` (`89.33%` test accuracy on 1,200 Fashionpedia crops) across **6 classes** (`pants`, `shirt`, `shoes`, `shorts`, `sweater`, `top`) with `CONFIDENCE_THRESHOLD = 0.65`. `top` always triggers `manual_selection_required: true`. Does **not** classify multi-item or full-body outfits. |
| **Outfit Recommendation Engine** | **Implemented** | `recommendationEngine.js` generates deterministic candidates across **9 occasions** (`Casual`, `College`, `Office`, `Formal`, `Party`, `Wedding`, `Interview`, `Gym`, `Other`), handles multi-word color tokenization (`HARMONIOUS_COLOR_PAIRS`), blazer/coat vs. jacket layering logic, rotation fairness, dynamic titles, and missing-slot identification. |
| **Occasion & Seasonal Context** | **Implemented** | Home Today's Pick (`utils/todaysPick.ts` + `index.tsx`) and Event Assistant (`assistantService.js`) accept explicit user-selected seasonal context (`All Seasons`, `Summer`, `Winter`, `Monsoon`, `Spring`, `Autumn`) and occasion prioritization via `resolvePreferredDefaultOccasion`. No live weather API or automatic season inference is present or claimed. |
| **Match Scoring** | **Implemented** | Final scores returned to the client are bounded `0–100`. Rule-engine base scores normalize to `BASE_SCORE_MAX = 90`, while `Closest Available` fallbacks are capped at `72`. |
| **Personalization** | **Partially Implemented** | `personalizationService.js` applies bounded deltas (`-15` to `+10`: favorite color `+3`, disliked color `-6`, preferred style `+3`, preferred occasion `+2`, learned signals, recent wear penalty `-8` across last 5 `WearHistory` entries) when `personalizationEnabled` is true. **Gaps:** `PreferenceFeedback` is write-only (never queried to suppress rejected combinations), `dislikedColors` lacks Profile UI, and `UserProfile.favoriteCategories` has no consumer or UI. |
| **Save & Wear Tracking** | **Partially Implemented** | Saving curated looks (`Outfit`) and logging wears (`WearHistory`, `GET /api/history`, `GET /api/history/stats`, `POST /api/history/wear`) work end-to-end. **Gap:** `WearHistory.feedback` (`rating`, `sentiment`, `comment`) exists in the schema but is never populated by `historyController.js` or surfaced in UI. |
| **Event Assistant** | **Partially Implemented (Prototype)** | `POST /api/assistant/recommend` runs deterministic regex/keyword parsing (`parseStylingPrompt` in `assistantService.js`) with occasion disambiguation (`CLARIFICATION_OCCASIONS`) and unsupported-activity guardrails (`UNSUPPORTED_ACTIVITIES`), then delegates to the recommendation + personalization + shopping services. **Gaps:** Strictly single-turn, no conversation persistence, zero LLM integration, and `outfits.tsx` currently ignores `alternatives` returned by the API. |
| **Outfit Style Check** | **Partially Implemented (Prototype)** | `POST /api/outfits/style-check` (`outfitFeedbackService.js`) evaluates Color Coordination, Occasion Suitability, and Outfit Balance (clamped `60–96`) with a strict clothing-only evaluation rule. **Gap:** Optional photo upload (`req.file`) only sets `hasPhoto: Boolean(req.file)` in `outfitController.js`; pixel contents are **never** inspected by any vision model. |
| **Shopping Guidance** | **Partially Implemented (Prototype)** | `shoppingService.js` pairs missing slots with static `BUYING_GUIDANCE_BY_SLOT` advice and user `budgetPreference` labels (`Under ₹2,000`, `₹2,000–₹5,000`, `₹5,000+`, `Flexible budget`). `fetchApprovedCatalogProducts()` returns `integrationStatus: 'not_configured', products: []` with zero fabricated links or prices. |

---

## C. Functional Requirements

### FR-001: Wardrobe-Aware Outfit Recommendations
- **Status:** **Implemented**
- **Description:** Generate ranked outfit combinations strictly composed of existing garments in the user's wardrobe for a target occasion, optional color hint, and optional season.
- **Expected System Behavior:** Map garments into canonical slots, evaluate occasion formality, color harmony, seasonal suitability, layering compatibility, and wear rotation, and surface `Closest Available` fallbacks transparently when ideal items are missing.
- **Inputs:** Active `userId` wardrobe (`Garment[]`), `occasion`, optional `color`, optional `season`, optional `limit`.
- **Outputs:** Ranked list of outfit objects containing grounded `items[]` (with `Garment` IDs/details), normalized `score` (`0–100`), `title`, `explanation`, `missingItems[]`, and fallback/closest-available metadata when applicable.
- **Dependencies:** `Garment` collection, `recommendationEngine.js`, `outfitController.js`.
- **Acceptance Criteria:**
  1. Every recommended wardrobe garment belongs to the requesting user's MongoDB `Garment` documents; no non-owned item appears in `items[]`.
  2. Every returned score satisfies `0 <= score <= 100`, with `Closest Available` candidates capped at `<= 72`.
  3. Unsupported or incomplete occasion matches report honest missing slots rather than falsely claiming high formality compliance.

### FR-002: Learning from User Preferences and Feedback
- **Status:** **Partially Implemented**
- **Description:** Continuously refine outfit ranking from explicit user profile settings and interaction feedback (`accepted`, `rejected`, `saved`, `worn`, `rated`).
- **Expected System Behavior:** Adjust ranking scores within bounded limits using profile preferences (`favoriteColors`, `dislikedColors`, `stylePreferences`, `preferredOccasions`), accumulated `learnedSignals`, recent wear history, and structured feedback actions/ratings (`1–5` + optional reason). Must allow toggling personalization off and resetting learned signals.
- **Inputs:** `UserProfile`, `WearHistory` (recent wears), explicit feedback payloads (`action`, `rating`, `reason`, `garmentIds`, `occasion`).
- **Outputs:** Re-ranked candidates with bounded personalization delta (`-15` to `+10`), updated `UserProfile.learnedSignals`, and persisted `PreferenceFeedback` logs.
- **Dependencies:** `UserProfile`, `PreferenceFeedback`, `WearHistory`, `personalizationService.js`, `profileController.js`, `outfitController.js`.
- **Acceptance Criteria:**
  1. Positive and negative feedback updates corresponding `learnedSignals` and affects subsequent candidate ranking within `PERSONALIZATION_BOUNDS`.
  2. UI allows users to view/edit all active preference controls (including `dislikedColors`) and submit granular rating/reason feedback instead of binary-only presets.
  3. Disabling `personalizationEnabled` or calling `/api/profile/reset-learning` cleanly neutralizes learned bias.

### FR-003: Remembering Rejected Garment Combinations
- **Status:** **Planned** *(Audit precursor exists: `PreferenceFeedback` stores `garmentIds[]`, `occasion`, and `reason`, but nothing reads it during ranking)*
- **Description:** Remember specific garment combinations previously rejected by the user so identical unsatisfactory pairings are suppressed or heavily down-ranked in future suggestions.
- **Expected System Behavior:** Query persisted negative `PreferenceFeedback` (`action: 'rejected'` or low `rating`) keyed by normalized `garmentIds` set (and optionally `occasion`) during candidate scoring. Apply strong down-ranking or suppression while gracefully preserving fallback availability when a user's wardrobe is too small to build unrejected alternatives.
- **Inputs:** `userId`, candidate `garmentIds[]`, target `occasion`, historical `PreferenceFeedback[]`.
- **Outputs:** Adjusted candidate ordering that moves previously rejected exact combinations behind fresh alternatives (or annotates if forced as last-resort fallback).
- **Dependencies:** `PreferenceFeedback` indexes/queries, `personalizationService.js`, `FR-002`.
- **Acceptance Criteria:**
  1. Rejecting outfit `(G1, G2)` results in an unrejected valid alternative `(G1, G3)` ranking above `(G1, G2)` on the next identical request.
  2. In sparse wardrobes (e.g., `<= 6` items) where no unrejected candidate exists, the system degrades safely without returning empty failures when valid fallback clothing exists.

### FR-004: Multi-Turn Conversational Styling
- **Status:** **Planned**
- **Description:** Support stateful multi-turn conversations between the user and the styling agent to clarify event nuance, answer styling questions, and build toward an appropriate look over multiple messages.
- **Expected System Behavior:** Persist conversation threads (`StylingConversation`), associate prior user prompts, assistant responses, resolved constraints (`occasion`, `season`, `color`, `formality`, pinned/excluded `garmentIds`), and render an interactive conversational message timeline on mobile.
- **Inputs:** `conversationId` (optional for new thread), user natural-language `message`, `userId` context.
- **Outputs:** Updated `conversationId`, ordered message turn(s), resolved styling state, grounded recommendation card(s), and clarification prompts when intent is ambiguous.
- **Dependencies:** Future `StylingConversation` model, `assistantService.js`, `assistantController.js`, `outfits.tsx`, `vybeApi.ts`.
- **Acceptance Criteria:**
  1. Follow-up turns reuse prior conversation context without forcing the user to repeat occasion or base constraints.
  2. Reloading the assistant screen restores active/recent thread history for the current `userId`.
  3. Ambiguous multi-occasion prompts ask concise clarifying questions while retaining prior thread state.

### FR-005: Follow-Up Outfit Modifications
- **Status:** **Planned**
- **Description:** Allow users to iteratively adjust a recommended look within an active session (e.g., *"swap the shoes"*, *"make it warmer"*, *"exclude this shirt"*, *"show alternatives"*).
- **Expected System Behavior:** Translate follow-up modification requests into structured candidate filters/constraints (locked slots, excluded garment IDs, warmer layering preference, formality shift) applied against `recommendationEngine.js`, and surface backend `alternatives` directly in the UI.
- **Inputs:** Active recommended `garmentIds` / slot selections, user modification intent, thread constraints.
- **Outputs:** Revised grounded outfit maintaining unchanged locked constraints alongside updated slots and surfaced alternatives.
- **Dependencies:** `FR-001`, `FR-004`, `recommendationEngine.js`, `assistantService.js`, `outfits.tsx`.
- **Acceptance Criteria:**
  1. Submitting a slot-exclusion or swap instruction removes the targeted garment and substitutes a valid owned alternative when available.
  2. Users can inspect and switch between top recommendation and `alternatives` directly in the Outfits UI.

### FR-006: Event-Based Complete Outfit Generation
- **Status:** **Partially Implemented**
- **Description:** Assemble complete event-appropriate looks spanning tops, bottoms, blazers/outerwear, traditional wear, event-appropriate footwear (e.g., formal shoes vs. sneakers), and key accessories (e.g., tie, watch) with honest gap reporting.
- **Expected System Behavior:** Distinguish formality sub-categories cleanly across clothing, footwear, and accessories in both mobile garment taxonomy (`WARDROBE_CATEGORIES` / attribute tags) and backend slot rules so events like Weddings, Interviews, Office, Formal dinners, and Gym receive accurate complete-look assembly and specific missing-item plans.
- **Inputs:** Event description or occasion selection, user wardrobe garments with structured category/footwear/accessory granularity, optional season.
- **Outputs:** Complete grounded slot assignments plus explicit `missingItems[]` specifying exact missing categories (e.g., dress shoes, blazer, tie) and why they complete the event look.
- **Dependencies:** `frontend/src/constants/vybe.ts`, `Garment` category/tag clarity, `recommendationEngine.js`.
- **Acceptance Criteria:**
  1. Users can add/tag key event garments (including `Blazer`, footwear formality sub-types, and accessories such as `Tie`/`Watch`) via standard UI selectors without custom text workarounds.
  2. Formal/Interview/Wedding outfit checks never misclassify casual sneakers as ideal formal footwear and clearly list missing formal complements.

### FR-007: Outfit Photo Analysis and Rating
- **Status:** **Partially Implemented** *(Metadata heuristic feedback works; actual uploaded outfit image pixel inspection is **Planned**)*
- **Description:** Evaluate an optional full-outfit photo alongside selected wardrobe items (or photo-only upload) to rate color coordination, occasion suitability, outfit balance, fit/layering presentation, and actionable styling improvements.
- **Expected System Behavior:** Retain deterministic metadata scoring as baseline/fallback while adding a future hosted vision-model adapter capable of analyzing uploaded outfit photos safely. Evaluation must strictly assess clothing and styling choices—never physical body traits or personal appearance.
- **Inputs:** Multipart optional outfit image (`image`), `occasion`, optional `garmentIds[]`, optional user styling question.
- **Outputs:** Overall rating/score, breakdown by styling criterion, constructive suggestions grounded in clothing/styling attributes, and evaluation source indicator (vision-assisted vs. metadata-fallback).
- **Dependencies:** `outfitController.js`, `outfitFeedbackService.js`, future hosted vision adapter, Cloudinary or transient memory upload handling (`TBD`).
- **Acceptance Criteria:**
  1. Uploading a valid outfit photo triggers visual analysis (once Stage 5 is enabled) rather than boolean `hasPhoto` detection alone.
  2. Responses remain constructive, strictly focused on styling/garments, and never comment on personal appearance.
  3. Unreadable images or vision provider outages fall back gracefully to deterministic metadata review with explicit user notice.

### FR-008: Shopping Suggestions for Missing Items
- **Status:** **Partially Implemented** *(Static slot guidance implemented; approved external product discovery is **Planned**)*
- **Description:** Provide actionable buying suggestions—and eventually verified external catalog options—specifically targeted to missing slots identified during outfit generation.
- **Expected System Behavior:** Generate tailored attribute guidance (e.g., fabric, cut, color pairing aligned with the user's owned pieces) for every missing slot, and integrate an approved catalog/affiliate API through `fetchApprovedCatalogProducts()` only when configured. Zero fabricated URLs, prices, or merchant claims may ever be returned.
- **Inputs:** `missingItems[]`, target `occasion`, existing paired garment colors/styles, `UserProfile.budgetPreference`.
- **Outputs:** Slot-specific styling guidance and, when a verified provider is configured, real product candidates (`integrationStatus: 'configured'`); otherwise empty `products[]` with `integrationStatus: 'not_configured'`.
- **Dependencies:** `shoppingService.js`, `recommendationEngine.js`, future approved e-commerce API (`TBD`).
- **Acceptance Criteria:**
  1. When no catalog provider is configured, `products[]` remains empty and no placeholder URLs/prices are shown.
  2. Every suggested purchase maps directly to a gap identified from the user's actual wardrobe.

### FR-009: Budget-Aware Shopping Recommendations
- **Status:** **Partially Implemented** *(Budget labels & static guidance implemented; budget-filtered live product search is **Planned**)*
- **Description:** Tailor missing-item buying recommendations and future product search filters to the user's saved budget preference tier.
- **Expected System Behavior:** Apply `UserProfile.budgetPreference` (`under-2000`, `2000-5000`, `5000-plus`, `flexible`) to guidance text now and to API price-range query parameters once an approved shopping provider is enabled.
- **Inputs:** `UserProfile.budgetPreference`, missing slot descriptor.
- **Outputs:** Budget-aligned buying tips and price-bounded product results when live catalog integration exists.
- **Dependencies:** `UserProfile`, `shoppingService.js`, `FR-008`.
- **Acceptance Criteria:**
  1. Changing budget tier in Profile immediately updates budget labels/tips on missing-item recommendations.
  2. Future live catalog queries enforce the active budget bracket (`TBD` currency/merchant rules if expanded beyond INR).

### FR-010: Persistent User-Specific Styling Preferences
- **Status:** **Partially Implemented** *(Core profile persistence implemented; UI & schema utilization gaps remain)*
- **Description:** Persist explicit user styling settings—display name, style preferences, favorite colors, disliked colors, preferred occasions, budget tier, preferred default season (`TBD`), and personalization toggle—scoped per `userId`.
- **Expected System Behavior:** Expose all active backend preference fields cleanly in `profile.tsx`, validate updates in `profileController.js`, and feed saved preferences consistently into Home Today's Pick, Outfits Studio, and Conversational Assistant requests.
- **Inputs:** Profile update payload via `PUT/PATCH /api/profile`.
- **Outputs:** Persisted `UserProfile` document and summary counts/states returned to mobile client.
- **Dependencies:** `UserProfile.js`, `profileController.js`, `profile.tsx`, `vybeApi.ts`.
- **Acceptance Criteria:**
  1. All user-configurable preference fields stored and scored by backend services (including `dislikedColors`) are editable in `profile.tsx` and survive app reloads.
  2. Unused legacy profile fields (e.g., `favoriteCategories`) are either wired meaningfully into scoring + UI or explicitly deprecated in specification cleanup.

---

## D. Non-Functional Requirements

| Category | Requirement Specification |
| :--- | :--- |
| **Performance & Response Time** | Deterministic wardrobe listing, recommendations, and rule-based assistant requests should execute promptly over local LAN/API calls without blocking mobile navigation. Specific numerical p95/p99 latency targets for multi-turn LLM orchestration and vision calls are **TBD**. Existing client HTTP timeouts (`15s` default, `20s` AI prediction, `25s` style check, `30s` image upload) provide baseline safety bounds. |
| **Reliability & Deterministic Fallback** | Core wardrobe access, outfit generation, and profile management must never fail solely because an external LLM, VLM, Python ViT classifier, or shopping catalog API is unreachable or slow. Deterministic fallbacks in `recommendationEngine.js`, `assistantService.js`, and `outfitFeedbackService.js` must remain operational offline from external AI APIs. |
| **Privacy & Image Handling** | Garment images are validated in memory (JPEG/PNG/WebP, max 5 MB) and stored on Cloudinary (`vybe/garments`). Style-check photos must evaluate **only** clothing and styling choices—never personal body or facial traits. Retention periods, temporary vs. persistent storage of full-outfit style-check photos, and user opt-in consent before sending images to any third-party hosted VLM are **TBD**. |
| **Security & User Data Isolation** | All domain documents (`Garment`, `UserProfile`, `Outfit`, `WearHistory`, `PreferenceFeedback`, and future `StylingConversation`) must isolate records by `userId`. Current prototype relies on `userContext.js` (`x-user-id` / `default-vybe-user`). Production JWT/OAuth provider selection, secret rotation, rate-limiting, and transport TLS enforcement are **TBD**. |
| **Mobile Compatibility (Android & iOS)** | All styling, chat, feedback, image picker, and recommendation screens must render cleanly and submit forms/multipart uploads reliably on both physical Android and physical iOS devices running Expo (React Native / Expo Go), alongside Expo Web preview. |
| **API Failure Handling** | Non-2xx server responses, malformed multipart payloads, network disconnects, and upstream AI timeouts must return structured JSON errors without crashing Express or leaving unrecoverable spinners in Expo screens. |
| **Maintainability & Modularity** | External LLM, vision, and commerce integrations must sit behind dedicated backend adapter services so model/provider swaps do not alter mobile REST contracts or core deterministic domain rules. |
| **AI Response Validation** | Every structured response produced by a future LLM/VLM adapter must undergo strict server-side schema validation and `Garment._id` ownership verification against MongoDB before reaching the mobile client. Unverified or malformed outputs must be discarded in favor of deterministic fallback responses. |
| **Resource & Hardware Constraints** | Verified baseline development hardware runs on CPU-only compute (`Intel Core i5-1135G7 @ 2.40 GHz`, ~`8.22 GB` total system RAM, `torch 2.15.0+cpu`, `cuda: False`) alongside Node.js, Expo Metro, and CPU ViT-Base (~`343 MB`). Local self-hosting of multi-billion-parameter LLMs or VLMs is out of scope for this hardware target; generative reasoning/vision workloads require hosted external inference APIs (**provider TBD**). |

---

## E. AI Architecture Requirements

The future Personalized AI Styling Agent uses a **hybrid grounded architecture** where deterministic domain logic preserves truthfulness and an optional hosted AI layer enriches language understanding, synthesis, and vision inspection.

```text
Mobile App (Expo)
   │  REST JSON / Multipart
   ▼
Express Controllers (backend/src/controllers/)
   ├──► assistantService.js ──► [Future] Hosted LLM Adapter (Intent + Grounded Explanation)
   │         │                           ▲  (Strictly receives verified candidates/IDs only)
   │         ▼                           │
   │    recommendationEngine.js ◄──► personalizationService.js ◄──► MongoDB (Garment, UserProfile,
   │    (Deterministic Grounded Candidates)    (Bounded Ranking &           WearHistory, PreferenceFeedback,
   │                                            Rejection Memory)          [Future] StylingConversation)
   ├──► outfitFeedbackService.js ──► [Future] Hosted VLM Adapter (Outfit Photo Critique)
   └──► aiController.js ───────────► FastAPI Python Service (CPU ViT 6-class Garment Tagger)
```

### Component Responsibilities
1. **Deterministic Recommendation Engine (`recommendationEngine.js`):**
   - Authoritative generator of all candidate outfits.
   - Guarantees 100% wardrobe grounding (only existing `Garment._id` entries in the user's wardrobe), normalized `0–100` scoring, honest `Closest Available` caps (`72`), color harmony math, layering safety, and explicit `missingItems[]`.
   - **Hard Invariant:** No LLM may invent garments, substitute non-owned SKUs into `items[]`, or bypass grounded candidate validation.
2. **Personalization Service (`personalizationService.js`):**
   - Applies bounded explicit + learned deltas (`-15` to `+10`), repeat-wear penalties, and (in Stage 2+) rejected-combination memory from `PreferenceFeedback`.
3. **Conversational Assistant (`assistantService.js`):**
   - Orchestrates single-turn and future multi-turn session state (`StylingConversation`), merges user modification constraints (locked garments, excluded garments, warmer layering, occasion/season overrides), invokes candidate generation + personalization, and synthesizes natural replies.
4. **Future Hosted LLM Adapter (`llmStylingService.js`, Planned — provider TBD):**
   - Converts complex natural-language styling messages into constrained structured filter/constraint JSON.
   - Generates tailored conversational explanations and dressing rationale **solely from** verified `recommendationEngine` candidates, `UserProfile`, `WearHistory`, and `shoppingService` outputs.
   - Always subject to JSON schema validation, `Garment._id` verification, timeout limits (`TBD`), and instant fallback to deterministic text templates.
5. **Future Hosted Vision Model Adapter (Planned — provider TBD):**
   - Inspects uploaded full-outfit photos passed via `POST /api/outfits/style-check` to evaluate silhouette balance, visible color harmony, occasion appropriateness, and layering while honoring the clothing-only constructive critique constraint.
6. **Existing Clothing Classification Service (`ai-service/main.py`):**
   - Remains focused on fast single-garment category suggestion during wardrobe onboarding (`Add Garment`) using the local 6-class ViT model (`0.65` confidence threshold + manual `top` verification). It is **not** responsible for full-outfit compatibility or conversational styling.

---

## F. Data and Privacy Requirements

*Note: No MongoDB schema edits are permitted or performed in this documentation task. Target schema extensions below describe planned data contracts for future implementation stages.*

| Data Concept | Current Schema Status | Stored Attributes & Role in Personalization / Styling | Privacy & Handling Notes |
| :--- | :--- | :--- | :--- |
| **`UserProfile`** | Exists (`UserProfile.js`) | Explicit preferences (`name`, `stylePreferences[]`, `favoriteColors[]`, `dislikedColors[]`, `favoriteCategories[]`, `preferredOccasions[]`, `budgetPreference`, `personalizationEnabled`) + `learnedSignals` Maps (`acceptedColors`, `rejectedColors`, `acceptedStyles`, `rejectedStyles`, `acceptedOccasions`). Future candidate field: explicit `preferredSeason` (`TBD`). Drives personalized default occasion selection and bounded ranking deltas. | Scoped by `userId`; users may reset `learnedSignals` at any time via `/api/profile/reset-learning`. |
| **`Garment`** | Exists (`Garment.js`) | `userId`, `name`, `category`, `color`, `brand`, `style`, `season`, `notes`, Cloudinary `imageUrl`, `wearCount`, `lastWornAt`. Ground-truth inventory for all outfit combinations and rotation scoring. Future taxonomy refinement may add structured footwear/accessory sub-type tags or `Blazer` category options (`TBD`). | Stores secure Cloudinary URLs only; raw binary uploads are never persisted in MongoDB or local server disk. |
| **`Outfit`** | Exists (`Outfit.js`) | `userId`, `title`, `occasion`, `items[]` (`{ slot, garment }`), `garmentIds[]`, `missingItems[]`, `explanation`, `score`, `source` (`rule-engine`, `personalized-engine`, `assistant`, `manual`), `wearCount`, `lastWornAt`. Preserves user-saved curated looks and wear counters. | Scoped by `userId`. |
| **`WearHistory`** | Exists (`WearHistory.js`) | `userId`, `outfitId`, `outfitTitle`, `occasion`, `garments[]`, `wornAt`, `notes`, `feedback` (`rating`, `sentiment`, `comment`). Feeds repeat-wear avoidance (`last 5` wears) and wardrobe analytics. Future stage should populate `feedback` from UI. | Scoped by `userId`. |
| **`PreferenceFeedback`** | Exists (`PreferenceFeedback.js`) | `userId`, `outfitId`, `garmentIds[]`, `occasion`, `action` (`accepted`, `rejected`, `saved`, `worn`, `rated`), `rating` (`1–5`), `reason`, `contextColors[]`, `contextStyles[]`. Currently write-only audit log; Stage 2 connects `garmentIds[]` + `reason` back into candidate scoring for combo-rejection memory. | Scoped by `userId`. |
| **`StylingConversation`** | **Planned** (Not yet created) | Future `userId`-scoped collection storing thread metadata, ordered user/assistant turns (`role`, `text`, timestamp), active styling state (`occasion`, `season`, `pinnedGarmentIds[]`, `excludedGarmentIds[]`, styling constraints), and references (`outfitSnapshot` / verified `garmentIds[]`) to enable continuous multi-turn refinement. | Must enforce retention/deletion policies (`TBD`) and exclude raw image buffers. |

---

## G. Error Handling and Fallbacks

| Failure / Edge Scenario | Expected System Behavior |
| :--- | :--- |
| **No suitable wardrobe combination exists** | Return best `Closest Available` combination if wearable items exist (score capped at `<= 72`), transparently state formality/style mismatch, and populate `missingItems[]`. If the wardrobe cannot form any combination (e.g., 0 tops and 0 traditional pieces), return an explicit, helpful empty-state message prompting the user to add baseline items. |
| **User has insufficient wardrobe items (cold-start / sparse wardrobe)** | Do not throw 500 errors or hang UI. Assemble partial/fallback slot matches where possible, clearly distinguish owned pieces (`Available in Your Wardrobe`) from gaps (`Suggested Missing Items`), and avoid over-penalizing sparse items into zero results. |
| **User rejects a recommendation** | Immediately record `PreferenceFeedback` (`action: 'rejected'`, optional `rating` & `reason`), update `UserProfile.learnedSignals`, remember the rejected `garmentIds` combo (Stage 2+), and present non-rejected alternatives when available—while falling back safely with an honest notice if no unrejected combo exists. |
| **Hosted LLM provider is unavailable (timeout, network, quota, unconfigured)** | Catch adapter failures inside `assistantService.js`, log diagnostics safely without leaking credentials, and seamlessly fall back to deterministic `parseStylingPrompt()` + template response formatting so outfit recommendations still succeed. |
| **AI output is invalid (malformed JSON, unknown/hallucinated `Garment._id`, policy violation)** | Reject unvalidated AI payload at the backend validator boundary, discard ungrounded IDs, and return the deterministic grounded output from `recommendationEngine.js` with safe explanatory copy. Never forward unverified IDs or offensive appearance commentary to the mobile app. |
| **Outfit image cannot be analyzed (corrupt upload, unsupported format, VLM error)** | Upload middleware rejects invalid MIME types or files `> 5 MB` with clear HTTP 4xx errors. During `style-check`, if a hosted vision model fails or no photo is supplied, fall back cleanly to deterministic metadata evaluation over selected items and inform the user that visual pixel analysis could not run. |
| **Shopping catalog provider is unavailable or unconfigured** | Keep `fetchApprovedCatalogProducts()` returning `integrationStatus: 'not_configured'` (or `'unavailable'` on transient catalog failure), supply `products: []`, retain static `BUYING_GUIDANCE_BY_SLOT` + budget tips, and **never** synthesize mock store links or prices. |

---

## H. Acceptance and Verification Strategy

Verification explicitly separates **automated checks** from **manual physical device testing** on Android and iOS.

### H.1 Automated Verification
1. **Backend Unit Tests (`backend/`):**
   - Test `recommendationEngine.js` across all 9 occasions, `0–100` normalization, `Closest Available` `<= 72` cap, multi-word color harmony, jacket/blazer layering, and explicit seasonal filtering.
   - Test `personalizationService.js` delta clamping (`-15` to `+10`), rejected-combo memory (Stage 2+), `WearHistory` repeat penalty, and reset behavior.
   - Test `assistantService.js` deterministic parsing, disambiguation, multi-turn constraint propagation (Stage 3+), and LLM outage/invalid-JSON fallback (Stage 4).
   - Test `outfitFeedbackService.js` metadata scoring and `shoppingService.js` no-fabrication invariants.
2. **API Integration Tests (`backend/`):**
   - Exercise Express routes (`/api/garments`, `/api/outfits/*`, `/api/assistant/*`, `/api/history/*`, `/api/profile/*`) against a test/isolated MongoDB instance (`TBD` dedicated test DB setup), verifying `userId` isolation, HTTP status codes, and malformed payload handling.
   - Verify schema validation rejects hallucinated `garmentIds` from mocked LLM adapter responses.
3. **AI Service Verification (`ai-service/`):**
   - Run FastAPI endpoint tests validating JPEG/PNG/WebP memory checks, `> 5 MB` rejection, `0.65` confidence thresholding, and `manual_selection_required: true` for `top` predictions.
4. **Frontend Type & Static Checks (`frontend/`):**
   - Enforce `npx tsc --noEmit` and `npx expo lint` with zero errors before considering any UI task complete.
   - Add component/utility unit tests (e.g., `todaysPick.ts`, `OutfitRecommendationCard.tsx` states, `TBD` test runner setup) covering feedback actions, alternatives rendering, and multi-turn chat state.

### H.2 Manual Physical Device Verification
1. **Physical Android Device Testing (Expo Go / Dev Build over LAN):**
   - Verify camera and gallery garment upload -> ViT suggestion -> Cloudinary persistence -> `Garment` save.
   - Verify Today's Pick seasonal selector + occasion weighting, Outfits Studio tabs, Profile preference edits (including `dislikedColors`), feedback submission, conversational assistant replies, and style-check modal photo upload.
   - Verify graceful error banners when AI service or LAN backend is intentionally unreachable.
2. **Physical iOS Device Testing (Expo Go / Dev Build):**
   - Repeat core flows (camera/photo library permissions, multipart `FormData` upload via `expo-file-system`, keyboard avoidance in multi-turn chat UI, SF Symbols rendering, and layout safety on notched iOS screens).

---

## I. Implementation Phases

Following the dependency-aware architecture findings from Task 7A, delivery is structured into five incremental, independently verifiable stages:

### Stage 1: Formal Baseline & Close Existing Feedback/Profile Loops *(Documentation + Non-LLM Stabilization)*
- **Objectives:** Establish this formal SRS Addendum (`docs/VYBE_SRS_Addendum.md`) and repair disconnected Phase 1 data/UI loops before adding conversational complexity.
- **Dependencies:** Completed Tasks 6A–7A.
- **Expected Deliverables:**
  - `docs/VYBE_SRS_Addendum.md` (delivered in Task 7B).
  - Profile UI support for `dislikedColors` and explicit preferred default season (`TBD` decision on `favoriteCategories` deprecation vs. wiring).
  - Granular rating (`1–5`) and structured rejection reasons in outfit feedback UI + wired `WearHistory.feedback` capture.
  - Expanded frontend garment taxonomy support (`Blazer`, footwear formality sub-type, key event accessories like `Tie`/`Watch`) aligned with `recommendationEngine.js`.
- **Completion Criteria:** All existing automated backend/frontend checks pass, newly wired profile/feedback fields persist and affect scoring cleanly, and physical mobile verification confirms zero regression in Phase 1 flows.

### Stage 2: Rejected-Combination Memory & Alternatives Surfacing
- **Objectives:** Make `Not for me` rejections actionable at the exact outfit-combination level and unlock already-computed backend `alternatives` in the UI.
- **Dependencies:** Stage 1.
- **Expected Deliverables:**
  - `PreferenceFeedback` query integration in `personalizationService.js` penalizing rejected `garmentIds` pairs/tuples with sparse-wardrobe safety guards.
  - UI rendering and selection support for `assistantResult.alternatives` (and/or multi-candidate comparison) in `outfits.tsx`.
- **Completion Criteria:** Unit/integration tests prove rejected exact outfits drop below unrejected alternatives without causing empty dead-ends on small wardrobes; mobile verification confirms alternatives display and switching works.

### Stage 3: Persistent Multi-Turn Deterministic Conversations
- **Objectives:** Upgrade the Event Assistant from stateless single-turn Q&A to stateful multi-turn refinement powered deterministically first.
- **Dependencies:** Stage 2.
- **Expected Deliverables:**
  - `StylingConversation` MongoDB model + endpoints (`POST/GET/DELETE` threads scoped by `userId`).
  - Deterministic follow-up constraint resolver in `assistantService.js` supporting slot swaps, garment pins/exclusions, season/layering adjustments, and formality tweaks.
  - Interactive conversational thread UI in `outfits.tsx` embedding `OutfitRecommendationCard` inline.
- **Completion Criteria:** Automated tests confirm multi-turn context retention and constraint swaps; physical Android/iOS tests confirm readable chat scrolling, keyboard handling, and thread reload persistence.

### Stage 4: Grounded Hosted LLM Styling Adapter
- **Objectives:** Add natural-language reasoning, nuanced compound intent parsing, and rich wardrobe-grounded explanations via an external LLM adapter (`provider TBD`) without sacrificing grounding or deterministic fallback.
- **Dependencies:** Stage 3 + provider selection & API key configuration (`TBD`).
- **Expected Deliverables:**
  - Modular `llmStylingService.js` adapter with prompt construction strictly scoped to verified `Garment[]`, `UserProfile`, and `recommendationEngine` outputs.
  - Strict JSON schema & `Garment._id` grounding validator + latency timeout + automatic deterministic fallback.
- **Completion Criteria:** Mocked failure/hallucination tests prove invalid or ungrounded LLM responses never reach clients; live integration tests (when API credentials exist) confirm grounded conversational responses on physical mobile devices.

### Stage 5: Visual Outfit Photo Analysis & E-Commerce Catalog Integration
- **Objectives:** Replace the boolean `hasPhoto` placeholder in `style-check` with real hosted multimodal outfit vision critique and wire `shoppingService.js` to an approved product catalog API (`provider TBD`).
- **Dependencies:** Stage 1 (privacy/consent policy `TBD`), hosted VLM selection (`TBD`), and approved commerce API agreement (`TBD`).
- **Expected Deliverables:**
  - Vision-enabled `outfitFeedbackService.js` enforcing clothing-only constructive review + metadata-only fallback.
  - Configured `fetchApprovedCatalogProducts()` adapter filtering real missing-slot products by budget tier (`Under ₹2,000`, `₹2,000–₹5,000`, `₹5,000+`, `Flexible budget`).
- **Completion Criteria:** Image-error/provider-down fallbacks pass automated tests; non-configured environments still return zero fabricated links; physical Android/iOS photo upload & critique verified end-to-end.

