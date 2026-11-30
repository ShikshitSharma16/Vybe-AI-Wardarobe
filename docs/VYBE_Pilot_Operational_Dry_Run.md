# VYBE AI Wardrobe Intelligence — Operational Dry-Run Plan

**Execution Status:** **`LIVE CLOUD/DB DRY RUN: NOT EXECUTED`** *(Pre-pilot tabletop simulation documented separately in [`docs/VYBE_Pilot_Operational_Dry_Run_Execution_Report.md`](./VYBE_Pilot_Operational_Dry_Run_Execution_Report.md); live non-prod Gates 1–7 below remain **NOT EXECUTED** until run and signed by an Authorized Operator against non-prod `<PILOT_MONGODB_URI>` and `<PILOT_CLOUDINARY_CLOUD_NAME>`.)*  
**Companion Runbook:** [`docs/VYBE_Pilot_Operations_and_Cleanup_Runbook.md`](./VYBE_Pilot_Operations_and_Cleanup_Runbook.md)  
**Test Data Policy:** **100% Synthetic Dummy Garment Image & Synthetic Metadata Only** (`participant_id = SYNTHETIC_DRY_RUN_00`; zero real participants, zero real wardrobe photos, zero production DB records).

---

## 1. Objective

Validate end-to-end operational safety before recruiting any real pilot participant by rehearsing the full upload, asset identification, 6-collection MongoDB enumeration, authorized cleanup, independent verification, and clean next-session restart workflow using a disposable synthetic garment item (`"Synthetic Dry-Run Navy Shirt"`).

---

## 2. Prerequisites Before Starting Dry Run
- Backend connected strictly to `<PILOT_MONGODB_URI>` (non-production) and `<PILOT_CLOUDINARY_CLOUD_NAME>`.
- Local CPU FastAPI (`ai-service/main.py`) running on `/health` -> reachable.
- Prepared **1 synthetic/public placeholder garment graphic or test swatch image** (`dry_run_shirt.jpg`, zero personal/face features).
- Temporary Admin dry-run scratchpad ready outside Git and outside `VYBE_Pilot_Data_Collection_Template.csv`.

---

## 3. Dry-Run Verification Steps (7 Mandatory Gates)

| Gate | Procedure Using Synthetic Test Data (`SYNTHETIC_DRY_RUN_00`) | Expected Pass Criteria | Recorded Result *(Leave Blank Until Executed)* |
| :---: | :--- | :--- | :--- |
| **1. Synthetic Garment Upload** | Record `dry_run_start_utc`. Open VYBE test app on test device (`default-vybe-user`). Set `Profile -> Display Name = 'VYBE Stylist Demo'` + test preference (`Navy`). Open `Add Clothing`, crop `dry_run_shirt.jpg`, inspect ViT output, set Name `"Synthetic Dry-Run Navy Shirt"`, Category `"Shirt"`, Color `"Navy"`, and tap **Save**. | Upload succeeds (`POST /api/upload` `201` + `POST /api/garments` `201`). Item appears in `Wardrobe`. | `[ ] PASS  [ ] FAIL`<br>Notes: `________` |
| **2. Cloudinary Asset Identification** | Locate the newly uploaded asset in Cloudinary `vybe/garments` via timestamp window `[dry_run_start_utc, now]` **and** derive its `public_id` from the saved `Garment.imageUrl` in MongoDB (recording `public_id` strictly in transient Admin scratchpad, **never** in CSV). | Exact `public_id` under `vybe/garments/` uniquely identified without matching any `SEED_PUBLIC_IDS`. | `[ ] PASS  [ ] FAIL`<br>Notes: `________` |
| **3. Locate MongoDB Records** | Query `<PILOT_MONGODB_URI>` `garments` collection for `{ $or: [{ userId: 'default-vybe-user' }, { userId: null }, { userId: { $exists: false } }] }` and verify `"Synthetic Dry-Run Navy Shirt"` `_id` and `imageUrl` match Gate 2. | Exact `Garment` document located and isolated by timestamp/name. | `[ ] PASS  [ ] FAIL`<br>Notes: `________` |
| **4. Enumerate All 6 User-Linked Collections** | Trigger benign test interactions: generate an outfit (`Outfits -> Generate`), tap `Like` / `Not for me` + `Save Look` + `Mark as Worn`, optionally test 1 AI Stylist turn (offline rule mode). Query document counts across **all 6 collections**: `garments`, `outfits`, `wearhistories`, `preferencefeedbacks`, `stylingconversations`, `userprofiles`. | Non-zero synthetic trace records confirmed across `garments`, `outfits`, `wearhistories`, `preferencefeedbacks`, `userprofiles` (and `stylingconversations` if tested). | `[ ] PASS  [ ] FAIL`<br>Counts: `________` |
| **5. Authorized Admin Data Removal** | Authorized Admin executes Section 3 & Section 4 of [`VYBE_Pilot_Operations_and_Cleanup_Runbook.md`](./VYBE_Pilot_Operations_and_Cleanup_Runbook.md): deletes synthetic records from all 6 MongoDB collections, deletes the derived Cloudinary asset (and empties Trash if enabled), clears Expo Go cache/Gallery on test phone, restarts Node backend if cached endpoints ran, and destroys transient scratchpad. | All deletion steps complete with zero script/console errors. | `[ ] PASS  [ ] FAIL`<br>Notes: `________` |
| **6. Independent Cleanup Verification** | A second team member (or Admin verification pass) independently inspects `<PILOT_MONGODB_URI>` collection counts, checks Cloudinary `vybe/garments` within `[dry_run_start_utc, dry_run_end_utc]`, and verifies the recorded asset URL returns `404` / unavailable. Confirms `VYBE_Pilot_Data_Collection_Template.csv` remains free of dry-run rows, `_id`s, and URLs. | All 6 collections return `0` session documents (only untouched starter `SEED` if applicable); Cloudinary shows `0` session uploads; CSV untouched. | `[ ] PASS  [ ] FAIL`<br>Notes: `________` |
| **7. Clean Next-Session Restart** | Force-relaunch VYBE in Expo Go. Inspect `Wardrobe`, `Outfits -> Saved`, `History`, and `Profile`. Verify zero leftover synthetic item, zero leftover saved outfit/history, and clean `'VYBE Stylist Demo'` defaults with empty `learnedSignals`. | UI renders fresh clean baseline identical to pre-dry-run state. | `[ ] PASS  [ ] FAIL`<br>Notes: `________` |

---

## 4. Failure & Rollback Escalation
If **any** gate (`1–7`) fails:
1. Mark dry run **`FAILED — PILOT LAUNCH BLOCKED`**.
2. Record failure details (`Gate #`, collection or Cloudinary step, error message — **no secrets or raw credentials**).
3. Remediate configuration/permission issue and re-run **all 7 gates cleanly from Gate 1** before requesting Faculty Supervisor final clearance.

---

## 5. Dry-Run Execution Record *(DO NOT FILL UNTIL ACTUALLY EXECUTED)*
- **Current Status:** **`NOT EXECUTED`**
- **Operator Role / Initials:** `________________` &nbsp;|&nbsp; **Independent Verifier Initials:** `________________`
- **Execution Date (UTC):** `________________` &nbsp;|&nbsp; **Overall Outcome:** `[ ] NOT EXECUTED  [ ] PASSED  [ ] FAILED (BLOCKED)`
- **Supervisor Acknowledgement:** `______________________________`

