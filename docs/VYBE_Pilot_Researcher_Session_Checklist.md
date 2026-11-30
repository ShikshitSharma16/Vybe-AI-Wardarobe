# VYBE AI Wardrobe Intelligence — Pilot Researcher Session Checklist

**Instructions:** Print or fill one checklist per sequential participant session.  
**Pseudonymous Study ID:** `P____` *(No real names on this sheet)* &nbsp;|&nbsp; **Date:** `YYYY-MM-DD` &nbsp;|&nbsp; **Target Clean Environment:** `[ ] Non-Prod Pilot DB & Cloudinary Verified`

> [!IMPORTANT]
> **Hard Session Gate:** Do **NOT** begin Phase 2 (Participant Arrival & Consent) unless **Section 1** confirms the previous participant's MongoDB, Cloudinary, and device cleanup were verified and signed off.

---

## 1. Before Participant Arrival *(Facilitator + Authorized Admin)*
- [ ] **Prior Teardown Verified:** Previous session checklist (`P(n-1)`) shows all cleanup boxes checked and signed by Authorized Admin *(or "N/A — First Session")*.
- [ ] **Non-Prod Services Verified:** Express backend (`<PILOT_MONGODB_URI>`) `/api/health` returns `200` (`default-vybe-user`); CPU ViT service (`ai-service/main.py`) `/health` responds cleanly; `OPENAI_API_KEY`, `GEMINI_API_KEY`, `SERPAPI_API_KEY` disabled/unused for core session.
- [ ] **MongoDB Clean Baseline Verified across all 6 Collections:**
  - `garments`: `0` participant uploads (exact starter `SEED` allowlist only, if used)
  - `outfits`: `0` | `wearhistories`: `0` | `preferencefeedbacks`: `0` | `stylingconversations`: `0`
  - `userprofiles`: Reset to `'VYBE Stylist Demo'` with empty `learnedSignals`
- [ ] **Device Ready:** Research test device Expo Go cache/storage refreshed; zero leftover images in test Gallery/Trash; starter garments ready on flat-lay surface.
- [ ] **Forms Ready:** Blank Consent Sheet (filed separately), printed Questionnaire packet (`P____`), stopwatch/timer, Admin transient teardown scratchpad (kept separate from CSV).

---

## 2. Briefing, Consent & Pseudonym Assignment *(Est. 5 min)*
- [ ] Participant confirmed `>= 18` years old and not a VYBE development team member.
- [ ] Participant read [`VYBE_Participant_Information_and_Consent.md`](./VYBE_Participant_Information_and_Consent.md) and had questions answered (including **24-hour manual Cloudinary/MongoDB cleanup disclosure**).
- [ ] Signed Consent Form collected (`Part 2` boxes 1–6 checked, post-session deletion preference selected) and **filed separately** with zero `Name <-> P____` cross-reference list.
- [ ] Remind participant: participation is voluntary; any garment or question may be skipped (`NA_SKIPPED`).
- [ ] Record Admin `session_start_utc` (`__________________Z`) in private teardown scratchpad only.

---

## 3. Profile Preparation *(Est. 5 min)*
- [ ] Participant opens `Profile` tab (`profile.tsx`).
- [ ] **Neutral Display Name Verified:** Confirm `DISPLAY NAME` remains **`VYBE Stylist Demo`** (do **NOT** type real name or initials).
- [ ] Participant selects sample style preferences, favorite/disliked colors, occasions, budget tier, preferred season, and saves (`Personalization Enabled = ON`).
- [ ] Record Task `T1` outcome status & completion time (`sec`) on `OBS-1`.

---

## 4. Clothing-Only Screening & Classification Tasks (`Part A: C1–C4`, *Est. 12–15 min*)
- [ ] **Pre-Upload Screening Rule Enforced:** Facilitator visually verified **every** photo shows clothing only (flat-lay/hanger/neutral backdrop; **no faces, mirrors, body parts, people, or personal labels**).
- [ ] Participant cropped & uploaded `6–8` items in `Add Clothing` (`add.tsx`) covering:
  - `>= 4` items in 6-class taxonomy (`Shirt`, `T-shirt`/`Top`, `Trousers`, `Shoes`, `Shorts`, `Sweater`)
  - `>= 2` items outside 6-class taxonomy (`Jeans`, `Jacket`, `Blazer`, `Hoodie`) or low-confidence crops for manual correction
- [ ] Logged per-image trial rows (`C-01..C-08`) noting exact JSON values (if inspected) or `BELOW_0.65_UI_HIDDEN` on `< 0.65` trials without guessing numbers.
- [ ] Participant completed Classification questions `CQ1–CQ5`.
- [ ] Record Tasks `T2` & `T3` outcomes & times (`sec`) on `OBS-1`.

---

## 5. Outfit Recommendation Tasks (`Part B: R1–R3`, *Est. 10–12 min*)
- [ ] Stayed strictly inside `Outfits -> Generate` (did **NOT** trigger external `AI Stylist`, `Style Check`, or `Find Products`).
- [ ] Ran `R1` (Casual/College), `R2` (Office/Formal showing `Suggested Missing Items`), and `R3` (submit `Like` / `Not for me` + star rating/reason or `Save Look`, then re-generate).
- [ ] Participant completed `RQ1–RQ7` (`RQ6` marked `NA_COMPLETE_OUTFIT` if `missing_items_count = 0`).
- [ ] Record Tasks `T4` & `T5` outcomes & times (`sec`) on `OBS-1`.

---

## 6. Overall Usability & Session Teardown *(Est. 5–8 min)*
- [ ] Participant completed `U1–U8` and open-ended prompts `U9–U11`.
- [ ] Verified CSV row entry for `P____` contains **no names, no emails, no MongoDB `_id`s, and no Cloudinary `imageUrl`s**.
- [ ] Recorded Admin `session_end_utc` (`__________________Z`) in private teardown scratchpad and thanked/dismissed participant.

---

## 7. Authorized Admin Cleanup Confirmation *(Complete Before Next Participant)*

### A. Pre-Deletion Target Identification & MongoDB Cleanup
- [ ] Extracted all session-uploaded `public_id`s from MongoDB `garments` (`createdAt >= session_start_utc`, excluding `SEED_PUBLIC_IDS`) into private transient scratchpad **before** deleting MongoDB rows.
- [ ] Deleted session `garments` (or restored clean starter `SEED` baseline).
- [ ] Deleted **all** documents (`default-vybe-user` + null/`$exists: false`) in:
  - [ ] `outfits` (`count = 0` verified)
  - [ ] `wearhistories` (`count = 0` verified)
  - [ ] `preferencefeedbacks` (`count = 0` verified)
  - [ ] `stylingconversations` (`count = 0` verified)
- [ ] Reset/deleted `userprofiles` (`default-vybe-user` back to `'VYBE Stylist Demo'` with empty `learnedSignals`).
- [ ] Restarted backend Node process if any cached endpoint was touched.

### B. Cloudinary Asset Deletion & Confirmation
- [ ] Cross-checked Cloudinary `vybe/garments` for uploads in `[session_start_utc, session_end_utc]` (including any orphaned failed-save uploads).
- [ ] Manually deleted all identified session assets from Cloudinary **and emptied Trash/backup** if enabled (excluding `SEED_PUBLIC_IDS`).
- [ ] Confirmed asset URLs/search window return zero remaining session uploads (`404` / empty).
- [ ] Destroyed transient Admin scratchpad containing session `imageUrl`s / `public_id`s.
- [ ] Any deletion failure? `[ ] No` &nbsp; `[ ] Yes -> Logged INC-__________, BLOCKED NEXT SESSION, escalated to Supervisor`

### C. Device Cache & Media Cleanup
- [ ] Force-stopped **Expo Go** on research device.
- [ ] Cleared Expo Go cache (Android Settings -> Clear Cache; iOS restart/reinstall note applied where applicable).
- [ ] Deleted any test photos taken on research phone's Gallery/Photos + emptied Recently Deleted / Trash.
- [ ] Re-opened VYBE in Expo Go and confirmed Wardrobe, Saved Looks, History, and Profile reflect clean baseline.

---

## 8. Researcher & Administrator Sign-Off
| Sign-Off Gate | Status | Name / Initials | Timestamp (`YYYY-MM-DD HH:MM`) |
| :--- | :---: | :--- | :--- |
| **Evaluation Data De-Identified & Logged (`P____`)** | `[ ] Verified` | | |
| **MongoDB (6 Collections) + Cloudinary + Device Clean** | `[ ] Verified  [ ] BLOCKED` | | |
| **Cleared to Start Next Participant Session?** | `[ ] YES  [ ] NO` | | |

