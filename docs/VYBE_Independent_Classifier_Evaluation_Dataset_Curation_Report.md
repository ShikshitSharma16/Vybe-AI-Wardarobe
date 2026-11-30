# VYBE AI Wardrobe Intelligence — Independent Evaluation Dataset Acquisition, Provenance & Curation Report

**Document ID:** `VYBE-ACAD-TASK13-DATASET-CURATION`  
**Audit Date:** 2026-11-30  
**Scope:** Task 13 — Acquisition, license verification, provenance tracking, duplicate/leakage screening, six-class mapping, mandatory `sweater` quality-gate curation (Reviewer 1), and local directory staging compatible with [ai-service/evaluate.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/evaluate.py).  
**Execution Boundary:** **Dataset acquisition and curation only.** No classifier inference, no evaluation metrics run, no model weight or code edits, and no Git operations were performed.

---

## 1. Source Verification, Licensing & Storage Location

### 1.1 Verified Upstream Source
- **Dataset:** Clothing Dataset (full 20-class release, `alexeygrigorev/clothing-dataset`)
- **Official Repository:** https://github.com/alexeygrigorev/clothing-dataset
- **Pinned Revision:** Branch `master`, commit `7ed86a9cc56763b6acb35e41cb35184e43a5d218` (`2021-01-17T09:36:08Z`)
- **License Verified:** `CC0-1.0` (`Creative Commons Legal Code — CC0 1.0 Universal`), verified directly via repository API (`license.spdx_id = CC0-1.0`) and upstream `LICENSE` (`7,048` bytes, SHA-256 `a2010f343487d3f7618affe54f789f5487602331c0a8d03f49e9a7c547cf0499`).
- **Source Documentation vs. Actual Contents Discrepancies:**
  - `README.md` (`2,305` bytes) describes "Over 5,000 images of 20 different classes" indexed by `images.csv` (`image`, `sender_id`, `label`, `kids`).
  - **Actual acquired inventory (`raw/`):** `images.csv` contains `5,403` labelled rows (`4,927` `kids=False`, `476` `kids=True`, `351` unique contributors), while `raw/images/` contains `5,756` JPEG files (`160,823,620` bytes). Five CSV rows (all labelled `Skip`, `kids=False`) are missing on disk, and `358` JPEG files on disk are unlabelled orphans absent from `images.csv`. In addition, the knitwear source label in `images.csv` is `"Longsleeve"` (no space). All discrepancies are logged explicitly in `manifests/provenance_manifest.csv` and `manifests/acquisition_summary.json`.

### 1.2 Git-Safety & Local Storage Selection
Inspection of [.gitignore](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/.gitignore) confirmed that `ai-service/data/` is **not** excluded from Git tracking (and `ai-service/.gitignore` does not exist). To prevent large image binaries, downloaded archives, or contributor `sender_id` metadata from entering the repository, the dataset was stored outside the Git workspace at:

`C:\Users\hp\Projects\VYBE-Evaluation-Data\clothing-dataset\`

Local layout:
- `downloads/` — Immutable GitHub commit archive (`clothing-dataset-7ed86a9cc56763b6acb35e41cb35184e43a5d218.zip`, `161,517,068` bytes)
- `raw/` — Immutable extracted upstream files (`5,756` JPEGs, `images.csv`, `README.md`, `LICENSE`)
- `curated/` — Six-class directory (`pants/`, `shirt/`, `shoes/`, `shorts/`, `sweater/`, `top/`) containing clean copies (`3,063` images total)
- `manifests/` — Machine-readable provenance, checksum, mapping/exclusion, duplicate screening, and sweater curation records
- `LICENSE` & `README.md` — Preserved CC0-1.0 license and local dataset record

---

## 2. Acquisition & Integrity Verification

Downloaded via HTTPS archive retrieval without `git` CLI operations on `2026-11-30`:
- **Archive SHA-256:** `23535b093fc9d6229809e5e317459a208cc3e9ace5d718c1764d64fe4990ab50` (`161,517,068` bytes)
- **`images.csv` SHA-256:** `35f08c1442351037b262cc7398368c9cacfb6d8e6a013780f7f2211ab856cb34` (`291,660` bytes)
- **`README.md` SHA-256:** `98f8432987467eec711cab5ba8f0a656ed5c39eff65d9e4dcbac572adc9cd6a3`
- **`LICENSE` SHA-256:** `a2010f343487d3f7618affe54f789f5487602331c0a8d03f49e9a7c547cf0499`
- **All Raw On-Disk Images Manifest SHA-256 (`5,756` files):** `a1a7b1baa73c139d571bf183d8d5b9e5cc0984d78d2642e9bb8326dafcd905da`
- **Corrupt / Unreadable Images:** **`0`** (`5,756 / 5,756` files verified via Pillow `verify()` + EXIF-aware RGB load; format is `100%` `JPEG`).
- **Offline `evaluate.py` Structural Check (Validation Only, Zero Inference):** Calling `evaluate.discover_and_validate_dataset()` on `C:\Users\hp\Projects\VYBE-Evaluation-Data\clothing-dataset\curated\` succeeded across all `3,063` staged images and all six required directories without loading `best_model/` or running inference (`curated_manifest_sha256`: `16134d63f285c9e26bc9b09febb22d88c8b165117a1c0dc7e9750da1fa7de5f9`).

---

## 3. Original Dataset Counts, Mapping & Exclusions

Across `5,761` total tracked records (`5,403` `images.csv` rows + `358` unlabelled disk orphans), filtering out non-adult (`kids=True`: `476`), missing (`5`), and unlabelled (`358`) items left **`4,922` valid adult labelled images** spanning `20` source classes.

| Source Label | CSV Total | Adult Valid (`kids=False`) | Target VYBE Class | Decision & Final Staged Count | Rule / Exclusion Reason |
| :--- | :---: | :---: | :--- | :--- | :--- |
| `Pants` | `692` | `605` | `pants` | **Included (`605`)** | Direct 1:1 mapping (`pants` -> runtime `trousers`). |
| `Shirt` | `378` | `372` | `shirt` | **Included (`371`)** | Direct mapping minus `1` visually confirmed near-duplicate (`b8bdd55f`). |
| `Shoes` | `431` | `371` | `shoes` | **Included (`370`)** | Direct mapping minus `1` mislabelled item (`c9adb406` depicting denim shorts caught on spot-check). |
| `Shorts` | `308` | `284` | `shorts` | **Included (`283`)** | Direct mapping minus `1` `pHash=0` cross-label duplicate (`6075b4a5` colliding with `Skirt`). |
| `Longsleeve` | `699` | `661` | `sweater` | **Curated (`293` kept / `368` excluded)** | Reviewer 1 inspected all `661` images; only genuine knit pullovers/cardigans kept (`manifests/sweater_candidate_review_manifest.csv`). |
| `Outwear` | `312` | `277` | `sweater` | **Curated (`4` kept / `273` excluded)** | Reviewer 1 inspected all `277` images; only `4` knit cardigans kept (`#137`, `#144`, `#246`, `#255`); coats/jackets/vests/hoodies excluded. |
| `T-Shirt` | `1,011` | `984` | `top` | **Included (`984`)** | Core `top` category (`top` -> runtime `t-shirt`). |
| `Polo` | `120` | `115` | `top` | **Included (`115`)** | Collared knit polo tops grouped under `top` (consistent with casual tops/shirts boundary review). |
| `Top` | `43` | `38` | `top` | **Included (`38`)** | Casual tops grouped under `top`. |
| `Dress` | `357` | `309` | — | **Excluded (`309`)** | Out-of-taxonomy full-body garment (`best_model/` has 6 classes). |
| `Not sure` | `228` | `221` | — | **Excluded (`221`)** | Ambiguous source label. |
| `Hat` | `171` | `161` | — | **Excluded (`161`)** | Out-of-taxonomy accessory. |
| `Skirt` | `155` | `148` | — | **Excluded (`148`)** | Out-of-taxonomy lower-body garment. |
| `Blazer` | `109` | `107` | — | **Excluded (`107`)** | Out-of-taxonomy tailored jacket. |
| `Undershirt` | `118` | `103` | — | **Excluded (`103`)** | Innerwear excluded from primary wardrobe benchmark. |
| `Hoodie` | `100` | `97` | — | **Excluded (`97`)** | No `hoodie` class in deployed 6-class ViT checkpoint ([config.json](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/models/clothing-classifier/best_model/config.json)). |
| `Other` | `67` | `39` | — | **Excluded (`39`)** | Miscellaneous / unmapped source tag. |
| `Blouse` | `23` | `23` | — | **Excluded (`23`)** | Ambiguous boundary between woven `shirt` and casual `top`. |
| `Skip` | `12` | `6` (+`5` missing) | — | **Excluded (`11`)** | Discarded upstream (`5` also missing on disk). |
| `Body` | `69` | `1` (mostly `kids=True`) | — | **Excluded (`1`)** | Bodysuit outside 6-class garment scope. |
| **Staged Totals (`curated/`)** | — | — | **All 6 VYBE Classes** | **`3,063` total** | `pants`: `605`, `shirt`: `371`, `shoes`: `370`, `shorts`: `283`, `sweater`: `297`, `top`: `1,137` (`+ 2,698` excluded = `5,761` records). |

---

## 4. Mandatory `sweater` Quality Gate Results (Reviewer 1 Complete; Reviewer 2 Pending)

1. **Written Class-Boundary Rule Applied:** Accepted **only** unambiguous knitted garments with sweater weight/structure (cable, ribbed, chunky, or fine-gauge knit pullovers, crewnecks, v-necks, turtlenecks, quarter-zip knit sweaters, and open/button/zip knit cardigans) with **no hood**. Rejected all hoodies, French-terry/fleece athletic sweatshirts, thin jersey long-sleeve t-shirts/raglans, woven blouses/button-down shirts, jackets/coats, toddler/child-proportioned garments misflagged `kids=False` (e.g., `#461`), and borderline/ambiguous jersey-rib hybrids.
2. **Candidate Coverage:** Every single adult candidate across `Longsleeve` (`661`) and `Outwear` (`277`) — **`938` images total** — was inspected directly on indexed contact sheets without using the VYBE classifier.
3. **Reviewer 1 Outcome:**
   - `Longsleeve`: **`293`** accepted knit pullovers/cardigans; `368` rejected.
   - `Outwear`: **`4`** accepted knit cardigans (`#137`, `#144`, `#246`, `#255`); `273` rejected.
   - Total Reviewer-1 curated `sweater` count: **`297`** images (exceeding Task 12's `>= 100` minimum threshold).
4. **Open Second-Reviewer Gate (Honesty & Non-Fabrication):** `manifests/sweater_candidate_review_manifest.csv` records Reviewer 1's visual decision and rationale for all `938` candidates, with `reviewer_2_decision = PENDING_SECOND_INDEPENDENT_REVIEWER` and `adjudication_decision = PENDING_SECOND_REVIEWER_ADJUDICATION`. **No second-reviewer decisions or inter-annotator agreement statistics were fabricated.** Final adjudication by an independent human reviewer is required prior to running Task 14 evaluation.

---

## 5. Duplicate, Contributor-Group & Direct-Class Spot-Check Findings

### 5.1 Duplicate & Perceptual-Hash Screening
- **Exact SHA-256 Duplicates:** `1` pair (`EXACT_0001`) between an excluded `Undershirt` row and an unlabelled orphan file. Zero exact byte duplicates among target adult classes.
- **Perceptual Hashing (`64`-bit DCT `pHash` + `64`-bit `dHash`) + Rotation-Invariant `pHash` (`0°/90°/180°/270°` on `297` sweaters):**
  - Screened `1,282` pairs at `pHash <= 10` (`420` cross-label) and generated visual pair sheets for all `64` tight candidate pairs (`pHash <= 6`, logged in `manifests/tight_dup_visual_audit.csv`).
  - Visual inspection confirmed `61/64` tight pairs were distinct garments shot against matching floor/hanger backgrounds, and isolated **`3` true/suspicious duplicate collisions**:
    1. `P17` (`pHash=4, dHash=9`): duplicate dark quilted jacket in excluded `Outwear` (both already excluded).
    2. `P35` (`pHash=0, dHash=0`): identical black denim cutoff image labelled **both** `Shorts` (`6075b4a5`) and excluded `Skirt` (`637a56e4`) -> excluded `Shorts` copy `6075b4a5`.
    3. `P51` (`pHash=6, dHash=6`): near-identical pale grey collared shirt (`b8bdd55f` vs `91ac9d20`) -> excluded duplicate `b8bdd55f`.
  - Visual inspection of suspicious purple marled sweater candidates (`#115`, `#134`, `#148`) at full resolution confirmed three distinct sweaters; rotation-invariant `pHash <= 6` found zero rotated duplicate sweaters (`0` pairs except distinct `368ef683` vs `a034c20c`).

### 5.2 Contributor (`sender_id`) Concentration & Direct-Class Spot-Checks
- **Contributor Skew (`332` adult senders):** In line with upstream Tagias batch photography, single-contributor concentration is notable: top contributor share reaches **`32.9%` in `shoes`** (`122/371`), **`22.8%` in `shirt`** (`85/372`), **`21.5%` in `pants`** (`130/605`), **`14.7%` in `sweater_candidate`** (`138/938`), **`13.5%` in `top`** (`153/1137`), and **`13.0%` in `shorts`** (`37/284`). Per-sender stratification or capped subsampling should be considered when reporting Task 14 error bounds (`sender_id` values are retained hashed/metadata-only inside private local manifests and omitted from public reports).
- **Direct-Class Spot-Check (`180` random adult images: `36` per direct class, `seed=42`):**
  - `pants` (`36/36` valid trousers/jeans/sweatpants/leggings; includes cropped/thermal variants).
  - `shorts` (`35/36` shorts + `1` borderline cropped capri).
  - `shirt` (`35/36` collared button-downs + `1` longsleeve knit polo).
  - `shoes` (`35/36` footwear + **`1` severe mislabel `c9adb406`** depicting denim shorts -> **excluded**; indicates `~2.8%` sample label noise in `Shoes`).
  - `top` (`33/36` tees/polos + `3` boundary edge cases: dress-tunic, short-sleeve knit sweater, longsleeve polo -> `~8.3%` sample boundary ambiguity in `Top`).
  - **Dataset Limitation Note:** Because only `180` random direct-class images (`~6.5%` of `2,766` direct-class items) were visually inspected, residual crowdsourced label noise (`~3–8%` in `Shoes`/`Top`) remains present in uninspected direct-class photos unless exhaustive human review is performed before Task 14.

### 5.3 Residual Historical Overlap Risk
Because the original Fashionpedia training (`6,000`), validation (`120`), and test (`1,200`) manifests for `best_model/` remain missing (`GAP-02` in [VYBE_Classifier_Reproducibility_and_Provenance_Audit.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/docs/VYBE_Classifier_Reproducibility_and_Provenance_Audit.md)), zero overlap with historical training data cannot be guaranteed mathematically. However, upstream provenance here (Toloka/community/Tagias contributors under CC0-1.0) is independent of Fashionpedia's web/editorial photo sources (Flickr, Unsplash, Pexels, Burst).

---

## 6. Readiness Decision & Conditions for Task 14

### Decision: **`CONDITIONAL — specific gaps remain`**

`curated/` meets every technical, licensing, integrity, and directory-contract requirement for [ai-service/evaluate.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/evaluate.py) (`3,063` verified RGB JPEGs across all six classes, CC0-1.0 cleared, zero inference executed), **but Task 14 evaluation must not be treated as final human-adjudicated ground truth until the following gaps are closed**:
1. **Second Independent Human Reviewer (`sweater` Quality Gate — Required by Section 6.5–6.6):** An independent human reviewer must audit `C:\Users\hp\Projects\VYBE-Evaluation-Data\clothing-dataset\manifests\sweater_candidate_review_manifest.csv`, populate `reviewer_2_decision`, and adjudicate any disagreements against `Reviewer 1` (`297` accepted / `641` rejected) before locking `curated/sweater/`.
2. **Optional Direct-Class Noise & Contributor-Skew Handling:** Either perform visual sweep of `Shoes`/`Top` (or explicitly report the estimated residual label noise and per-`sender_id` sensitivity alongside full `curated/` metrics in Task 14).
3. **Immutable Evaluation Discipline:** Do not modify `evaluate.py`, checkpoint weights, or `CONFIDENCE_THRESHOLD = 0.65` using curated evaluation results.

---

## 7. Artifact Index

- **Report (Workspace):** [VYBE_Independent_Classifier_Evaluation_Dataset_Curation_Report.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/docs/VYBE_Independent_Classifier_Evaluation_Dataset_Curation_Report.md)
- **Dataset Root (External, Non-Git):** `C:\Users\hp\Projects\VYBE-Evaluation-Data\clothing-dataset\`
  - `LICENSE` (CC0-1.0) & `README.md`
  - `downloads\clothing-dataset-7ed86a9cc56763b6acb35e41cb35184e43a5d218.zip`
  - `raw\` (immutable extracted upstream snapshot)
  - `curated\{pants,shirt,shoes,shorts,sweater,top}\` (`3,063` images staged)
  - `manifests\acquisition_summary.json`
  - `manifests\provenance_manifest.csv` (`5,761` rows)
  - `manifests\mapping_and_exclusions.json`
  - `manifests\duplicate_screening_report.json` & `manifests\duplicate_pairs.csv` & `manifests\tight_dup_visual_audit.csv`
  - `manifests\sweater_candidate_review_manifest.csv` (`938` rows)
  - `manifests\dataset_integrity_checksums.json`

