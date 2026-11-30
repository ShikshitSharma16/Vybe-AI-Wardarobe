# VYBE AI Wardrobe Intelligence — Pilot Evaluation Instruments & Questionnaires

**Purpose:** Ready-to-use data-collection instruments for Pilot Study Tasks A, B, and C.  
**Pseudonymous Participant ID:** `P____` &nbsp;|&nbsp; **Date:** `YYYY-MM-DD` &nbsp;|&nbsp; **Facilitator:** `________`

> [!NOTE]
> **Measurement Separation Rule:** This packet keeps **(1) Objective System/Task Outcomes**, **(2) Participant Subjective Ratings**, and **(3) Researcher Observations** strictly distinct. Never treat subjective helpfulness scores as model accuracy.

---

## Consistent Rating Scale Key (Unless Otherwise Noted)
- `1` = Strongly Disagree / Very Poor / Not Useful At All
- `2` = Disagree / Poor / Slightly Useful
- `3` = Neutral / Acceptable / Moderately Useful
- `4` = Agree / Good / Very Useful
- `5` = Strongly Agree / Excellent / Extremely Useful
- `N/A` = Not Applicable (used **only** when a condition does not apply, e.g., Missing-Item rating on a complete outfit with zero missing items)

---

## Instrument 1: Clothing Classification Task Sheet (Part A — Requirement A12)

### Participant Instructions
Using VYBE's **Add Clothing** tab (`add.tsx`):
- **Task C1 (Cropping & Upload):** Pick or photograph `6–8` **clothing-only** items cleanly on a plain surface/hanger and use the crop frame (`allowsEditing`) to isolate a single garment.
- **Task C2 (6-Class Auto-Suggestion Test):** Upload at least `3–4` items belonging to VYBE's 6 trained classes (`Shirt`, `Trousers`, `Shoes`, `Shorts`, `Sweater`). Observe the predicted category and confidence `%`.
- **Task C3 (Manual-Review / `t-shirt`/`top` or Low-Confidence Test):** Upload at least `1–2` `T-shirt` items (model class `top` always triggers manual confirmation) and/or a tighter/angled crop that falls below `65%` confidence. Observe the manual confirmation notice.
- **Task C4 (Manual Correction / Out-of-6-Class Garment Test):** Upload at least `2` garments outside the 6 trained classes (e.g., `Jeans`, `Jacket`, `Blazer`, or `Hoodie`). *(Note: VYBE does not have an out-of-taxonomy detector—every image receives one of the 6 trained class logits, flagging manual review only when confidence `< 0.65` or class `top`.)* Verify and manually select the true category before saving.

### 1A. Objective Trial Log (Recorded per Image by Researcher / Proxy Telemetry)
*One row per image in `VYBE_Pilot_Data_Collection_Template.csv` (`record_type = CLASSIFICATION_TRIAL`). Note on UI observability: `add.tsx` displays rounded confidence `%` when `confidence >= 0.65` (including `top`), but when `confidence < 0.65` it shows only "AI suggestion is uncertain" without the numeric confidence or raw label on screen. Record exact `/api/ai/predict` JSON values when inspecting proxy output, or record `BELOW_0.65_UI_HIDDEN` cleanly when observing the mobile screen alone.*

| Trial | Verified Garment Ground Truth | In 6-Class Taxonomy? (`Y/N`) | Upload Status (`OK` / `Offline` / `Timeout`) | ViT `model_label` | `suggested_vybe_category` | `confidence` (`0–1`) | `manual_selection_required` (`Y/N`) | Final Saved Category | User Corrected/Changed? (`Y/N`) | Upload-to-Save Time (`sec`) |
| :--- | :--- | :---: | :---: | :--- | :--- | :---: | :---: | :--- | :---: | :---: |
| `C-01` | | | | | | | | | | |
| `C-02` | | | | | | | | | | |
| `C-03` | | | | | | | | | | |
| `C-04` | | | | | | | | | | |
| `C-05` | | | | | | | | | | |
| `C-06` | | | | | | | | | | |
| `C-07` | | | | | | | | | | |
| `C-08` | | | | | | | | | | |

### 1B. Subjective Classification Usability & Usefulness Questions (Participant)
Please circle `1` (Strongly Disagree) through `5` (Strongly Agree):

| ID | Statement | Rating (`1–5`) | Mapped Analysis Construct |
| :---: | :--- | :---: | :--- |
| **CQ1** | Cropping a single clothing item before upload was quick and easy. | `1  2  3  4  5` | Cropping usability |
| **CQ2** | When the app suggested a clothing category, the suggestion felt helpful and saved typing/tapping effort. | `1  2  3  4  5` | Perceived classification usefulness |
| **CQ3** | When the confidence was low or the item showed a manual selection prompt (`top` / uncertain), I clearly understood what to do next. | `1  2  3  4  5` | Confidence/manual-review clarity |
| **CQ4** | Changing or correcting an inaccurate or generic category suggestion before saving was straightforward. | `1  2  3  4  5` | Correction workflow ease |

**Open-Ended (CQ5):** Did any garment crop produce a surprising or confusing category suggestion, and how easy was it to fix?  
`________________________________________________________________________________`

---

## Instrument 2: Outfit Recommendation Evaluation Sheet (Part B — Requirement B11)

### Participant Instructions
Using VYBE's **Outfits** tab (`outfits.tsx` — Generate mode):
- **Task R1:** Generate an outfit for an everyday scenario (`Casual` or `College`). Inspect the selected garments, match score (`0–100`), explanation, and colors.
- **Task R2:** Generate an outfit for a structured event (`Office`, `Formal`, or `Interview`) where at least one ideal piece (such as formal dress shoes or blazer) is missing from your uploaded set. Inspect both **Available in Your Wardrobe** and **Suggested Missing Items**.
- **Task R3:** Submit honest feedback on a recommendation (`Like` or `Not for me`, or `1–5` star rating + reason tag, or `Save Look`), then re-generate outfits to observe updated suggestions.

### 2A. Recommendation Scenario Ratings (Completed Immediately After Each Scenario)
*Each scenario logs one `RECOMMENDATION_TRIAL` row in `VYBE_Pilot_Data_Collection_Template.csv`.*

| Scenario Code | Occasion Selected | `Closest Available` Fallback? (`Y/N`) | `Missing Items` Count (`>=0`) | Feedback Action Chosen (`Like`/`Reject`/`Save`/`Worn`/`None`) | **RQ1: Occasion Suitability** (`1–5`) | **RQ2: Color Coordination** (`1–5`) | **RQ3: Perceived Compatibility** (`1–5`) | **RQ4: Explanation Clarity** (`1–5`) | **RQ5: Overall Usefulness** (`1–5`) | **RQ6: Missing-Item Helpfulness** (`1–5` or `N/A` if 0 missing) |
| :--- | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `R1` | | | | | | | | | | |
| `R2` | | | | | | | | | | |
| `R3` | | | | | | | | | | |

**Exact Question Wording Shown to Participant:**
- **RQ1 (Occasion Suitability):** *"The recommended pieces fit the selected occasion appropriately."* (`1–5`)
- **RQ2 (Color Coordination):** *"The colors in this outfit go well together."* (`1–5`)
- **RQ3 (Outfit Compatibility):** *"The pieces form a realistic, compatible outfit I could wear together."* (`1–5`)
- **RQ4 (Understandability):** *"It was clear to me why VYBE combined these items and why the score/explanation appeared."* (`1–5`)
- **RQ5 (Usefulness):** *"Overall, this recommendation would be useful when deciding what to wear."* (`1–5`)
- **RQ6 (Missing-Item Usefulness — Conditional):** *"If VYBE listed Suggested Missing Items for this look, knowing those gaps and buying tips was useful."* (`1–5`, or **`N/A`** when `missing_items_count = 0`)

**Open-Ended (RQ7):** When you disliked or rejected a look (or wanted a change), why did it miss the mark, and did the updated suggestion improve?  
`________________________________________________________________________________`

---

## Instrument 3: Overall Application Usability & Satisfaction Questionnaire (Part C)

Please rate your overall experience using VYBE (`1` = Strongly Disagree, `5` = Strongly Agree):

| ID | Statement | Rating (`1–5`) | Construct |
| :---: | :--- | :---: | :--- |
| **U1** | Setting up my style/color/occasion/budget preferences in the Profile tab was easy. | `1  2  3  4  5` | Onboarding ease |
| **U2** | Adding clothing items and managing my digital wardrobe was simple and intuitive. | `1  2  3  4  5` | Wardrobe upload ease |
| **U3** | It was easy to distinguish items I already own from Suggested Missing Items on outfit cards. | `1  2  3  4  5` | Recommendation clarity |
| **U4** | I could understand VYBE's category confidence notices, outfit explanations, and scores without researcher help. | `1  2  3  4  5` | System understandability |
| **U5** | Rating, rejecting (`Not for me`), or saving outfits felt natural and effortless. | `1  2  3  4  5` | Feedback workflow ease |
| **U6** | I was able to complete all main tasks without technical confusion or dead ends. | `1  2  3  4  5` | Overall workflow ease |
| **U7** | VYBE feels genuinely useful for organizing a wardrobe and planning outfits. | `1  2  3  4  5` | Perceived usefulness |
| **U8** | Overall, I am satisfied with my experience using VYBE. | `1  2  3  4  5` | Overall satisfaction |

### Open-Ended Usability Questions (U9–U11)
- **U9:** Which part of VYBE worked best or felt most helpful?  
  `________________________________________________________________________________`
- **U10:** What difficulties, confusing labels, slow steps, or UI errors did you run into?  
  `________________________________________________________________________________`
- **U11:** What single improvement would make VYBE most useful to you?  
  `________________________________________________________________________________`

---

## Instrument 4: Researcher Structured Observation Sheet (`OBS-1`)

*Completed strictly by the session facilitator during observation (objective outcomes & observed friction — never merged into participant ratings).*

**Pseudonymous Study Code:** `P____` &nbsp;|&nbsp; **Device / Runtime:** `______________ (Expo Go Android / iOS)` &nbsp;|&nbsp; **AI Classifier Online?** `[ ] Yes  [ ] Fallback Tested/Occurred`

### 4A. Task Completion & Timing Summary (`USABILITY_SESSION` & `OBS-1` Log)
*Per-task completion statuses (`T1–T5`) are recorded below for workflow analysis; full-session duration maps to `USABILITY_SESSION.task_completion_time_sec`, while individual trial timings map to `CLASSIFICATION_TRIAL` / `RECOMMENDATION_TRIAL` rows.*
| Core Task | Status (`Completed Independently` / `Completed With Hint` / `Failed` / `Aborted`) | Completion Time (`sec`) | Notable Errors / Banners / Hesitations Observed |
| :--- | :--- | :---: | :--- |
| **T1: Profile Setup Onboarding** | | | |
| **T2: Garment Crop & Upload (`6–8` items total)** | | | |
| **T3: Category Review & Correction (`C3–C4`)** | | | |
| **T4: Generate & Inspect Occasion Looks (`R1–R2`)** | | | |
| **T5: Feedback / Rejection / Save Look (`R3`)** | | | |

### 4B. Structured Researcher Notes
- **Cropping / Image Picker Friction:** `[ ] None  [ ] Frame alignment awkward  [ ] Confusion on single-garment scope  [ ] Other: _________`
- **Confidence / Manual Review Comprehension:** `[ ] Immediate  [ ] Needed brief explanation  [ ] Missed prompt initially`
- **Missing-Item & Outfit Distinction Comprehension:** `[ ] Immediate  [ ] Confused gap with owned item briefly  [ ] Asked about buying prices/links`
- **Technical Interruptions (LAN/Timeout/Validation):** `____________________________________________________`
- **Seed Set Used for Multi-Slot Occasion Coverage?** `[ ] No (participant items alone)  [ ] Yes (disclosed starter count: ___ items)`

