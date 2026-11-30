"""Unit tests for VYBE's offline clothing-classifier evaluation utilities.

All metric, calibration, threshold, and fixture-pipeline tests below operate strictly
on synthetic in-memory vectors or temporary synthetic RGB fixtures; they validate
evaluation software behavior and MUST NOT be reported as real model performance.
"""

from __future__ import annotations

import csv
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

AI_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))

import evaluate  # noqa: E402
import main as vybe_main  # noqa: E402

SIX_CLASSES = ["pants", "shirt", "shoes", "shorts", "sweater", "top"]


class EvaluateMetricsTests(unittest.TestCase):
    def test_confusion_matrix_and_macro_classification_metrics(self) -> None:
        # 6 synthetic predictions across 6 classes (4/6 correct)
        y_true = [0, 1, 2, 3, 4, 5]
        y_pred = [0, 1, 2, 3, 5, 4]  # sweater<->top swapped

        metrics = evaluate.compute_classification_metrics(
            y_true=y_true,
            y_pred=y_pred,
            ordered_labels=SIX_CLASSES,
            vybe_mapping=vybe_main.VYBE_CATEGORY_BY_MODEL_LABEL,
        )

        self.assertEqual(metrics["total_images"], 6)
        self.assertEqual(metrics["correct_predictions"], 4)
        self.assertAlmostEqual(metrics["accuracy"], 4.0 / 6.0, places=6)

        expected_matrix = [
            [1, 0, 0, 0, 0, 0],
            [0, 1, 0, 0, 0, 0],
            [0, 0, 1, 0, 0, 0],
            [0, 0, 0, 1, 0, 0],
            [0, 0, 0, 0, 0, 1],
            [0, 0, 0, 0, 1, 0],
        ]
        self.assertEqual(metrics["confusion_matrix"]["matrix"], expected_matrix)
        self.assertEqual(metrics["confusion_matrix"]["labels"], SIX_CLASSES)

        # Classes 0..3 have P=1, R=1, F1=1; classes 4..5 have P=0, R=0, F1=0 -> macro=4/6
        self.assertAlmostEqual(metrics["macro_precision"], 4.0 / 6.0, places=6)
        self.assertAlmostEqual(metrics["macro_recall"], 4.0 / 6.0, places=6)
        self.assertAlmostEqual(metrics["macro_f1"], 4.0 / 6.0, places=6)

        per_class = {row["class_name"]: row for row in metrics["per_class"]}
        self.assertEqual(per_class["pants"]["runtime_vybe_category"], "trousers")
        self.assertEqual(per_class["top"]["runtime_vybe_category"], "t-shirt")
        self.assertEqual(per_class["sweater"]["f1"], 0.0)
        self.assertEqual(per_class["shoes"]["f1"], 1.0)

    def test_ece_calculation_and_empty_bins(self) -> None:
        # Place samples only in bins [0.5,0.6), [0.8,0.9), and [0.9,1.0] (including 1.0)
        # leaving bins 0..4 and 6..7 empty.
        y_true = [0, 1, 2, 3]
        y_pred = [0, 2, 2, 3]  # correct, wrong, correct, correct
        confidences = [0.55, 0.85, 0.85, 1.0]

        cal = evaluate.compute_ece_and_reliability_bins(
            y_true=y_true,
            y_pred=y_pred,
            confidences=confidences,
            num_bins=10,
        )

        bins = cal["bins"]
        self.assertEqual(len(bins), 10)

        # Empty bins handled without division errors
        for empty_idx in (0, 1, 2, 3, 4, 6, 7):
            self.assertEqual(bins[empty_idx]["sample_count"], 0)
            self.assertIsNone(bins[empty_idx]["mean_confidence"])
            self.assertIsNone(bins[empty_idx]["observed_accuracy"])
            self.assertIsNone(bins[empty_idx]["calibration_gap"])
            self.assertEqual(bins[empty_idx]["ece_contribution"], 0.0)

        # Bin 5: 1/1 accurate at conf 0.55 -> gap = 0.45, weight 1/4
        self.assertAlmostEqual(bins[5]["mean_confidence"], 0.55, places=6)
        self.assertAlmostEqual(bins[5]["observed_accuracy"], 1.0, places=6)
        self.assertAlmostEqual(bins[5]["ece_contribution"], 0.25 * 0.45, places=6)

        # Bin 8: 1/2 accurate at conf 0.85 -> gap = |0.5 - 0.85| = 0.35, weight 2/4
        self.assertAlmostEqual(bins[8]["mean_confidence"], 0.85, places=6)
        self.assertAlmostEqual(bins[8]["observed_accuracy"], 0.50, places=6)
        self.assertAlmostEqual(bins[8]["ece_contribution"], 0.50 * 0.35, places=6)

        # Bin 9: 1/1 accurate at conf 1.0 -> gap = 0.0
        self.assertEqual(bins[9]["sample_count"], 1)
        self.assertAlmostEqual(bins[9]["mean_confidence"], 1.0, places=6)
        self.assertAlmostEqual(bins[9]["observed_accuracy"], 1.0, places=6)
        self.assertAlmostEqual(bins[9]["ece_contribution"], 0.0, places=6)

        expected_ece = 0.25 * 0.45 + 0.50 * 0.35
        self.assertAlmostEqual(cal["ece"], expected_ece, places=6)

    def test_threshold_sensitivity_top_rule_and_zero_accepted_edge_case(self) -> None:
        # Sample 0: pants @ 0.80 (correct)
        # Sample 1: shirt @ 0.60 (wrong)
        # Sample 2: top @ 0.99 (correct, MUST STILL REQUIRE MANUAL REVIEW!)
        # Sample 3: top @ 0.52 (wrong, BOTH top AND below >=0.55 thresholds)
        y_true = [0, 0, 5, 5]
        y_pred = [0, 1, 5, 5]
        confidences = [0.80, 0.60, 0.99, 0.52]

        rows = evaluate.compute_threshold_sensitivity(
            y_true=y_true,
            y_pred=y_pred,
            confidences=confidences,
            ordered_labels=SIX_CLASSES,
            manual_review_labels=vybe_main.MANUAL_SELECTION_REQUIRED_LABELS,
        )

        self.assertEqual([r["threshold"] for r in rows], [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9])
        by_thresh = {r["threshold"]: r for r in rows}

        # At 0.65 (runtime default): Sample 0 accepted; Sample 1 below threshold; Samples 2 & 3 are `top`
        row_65 = by_thresh[0.65]
        self.assertTrue(row_65["is_runtime_default"])
        self.assertEqual(row_65["automatically_accepted"], 1)
        self.assertEqual(row_65["manual_review_required"], 3)
        self.assertAlmostEqual(row_65["acceptance_coverage"], 0.25, places=6)
        self.assertAlmostEqual(row_65["accepted_accuracy"], 1.0, places=6)
        self.assertEqual(row_65["below_threshold_count"], 2)  # 0.60 and 0.52
        self.assertEqual(row_65["top_class_count"], 2)  # 0.99 and 0.52
        self.assertEqual(row_65["top_and_below_threshold_overlap_count"], 1)  # 0.52

        # At 0.50: even though 0.99 top and 0.52 top exceed 0.50, both `top` samples require review
        row_50 = by_thresh[0.50]
        self.assertEqual(row_50["automatically_accepted"], 2)  # pants(0.80), shirt(0.60)
        self.assertAlmostEqual(row_50["accepted_accuracy"], 0.50, places=6)

        # At 0.85 and 0.90: only top(0.99) exceeds threshold -> ZERO accepted predictions, no ZeroDivisionError
        row_90 = by_thresh[0.90]
        self.assertEqual(row_90["automatically_accepted"], 0)
        self.assertEqual(row_90["manual_review_required"], 4)
        self.assertEqual(row_90["acceptance_coverage"], 0.0)
        self.assertIsNone(row_90["accepted_accuracy"])


class DatasetValidationTests(unittest.TestCase):
    def _create_valid_synthetic_dataset(self, root: Path) -> None:
        for idx, label in enumerate(SIX_CLASSES):
            class_dir = root / label
            class_dir.mkdir(parents=True, exist_ok=True)
            img = Image.new("RGB", (32, 32), color=(40 * idx, 80, 120))
            img.save(class_dir / f"sample_{label}.png", format="PNG")

    def test_rejects_missing_empty_unknown_unsupported_and_corrupt_datasets(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)

            # 1. Missing class directory
            missing_dir = base / "missing_class"
            self._create_valid_synthetic_dataset(missing_dir)
            (missing_dir / "shoes" / "sample_shoes.png").unlink()
            (missing_dir / "shoes").rmdir()
            with self.assertRaises(evaluate.DatasetValidationError):
                evaluate.discover_and_validate_dataset(missing_dir, SIX_CLASSES)

            # 2. Empty class directory
            empty_dir = base / "empty_class"
            self._create_valid_synthetic_dataset(empty_dir)
            (empty_dir / "shorts" / "sample_shorts.png").unlink()
            with self.assertRaises(evaluate.DatasetValidationError):
                evaluate.discover_and_validate_dataset(empty_dir, SIX_CLASSES)

            # 3. Unknown extra directory
            unknown_dir = base / "unknown_class"
            self._create_valid_synthetic_dataset(unknown_dir)
            (unknown_dir / "blazer").mkdir()
            with self.assertRaises(evaluate.DatasetValidationError):
                evaluate.discover_and_validate_dataset(unknown_dir, SIX_CLASSES)

            # 4. Unsupported file extension
            bad_ext_dir = base / "bad_ext"
            self._create_valid_synthetic_dataset(bad_ext_dir)
            (bad_ext_dir / "shirt" / "notes.txt").write_text("not an image", encoding="utf-8")
            with self.assertRaises(evaluate.DatasetValidationError):
                evaluate.discover_and_validate_dataset(bad_ext_dir, SIX_CLASSES)

            # 5. Corrupt image bytes must NEVER be silently skipped
            corrupt_dir = base / "corrupt_img"
            self._create_valid_synthetic_dataset(corrupt_dir)
            (corrupt_dir / "pants" / "broken.jpg").write_bytes(b"not-a-valid-jpeg")
            with self.assertRaises(evaluate.DatasetValidationError):
                evaluate.discover_and_validate_dataset(corrupt_dir, SIX_CLASSES)


class OfflineModelAndArtifactTests(unittest.TestCase):
    def test_offline_local_model_load_class_mapping_and_synthetic_fixture_artifacts(self) -> None:
        # Enforce strict offline Hugging Face mode during verification
        prev_hf_offline = os.environ.get("HF_HUB_OFFLINE")
        prev_tf_offline = os.environ.get("TRANSFORMERS_OFFLINE")
        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"

        try:
            vybe_main._load_classifier()
            assert vybe_main.id_to_class is not None

            ordered_labels = evaluate.get_ordered_model_labels(vybe_main.id_to_class)
            self.assertEqual(ordered_labels, SIX_CLASSES)

            config_path = vybe_main.LOCAL_MODEL_DIR / "config.json"
            with config_path.open("r", encoding="utf-8") as f:
                cfg = json.load(f)
            self.assertEqual(
                [cfg["id2label"][str(i)] for i in range(6)],
                SIX_CLASSES,
            )

            # Verify full evaluate_directory -> CPU inference -> 5 output files using
            # a minimal 6-image SYNTHETIC unit-test fixture (not a real benchmark).
            with tempfile.TemporaryDirectory() as tmp:
                tmp_path = Path(tmp)
                synth_data = tmp_path / "synthetic_fixture_data"
                output_dir = tmp_path / "synthetic_outputs"

                for idx, label in enumerate(SIX_CLASSES):
                    cdir = synth_data / label
                    cdir.mkdir(parents=True, exist_ok=True)
                    img = Image.new("RGB", (64, 64), color=(30 * idx, 100, 180))
                    img.save(cdir / f"fixture_{label}.png", format="PNG")

                report = evaluate.evaluate_directory(
                    data_dir=synth_data,
                    output_dir=output_dir,
                    batch_size=4,
                    warmup_iterations=1,
                    measured_iterations=2,
                )

                self.assertEqual(report["dataset"]["evaluated_samples"], 6)
                self.assertEqual(report["cpu_latency"]["device"], "cpu")
                self.assertEqual(report["cpu_latency"]["warmup_iterations"], 1)
                self.assertEqual(report["cpu_latency"]["measured_iterations"], 2)
                self.assertGreater(report["cpu_latency"]["per_image_ms"]["mean"], 0.0)

                expected_files = [
                    "evaluation_results.json",
                    "per_class_metrics.csv",
                    "threshold_analysis.csv",
                    "confusion_matrix.csv",
                    "reliability_bins.csv",
                ]
                for fname in expected_files:
                    fpath = output_dir / fname
                    self.assertTrue(fpath.is_file(), f"Missing output file: {fname}")

                with (output_dir / "threshold_analysis.csv").open(
                    "r", encoding="utf-8"
                ) as f:
                    thresh_rows = list(csv.DictReader(f))
                self.assertEqual(len(thresh_rows), 9)
                self.assertEqual(thresh_rows[0]["threshold"], "0.50")
                self.assertEqual(thresh_rows[-1]["threshold"], "0.90")
                self.assertEqual(
                    sum(r["is_runtime_default"] == "True" for r in thresh_rows), 1
                )

                with (output_dir / "confusion_matrix.csv").open(
                    "r", encoding="utf-8"
                ) as f:
                    cm_rows = list(csv.reader(f))
                self.assertEqual(len(cm_rows), 7)  # header + 6 classes

                with (output_dir / "reliability_bins.csv").open(
                    "r", encoding="utf-8"
                ) as f:
                    bin_rows = list(csv.DictReader(f))
                self.assertEqual(len(bin_rows), 10)
        finally:
            if prev_hf_offline is None:
                os.environ.pop("HF_HUB_OFFLINE", None)
            else:
                os.environ["HF_HUB_OFFLINE"] = prev_hf_offline
            if prev_tf_offline is None:
                os.environ.pop("TRANSFORMERS_OFFLINE", None)
            else:
                os.environ["TRANSFORMERS_OFFLINE"] = prev_tf_offline


if __name__ == "__main__":
    unittest.main()

