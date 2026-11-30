# VYBE Classifier Training Reproducibility & Dataset Provenance Audit

**Document Status:** Read-Only Artifact Audit & Academic Reproducibility Record  
**Academic Scope:** Task 8 — Six-Class ViT Classifier Provenance, Gap Register & Recovery Plan  
**Audited Model Checkpoint:** [`ai-service/models/clothing-classifier/best_model/`](../ai-service/models/clothing-classifier/best_model/)  
**Created:** November 30, 2026  

> [!IMPORTANT]
> **Artifact Integrity Notice:** This audit reports strictly what is independently verifiable from current repository artifacts (`config.json`, `preprocessor_config.json`, `model.safetensors`, `training_history.json`, `final_test_results.json`, `main.py`, and `evaluate.py`). **No model retraining was executed, no missing hyperparameters or dataset manifests were invented or inferred from ViT defaults, and historical test metrics (`89.33%` accuracy, `0.8927` macro-F1, `0.4909` loss) are explicitly NOT claimed as independently reproduced.**

---

## 1. Repository Artifact Inventory

All non-virtual-environment files under `ai-service/` and documentation under `docs/` were inspected directly:

| Artifact Path | Verified Content & Role | Supports Historical 6-Class Training Provenance? |
| :--- | :--- | :--- |
| [`ai-service/models/clothing-classifier/best_model/config.json`](../ai-service/models/clothing-classifier/best_model/config.json) | Model architecture (`ViTForImageClassification`), layer dimensions, `id2label`/`label2id` (`0..5`), `dtype: "float32"`, `transformers_version: "5.20.2"`. | **Yes** (model structure, label taxonomy & `transformers` version at checkpoint save). |
| [`ai-service/models/clothing-classifier/best_model/preprocessor_config.json`](../ai-service/models/clothing-classifier/best_model/preprocessor_config.json) | `ViTImageProcessor` config (`224 × 224`, `resample: 2`, `rescale_factor: 1/255`, `mean/std: [0.5, 0.5, 0.5]`). | **Partial** (verifies saved inference preprocessor; historical train-time augmentation remains unrecorded). |
| [`ai-service/models/clothing-classifier/best_model/model.safetensors`](../ai-service/models/clothing-classifier/best_model/model.safetensors) | `343,236,280` bytes; `200` tensors; classifier head shape `[6, 768]` (`F32`); header `__metadata__: {"format": "pt"}`. | **Partial** (verifies genuine 6-class ViT-Base weights exist locally; contains zero training metadata). |
| [`ai-service/models/clothing-classifier/training_history.json`](../ai-service/models/clothing-classifier/training_history.json) | 3-epoch summary (`train_loss`, `validation_loss`, `validation_accuracy`, `validation_macro_f1`). | **Partial** (records 3 epochs & 120-sample validation arithmetic `110/120`, `109/120`; lacks optimizer/LR/batch/seed/selection proof). |
| [`ai-service/models/clothing-classifier/final_test_results.json`](../ai-service/models/clothing-classifier/final_test_results.json) | Held-out summary (`checkpoint: "best_model"`, `test_images: 1200`, `test_loss: 0.4909`, `test_accuracy: 0.8933`, `test_macro_f1: 0.8927`, `6×6` confusion matrix). | **Partial** (internal arithmetic `1,072 / 1,200` with `200` support/class checks out; test images/script/manifest absent). |
| [`ai-service/models/clothing-classifier/README.md`](../ai-service/models/clothing-classifier/README.md) | Model documentation recording historical metrics, dataset split claims (`6,000` / `120` / `1,200`), Kaggle T4 note, and provenance gaps. | **Documentation only** (explicitly flags missing manifests/notebook). |
| [`ai-service/main.py`](../ai-service/main.py) & [`ai-service/README.md`](../ai-service/README.md) | Runtime FastAPI service: offline `local_files_only=True`, CPU inference, `CONFIDENCE_THRESHOLD = 0.65`, `MANUAL_SELECTION_REQUIRED_LABELS = {"top"}`, runtime mapping. | **Runtime inference only** (does not document training pipeline). |
| [`ai-service/evaluate.py`](../ai-service/evaluate.py) & [`tests/test_evaluate.py`](../ai-service/tests/test_evaluate.py) | Deterministic offline evaluation & calibration CLI + unit tests on synthetic fixtures. | **Tooling only** (evaluates any supplied held-out dataset; contains no historical dataset). |
| [`ai-service/requirements.txt`](../ai-service/requirements.txt) | Unpinned runtime packages (`fastapi`, `uvicorn`, `python-multipart`, `Pillow`, `torch`, `transformers`, `huggingface-hub`, `safetensors`). | **Runtime only** (does not pin training environment versions). |
| [`ai-service/audit_fashionpedia.py`](../ai-service/audit_fashionpedia.py), [`select_fashionpedia_pilot.py`](../ai-service/select_fashionpedia_pilot.py), [`DATASET_REVIEW.md`](../ai-service/DATASET_REVIEW.md), [`fashionpedia_manual_review.ipynb`](../ai-service/fashionpedia_manual_review.ipynb) | Separate **8-class** Fashionpedia metadata-audit & manual-review tooling (`shirt`, `t-shirt`, `hoodie`, `sweater`, `jeans`, `trousers`, `shorts`, `shoes`). | **None** for the deployed 6-class checkpoint (belongs to a separate 8-class review workflow). |
| [`docs/VYBE_Project_Implementation_Report.pdf`](./VYBE_Project_Implementation_Report.pdf) & [`docs/VYBE_SRS_Addendum.md`](./VYBE_SRS_Addendum.md) | Point-in-time Nov 12, 2026 PDF (referenced superseded `wargon-clothing-classifier` 7-class prototype) and Nov 28, 2026 SRS Addendum (aligned to 6-class local ViT). | **Historical context only**. |

*Workspace scan confirmed zero training scripts, zero 6-class training notebooks, zero `.csv` dataset manifests for the 6-class model, and zero alternative checkpoints exist anywhere in the repository.*

---

## 2. Evidence Classification Register

Classification criteria:
- **VERIFIED:** Directly established by code, weights, or machine-readable configuration artifacts present in the repository.
- **PARTIALLY VERIFIED:** Supported by partial recorded outputs or historical project text, but missing underlying source artifacts required for full independent verification.
- **MISSING:** No supporting code, manifest, configuration, or log exists in the repository (never inferred from defaults).
- **NOT APPLICABLE:** Outside the technical architecture of VYBE's classifier.

| # | Reproducibility / Provenance Item | Classification | Current Evidence & Exact Explanation |
| :---: | :--- | :---: | :--- |
| **1** | **Model Architecture & Layer Specification** | **VERIFIED** | [`best_model/config.json`](../ai-service/models/clothing-classifier/best_model/config.json) + [`model.safetensors`](../ai-service/models/clothing-classifier/best_model/model.safetensors) header (`200` tensors, `classifier.weight` `[6, 768]` `F32`): `ViTForImageClassification`, 12 hidden layers, hidden size `768`, 12 attention heads, intermediate size `3072`, `gelu`, patch size `16`, `224 × 224` RGB (`3` channels). |
| **2** | **Six Model Classes & Runtime Mappings** | **VERIFIED** | [`best_model/config.json`](../ai-service/models/clothing-classifier/best_model/config.json) defines `0: pants`, `1: shirt`, `2: shoes`, `3: shorts`, `4: sweater`, `5: top`; [`ai-service/main.py`](../ai-service/main.py) defines exact VYBE mappings (`pants -> trousers`, `shirt -> shirt`, `shoes -> shoes`, `shorts -> shorts`, `sweater -> sweater`, `top -> t-shirt`), `CONFIDENCE_THRESHOLD = 0.65`, and `MANUAL_SELECTION_REQUIRED_LABELS = {"top"}`. |
| **3** | **Evaluation / Inference Preprocessing** | **VERIFIED** *(current runtime)* / **PARTIALLY VERIFIED** *(historical test)* | Current inference ([`main.py`](../ai-service/main.py)) and [`evaluate.py`](../ai-service/evaluate.py) use `ViTImageProcessor` from [`preprocessor_config.json`](../ai-service/models/clothing-classifier/best_model/preprocessor_config.json) (`224 × 224`, `resample: 2`, `rescale_factor: 1/255`, `mean/std: [0.5, 0.5, 0.5]`, RGB conversion). That same preprocessor config likely evaluated the historical test set, though the historical eval script itself is absent. |
| **4** | **`transformers` Version at Checkpoint Save** | **VERIFIED** | [`best_model/config.json`](../ai-service/models/clothing-classifier/best_model/config.json) explicitly records `"transformers_version": "5.20.2"`. |
| **5** | **Pretrained Backbone Identity** | **PARTIALLY VERIFIED** | Documentation ([`models/clothing-classifier/README.md`](../ai-service/models/clothing-classifier/README.md), [`VYBE_SRS_Addendum.md`](./VYBE_SRS_Addendum.md)) names `google/vit-base-patch16-224-in21k`, matching the ViT-Base `config.json` hyperparameters (`hidden_size: 768`, `patch_size: 16`, `[0.5, 0.5, 0.5]` normalization). However, `_name_or_path` is omitted from `config.json` and the training script is missing, so exact Hugging Face commit hash/revision cannot be independently proven. |
| **6** | **Training Epoch Count (`3` Epochs)** | **PARTIALLY VERIFIED** | [`training_history.json`](../ai-service/models/clothing-classifier/training_history.json) records 3 epoch rows (`epoch: 1..3`) with monotonically decreasing `train_loss` (`1.0634 -> 0.3539 -> 0.2163`). Without the training script, total planned epochs vs. early stopping cannot be confirmed. |
| **7** | **Historical Held-Out Test Arithmetic & Test Class Balance** | **PARTIALLY VERIFIED** | [`final_test_results.json`](../ai-service/models/clothing-classifier/final_test_results.json) confusion matrix rows sum strictly to `[200, 200, 200, 200, 200, 200]` (`1,200` total) with `1,072` diagonal correct (`89.33%` accuracy) and `0.8927` macro-F1. Arithmetic is internally consistent, **but test image files, manifests, and evaluation code are missing**. |
| **8** | **Validation Set Size (`120` Crops)** | **PARTIALLY VERIFIED** | `validation_accuracy` in [`training_history.json`](../ai-service/models/clothing-classifier/training_history.json) equals exact fractions `110/120` (`0.916666...`) and `109/120` (`0.908333...`), consistent with `120` validation samples; per-class breakdown and validation manifest are absent. |
| **9** | **Original Dataset Source, Version & Download/Filtering Process** | **MISSING** | Documentation states `Fashionpedia` (merging `"top, t-shirt, sweatshirt"` into `top`), **but** no annotation JSON version, download script, or category-filtering script for the 6-class dataset exists in the repo. *(Note: `audit_fashionpedia.py` is for a separate 8-class review pilot.)* |
| **10** | **Exact Source Image IDs & Dataset Manifests (`6,000` Train / `120` Val / `1,200` Test)** | **MISSING** | No CSV/JSON manifests, file lists, `original_image_id`s, or `annotation_id`s exist for any of the 6-class splits; the `6,000` training size appears only in prose. |
| **11** | **Train / Validation / Test Split Construction & Source-Image Leakage Prevention** | **MISSING** | No proof exists that crops sharing an underlying `original_image_id` or `group_id` were isolated across train (`6,000`), validation (`120`), and test (`1,200`) splits, nor that test items excluded near-duplicates. |
| **12** | **Crop-Generation Method & Train-Split Class Balance** | **MISSING** | Unknown whether historical crops used tight segmentation masks, bounding boxes, aspect-ratio padding, or filtering by crop resolution/occlusion; training split class counts (`6,000` breakdown) and validation class counts (`120` breakdown) are unknown. |
| **13** | **Training Hyperparameters (Optimizer, LR, Scheduler, Warmup, Batch Size, Augmentation, Weight Decay, Seed)** | **MISSING** | Zero training code, `TrainerState` (`trainer_state.json`), `training_args.bin`, or TensorBoard/W&B logs exist in `best_model/` or elsewhere in the repo. *Cannot be inferred from standard ViT defaults.* |
| **14** | **Checkpoint-Selection Criterion (`best_model`)** | **MISSING** | In `training_history.json`, Epoch 1 achieved highest `validation_accuracy` (`0.9167`) & `validation_macro_f1` (`0.9174`), whereas Epoch 3 achieved lowest `validation_loss` (`0.3575`, with `0.9083` accuracy). Without `trainer_state.json` or the training script, it is unknown which epoch's weights sit in `best_model/`. |
| **15** | **Training Hardware & Full Software Environment (`torch`, Python, CUDA, Datasets)** | **PARTIALLY VERIFIED** *(prose only)* / **MISSING** | Historical README states `Kaggle Tesla T4 GPU`, uncorroborated by run logs. Only `transformers_version: "5.20.2"` is verified in `config.json`; training-time `torch`, Python, CUDA, and dataset-library versions are **MISSING** (`ai-service/requirements.txt` is unpinned runtime-only). |
| **16** | **Dataset License & Per-Image Usage Clearance Records** | **MISSING** | No dataset license file, Fashionpedia attribution record, or per-image copyright clearance manifest accompanies the 6-class model. |
| **17** | **Instance Segmentation / Pixel Masks / Bounding-Box IoU** | **NOT APPLICABLE** | VYBE classifies user-cropped single garments (`allowsEditing: true` in `add.tsx`); it is not a detector or segmentation model and produces zero masks, boxes, IoU, or mask AP. |

---

## 3. Dataset Provenance Audit

### 3.1 What Can and Cannot Be Verified
- **Six Taxonomy Labels (Verified):** `0: pants` (`trousers`), `1: shirt`, `2: shoes`, `3: shorts`, `4: sweater`, `5: top` (`t-shirt`), grounded in `best_model/config.json` and `main.py`.
- **Reported Test Support (Verified Internally in JSON):** `final_test_results.json` records balanced support (`200` samples per class, `1,200` total) across the 6 classes.
- **Unverified / Missing Historical Provenance:** The original training split (`6,000` reported in prose), validation split (`120` inferred from accuracy denominators), source image IDs, crop extraction geometry (bbox vs. mask), duplicate/leakage controls across splits, and image-level license permissions cannot be verified from repository files.
- **Strict Separation from 8-Class Pilot Tooling:** [`audit_fashionpedia.py`](../ai-service/audit_fashionpedia.py), [`select_fashionpedia_pilot.py`](../ai-service/select_fashionpedia_pilot.py), [`DATASET_REVIEW.md`](../ai-service/DATASET_REVIEW.md), and [`fashionpedia_manual_review.ipynb`](../ai-service/fashionpedia_manual_review.ipynb) belong to a **distinct 8-class manual-review workflow** (`shirt`, `t-shirt`, `hoodie`, `sweater`, `jeans`, `trousers`, `shorts`, `shoes`, `seed=42`, `group_id` deduplication, `license_check_status` gating). They did **not** construct the historical 6-class training/test sets and must not be cited as evidence for the historical 6-class run.

---

## 4. Reproducibility-Gap Register & Recovery Plan

| Gap ID | Missing Artifact / Metadata | Recovery Category | Concrete Recovery Action |
| :---: | :--- | :--- | :--- |
| **GAP-01** | Original Kaggle training notebook / Python script (optimizer, LR, scheduler, warmup, batch size, augmentation, seed, checkpoint criterion, epoch selected). | **Recoverable from Kaggle notebook/history** *(if accessible to author)*; **Otherwise not recoverable for historical run -> Repeat training cleanly**. | Search author's Kaggle account ("Your Work" / version history / saved outputs) for the 6-class ViT notebook (`google/vit-base-patch16-224-in21k`). Archive exported `.ipynb` + `trainer_state.json` under version control if found; if lost, execute the Reproducible Retraining Protocol (Section 4.1). |
| **GAP-02** | Exact dataset version, filtering rules, crop extraction method, `original_image_id` / `group_id` split manifests, train/val class counts, and split leakage proof. | **Partially recoverable from Kaggle notebook + dataset source metadata** *(if manifest/notebook exists)*; **Otherwise recoverable only by repeating dataset curation & training**. | Do **not** reconstruct splits by guessing. Either recover exact saved split manifests from Kaggle storage, or build a fresh documented dataset manifest from cleared-license sources following the `group_id` isolation & `license_check_status` rules already established in `DATASET_REVIEW.md`. |
| **GAP-03** | Dataset source license & per-image clearance records. | **Recoverable from dataset source metadata** *(for newly curated/verified datasets)*; **Not recoverable for unlogged historical crops**. | Obtain explicit image license/clearance metadata before any future model redistribution or benchmark publication; note current checkpoint weights as an academic prototype with unverified upstream image rights. |
| **GAP-04** | Historical held-out test images (`1,200` crops) & original evaluation script to re-run `89.33%` / `0.8927` benchmark. | **Not recoverable without original Kaggle test artifacts**; **Supersede cleanly via `ai-service/evaluate.py` on a fresh held-out dataset**. | Run [`ai-service/evaluate.py`](../ai-service/evaluate.py) on any newly curated, group-isolated held-out test set (plus live mobile pilot telemetry from Task 5–7) and report those results distinctly under new dataset provenance. |
| **GAP-05** | Exact training-time Python/PyTorch/CUDA environment versions. | **Checkpoint artifact already checked (`transformers 5.20.2` verified; `model.safetensors` checked)**; remaining versions **Not recoverable for historical run**. | Pin exact training & inference environments (`pip freeze` / `requirements.lock` / Python & CUDA version log) in any future training run. |

### 4.1 Future Reproducible Retraining & Evaluation Protocol *(For Future Work Only — Not Executed Here)*
If original Kaggle artifacts remain unrecoverable and the team conducts a clean reproducible training experiment later, it must record and commit:
1. **Immutable Curation & Manifests:** Dataset source name/version/URL, license clearance per image, `group_id`/`original_image_id` hash check enforcing zero group overlap across `train` / `val` / `test`, fixed split seed, and saved CSV manifests (`image_id`, `group_id`, `crop_bbox`, `split`, `label`, `license_status`).
2. **Preprocessing Spec:** Exact crop margin rule, resize interpolation, augmentation transforms (train only), and `ViTImageProcessor` verification.
3. **Training Config & Logs:** Fixed random seed (`torch`, `numpy`, `random`, `PYTHONHASHSEED`), pretrained model ID + Hugging Face commit hash, exact optimizer, learning rate, scheduler, warmup, weight decay, batch size, epochs, `metric_for_best_model` (e.g., `eval_macro_f1`), and saved `trainer_state.json` + `training_args.json`.
4. **Environment & Artifact Checksums:** Recorded GPU model, OS, Python version, pinned package versions (`torch`, `transformers`, `safetensors`, `Pillow`, `scikit-learn`), and SHA256 digest of `model.safetensors`.
5. **Independent Post-Training Evaluation:** Evaluate the finalized `best_model` strictly once on the locked `test` manifest using [`ai-service/evaluate.py`](../ai-service/evaluate.py), archiving `evaluation_results.json`, `per_class_metrics.csv`, `threshold_analysis.csv`, `confusion_matrix.csv`, and `reliability_bins.csv`.

---

## 5. Historical Metrics & Claim Integrity (`89.33%` / `0.8927` / `0.4909`)

### 5.1 Artifact Support Assessment
- Inside [`final_test_results.json`](../ai-service/models/clothing-classifier/final_test_results.json), `1,072 / 1,200 = 89.33%` accuracy, `0.8927` macro-F1, `0.4909` test loss, and the `6×6` confusion matrix (`200` samples/class) are internally mathematically consistent.
- **However, these figures CANNOT be claimed as independently reproduced**, because neither the `1,200` test crops/manifest nor the evaluation script nor proof of train/test non-leakage exist in the repository. Moreover, historical mobile-upload performance (real-world home lighting/user crops) has not yet been measured empirically.

### 5.2 Academic Wording Guidance (For Report & Viva)

- **Do NOT write:** *"We reproduced VYBE's ViT classifier evaluation achieving 89.33% test accuracy and 0.8927 macro-F1 on Fashionpedia."*
- **Approved Academic Wording:**
  > *"The deployed six-class ViT classifier (`ViTForImageClassification`, `google/vit-base-patch16-224-in21k` backbone, stored locally in `ai-service/models/clothing-classifier/best_model/`) is accompanied by recorded historical training and test outputs reporting `89.33%` accuracy (`1,072 / 1,200`), `0.8927` macro-F1, and `0.4909` test loss over six clothing classes (`pants`, `shirt`, `shoes`, `shorts`, `sweater`, `top`). While the local weights, model configuration, preprocessor config, runtime confidence gating (`0.65` + mandatory `top` confirmation), and per-class report arithmetic are verified in the repository, the original Kaggle training script, hyperparameters, dataset manifests, source image IDs, and license records are absent from the repository. Accordingly, these historical figures are cited strictly as recorded un-reproduced pre-archive outputs rather than independently reproduced benchmarks. To establish reproducible ongoing verification, VYBE provides an offline evaluation utility (`ai-service/evaluate.py`) and an exploratory human-in-the-loop pilot protocol (`docs/VYBE_Pilot_Study_Protocol.md`)."*

