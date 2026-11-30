# VYBE AI Wardrobe Intelligence — Independent Classifier Evaluation Dataset Selection & Readiness Audit

**Document ID:** `VYBE-ACAD-TASK12-EVAL-AUDIT`  
**Audit Date:** 2026-11-30  
**Scope:** Read-only readiness audit and evaluation plan for VYBE's offline six-class ViT garment classifier (`ai-service/models/clothing-classifier/best_model/`) and offline evaluator (`ai-service/evaluate.py`).  
**Execution Status:** Documentation and research only. No external datasets were downloaded, no dataset manifests were generated from real images, no inference was run on external datasets, and no model weights or source files were modified.

---

## 1. Executive Summary

| Audit Dimension | Finding |
| :--- | :--- |
| **Evaluation Tooling Status** | **READY** — `ai-service/evaluate.py` and `ai-service/tests/test_evaluate.py` validate `<data-dir>/<class>/` structure strictly, enforce offline checkpoint loading (`local_files_only=True`), compute overall/macro/per-class metrics, 6×6 confusion matrix, 10-bin ECE, threshold sensitivity (`0.50`–`0.90` including runtime default `0.65` and the mandatory `top` manual-review rule), and CPU batch/per-image latency. |
| **Why Fresh Independent Evaluation Is Required** | Historical test metrics (`1,072 / 1,200 = 89.33%` accuracy, `0.8927` macro-F1 in `ai-service/models/clothing-classifier/final_test_results.json`) are reported against an archived Fashionpedia-derived test split whose original image IDs (`original_image_id`), split manifests, and `group_id` leakage-isolation evidence are missing (`GAP-02` in `docs/VYBE_Classifier_Reproducibility_and_Provenance_Audit.md`). |
| **Preferred Primary Dataset Candidate** | **`alexeygrigorev/clothing-dataset` (full 20-class crowdsourced release, CC0-1.0)** — completely independent of Fashionpedia, Public Domain (`CC0-1.0`) for both images and metadata (`images.csv`), single-garment user-submitted photos matching VYBE's mobile upload domain, and clean coverage for **5 of 6 classes** (`pants`, `shoes`, `shorts`, `shirt`, `top`), with a **required curation step** to isolate knit pullovers/cardigans from `Long sleeve` (`699` images) and `Outwear` (`312` images) for VYBE's `sweater` class. |
| **Preferred Supplemental / Backup Candidate** | **Open Images V7 (Google)** — **CC BY 4.0** annotations with image-level **CC BY 2.0** attributions; usable only after per-image CC BY 2.0 license verification, single-garment bounding-box cropping, and strict perceptual/URL deduplication against Flickr (because Fashionpedia also sourced images from Flickr). |
| **Readiness Verdict** | **`CONDITIONAL GO`** — Ready to proceed to dataset curation and held-out execution **only after** satisfying 5 explicit gating conditions (single-garment `sweater` curation & dual-annotator review, license/provenance manifest logging, deduplication & `sender_id` screening, strict exclusion/separate reporting of out-of-scope classes, and locked single-pass execution without threshold/weight tuning). |

---

## 2. Existing Classifier & Evaluation-Tool Readiness

Inspection of VYBE's classifier artifacts and evaluation tooling confirms that the inference contract and offline evaluation pipeline are internally consistent and operational.

### 2.1 Deployed Model & Runtime Contract

From [config.json](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/models/clothing-classifier/best_model/config.json), [preprocessor_config.json](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/models/clothing-classifier/best_model/preprocessor_config.json), [main.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/main.py), and [README.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/models/clothing-classifier/README.md):

- **Architecture & Backbone:** `ViTForImageClassification` fine-tuned from `google/vit-base-patch16-224-in21k` (`12` hidden layers, `768` hidden size, `12` attention heads, `3072` intermediate size, `gelu` activation, `16` patch size, `float32`, saved with `transformers_version: "5.20.2"`). `model.safetensors` stores `200` tensors including `classifier.weight: [6, 768]`.
- **Preprocessing (`ViTImageProcessor`):** Resizes inputs to `224 × 224` RGB (`num_channels: 3`, `resample: 2`), rescales by `1/255` (`0.00392156862745098`), and normalizes with `image_mean = [0.5, 0.5, 0.5]` and `image_std = [0.5, 0.5, 0.5]`.
- **Offline Enforcement:** `ai-service/main.py` loads both processor and model with `local_files_only=True` from `models/clothing-classifier/best_model`.
- **Six-Class Index & Runtime VYBE Mapping:**

| Class Index | Model Label (`id2label`) | Runtime VYBE Category (`VYBE_CATEGORY_BY_MODEL_LABEL`) | Runtime Confidence / Review Policy (`ai-service/main.py`) |
| :---: | :--- | :--- | :--- |
| `0` | `pants` | `trousers` | Auto-accepted when `confidence >= 0.65`; otherwise manual selection required |
| `1` | `shirt` | `shirt` | Auto-accepted when `confidence >= 0.65`; otherwise manual selection required |
| `2` | `shoes` | `shoes` | Auto-accepted when `confidence >= 0.65`; otherwise manual selection required |
| `3` | `shorts` | `shorts` | Auto-accepted when `confidence >= 0.65`; otherwise manual selection required |
| `4` | `sweater` | `sweater` | Auto-accepted when `confidence >= 0.65`; otherwise manual selection required |
| `5` | `top` | `t-shirt` | **Always requires manual selection** (`MANUAL_SELECTION_REQUIRED_LABELS = {"top"}`) regardless of confidence |

> [!IMPORTANT]
> **Six-Class Model vs. Eight-Class Prototype Scope:** [audit_fashionpedia.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/audit_fashionpedia.py), [select_fashionpedia_pilot.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/select_fashionpedia_pilot.py), and [DATASET_REVIEW.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/DATASET_REVIEW.md) document a separate exploratory 8-class dataset-curation workflow (`hoodie`, `jeans`, `shirt`, `shoes`, `shorts`, `sweater`, `t-shirt`, `trousers`). The deployed production checkpoint (`best_model/`) and [evaluate.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/evaluate.py) strictly operate on the **6-class** label space above. Independent evaluation of `best_model/` must align strictly to those 6 labels (`pants`, `shirt`, `shoes`, `shorts`, `sweater`, `top`) and must not include unmapped out-of-vocabulary categories (`hoodie`, `dress`, `skirt`, `coat/jacket`) inside primary accuracy folders.

### 2.2 Evaluation Script Contract (`ai-service/evaluate.py`)

Inspected across all `897` lines of [evaluate.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/evaluate.py) and verified by [test_evaluate.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/tests/test_evaluate.py):

- **Expected Directory Contract:** `<data-dir>/` must contain **exactly** the 6 non-empty subdirectories `pants/`, `shirt/`, `shoes/`, `shorts/`, `sweater/`, and `top/`. `discover_and_validate_dataset()` raises `DatasetValidationError` (CLI exit code `2`) if any directory is missing, empty, unknown, contains nested subdirectories, contains stray top-level files, uses unsupported extensions, or contains corrupt/unreadable images. No failing image is ever silently skipped.
- **Supported Formats:** `COMMON_RASTER_FORMATS = {"JPEG", "PNG", "WEBP", "BMP", "TIFF", "GIF", "MPO", "PPM"}`; every file is verified via Pillow `verify()` and converted to `"RGB"`.
- **CLI Parameters:** `--data-dir` (required), `--output-dir` (required), `--batch-size` (default `8`), `--latency-warmup` (default `2`), `--latency-runs` (default `10`).
- **Generated Artifacts:**
  1. `evaluation_results.json` — model config snapshot, dataset sample counts, overall accuracy, macro precision/recall/F1, cross-entropy loss (mean NLL), per-class metrics, confusion matrix, 10-bin ECE, threshold sweep (`0.50`–`0.90` step `0.05`, flagging `0.65` as runtime default), and warm-up-excluded CPU forward-pass latency (`mean`, `p50`, `p95` per batch and per image).
  2. `per_class_metrics.csv`
  3. `threshold_analysis.csv`
  4. `confusion_matrix.csv`
  5. `reliability_bins.csv`
- **Automated Verification State:** Offline unit tests (`ai-service/.venv/Scripts/python.exe -m unittest discover -s ai-service/tests -v`) verify confusion matrix, macro metrics, 10-bin ECE, `top`/threshold gating (`0.65` and zero-accepted edge case), dataset validation rejections, offline Hugging Face mode (`HF_HUB_OFFLINE=1`, `TRANSFORMERS_OFFLINE=1`), and artifact generation on synthetic fixtures (`10/10` tests passing across `test_api.py` and `test_evaluate.py`).

### 2.3 Historical Baseline Limitation

- [final_test_results.json](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/models/clothing-classifier/final_test_results.json) records `1,200` test images (`200` per class), `test_accuracy: 0.893333...` (`1,072 / 1,200`), `test_macro_f1: 0.892677...`, and `test_loss: 0.490946...`.
- [training_history.json](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/models/clothing-classifier/training_history.json) records `3` epochs (`110/120`, `109/120`, `109/120` validation accuracy).
- As established in [VYBE_Classifier_Reproducibility_and_Provenance_Audit.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/docs/VYBE_Classifier_Reproducibility_and_Provenance_Audit.md) and [VYBE_SRS_Addendum.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/docs/VYBE_SRS_Addendum.md), those metrics represent an **unverified historical test snapshot** without recoverable per-image provenance. They establish a reference point only and cannot serve as independent external validation.

---

## 3. Dataset Candidate Comparison

Seven external dataset candidates were evaluated across taxonomy coverage (all 6 VYBE labels), image domain parity (isolated RGB real-world garments vs. street/runway scenes vs. synthetic icons), license clarity, accessibility, and independence from Fashionpedia.

| Dataset Candidate | Scale & Framing | Annotation / Metadata License | Image Rights & Access Gate | Coverage of All 6 VYBE Classes | Independence vs. Fashionpedia | Suitability Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`alexeygrigorev/clothing-dataset` (full, 20 classes) & `clothing-dataset-small` (top-10 subset)** | `5,000+` images (`full`), `~3,781` images (`small`); single-garment user-submitted photos | **CC0 1.0 (Public Domain)** | **CC0 1.0 (Public Domain)**; direct GitHub & Kaggle download without NDA/approval | **5/6 directly** (`Pants`, `Shoes`, `Shorts`, `Shirt`, `T-Shirt`/`Top`); **`sweater` requires visual curation** out of `Long sleeve` (`699`) & `Outwear` (`312`) | **High** — crowdsourced independently via Toloka, community contributors, and Tagias | **Preferred Primary** (subject to `sweater` curation & label QA) |
| **Open Images V7 (Google)** | `600` boxable classes across multi-object web photos; requires bbox cropping to isolate single items | **CC BY 4.0** (Google LLC annotations) | Individual images indexed as **CC BY 2.0** (Flickr); Google disclaims warranty and mandates per-image verification | **Partial** (`Trousers`/`Jeans`, `Shorts`, `Shirt`, `Footwear`, `Clothing`, `Coat`, `Jacket`; **no dedicated `Sweater` or `T-shirt` boxable class**) | **Medium-Low** — shares Flickr image sourcing with Fashionpedia | **Preferred Backup / Supplemental** (only for `sweater` top-up with strict per-image checks) |
| **ModaNet (`eBay/modanet` over PaperDoll / Chictopia)** | `55,176` street-fashion outfit photos (`52,377` train / `2,799` val); multi-garment polygons requiring mask/bbox crops | **CC BY-NC 4.0** (`eBay/modanet`) | Underlying PaperDoll/Chictopia images fetched externally via legacy URLs/torrents (link rot & per-image street-photo clearance risk) | **Coarse collision** — `Pants`, `Shorts`, `Footwear`+`Boots` exist, but single `Top` meta-category merges shirts, t-shirts, blouses, and sweaters | **Medium** — Chictopia street photos rather than Fashionpedia's primary sources, though web-street fashion style overlaps | **Fallback Only** (blocked on license/access/top-taxonomy collapse) |
| **Fashionpedia (`cvdfoundation/fashionpedia`)** | Everyday & celebrity fashion scenes with `27` main apparel categories & `294` attributes (`train2020`, `val2020`, `test`) | **CC BY 4.0** (ontology & annotations) | CVDF **does not own image copyright**; mixed Flickr, Unsplash, Burst, Freestocks, Kaboompics, Pexels terms (`DATASET_REVIEW.md`) | **Yes** (`pants`, `shorts`, `shoe`, `sweater`+`cardigan`, `shirt, blouse`, `top, t-shirt, sweatshirt`) | **Low / Compromised** — documented origin of historical `best_model/` training (`GAP-02` lacks train ID exclusions) | **Excluded** as primary independent test set due to leakage & mixed copyright |
| **DeepFashion (Category & Attribute) & DeepFashion2 (`switchablenorms`)** | DeepFashion: `~289,222` images (`50` categories). DeepFashion2: `491K` images / `801K` items (`13` categories) | Custom non-commercial academic EULA (DeepFashion2 aligns with `CC BY-NC-SA 4.0` restrictions) | Password/form-gated research agreements; commercial use & public redistribution strictly prohibited; third-party image rights remain user burden | **Incomplete (5/6)** — **neither benchmark contains a `shoes`/`footwear` class** (`evaluate.py` fails hard on missing `shoes/`) | **Medium** — commercial store & consumer photos, distinct source pipeline from Fashionpedia | **Disqualified** for standalone 6-class evaluation (missing `shoes` + gated EULA) |
| **Fashion Product Images Dataset (`paramaggarwal`, Myntra)** | `~44,000+` e-commerce catalog photos (`styles.csv` + clean white-background product shots) | **MIT License** on Kaggle dataset wrapper | Derived by scraping **Myntra** commercial retail catalog; underlying brand/product photography copyright is not cleared for commercial redistribution | Fine-grained `articleType` spans tops, shirts, trousers, shorts, sweaters, and footwear | **High** (Indian retail catalog vs. Fashionpedia street/editorial photography) | **Not Recommended as Primary** (retail copyright ambiguity + studio-white background domain shift) |
| **Fashion-MNIST (`zalandoresearch/fashion-mnist`)** | `70,000` (`60,000` train / `10,000` test) grayscale `28 × 28` catalog silhouettes (`10` classes) | **MIT License** | Cleared academic MIT release (Zalando Research) | Incompatible class semantics (`Pullover`, `Coat`, `Sandal`/`Sneaker`, `Shirt`, `T-shirt/top`, `Trouser`; **no `shorts`**) | **High** (synthetic thumbnail benchmark) | **Disqualified** (severe domain, channel, resolution `28×28` vs `224×224` RGB, and missing-class mismatch) |

### Key Analytical Takeaways

1. **No single public-domain dataset mirrors VYBE's exact 6-class taxonomy out of the box.** Every independent dataset requires either explicit exclusion of out-of-scope garments (`Dress`, `Skirt`, `Hat`, `Outwear`/`Coat`), collapsing fine-grained subclasses, or visual curation for `sweater`.
2. **Domain match matters as much as label names.** VYBE evaluates user-uploaded individual clothing photos (`224 × 224` RGB) inside a personal wardrobe app. Multi-person street scenes (`Fashionpedia`, `ModaNet`, `Open Images`) introduce background clutter, overlapping outfits, and bounding-box crop dependencies, whereas `alexeygrigorev/clothing-dataset` consists directly of single-garment user photos laid flat or hung/worn simply.
3. **E-commerce studio catalogs (`Fashion Product Images`) vs. everyday user uploads:** Even setting aside Myntra catalog copyright ambiguity, pure white-background catalog shots tend to inflate or distort cross-domain metrics relative to real mobile wardrobe photos.

---

## 4. Source & License Findings

1. **Annotation License ≠ Image License (Critical Legal Distinction):**
   - For **Fashionpedia** (`CC BY 4.0` annotations) and **Open Images V7** (`CC BY 4.0` annotations, **CC BY 2.0** image tags), the dataset publishers explicitly disclaim copyright ownership over the underlying images. As already documented in [DATASET_REVIEW.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/DATASET_REVIEW.md) for VYBE's local Fashionpedia scripts, `image_license` strings are only initial metadata clues and do not clear redistribution or commercial use without per-image source verification.
   - For **DeepFashion** and **DeepFashion2**, access requires accepting a non-commercial research agreement (`CC BY-NC-SA 4.0`-equivalent on DeepFashion2; password-protected CUHK academic agreement on DeepFashion), banning commercial exploitation and public redistribution of dataset files.
   - For **ModaNet**, the polygon annotations in `eBay/modanet` carry **CC BY-NC 4.0**, while the underlying PaperDoll/Chictopia street photos are hosted outside the repo via third-party URLs/archives with documented link-rot risk and non-cleared third-party portrait/image terms.
   - For **Kaggle Fashion Product Images (`paramaggarwal`)**, although the Kaggle wrapper lists an MIT license for metadata packaging, the underlying product photographs originate from scraped Myntra retail listings where individual brand copyright remains uncleared.
2. **Why `alexeygrigorev/clothing-dataset` Is License-Cleanest:**
   - Both the metadata (`images.csv`) and the images were crowdsourced specifically for open ML release (Toloka, community contributors, and Tagias) under **CC0 1.0 Universal (Public Domain Dedication)**.
   - CC0 requires no EULA form, permits unrestricted academic and technical inspection, and creates zero conflict if summary evaluation statistics, confusion examples (de-identified/metadata-referenced), or curation manifests are archived for academic submission.
   - **Operational check required prior to staging:** Verify license header (`LICENSE`) inside the pinned GitHub repository commit / Kaggle download metadata at acquisition time, and exclude any broken or user-flagged images (`Not sure`, `Other`, `Skip`).

---

## 5. Exact Six-Class Mapping Table (`alexeygrigorev/clothing-dataset` — All 20 Labels)

Because `alexeygrigorev/clothing-dataset` (full `20`-class release) is the strongest independent primary candidate, every single one of its `20` documented classes (`images.csv` `label` column) must be explicitly mapped, curated, or excluded before creating `<data-dir>/<class>/` folders for `evaluate.py`.

> [!WARNING]
> **Critical Finding on `clothing-dataset-small` vs. Full `clothing-dataset`:** The smaller tutorial subset (`alexeygrigorev/clothing-dataset-small`, 10 classes) drops `Hoodie`, `Blouse`, `Polo`, `Blazer`, `Top`, `Body`, and `Undershirt`, leaving only `longsleeve` (`~576`) where knit sweaters and long-sleeve tees are mixed together. **Do NOT blindly rename `longsleeve` -> `sweater`.** Doing so mixes knitted sweaters with casual long-sleeve t-shirts and invalidates the semantic distinction between `sweater` and `top` (`t-shirt`). Use the **full 20-class `clothing-dataset`** and perform documented visual curation for `sweater` (and ambiguous tops).

| Original Label (`alexeygrigorev/clothing-dataset`) | Documented Count (Full Dataset where published) | Target VYBE Label (`best_model`) | Decision | Reason & Curation Rule |
| :--- | :---: | :--- | :--- | :--- |
| **`Pants`** | `692` | `pants` | **Include** | Direct 1:1 semantic match (`best_model` `pants` maps at runtime to VYBE `trousers`, covering jeans, chinos, slacks, and sweatpants). Exclude multi-item outfit photos or `kids == True` if scoping adult wardrobe cleanly. |
| **`Shoes`** | `431` | `shoes` | **Include** | Direct 1:1 semantic match across sneakers, boots, dress shoes, and sandals. Exclude stray single-sock or occluded full-body shots where footwear is tiny. |
| **`Shorts`** | `308` | `shorts` | **Include** | Direct 1:1 semantic match across denim, athletic, and casual shorts. |
| **`T-Shirt`** | `1,011` | `top` | **Include** | Primary exemplar of VYBE's `top` class (runtime maps `top -> t-shirt`). Confirm no collared dress shirts were mislabelled as `T-Shirt`. |
| **`Polo`** | Minor class | `top` | **Include (Verify)** | Short-sleeve knit polo shirts align visually with casual `top` (`t-shirt`) more consistently than button-down woven `shirt`; verify visually and record provenance tag. |
| **`Top`** | Minor class | `top` | **Include (Verify)** | Crowdsourced casual tops/tanks/camisoles; inspect visually to remove any mislabelled knit sweaters or buttoned blouses before assigning to `top`. |
| **`Shirt`** | `378` | `shirt` | **Include (With QA)** | Matches VYBE `shirt` (collared/button-down/woven shirts). Visual check required because crowdworkers occasionally tag casual long-sleeve tops or polos under `Shirt`. |
| **`Long sleeve`** (`Longsleeve`) | `699` | `sweater` **or** `top` | **Conditional / Visual Split** | **Key curation source for `sweater`.** Inspect each image: **(a)** knitted pullovers, jumpers, turtlenecks, and crewneck/v-neck sweaters -> **`sweater`**; **(b)** thin cotton long-sleeve t-shirts/henleys -> **`top`** (or exclude if overly ambiguous); **(c)** collared button-downs -> **`shirt`** (or exclude to avoid cross-label bias). |
| **`Outwear`** | `312` | `sweater` **or Exclude** | **Conditional / Visual Split** | Open-front knit cardigans and heavy knit pullovers tagged as `Outwear` -> **`sweater`** (consistent with VYBE's historical Fashionpedia ontology where `Cardigan` aligns to knitwear/sweater). Coats, leather/denim jackets, trenches, puffers, and parkas -> **Exclude** (VYBE 6-class ViT has no outerwear/jacket/coat class). |
| **`Blouse`** | Minor class | `shirt` **or Exclude** | **Conditional / Ambiguous** | In Fashionpedia's parent category `"shirt, blouse"`, blouses mapped to `shirt`; in everyday crowdsourced photos, blouses range from collared button-ups (`shirt`) to draped sleeveless tops (`top`). Recommended default: **Exclude** from primary clean benchmark (or keep only clearly collared button-front blouses in `shirt` and record in manifest) to avoid arbitrary boundary inflation. |
| **`Hoodie`** | Minor class | *(None in 6-class model)* | **Exclude** | Although VYBE's later 8-class planning work (`audit_fashionpedia.py`) proposed a standalone `hoodie` category, `best_model/` has **no `hoodie` output logit** (`pants, shirt, shoes, shorts, sweater, top`). Exclude from primary closed-set accuracy so results are not distorted by forced misassignment; optionally retain separately for qualitative OOD error inspection. |
| **`Blazer`** | Minor class | *(None)* | **Exclude** | Tailored outerwear/suit jacket with no target class in the 6-class ViT taxonomy. |
| **`Dress`** | `357` | *(None)* | **Exclude** | Full-body dress category has no target class in VYBE's 6-class ViT (`evaluate.py` would force false classification). |
| **`Skirt`** | `155` | *(None)* | **Exclude** | Lower-body skirt category has no target class in VYBE's 6-class ViT. |
| **`Hat`** | `171` | *(None)* | **Exclude** | Headwear accessory outside VYBE's 6 garment/footwear classes. |
| **`Body`** | Minor class | *(None)* | **Exclude** | Bodysuits/full one-piece garments fall outside the 6-class label definitions. |
| **`Undershirt`** | Minor class | *(None)* | **Exclude** | Undergarment/innerwear outside standard wardrobe classification scope (unless visually unambiguous tank/tee, better excluded to keep ground truth clean). |
| **`Not sure`** | Minor/audit tag | *(None)* | **Exclude** | Explicitly flagged by contributor/moderator as uncertain ground truth. |
| **`Other`** | Minor/audit tag | *(None)* | **Exclude** | Miscellaneous garments outside core clothing taxonomy. |
| **`Skip`** | Audit tag | *(None)* | **Exclude** | Crowdsourcing skip/discard marker. |

> [!NOTE]
> **Fallback if Curated `sweater` Count Is Low:** If visual curation of `Long sleeve` (`699`) and `Outwear` (`312`) inside `alexeygrigorev/clothing-dataset` yields fewer than the target minimum per-class quota (recommended minimum `>= 100` clean `sweater` images, balanced target `150–200` per class), supplement **only the shortfall** in `sweater` using verified **CC BY 2.0** single-garment bounding-box crops from Open Images V7 (or another separately verified CC0/CC-BY source) and tag every image's `source_dataset` in the evaluation provenance CSV so `clothing-dataset`-only vs. supplemented metrics can be reported both ways.

---

## 6. Independence & Leakage Risk Assessment Against Historical Training Data

Because historical `best_model/` training manifests (`6,000` training / `120` validation / `1,200` test crops sourced from Fashionpedia) are missing (`GAP-02`), exact image-ID intersection checks against the `6,000` training crops are impossible. Independence must therefore be established **by platform provenance and duplicate screening**:

| Risk Vector | Risk Level by Candidate | Mitigation & Verification Control |
| :--- | :--- | :--- |
| **1. Source-Corpus / Platform Collision** | **Critical** for Fashionpedia; **Medium** for Open Images V7 (both index Flickr photos); **Negligible** for `alexeygrigorev/clothing-dataset` | Select `alexeygrigorev/clothing-dataset` as primary because its Toloka/community single-garment submissions do not pull from Fashionpedia's Flickr/Unsplash/Pexels/Burst pools. Restrict Open Images V7 strictly to backup `sweater` shortfall if needed, and log Flickr URLs/IDs. |
| **2. Unknown Historical Training Split (`GAP-02`)** | **Blocking** for any re-use of Fashionpedia (`train2020`, `val2020`, or `audit_fashionpedia.py` outputs) | Reject all Fashionpedia splits for independent evaluation claims. Never blend Fashionpedia crops into an "independent" directory. |
| **3. Near-Duplicate / Multiple Angles Within Candidate Set** | **Medium** in crowdsourced `clothing-dataset` (a contributor `sender_id` may upload bursts of the same garment) | Group by `sender_id` in `images.csv` during sampling; run exact **SHA-256** and perceptual hash (**pHash / dHash**) deduplication across all staged images before running `evaluate.py`. Cap per-`sender_id` contribution per class where pool size permits so one wardrobe/closet does not skew accuracy. |
| **4. Multi-Garment / Background Leakage & Confounders** | **High** in full-body street photos (`ModaNet`, `Open Images`); **Low-Medium** in `clothing-dataset` | Visually screen every candidate image during curation: reject photos showing multiple primary garments (e.g., full outfit selfie wearing shirt + pants + shoes) unless cropped tightly and unambiguously to the single target item (with provenance crop coords logged). |
| **5. Adult vs. Children's Garment (`kids`) Skew** | **Low-Medium** in `clothing-dataset` (`kids` flag in `images.csv`) | Filter `kids == False` for the primary adult-wardrobe held-out benchmark (or stratify separately), aligning with typical VYBE pilot adult user expectations. |
| **6. Evaluation-Time Tuning Leakage (Protocol Contamination)** | **Methodological Risk** if thresholds or prompts are tuned after viewing test results | Lock `CONFIDENCE_THRESHOLD = 0.65`, `MANUAL_SELECTION_REQUIRED_LABELS = {"top"}`, and checkpoint weights **before** executing `evaluate.py`. Treat the run strictly as a single-shot held-out audit; do not tune thresholds or remove difficult valid images after observing error cases. |

---

## 7. Recommended Held-Out Evaluation Protocol (Compatible with `evaluate.py`)

This protocol prepares an independently curated benchmark directory compatible with [evaluate.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/evaluate.py) without modifying any model code.

### Step 1: Lock Code, Checkpoint, and Environment
1. Record SHA-256 checksums of `ai-service/models/clothing-classifier/best_model/model.safetensors`, `config.json`, `preprocessor_config.json`, and `ai-service/evaluate.py`.
2. Enforce strict offline model resolution (`HF_HUB_OFFLINE=1`, `TRANSFORMERS_OFFLINE=1`) so Hugging Face Hub downloads cannot occur.

### Step 2: Acquire & Pin Primary Dataset Snapshot (Outside Repository Working Tree or Ignored Staging Path)
1. Clone or download a pinned commit/version of `alexeygrigorev/clothing-dataset` (and high-resolution `clothing-dataset-full` from Kaggle if needed for clear collar/knit inspection; do **not** commit external image binaries to Git).
2. Verify the CC0-1.0 `LICENSE` file and record the exact download date, source URL, and repository commit hash in an external evaluation provenance log.

### Step 3: Filter Metadata & Screen Duplicates
1. Parse `images.csv`: drop `Not sure`, `Other`, `Skip`, and unmapped classes (`Dress`, `Skirt`, `Hat`, `Blazer`, `Body`, `Undershirt`, `Hoodie`); filter `kids == False`.
2. Verify file readability and remove exact byte duplicates (SHA-256) and near-duplicates (pHash Hamming distance threshold documented in manifest).
3. Inspect `sender_id` distribution per class so no single contributor dominates a class (e.g., cap or report contributor diversity count per class).

### Step 4: Dual-Annotator Visual Curation & `sweater` Isolation
1. **Direct Classes (`Pants`, `Shoes`, `Shorts`, `T-Shirt`/`Polo`/`Top`, `Shirt`):** Visually screen images to confirm: (a) single dominant garment (no multi-outfit ambiguity), (b) acceptable lighting/focus, and (c) clean `Shirt` (collared/button-down) vs. `Top` (`T-Shirt`/`Polo`/casual top) ground-truth boundary.
2. **`sweater` Curation (`Long sleeve` + `Outwear` knitwear):** Two reviewers independently label `Long sleeve` and `Outwear` candidates against explicit written guidelines:
   - `sweater`: knitted/crocheted pullovers, jumpers, turtleneck sweaters, and open/buttoned knit cardigans.
   - `exclude`: coats, blazers, denim/leather/puffer jackets, parkas, hoodies, and ambiguous fleece/tees (record disagreement rate / Cohen's $\kappa$).
3. **Target Sample Size & Balance:** Target balanced support across all 6 classes (minimum `100` verified images per class = `600` total; preferred `150–200` per class = `900–1,200` total to match historical statistical precision while remaining feasible for rigorous human verification). If verified CC0 `sweater` images from `clothing-dataset` fall below `100`, top up only the deficit from verified Open Images V7 CC BY 2.0 single-garment crops (`source_dataset` tracked per file).
4. Record a complete curation manifest CSV (`sample_id`, `source_dataset`, `source_original_label`, `sender_id`, `vybe_label`, `license`, `sha256`, `annotator_status`).

### Step 5: Assemble `evaluate.py` Staging Directory
Stage clean RGB copies (no nested folders, no stray `.csv`/`.txt` files inside `--data-dir`) into:
```text
<eval-staging-dir>/
  pants/
  shirt/
  shoes/
  shorts/
  sweater/
  top/
```
Keep the curation manifest CSV and license log in a **separate sibling folder** outside `<eval-staging-dir>` because `evaluate.py` rejects any stray root files inside `--data-dir`.

### Step 6: Execute Single-Pass Offline Evaluation
Run [evaluate.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/evaluate.py) using the project's virtual environment:
```powershell
$env:HF_HUB_OFFLINE="1"
$env:TRANSFORMERS_OFFLINE="1"
ai-service\.venv\Scripts\python.exe ai-service\evaluate.py `
  --data-dir <eval-staging-dir> `
  --output-dir <eval-output-dir> `
  --batch-size 8 `
  --latency-warmup 2 `
  --latency-runs 10
```

### Step 7: Required Reporting Metrics & Honest Interpretation
From the five generated artifacts (`evaluation_results.json`, `per_class_metrics.csv`, `threshold_analysis.csv`, `confusion_matrix.csv`, `reliability_bins.csv`), report:
1. **Overall & Balanced Performance:** Overall accuracy, macro-precision, macro-recall, macro-F1, and per-class P/R/F1/support.
2. **Error Structure:** Dominant off-diagonal confusions in the 6×6 matrix (especially `shirt` ↔ `top` ↔ `sweater`).
3. **Calibration:** 10-bin ECE and reliability-bin gaps (assessing whether cross-domain confidence calibration degrades relative to in-domain training).
4. **Runtime Gating Impact at `0.65`:** `acceptance_coverage`, `accepted_accuracy`, `below_threshold_count`, and `top_class_count` (reflecting VYBE's real product UX where `top` always triggers manual confirmation).
5. **Cross-Domain Scope Framing:** Explicitly label results as **independent cross-dataset evaluation (`alexeygrigorev/clothing-dataset` CC0)** rather than directly comparable to the historical `89.33%` Fashionpedia test split, and if Open Images V7 top-up was used for `sweater`, report both combined and `clothing-dataset`-only (5-class/subset) error breakdowns in the write-up.

---

## 8. Preferred Candidate & Backup Summary

- **Preferred Primary Dataset:** **`alexeygrigorev/clothing-dataset`** (full 20-class GitHub repository + Kaggle full-resolution release, **CC0-1.0 Public Domain**), curated per Section 5 to isolate knitwear/cardigans (`sweater`) from `Long sleeve` and `Outwear`, filter `kids == False`, screen `sender_id`/pHash duplicates, and exclude out-of-scope categories (`Dress`, `Skirt`, `Hat`, `Blazer`, `Hoodie`, `Not sure`, `Other`, `Skip`).
- **Preferred Backup / Supplemental Dataset (`sweater` top-up only if needed):** **Open Images V7** (`Clothing` / `Coat` / image-level knitwear metadata, **CC BY 4.0** annotations with **per-image CC BY 2.0** Flickr URL verification + single-garment bounding-box cropping + duplicate screening).

---

## 9. Readiness Decision (`GO` / `CONDITIONAL GO` / `NO-GO`)

### Decision: **`CONDITIONAL GO`**

**Justification:**
- **Why not `NO-GO`:** VYBE's evaluation script ([evaluate.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/evaluate.py)) and local model loading ([main.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/main.py)) are already complete, tested (`10/10` unit tests passing), and strictly aligned; additionally, `alexeygrigorev/clothing-dataset` provides an unencumbered **CC0-1.0** independent corpus of single-garment user photos covering 5 of 6 classes directly plus raw candidates for the 6th (`sweater`).
- **Why not unconditional `GO`:** No public-domain dataset provides a pre-verified 1:1 six-folder split matching `{pants, shirt, shoes, shorts, sweater, top}` without manual annotation—specifically because `alexeygrigorev/clothing-dataset` bundles sweaters inside `Long sleeve` and cardigans inside `Outwear`, and `evaluate.py` requires all 6 non-empty folders.

### Binding Release Conditions (Must All Be Met Before Running Evaluation)

1. **`sweater` Visual Curation Completed:** Independent human review extracts `>= 100` (ideally `150–200`) unambiguous knit pullovers/cardigans from `Long sleeve`/`Outwear` (with any shortfall topped up from individually CC BY 2.0-verified Open Images crops and flagged in metadata).
2. **Written Class-Boundary & Exclusion Audit:** Out-of-scope classes (`Hoodie`, `Blazer`, `Dress`, `Skirt`, `Hat`, `Body`, `Undershirt`, `Not sure`, `Other`, `Skip`) are strictly excluded from `<eval-staging-dir>`, and `Shirt` vs. `Top` boundaries are visually verified.
3. **Deduplication & Contributor Screening Logged:** SHA-256 and perceptual-hash duplicates are removed, `sender_id` clusters checked, and `kids == False` enforced.
4. **Provenance & License Manifest Preserved:** Exact dataset commit/source URLs, per-image origin labels, and Open Images CC BY 2.0 checks (if used) are stored in a sibling provenance CSV outside `--data-dir`.
5. **Single-Pass Evaluation Discipline:** Runtime threshold (`0.65`), `MANUAL_SELECTION_REQUIRED_LABELS = {"top"}`, and checkpoint weights remain frozen during evaluation; results are reported transparently regardless of score drop vs. historical `89.33%`.

---

## 10. Exact Next Steps for a Future Evaluation Task (e.g., Task 13)

1. **Create a lightweight offline curation helper script** (or staging script) under `ai-service/` that reads `images.csv` from a locally downloaded snapshot of `alexeygrigorev/clothing-dataset`, applies initial metadata filters (`kids == False`, excludes out-of-scope labels), computes SHA-256/pHash hashes, and produces a review sheet for dual-annotator tagging of `sweater` (`Long sleeve` / `Outwear`) and `shirt` vs. `top`.
2. **Verify and stage** balanced counts (`100–200` images/class across `pants`, `shirt`, `shoes`, `shorts`, `sweater`, `top`) into an untracked evaluation staging folder (topping up `sweater` from verified Open Images V7 CC BY 2.0 single-garment crops only if CC0 `sweater` yield `< 100`).
3. **Execute `evaluate.py` once under locked offline settings** (`HF_HUB_OFFLINE=1`, `TRANSFORMERS_OFFLINE=1`) and archive the 5 generated JSON/CSV outputs plus the provenance manifest.
4. **Produce the empirical evaluation report** analyzing cross-dataset generalization accuracy, macro-F1, 10-bin calibration ECE, confusion pairs, and `0.65` automated-acceptance coverage vs. manual-review load, and reconcile [VYBE_SRS_Addendum.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/docs/VYBE_SRS_Addendum.md) with the newly measured independent test metrics.

---

## 11. References

### Workspace Artifacts & Documentation
- [ai-service/evaluate.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/evaluate.py)
- [ai-service/tests/test_evaluate.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/tests/test_evaluate.py)
- [ai-service/main.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/main.py)
- [ai-service/models/clothing-classifier/README.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/models/clothing-classifier/README.md)
- [ai-service/models/clothing-classifier/best_model/config.json](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/models/clothing-classifier/best_model/config.json)
- [ai-service/models/clothing-classifier/best_model/preprocessor_config.json](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/models/clothing-classifier/best_model/preprocessor_config.json)
- [ai-service/models/clothing-classifier/final_test_results.json](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/models/clothing-classifier/final_test_results.json)
- [ai-service/models/clothing-classifier/training_history.json](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/models/clothing-classifier/training_history.json)
- [ai-service/audit_fashionpedia.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/audit_fashionpedia.py)
- [ai-service/select_fashionpedia_pilot.py](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/select_fashionpedia_pilot.py)
- [ai-service/DATASET_REVIEW.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/ai-service/DATASET_REVIEW.md)
- [docs/VYBE_Classifier_Reproducibility_and_Provenance_Audit.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/docs/VYBE_Classifier_Reproducibility_and_Provenance_Audit.md)
- [docs/VYBE_SRS_Addendum.md](file:///c:/Users/hp/Projects/VYBE-AI-Wardrobe/docs/VYBE_SRS_Addendum.md)

### Authoritative External Dataset & Paper Sources
- **Alexey Grigorev Clothing Dataset (Full, CC0-1.0):** https://github.com/alexeygrigorev/clothing-dataset
- **Alexey Grigorev Clothing Dataset Metadata CSV (`images.csv`):** https://github.com/alexeygrigorev/clothing-dataset/blob/master/images.csv
- **Alexey Grigorev Clothing Dataset (Small Top-10 Subset, CC0-1.0):** https://github.com/alexeygrigorev/clothing-dataset-small
- **Kaggle Full-Resolution Release (`clothing-dataset-full`):** https://www.kaggle.com/agrigorev/clothing-dataset-full
- **Collection Methodology Overview:** https://medium.com/data-science-insider/clothing-dataset-5b72cd7c3f1f
- **Open Images Dataset Homepage & License Overview:** https://storage.googleapis.com/openimages/web/index.html
- **Open Images V7 Class Descriptions Metadata:** https://storage.googleapis.com/openimages/v7/class-descriptions.csv
- **Fashionpedia Official Repository (`cvdfoundation/fashionpedia`):** https://github.com/cvdfoundation/fashionpedia
- **Fashionpedia Project Page:** https://fashionpedia.github.io/home/index.html
- **Fashionpedia Paper (Jia et al., ECCV 2020):** https://arxiv.org/abs/2004.12276
- **DeepFashion Project Page (CUHK MMLab):** http://mmlab.ie.cuhk.edu.hk/projects/DeepFashion.html
- **DeepFashion Paper (Liu et al., CVPR 2016):** https://openaccess.thecvf.com/content_cvpr_2016/html/Liu_DeepFashion_Powering_Robust_CVPR_2016_paper.html
- **DeepFashion2 Official Repository (`switchablenorms/DeepFashion2`):** https://github.com/switchablenorms/DeepFashion2
- **DeepFashion2 Paper (Ge et al., CVPR 2019):** https://arxiv.org/abs/1901.07973
- **ModaNet Official Repository (`eBay/modanet`):** https://github.com/eBay/modanet
- **ModaNet Paper (Zheng et al., ACM MM 2018):** https://arxiv.org/abs/1807.01394
- **PaperDoll Helpers (ModaNet underlying images):** https://github.com/kyamagu/paperdoll and https://github.com/hrsma2i/dataset-PaperDoll
- **Fashion-MNIST Official Repository & License (`zalandoresearch/fashion-mnist`):** https://github.com/zalandoresearch/fashion-mnist

