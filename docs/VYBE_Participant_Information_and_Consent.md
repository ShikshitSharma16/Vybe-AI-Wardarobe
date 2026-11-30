# VYBE AI Wardrobe Intelligence — Participant Information Sheet & Informed Consent Form

> [!IMPORTANT]
> **Approval Gate:** This document is a pre-study template prepared for an undergraduate final-year project pilot study. **Faculty supervisor / institutional approval is required before distributing this form or recruiting participants.**
> - **Faculty Supervisor / Guide Approval:** `[Pending Signature / Date]`
> - **Departmental / Institutional Ethics Review Reference:** `[Pending Review / Determination]`

---

## Part 1: Participant Information Sheet

### 1. Study Title
**Exploratory User Evaluation of VYBE AI Wardrobe Intelligence (Clothing Classification & Outfit Recommendation Pilot)**

### 2. Why are we doing this study?
You are invited to take part in an exploratory pilot usability and accuracy study for **VYBE**, a student final-year mobile application project for organizing personal wardrobes and generating occasion-appropriate outfit suggestions. Your participation helps us understand:
1. How accurately and easily VYBE suggests a garment's category when you crop and upload a clothing photograph.
2. How useful, clear, and well-matched VYBE's outfit recommendations and missing-item suggestions feel in practice.
3. What parts of the mobile app are confusing, slow, or need improvement.

### 3. Who can participate?
You may participate if you are **18 years or older**, able to read the English app interface, and comfortable testing VYBE on a research test phone (or bringing `4–6` **clothing-only** garment photographs). Team members who built the software are excluded from taking part as participants.

### 4. What will I be asked to do, and how long will it take?
The session takes approximately **35 to 45 minutes** in one sitting with a student researcher present:
1. **Briefing & Consent (`~5 min`):** Review this sheet and sign/confirm consent. You will be given a **pseudonymous** participant code (e.g., `P01`).
2. **Profile Setup (`~5 min`):** Choose sample style, favorite/disliked color, occasion, and budget preferences inside the test app.
3. **Clothing Upload & Classification Tasks (`~12–15 min`):** Crop and upload `6–8` **clothing-only** photos (using our flat-lay tabletop garments and/or clothing-only photos you choose). VYBE will suggest a clothing category and confidence percentage; you will confirm or correct the category before saving. *(Note: VYBE's category classifier inspects single cropped garment images only—it does not perform body scanning or full-body segmentation.)*
4. **Outfit Recommendation & Rating Tasks (`~10–12 min`):** Generate outfits for 3 everyday/event scenarios (for example, College, Office, or Formal), rate outfit suitability, color coordination, and any suggested missing wardrobe pieces, and test liking/rejecting or saving a look.
5. **Final Questionnaire (`~5–8 min`):** Complete a short usability and satisfaction questionnaire and share brief verbal/written feedback.

### 5. What data will be collected, and what will NOT be collected?
- **Collected (under pseudonymous study ID `P01..P12`):** Your assigned study code, cropped **clothing-only** test uploads, AI predicted categories/confidences, your category confirmations/edits, outfit ratings/rejections, task completion status/times, questionnaire scores, and short non-identifying comments.
- **NOT Collected:** Your real name (in study CSV logs or Profile Display Name), email, phone number, student ID/roll number, address, biometric identifiers, MongoDB/Cloudinary IDs in exported study tables, or **any photograph containing faces, identifiable people, mirrors, or personal sensitive information**.

### 6. Privacy, Cloud Storage, Pseudonymization & Manual Deletion Limits
- **How your uploads are stored:** Cropped garment photos saved during `Add Clothing` are uploaded by the backend to **Cloudinary (`vybe/garments`)** and their URLs and metadata (`Garment`, `Outfit`, `WearHistory`, `PreferenceFeedback`, `StylingConversation`, `UserProfile`) are stored in **MongoDB Atlas** under the shared test workspace (`default-vybe-user`) during your session (reset cleanly by the researcher between sessions). Your cropped garment photo sent for initial AI category suggestion (`POST /api/ai/predict`) runs locally on the study laptop's CPU in memory and is not written to disk unless you tap **Save**.
- **Important Deletion Limitation (Manual Admin Cleanup):** Deleting an item inside the mobile app removes only the database entry in MongoDB; VYBE does **not** automatically delete image files from Cloudinary or clear device thumbnail caches from inside the app. Instead, the student researcher/admin manually deletes uploaded session images from the **Cloudinary dashboard** and purges test MongoDB records within **`24 hours`** of your session (or at the supervisor-approved post-study cleanup date if you opt into error inspection).
- **No External AI Transmission During Core Tasks:** Core classification, recommendation, and feedback tasks run without sending your photos or preferences to OpenAI, Gemini, or SerpApi. External AI features (`AI Stylist`, `Style Check`, `Find Products`) are excluded from core pilot tasks.
- **Pseudonymization & Consent Separation:** During live sessions, your records are **pseudonymous** (`P____`). Signed consent forms are filed separately by the researcher with **no `Name <-> P____` lookup key**, so once session media and database test documents are cleaned up, exported study logs cannot be linked back to you.

### 7. Voluntary Participation & Right to Withdraw
Participation is **100% voluntary**. Refusing or withdrawing will **never** affect your grades, standing, or relationship with the college or researchers. You may skip any garment upload, recommendation scenario, or questionnaire item and withdraw at any time during the session—if you withdraw mid-session, we immediately stop tasks, discard your partial questionnaire/CSV logs from analysis, and trigger manual admin cleanup of any session Cloudinary uploads and MongoDB test records (`24 hours` window). Once data has been aggregated into de-identified summary tables with no identity key, individual data points cannot be isolated for removal.

### 8. Risks & Benefits
There are no anticipated physical or academic risks beyond ordinary mobile phone use (~45 minutes). There is no monetary compensation; your feedback directly improves our student software evaluation.

### 9. Contact Details
- **Student Researcher:** `[Name, Department, College Email Placeholder]`
- **Faculty Supervisor / Guide:** `[Name, Department, College Email Placeholder]`

---

## Part 2: Participant Informed Consent Form

**Pseudonymous Study Code Assigned:** `P____` *(filled by researcher; file this form strictly separate from CSV logs with no Name-to-Code index)*  
**Session Date:** `YYYY-MM-DD`

Please read each statement carefully and initial or check `[ ]` if you agree:

| # | Consent Statement | Agree (`[X]`) |
| :---: | :--- | :---: |
| **1** | I confirm that I am **18 years of age or older**, have read and understood the Participant Information Sheet above, and had the opportunity to ask questions. | `[ ]` |
| **2** | I understand that my participation is **voluntary** and that I may pause, skip any item/question, or withdraw at any time without giving a reason or facing any penalty. | `[ ]` |
| **3** | I agree to upload **clothing-only photographs** (flat-lay, tabletop, or hanger items) and will not upload photographs containing faces, identifiable people, or sensitive personal items, and will not enter my real name inside the app Profile. | `[ ]` |
| **4** | I understand that saved test garment photos are uploaded to **Cloudinary** and metadata is stored in **MongoDB Atlas** during my session, that in-app deletion removes only the database item, and that the researcher will manually delete cloud image files from Cloudinary within the stated retention window. | `[ ]` |
| **5** | I agree that my **pseudonymous / de-identified** task outcomes, ratings, timings, and scrubbed comments may be analyzed and summarized in VYBE's academic project report and presentation. | `[ ]` |
| **6** | **Post-session Image Retention Preference:** Please choose one:<br>`[ ]` Manually delete my uploaded test garment images from Cloudinary and MongoDB at post-session admin cleanup (**within 24 hours**).<br>`[ ]` Retain clothing-only crops (containing no people/identifiers) for internal academic error inspection until `[Supervisor-Approved Cleanup Date]`. | *(Select one)* |

**Participant Signature:** `______________________________` &nbsp;&nbsp; **Date:** `____ / ____ / 2026`  

**Researcher Confirmation:** I explained the protocol, answered questions, verified non-personal clothing-only photo rules, and confirmed no supervisor/course conflict exists.  
**Researcher Name & Signature:** `______________________________` &nbsp;&nbsp; **Date:** `____ / ____ / 2026`

