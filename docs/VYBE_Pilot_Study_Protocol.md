# VYBE AI Wardrobe Intelligence — Pilot Study Protocol (A12 / B11 Preparation)

**Document Status:** Study Preparation Draft (Pending Supervisor / Institutional Approval)  
**Academic Scope:** Task 5 — Pilot Study Protocol & Evaluation Preparation (Requirements A12 / B11)  
**Target System:** `VYBE-AI-Wardrobe` (React Native Expo Mobile Client + Express/MongoDB Backend + CPU ViT FastAPI Service)  
**Created:** November 30, 2026  

> [!IMPORTANT]
> **Preparation-Only Notice:** This document prepares the methodology, ethical safeguards, instruments, and analysis plan for a future college pilot study. **No participants have been recruited, no real user data has been collected, no synthetic benchmark data is represented as human data, and institutional/faculty ethics approval has not yet been granted.** Do not commence recruitment until supervisor sign-off is obtained.

---

## 1. Study Objective & Academic Requirements Mapping

The goal of this pilot study is to conduct a controlled, small-scale **real-user evaluation** of VYBE's deployed workflows across three dimensions:
1. **Part A — Clothing Classification Workflow:** User-guided single-garment cropping, six-class Vision Transformer (ViT) category prediction, confidence threshold (`0.65`) and forced manual review (`top`), user category correction, and usability.
2. **Part B — Outfit Recommendation & Gap Workflow:** Wardrobe-grounded outfit generation across supported occasions, perceived occasion suitability, color coordination, compatibility, explanation clarity, like/rejection feedback, and usefulness of suggested missing items.
3. **Part C — Overall Application Usability:** Onboarding/upload ease, navigation clarity, task completion rates/times, perceived usefulness, overall satisfaction, and friction points.

### Academic & SRS Traceability Matrix

*Note: External rubric identifiers **A12** and **B11** come from the project's academic evaluation rubric and are not explicitly defined inline inside [`docs/VYBE_SRS_Addendum.md`](./VYBE_SRS_Addendum.md). The table below maps pilot activities to both the requested A12/B11 academic deliverables and the verified in-repository VYBE SRS specifications.*

| Pilot Activity | Academic Scope | Verified In-Repository Specification & Code Paths |
| :--- | :--- | :--- |
| **User-guided garment cropping, 6-class ViT inference, `0.65` confidence gating, manual selection/correction & usability** | **A12** (Empirical Classification & Human-in-the-Loop Validation) | [`ai-service/README.md`](../ai-service/README.md), [`ai-service/models/clothing-classifier/README.md`](../ai-service/models/clothing-classifier/README.md), [`ai-service/main.py`](../ai-service/main.py), [`frontend/src/app/(tabs)/add.tsx`](../frontend/src/app/%28tabs%29/add.tsx) (`allowsEditing: true`, `AI_CONFIDENCE_THRESHOLD = 0.65`) |
| **Wardrobe-grounded outfit generation, occasion suitability, color harmony, feedback/rejection & missing-item evaluation** | **B11** (Empirical Recommendation Quality, Personalization & Gap Utility) | [`docs/VYBE_SRS_Addendum.md`](./VYBE_SRS_Addendum.md) (`FR-001`, `FR-002`, `FR-003`, `FR-006`, `FR-008`, `FR-010`), [`backend/src/services/recommendationEngine.js`](../backend/src/services/recommendationEngine.js), [`backend/src/services/personalizationService.js`](../backend/src/services/personalizationService.js), [`frontend/src/app/(tabs)/outfits.tsx`](../frontend/src/app/%28tabs%29/outfits.tsx) |
| **End-to-end mobile UX, onboarding, understandability & fallback resilience** | Supports **A12 / B11** & SRS Usability/Acceptance | [`docs/VYBE_SRS_Addendum.md`](./VYBE_SRS_Addendum.md) (`Section D Non-Functional Requirements`, `Section G Fallbacks`, `Section H.2 Manual Physical Device Verification`), [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) |

---

## 2. System Boundaries Evaluated in This Pilot

To ensure honest reporting, the pilot explicitly respects VYBE's real architectural boundaries:

### 2.1 Clothing Classification Scope (Not Instance Segmentation & No Out-of-Taxonomy Detector)
- VYBE performs **user-guided single-garment cropping followed by 6-class image classification**, **not instance segmentation or object detection**.
- The deployed model produces **no pixel-level segmentation masks, bounding boxes, IoU scores, or mask AP**.
- **Closed-World 6-Class Behavior (No Out-of-Taxonomy Detector):** VYBE has **no separate out-of-taxonomy detector**. Every cropped image goes through the 6-class softmax (`0: pants -> trousers`, `1: shirt -> shirt`, `2: shoes -> shoes`, `3: shorts -> shorts`, `4: sweater -> sweater`, `5: top -> t-shirt`), so garments outside those 6 classes (`Jeans`, `Trackpants`, `Joggers`, `Blazer`, `Jacket`, `Coat`, `Formal Shoes`, `Traditional`, `Tie`, `Watch`, `Accessories`, `Hoodie`, `Other`) are still mapped to one of the 6 softmax logits and only flag `manual_selection_required: true` if softmax confidence falls `< 0.65` or the predicted class is `top`. Users must verify and manually override inaccurate or generic suggestions across the 20 options in `WARDROBE_CATEGORIES`.
- **UI Readout Observability Constraint (`add.tsx`):** When `confidence >= 0.65` (including `top`), `add.tsx` displays the rounded percentage (`Math.round(confidence * 100)%`) and formatted category; however, when `confidence < 0.65`, `add.tsx` displays only *"AI suggestion is uncertain. Please select the category manually."* without rendering numeric confidence or `model_label` on screen. Therefore, exact float `confidence` and raw `model_label` on low-confidence trials can only be recorded if read from local `/api/ai/predict` proxy traffic; otherwise record `BELOW_0.65_UI_HIDDEN` cleanly without guessing.

### 2.2 Outfit Recommendation Engine & External-Call Scope
- Core pilot Part A (`Add Clothing`) and Part B (`Outfits -> Generate` tab) use **zero external generative AI or shopping APIs**: `ai-service/main.py` executes locally on CPU (`local_files_only=True`), and `GET /api/outfits/recommend` executes deterministic `recommendationEngine.js` + `personalizationService.js` + offline `catalogFetcher: null` guidance against MongoDB.
- To prevent unconsented external API transmissions during core pilot testing, facilitators must keep sessions within `Add Clothing`, `Profile`, `Wardrobe`, and `Outfits -> Generate` (do **not** trigger `AI Stylist` with `OPENAI_API_KEY`, `Style Check` photo uploads, or `Find Products` SerpApi lookups during core Part A–C trials).

---

## 3. Participant, Recruitment & Governance Protocol

### 3.1 Required Approvals Before Recruitment
**Institutional ethics clearance is NOT assumed.** Before recruiting any participant or storing any session record, the student team must obtain written sign-off from:
1. **Faculty Project Supervisor / Guide:** Approval of the study protocol, task script, test wardrobe seed policy, and privacy/cleanup plan.
2. **Departmental / Institutional Ethics Review (as applicable):** Submission of the Participant Information Sheet and Informed Consent Form under undergraduate final-year project human-evaluation guidelines to confirm exemption or formal approval.

### 3.2 Sample Size & Recruitment Rationale
- **Proposed Sample Size:** **`N = 8–12` adult participants** (with an exploratory minimum target of `8` completed sessions).
- **Explicit Rationale Label:** This is a **proposed exploratory pilot sample**, *not* a statistically powered sample for inferential hypothesis testing or general-population generalization. In usability and early-stage interactive AI evaluation, 8–12 participants is practical for a college final-year project to surface major UI friction, taxonomy confusion, crop difficulties, and directional feedback trends before any larger study.
- **Target Trial Volume:** Each participant evaluates `6–8` clothing images in Part A (~`48–96` total crops across `N = 8–12`) and `3` occasion scenarios in Part B (~`24–36` recommendation evaluations). Exact actual completed counts determine every metric denominator.
- **Recruitment Approach:** Voluntary invitation among fellow college students and peers following supervisor approval. Participation must have **no academic grade impact, financial coercion, or social pressure**.

### 3.3 Inclusion & Exclusion Criteria
- **Inclusion Criteria:**
  - Aged `18` years or older.
  - Able to read and understand VYBE's English mobile interface labels and consent sheet.
  - Willing to interact with VYBE on a supervised research test device running Expo Go (or bring `4–6` pre-captured **clothing-only** garment photos on a flat surface/hanger with zero identifiable people).
- **Exclusion Criteria:**
  - Individuals under `18` years of age.
  - Project team members or contributors who implemented VYBE's rules/classifier (to reduce insider bias).
  - Unwillingness to provide informed consent, or attempt to upload personal/face/body photographs instead of clothing-only images.

### 3.4 Single-Session Testing Sequence (`~35–45 Minutes`) & Shared Default User Limitation

> [!WARNING]
> **Actual Code Limitation (`vybeApi.ts` vs. `userContext.js`):** Although the backend supports header-based `x-user-id` scoping, the unmodified mobile client (`frontend/src/services/vybeApi.ts`) does **not** transmit `x-user-id` and always operates under `DEFAULT_USER_ID = 'default-vybe-user'`. Because this pilot does not modify production code, sessions must be conducted **sequentially by a single facilitator in a dedicated test MongoDB environment** where `default-vybe-user` collections (`garments`, `outfits`, `wearhistories`, `preferencefeedbacks`, `stylingconversations`, `userprofiles`) are reset/re-seeded between participants—never concurrently across multiple participants sharing one live database. See [`docs/VYBE_Pilot_Operations_and_Cleanup_Runbook.md`](./VYBE_Pilot_Operations_and_Cleanup_Runbook.md) for the full operational procedure.

| Step | Est. Time | Protocol Activity |
| :--- | :--- | :--- |
| **1. Briefing & Consent** | `5 min` | Provide [`VYBE_Participant_Information_and_Consent.md`](./VYBE_Participant_Information_and_Consent.md). Answer questions, obtain signed consent, assign sequential **pseudonymous** study code (`P01..P12`). *(Signed consent forms are filed separately with zero cross-reference table.)* |
| **2. Profile Onboarding** | `5 min` | Open `Profile` tab (`profile.tsx`). **Keep Display Name as `'VYBE Stylist Demo'` (never type participant's real name).** Configure sample styles, favorite/disliked colors, occasions, budget tier, and preferred season. Researcher records onboarding clarity/time on `OBS-1`. |
| **3. Part A — Clothing Classification Tasks (`C1–C4`)** | `12–15 min` | Participant opens `Add Clothing` (`add.tsx`) and uploads **`6–8` clothing-only items** (using standardized tabletop/flat-lay garments and optional participant-brought clothing-only photos):<br>• At least 4 items inside the 6-class taxonomy (`Shirt`, `T-shirt`/`Top`, `Trousers`, `Shoes`, `Shorts`, `Sweater`) to test confident vs. `top` manual-review behavior.<br>• At least 2 items outside the 6-class head (`Jeans`, `Jacket`, `Blazer`, `Hoodie`) or a tight/angled crop to test manual correction before saving.<br>Researcher logs objective outputs (`model_label`/confidence where visible or `BELOW_0.65_UI_HIDDEN`), manual edits, and times; participant answers classification questions. |
| **4. Part B — Outfit Recommendation Tasks (`R1–R3`)** | `10–12 min` | Using uploaded items (supplemented where needed by a disclosed clean starter set restored for each session inside the test `default-vybe-user` DB so multi-slot looks generate cleanly across occasions, including at least one occasion lacking an ideal item such as `Formal`/`Office` without a blazer or formal shoes), participant runs **3 occasion scenarios** in `Outfits -> Generate` (`outfits.tsx`):<br>• `R1`: Everyday / College (`Casual` or `College`).<br>• `R2`: Formal / Office look exposing `Suggested Missing Items`.<br>• `R3`: Interactive feedback (`Like` or `Not for me`, star rating + reason chips, or `Save Look`) followed by regenerating outfits.<br>Participant rates each recommendation immediately after inspection. |
| **5. Part C — Overall Usability & Debrief** | `5–8 min` | Participant completes Overall Usability & Satisfaction questionnaire (`U1–U8`) and open-ended debrief questions (`U9–U11`). |
| **6. Manual Admin Teardown & Retention Cleanup** | `5 min` | Verify CSV entries contain zero PII/URLs. Note actual VYBE code behavior: tapping **Delete** in the app (`DELETE /api/garments/:id`) removes **only** the MongoDB `Garment` doc and **does NOT delete images from Cloudinary** (`vybe/garments` has no stored `public_id` or `cloudinary.uploader.destroy` call). Admin must follow [`VYBE_Pilot_Operations_and_Cleanup_Runbook.md`](./VYBE_Pilot_Operations_and_Cleanup_Runbook.md) to clear all 6 MongoDB collections (`garments`, `outfits`, `wearhistories`, `preferencefeedbacks`, `stylingconversations`, `userprofiles`), clear Expo Go / `expo-image` cache on the test phone, and **manually delete session image assets from Cloudinary** within the approved post-session retention window (recommended: within 24 hours). |

---

## 4. Privacy, Pseudonymization & Image-Retention Policy

1. **Terminology — Pseudonymous During Study, De-Identified After Teardown:** Because signed consent sheets, Cloudinary timestamps, and MongoDB test records exist during live sessions, `P01..P12` records are **pseudonymous** (not strictly anonymous) until all session media and MongoDB session documents are purged and signed consent forms remain strictly unlinked.
2. **Zero Unnecessary PII & Safe Profile Input:** Study CSV files and logs **never** record names, emails, student IDs, device serials, MongoDB `_id` values, `UserProfile.userId`, Cloudinary `public_id`, or `imageUrl` links. Participants must leave `Profile -> Display Name` as `'VYBE Stylist Demo'`.
3. **Clothing-Only Photography Policy:** Uploads **must show clothing items alone** on a neutral surface or hanger—zero faces, body contours, mirrors, bystanders, or home backgrounds. Researcher screens every preview before tap-to-upload.
4. **Truthful Cloud Upload & Manual Deletion Disclosure:** `POST /api/upload` uploads images to Cloudinary (`vybe/garments`), and VYBE stores the returned `secure_url` in MongoDB Atlas (`Garment`). App-level garment deletion does **not** trigger Cloudinary deletion and does not cascade-delete `Outfit`, `WearHistory`, or `PreferenceFeedback` history. Therefore, the researcher/admin must execute **verified manual cleanup** of both MongoDB test collections and Cloudinary assets after each session (or on the supervisor-approved post-pilot date).
5. **Voluntary Withdrawal:** Participants may pause, skip any item/question, or withdraw during the session without penalty; if requested, all MongoDB records and Cloudinary photos uploaded during their session are manually purged as soon as practical (within the verified post-session cleanup window). Once data has been aggregated into unlinked summary statistics with zero `P##`-to-name key retained, individual records can no longer be traced back for selective removal.

---

## 5. Metrics & Analysis Plan

### 5.1 Strictly Separated Evidence Tiers
The final academic report will maintain **three strictly separated tables/sections** and will **never** combine them into a composite performance score:

| Evidence Tier | Origin | What It Measures | Never Mixed With |
| :--- | :--- | :--- | :--- |
| **Tier 1: Historical Model Test Baseline** | Existing [`final_test_results.json`](../ai-service/models/clothing-classifier/final_test_results.json) | `89.33%` accuracy (`1,072/1,200`), `0.8927` macro-F1, `0.4909` loss on historical Fashionpedia test crops *(missing training/dataset manifests noted)* | Real participant pilot accuracy or subjective classifier UX scores |
| **Tier 2: Synthetic Recommendation Benchmark** | [`recommendation_benchmark_results.json`](../backend/benchmarks/results/recommendation_benchmark_results.json) & [`summary.csv`](../backend/benchmarks/results/recommendation_benchmark_summary.csv) | Deterministic `SYNTHETIC` comparison across Random, Rule-Only, and Full VYBE over 8 personas / 20 scenarios | Real human satisfaction or suitability ratings |
| **Tier 3: Real-Participant Pilot Results** | Future post-approval execution of this protocol | Empirical mobile crop classification telemetry, real-user suitability/usefulness ratings, and task usability | Tier 1 historical scores or Tier 2 synthetic oracle scores |

### 5.2 Distinction Between Measurement Types
- **Objective Task Outcomes:** ViT predicted label, predicted confidence, `manual_selection_required` flag, user category edit flag, recommendation accept/reject actions, missing-item presence, task success/failure, task duration (seconds).
- **Participant Subjective Ratings:** 5-point Likert ratings for classification helpfulness, occasion suitability, color coordination, compatibility, explanation clarity, missing-item usefulness, and overall usability/satisfaction, plus open-ended text.
- **Researcher Observations:** Categorized friction events, UI misunderstanding notes, offline fallback occurrences, and verbalized difficulties.
> Subjective user helpfulness ratings are **never** reported as classifier accuracy or recommendation oracle precision.

### 5.3 Metric Definitions, Denominators & Missing-Data Rules

#### A. Classification Analysis Plan
| Metric | Formula & Exact Denominator | Notes / Missing-Data Handling |
| :--- | :--- | :--- |
| **Evaluated Images (`N_img_total`, `N_img_valid`)** | `N_img_total`: all upload attempts; `N_img_valid`: attempts returning HTTP 200 ViT prediction (`prediction_available = TRUE`) | Offline/timeout fallbacks (`NA_OFFLINE_FALLBACK`) are counted separately (`N_img_fallback`), never scored as wrong model predictions. |
| **6-Class Subset Accuracy** | `count(predicted_vybe == verified_ground_truth AND in_six_class_taxonomy) / N_six_class_valid` | Evaluated strictly on items whose verified garment type belongs to the 6 trained classes (`Shirt`, `T-shirt`, `Trousers`, `Shoes`, `Shorts`, `Sweater`). |
| **Full-Wardrobe Auto-Match Rate** | `count(predicted_vybe == verified_final_category AND !manual_selection_required) / N_img_valid` | Honestly captures real-world mismatch when users upload non-6-class items (`Jeans`, `Jacket`, `Blazer`, `Hoodie`, etc.). |
| **Per-Class Summary** | Exact `correct_c / count_c` (plus Precision/Recall/F1 only when `count_c >= 5`) | Avoids unstable percentages on `1–4` sample classes. |
| **Confidence Distribution** | Median, IQR, mean, SD, min/max of `ai_confidence` across `N_img_valid` | — |
| **Manual-Review Frequency** | `count(manual_selection_required == TRUE) / N_img_valid` | Reported overall and broken into `confidence < 0.65` vs. `model_label == top`. |
| **User Correction Frequency** | `count(user_changed_category == TRUE) / N_img_valid` (and override rate among auto-suggested items: `/ count(manual_selection_required == FALSE)`) | Distinguishes user correction of confident errors from confirming prompted `manual_selection_required` items. |

#### B. Recommendation Analysis Plan
| Metric | Formula & Exact Denominator | Notes / Missing-Data Handling |
| :--- | :--- | :--- |
| **Evaluated Recommendations (`N_rec_eval`)** | Total completed recommendation task scenarios across participants | Skipped/aborted runs excluded cleanly (`NA_SKIPPED`). |
| **Subjective Quality Ratings** | Median, IQR, mean, SD (`1–5` scale) across `N_rec_eval` for Suitability, Color Coordination, Compatibility, Clarity, Usefulness | Non-parametric Median + IQR prioritized for small exploratory `N`. |
| **Acceptance & Rejection Rates** | `Like/Save rate = count(feedback_action IN {accepted, saved}) / N_rec_eval`; `Rejection rate = count(feedback_action == rejected) / N_rec_eval` | Unrated evaluations remain neutral (counted in denominator `N_rec_eval`, not treated as acceptance). |
| **Perceived Missing-Item Usefulness** | Median, IQR, mean (`1–5` scale) over **`N_rec_with_missing`** (`missing_items_count > 0`) | Complete outfits (`missing_items_count == 0`, coded `NA_COMPLETE_OUTFIT`) are **excluded from both numerator and denominator**. |

#### C. Usability Analysis Plan
| Metric | Formula & Exact Denominator | Notes / Missing-Data Handling |
| :--- | :--- | :--- |
| **Task Completion Rate** | `count(task_outcome == completed_independently OR completed_with_minor_hint) / tasks_attempted` (reporting independent completion separately too) | Failed/aborted tasks remain in `tasks_attempted`. |
| **Task Completion Time** | Median, IQR, mean, min/max of `completion_time_sec` over completed tasks (`tasks_completed`) | Incomplete/aborted timings coded `NA_INCOMPLETE`, never averaged as `0`. |
| **Questionnaire Summary & Difficulty Themes** | Descriptive item medians/IQRs/frequencies for `U1–U8` + thematic grouping of open responses and `OBS-1` friction logs | **No statistical significance testing or p-values claimed** for exploratory `N = 8–12`. |

---

## 6. Deliverables Index
1. [`docs/VYBE_Pilot_Study_Protocol.md`](./VYBE_Pilot_Study_Protocol.md) — This protocol.
2. [`docs/VYBE_Participant_Information_and_Consent.md`](./VYBE_Participant_Information_and_Consent.md) — Plain-language Information Sheet and Informed Consent Form.
3. [`docs/VYBE_Pilot_Evaluation_Questionnaire.md`](./VYBE_Pilot_Evaluation_Questionnaire.md) — Ready-to-use Classification Task Sheet, Recommendation Questionnaire, Overall Usability Questionnaire, and Researcher Observation Sheet.
4. [`docs/VYBE_Pilot_Data_Collection_Template.csv`](./VYBE_Pilot_Data_Collection_Template.csv) — Privacy-conscious blank CSV schema supporting `CLASSIFICATION_TRIAL`, `RECOMMENDATION_TRIAL`, and `USABILITY_SESSION` rows.
5. [`docs/VYBE_Pilot_Data_Dictionary.md`](./VYBE_Pilot_Data_Dictionary.md) — Full column-by-column definitions, allowed values, denominators, missing codes, and clearly marked illustrative format examples.
6. [`docs/VYBE_Pilot_Operations_and_Cleanup_Runbook.md`](./VYBE_Pilot_Operations_and_Cleanup_Runbook.md) — Sequential participant isolation, Cloudinary asset tracking/deletion, 6-collection MongoDB cleanup, and device-cache procedure.
7. [`docs/VYBE_Pilot_Researcher_Session_Checklist.md`](./VYBE_Pilot_Researcher_Session_Checklist.md) — Printable per-session operational & cleanup sign-off checklist.
8. [`docs/VYBE_Pilot_Operational_Dry_Run.md`](./VYBE_Pilot_Operational_Dry_Run.md) — 7-gate synthetic dry-run verification plan (live cloud/DB gates `NOT EXECUTED`).
9. [`docs/VYBE_Pilot_Operational_Dry_Run_Execution_Report.md`](./VYBE_Pilot_Operational_Dry_Run_Execution_Report.md) — Completed non-production tabletop dry-run & safety verification report (`SYNTHETIC_DRY_RUN_01`).
