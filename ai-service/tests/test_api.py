"""Automated offline endpoint tests for VYBE's FastAPI clothing classifier API.

Tests `GET /health` and `POST /predict` against `ai-service/main.py` using
FastAPI's `TestClient` and Python's `unittest`, with in-memory image fixtures
and controlled mock model logits. Zero network requests, weight modifications,
or persistent file writes are performed.
"""

from __future__ import annotations

import io
import os
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import torch
from fastapi.testclient import TestClient
from PIL import Image

AI_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))

import main as vybe_main  # noqa: E402

SIX_ID_TO_CLASS = {
    0: "pants",
    1: "shirt",
    2: "shoes",
    3: "shorts",
    4: "sweater",
    5: "top",
}

EXPECTED_RUNTIME_MAPPING = {
    "pants": "trousers",
    "shirt": "shirt",
    "shoes": "shoes",
    "shorts": "shorts",
    "sweater": "sweater",
    "top": "t-shirt",
}


def make_in_memory_image(fmt: str = "JPEG", size: tuple[int, int] = (32, 32)) -> bytes:
    """Create a minimal valid raster image strictly in memory."""
    buf = io.BytesIO()
    img = Image.new("RGB", size, color=(45, 70, 55))
    img.save(buf, format=fmt)
    return buf.getvalue()


def make_probability_logits(target_index: int, target_prob: float, num_classes: int = 6) -> torch.Tensor:
    """Build deterministic `[1, num_classes]` logits whose softmax hits `target_prob` at `target_index`."""
    remainder = (1.0 - target_prob) / (num_classes - 1)
    probs = [
        target_prob if idx == target_index else remainder
        for idx in range(num_classes)
    ]
    return torch.log(torch.tensor([probs], dtype=torch.float32))


class _FakeProcessor:
    def __init__(self) -> None:
        self.calls: list[Image.Image] = []

    def __call__(self, images: Image.Image, return_tensors: str = "pt") -> dict[str, torch.Tensor]:
        self.calls.append(images)
        return {
            "pixel_values": torch.zeros((1, 3, 224, 224), dtype=torch.float32),
        }


class _FakeModel:
    def __init__(self, logits: torch.Tensor) -> None:
        self.logits = logits
        self.calls = 0

    def __call__(self, **kwargs: torch.Tensor) -> SimpleNamespace:
        self.calls += 1
        return SimpleNamespace(logits=self.logits)


class FastApiEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        self._prev_hf_offline = os.environ.get("HF_HUB_OFFLINE")
        self._prev_tf_offline = os.environ.get("TRANSFORMERS_OFFLINE")
        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"

        self._orig_processor = vybe_main.processor
        self._orig_model = vybe_main.model
        self._orig_id_to_class = vybe_main.id_to_class
        self._orig_load_error = vybe_main.model_load_error
        self._orig_load_fn = vybe_main._load_classifier
        self._orig_local_model_dir = vybe_main.LOCAL_MODEL_DIR

        self.client = TestClient(vybe_main.app)

    def tearDown(self) -> None:
        vybe_main.processor = self._orig_processor
        vybe_main.model = self._orig_model
        vybe_main.id_to_class = self._orig_id_to_class
        vybe_main.model_load_error = self._orig_load_error
        vybe_main._load_classifier = self._orig_load_fn
        vybe_main.LOCAL_MODEL_DIR = self._orig_local_model_dir

        if self._prev_hf_offline is None:
            os.environ.pop("HF_HUB_OFFLINE", None)
        else:
            os.environ["HF_HUB_OFFLINE"] = self._prev_hf_offline
        if self._prev_tf_offline is None:
            os.environ.pop("TRANSFORMERS_OFFLINE", None)
        else:
            os.environ["TRANSFORMERS_OFFLINE"] = self._prev_tf_offline

    def _install_mock_classifier(self, target_index: int, target_prob: float) -> tuple[_FakeProcessor, _FakeModel]:
        fake_processor = _FakeProcessor()
        fake_model = _FakeModel(make_probability_logits(target_index, target_prob))
        vybe_main.processor = fake_processor
        vybe_main.model = fake_model
        vybe_main.id_to_class = dict(SIX_ID_TO_CLASS)
        vybe_main.model_load_error = False
        return fake_processor, fake_model

    # A. Health endpoint tests
    def test_health_reports_unloaded_ready_and_unavailable_without_triggering_prediction(self) -> None:
        vybe_main.processor = None
        vybe_main.model = None
        vybe_main.id_to_class = None
        vybe_main.model_load_error = False

        load_called = False

        def fail_if_called() -> None:
            nonlocal load_called
            load_called = True

        vybe_main._load_classifier = fail_if_called

        res_unloaded = self.client.get("/health")
        self.assertEqual(res_unloaded.status_code, 200)
        self.assertEqual(
            res_unloaded.json(),
            {"status": "model_not_loaded", "model_loaded": False},
        )
        self.assertFalse(load_called)

        vybe_main.model_load_error = True
        res_error = self.client.get("/health")
        self.assertEqual(res_error.status_code, 200)
        self.assertEqual(
            res_error.json(),
            {"status": "model_unavailable", "model_loaded": False},
        )
        self.assertFalse(load_called)

        self._install_mock_classifier(target_index=1, target_prob=0.90)
        res_ready = self.client.get("/health")
        self.assertEqual(res_ready.status_code, 200)
        self.assertEqual(
            res_ready.json(),
            {"status": "ready", "model_loaded": True},
        )

    # B. Valid prediction contract & 6-class mappings across supported formats
    def test_valid_prediction_returns_expected_schema_and_all_six_mappings(self) -> None:
        formats = [
            ("JPEG", "garment.jpg", "image/jpeg"),
            ("PNG", "garment.png", "image/png"),
            ("WEBP", "garment.webp", "image/webp"),
        ]

        for idx, model_label in SIX_ID_TO_CLASS.items():
            fmt, filename, mime = formats[idx % len(formats)]
            fake_processor, fake_model = self._install_mock_classifier(
                target_index=idx, target_prob=0.91
            )
            payload = make_in_memory_image(fmt=fmt)

            res = self.client.post(
                "/predict",
                files={"file": (filename, payload, mime)},
            )
            self.assertEqual(res.status_code, 200)
            body = res.json()

            self.assertEqual(
                set(body.keys()),
                {
                    "model_label",
                    "suggested_vybe_category",
                    "confidence",
                    "manual_selection_required",
                },
            )
            self.assertEqual(body["model_label"], model_label)
            self.assertEqual(
                body["suggested_vybe_category"],
                EXPECTED_RUNTIME_MAPPING[model_label],
            )
            self.assertIsInstance(body["confidence"], float)
            self.assertAlmostEqual(body["confidence"], 0.91, places=5)
            self.assertEqual(body["manual_selection_required"], model_label == "top")
            self.assertEqual(fake_model.calls, 1)
            self.assertEqual(len(fake_processor.calls), 1)
            self.assertEqual(fake_processor.calls[0].mode, "RGB")

    # C. Upload validation error cases
    def test_upload_validation_rejects_invalid_mime_empty_oversize_corrupt_and_mismatch(self) -> None:
        # Install guard failing if validation ever leaks into inference
        vybe_main._load_classifier = lambda: self.fail("_load_classifier should not run on invalid upload")

        # 1. Unsupported MIME type -> 415
        res_mime = self.client.post(
            "/predict",
            files={"file": ("garment.gif", make_in_memory_image("GIF"), "image/gif")},
        )
        self.assertEqual(res_mime.status_code, 415)
        self.assertEqual(
            res_mime.json()["detail"], "Please upload a JPEG, PNG, or WebP image."
        )

        # 2. Empty upload -> 400
        res_empty = self.client.post(
            "/predict",
            files={"file": ("empty.jpg", b"", "image/jpeg")},
        )
        self.assertEqual(res_empty.status_code, 400)
        self.assertEqual(res_empty.json()["detail"], "The uploaded image is empty.")

        # 3. File exceeding 5 MB limit -> 413
        oversize_bytes = b"a" * (vybe_main.MAX_IMAGE_BYTES + 1)
        res_big = self.client.post(
            "/predict",
            files={"file": ("huge.jpg", oversize_bytes, "image/jpeg")},
        )
        self.assertEqual(res_big.status_code, 413)
        self.assertEqual(res_big.json()["detail"], "Image must be 5 MB or smaller.")

        # 4. Corrupt / non-image bytes with allowed MIME -> 400
        res_corrupt = self.client.post(
            "/predict",
            files={"file": ("broken.jpg", b"not-a-real-jpeg", "image/jpeg")},
        )
        self.assertEqual(res_corrupt.status_code, 400)
        self.assertEqual(
            res_corrupt.json()["detail"],
            "The uploaded file is not a valid JPEG, PNG, or WebP image.",
        )

        # 5. Valid PNG contents claiming misleading JPEG MIME type -> 400
        res_mismatch = self.client.post(
            "/predict",
            files={"file": ("spoofed.jpg", make_in_memory_image("PNG"), "image/jpeg")},
        )
        self.assertEqual(res_mismatch.status_code, 400)
        self.assertEqual(
            res_mismatch.json()["detail"],
            "The file contents do not match the declared image type.",
        )

        # 6. Missing `file` multipart field -> 422
        res_missing = self.client.post("/predict")
        self.assertEqual(res_missing.status_code, 422)

    # D. Confidence threshold (0.65) and `top` manual-review policy
    def test_confidence_threshold_and_top_manual_review_rules(self) -> None:
        self.assertEqual(vybe_main.CONFIDENCE_THRESHOLD, 0.65)
        image_bytes = make_in_memory_image("JPEG")

        # 1. Non-top class above 0.65 -> automatic suggestion allowed
        self._install_mock_classifier(target_index=0, target_prob=0.82)  # pants -> trousers
        res_above = self.client.post(
            "/predict",
            files={"file": ("pants.jpg", image_bytes, "image/jpeg")},
        )
        self.assertEqual(res_above.status_code, 200)
        body_above = res_above.json()
        self.assertEqual(body_above["model_label"], "pants")
        self.assertEqual(body_above["suggested_vybe_category"], "trousers")
        self.assertAlmostEqual(body_above["confidence"], 0.82, places=5)
        self.assertFalse(body_above["manual_selection_required"])

        # 2. Non-top class below 0.65 -> requires manual selection
        self._install_mock_classifier(target_index=1, target_prob=0.64)  # shirt @ 0.64
        res_below = self.client.post(
            "/predict",
            files={"file": ("shirt.jpg", image_bytes, "image/jpeg")},
        )
        self.assertEqual(res_below.status_code, 200)
        body_below = res_below.json()
        self.assertEqual(body_below["model_label"], "shirt")
        self.assertEqual(body_below["suggested_vybe_category"], "shirt")
        self.assertAlmostEqual(body_below["confidence"], 0.64, places=5)
        self.assertTrue(body_below["manual_selection_required"])

        # 3. `top` predicted ABOVE 0.65 -> STILL requires manual selection
        self._install_mock_classifier(target_index=5, target_prob=0.95)  # top -> t-shirt
        res_top_high = self.client.post(
            "/predict",
            files={"file": ("top_high.jpg", image_bytes, "image/jpeg")},
        )
        self.assertEqual(res_top_high.status_code, 200)
        body_top_high = res_top_high.json()
        self.assertEqual(body_top_high["model_label"], "top")
        self.assertEqual(body_top_high["suggested_vybe_category"], "t-shirt")
        self.assertAlmostEqual(body_top_high["confidence"], 0.95, places=5)
        self.assertTrue(body_top_high["manual_selection_required"])

        # 4. `top` predicted BELOW 0.65 -> requires manual selection
        self._install_mock_classifier(target_index=5, target_prob=0.45)  # top @ 0.45
        res_top_low = self.client.post(
            "/predict",
            files={"file": ("top_low.jpg", image_bytes, "image/jpeg")},
        )
        self.assertEqual(res_top_low.status_code, 200)
        body_top_low = res_top_low.json()
        self.assertEqual(body_top_low["model_label"], "top")
        self.assertEqual(body_top_low["suggested_vybe_category"], "t-shirt")
        self.assertAlmostEqual(body_top_low["confidence"], 0.45, places=5)
        self.assertTrue(body_top_low["manual_selection_required"])

    # E. Model-unavailable failure path (HTTP 503)
    def test_predict_returns_503_when_local_model_cannot_be_loaded(self) -> None:
        vybe_main.processor = None
        vybe_main.model = None
        vybe_main.id_to_class = None
        vybe_main.model_load_error = False
        vybe_main.LOCAL_MODEL_DIR = AI_SERVICE_DIR / "models" / "__nonexistent_test_model__"

        image_bytes = make_in_memory_image("JPEG")

        with (
            mock.patch.object(
                vybe_main.AutoImageProcessor,
                "from_pretrained",
                side_effect=AssertionError("from_pretrained must not be invoked"),
            ) as mock_proc_loader,
            mock.patch.object(
                vybe_main.AutoModelForImageClassification,
                "from_pretrained",
                side_effect=AssertionError("from_pretrained must not be invoked"),
            ) as mock_model_loader,
        ):
            res = self.client.post(
                "/predict",
                files={"file": ("garment.jpg", image_bytes, "image/jpeg")},
            )

        self.assertEqual(res.status_code, 503)
        self.assertEqual(
            res.json(),
            {
                "detail": "The clothing classifier is unavailable. Check the service logs and try again."
            },
        )
        self.assertTrue(vybe_main.model_load_error)
        self.assertEqual(mock_proc_loader.call_count, 0)
        self.assertEqual(mock_model_loader.call_count, 0)


if __name__ == "__main__":
    unittest.main()

