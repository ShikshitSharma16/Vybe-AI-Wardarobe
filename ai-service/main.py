"""Small FastAPI service for suggesting clothing categories."""

from __future__ import annotations

import io
import json
import logging
import threading
from pathlib import Path
from typing import Any

import torch
from fastapi import FastAPI, File, HTTPException, UploadFile
from huggingface_hub import hf_hub_download
from PIL import Image, UnidentifiedImageError
from transformers import AutoImageProcessor, AutoModelForImageClassification


MODEL_ID = "wargoninnovation/wargon-clothing-classifier"
MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "JPEG",
    "image/png": "PNG",
    "image/webp": "WEBP",
}

# Only labels that match VYBE categories directly are suggested automatically.
VYBE_CATEGORY_BY_MODEL_LABEL = {
    "Shirt": "shirt",
    "T-shirt": "t-shirt",
    "Hoodie": "hoodie",
    "Sweater": "sweater",
    "Jeans": "jeans",
    "Trousers": "trousers",
    "Shorts": "shorts",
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
    """Load the model and its authoritative label mapping once per process."""
    global processor, model, id_to_class, model_load_error

    if model is not None and processor is not None and id_to_class is not None:
        return

    with model_load_lock:
        if model is not None and processor is not None and id_to_class is not None:
            return

        logger.info("Loading Hugging Face classifier %s", MODEL_ID)
        try:
            mapping_path = hf_hub_download(
                repo_id=MODEL_ID,
                filename="class_mappings.json",
            )
            with Path(mapping_path).open("r", encoding="utf-8") as mapping_file:
                mapping_data = json.load(mapping_file)

            raw_mapping = mapping_data.get("id_to_class")
            raw_class_to_id = mapping_data.get("class_to_id")
            if not isinstance(raw_mapping, dict) or not isinstance(raw_class_to_id, dict):
                raise ValueError("class_mappings.json must contain id_to_class and class_to_id maps")

            loaded_mapping = {int(index): str(label) for index, label in raw_mapping.items()}
            expected_indices = set(range(len(loaded_mapping)))
            if set(loaded_mapping) != expected_indices:
                raise ValueError("Class mapping indices must start at zero and be consecutive")

            # Check both directions so a model output index cannot silently get the wrong label.
            for index, label in loaded_mapping.items():
                if raw_class_to_id.get(label) != index:
                    raise ValueError(f"Class mapping does not agree for model index {index}")

            loaded_processor = AutoImageProcessor.from_pretrained(MODEL_ID)
            loaded_model = AutoModelForImageClassification.from_pretrained(MODEL_ID)
            if int(loaded_model.config.num_labels) != len(loaded_mapping):
                raise ValueError(
                    "Model output count does not match class_mappings.json "
                    f"({loaded_model.config.num_labels} vs {len(loaded_mapping)})"
                )

            loaded_model.eval()
            processor = loaded_processor
            model = loaded_model
            id_to_class = loaded_mapping
            model_load_error = False
            logger.info(
                "Classifier ready; verified %d class indices against class_mappings.json",
                len(loaded_mapping),
            )
        except Exception:
            model_load_error = True
            logger.exception("Could not initialize Hugging Face classifier")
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
            probabilities = torch.softmax(model(**inputs).logits, dim=-1)[0]

        class_index = int(torch.argmax(probabilities).item())
        if class_index not in id_to_class:
            raise ValueError(f"Predicted class index {class_index} is missing from class mapping")

        model_label = id_to_class[class_index]
        suggested_category = VYBE_CATEGORY_BY_MODEL_LABEL.get(model_label)
        return {
            "model_label": model_label,
            "suggested_vybe_category": suggested_category,
            "confidence": float(probabilities[class_index].item()),
            "manual_selection_required": suggested_category is None,
        }
    except Exception as error:
        logger.exception("Prediction failed")
        raise HTTPException(
            status_code=503,
            detail="The clothing classifier is unavailable. Check the service logs and try again.",
        ) from error
