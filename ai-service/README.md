# VYBE AI Clothing Classification Service

FastAPI microservice (`ai-service/main.py`) that suggests a single clothing category for uploaded wardrobe photographs using a locally bundled 6-class Vision Transformer (`ViTForImageClassification`) checkpoint. Uploaded image bytes are processed strictly in memory and are never written to disk.

## Model Architecture & Local Checkpoint

- **Architecture:** `ViTForImageClassification` (12 transformer layers, hidden size `768`, 12 attention heads, patch size `16`)
- **Pretrained Backbone:** `google/vit-base-patch16-224-in21k`
- **Local Weights Directory:** `ai-service/models/clothing-classifier/best_model/` (`model.safetensors`, `config.json`, `preprocessor_config.json`)
- **Offline Loading:** Loaded at runtime with `local_files_only=True` on CPU (`torch.inference_mode()`); the service does not download weights or `class_mappings.json` from Hugging Face at runtime.
- **Input Preprocessing:** `ViTImageProcessor` resizes RGB images to `224 × 224` (`resample=2`), rescales pixel values by `1/255`, and normalizes channels with mean `[0.5, 0.5, 0.5]` and std `[0.5, 0.5, 0.5]`.

## Six Model Classes, Runtime Mappings & Confidence Threshold

| Model Index | Model Class (`config.json`) | Runtime VYBE Mapping (`main.py`) | Manual Review Behavior |
| :--- | :--- | :--- | :--- |
| `0` | `pants` | `trousers` | Auto-suggested when confidence `>= 0.65` |
| `1` | `shirt` | `shirt` | Auto-suggested when confidence `>= 0.65` |
| `2` | `shoes` | `shoes` | Auto-suggested when confidence `>= 0.65` |
| `3` | `shorts` | `shorts` | Auto-suggested when confidence `>= 0.65` |
| `4` | `sweater` | `sweater` | Auto-suggested when confidence `>= 0.65` |
| `5` | `top` | `t-shirt` | **Always** sets `manual_selection_required: true` |

- **Confidence Threshold (`CONFIDENCE_THRESHOLD = 0.65`):** Any prediction with softmax confidence below `0.65`, any unmapped label, or any `top` prediction (`MANUAL_SELECTION_REQUIRED_LABELS = {"top"}`) returns `manual_selection_required: true` so the user verifies or chooses the exact wardrobe category before saving in `frontend/src/app/(tabs)/add.tsx`.
- **Unsupported Wardrobe Sub-Categories:** Broader VYBE categories without dedicated trained model classes (such as `Jeans`, `Trackpants`, `Joggers`, `Blazer`, `Jacket`, `Coat`, `Formal Shoes`, `Traditional`, `Hoodie`, and accessories) must be confirmed or selected manually by the user.

## Classification vs. Instance Segmentation (Scope Clarification)

This service performs **single-garment image classification**, not pixel-level instance segmentation or multi-object detection. No pixel masks, bounding-box detectors, IoU scores, or mask AP results are produced.

Runtime workflow:
1. User uploads or captures a garment photograph in the mobile app.
2. User-guided cropping (`expo-image-picker` with `allowsEditing: true`) isolates the target garment region.
3. The ViT classifier predicts one of the six classes on the cropped single-garment image.
4. `CONFIDENCE_THRESHOLD = 0.65` and manual-review flags prompt human confirmation for uncertain or ambiguous (`top`) predictions.
5. Full-outfit visual analysis is handled separately via consent-gated Google Gemini Vision on `POST /api/outfits/style-check`.

See `models/clothing-classifier/README.md` for recorded training/evaluation metrics (`89.33%` accuracy, `0.8927` macro-F1, `0.4909` loss) and missing training/dataset provenance disclosures. Note that `audit_fashionpedia.py`, `select_fashionpedia_pilot.py`, `DATASET_REVIEW.md`, and `fashionpedia_manual_review.ipynb` belong to a separate **8-class** manual-review workflow and are not the dataset pipeline for the deployed 6-class model.

## Set Up & Run Locally

Use Python 3.10 or newer from inside `ai-service/`:

```text
python -m venv .venv
```

Activate the virtual environment and install dependencies:

```text
python -m pip install -r requirements.txt
```

Start the FastAPI server:

```text
python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

Because weights load locally from `models/clothing-classifier/best_model/`, ensure that directory and `model.safetensors` are present before calling `/predict`.

## Endpoints & Smoke Test

Check service readiness without triggering lazy model load:

```text
curl http://127.0.0.1:8000/health
```

Run category prediction on a local JPEG, PNG, or WebP garment crop (`<= 5 MB`):

```text
curl -F "file=@C:/path/to/your/garment.jpg" http://127.0.0.1:8000/predict
```

*(On Windows PowerShell, invoke `curl.exe` if `curl` is aliased to `Invoke-WebRequest`.)*

`/predict` validates declared MIME types (`image/jpeg`, `image/png`, `image/webp`), enforces the 5 MB limit, verifies actual image bytes with Pillow (`Image.verify()`), converts images to RGB, executes CPU inference, and returns `{ model_label, suggested_vybe_category, confidence, manual_selection_required }`.
