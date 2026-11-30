# VYBE Clothing Classification Model

## Model Architecture & Artifact Identity

- **Architecture:** `ViTForImageClassification` (Vision Transformer ViT-Base, Patch16, `224 × 224` RGB, 12 hidden layers, hidden size `768`, 12 attention heads, intermediate size `3072`, `float32`)
- **Pretrained Backbone:** `google/vit-base-patch16-224-in21k` (recorded in model documentation; saved `config.json` records `transformers_version: "5.20.2"`)
- **Preprocessor (`best_model/preprocessor_config.json`):** `ViTImageProcessor` — resize to `224 × 224` (`resample: 2`), `rescale_factor: 0.00392156862745098` (`1/255`), channel normalization `mean = [0.5, 0.5, 0.5]`, `std = [0.5, 0.5, 0.5]`
- **Local Weights Directory:** `ai-service/models/clothing-classifier/best_model/` (`model.safetensors`, `343,236,280` bytes)

## Six Model Classes & Runtime Mappings

| Index (`config.json`) | Model Class | Runtime VYBE Mapping (`ai-service/main.py`) | Manual Selection Behavior |
| :--- | :--- | :--- | :--- |
| `0` | `pants` | `trousers` | Auto-suggested at confidence `>= 0.65` |
| `1` | `shirt` | `shirt` | Auto-suggested at confidence `>= 0.65` |
| `2` | `shoes` | `shoes` | Auto-suggested at confidence `>= 0.65` |
| `3` | `shorts` | `shorts` | Auto-suggested at confidence `>= 0.65` |
| `4` | `sweater` | `sweater` | Auto-suggested at confidence `>= 0.65` |
| `5` | `top` | `t-shirt` | **Always** requires manual selection (`MANUAL_SELECTION_REQUIRED_LABELS`) |

`top` represents the combined Fashionpedia `"top, t-shirt, sweatshirt"` category. At runtime, predictions with softmax probability `< 0.65` (`CONFIDENCE_THRESHOLD = 0.65`) or label `top` return `manual_selection_required: true`.

---

## Recorded Historical Training & Test Evidence

The artifacts below are **recorded historical outputs** stored in this directory. While the arithmetic of precision/recall/F1 and confusion-matrix accuracy in `final_test_results.json` checks out internally, these metrics **cannot currently be independently reproduced from repository files** because the original test images, dataset manifests, training script, and evaluation script are absent.

### Reported Dataset Split Sizes (Historical Summary)
- **Training crops:** `6,000` *(stated in prior model README; not backed by manifests in repository)*
- **Validation crops:** `120` *(consistent with `110/120` and `109/120` accuracies in `training_history.json`; no manifest in repository)*
- **Held-out test crops:** `1,200` (`200` per class verified in `final_test_results.json` support counts; image files/manifests not in repository)
- **Reported Training Hardware:** Kaggle Tesla T4 GPU

### Recorded Training History (`training_history.json` — 3 Epochs)

| Epoch | Train Loss | Validation Loss | Validation Accuracy | Validation Macro-F1 |
| :--- | :--- | :--- | :--- | :--- |
| `1` | `1.0634` | `0.4929` | `0.9167` (`110/120`) | `0.9174` |
| `2` | `0.3539` | `0.3592` | `0.9083` (`109/120`) | `0.9090` |
| `3` | `0.2163` | `0.3575` | `0.9083` (`109/120`) | `0.9090` |

### Recorded Held-Out Test Metrics (`final_test_results.json` — 1,200 Crops)
- **Accuracy:** `89.33%` (`1,072 / 1,200`)
- **Macro-F1:** `0.8927`
- **Test Loss:** `0.4909`
- **Per-Class F1 (`support = 200` each):** `shoes` `0.9722`, `pants` `0.9481`, `shorts` `0.9438`, `shirt` `0.8878`, `sweater` `0.8259`, `top` `0.7784` (notably `22` `sweater` samples were predicted as `top`, and `26` `top` samples as `sweater` / `14` as `shirt`).

---

## Dataset & Training Provenance Limitations

The following reproducibility artifacts are **missing from the repository** and were not invented or reconstructed:

- **Original Kaggle training notebook or Python training script**
- **Exact optimizer and learning rate**
- **Batch size, learning-rate scheduler, warmup schedule, data augmentation rules, checkpoint-selection rule, and random seed**
- **Exact training environment package versions** (`ai-service/requirements.txt` contains unpinned inference dependencies; only `transformers_version: "5.20.2"` is recorded inside `best_model/config.json`)
- **Exact six-class train (`6,000`), validation (`120`), and test (`1,200`) dataset manifests**
- **Source image IDs (`original_image_id`), crop coordinates, and group-level split leakage prevention proof**
- **Dataset source license and individual image clearance records**
- **Original evaluation script used to generate `final_test_results.json`**

If the original author recovers the Kaggle training notebook or six-class dataset manifests later, those artifacts can be archived and audited in a separate task. For the complete evidence classification matrix (`VERIFIED` / `PARTIALLY VERIFIED` / `MISSING` / `NOT APPLICABLE`), gap register, recovery plan, and approved academic reporting wording, see [`docs/VYBE_Classifier_Reproducibility_and_Provenance_Audit.md`](../../../docs/VYBE_Classifier_Reproducibility_and_Provenance_Audit.md).

### Distinction from the Separate Eight-Class Fashionpedia Pilot Scripts

The scripts and notebook in `ai-service/` — `audit_fashionpedia.py`, `select_fashionpedia_pilot.py`, `DATASET_REVIEW.md`, and `fashionpedia_manual_review.ipynb` — belong to a **separate eight-class manual-review pilot workflow** (`shirt`, `t-shirt`, `hoodie`, `sweater`, `jeans`, `trousers`, `shorts`, `shoes`, capped at `100` candidates per class / `60` for `hoodie` across `train` and `validation` splits only). They did **not** generate the 6,000 / 120 / 1,200 dataset used to train this six-class model.

---

## Intended Use: Classification vs. Segmentation

VYBE uses **user-guided single-garment cropping followed by image classification**, **not instance segmentation**:

1. User uploads or captures a clothing image in `frontend/src/app/(tabs)/add.tsx`.
2. User-guided cropping (`expo-image-picker` with `allowsEditing: true`) selects the garment region.
3. ViT classifies the cropped single-garment image via `POST /api/ai/predict` → `ai-service/main.py`.
4. `CONFIDENCE_THRESHOLD = 0.65` and manual review (`MANUAL_SELECTION_REQUIRED_LABELS = {"top"}`) support uncertain or ambiguous predictions before saving.
5. Full multi-item outfit photos are analyzed separately through consent-gated Google Gemini Vision (`POST /api/outfits/style-check`), never by this ViT classifier.

This model is **not** an object detector or instance segmentation model and produces **no** pixel-level masks, bounding-box coordinates, IoU scores, or mask AP results.

## Additional Operational Limitations

- Performance on real-world mobile wardrobe uploads (varied home lighting, backgrounds, and manual crops) has not yet been independently benchmarked.
- The `top` class merges multiple upper-body types (`t-shirt`, `blouse`, `top`, `sweatshirt`) and `pants` maps only to `trousers` automatically, requiring user confirmation or manual selection for categories like `Jeans`, `Trackpants`, `Hoodie`, `Blazer`, `Jacket`, and `Traditional`.
- `sweater` and `top` remain the weakest recorded classes (`0.8259` and `0.7784` F1) and are candidates for future improvement or fresh evaluation.
- Predictions should be treated as assistive category suggestions requiring human verification.

## Included Files

- `best_model/config.json`
- `best_model/model.safetensors`
- `best_model/preprocessor_config.json`
- `training_history.json`
- `final_test_results.json`
- `README.md`

---

## Reproducible Offline Evaluation Tool (`ai-service/evaluate.py`)

A deterministic offline CLI evaluator (`ai-service/evaluate.py`) is included to benchmark this checkpoint on any independently labelled, held-out image dataset without altering model weights or network settings.

> **Important Provenance Warning:** The original historical 1,200-image test results recorded above (`89.33%` accuracy, `0.8927` macro-F1) **cannot be independently reproduced** until the original held-out test images/manifests are supplied. Do not use training or validation crops as a substitute for a held-out test dataset. `evaluate.py` assumes the supplied directory contains independently labelled, held-out samples.

### 1. Preparing the Labelled Dataset Directory

Organize held-out images into exactly six class-named directories matching `best_model/config.json` (each directory must contain at least one valid Pillow raster image such as `.jpg`, `.jpeg`, `.png`, or `.webp`; corrupt images or unexpected directories fail validation cleanly rather than being skipped silently):

```text
dataset/
├── pants/
├── shirt/
├── shoes/
├── shorts/
├── sweater/
└── top/
```

### 2. Execution Command (CPU Offline)

From `ai-service/`:

```text
.venv\Scripts\python.exe evaluate.py --data-dir C:\path\to\held_out_dataset --output-dir C:\path\to\eval_outputs --batch-size 8
```

Optional latency flags: `--latency-warmup 2 --latency-runs 10`.

### 3. Generated Output Files (`--output-dir`)

- `evaluation_results.json` — Model metadata, evaluated counts, overall metrics, per-class metrics, 6×6 confusion matrix, ECE & reliability bins, threshold sweep (`0.50–0.90`), and host CPU latency summary.
- `per_class_metrics.csv` — Per-class support, precision, recall, F1, and runtime VYBE category mapping.
- `threshold_analysis.csv` — Acceptance coverage and accepted accuracy across thresholds `0.50` to `0.90` (step `0.05`, highlighting runtime default `0.65`).
- `confusion_matrix.csv` — 6×6 `true_label × pred_label` counts aligned to `0..5`.
- `reliability_bins.csv` — 10 equal-width confidence bins (`[0.0, 1.0]`).

### 4. Metric Definitions & Evaluation vs. Calibration Distinction

- **Held-Out Evaluation vs. Calibration:** **Held-out evaluation** measures generalization accuracy, macro precision/recall/F1, and class confusions on unseen labelled test data. **Calibration** measures whether predicted softmax probabilities match empirical correctness probabilities (for instance, 80% confidence should be correct ~80% of the time). Threshold selection (`0.65`) and reliability analysis require an independent calibration/validation set distinct from final test reporting.
- **Expected Calibration Error (ECE):** Weighted average of `|observed_accuracy - mean_confidence|` across 10 equal-width confidence bins over `[0.0, 1.0]`, weighted by each bin's fraction of evaluated samples (empty bins contribute `0.0`).
- **Automatic Acceptance Coverage:** Fraction of total samples that are accepted automatically without manual review (`automatically_accepted / total_samples`). Following `ai-service/main.py`, predictions for `top` **always** require manual review regardless of confidence, so only non-`top` predictions with `confidence >= threshold` count as automatically accepted.
- **Accepted-Sample Accuracy:** Classification accuracy computed strictly over automatically accepted predictions (`correct_among_accepted / automatically_accepted`, left blank/`null` when zero samples are accepted).
- **CPU Inference Latency:** Mean, median (`p50`), and `p95` forward-pass timings (`torch.inference_mode()` on host CPU using `time.perf_counter()` after warm-up passes excluded), reported both **per batch** and **per image** (`batch_ms / batch_size`). Host CPU latency does **not** represent mobile-device latency.
