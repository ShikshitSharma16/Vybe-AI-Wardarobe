# VYBE AI Wardrobe Intelligence — Pilot Data Dictionary & Schema Reference

**Companion File:** [`docs/VYBE_Pilot_Data_Collection_Template.csv`](./VYBE_Pilot_Data_Collection_Template.csv)  
**Scope:** Data schema for future post-approval VYBE pilot evaluation (Requirements A12 / B11).  
**Privacy Standard:** Pseudonymous participant IDs (`P01..P12`) only; zero PII, zero MongoDB/Cloudinary IDs or URLs, zero biometric/face photos, and zero fabricated pilot outcomes.

---

## 1. Record Types & Normalization Model

[`VYBE_Pilot_Data_Collection_Template.csv`](./VYBE_Pilot_Data_Collection_Template.csv) uses a single-table event structure partitioned by `record_type`:

1. **`CLASSIFICATION_TRIAL`**: Logged once per uploaded garment image during Part A (`C-01`, `C-02`, ...).
2. **`RECOMMENDATION_TRIAL`**: Logged once per evaluated occasion scenario during Part B (`R1`, `R2`, `R3`).
3. **`USABILITY_SESSION`**: Logged once per participant at the end of Part C (`SESSION_SUMMARY`), capturing overall usability scores `U1–U8`, overall session timing/outcome metrics, and anonymized debrief notes.

> [!IMPORTANT]
> Fields that do not apply to a given `record_type` MUST remain explicitly coded as `NA` (or `NA_*` code specified below)—never blank zeros (`0`), because averaging `0` corrupts metric denominators.

---

## 2. Standard Missing-Data & Applicability Codes

| Code | Meaning | Analysis Handling |
| :--- | :--- | :--- |
| `NA` | Column belongs to a different `record_type` (or unapplicable optional scalar). | Excluded cleanly from metrics for this row. |
| `NA_OUT_OF_TAXONOMY` | Ground-truth garment is outside the 6-class ViT training head (`Jeans`, `Jacket`, `Blazer`, `Hoodie`, `Traditional`, `Accessories`, etc.). | Excluded from **6-Class Subset Accuracy** denominator; included in **Full-Wardrobe Auto-Match Rate** and **User Correction Frequency**. |
| `NA_OFFLINE_FALLBACK` | AI classifier timed out or was intentionally offline (`vit_prediction_available = FALSE`). | Excluded from ViT classifier accuracy/confidence denominators (`N_img_valid`), tracked in fallback counts. |
| `BELOW_0.65_UI_HIDDEN` | Classifier responded (`vit_prediction_available = TRUE`, `manual_selection_required = TRUE`) with confidence `< 0.65`, so `add.tsx` suppressed numeric `confidence`/`model_label` on screen and no API response inspection was active. | Counts toward `manual_selection_required = TRUE` (`N_img_valid`); excluded from mean numeric confidence calculation if API JSON was not captured. |
| `NA_COMPLETE_OUTFIT` | Recommendation had `missing_items_count = 0` (`Suggested Missing Items` not displayed). | **Strictly excluded** from numerator and denominator of **Perceived Missing-Item Usefulness (`RQ6`)**. |
| `NA_INCOMPLETE` | Timed task was aborted or failed before completion. | Excluded from completion-time averages; counted in Task Completion failure/abort rate. |
| `NA_SKIPPED` | Participant exercised their right to skip a task or question. | Reported as missingness count; excluded from item numerator & denominator. |
| `NA_WITHDRAWN` | Participant withdrew mid-session and partial logs were discarded from study analysis. | Partial session excluded entirely from pilot denominators; full Admin teardown executed. |

---

## 3. Field-by-Field Data Dictionary

| # | Column Name | Record Types | Type / Allowed Values | Null / Missing Code | Definition & Analysis Use | Privacy & Ethics Note |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `record_type` | All | Enum: `CLASSIFICATION_TRIAL`, `RECOMMENDATION_TRIAL`, `USABILITY_SESSION` | Required | Partitions rows cleanly during script/spreadsheet analysis. | Non-identifying. |
| **2** | `participant_id` | All | String pattern `P01`..`P99` (or `EXAMPLE_P00` / `SYNTHETIC_DRY_RUN_##` outside real pilot) | Required | Non-reversible pseudonymous study session identifier. | Never store names, emails, or roll numbers. |
| **3** | `session_date` | All | ISO Date `YYYY-MM-DD` | Required | Date of supervised pilot session for audit sequencing. | Keep date granularity at day only (no DOB). |
| **4** | `data_origin` | All | Enum: `REAL_PILOT`, `ILLUSTRATIVE_EXAMPLE_DO_NOT_ANALYZE`, `SYNTHETIC_DRY_RUN` | Required | Prevents accidental mixing of synthetic/example rows with future `REAL_PILOT` records. | Strict guardrail against data fabrication. |
| **5** | `consent_confirmed` | All | Boolean: `TRUE` / `FALSE` | Required (`TRUE`) | Confirms signed informed consent was filed prior to data capture. | Signed sheet stored separately. |
| **6** | `supervisor_approval_ref` | All | Short string code (e.g., `GUIDE-OK-2026-01` or `PENDING`) | Required | Documents pre-recruitment supervisor/institutional approval ID. | Governance auditability. |
| **7** | `device_platform` | All | Enum: `ANDROID_EXPO_GO`, `IOS_EXPO_GO`, `WEB_PREVIEW` | `NA` | Records mobile client OS runtime used during evaluation. | No device IMEI or serials. |
| **8** | `trial_or_section_id` | All | String: `C-01`..`C-10`, `R1`..`R5`, `SESSION_SUMMARY` | Required | Identifies trial within session. | Non-identifying. |
| **9** | `garment_ground_truth_category` | `CLASSIFICATION_TRIAL` | Enum matching `WARDROBE_CATEGORIES` (`Shirt`, `T-shirt`, `Trousers`, `Jeans`, `Jacket`, `Blazer`, `Shoes`, `Shorts`, `Sweater`, `Hoodie`, etc.) | `NA` | Researcher+participant verified true garment type of uploaded photo. | Clothing taxonomy only; zero photos embedded in CSV. |
| **10** | `in_six_class_taxonomy` | `CLASSIFICATION_TRIAL` | Boolean: `TRUE` (ground truth maps to `{Shirt, T-shirt, Trousers, Shoes, Shorts, Sweater}`) or `FALSE` | `NA` | Filters denominator `N_six_class_valid` for 6-class empirical accuracy. | Objective label property. |
| **11** | `vit_prediction_available` | `CLASSIFICATION_TRIAL` | Boolean: `TRUE` / `FALSE` | `NA` | Indicates `/api/ai/predict` returned a valid prediction (defines `N_img_valid`). | Objective system telemetry. |
| **12** | `vit_model_label` | `CLASSIFICATION_TRIAL` | Enum: `pants`, `shirt`, `shoes`, `shorts`, `sweater`, `top` | `NA_OFFLINE_FALLBACK` / `BELOW_0.65_UI_HIDDEN` / `NA` | Raw 6-class label emitted by `ai-service/main.py` (when captured via `/api/ai/predict` JSON or unambiguous auto-suggest readout). | Objective system output. |
| **13** | `suggested_vybe_category` | `CLASSIFICATION_TRIAL` | Enum: `trousers`, `shirt`, `shoes`, `shorts`, `sweater`, `t-shirt` | `NA_OFFLINE_FALLBACK` / `BELOW_0.65_UI_HIDDEN` / `NA` | Runtime VYBE category mapping emitted by `ai-service/main.py` (`add.tsx` hides suggested category if `< 0.65`). | Objective system output. |
| **14** | `ai_confidence` | `CLASSIFICATION_TRIAL` | Float `[0.0000, 1.0000]` | `NA_OFFLINE_FALLBACK` / `BELOW_0.65_UI_HIDDEN` / `NA` | Softmax probability (`add.tsx` rounds to integer `%` at `>= 0.65` or `top`; hides numeric value when `< 0.65`). | Never fabricated. |
| **15** | `manual_selection_required` | `CLASSIFICATION_TRIAL` | Boolean: `TRUE` / `FALSE` | `NA_OFFLINE_FALLBACK` / `NA` | Runtime flag (`TRUE` when `confidence < 0.65` or `model_label == top`). Numerator for Manual-Review Frequency. | Objective system output. |
| **16** | `final_saved_category` | `CLASSIFICATION_TRIAL` | Enum in `WARDROBE_CATEGORIES` | `NA_SKIPPED` / `NA` | Category ultimately saved by participant in `add.tsx`. | Objective participant choice. |
| **17** | `user_corrected_category` | `CLASSIFICATION_TRIAL` | Boolean: `TRUE` / `FALSE` | `NA_SKIPPED` / `NA` | `TRUE` if participant manually changed/selected a category different from `suggested_vybe_category` (or corrected a pre-filled value). | Numerator for User Correction Frequency. |
| **18** | `recommendation_occasion` | `RECOMMENDATION_TRIAL` | Enum in `OCCASIONS` (`Casual`, `College`, `Office`, `Formal`, `Party`, `Wedding`, `Interview`, `Gym`, `Other`) | `NA` | Selected occasion tested in recommendation scenario. | Non-identifying. |
| **19** | `is_closest_available_fallback` | `RECOMMENDATION_TRIAL` | Boolean: `TRUE` / `FALSE` | `NA` | Indicates backend labeled recommendation as `Closest Available` (`<= 72` score cap). | Objective engine output. |
| **20** | `missing_items_count` | `RECOMMENDATION_TRIAL` | Integer `>= 0` | `NA` | Count of `Suggested Missing Items` shown on evaluated outfit card. | Determines `N_rec_with_missing`. |
| **21** | `feedback_action` | `RECOMMENDATION_TRIAL` | Enum: `accepted`, `rejected`, `saved`, `worn`, `rated_only`, `none` | `NA` | Primary feedback interaction logged (`Like`=`accepted`, `Not for me`=`rejected`, etc.). | Objective interaction log. |
| **22** | `feedback_rating_stars` | `RECOMMENDATION_TRIAL` | Integer `1..5` | `NA` | Optional 1–5 rating submitted inside VYBE UI feedback widget. | Distinct from offline researcher ratings. |
| **23** | `classification_q1_crop_ease` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 1 (`CQ1`): Ease of cropping single garment. | Subjective rating. |
| **24** | `classification_q2_usefulness` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 1 (`CQ2`): Perceived usefulness of AI category suggestion. | Never treated as accuracy. |
| **25** | `classification_q3_manual_clarity` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 1 (`CQ3`): Clarity of `0.65`/manual-review prompts. | Subjective rating. |
| **26** | `classification_q4_correction_ease` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 1 (`CQ4`): Ease of correcting wrong/generic predictions. | Subjective rating. |
| **27** | `rec_q1_suitability` | `RECOMMENDATION_TRIAL` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 2 (`RQ1`): Occasion suitability score. | Subjective participant rating. |
| **28** | `rec_q2_color_coordination` | `RECOMMENDATION_TRIAL` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 2 (`RQ2`): Perceived color coordination score. | Subjective participant rating. |
| **29** | `rec_q3_compatibility` | `RECOMMENDATION_TRIAL` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 2 (`RQ3`): Perceived compatibility of pieces together. | Subjective participant rating. |
| **30** | `rec_q4_explanation_clarity` | `RECOMMENDATION_TRIAL` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 2 (`RQ4`): Understandability of explanations/score. | Subjective participant rating. |
| **31** | `rec_q5_overall_usefulness` | `RECOMMENDATION_TRIAL` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 2 (`RQ5`): Overall recommendation usefulness. | Subjective participant rating. |
| **32** | `rec_q6_missing_item_usefulness` | `RECOMMENDATION_TRIAL` | Integer `1..5` (Likert) | `NA_COMPLETE_OUTFIT` / `NA_SKIPPED` / `NA` | Instrument 2 (`RQ6`): Perceived usefulness of `Suggested Missing Items`. | Computed strictly where `missing_items_count > 0`. |
| **33** | `usability_u1_onboarding` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 3 (`U1`): Ease of profile/onboarding preferences. | Subjective usability score. |
| **34** | `usability_u2_upload` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 3 (`U2`): Ease of wardrobe image upload & management. | Subjective usability score. |
| **35** | `usability_u3_missing_clarity` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 3 (`U3`): Clarity of owned vs. missing garment distinction. | Subjective usability score. |
| **36** | `usability_u4_understandability` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 3 (`U4`): Ease of understanding confidence/explanations/scores. | Subjective usability score. |
| **37** | `usability_u5_feedback_ease` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 3 (`U5`): Ease of liking/rejecting/rating/saving outfits. | Subjective usability score. |
| **38** | `usability_u6_workflow_ease` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 3 (`U6`): Ease of completing main workflows end-to-end. | Subjective usability score. |
| **39** | `usability_u7_usefulness` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 3 (`U7`): Overall perceived usefulness of VYBE. | Subjective usability score. |
| **40** | `usability_u8_satisfaction` | `USABILITY_SESSION` | Integer `1..5` (Likert) | `NA_SKIPPED` / `NA` | Instrument 3 (`U8`): Overall user satisfaction with VYBE. | Subjective usability score. |
| **41** | `task_outcome_status` | All | Enum: `COMPLETED_INDEPENDENT`, `COMPLETED_WITH_HINT`, `FAILED`, `ABORTED` | `NA` | Researcher observation (`OBS-1`) of workflow/trial completion. | Objective researcher log. |
| **42** | `task_completion_time_sec` | All | Number `>= 0` (rounded seconds) | `NA_INCOMPLETE` / `NA` | Stopwatch/timestamp duration for trial or full session workflow. | Objective timing metric. |
| **43** | `ai_service_online` | All | Boolean: `TRUE` / `FALSE` | `NA` | Records whether Python FastAPI classifier was reachable during task. | Environmental control flag. |
| **44** | `difficulties_reported_flag` | All | Boolean: `TRUE` / `FALSE` | `NA` | Researcher indicator of friction/confusion/error observed during task. | Objective observation flag. |
| **45** | `open_feedback_summary` | All | Sanitized short text (`<= 300` chars; strip any names) | `NA` | De-identified summary of participant comments & researcher friction notes. | Must be scrubbed of any identifying details. |

---

## 4. Illustrative Format Example *(PLACEHOLDER FORMAT ONLY — NOT REAL OR BENCHMARK DATA)*

> [!WARNING]
> The rows below are **purely illustrative schema formatting examples (`data_origin = ILLUSTRATIVE_EXAMPLE_DO_NOT_ANALYZE`)**. They do **not** represent real pilot sessions and must **not** be placed into `VYBE_Pilot_Data_Collection_Template.csv` or analyzed as evidence.

```text
Example Row 1 (CLASSIFICATION_TRIAL format):
record_type=CLASSIFICATION_TRIAL, participant_id=EXAMPLE_P00, data_origin=ILLUSTRATIVE_EXAMPLE_DO_NOT_ANALYZE, trial_or_section_id=C-01, garment_ground_truth_category=Shirt, in_six_class_taxonomy=TRUE, vit_prediction_available=TRUE, vit_model_label=shirt, suggested_vybe_category=shirt, ai_confidence=0.9120, manual_selection_required=FALSE, final_saved_category=Shirt, user_corrected_category=FALSE, ..., task_outcome_status=COMPLETED_INDEPENDENT, task_completion_time_sec=19, ai_service_online=TRUE, difficulties_reported_flag=FALSE

Example Row 2 (RECOMMENDATION_TRIAL format):
record_type=RECOMMENDATION_TRIAL, participant_id=EXAMPLE_P00, data_origin=ILLUSTRATIVE_EXAMPLE_DO_NOT_ANALYZE, trial_or_section_id=R2, ..., recommendation_occasion=Office, is_closest_available_fallback=FALSE, missing_items_count=1, feedback_action=accepted, feedback_rating_stars=4, ..., rec_q1_suitability=4, rec_q2_color_coordination=5, rec_q3_compatibility=4, rec_q4_explanation_clarity=5, rec_q5_overall_usefulness=4, rec_q6_missing_item_usefulness=5, ..., task_outcome_status=COMPLETED_INDEPENDENT, task_completion_time_sec=42

Example Row 3 (USABILITY_SESSION format):
record_type=USABILITY_SESSION, participant_id=EXAMPLE_P00, data_origin=ILLUSTRATIVE_EXAMPLE_DO_NOT_ANALYZE, trial_or_section_id=SESSION_SUMMARY, ..., classification_q1_crop_ease=4, classification_q2_usefulness=4, classification_q3_manual_clarity=4, classification_q4_correction_ease=5, ..., usability_u1_onboarding=5, usability_u2_upload=4, usability_u3_missing_clarity=5, usability_u4_understandability=4, usability_u5_feedback_ease=4, usability_u6_workflow_ease=4, usability_u7_usefulness=4, usability_u8_satisfaction=4, task_outcome_status=COMPLETED_INDEPENDENT, task_completion_time_sec=2100, ai_service_online=TRUE, difficulties_reported_flag=FALSE
```

