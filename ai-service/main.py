"""Small FastAPI service for suggesting clothing categories using a local ViT model."""

from __future__ import annotations

import io
import logging
import threading
from pathlib import Path
from typing import Any

import torch
from fastapi import FastAPI, File, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError
from transformers import AutoImageProcessor, AutoModelForImageClassification

# Resolve model path reliably relative to this file
LOCAL_MODEL_DIR = Path(__file__).resolve().parent / "models" / "clothing-classifier" / "best_model"
MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "JPEG",
    "image/png": "PNG",
    "image/webp": "WEBP",
}
CONFIDENCE_THRESHOLD = 0.65

# Model categories mapped to VYBE wardrobe categories:
# pants -> trousers, shirt -> shirt, shoes -> shoes, shorts -> shorts, sweater -> sweater, top -> t-shirt
VYBE_CATEGORY_BY_MODEL_LABEL = {
    "pants": "trousers",
    "shirt": "shirt",
    "shoes": "shoes",
    "shorts": "shorts",
    "sweater": "sweater",
    "top": "t-shirt",
}

# The 'top' class combines multiple clothing types (t-shirt, blouse, top), so manual selection is required.
MANUAL_SELECTION_REQUIRED_LABELS = {
    "top",
}

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("vybe-ai")
app = FastAPI(title="VYBE Clothing Classifier", version="1.0.0")

processor: Any | None = None
model: Any | None = None
id_to_class: dict[int, str] | None = None
model_load_error = False
model_load_lock = threading.Lock()


def _load_classifier() -> None:
    """Load the local model and its label mapping once per process."""
    global processor, model, id_to_class, model_load_error

    if model is not None and processor is not None and id_to_class is not None:
        return

    with model_load_lock:
        if model is not None and processor is not None and id_to_class is not None:
            return

        if not LOCAL_MODEL_DIR.exists():
            model_load_error = True
            logger.error("Local model directory not found: %s", LOCAL_MODEL_DIR)
            raise FileNotFoundError(f"Model directory not found: {LOCAL_MODEL_DIR}")

        logger.info("Loading local clothing classifier from %s", LOCAL_MODEL_DIR)
        try:
            loaded_processor = AutoImageProcessor.from_pretrained(
                str(LOCAL_MODEL_DIR),
                local_files_only=True,
            )
            loaded_model = AutoModelForImageClassification.from_pretrained(
                str(LOCAL_MODEL_DIR),
                local_files_only=True,
            )
            loaded_model.to("cpu")
            loaded_model.eval()

            raw_id2label = loaded_model.config.id2label
            if not raw_id2label or not isinstance(raw_id2label, dict):
                raise ValueError("Model config must contain a valid id2label dictionary")

            loaded_mapping = {int(k): str(v).lower() for k, v in raw_id2label.items()}
            expected_indices = set(range(len(loaded_mapping)))
            if set(loaded_mapping.keys()) != expected_indices:
                raise ValueError("Class mapping indices must start at zero and be consecutive")

            processor = loaded_processor
            model = loaded_model
            id_to_class = loaded_mapping
            model_load_error = False
            logger.info(
                "Local classifier ready; loaded %d classes: %s",
                len(loaded_mapping),
                list(loaded_mapping.values()),
            )
        except Exception:
            model_load_error = True
            logger.exception("Could not initialize local clothing classifier")
            raise


@app.get("/health")
def health() -> dict[str, str | bool]:
    """Report service health without loading or waiting for the model."""
    loaded = model is not None and processor is not None and id_to_class is not None
    return {
        "status": "ready" if loaded else "model_unavailable" if model_load_error else "model_not_loaded",
        "model_loaded": loaded,
    }


@app.post("/predict")
def predict(file: UploadFile = File(...)) -> dict[str, str | float | bool | None]:
    """Validate an uploaded image, classify it, and return a safe category suggestion."""
    declared_type = (file.content_type or "").lower()
    if declared_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Please upload a JPEG, PNG, or WebP image.",
        )

    image_bytes = file.file.read(MAX_IMAGE_BYTES + 1)
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 5 MB or smaller.")
    if not image_bytes:
        raise HTTPException(status_code=400, detail="The uploaded image is empty.")

    try:
        with Image.open(io.BytesIO(image_bytes)) as check_image:
            actual_format = check_image.format
            check_image.verify()
        if actual_format != ALLOWED_IMAGE_TYPES[declared_type]:
            raise HTTPException(
                status_code=400,
                detail="The file contents do not match the declared image type.",
            )
        with Image.open(io.BytesIO(image_bytes)) as source_image:
            image = source_image.convert("RGB")
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as error:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is not a valid JPEG, PNG, or WebP image.",
        ) from error

    try:
        _load_classifier()
        assert processor is not None and model is not None and id_to_class is not None

        inputs = processor(images=image, return_tensors="pt")
        with torch.inference_mode():
            logits = model(**inputs).logits
            probabilities = torch.softmax(logits, dim=-1)[0]

        class_index = int(torch.argmax(probabilities).item())
        if class_index not in id_to_class:
            raise ValueError(f"Predicted class index {class_index} is missing from class mapping")

        model_label = id_to_class[class_index]
        suggested_category = VYBE_CATEGORY_BY_MODEL_LABEL.get(model_label)
        confidence = float(probabilities[class_index].item())

        # Manual selection is required if:
        # 1. No valid category mapping exists
        # 2. The predicted label explicitly requires manual selection (e.g. 'top')
        # 3. Prediction confidence is below the confidence threshold (0.65)
        manual_selection_required = (
            suggested_category is None
            or model_label in MANUAL_SELECTION_REQUIRED_LABELS
            or confidence < CONFIDENCE_THRESHOLD
        )

        return {
            "model_label": model_label,
            "suggested_vybe_category": suggested_category,
            "confidence": confidence,
            "manual_selection_required": manual_selection_required,
        }
    except Exception as error:
        logger.exception("Prediction failed")
        raise HTTPException(
            status_code=503,
            detail="The clothing classifier is unavailable. Check the service logs and try again.",
        ) from error
