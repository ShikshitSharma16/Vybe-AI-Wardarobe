# VYBE AI Wardrobe Intelligence — Software Requirements Specification (SRS) Addendum: Personalized AI Styling Agent

**Document Status:** Aligned System Baseline, Verification Index & Pre-Viva Reference  
**Project Root:** `C:\Users\hp\Projects\VYBE-AI-Wardrobe`  
**Date:** December 8, 2026 *(Updated from November 30, 2026 baseline — Task 16 alignment)*
**Scope Type:** Formal Requirements Baseline, UI & Shopping Restoration Alignment, Academic Verification Reconciliation & Pre-Viva Summary  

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
- Modular backend adapters for grounded conversational LLM styling (`llmStylingService.js`), hosted multimodal outfit photo inspection (`visionStylingService.js`), and on-demand missing-item product lookup (`catalogProviderService.js` + `shoppingService.js`).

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

### Evidence & Verification Taxonomy
Throughout Sections B, C, and H, claims are explicitly qualified by evidence type and **never** combined into a single score:
- **`VERIFIED IMPLEMENTATION`**: Confirmed directly in inspected current source code.
- **`AUTOMATED TEST VERIFIED`**: Verified by offline automated unit/API tests (`backend/tests/*.test.js` `117/117`, `ai-service/tests/*.py` `10/10`, `frontend/tests/*.test.mjs` `15/15`, `tsc --noEmit`, `EXPO_NO_TELEMETRY=1 npm run lint` / `eslint src`).
- **`MANUAL DEVICE VERIFIED`**: Manually checked on physical mobile hardware (Samsung Galaxy A34 5G via Expo Go) as documented in Section H.4.
- **`SYNTHETIC EVALUATION`**: Deterministic offline simulation (`recommendationBenchmark.js`, `SYNTHETIC_DRY_RUN_01`); never cited as real participant feedback.
- **`HISTORICAL CLASSIFIER RESULTS`**: Recorded pre-archive classifier metrics (`89.33%` accuracy, `0.8927` macro-F1, `0.4909` loss) with missing training/dataset manifests; not independently reproduced.
- **`EMPIRICAL EVALUATION PENDING`**: Unexecuted empirical evaluation requiring cleared external held-out datasets (`evaluate.py`) or post-approval human pilot testing (`A12`, `B11`).
- **`BLOCKED / DEFERRED`**: Blocked on supervisor/infra clearance (`Gates 1–7`, pilot recruitment) or deferred from current scope (multi-user JWT/OAuth, automated Cloudinary `destroy()`, gender-aware shopping). *(Note: Voice Tap-to-Talk & voice-only TTS are implemented, backend live-tested, and `8/8` physical phone demo steps are user-confirmed on Samsung Galaxy A34 5G via Expo Go.)*

| Capability Area | Verified Current Implementation Status | Notes & Boundaries |
| :--- | :--- | :--- |
| **Wardrobe Management** | **Implemented** `[VERIFIED IMPLEMENTATION]` | Full CRUD (`GET/POST/PATCH/PUT/DELETE /api/garments`), search across name/category/color/brand/style, 20-category filtering, detail view, wear counter (`wearCount`, `lastWornAt`), and mark-as-worn logging. Note: `DELETE /api/garments/:id` deletes only the MongoDB `Garment` doc (see Section D for Cloudinary manual-deletion limitation). |
| **Clothing Image Upload & Classification** | **Implemented** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]` | Multer validates JPEG/PNG/WebP up to 5 MB in memory and streams to Cloudinary (`vybe/garments`). `POST /api/ai/predict` calls Python FastAPI `/predict` running local offline CPU-only `ViTForImageClassification` (`google/vit-base-patch16-224-in21k`, `224 × 224` RGB, `local_files_only=True`) across **6 classes** (`pants -> trousers`, `shirt`, `shoes`, `shorts`, `sweater`, `top -> t-shirt`) with `CONFIDENCE_THRESHOLD = 0.65` and forced `manual_selection_required: true` for `top` or `< 0.65`. Single-garment cropped classification only (not instance segmentation; `add.tsx` hides numeric `%`/label below `0.65`). **Historical pre-archive test output** records `89.33%` accuracy (`0.8927` macro-F1, `0.4909` loss) on 1,200 crops (`HISTORICAL CLASSIFIER RESULTS` — un-reproduced provenance `GAP-01..05`). External **Task 14** controlled evaluation ([`evaluate.py`](../ai-service/evaluate.py)) on `2,892` non-machine-labelled CC0 images recorded `87.14%` accuracy, `0.8259` macro-F1, and `0.3298` ECE (`180` human-calibrated sweater candidates; `758` unreviewed machine-screened items retained strictly offline and excluded from ground truth); `10/10` AI-service API & evaluation tests pass. |
| **Outfit Recommendation Engine** | **Implemented** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]` | `recommendationEngine.js` generates deterministic candidates across **9 occasions** (`Casual`, `College`, `Office`, `Formal`, `Party`, `Wedding`, `Interview`, `Gym`, `Other`), handles multi-word color tokenization (`HARMONIOUS_COLOR_PAIRS`), blazer/coat vs. jacket layering logic, rotation fairness, dynamic titles, and essential missing-slot detection across all supported occasions including `Casual`, `College`, and `Other` (`recommendation.test.js`, `completeEventLooks.test.js`). |
| **Occasion & Seasonal Context** | **Implemented** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]` | Home Today's Pick (`utils/todaysPick.ts` + `index.tsx`) and Event Assistant (`assistantService.js`) accept explicit user-selected seasonal context (`All-Season`, `Summer`, `Winter`, `Monsoon`, `Spring-Autumn`) and occasion prioritization via `resolvePreferredDefaultOccasion` (`todaysPick.test.js`). No live weather API or automatic season inference is present or claimed. |
| **Match Scoring** | **Implemented** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]` | Final scores returned to the client are bounded `0–100`. Rule-engine base scores normalize to `BASE_SCORE_MAX = 90`, while `Closest Available` fallbacks are capped at `72` (`scoring.test.js`). |
| **Personalization** | **Implemented (Bounded Signals + Rejection Memory)** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED · SYNTHETIC EVALUATION]` | `personalizationService.js` applies bounded deltas (`-15` to `+10`: favorite color `+3`, disliked color `-6`, preferred style `+3`, preferred occasion `+2`, learned signals, recent wear penalty `-8` across last 5 `WearHistory` entries) plus `PreferenceFeedback` rejected-combination suppression when `personalizationEnabled` is true (`rejectionMemory.test.js`, `benchmark.test.js`). `dislikedColors`, `preferredSeason`, and INR budgets are editable in `profile.tsx`. `UserProfile.favoriteCategories` is an unused deprecated legacy schema field (`FR-010`). |
| **Save & Wear Tracking** | **Implemented** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]` | Saving curated looks (`Outfit`) and logging wears (`WearHistory`, `GET /api/history`, `GET /api/history/stats`, `POST /api/history/wear` with optional `rating` and `reasons`) work end-to-end. Saved Looks store compact `missingItems[]` (`slot`, `label`, `reason`, `priority`) in MongoDB without live prices, **restore** budget-aware guidance (`budgetLabel`, `buyingTip`, retailer `searchLinks` with `catalogFetcher: null`) on `GET /api/outfits` reload (`shopping.test.js`), and assign per-record `saved-${_id}` keys (`shoppingUi.test.mjs`). |
| **Event Assistant** | **Implemented (Multi-Turn + Grounded LLM Adapter + Voice Tap-to-Talk & TTS)** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]` | `POST /api/assistant/conversations`, `POST /api/assistant/conversations/:id/messages`, `GET/DELETE /api/assistant/conversations`, `POST /api/assistant/recommend`, and `POST /api/assistant/transcribe` support persistent multi-turn conversations, follow-up refinement constraints, rejected-combination memory, actionable unowned requested missing-item synthesis, alternative cards with independent `ShoppingMissingItemRow` controls, and Tap-to-Talk voice recording (`expo-audio` `450ms–45s`, `<= 4 MB`) + Gemini transcription (`audioTranscriptionService.js`, default `gemini-3.5-flash-lite`) + voice-only `expo-speech` TTS (`conversation.test.js`, `assistant.test.js`, `llmAssistant.test.js`, `audioTranscription.test.js`, `voiceAssistant.test.mjs`). Integrates OpenAI (`llmStylingService.js`, deterministic fallback when `OPENAI_API_KEY` is unset locally); backend `/api/assistant/transcribe` passed Task 16 live smoke testing (`200 OK`), and all 8 physical Samsung Galaxy A34 5G Expo Go demonstration checks (including Tap-to-Talk & TTS) are user-confirmed as passed (`8/8`; based on user confirmation, no automated device logs captured). |
| **Outfit Style Check** | **Implemented (Visual + Deterministic Fallback)** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]` | `POST /api/outfits/style-check` supports linked wardrobe outfits and standalone clothing photos (`garmentIds: []`). Validates JPEG/PNG/WebP (`<= 5 MB`) transiently in server RAM; uses Google Gemini (`visionStylingService.js`, code default `gemini-2.5-flash`; configured in `backend/.env` as `GEMINI_VISION_MODEL=gemini-3.5-flash-lite` after `gemini-2.5-flash` returned HTTP `404` during Task 16 live testing) strictly when both unchecked session confirmations (`photoConsentGranted` & `nonPersonalImageConfirmed`) are granted, otherwise falling back deterministically (`styleCheck.test.js`, plus Task 16 live backend `vision-review` smoke check). Excluded from core `A12`/`B11` pilot tasks. |
| **Shopping Guidance & Live Catalog** | **Implemented (On-Demand SerpApi + Fallback Links)** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED · MANUAL DEVICE VERIFIED]` | Explicit **Find Products** CTA in `ShoppingMissingItemRow.tsx` (across Generate Outfits, AI Stylist primary & alternative cards, and Saved Looks) calls `POST /api/shopping/products` to query SerpApi Google Shopping (`gl=in`). Enforces server-authoritative INR precedence (`categoryBudgetsInr > overallBudgetInr > budgetPreference`), INR validation, relevance checks, merchant vs. listing links, `6h`/`200`-entry RAM cache, `15/min/user` rate limit, and retailer fallback links (`shopping.test.js`, `shoppingProvider.test.js`, `shoppingUi.test.mjs`). Never auto-triggers on generate/assistant/Saved-Look loads; gender-aware filtering remains `BLOCKED / DEFERRED`. |

---

## C. Functional Requirements

### FR-001: Wardrobe-Aware Outfit Recommendations
- **Status:** **Implemented** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED · EMPIRICAL EVALUATION PENDING]`
- **Description:** Generate ranked outfit combinations strictly composed of existing garments in the user's wardrobe for a target occasion, optional color hint, and optional season.
- **Expected System Behavior:** Map garments into canonical slots, evaluate occasion formality, color harmony, seasonal suitability, layering compatibility, and wear rotation, identify genuine missing essential items across all 9 occasions (including `Casual`, `College`, and `Other`), and surface `Closest Available` fallbacks transparently when ideal items are missing.
- **Inputs:** Active `userId` wardrobe (`Garment[]`), `occasion`, optional `color`, optional `season`, optional `limit`.
- **Outputs:** Ranked list of outfit objects containing grounded `items[]` (with `Garment` IDs/details), normalized `score` (`0–100`), `title`, `explanation`, `missingItems[]`, and fallback/closest-available metadata when applicable.
- **Dependencies:** `Garment` collection, `recommendationEngine.js`, `outfitController.js`.
- **Verification & Remaining Limitations:** Verified in [`recommendation.test.js`](../backend/tests/recommendation.test.js) and [`completeEventLooks.test.js`](../backend/tests/completeEventLooks.test.js). Real-user occasion suitability and compatibility ratings remain **`EMPIRICAL EVALUATION PENDING`** under planned Pilot Study `B11` ([`VYBE_Pilot_Study_Protocol.md`](./VYBE_Pilot_Study_Protocol.md)).
- **Acceptance Criteria:**
  1. Every recommended wardrobe garment belongs to the requesting user's MongoDB `Garment` documents; no non-owned item appears in `items[]`.
  2. Every returned score satisfies `0 <= score <= 100`, with `Closest Available` candidates capped at `<= 72`.
  3. Unsupported or incomplete occasion matches report honest missing slots rather than falsely claiming high formality compliance.

### FR-002: Learning from User Preferences and Feedback
- **Status:** **Implemented** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED · SYNTHETIC EVALUATION]` *(Updated from earlier baseline `Partially Implemented` label)*
- **Description:** Continuously refine outfit ranking from explicit user profile settings and interaction feedback (`accepted`, `rejected`, `saved`, `worn`, `rated`).
- **Expected System Behavior:** Adjust ranking scores within bounded limits (`-15` to `+10`) using profile preferences (`favoriteColors`, `dislikedColors`, `stylePreferences`, `preferredOccasions`), accumulated `learnedSignals`, recent wear history (`-8` penalty across last 5 `WearHistory` entries), and structured feedback actions/ratings (`1–5` + reason chips). Allow toggling personalization off and resetting learned signals.
- **Inputs:** `UserProfile`, `WearHistory` (recent wears), explicit feedback payloads (`action`, `rating`, `reason`/`reasons`, `garmentIds`, `occasion`).
- **Outputs:** Re-ranked candidates with bounded personalization delta (`-15` to `+10`), updated `UserProfile.learnedSignals`, and persisted `PreferenceFeedback` logs.
- **Dependencies:** `UserProfile`, `PreferenceFeedback`, `WearHistory`, `personalizationService.js`, `profileController.js`, `outfitController.js`, `profile.tsx`, `OutfitRecommendationCard.tsx`.
- **Verification & Remaining Limitations:** Verified by [`feedback.test.js`](../backend/tests/feedback.test.js), [`scoring.test.js`](../backend/tests/scoring.test.js), [`todaysPick.test.js`](../backend/tests/todaysPick.test.js), and [`benchmark.test.js`](../backend/tests/benchmark.test.js) (`SYNTHETIC EVALUATION`). Unused legacy field `UserProfile.favoriteCategories` does not affect active personalization (`FR-010`). Real-user preference satisfaction remains **`EMPIRICAL EVALUATION PENDING`** (`B11`).
- **Acceptance Criteria:**
  1. Positive and negative feedback updates corresponding `learnedSignals` and affects subsequent candidate ranking within `PERSONALIZATION_BOUNDS`.
  2. UI exposes active preference controls (`stylePreferences`, `favoriteColors`, `dislikedColors`, `preferredOccasions`, `preferredSeason`, budgets) and granular `1–5` star rating + reason feedback (`OutfitRecommendationCard.tsx`).
  3. Disabling `personalizationEnabled` or calling `/api/profile/reset-learning` cleanly neutralizes learned bias.

### FR-003: Remembering Rejected Garment Combinations
- **Status:** **Implemented** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED · SYNTHETIC EVALUATION]` *(Updated from earlier baseline `Planned` label)*
- **Description:** Remember specific garment combinations previously rejected by the user so identical unsatisfactory pairings are suppressed in future suggestions unless no unrejected alternative exists.
- **Expected System Behavior:** Query persisted `PreferenceFeedback` (`action: 'rejected'` or low-rated dispositions via `resolveRejectedCombinationSet`) keyed by normalized `garmentIds` set during candidate ranking. Suppress previously rejected exact combinations behind fresh unrejected alternatives while preserving graceful last-resort fallback (`allCandidatesRejectedFallback: true`) when no unrejected candidate exists.
- **Inputs:** `userId`, candidate `garmentIds[]`, target `occasion`, historical `PreferenceFeedback[]`.
- **Outputs:** Adjusted candidate ordering suppressing rejected combinations ahead of unrejected options, with explicit fallback metadata when forced.
- **Dependencies:** `PreferenceFeedback` queries, `personalizationService.js`, `FR-002`.
- **Verification & Remaining Limitations:** Verified in [`rejectionMemory.test.js`](../backend/tests/rejectionMemory.test.js), [`conversation.test.js`](../backend/tests/conversation.test.js), and [`benchmark.test.js`](../backend/tests/benchmark.test.js) (`100%` suppression across `6` rejection-eligible non-fallback synthetic scenarios). Empirical human evaluation awaits Pilot `B11`.
- **Acceptance Criteria:**
  1. Rejecting outfit `(G1, G2)` results in an unrejected valid alternative `(G1, G3)` ranking above `(G1, G2)` on subsequent identical requests.
  2. In sparse wardrobes where no unrejected candidate exists, the system degrades safely without returning empty failures when valid fallback clothing exists.

### FR-004: Multi-Turn Conversational Styling
- **Status:** **Implemented (Including Tap-to-Talk Voice Capture & Voice-Only TTS)** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]`
- **Description:** Support stateful multi-turn conversations between the user and the styling agent—via typed prompts, quick chips, or Tap-to-Talk speech transcription (`POST /api/assistant/transcribe`)—to clarify event nuance, answer styling questions, and build toward an appropriate look over multiple messages.
- **Expected System Behavior:** Persist conversation threads (`StylingConversation`, capped at `MAX_CONVERSATION_MESSAGES = 30`), associate prior turns, resolved constraints (`occasion`, `season`, `preferredColors`, `avoidColors`, `requiredCategories`, pinned/excluded `garmentIds`, `excludedCombinationKeys`, `formalityShift`), render interactive thread controls plus Tap-to-Talk / voice-only `expo-speech` TTS in `outfits.tsx`, and fall back deterministically if OpenAI LLM calls fail or `OPENAI_API_KEY` is unconfigured.
- **Inputs:** `conversationId` (optional for new thread), user natural-language `prompt` (typed or transcribed via `audio` multipart upload <= 4 MB), optional `explicitOccasion`, `userId` context.
- **Outputs:** Updated conversation state, ordered message turn(s), `aiMode` (`deterministic`, `llm-grounded`, or `deterministic-fallback`), grounded recommendation card, surfaced alternatives, clarification prompts when intent is ambiguous, and spoken TTS reply strictly on voice-initiated turns.
- **Dependencies:** `StylingConversation.js`, `assistantService.js`, `audioTranscriptionService.js`, `llmStylingService.js`, `assistantController.js`, `outfits.tsx`, `voiceAssistant.ts`, `vybeApi.ts`.
- **Verification & Remaining Limitations:** Verified in [`conversation.test.js`](../backend/tests/conversation.test.js), [`assistant.test.js`](../backend/tests/assistant.test.js), [`llmAssistant.test.js`](../backend/tests/llmAssistant.test.js), [`audioTranscription.test.js`](../backend/tests/audioTranscription.test.js) (`9/9`), and [`voiceAssistant.test.mjs`](../frontend/tests/voiceAssistant.test.mjs) (`8/8`). Backend `/api/assistant/transcribe` passed Task 16 live smoke testing (`200 OK`), all 8 Samsung Galaxy A34 5G Expo Go demonstration checks (including Tap-to-Talk & TTS) are user-confirmed as passed (`8/8`; not independently observed via automated tooling), and live OpenAI styling requires `OPENAI_API_KEY` (currently unset locally in `backend/.env`).
- **Acceptance Criteria:**
  1. Follow-up turns reuse prior conversation context without forcing the user to repeat occasion or base constraints.
  2. Reloading the assistant restores saved conversation state cleanly, including backwards-compatible legacy `missingItems` hydration (`UI & Shopping Task 2`).
  3. Ambiguous multi-occasion prompts ask concise clarifying questions while retaining prior thread state.

### FR-005: Follow-Up Outfit Modifications
- **Status:** **Implemented** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]` *(Updated from earlier baseline `Planned` label)*
- **Description:** Allow users to iteratively adjust a recommended look within an active session (e.g., excluding garments/colors, switching seasons/formality, requiring specific items, cycling alternatives) and inspect/shop alternative looks.
- **Expected System Behavior:** Translate follow-up modification requests into structured candidate filters/constraints (`assistantService.js`), synthesize actionable enriched `missingItems` for explicitly requested unowned items (while keeping pure informational availability checks neutral), and surface backend `alternatives` with independent `ShoppingMissingItemRow` actions in `outfits.tsx`.
- **Inputs:** Active thread constraints, user modification prompt, owned `Garment[]`.
- **Outputs:** Revised grounded outfit preserving active constraints alongside updated slots, enriched requested missing items, and selectable `alternatives` cards.
- **Dependencies:** `FR-001`, `FR-004`, `recommendationEngine.js`, `assistantService.js`, `outfits.tsx`, `shopping.ts`.
- **Verification & Remaining Limitations:** Verified in [`conversation.test.js`](../backend/tests/conversation.test.js) (including Task `2.1–2.7`) and [`shoppingUi.test.mjs`](../frontend/tests/shoppingUi.test.mjs) (Test `11`). Real-user usability of follow-up flows awaits Pilot `B11`.
- **Acceptance Criteria:**
  1. Submitting a constraint or exclusion updates the recommended outfit honestly without inventing owned items, while requested unowned pieces become enriched `missingItems`.
  2. Users can inspect `alternatives` directly in `outfits.tsx` and trigger **Find Products** independently per alternative card.

### FR-006: Event-Based Complete Outfit Generation
- **Status:** **Implemented** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]` *(Updated from earlier baseline `Partially Implemented` label)*
- **Description:** Assemble complete event-appropriate looks spanning tops, bottoms, blazers/outerwear, traditional wear, event-appropriate footwear (e.g., formal shoes vs. sneakers), and key accessories (e.g., tie, watch) with honest gap reporting across all 9 occasions.
- **Expected System Behavior:** Distinguish formality sub-categories cleanly across clothing, footwear, and accessories in both mobile garment taxonomy (`WARDROBE_CATEGORIES`, `20` labels) and backend slot rules (`recommendationEngine.js`) so occasions like Weddings, Interviews, Office, Formal, Casual, College, Gym, and Other receive accurate complete-look assembly and specific `missingItems[]`.
- **Inputs:** Event description or occasion selection, user wardrobe garments with structured category tags, optional season.
- **Outputs:** Complete grounded slot assignments plus explicit `missingItems[]` specifying exact missing pieces and why they complete the look.
- **Dependencies:** `frontend/src/constants/vybe.ts`, `recommendationEngine.js`, `assistantService.js`.
- **Verification & Remaining Limitations:** Verified in [`completeEventLooks.test.js`](../backend/tests/completeEventLooks.test.js) and [`recommendation.test.js`](../backend/tests/recommendation.test.js) (including UI & Shopping Task 1 essential gap repair for `Casual`, `College`, and `Other`). Six-class ViT auto-classification still suggests only 6 broad classes; subcategories like `Blazer`, `Jeans`, and `Formal Shoes` rely on user selection/correction (`A12`).
- **Acceptance Criteria:**
  1. Users can add/tag key event garments (including `Blazer`, `Formal Shoes`, `Traditional`, `Tie`, `Watch`) via standard UI selectors (`WARDROBE_CATEGORIES`).
  2. Formal/Interview/Wedding outfit checks prioritize formal footwear over casual sneakers and report missing complements honestly across both Generate Outfits and AI Stylist.

### FR-007: Outfit Photo Analysis and Rating
- **Status:** **Implemented (Stage 3 Visual Integration + Deterministic Fallback)** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED · MANUAL DEVICE VERIFIED]`
- **Description:** Evaluate an optional outfit photograph alongside linked wardrobe items—or a standalone clothing photograph (`garmentIds: []`)—for color coordination, outfit coordination, layering, visible silhouette/balance, occasion appropriateness, strengths, practical improvements, and explicit unobservable details.
- **Expected System Behavior:** Retain deterministic metadata scoring as baseline (`metadata-review`) and fallback (`metadata-fallback-review`), while integrating a hosted Gemini Vision adapter (`visionStylingService.js`, code default `gemini-2.5-flash` with `backend/.env` overriding `GEMINI_VISION_MODEL=gemini-3.5-flash-lite` over backend-only Node `fetch`) strictly gated by two unchecked session-level user confirmations: explicit external AI photo consent (`photoConsentGranted === true`) and non-personal clothing image attestation (`nonPersonalImageConfirmed === true`). Evaluation must assess strictly observable garments/styling choices—never physical body traits, identity, skin tone, or personal appearance.
- **Inputs:** Multipart optional outfit image (`image`, JPEG/PNG/WebP `<= 5 MB`), `occasion`, optional `garmentIds[]` (supports empty `[]` for standalone photos), optional user styling `notes`, `photoConsentGranted`, `nonPersonalImageConfirmed`.
- **Outputs:** Overall `stylingScore`, `summary`, `feedbackAreas[]`, `strengths[]`, `improvements[]`, `unobservableDetails[]`, `limitations[]`, `visualAnalysisPerformed`, `analysisSource` (`'vision-review' | 'metadata-review' | 'metadata-fallback-review'`), and `provider`/`model` provenance when visual analysis succeeded.
- **Dependencies:** `outfitController.js`, `outfitFeedbackService.js`, `visionStylingService.js` (`GEMINI_API_KEY` backend-only), transient Multer RAM buffer handling (`imageUpload`).
- **Acceptance Criteria:**
  1. Valid non-personal garment photos with both explicit confirmations checked return `'vision-review'` (`visualAnalysisPerformed: true`) grounded in observable garments, listing cropped/unseen items in `unobservableDetails`.
  2. Responses strictly exclude personal appearance commentary; unsafe/malformed outputs or timeouts/rate-limits/missing keys fall back safely to `'metadata-fallback-review'` (`visualAnalysisPerformed: false`) with honest limitation notices.
  3. Photos submitted without both confirmations never transmit image bytes externally.

### FR-008: Shopping Suggestions for Missing Items
- **Status:** **Implemented (Stage 4 On-Demand SerpApi + Saved Looks & Alternative Card Restoration)** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED · MANUAL DEVICE VERIFIED]` *(Future gender-aware personalization remains **`BLOCKED / DEFERRED`**)*
- **Description:** Provide actionable static slot buying guidance alongside explicit user-triggered live product lookup for missing wardrobe slots identified during outfit generation, AI Stylist turns/alternatives, and reloaded Saved Looks.
- **Expected System Behavior:** Generate tailored slot guidance during recommendation enrichment and Saved Looks reload without external network calls (`catalogFetcher = null`), and execute live Google Shopping search via `POST /api/shopping/products` (`catalogProviderService.js` → SerpApi) **only** when the user explicitly taps **Find Products** in `ShoppingMissingItemRow.tsx`. Validate all URLs (`https:`, no embedded credentials), classify direct merchant product pages (`direct_product`) distinctly from Google Shopping/listing links (`search_link`), enforce slot relevance/negative-keyword rules, render product images with `"hanger"` fallback, preserve verified Amazon India / Flipkart / Myntra / Ajio fallback search links, and never fabricate prices, ratings, brands, stock, or size guarantees.
- **Inputs:** Explicit user tap on missing slot (`slot`, optional sanitized `label`, `occasion`, sanitized `pairedColors[]` derived from paired outfit garments); server-resolved `UserProfile` for `req.userId`.
- **Outputs:** Static `buyingTip`, `budgetLabel`, server-resolved `effectiveBudget`, `catalogIntegration` (`configured`, `not_configured`, or `unavailable`), normalized INR-validated `products[]` / `aboveBudgetAlternatives[]`, optional verified `rating`/`reviews`, and preserved retailer `searchLinks[]`.
- **Dependencies:** `ShoppingMissingItemRow.tsx`, `frontend/src/utils/shopping.ts`, `vybeApi.ts`, `shoppingRoutes.js`, `shoppingController.js`, `outfitController.js`, `catalogProviderService.js`, `shoppingService.js`.
- **Acceptance Criteria:**
  1. Outfit generation, AI Stylist turns, Saved Looks reloads, and wardrobe refreshes never call `POST /api/shopping/products` or SerpApi automatically; duplicate rapid taps are blocked.
  2. Direct merchant product pages (`direct_product`) and Google Shopping comparison listings (`search_link`) are labeled distinctly; missing `SERPAPI_API_KEY`, rate limits, recognized HTTP `200` empty results, and provider/network failures degrade safely with verified retailer fallback links.
  3. Live provider results and volatile prices are held only in ephemeral client UI state and bounded backend RAM cache (`6h` TTL, `200`-entry LRU), never persisted to MongoDB or `AsyncStorage`. Saved Looks retain compact `{ slot, label, reason, priority }` in MongoDB and regenerate guidance safely on load (`catalogFetcher = null`).

### FR-009: Budget-Aware Shopping Recommendations
- **Status:** **Implemented (Stage 4 Server-Authoritative INR Precedence)** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED · MANUAL DEVICE VERIFIED]`
- **Description:** Enforce the authenticated user's saved INR budget settings on missing-item buying guidance (Generate Outfits, AI Stylist, Saved Looks reload) and on-demand live SerpApi catalog searches.
- **Expected System Behavior:** Resolve budget limits strictly on the backend from the authenticated user's `UserProfile` using `categoryBudgetsInr > overallBudgetInr > budgetPreference` (`under-2000`, `2000-5000`, `5000-plus`, `flexible`), ignoring any client-supplied `userId` or budget overrides. Pass derived `min_price`/`max_price` constraints to SerpApi, accept only explicitly marked INR prices (`₹`, `INR`, `Rs.`), and separate within-budget matches (`products[]`) from above-budget options (`aboveBudgetAlternatives[]` with exact `exceedsBudgetByInr`).
- **Inputs:** Server-loaded `UserProfile` (`budgetPreference`, `overallBudgetInr`, `categoryBudgetsInr`) and validated missing `slot`.
- **Outputs:** Authoritative `effectiveBudget` (`source`, `tier`, `minInr`, `maxInr`, `label`), budget-tagged within-budget and above-budget product sections, and budget-bounded Amazon India search fallback links.
- **Dependencies:** `UserProfile`, `shoppingController.js`, `outfitController.js`, `shoppingService.js`, `catalogProviderService.js`, `FR-008`.
- **Acceptance Criteria:**
  1. Per-category budget overrides (`categoryBudgetsInr[slot]`) take precedence over `overallBudgetInr`, which takes precedence over `budgetPreference`; client-supplied budget fields in `POST /api/shopping/products` have zero effect.
  2. Foreign-currency, zero/negative, and malformed prices never convert to INR or fabricate numeric amounts.

### FR-010: Persistent User-Specific Styling Preferences
- **Status:** **Partially Implemented (Active Preference Controls Implemented; Legacy `favoriteCategories` Deprecated)** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]`
- **Description:** Persist explicit user styling settings—display name, style preferences, favorite colors, disliked colors, preferred occasions, budget settings (`budgetPreference`, `overallBudgetInr`, `categoryBudgetsInr`), preferred default season (`preferredSeason`), and personalization toggle—scoped per `userId`.
- **Expected System Behavior:** Expose all active backend preference fields cleanly in `profile.tsx`, validate updates in `profileController.js`, and feed saved preferences consistently into Home Today's Pick, Outfits Studio, Saved Looks guidance, and Conversational Assistant requests.
- **Inputs:** Profile update payload via `PUT/PATCH /api/profile`.
- **Outputs:** Persisted `UserProfile` document and summary counts/states returned to mobile client.
- **Dependencies:** `UserProfile.js`, `profileController.js`, `profile.tsx`, `vybeApi.ts`.
- **Legacy `favoriteCategories` Disposition (`VERIFIED IMPLEMENTATION` Audit):** Codebase search confirmed `favoriteCategories` appears **only** in [`UserProfile.js`](../backend/src/models/UserProfile.js), [`profileController.js`](../backend/src/controllers/profileController.js), and [`types/vybe.ts`](../frontend/src/types/vybe.ts), with **zero references** in `recommendationEngine.js`, `personalizationService.js`, `assistantService.js`, `profile.tsx`, or any test file. It is formally marked **Deprecated Legacy Schema Field** (retained untouched for MongoDB/TypeScript backwards compatibility; active personalization functions through colors, styles, occasions, season, budgets, wear history, and `learnedSignals` and is **not** blocked by this unused field).
- **Acceptance Criteria:**
  1. All active user-configurable preference fields scored or used by backend services (including `dislikedColors`, `preferredSeason`, and INR budgets) are editable in `profile.tsx` and survive app reloads (`todaysPick.test.js`, `shopping.test.js`).
  2. Unused legacy field `favoriteCategories` is formally documented as deprecated without breaking schema compatibility.

---

## D. Non-Functional Requirements

| Category | Requirement Specification |
| :--- | :--- |
| **Performance & Response Time** | Deterministic wardrobe listing, recommendations, and rule-based assistant requests should execute promptly over local LAN/API calls without blocking mobile navigation. Specific numerical p95/p99 latency targets for multi-turn LLM orchestration and vision calls are **TBD**. Existing client HTTP timeouts (`15s` default, `20s` AI prediction, `25s` style check, `30s` image upload) provide baseline safety bounds. |
| **Reliability & Deterministic Fallback** | Core wardrobe access, outfit generation, and profile management must never fail solely because an external LLM, VLM, Python ViT classifier, or shopping catalog API is unreachable or slow. Deterministic fallbacks in `recommendationEngine.js`, `assistantService.js`, and `outfitFeedbackService.js` must remain operational offline from external AI APIs. |
| **Privacy & Image Handling** | Garment images are validated in memory (JPEG/PNG/WebP, max 5 MB) and stored on Cloudinary (`vybe/garments`). **Known Deletion Limitation (`BLOCKED / DEFERRED`):** Deleting a garment via `DELETE /api/garments/:id` removes only the MongoDB `Garment` doc (Cloudinary `public_id` is not persisted, `cloudinary.uploader.destroy` is not called, linked `Outfit`/`WearHistory`/`PreferenceFeedback` entries are not cascade-deleted, and `expo-image` uses `cachePolicy="memory-disk"`). Style-check photos and Tap-to-Talk voice clips (`<= 4 MB`) are processed transiently in VYBE backend memory only (never saved to disk, Cloudinary, or MongoDB; mobile temp audio cache files are deleted in `finally` / Cancel / blur cleanup), and Style Check evaluates **only** observable clothing and styling choices—never personal body or facial traits. External Gemini API analysis (`GEMINI_VISION_MODEL=gemini-3.5-flash-lite`, `GEMINI_AUDIO_MODEL` default `gemini-3.5-flash-lite` on Google Gemini API Free Tier) is strictly restricted to user-initiated prompts and non-personal clothing photographs with explicit unchecked-by-default session confirmations (`photoConsentGranted` and `nonPersonalImageConfirmed`); under Gemini Free Tier terms, submitted content may be retained/used to improve Google products and permit human review (VYBE makes no claim of provider-side zero retention or immediate deletion). Application logs emit controlled error codes only and never log image/audio bytes, base64 strings, credentials, or user notes. |
| **Security & User Data Isolation** | Backend models (`Garment`, `UserProfile`, `Outfit`, `WearHistory`, `PreferenceFeedback`, `StylingConversation`) index `userId` via `userContext.js`, **however** the prototype mobile client (`vybeApi.ts`) sends zero `x-user-id` headers and always operates under `DEFAULT_USER_ID = 'default-vybe-user'`. Production JWT/OAuth isolation, automated cloud-asset deletion, secret rotation, and TLS enforcement remain **`BLOCKED / DEFERRED`** (see [`VYBE_Pilot_Operations_and_Cleanup_Runbook.md`](./VYBE_Pilot_Operations_and_Cleanup_Runbook.md) for non-production pilot isolation). |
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
   ├──► assistantService.js ──────► llmStylingService.js (OpenAI Hosted LLM Intent + Grounded Reply)
   │         │                           ▲  (Strictly receives verified candidates/IDs only)
   │         ▼                           │
   │    recommendationEngine.js ◄──► personalizationService.js ◄──► MongoDB (Garment, UserProfile,
   │    (Deterministic Grounded Candidates)    (Bounded Ranking &           WearHistory, PreferenceFeedback,
   │                                            Rejection Memory)          StylingConversation, Outfit)
   ├──► outfitFeedbackService.js ──► visionStylingService.js (Gemini Vision Consent-Gated Critique)
   ├──► shoppingController.js ─────► shoppingService.js + catalogProviderService.js (On-Demand SerpApi)
   └──► aiController.js ───────────► FastAPI Python Service (CPU ViT 6-class Garment Tagger)
```

On-demand live shopping follows this explicit user-triggered flow:

```text
Missing outfit item -> explicit user tap ("Find Products") -> frontend API request (ShoppingMissingItemRow.tsx / vybeApi.ts)
   -> authenticated backend POST /api/shopping/products (shoppingRoutes.js / shoppingController.js)
   -> profile budget resolution (UserProfile: categoryBudgetsInr > overallBudgetInr > budgetPreference)
   -> catalogProviderService.js -> SerpApi Google Shopping
   -> validation and normalization (shoppingService.js) -> ephemeral frontend product display
```

### Component Responsibilities
1. **Deterministic Recommendation Engine (`recommendationEngine.js`):**
   - Authoritative generator of all candidate outfits.
   - Guarantees 100% wardrobe grounding (only existing `Garment._id` entries in the user's wardrobe), normalized `0–100` scoring, honest `Closest Available` caps (`72`), color harmony math, layering safety, and explicit `missingItems[]`.
   - **Hard Invariant:** No LLM may invent garments, substitute non-owned SKUs into `items[]`, or bypass grounded candidate validation. Neither recommendation generation nor assistant replies ever trigger live SerpApi calls automatically.
2. **Personalization Service (`personalizationService.js`):**
   - Applies bounded explicit + learned deltas (`-15` to `+10`), repeat-wear penalties, and rejected-combination memory from `PreferenceFeedback`.
3. **Conversational Assistant (`assistantService.js`):**
   - Orchestrates single-turn and persistent multi-turn session state (`StylingConversation`), merges user modification constraints (locked garments, excluded garments, warmer layering, occasion/season overrides), invokes candidate generation + personalization, and synthesizes natural replies.
4. **Hosted LLM Adapter (`llmStylingService.js`):**
   - Converts natural-language styling messages into constrained structured filter/constraint JSON.
   - Generates tailored conversational explanations and dressing rationale **solely from** verified `recommendationEngine` candidates, `UserProfile`, `WearHistory`, and `shoppingService` outputs.
   - Always subject to JSON schema validation, `Garment._id` verification, timeout limits (`12s`), per-user rate limiting, and instant fallback to deterministic text templates.
5. **Hosted Vision Model Adapter (`visionStylingService.js`):**
   - Inspects uploaded clothing photos passed via `POST /api/outfits/style-check` (explicitly consent-gated and restricted by user attestation to non-personal images) to evaluate observable color harmony, layering, and occasion fit while falling back deterministically on refusal or failure.
6. **On-Demand Shopping Service & Provider Adapter (`shoppingService.js`, `catalogProviderService.js`):**
   - Enriches recommendation missing slots offline with static `buyingTip`, server budget tier, and verified Indian retailer `searchLinks` only (`catalogFetcher = null`).
   - Executes live SerpApi Google Shopping lookups strictly on-demand via `POST /api/shopping/products`, enforcing INR validation, relevance checks, direct-vs-listing classification, `6h`/`200`-entry in-memory caching, deduplication, and `15 req/min/userId` rate limits.
7. **Existing Clothing Classification Service (`ai-service/main.py`):**
   - Remains focused on fast single-garment category suggestion during wardrobe onboarding (`Add Garment`) using the local 6-class ViT model (`0.65` confidence threshold + manual `top` verification). It is **not** responsible for full-outfit compatibility or conversational styling.

---

## F. Data and Privacy Requirements

*Note: No MongoDB schema edits are permitted or performed in this documentation task. Target schema extensions below describe planned data contracts for future implementation stages.*

| Data Concept | Current Schema Status | Stored Attributes & Role in Personalization / Styling | Privacy & Handling Notes |
| :--- | :--- | :--- | :--- |
| **`UserProfile`** | Exists (`UserProfile.js`) | Explicit preferences (`name`, `stylePreferences[]`, `favoriteColors[]`, `dislikedColors[]`, `preferredOccasions[]`, `preferredSeason`, `budgetPreference`, `overallBudgetInr`, `categoryBudgetsInr` Map, `personalizationEnabled`; **`favoriteCategories[]` retained as deprecated unused legacy field**) + `learnedSignals` Maps (`acceptedColors`, `rejectedColors`, `acceptedStyles`, `rejectedStyles`, `acceptedOccasions`). Drives personalized default occasion selection, bounded ranking deltas, and server-authoritative shopping budget resolution (`categoryBudgetsInr > overallBudgetInr > budgetPreference`). Registration/profile gender information is not currently stored (`UserProfile.js` has no gender field; future gender-aware shopping queries remain `BLOCKED / DEFERRED`). | Scoped by `userId`; users may reset `learnedSignals` at any time via `/api/profile/reset-learning`. |
| **`Garment`** | Exists (`Garment.js`) | `userId`, `name`, `category`, `color`, `brand`, `style`, `season`, `notes`, Cloudinary `imageUrl`, `wearCount`, `lastWornAt`. Ground-truth inventory for all outfit combinations and rotation scoring. | Stores secure Cloudinary URLs only (`public_id` not stored); raw binary uploads never persisted in MongoDB or local server disk. |
| **`Outfit`** | Exists (`Outfit.js`) | `userId`, `title`, `occasion`, `items[]` (`{ slot, garment }`), `garmentIds[]`, `missingItems[]` (`slot`, `label`, `reason`, `priority`), `explanation`, `score`, `source` (`rule-engine`, `personalized-engine`, `assistant`, `manual`), `wearCount`, `lastWornAt`. Saved Looks retain compact missing-item metadata and dynamically restore static budget guidance & retailer search links (`catalogFetcher: null`) on `GET /api/outfits`, fetching live SerpApi products only on explicit **Find Products** tap. | Scoped by `userId`. |
| **`WearHistory`** | Exists (`WearHistory.js`) | `userId`, `outfitId`, `outfitTitle`, `occasion`, `garments[]`, `wornAt`, `notes`, `feedback` (`rating`, `sentiment`, `reasons[]`, `comment`). Feeds repeat-wear avoidance (`last 5` wears) and wardrobe analytics. | Scoped by `userId`. |
| **`PreferenceFeedback`** | Exists (`PreferenceFeedback.js`) | `userId`, `outfitId`, `garmentIds[]`, `occasion`, `action` (`accepted`, `rejected`, `saved`, `worn`, `rated`), `rating` (`1–5`), `reason`/`reasons`, `contextColors[]`, `contextStyles[]`. Connected to candidate scoring in `personalizationService.js` for rejected-combination memory. | Scoped by `userId`. |
| **`StylingConversation`** | Exists (`StylingConversation.js`) | `userId`-scoped collection storing thread title, status, ordered user/assistant turns (`messages[]`), active styling state (`currentOccasion`, `currentSeason`, constraints), supporting multi-turn refinement without raw image buffers. | Scoped by `userId`. |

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
| **Shopping catalog provider is unavailable, unconfigured, rate-limited, or returns zero results** | When `SERPAPI_API_KEY` is unset, return `integrationStatus: 'not_configured'` with `products: []` and zero outbound requests. On HTTP `200` recognized zero-results (`empty_provider_results`), return `integrationStatus: 'configured'`, `products: []`, and verified retailer links. On upstream failures, timeouts (`SHOPPING_TIMEOUT_MS`), network errors (sanitized `errorName`/`errorCode`/`errorCategory`), HTTP `429` (`15 req/min/userId`), or unknown `provider_error_payload`, return `integrationStatus: 'unavailable'` with friendly non-technical copy, retry support where applicable, and verified **Amazon India**, **Flipkart**, **Myntra**, and **Ajio** fallback search links—never fabricating store links, prices, ratings, stock, or size availability. |

---

## H. Verification, Benchmarking & Empirical Evaluation Separation

Verification explicitly separates **automated software tests**, **synthetic simulation benchmarks**, **historical classifier outputs**, **developer physical-device checks**, and **pending empirical human evaluation**. Never merge or average across these tiers.

### H.1 Automated Verification `[AUTOMATED TEST VERIFIED]`
*Note: Automated suites below run offline with mocked MongoDB/external provider clients (plus local CPU `best_model` in `ai-service`); they do not substitute for live network/cloud runtime smoke tests or human pilot studies.*
1. **Backend Test Suite (`npm --prefix backend test` — `117/117` passing tests across 14 files in `backend/tests/*.test.js`, plus `npm run check`):**
   - `recommendation.test.js`, `completeEventLooks.test.js`, `scoring.test.js`: 9 occasions, `0–100` normalization, `Closest Available` `<= 72` cap, multi-word color harmony, jacket/blazer layering, essential missing-item detection (`Casual`/`College`/`Other`).
   - `personalization` (`feedback.test.js`, `rejectionMemory.test.js`, `todaysPick.test.js`): delta clamping (`-15` to `+10`), rejected-combination suppression & fallback, repeat-wear penalties, season/occasion resolution.
   - `assistant` (`assistant.test.js`, `conversation.test.js`, `llmAssistant.test.js`, `audioTranscription.test.js` — `9` tests): deterministic constraint parsing, Task 2 requested-item gap synthesis & legacy hydration, LLM grounding & outage fallbacks, multipart audio validation, MIME normalization, `401/400/413/415/422/429/502/503/504` responses, and key redaction.
   - `styleCheck.test.js` & `shopping` (`shopping.test.js`, `shoppingProvider.test.js`): dual consent gates & metadata fallback, INR-only validation, budget precedence, rate limits, SerpApi diagnostics, and Task 3 Saved Looks guidance restoration (`0` live network requests on reload).
   - `benchmark.test.js`: `12` deterministic assertions verifying synthetic benchmark universe parity, metric denominators, and preference oracle isolation.
2. **AI Service Unit & API Suite (`ai-service/.venv/Scripts/python.exe -m unittest discover -s ai-service/tests` — `10/10` passing tests):**
   - `test_api.py` (`5` tests): `/health` readiness states, `/predict` 6-class mappings, `0.65` threshold & `top` manual review, `5 MB`/MIME/corrupt rejections, and HTTP `503` model-unavailable handling.
   - `test_evaluate.py` (`5` tests): `evaluate.py` confusion matrix, macro-F1, ECE reliability bins, threshold sweep, local offline `best_model` loading, and directory/corrupt-image validation on synthetic RGB fixtures.
3. **Frontend Static & Unit Checks (`frontend/`):**
   - `npx tsc --noEmit` exits `0` with zero TypeScript errors; `$env:EXPO_NO_TELEMETRY="1"; npm run lint` (`expo lint`) and direct `npx eslint src` exit `0` with zero errors/warnings (`expo lint` telemetry writes to `~/.expo` without `EXPO_NO_TELEMETRY=1` in restricted sandboxes).
   - `node --test frontend/tests/*.test.mjs`: **`15/15`** passing unit/source-contract tests (`7/7` in `shoppingUi.test.mjs` covering shopping payload sanitization, link classification, fallbacks, alternative cards, and Saved Looks `combinationKey` isolation; `8/8` in `voiceAssistant.test.mjs` covering clip size/duration bounds, temp cleanup, `expo-speech` TTS isolation, and blur/cancel cleanup).

### H.2 Offline Synthetic Recommendation Benchmark `[SYNTHETIC EVALUATION]`
- Implemented in [`backend/benchmarks/recommendationBenchmark.js`](../backend/benchmarks/recommendationBenchmark.js) and [`personas.fixtures.js`](../backend/benchmarks/personas.fixtures.js) comparing `Random`, `Rule-Only`, and `Full-VYBE` across an identical `Math.max(K * 3, 12)` pool over **`8` synthetic personas and `20` scenarios** (`recommendation_benchmark_results.json` & `summary.csv`).
- All outputs are flagged `isSynthetic: true` (`SYNTHETIC`), calculate rejection/history rates strictly over eligible non-fallback denominators, and **must never be cited as human participant satisfaction**.

### H.3 Classifier Provenance, Task 14 Controlled Evaluation & Historical Outputs `[HISTORICAL CLASSIFIER RESULTS · TASK 14 CONTROLLED EVAL]`
- **Task 14 Controlled Offline Evaluation (Archived Externally):** [`ai-service/evaluate.py`](../ai-service/evaluate.py) ran offline on **`2,892`** non-machine-labelled CC0 images (`D:\Projects\VYBE-Evaluation-Data\clothing-dataset\task14-evaluation\evaluation_results.json`), measuring **`87.14%` accuracy** (`0.87137`), **`0.8259` macro-F1**, and **`0.3298` ECE** (`best_model/` unmodified). **Annotation Limitation:** During Task 13D calibration over `938` sweater candidates, only **`180`** were human-reviewed (`126` verified knitwear, `50` non-sweater, `4` uncertain); the remaining **`758`** candidates were retained strictly with machine-screening metadata (`not` converted to human labels) and were excluded from verified ground truth (`126` human-verified knitwear images in Task 14's `sweater` evaluation split).
- **Historical Pre-Archive Results (Not Independently Reproduced):** `final_test_results.json` records `89.33%` accuracy (`1,072/1,200`), `0.8927` macro-F1, and `0.4909` loss across 6 classes. As audited in [`VYBE_Classifier_Reproducibility_and_Provenance_Audit.md`](./VYBE_Classifier_Reproducibility_and_Provenance_Audit.md), original Kaggle training scripts, hyperparameters, split manifests, `group_id` leakage checks, and image licenses remain unrecovered (`GAP-01..05`).

### H.4 Live Smoke Checks, Developer Physical Device Checks & Planned Human Pilot (`A12`/`B11`)
1. **Task 16 Live Three-Tier Backend Smoke Check (Completed December 8, 2026):**
   - Verified live connectivity & `200`/`201` roundtrips across `ai-service` (`/health` & `/predict`), MongoDB Atlas (`MongoDB Atlas connected successfully!`), `/api/health`, `/api/ai/predict`, Cloudinary upload + `POST/GET/DELETE /api/garments` + cleanup, Gemini Vision Style Check (`mode: "vision-review"` using `GEMINI_VISION_MODEL=gemini-3.5-flash-lite`), SerpApi live shopping (`SHOPPING_TIMEOUT_MS=8000`, `4` INR results), and Gemini Voice Transcription (`/api/assistant/transcribe` with `gemini-3.5-flash-lite`).
2. **Physical Android Device Verification (Samsung Galaxy A34 5G via Expo Go over LAN):**
   - Earlier developer verification (`MANUAL DEVICE VERIFIED`) covered core Wardrobe, Today's Pick, Outfits Studio, Profile, multi-turn assistant, Style Check, and Stage 4 shopping flows.
   - **Task 16 physical phone verification (`8 / 8` User-Confirmed on Samsung Galaxy A34 5G via Expo Go):** User confirmed all 8 pre-demo demonstration steps (`Open VYBE`, `Wardrobe/Add`, `Generate Outfit`, `AI Stylist`, `Style Check`, `Shopping Find Products`, `Tap-to-Talk & TTS`, and `Network/Provider Error Handling`) worked successfully on device (audit note: status recorded strictly from user confirmation; no device logs fabricated or independently collected). Physical iOS Expo Go walkthrough remains unexecuted.
3. **Exploratory Human Pilot (`A12` & `B11`) `[EMPIRICAL EVALUATION PENDING · BLOCKED]`:**
   - Protocol, consent disclosures, 45-column schema (`VYBE_Pilot_Data_Collection_Template.csv`), cleanup runbook, and tabletop dry run (`SYNTHETIC_DRY_RUN_01`: `13` PASS, `0` FAIL, `4` live infra checks BLOCKED) are complete ([`VYBE_Pilot_Operational_Dry_Run_Execution_Report.md`](./VYBE_Pilot_Operational_Dry_Run_Execution_Report.md)).
   - Actual human recruitment (`N = 8–12`) and `REAL_PILOT` evaluation remain **`BLOCKED`** pending Faculty Supervisor/college sign-off and live non-production `Gates 1–7` execution ([`VYBE_Pilot_Operational_Dry_Run.md`](./VYBE_Pilot_Operational_Dry_Run.md)).

---

## I. Implementation Stages & Current Delivery Status

Across VYBE's delivery milestones, Stages 1–4 described below have been implemented and verified, while deferred future enhancements remain explicitly out of current scope:

### Stage 1: Formal Baseline, Taxonomy, Budget Profiles & Feedback Loops *(Implemented)*
- Delivered `docs/VYBE_SRS_Addendum.md`, expanded garment/footwear/accessory taxonomy, `dislikedColors` and `preferredSeason` Profile support, INR budget settings (`budgetPreference`, `overallBudgetInr`, `categoryBudgetsInr`), granular outfit feedback (`rating` + `reasons`), and rejected-combination memory.

### Stage 2: Persistent Multi-Turn AI Stylist, Grounded LLM Adapter & Voice Tap-to-Talk / TTS *(Implemented)*
- Delivered persistent `StylingConversation` threads, deterministic constraint resolution, surfaced `alternatives` inspection in `outfits.tsx`, hosted OpenAI adapter (`llmStylingService.js`) with strict `Garment._id` grounding and automatic deterministic fallback, and Tap-to-Talk voice recording (`expo-audio`) + Gemini transcription (`POST /api/assistant/transcribe`, `audioTranscriptionService.js`) + voice-only spoken TTS (`expo-speech`, detailed in **Section J**).

### Stage 3: Visual Outfit Style Check *(Implemented & Live Backend Smoke-Tested)*
- Delivered `POST /api/outfits/style-check` with dual unchecked session confirmations, transient RAM validation, Google Gemini integration (`visionStylingService.js`, code default `gemini-2.5-flash`; `backend/.env` configured as `GEMINI_VISION_MODEL=gemini-3.5-flash-lite` after `gemini-2.5-flash` returned HTTP `404` in Task 16), clothing-only validation, and deterministic `metadata-fallback-review` (detailed in **Section K**).

### Stage 4: On-Demand Live Shopping Integration *(Implemented & Live Backend Smoke-Tested)*
- Delivered explicit on-demand SerpApi Google Shopping integration (`ShoppingMissingItemRow.tsx`, `frontend/src/utils/shopping.ts`, `vybeApi.ts`, `POST /api/shopping/products`, `shoppingController.js`, `shoppingRoutes.js`, `catalogProviderService.js`, `shoppingService.js`) with URL classification, INR-only validation, server-authoritative budget precedence, bounded caching, rate limiting, safe diagnostics, and Indian retailer fallback links (detailed in **Section L**). Verified in mocked unit tests and Task 16 live backend smoke testing.

### Deferred / Future Scope *(Not Implemented)*
- **Gender-Aware Shopping Personalization:** Tailoring shopping search queries and product filtering by the user's gender using authenticated user registration/profile gender metadata (once user authentication & profile gender fields are added). Current Stage 4 shopping searches are not gender-filtered.
- **Additional Shopping Providers & Affiliate Networks:** No other commerce APIs or affiliate integrations are connected beyond SerpApi Google Shopping + static retailer search links.
- **Production Multi-User Auth & Automated Cloud Media Deletion:** Multi-user JWT/OAuth registration (`userContext.js`) and automated `cloudinary.uploader.destroy()` cleanup on garment delete remain deferred.

---

## J. Stage 2 Implementation Notes — Hosted AI Stylist & Voice Interaction

### J.1 Hosted LLM Adapter & Authoritative Grounding
- **Backend Adapter:** Implemented in `backend/src/services/llmStylingService.js` using the official `openai` Node SDK (`client.responses.create` with strict `json_schema` outputs).
- **Configured vs. Fallback Behavior:** Requires `OPENAI_API_KEY` (and optional `OPENAI_STYLING_MODEL`, defaulting to `gpt-5.4-mini`) in `backend/.env` exclusively—never exposed to `frontend/.env` or `EXPO_PUBLIC_*`. When `OPENAI_API_KEY` is unset (as in the current local `backend/.env`), timed out (`12s`), rate-limited (`20 req/min/userId`), or returns invalid/ungrounded output, `assistantService.js` automatically falls back to deterministic rule parsing and template replies (`aiMode: 'deterministic'` / `'deterministic-fallback'`). Live OpenAI API responses require a configured backend `OPENAI_API_KEY`.
- **Hard Grounding Invariants:** Unknown or hallucinated `Garment._id` values are stripped at intent validation (`validateStructuredIntent`) and rejected during reply validation (`validateGroundedReply`). Claims of permanently saving profile preferences outside explicit Profile/Feedback actions are blocked. Deterministic suitability, personalization bounds (`-15..+10`), rejection memory, core-combination diversity, and shopping gap guidance remain authoritative.

### J.2 Voice Input (Tap-to-Talk) & Spoken Reply Playback (TTS)
- **Status:** **Implemented** `[VERIFIED IMPLEMENTATION · AUTOMATED TEST VERIFIED]` (`backend/tests/audioTranscription.test.js` `9/9`, `frontend/tests/voiceAssistant.test.mjs` `8/8`, Task 16 live backend `/api/assistant/transcribe` smoke check `200 OK`, and `8/8` Samsung Galaxy A34 5G Expo Go checks user-confirmed).
- **Capture & Cleanup (`outfits.tsx`, `voiceAssistant.ts`):** Uses `expo-audio` (`RecordingPresets.HIGH_QUALITY`) enforcing `MIN_VOICE_RECORDING_MS = 450`, `MAX_VOICE_RECORDING_MS = 45_000`, and `MAX_VOICE_AUDIO_BYTES = 4 MB`. Handles microphone permission denial gracefully with fallback to typed input, deletes temp OS audio recordings on `finally`, Cancel, mode switch, and screen blur (`useFocusEffect` cleanup), and speaks only voice-initiated Stylist replies via `expo-speech` (`MAX_TTS_INPUT_CHARS = 3500`, stopping overlapping speech and providing a `"Speaking · Stop"` control).
- **Backend Transcription (`assistantRoutes.js`, `audioTranscriptionService.js`):** Accepts ephemeral multipart `audio` (`<= 4 MB`, RAM-only Multer, canonical MIME allowlist, empty/corrupt zero-filled rejection, `15 req/min/userId` rate limit, `15s` timeout) and sends inline audio to Gemini `generateContent` (`GEMINI_AUDIO_MODEL`, defaulting to `gemini-3.5-flash-lite`), returning sanitized `[vybe:voice]` failure codes on upstream errors or silent speech (`422 NO_SPEECH_DETECTED`).

### J.3 Cost, Privacy & Platform Setup Notes
- **Cost Controls:** Trivial preset chips (`"Suggest another option"`, explicit occasion buttons) skip LLM intent calls; wardrobe context is bounded to compact metadata summaries (up to 60 garments, last 6 conversation turns, last 5 worn history summaries).
- **Expo Go Runtime:** `frontend/app.json` declares only standard Expo Router and Splash Screen plugins (`expo-dev-client` is not required; `expo-audio` and `expo-speech` run directly in standard Expo Go, though explicit native plugin entries/usage descriptions in `app.json` should be added before standalone EAS/native production builds).

---

## K. Stage 3 Implementation Notes — Visual Style Check (Gemini Vision + Privacy Gates)

### K.1 Hosted Gemini Vision Adapter & Grounded Provenance
- **Backend Adapter:** Implemented in `backend/src/services/visionStylingService.js` using Node's native `fetch` against `generativelanguage.googleapis.com/v1beta/models/${GEMINI_VISION_MODEL}:generateContent` (code default `gemini-2.5-flash`; overridden in `backend/.env` to `GEMINI_VISION_MODEL=gemini-3.5-flash-lite` after `gemini-2.5-flash` returned HTTP `404` during Task 16 live smoke testing; `VISION_TIMEOUT_MS` default `15000ms`, `GEMINI_API_KEY` backend-only with `x-goog-api-key` header).
- **Transient VYBE Storage:** `imageUpload.single('image')` (`5 MB` max, JPEG/PNG/WebP) holds uploaded Style Check photos solely in server RAM during request execution and validates magic bytes (`FF D8 FF`, `89 50 4E 47`, `RIFF....WEBP`) before external transmission. Style Check photos are never written to disk, Cloudinary, or MongoDB.
- **Standalone & Linked Modes:** `POST /api/outfits/style-check` supports linked outfits (`garmentIds[]` scoped by `req.userId`) and standalone clothing photos (`garmentIds: []`) launched via **Check a New Outfit Photo** in `frontend/src/app/(tabs)/outfits.tsx`.

### K.2 Session Consent, Non-Personal Attestation & Provider Disclosure
- **Dual Privacy Gates:** VYBE never transmits an image unless both session confirmations are explicitly checked (`photoConsentGranted === true` and `nonPersonalImageConfirmed === true`). Checkboxes start unchecked and reset on photo change, modal close, new session start, and submission; no persistent `UserProfile` consent setting is stored.
- **User Attestation Boundary:** The non-personal clothing image checkbox is a user attestation restricting uploads to flat-lay, mannequin, or garment product photos without identifiable people or sensitive information—VYBE does not perform automated identity detection and cannot technically verify image contents.
- **Provider Retention Disclosure:** On Google Gemini API Free Tier, submitted images and context may be used by Google to improve products and may undergo human review under Google's terms; VYBE does not claim provider-side immediate deletion or zero retention.

### K.3 Clothing-Only Validation, Fallback & Known Limitations
- **Schema & Safety Enforcement:** `validateAndNormalizeVisionResult` rejects malformed JSON, out-of-range scores, invalid array/field types, or personal-appearance/body/skin-tone/facial/identity commentary. Unseen or cropped details are surfaced in `unobservableDetails[]`.
- **Metadata Fallback & Sanitized Logging:** Declining either checkbox, missing `GEMINI_API_KEY`, invalid/corrupt images, timeouts, rate limits (`10 req/min/userId` + HTTP `429`), HTTP `4xx/5xx`, or validation failures fall back cleanly to `metadata-fallback-review` (`visualAnalysisPerformed: false`), displaying **Metadata-Based Review — Visual AI Analysis Not Performed**. Logs record only controlled error codes (`VISION_TIMEOUT`, `VISION_RATE_LIMITED`, `VISION_PROVIDER_ERROR`, `VISION_INVALID_RESPONSE`, `VISION_INVALID_IMAGE`, `VISION_NOT_CONFIGURED`, `VISION_CONSENT_REQUIRED`, `STYLE_CHECK_INTERNAL_ERROR`) with zero image, credential, or note leakage.
- **Known Limitations & Provider Dependencies:** External visual analysis depends on backend `GEMINI_API_KEY` availability, internet connectivity, and Google Gemini Free Tier quota ceilings (RPM/TPM/RPD). Non-personal image compliance relies on user attestation (`nonPersonalImageConfirmed`); Stage 3 functionality has been verified both in offline mocked unit tests and physically on a Samsung Galaxy A34 5G running Expo Go.

---

## L. Stage 4 Implementation Notes — Live Shopping Integration (On-Demand SerpApi)

### L.1 Architecture, Endpoints & On-Demand Trigger Rules
- **Backend Route & Controller:** Exposed at `POST /api/shopping/products` via `backend/src/routes/shoppingRoutes.js` and `backend/src/controllers/shoppingController.js`. Requires non-empty `req.userId` (`HTTP 401 AUTHENTICATION_REQUIRED` when missing) and validates `slot`, optional plain-text `label` (`<= 80` chars, blocks URLs/search operators), `occasion`, and `pairedColors` (`<= 4` clean color tokens).
- **Provider Adapter (`backend/src/services/catalogProviderService.js`):** Queries `https://serpapi.com/search` with `engine=google_shopping`, `gl=in`, `google_domain=google.co.in`, `hl=en`, `direct_link=true`, and optional `min_price`/`max_price` derived strictly from the server-resolved budget.
- **Frontend UI (`ShoppingMissingItemRow.tsx`, `frontend/src/utils/shopping.ts`, `vybeApi.ts`):** Integrated directly into `OutfitRecommendationCard.tsx` (across Generate Outfits, AI Stylist primary & `ALTERNATIVE OPTIONS` cards, and Saved Looks). Live lookups run **only** when the user explicitly taps **Find Products** (or **Refresh Product Search** / **Retry Search**); synchronous `inFlightRef` locking and button disablement prevent duplicate rapid-tap requests. Outfit generation, AI Stylist turns, and Saved Looks reloads never auto-trigger SerpApi.
- **Non-Persistence & Saved Looks (`outfitController.js`, `outfits.tsx`):** Provider products and volatile prices live only in ephemeral component state and backend RAM cache—never persisted in MongoDB or `AsyncStorage`. `saveOutfit` stores compact `Outfit.missingItems[]` (`slot`, `label`, `reason`, `priority`); on `GET /api/outfits` reload, `getSavedOutfits` restores static budget labels, buying tips, and verified search links offline (`catalogFetcher: null`) using the user's current `UserProfile` budget, while `mapSavedOutfitToRecommendation` assigns `saved-${_id}` keys so Saved Looks retain independent lookup state. Live shopping lookups execute only when explicitly tapped.

### L.2 Configuration & Credential Handling
- **Backend Environment Variables (`backend/.env`):**
  - `SHOPPING_PROVIDER=serpapi` (defaults to `serpapi`; unsupported values safely disable live lookups with `SHOPPING_NOT_CONFIGURED`).
  - `SERPAPI_API_KEY` (required for live SerpApi calls; unset/blank keys safely disable outbound `fetch` calls cleanly with zero errors).
  - `SHOPPING_TIMEOUT_MS` (optional timeout in ms, clamped `1000–30000`, default `8000`).
- **Security Rules:** `SERPAPI_API_KEY` must remain backend-only, must never be exposed via `frontend/.env` or `EXPO_PUBLIC_*`, and must never be printed in documentation, responses, or logs. Restart the backend server after editing environment configuration so changes take effect.

### L.3 Budget Precedence, Validation & Link Safety
- **Server-Authoritative Budget Precedence:** `resolveEffectiveBudget` evaluates `categoryBudgetsInr[slot]` **>** `overallBudgetInr` **>** `budgetPreference` using the authenticated user's `UserProfile`. Client-supplied `userId` or budget overrides are ignored.
- **Strict Product & INR Normalization (`backend/src/services/shoppingService.js`):**
  - Only explicit INR strings (`₹`, `INR`, `Rs.`) and positive numbers produce numeric `priceInr`; foreign currencies, ranges, and zero/negative values stay `priceAvailable: false`.
  - Within-budget results (`products[]`) render separately from `aboveBudgetAlternatives[]` (which show `exceedsBudgetByInr`).
  - Category relevance and negative-keyword checks filter out mismatches/accessories (e.g., socks or shoe care on a footwear query); missing brands remain `null`, rating/reviews display only when returned, missing/broken images render the `"hanger"` placeholder fallback, and no stock, size, or guaranteed-price claims are fabricated.
  - Both backend (`validateAndClassifyShoppingUrl`) and frontend (`isSafeHttpsExternalUrl`, `deriveProductLinkPresentation`) validate `https://` URLs with no credentials and strictly distinguish verified merchant product pages (`direct_product` -> **DIRECT MERCHANT PAGE**) from Google Shopping comparison/search URLs (`search_link` -> **GOOGLE SHOPPING / LISTING**), opening links via `Linking.canOpenURL` / `Linking.openURL`.

### L.4 Caching, Rate Limiting, Diagnostics & Fallback Behavior
- **Process-Local Cache & Deduplication:** `catalogProviderService.js` maintains an in-memory **6-hour TTL** (`SHOPPING_CACHE_TTL_MS`), maximum **200-entry** bounded LRU cache (`SHOPPING_CACHE_MAX_ENTRIES`) keyed by normalized provider, query, India locale, and budget range, plus simultaneous `inFlightRequests` deduplication. Both cache and rate-limit state are process-local and reset on backend restart.
- **Per-User Rate Limit:** Enforces **15 requests per minute per `userId`** via `createUserWindowRateLimiter`, returning `HTTP 429` (`SHOPPING_RATE_LIMITED`) with verified retailer `searchLinks` preserved.
- **Zero-Result vs. Error Diagnostics:** Recognized HTTP `200` empty-results payloads (e.g., `"Google hasn't returned any results for this query."`) are logged with `errorCategory: 'empty_provider_results'` and returned cleanly as `integrationStatus: 'configured'`, `products: []` instead of unavailable failures. Auth/quota/unknown HTTP `200` errors log `errorCategory: 'provider_error_payload'`, and `fetch` exceptions log sanitized `errorName`, bounded `errorCode` (e.g., `ENOTFOUND`, `ECONNREFUSED`, `ECONNRESET`, `ETIMEDOUT`), and controlled `errorCategory` (`dns_error`, `tls_error`, `network_error`, `request_timeout`) without leaking API keys, full request URLs, or raw upstream messages.
- **Fallback Links & Deferred Scope:** Verified Indian retailer search links (**Amazon India**, **Flipkart**, **Myntra**, **Ajio**) remain available across loading, empty, `not_configured`, `unavailable`, `429` rate-limit, `401` auth, and retryable error states. Gender-aware shopping personalization (using future authenticated user registration/profile gender metadata) is explicitly deferred and not implemented in Stage 4.

---

## M. Unified Academic & Engineering Evidence Index

| Evidence Domain | Key Artifacts & Documentation | Verification Classification |
| :--- | :--- | :--- |
| **System Architecture & SRS Baseline** | [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md), [`docs/VYBE_SRS_Addendum.md`](./VYBE_SRS_Addendum.md), [`docs/VYBE_Academic_Final_Gap_Reconciliation.md`](./VYBE_Academic_Final_Gap_Reconciliation.md) | Documentation & Artifact Audit |
| **Classifier Provenance, Task 14 Eval & API Tests** | [`docs/VYBE_Classifier_Reproducibility_and_Provenance_Audit.md`](./VYBE_Classifier_Reproducibility_and_Provenance_Audit.md), [`ai-service/models/clothing-classifier/README.md`](../ai-service/models/clothing-classifier/README.md), [`ai-service/evaluate.py`](../ai-service/evaluate.py), [`ai-service/tests/test_evaluate.py`](../ai-service/tests/test_evaluate.py), [`ai-service/tests/test_api.py`](../ai-service/tests/test_api.py) | `10/10` Python unit/API tests (`AUTOMATED TEST VERIFIED`) · Task 14 offline CC0 eval (`87.14%` acc, `0.8259` F1, `0.3298` ECE on `2,892` non-machine-labelled images; `758` unreviewed sweater items excluded) · `89.33%` / `0.8927` (`HISTORICAL CLASSIFIER RESULTS` — un-reproduced) |
| **Synthetic Recommendation Benchmark** | [`backend/benchmarks/recommendationBenchmark.js`](../backend/benchmarks/recommendationBenchmark.js), [`personas.fixtures.js`](../backend/benchmarks/personas.fixtures.js), [`recommendation_benchmark_results.json`](../backend/benchmarks/results/recommendation_benchmark_results.json), [`recommendation_benchmark_summary.csv`](../backend/benchmarks/results/recommendation_benchmark_summary.csv), [`backend/tests/benchmark.test.js`](../backend/tests/benchmark.test.js) | `SYNTHETIC EVALUATION` (`8` personas, `20` scenarios; `12/12` benchmark tests pass) |
| **Core Backend, Voice & UI/Shopping Tests** | [`backend/tests/recommendation.test.js`](../backend/tests/recommendation.test.js), [`conversation.test.js`](../backend/tests/conversation.test.js), [`audioTranscription.test.js`](../backend/tests/audioTranscription.test.js), [`shopping.test.js`](../backend/tests/shopping.test.js), [`shoppingProvider.test.js`](../backend/tests/shoppingProvider.test.js), [`frontend/tests/shoppingUi.test.mjs`](../frontend/tests/shoppingUi.test.mjs), [`frontend/tests/voiceAssistant.test.mjs`](../frontend/tests/voiceAssistant.test.mjs) | `AUTOMATED TEST VERIFIED` (`117/117` backend tests, `15/15` frontend tests, `tsc --noEmit` exit `0`, `EXPO_NO_TELEMETRY=1 npm run lint` / `eslint src` exit `0`) |
| **Pilot Protocol (`A12`/`B11`), Consent, Operations & Dry Run** | [`VYBE_Pilot_Study_Protocol.md`](./VYBE_Pilot_Study_Protocol.md), [`VYBE_Participant_Information_and_Consent.md`](./VYBE_Participant_Information_and_Consent.md), [`VYBE_Pilot_Evaluation_Questionnaire.md`](./VYBE_Pilot_Evaluation_Questionnaire.md), [`VYBE_Pilot_Data_Collection_Template.csv`](./VYBE_Pilot_Data_Collection_Template.csv), [`VYBE_Pilot_Data_Dictionary.md`](./VYBE_Pilot_Data_Dictionary.md), [`VYBE_Pilot_Operations_and_Cleanup_Runbook.md`](./VYBE_Pilot_Operations_and_Cleanup_Runbook.md), [`VYBE_Pilot_Researcher_Session_Checklist.md`](./VYBE_Pilot_Researcher_Session_Checklist.md), [`VYBE_Pilot_Operational_Dry_Run.md`](./VYBE_Pilot_Operational_Dry_Run.md), [`VYBE_Pilot_Operational_Dry_Run_Execution_Report.md`](./VYBE_Pilot_Operational_Dry_Run_Execution_Report.md) | Tabletop verified (`13` PASS, `0` FAIL, `4` live infra checks `BLOCKED`); live `Gates 1–7` & peer pilot **`EMPIRICAL EVALUATION PENDING`** |

---

## N. Unified Pre-Viva Academic Summary

1. **Problem & Objective:** Personal digital wardrobes often fail when recommendations invent non-owned clothing, ignore occasion/color rules, repeat worn or disliked outfits, or blur what users own versus what they need to buy. **VYBE AI Wardrobe Intelligence** solves this by grounding every recommendation strictly in the user's actual wardrobe across 9 occasions (`Casual`, `College`, `Office`, `Formal`, `Party`, `Wedding`, `Interview`, `Gym`, `Other`) while transparently surfacing missing wardrobe pieces and assistive shopping guidance.
2. **System Architecture & Tech Stack:** Three-tier modular architecture: React Native + Expo Router mobile app (`frontend/`, TypeScript), Node.js/Express REST API (`backend/`, Mongoose/MongoDB Atlas + Cloudinary), and CPU-only Python FastAPI vision service (`ai-service/`). Optional hosted AI adapters (`OpenAI Responses API` for stylist intent/replies, currently deterministic locally when `OPENAI_API_KEY` is unset; `Google Gemini` `gemini-3.5-flash-lite` configured in `backend/.env` for consent-gated Style Check and Tap-to-Talk voice transcription; `SerpApi Google Shopping` for on-demand INR lookups) sit cleanly behind backend services with deterministic offline fallbacks.
3. **Implemented Features:** Complete wardrobe CRUD & wear tracking, user-cropped AI category suggestion (`Add Clothing`), 9-occasion rule + personalized outfit generation (`Today's Pick`, `Outfits -> Generate`), persistent multi-turn `AI Stylist` with Tap-to-Talk voice recording (`expo-audio`), Gemini transcription & voice-only `expo-speech` TTS, actionable missing-item synthesis & alternative shopping rows, `Saved Looks` with budget-aware reload restoration, `1–5` star ratings & rejection memory, `Profile` preference & INR budget management, and on-demand **Find Products** product search.
4. **AI Classifier Scope:** Single-garment cropped classification (via user-guided `allowsEditing: true` cropping — **not** instance segmentation) running local offline `ViTForImageClassification` (`google/vit-base-patch16-224-in21k`, `224 × 224` RGB) across 6 classes (`pants -> trousers`, `shirt`, `shoes`, `shorts`, `sweater`, `top -> t-shirt`) with `CONFIDENCE_THRESHOLD = 0.65` and forced `manual_selection_required: true` for `top` or uncertain predictions.
5. **Recommendation Engine & Personalization:** Deterministic rule candidate scoring (`0–90` normalized base, `<= 72` cap on `Closest Available` fallbacks) combined with bounded personalization (`-15` to `+10` across favorite/disliked colors, styles, occasions, learned signals, and `-8` recent-wear penalty) plus `PreferenceFeedback` rejected-combination suppression and core-outfit diversity. Final scores stay bounded `0–100`.
6. **Shopping Integration:** Strictly on-demand live lookup triggered only by explicit tap on **Find Products** (`POST /api/shopping/products`), server-authoritative INR budget precedence (`category > overall > tier`), strict `https://` direct-vs-listing classification, `6h`/`200`-entry RAM cache, `15 req/min/userId` rate limiting, zero persistence of live provider results, and verified Amazon India / Flipkart / Myntra / Ajio fallback links.
7. **Privacy & Consent Controls:** Style-check photos stay transiently in backend RAM (never written to disk/Cloudinary/MongoDB) and require two explicit unchecked session confirmations (`photoConsentGranted` & `nonPersonalImageConfirmed`); FastAPI `/predict` processes garment bytes in memory only; uploaded wardrobe garments store only Cloudinary URLs (`vybe/garments`). Operational gaps (lack of automatic Cloudinary deletion on `DELETE /api/garments/:id` and prototype `'default-vybe-user'` sharing) are explicitly disclosed in consent forms and mitigated by sequential non-prod cleanup procedures (`Task 7`).
8. **Testing & Evaluation Evidence (Strictly Separated):**
   - *Automated Software Tests (Offline/Mocked):* `117/117` backend mocked tests (14 files), `10/10` Python AI-service tests (`test_api.py` + `test_evaluate.py`), `15/15` frontend unit/contract tests (`shoppingUi.test.mjs` + `voiceAssistant.test.mjs`), `tsc --noEmit` (`0` errors), and `EXPO_NO_TELEMETRY=1 npm run lint` / `eslint src` (`0` errors).
   - *Live Backend Smoke & Physical Device Confirmation (Tasks 16–17):* Live backend smoke check passed (`200`/`201`) across `ai-service`, MongoDB Atlas, Cloudinary upload/cleanup, Gemini Vision Style Check (`gemini-3.5-flash-lite`), SerpApi shopping, and Gemini Voice Transcription (`/api/assistant/transcribe`); all `8/8` physical Samsung Galaxy A34 5G Expo Go demonstration checks are recorded as **passed per user confirmation** (no fabricated device logs or independent device instrumentation claimed).
   - *Synthetic Benchmark:* `recommendationBenchmark.js` (`8` synthetic personas, `20` scenarios) shows `Full-VYBE` achieving `100%` rejection avoidance on eligible non-fallback scenarios vs `73.33%` `Rule-Only`.
   - *Task 14 Controlled Classifier Evaluation & Historical Baseline:* Task 14 offline evaluation on `2,892` non-machine-labelled CC0 images recorded `87.14%` accuracy, `0.8259` macro-F1, and `0.3298` ECE (`180` human-calibrated sweater items; `758` unreviewed screening candidates retained offline with machine metadata only and excluded from evaluation). Pre-archive `final_test_results.json` (`89.33%` accuracy, `0.8927` macro-F1 on `1,200` crops) remains cited strictly as un-reproduced historical output (`GAP-01..05`).
   - *Pending Human Pilot:* Formal `A12`/`B11` human pilot evaluation remains `EMPIRICAL EVALUATION PENDING` / `BLOCKED` (`0` participant rows) pending supervisor sign-off and live `Gates 1–7`.
9. **Known Limitations:** Closed-world 6-class ViT (requires user correction for subclasses like `Jeans`, `Blazer`, `Hoodie`); missing historical training notebook/dataset manifests (`GAP-01..05`); unreviewed `758` sweater-candidate subset excluded from ground truth; prototype single-user mobile header (`default-vybe-user`); manual Cloudinary asset deletion required; no gender-aware shopping yet; `OPENAI_API_KEY` unset locally (deterministic stylist mode); hardcoded `dns.setServers(['8.8.8.8'])` in `backend/src/index.js`; `app.json` omits standalone native audio/picker plugins (Expo Go unaffected); `add.tsx` hides exact `< 0.65` numeric confidence on screen.
10. **Future Work:** Execute live non-production `Gates 1–7` dry run + approved `N = 8–12` pilot (`A12`/`B11`); complete human review of remaining `758` sweater candidates for dataset sealing (or repeat curated training under `Task 8` protocol); add JWT/OAuth (`x-user-id`), automated Cloudinary `public_id` + `destroy()` cascade cleanup, `app.json` native plugins for standalone builds, and gender-aware shopping filters.



