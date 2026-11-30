# VYBE AI Wardrobe Intelligence — Pilot Operations, Participant Isolation & Data-Cleanup Runbook

**Document Status:** Operational Preparation Runbook (Pending Supervisor Sign-Off & Pre-Pilot Dry Run)  
**Companion Protocol:** [`docs/VYBE_Pilot_Study_Protocol.md`](./VYBE_Pilot_Study_Protocol.md)  
**Companion Consent Sheet:** [`docs/VYBE_Participant_Information_and_Consent.md`](./VYBE_Participant_Information_and_Consent.md)  
**Created:** November 30, 2026  

> [!IMPORTANT]
> **Documentation-Only Notice:** This runbook defines operational procedures under VYBE's current unauthenticated single-user prototype architecture (`DEFAULT_USER_ID = 'default-vybe-user'`). No production code was modified, no database or Cloudinary deletion was executed, no credentials appear in this document, and the pre-pilot dry run remains **NOT EXECUTED**.

---

## 1. Purpose, Roles & Non-Production Environment Requirement

Because [`frontend/src/services/vybeApi.ts`](../frontend/src/services/vybeApi.ts) does **not** send an `x-user-id` header and [`backend/src/middleware/userContext.js`](../backend/src/middleware/userContext.js) defaults to `DEFAULT_USER_ID = 'default-vybe-user'`, the unmodified mobile application operates inside a **single shared backend workspace**. Changing `participant_id` (`P01..P12`) inside [`docs/VYBE_Pilot_Data_Collection_Template.csv`](./VYBE_Pilot_Data_Collection_Template.csv) isolates **only exported tabular rows**—it creates **zero application-level isolation** between participants.

### 1.1 Dedicated Non-Production Environment (Mandatory Prerequisite)
Before recruiting any participant, configure a dedicated test deployment strictly isolated from any personal/development wardrobe data:
1. **Dedicated Non-Production MongoDB Database:** Configure backend `MONGODB_URI` to point exclusively to a dedicated pilot database (placeholder: `<PILOT_MONGODB_URI>`), never a shared developer or live wardrobe database.
2. **Dedicated Non-Production Cloudinary Account (Recommended):** Configure backend `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` to point to a dedicated pilot Cloudinary environment (`<PILOT_CLOUDINARY_CLOUD_NAME>`), keeping the pilot `vybe/garments` folder strictly separate from personal/developer assets. *(If a shared Cloudinary account must be used, follow the strict timestamp + pre-deletion MongoDB `imageUrl` extraction rules in Section 3.2.)*
3. **Core-Only External API Guardrail:** Keep `AI Stylist`, `Style Check`, and `Find Products` unused during core Part A–C pilot sessions, and keep `OPENAI_API_KEY`, `GEMINI_API_KEY`, and `SERPAPI_API_KEY` unset on the pilot server when evaluating deterministic/offline workflows so zero accidental external LLM/vision/shopping calls fire.

### 1.2 Operational Roles & Separation of Duties
| Role | Responsibilities | Restriction |
| :--- | :--- | :--- |
| **Session Facilitator** | Screens physical/flat-lay photos for clothing-only rule, manages consent sheet (`Name` separated from `P##`), times tasks, completes [`VYBE_Pilot_Evaluation_Questionnaire.md`](./VYBE_Pilot_Evaluation_Questionnaire.md) (`OBS-1`) and anonymized CSV rows. | Does **not** place real names, emails, MongoDB `_id`s, or Cloudinary URLs in CSV logs. |
| **Authorized Pilot Administrator** | Controls non-production MongoDB Atlas console/script access and Cloudinary Media Library/Admin API access; snapshots starter seed data, executes teardown cleanup, verifies zero leftovers, and signs off before the next session. | Holds sole credentials for MongoDB/Cloudinary cleanup; destroys transient teardown URL lists immediately after verification. |
| **Faculty Supervisor / Guide** | Approves pilot launch, clean-state retention schedule (24-hour vs. end-of-term inspection), and receives escalation notice on any cleanup incident. | Receives no unredacted personal identifiers in study deliverables. |

---

## 2. Sequential Participant Session Isolation Workflow

Sessions **must run sequentially (one participant at a time)** with a verified environment reset between participants. Concurrent pilot sessions are prohibited under the current app code.

### 2.1 Pre-Session Environment Checks (Before Participant Arrival)
1. **Previous Session Sign-Off Gate:** Verify the previous participant's [`VYBE_Pilot_Researcher_Session_Checklist.md`](./VYBE_Pilot_Researcher_Session_Checklist.md) shows **all** MongoDB, Cloudinary, and device-cache cleanup boxes verified and signed by the Authorized Pilot Administrator. **If any prior cleanup step failed or is incomplete, BLOCK the next session.**
2. **Backend & AI Service Health Check:** Confirm local Express (`GET /api/health` -> `userId: "default-vybe-user"`) and CPU Python FastAPI (`GET /health`) are running cleanly against `<PILOT_MONGODB_URI>`.
3. **Clean Starter State Check:** Confirm all 6 MongoDB collections contain **only** the approved clean neutral starter baseline (`SEED` wardrobe if used for multi-slot occasion testing, `0` residual uploaded participant garments, `0` prior `outfits`, `0` prior `wearhistories`, `0` prior `preferencefeedbacks`, `0` prior `stylingconversations`, and clean `userprofiles` reset to defaults with `learnedSignals` empty).
4. **Neutral Profile Name Enforcement:** Confirm `Profile -> Display Name` (`UserProfile.name`) is set to `'VYBE Stylist Demo'` and empty `learnedSignals`.
5. **Device Readiness:** Confirm the research test phone (`Expo Go`) has been force-stopped, image/App cache cleared (Section 5), and opens cleanly to VYBE without leftover photos in gallery picker history.

### 2.2 Session Start, Active Controls & Session End
1. **Briefing & Consent (`5 min`):** Present [`VYBE_Participant_Information_and_Consent.md`](./VYBE_Participant_Information_and_Consent.md). Obtain signed consent, record participant's post-session deletion choice (`within 24 hours` vs. `supervised error-inspection cutoff`), file the signed sheet offline with **no `Name <-> P##` lookup key**, and assign sequential `P##` (`P01..P12`) on paper/CSV sheets only.
2. **Neutral Display-Name Rule During Onboarding:** During `Profile` setup (`profile.tsx`), instruct the participant **never** to enter their real name, initials, or nickname into `Display Name` (leave `'VYBE Stylist Demo'`). Facilitator visually verifies before leaving the `Profile` tab.
3. **Session Start Timestamp:** Record `session_start_utc` (`YYYY-MM-DDTHH:MM:SSZ`) in the Admin's private transient teardown sheet (never in the CSV).
4. **Clothing-Only Image Screening:** Before each `Add Clothing` gallery/camera capture, Facilitator checks the garment frame to confirm clothing-only content (zero faces, mirrors, body parts, people in background, or address labels).
5. **Supervised Core Tasks (`Part A`, `Part B`, `Part C`):** Follow [`VYBE_Pilot_Evaluation_Questionnaire.md`](./VYBE_Pilot_Evaluation_Questionnaire.md). Keep navigation inside `Profile`, `Add Clothing`, `Wardrobe`, and `Outfits -> Generate`.
6. **Session End Timestamp & Data Verification:** Record `session_end_utc` in the Admin teardown sheet. Verify all study ratings (`CQ1–4`, `RQ1–6`, `U1–11`, `OBS-1`) are complete under `P##` with zero PII in `open_feedback_summary`. Thank and dismiss the participant before starting cleanup.

### 2.3 Mid-Session Withdrawal Handling
If a participant pauses and asks to withdraw at any point during the session:
1. **Immediate Stop:** Stop all tasks cleanly and affirm there is no penalty.
2. **Discard Partial Study Data:** Destroy/shred partial paper questionnaire sheets or mark the session's transient scratch log as withdrawn (`NA_WITHDRAWN`)—**do not enter partial withdrawn rows into the final pilot analysis CSV**. Retain only the signed/annotated withdrawal note on the separately stored consent file if required by college guide policy.
3. **Mandatory Full Teardown:** Even if the participant withdrew mid-way through `Add Clothing` (`Part A`), run the full Section 3 (Cloudinary), Section 4 (all 6 MongoDB collections, because `Profile` onboarding and early garment saves already wrote state), and Section 5 (Device Cache) teardown before welcoming any next participant.

---

## 3. Cloudinary Asset Management Procedure

### 3.1 Verified Code Behavior & Missing `public_id` Limitation
- [`backend/src/controllers/uploadController.js`](../backend/src/controllers/uploadController.js) streams uploads via `cloudinary.uploader.upload_stream({ folder: 'vybe/garments', resource_type: 'image' })` and returns **only** `{ imageUrl: result.secure_url }`.
- [`backend/src/models/Garment.js`](../backend/src/models/Garment.js) stores `imageUrl` only—**`public_id` is not persisted in MongoDB**.
- [`backend/src/controllers/garmentController.js`](../backend/src/controllers/garmentController.js) (`deleteGarment`, `DELETE /api/garments/:id`) removes **only** the MongoDB `Garment` document and **never calls `cloudinary.uploader.destroy`**. Relying on the mobile app's **Delete** button leaves uploaded images orphaned in Cloudinary.

### 3.2 Identifying Pilot Assets Safely (Without CSV URL Exposure or Collateral Deletion)
To prevent deleting starter-seed or unrelated developer images while keeping URLs completely out of evaluation exports:
1. **Starter-Seed Allowlist (`SEED_PUBLIC_IDS`):** Upload any neutral pre-pilot starter garments *before* Day 1 of the pilot and record their permanent Cloudinary `public_id` values in an Admin Baseline Allowlist. **Never include starter-seed `public_id`s in teardown deletion targets.**
2. **Private Transient Teardown Sheet (Never in Git or CSV):** Maintain an access-controlled local Admin teardown scratchpad during active cleanup containing only `{ participant_id, session_start_utc, session_end_utc, derived_public_ids }`—never stored in `VYBE_Pilot_Data_Collection_Template.csv` or the code repository, and destroyed immediately once deletion is verified.
3. **Order of Operations — Extract Before Deleting MongoDB `garments`:**
   - **Step A (From MongoDB `garments`):** Before purging MongoDB, query `garments` created during the session (`createdAt >= session_start_utc` or `_id` not in starter-seed `_id` allowlist) and read `imageUrl`. Extract `public_id` from the Cloudinary URL path after `/upload/(v<digits>/)?` stripping the file extension (e.g., `vybe/garments/<asset_name>`).
   - **Step B (Orphan Window Cross-Check):** Because [`frontend/src/app/(tabs)/add.tsx`](../frontend/src/app/%28tabs%29/add.tsx) uploads to Cloudinary right before `createGarment()`, a failed save or network interruption after upload can leave an orphaned asset in Cloudinary without a matching `Garment` row. Therefore, the Authorized Admin also filters Cloudinary Media Library folder `vybe/garments` by upload window `[session_start_utc, session_end_utc]` (excluding `SEED_PUBLIC_IDS`) to catch any orphan upload.
4. **Confirmation of Deletion:** Delete each identified `public_id` in Cloudinary (Admin console or Admin API destroy call), **empty the Cloudinary Trash/Backup if soft-delete backup is enabled on the account**, and verify in Media Library / `HEAD` check that the asset returns `404 Not Found` (zero residual matches in `[session_start_utc, session_end_utc]`).
5. **Failure Recording & Escalation:** If any Cloudinary asset cannot be deleted or verified gone:
   - Log a non-PII incident (`INC-YYYYMMDD-##`, `participant_id`, timestamp, failure code/reason — **zero URLs or API secrets**).
   - **Immediately block the next participant session** (`BLOCKED`) until the Authorized Admin resolves the asset removal and notifies the Faculty Supervisor if unresolved within `24 hours`.

---

## 4. MongoDB Cleanup Procedure (Collection-by-Collection)

### 4.1 Verified User-Linked Collections in Repository
Inspection of [`backend/src/models/`](../backend/src/models/) confirmed **six** user-linked Mongoose models/collections:

| # | Model File | Default MongoDB Collection | Key User & Garment Reference Fields Verified in Schema |
| :---: | :--- | :--- | :--- |
| **1** | [`Garment.js`](../backend/src/models/Garment.js) | `garments` | `userId`, `imageUrl`, `name`, `category`, `notes`, `wearCount`, `lastWornAt` |
| **2** | [`Outfit.js`](../backend/src/models/Outfit.js) | `outfits` | `userId`, `items[].garment`, `garmentIds[]`, `missingItems[]`, `title`, `wearCount`, `lastWornAt` |
| **3** | [`WearHistory.js`](../backend/src/models/WearHistory.js) | `wearhistories` | `userId`, `outfitId`, `garments[]`, `wornAt`, `notes`, `feedback` (`rating`, `reasons`, `comment`) |
| **4** | [`PreferenceFeedback.js`](../backend/src/models/PreferenceFeedback.js) | `preferencefeedbacks` | `userId`, `outfitId`, `garmentIds[]`, `action`, `rating`, `reason`, `reasons[]`, `contextColors[]`, `contextStyles[]` |
| **5** | [`StylingConversation.js`](../backend/src/models/StylingConversation.js) | `stylingconversations` | `userId`, `messages[]` (`garmentIds[]`, text), `constraints` (`requiredGarmentIds[]`, `excludedGarmentIds[]`, `excludedCombinationKeys[]`), `latestRecommendation` (`garmentIds[]`, `combinationKey`, `missingItems[]`) |
| **6** | [`UserProfile.js`](../backend/src/models/UserProfile.js) | `userprofiles` | `userId`, `name`, `stylePreferences[]`, `favoriteColors[]`, `dislikedColors[]`, `preferredOccasions[]`, `preferredSeason`, `budgetPreference`, `overallBudgetInr`, `categoryBudgetsInr`, `learnedSignals` (`acceptedColors`, `rejectedColors`, `acceptedStyles`, `rejectedStyles`, `acceptedOccasions`) |

### 4.2 Why Clearing Only `garments` Is Insufficient
Clearing `garments` alone breaks scientific validity and leaks session residue into the next participant's trial:
- `userprofiles` retains the previous participant's `dislikedColors`, `favoriteColors`, `budgetPreference`, `Display Name` (if accidentally edited), and accumulated `learnedSignals` counters—directly biasing subsequent recommendation rankings (`personalizationService.js`).
- `preferencefeedbacks` retains `action: 'rejected'` entries keyed by `garmentIds` (including any shared starter-seed garment combinations!), silently suppressing outfits for the next participant via `resolveRejectedCombinationSet`.
- `wearhistories` retains recent wear events affecting the `last 5` recent-wear penalty (`-8`) and Home/History views.
- `outfits` retains `Saved Looks` pointing to deleted `Garment._id`s (`items` with null populated references or orphaned `garmentIds`).
- `stylingconversations` retains multi-turn history and constraints even if tapped inadvertently.
- **Legacy Filter Nuance (`buildUserFilter`):** [`userContext.js`](../backend/src/middleware/userContext.js) resolves `DEFAULT_USER_ID` using `{ $or: [{ userId: 'default-vybe-user' }, { userId: { $exists: false } }, { userId: null }] }`. Therefore, MongoDB queries during teardown must inspect **both** `userId: 'default-vybe-user'` **and** legacy null/missing `userId` documents so orphan records never reappear in the app!

### 4.3 Step-by-Step Collection Cleanup Checklist *(Authorized Admin Only)*
*Do not execute during documentation phase; run only in dedicated non-production `<PILOT_MONGODB_URI>` after Participant `P##` departs.*

1. **Pre-Cleanup Verification & Cloudinary Extraction:**
   - Confirm target database connection string is `<PILOT_MONGODB_URI>` (non-production).
   - Export/verify any needed CSV trial counts **without** PII or `imageUrl`s, and complete Section 3.2 Step A (`public_id` extraction from session `garments`) **before** deleting any `garments` documents.
2. **Execute Cleanup Across All 6 Collections:**
   - `garments`: Delete all session-uploaded documents (preserving only verified starter-seed `_id` documents if a seed set is reused, or deleting all docs and restoring the clean starter seed snapshot).
   - `outfits`: Delete all documents matching `{ $or: [{ userId: 'default-vybe-user' }, { userId: null }, { userId: { $exists: false } }] }`.
   - `wearhistories`: Delete all matching wear-history entries.
   - `preferencefeedbacks`: Delete all matching feedback/rejection entries.
   - `stylingconversations`: Delete all matching conversation threads.
   - `userprofiles`: Either delete the `default-vybe-user` profile (allowing clean recreation on next `/api/profile` load) or reset it cleanly to baseline (`name: 'VYBE Stylist Demo'`, neutral defaults, empty `learnedSignals` maps, `personalizationEnabled: true`).
3. **Process-Local RAM Reset (If Non-Core Endpoints Were Touched):**
   - [`catalogProviderService.js`](../backend/src/services/catalogProviderService.js) holds an in-memory 6-hour/200-entry cache and rate limiter; vision/assistant routes also keep per-user sliding-window limiters. Restart the local Node.js backend (`Ctrl+C` -> `npm start`) between sessions if any non-core endpoint was opened.
4. **Post-Cleanup Verification:**
   - Query document counts across all 6 collections (`garments` equals `0` or exact starter-seed count; `outfits = 0`, `wearhistories = 0`, `preferencefeedbacks = 0`, `stylingconversations = 0`, `userprofiles` verified at clean defaults with empty `learnedSignals`).
   - Load `Wardrobe`, `Outfits -> Saved`, `History`, and `Profile` in the test mobile app to confirm clean baseline visibility.
5. **Hard Blocking Rule:** Any failure or non-zero unexpected count **blocks** onboarding of the next participant until resolved and signed off.

---

## 5. Device Cache & Local File Cleanup Procedure

### 5.1 What Is Verified vs. Unknown About Local Caching
- **Verified in Repository Source:**
  - Every garment/recommendation image view ([`garment/[id].tsx`](../frontend/src/app/garment/%5Bid%5D.tsx), [`GarmentCard.tsx`](../frontend/src/components/vybe/GarmentCard.tsx), [`OutfitRecommendationCard.tsx`](../frontend/src/components/vybe/OutfitRecommendationCard.tsx), [`ShoppingMissingItemRow.tsx`](../frontend/src/components/vybe/ShoppingMissingItemRow.tsx), [`index.tsx`](../frontend/src/app/%28tabs%29/index.tsx)) passes **`cachePolicy="memory-disk"`** to `expo-image`.
  - [`add.tsx`](../frontend/src/app/%28tabs%29/add.tsx) (`expo-image-picker`, `allowsEditing: true`) and [`vybeApi.ts`](../frontend/src/services/vybeApi.ts) (`expo-file-system` `File`) generate temporary local cropped image files in OS/Expo Go cache paths prior to upload.
  - **No `Image.clearDiskCache()` or `Image.clearMemoryCache()` call exists in VYBE's frontend code**, and `AsyncStorage` is not used to persist images or shopping results.
- **Unverified / Platform-Dependent Unknowns:**
  - Exact eviction timing, thumbnail persistence, and disk storage location inside **Expo Go** depend on the host Android/iOS OS build and Expo Go binary—**complete OS-level thumbnail and image-picker cache erasure cannot be guaranteed by VYBE application code**.
  - On physical phones, using the live **Camera** (`openCamera`) or choosing photos from the phone's gallery can leave copies in OS camera/gallery or picker cache directories outside VYBE's control.

### 5.2 Cautious Manual Device-Cleanup Protocol
Use a **dedicated research test phone** rather than participants' personal devices whenever possible, and use pre-staged physical flat-lay items + controlled gallery folder:
1. Force-close the **Expo Go** app completely (clears React state and `expo-image` in-memory cache).
2. **Android Test Device:** Open `Settings -> Apps -> Expo Go -> Storage & cache -> Clear cache` (note: **Clear cache** purges cached files/thumbnails; clearing storage resets Expo Go saved dev host history cleanly if needed). Inspect the phone's `Gallery / DCIM / Pictures` folders and delete any test photos captured during the session, then empty the device Gallery **Trash / Recycle Bin**.
3. **iOS Test Device:** Force-quit Expo Go (if using a dedicated test iPhone, clear any temporary test photos from `Photos` + `Recently Deleted`; note iOS does not expose a per-app "Clear Cache" button inside Settings without offloading/reinstalling Expo Go, so residual `expo-image` disk cache inside Expo Go cannot be verified cleared unless Expo Go is reinstalled or restarted cleanly after verifying Cloudinary URLs return `404`).
4. **Honest Limitation Statement:** Because Expo Go disk cache and OS media thumbnail indexes are outside VYBE's runtime control, this procedure reduces exposure substantially but **cannot mathematically guarantee zero cached image fragments** on shared hardware—making strict adherence to the **clothing-only, zero-PII photo rule** the primary safeguard.

---

## 6. Alignment Verification Against Task 5 & Task 6 Documents
- Agreeing with [`VYBE_Participant_Information_and_Consent.md`](./VYBE_Participant_Information_and_Consent.md): Discloses sequential `default-vybe-user` workspace reset, manual Cloudinary admin cleanup within `24 hours`, no instant in-app Cloudinary purge, pseudonymous `P01..P12` tracking, neutral Display Name, and exclusion of external AI/shopping APIs during core tasks.
- Agreeing with [`VYBE_Pilot_Data_Dictionary.md`](./VYBE_Pilot_Data_Dictionary.md): Zero MongoDB `_id`s, zero `userId`s, zero Cloudinary URLs/public IDs, and zero real names ever enter [`VYBE_Pilot_Data_Collection_Template.csv`](./VYBE_Pilot_Data_Collection_Template.csv).

