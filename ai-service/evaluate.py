"""Offline reproducible evaluation utility for VYBE's six-class clothing classifier.

Evaluates `ai-service/models/clothing-classifier/best_model/` on a user-supplied,
independently labelled held-out dataset organized as six class directories:
    <data-dir>/pants/
    <data-dir>/shirt/
    <data-dir>/shoes/
    <data-dir>/shorts/
    <data-dir>/sweater/
    <data-dir>/top/

Reuses preprocessing, local offline checkpoint loading, class index mappings,
confidence threshold (`0.65`), and `top` manual-review policy directly from
`ai-service/main.py` without modifying inference behavior or downloading assets.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import statistics
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Sequence

import torch
import transformers
from PIL import Image, UnidentifiedImageError

AI_SERVICE_DIR = Path(__file__).resolve().parent
if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))

import main as vybe_main  # noqa: E402

# Ensure Pillow image formats supported by the installed runtime are recognized
# consistently while excluding vector/document formats outside raster inference.
COMMON_RASTER_FORMATS = {
    "JPEG",
    "PNG",
    "WEBP",
    "BMP",
    "TIFF",
    "GIF",
    "MPO",
    "PPM",
}

DEFAULT_BATCH_SIZE = 8
DEFAULT_LATENCY_WARMUP = 2
DEFAULT_LATENCY_RUNS = 10
CALIBRATION_BINS = 10
THRESHOLD_VALUES: tuple[float, ...] = tuple(
    round(0.50 + 0.05 * step, 2) for step in range(9)
)


class DatasetValidationError(ValueError):
    """Raised when the supplied evaluation directory violates input contracts."""


@dataclass(frozen=True)
class EvaluationSample:
    """Single validated, labelled image sample for offline evaluation."""

    path: Path
    relative_path: str
    true_label_index: int
    true_label: str


def get_supported_image_extensions() -> set[str]:
    """Return lowercase file extensions mapped to common Pillow raster formats."""
    Image.init()
    extensions = {
        ext.lower()
        for ext, fmt in Image.registered_extensions().items()
        if fmt in COMMON_RASTER_FORMATS
    }
    extensions.update({".jpg", ".jpeg", ".png", ".webp"})
    return extensions


def get_ordered_model_labels(id_to_class: dict[int, str]) -> list[str]:
    """Return class names ordered strictly by model index `0..N-1`."""
    expected = list(range(len(id_to_class)))
    if sorted(id_to_class.keys()) != expected:
        raise ValueError(
            f"Model id_to_class keys must be consecutive 0..{len(id_to_class) - 1}."
        )
    return [id_to_class[idx] for idx in expected]


def validate_and_load_rgb_image(
    image_path: Path,
    supported_extensions: set[str],
    relative_label: str | None = None,
) -> Image.Image:
    """Strictly verify and decode one image file as RGB; never silently skip failures."""
    display_name = relative_label or image_path.name
    if image_path.suffix.lower() not in supported_extensions:
        raise DatasetValidationError(
            f"Unsupported image extension for '{display_name}'. "
            f"Supported extensions: {sorted(supported_extensions)}."
        )

    try:
        with Image.open(image_path) as check_img:
            fmt = check_img.format
            check_img.verify()
        if fmt is not None and fmt.upper() not in COMMON_RASTER_FORMATS:
            raise DatasetValidationError(
                f"Unsupported image container '{fmt}' for '{display_name}'."
            )
        with Image.open(image_path) as source_img:
            return source_img.convert("RGB")
    except DatasetValidationError:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise DatasetValidationError(
            f"Corrupt or unreadable image '{display_name}': {type(exc).__name__}."
        ) from exc


def discover_and_validate_dataset(
    data_dir: Path,
    ordered_labels: Sequence[str],
) -> tuple[list[EvaluationSample], dict[str, int]]:
    """Inspect `<data-dir>/<class>/` structure, validate all files, and return ordered samples."""
    if not data_dir.exists() or not data_dir.is_dir():
        raise DatasetValidationError(
            f"Dataset directory does not exist or is not a directory: '{data_dir}'."
        )

    expected_set = set(ordered_labels)
    label_to_index = {label: idx for idx, label in enumerate(ordered_labels)}
    supported_extensions = get_supported_image_extensions()

    top_entries = sorted(data_dir.iterdir(), key=lambda p: p.name.lower())
    stray_top_files = [p.name for p in top_entries if p.is_file()]
    if stray_top_files:
        raise DatasetValidationError(
            "Dataset root must contain class directories only; found unexpected files: "
            f"{stray_top_files[:5]}"
        )

    actual_dirs = {p.name for p in top_entries if p.is_dir()}
    unknown_dirs = sorted(actual_dirs - expected_set)
    if unknown_dirs:
        raise DatasetValidationError(
            f"Unknown class directory(ies) found: {unknown_dirs}. "
            f"Expected exactly: {list(ordered_labels)}."
        )

    missing_dirs = sorted(expected_set - actual_dirs)
    if missing_dirs:
        raise DatasetValidationError(
            f"Missing required class directory(ies): {missing_dirs}. "
            f"All six classes ({list(ordered_labels)}) are required."
        )

    samples: list[EvaluationSample] = []
    class_counts: dict[str, int] = {}

    for label in ordered_labels:
        class_dir = data_dir / label
        entries = sorted(class_dir.iterdir(), key=lambda p: p.name.lower())
        nested_dirs = [p.name for p in entries if p.is_dir()]
        if nested_dirs:
            raise DatasetValidationError(
                f"Unexpected subdirectory(ies) inside class '{label}': {nested_dirs}."
            )

        files = [p for p in entries if p.is_file()]
        if not files:
            raise DatasetValidationError(
                f"Class directory '{label}' contains 0 images; all six classes must be non-empty."
            )

        for file_path in files:
            rel_path = f"{label}/{file_path.name}"
            # Verify integrity upfront so corrupt or unsupported files are never skipped
            rgb_img = validate_and_load_rgb_image(
                file_path, supported_extensions, relative_label=rel_path
            )
            rgb_img.close()
            samples.append(
                EvaluationSample(
                    path=file_path,
                    relative_path=rel_path,
                    true_label_index=label_to_index[label],
                    true_label=label,
                )
            )
        class_counts[label] = len(files)

    return samples, class_counts


def compute_confusion_matrix(
    y_true: Sequence[int],
    y_pred: Sequence[int],
    num_classes: int,
) -> list[list[int]]:
    """Compute a `num_classes × num_classes` confusion matrix (`matrix[true][pred]`)."""
    if len(y_true) != len(y_pred):
        raise ValueError("y_true and y_pred must have equal length.")
    matrix = [[0 for _ in range(num_classes)] for _ in range(num_classes)]
    for t_idx, p_idx in zip(y_true, y_pred):
        if not (0 <= t_idx < num_classes) or not (0 <= p_idx < num_classes):
            raise ValueError(f"Label index out of range 0..{num_classes - 1}.")
        matrix[t_idx][p_idx] += 1
    return matrix


def compute_classification_metrics(
    y_true: Sequence[int],
    y_pred: Sequence[int],
    ordered_labels: Sequence[str],
    vybe_mapping: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Compute overall accuracy, macro metrics, per-class precision/recall/F1, and 6×6 matrix."""
    num_classes = len(ordered_labels)
    total_samples = len(y_true)
    matrix = compute_confusion_matrix(y_true, y_pred, num_classes)

    per_class: list[dict[str, Any]] = []
    for idx, label in enumerate(ordered_labels):
        tp = matrix[idx][idx]
        fp = sum(matrix[row][idx] for row in range(num_classes) if row != idx)
        fn = sum(matrix[idx][col] for col in range(num_classes) if col != idx)
        support = sum(matrix[idx])

        precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (
            (2.0 * precision * recall) / (precision + recall)
            if (precision + recall) > 0
            else 0.0
        )

        entry: dict[str, Any] = {
            "class_index": idx,
            "class_name": label,
            "support": support,
            "precision": precision,
            "recall": recall,
            "f1": f1,
        }
        if vybe_mapping is not None:
            entry["runtime_vybe_category"] = vybe_mapping.get(label)
        per_class.append(entry)

    correct = sum(matrix[idx][idx] for idx in range(num_classes))
    accuracy = correct / total_samples if total_samples > 0 else 0.0
    macro_precision = (
        sum(row["precision"] for row in per_class) / num_classes
        if num_classes > 0
        else 0.0
    )
    macro_recall = (
        sum(row["recall"] for row in per_class) / num_classes
        if num_classes > 0
        else 0.0
    )
    macro_f1 = (
        sum(row["f1"] for row in per_class) / num_classes
        if num_classes > 0
        else 0.0
    )

    return {
        "total_images": total_samples,
        "correct_predictions": correct,
        "accuracy": accuracy,
        "macro_precision": macro_precision,
        "macro_recall": macro_recall,
        "macro_f1": macro_f1,
        "per_class": per_class,
        "confusion_matrix": {
            "labels": list(ordered_labels),
            "matrix": matrix,
        },
    }


def compute_ece_and_reliability_bins(
    y_true: Sequence[int],
    y_pred: Sequence[int],
    confidences: Sequence[float],
    num_bins: int = CALIBRATION_BINS,
) -> dict[str, Any]:
    """Compute Expected Calibration Error (ECE) using equal-width bins over [0.0, 1.0]."""
    if not (len(y_true) == len(y_pred) == len(confidences)):
        raise ValueError("y_true, y_pred, and confidences must have equal length.")
    if num_bins <= 0:
        raise ValueError("num_bins must be a positive integer.")

    total = len(y_true)
    bin_conf_sums = [0.0 for _ in range(num_bins)]
    bin_acc_sums = [0.0 for _ in range(num_bins)]
    bin_counts = [0 for _ in range(num_bins)]

    for t_idx, p_idx, raw_conf in zip(y_true, y_pred, confidences):
        conf = max(0.0, min(1.0, float(raw_conf)))
        # Map [0.0, 0.1)->0, ..., [0.9, 1.0]->9 cleanly
        bin_idx = min(int(conf * num_bins), num_bins - 1)
        bin_counts[bin_idx] += 1
        bin_conf_sums[bin_idx] += conf
        if t_idx == p_idx:
            bin_acc_sums[bin_idx] += 1.0

    bins: list[dict[str, Any]] = []
    ece = 0.0
    for b in range(num_bins):
        lower = round(b / num_bins, 4)
        upper = round((b + 1) / num_bins, 4)
        count = bin_counts[b]
        if count == 0:
            bins.append(
                {
                    "bin_index": b,
                    "bin_lower": lower,
                    "bin_upper": upper,
                    "sample_count": 0,
                    "mean_confidence": None,
                    "observed_accuracy": None,
                    "calibration_gap": None,
                    "ece_contribution": 0.0,
                }
            )
            continue

        mean_conf = bin_conf_sums[b] / count
        obs_acc = bin_acc_sums[b] / count
        gap = abs(obs_acc - mean_conf)
        contrib = (count / total) * gap if total > 0 else 0.0
        ece += contrib
        bins.append(
            {
                "bin_index": b,
                "bin_lower": lower,
                "bin_upper": upper,
                "sample_count": count,
                "mean_confidence": mean_conf,
                "observed_accuracy": obs_acc,
                "calibration_gap": gap,
                "ece_contribution": contrib,
            }
        )

    return {
        "binning_method": f"{num_bins} equal-width confidence bins over [0.0, 1.0]",
        "num_bins": num_bins,
        "ece": ece,
        "bins": bins,
    }


def compute_threshold_sensitivity(
    y_true: Sequence[int],
    y_pred: Sequence[int],
    confidences: Sequence[float],
    ordered_labels: Sequence[str],
    manual_review_labels: set[str] | frozenset[str] = vybe_main.MANUAL_SELECTION_REQUIRED_LABELS,
    thresholds: Sequence[float] = THRESHOLD_VALUES,
    runtime_threshold: float = vybe_main.CONFIDENCE_THRESHOLD,
) -> list[dict[str, Any]]:
    """Evaluate automated acceptance coverage and accuracy across thresholds 0.50..0.90.

    Matches `ai-service/main.py` manual-review semantics:
      - Any sample whose predicted class is in `manual_review_labels` (e.g. `top`)
        ALWAYS requires manual review, regardless of confidence.
      - Any sample with `confidence < threshold` requires manual review.
      - All remaining samples are automatically accepted.
    """
    if not (len(y_true) == len(y_pred) == len(confidences)):
        raise ValueError("y_true, y_pred, and confidences must have equal length.")

    total_samples = len(y_true)
    results: list[dict[str, Any]] = []

    for raw_thresh in thresholds:
        threshold = round(float(raw_thresh), 2)
        accepted_count = 0
        accepted_correct = 0
        below_threshold_count = 0
        top_class_count = 0
        top_and_below_overlap_count = 0

        for t_idx, p_idx, conf in zip(y_true, y_pred, confidences):
            pred_label = ordered_labels[p_idx]
            is_manual_class = pred_label in manual_review_labels
            is_below_threshold = float(conf) < threshold

            if is_manual_class:
                top_class_count += 1
            if is_below_threshold:
                below_threshold_count += 1
            if is_manual_class and is_below_threshold:
                top_and_below_overlap_count += 1

            if not is_manual_class and not is_below_threshold:
                accepted_count += 1
                if t_idx == p_idx:
                    accepted_correct += 1

        review_count = total_samples - accepted_count
        coverage = accepted_count / total_samples if total_samples > 0 else 0.0
        accepted_accuracy = (
            accepted_correct / accepted_count if accepted_count > 0 else None
        )

        results.append(
            {
                "threshold": threshold,
                "is_runtime_default": math.isclose(
                    threshold, runtime_threshold, rel_tol=0.0, abs_tol=1e-6
                ),
                "total_samples": total_samples,
                "automatically_accepted": accepted_count,
                "manual_review_required": review_count,
                "acceptance_coverage": coverage,
                "accepted_accuracy": accepted_accuracy,
                "below_threshold_count": below_threshold_count,
                "top_class_count": top_class_count,
                "top_and_below_threshold_overlap_count": top_and_below_overlap_count,
            }
        )

    return results


def _percentile(sorted_values: Sequence[float], q: float) -> float:
    """Compute linear-interpolated percentile `q` in [0, 100] from sorted values."""
    if not sorted_values:
        return 0.0
    if len(sorted_values) == 1:
        return float(sorted_values[0])
    pos = (q / 100.0) * (len(sorted_values) - 1)
    lo = int(math.floor(pos))
    hi = int(math.ceil(pos))
    if lo == hi:
        return float(sorted_values[lo])
    frac = pos - lo
    return float(sorted_values[lo] + frac * (sorted_values[hi] - sorted_values[lo]))


def summarize_latency_ms(batch_durations_ms: Sequence[float], batch_size: int) -> dict[str, Any]:
    """Summarize per-batch and derived per-image CPU latency (mean, p50, p95)."""
    sorted_batch = sorted(float(v) for v in batch_durations_ms)
    per_image = [v / max(1, batch_size) for v in sorted_batch]
    return {
        "per_batch_ms": {
            "mean": statistics.mean(sorted_batch) if sorted_batch else 0.0,
            "p50": _percentile(sorted_batch, 50.0),
            "p95": _percentile(sorted_batch, 95.0),
        },
        "per_image_ms": {
            "mean": statistics.mean(per_image) if per_image else 0.0,
            "p50": _percentile(per_image, 50.0),
            "p95": _percentile(per_image, 95.0),
        },
    }


def run_offline_inference(
    samples: Sequence[EvaluationSample],
    processor: Any,
    model: Any,
    batch_size: int,
    warmup_iterations: int = DEFAULT_LATENCY_WARMUP,
    measured_iterations: int = DEFAULT_LATENCY_RUNS,
) -> tuple[list[int], list[float], float, dict[str, Any]]:
    """Run CPU inference over `samples` and measure warm-up-excluded batch latency."""
    if batch_size <= 0:
        raise ValueError("batch_size must be a positive integer.")

    y_pred: list[int] = []
    confidences: list[float] = []
    total_nll = 0.0
    supported_extensions = get_supported_image_extensions()

    first_batch_inputs = None

    with torch.inference_mode():
        for start in range(0, len(samples), batch_size):
            batch_samples = samples[start : start + batch_size]
            pil_images = [
                validate_and_load_rgb_image(
                    sample.path,
                    supported_extensions,
                    relative_label=sample.relative_path,
                )
                for sample in batch_samples
            ]
            inputs = processor(images=pil_images, return_tensors="pt")
            if first_batch_inputs is None:
                first_batch_inputs = {
                    "pixel_values": inputs["pixel_values"].clone()
                }
            logits = model(**inputs).logits
            probs = torch.softmax(logits, dim=-1)
            log_probs = torch.log_softmax(logits, dim=-1)

            for row_idx, sample in enumerate(batch_samples):
                row_probs = probs[row_idx]
                pred_idx = int(torch.argmax(row_probs).item())
                conf = float(row_probs[pred_idx].item())
                y_pred.append(pred_idx)
                confidences.append(conf)
                total_nll += float(-log_probs[row_idx, sample.true_label_index].item())

            for img in pil_images:
                img.close()

        # Measure controlled CPU model forward latency separately from disk I/O
        latency_batch_size = (
            int(first_batch_inputs["pixel_values"].shape[0])
            if first_batch_inputs is not None
            else 0
        )
        batch_durations_ms: list[float] = []
        if first_batch_inputs is not None:
            for _ in range(max(0, warmup_iterations)):
                _ = model(**first_batch_inputs)
            for _ in range(max(1, measured_iterations)):
                t0 = time.perf_counter()
                _ = model(**first_batch_inputs)
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                batch_durations_ms.append(elapsed_ms)

    avg_loss = total_nll / len(samples) if samples else 0.0
    latency_summary = {
        "device": "cpu",
        "methodology": (
            "Measures CPU model forward pass latency on preprocessed tensors "
            f"(batch size = {latency_batch_size}) using time.perf_counter() under "
            "torch.inference_mode(), after excluding warm-up passes. Does not include "
            "network upload or mobile-device execution; values do not represent mobile-device latency."
        ),
        "configured_batch_size": batch_size,
        "measured_batch_size": latency_batch_size,
        "warmup_iterations": max(0, warmup_iterations),
        "measured_iterations": max(1, measured_iterations),
        **summarize_latency_ms(batch_durations_ms, max(1, latency_batch_size)),
    }
    return y_pred, confidences, avg_loss, latency_summary


def build_evaluation_report(
    *,
    dataset_label: str,
    class_counts: dict[str, int],
    ordered_labels: Sequence[str],
    y_true: Sequence[int],
    y_pred: Sequence[int],
    confidences: Sequence[float],
    avg_loss: float | None,
    cpu_latency: dict[str, Any],
    vybe_mapping: dict[str, str] = vybe_main.VYBE_CATEGORY_BY_MODEL_LABEL,
    runtime_threshold: float = vybe_main.CONFIDENCE_THRESHOLD,
    manual_review_labels: set[str] | frozenset[str] = vybe_main.MANUAL_SELECTION_REQUIRED_LABELS,
    transformers_version: str | None = None,
) -> dict[str, Any]:
    """Assemble full structured evaluation output JSON dictionary."""
    classification = compute_classification_metrics(
        y_true=y_true,
        y_pred=y_pred,
        ordered_labels=ordered_labels,
        vybe_mapping=vybe_mapping,
    )
    calibration = compute_ece_and_reliability_bins(
        y_true=y_true,
        y_pred=y_pred,
        confidences=confidences,
        num_bins=CALIBRATION_BINS,
    )
    thresholds = compute_threshold_sensitivity(
        y_true=y_true,
        y_pred=y_pred,
        confidences=confidences,
        ordered_labels=ordered_labels,
        manual_review_labels=manual_review_labels,
        thresholds=THRESHOLD_VALUES,
        runtime_threshold=runtime_threshold,
    )

    return {
        "evaluated_at_utc": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "dataset_name": dataset_label,
            "evaluated_samples": classification["total_images"],
            "class_counts": dict(class_counts),
            "independence_assumption": (
                "Assumes the supplied dataset is an independently labelled held-out test set, "
                "separate from training and validation data."
            ),
        },
        "model": {
            "architecture": "ViTForImageClassification",
            "backbone": "google/vit-base-patch16-224-in21k",
            "local_checkpoint_dir": "models/clothing-classifier/best_model",
            "offline_only": True,
            "class_labels": {
                str(idx): label for idx, label in enumerate(ordered_labels)
            },
            "runtime_vybe_mapping": dict(vybe_mapping),
            "runtime_confidence_threshold": runtime_threshold,
            "manual_selection_required_labels": sorted(manual_review_labels),
            "transformers_version_runtime": transformers_version or transformers.__version__,
            "torch_version_runtime": torch.__version__,
        },
        "overall_metrics": {
            "accuracy": classification["accuracy"],
            "macro_precision": classification["macro_precision"],
            "macro_recall": classification["macro_recall"],
            "macro_f1": classification["macro_f1"],
            "cross_entropy_loss": avg_loss,
        },
        "per_class_metrics": classification["per_class"],
        "confusion_matrix": classification["confusion_matrix"],
        "calibration": calibration,
        "threshold_analysis": {
            "definitions": {
                "automatically_accepted": (
                    "Samples with predicted_label not in manual_selection_required_labels "
                    "and confidence >= threshold."
                ),
                "manual_review_required": "total_samples - automatically_accepted.",
                "acceptance_coverage": "automatically_accepted / total_samples.",
                "accepted_accuracy": (
                    "correct_among_automatically_accepted / automatically_accepted "
                    "(null when automatically_accepted == 0)."
                ),
                "below_threshold_count": "Samples with confidence < threshold.",
                "top_class_count": (
                    "Samples predicted as 'top' (always requires manual selection regardless "
                    "of confidence)."
                ),
                "top_and_below_threshold_overlap_count": (
                    "Samples predicted as 'top' that also had confidence < threshold; "
                    "included so manual_review_required == below_threshold_count + top_class_count - overlap."
                ),
            },
            "thresholds": thresholds,
        },
        "cpu_latency": cpu_latency,
    }


def _fmt_float(value: float | None, digits: int = 6) -> str:
    if value is None:
        return ""
    return f"{value:.{digits}f}"


def write_evaluation_artifacts(output_dir: Path, report: dict[str, Any]) -> dict[str, Path]:
    """Write JSON + four CSV artifacts cleanly into `output_dir`."""
    output_dir.mkdir(parents=True, exist_ok=True)
    written: dict[str, Path] = {}

    json_path = output_dir / "evaluation_results.json"
    with json_path.open("w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    written["evaluation_results.json"] = json_path

    # 1. per_class_metrics.csv
    per_class_path = output_dir / "per_class_metrics.csv"
    with per_class_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "class_index",
                "class_name",
                "runtime_vybe_category",
                "support",
                "precision",
                "recall",
                "f1",
            ],
        )
        writer.writeheader()
        for row in report["per_class_metrics"]:
            writer.writerow(
                {
                    "class_index": row["class_index"],
                    "class_name": row["class_name"],
                    "runtime_vybe_category": row.get("runtime_vybe_category", ""),
                    "support": row["support"],
                    "precision": _fmt_float(row["precision"]),
                    "recall": _fmt_float(row["recall"]),
                    "f1": _fmt_float(row["f1"]),
                }
            )
    written["per_class_metrics.csv"] = per_class_path

    # 2. threshold_analysis.csv
    thresh_path = output_dir / "threshold_analysis.csv"
    with thresh_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "threshold",
                "is_runtime_default",
                "total_samples",
                "automatically_accepted",
                "manual_review_required",
                "acceptance_coverage",
                "accepted_accuracy",
                "below_threshold_count",
                "top_class_count",
                "top_and_below_threshold_overlap_count",
            ],
        )
        writer.writeheader()
        for row in report["threshold_analysis"]["thresholds"]:
            writer.writerow(
                {
                    "threshold": f"{row['threshold']:.2f}",
                    "is_runtime_default": row["is_runtime_default"],
                    "total_samples": row["total_samples"],
                    "automatically_accepted": row["automatically_accepted"],
                    "manual_review_required": row["manual_review_required"],
                    "acceptance_coverage": _fmt_float(row["acceptance_coverage"]),
                    "accepted_accuracy": _fmt_float(row["accepted_accuracy"]),
                    "below_threshold_count": row["below_threshold_count"],
                    "top_class_count": row["top_class_count"],
                    "top_and_below_threshold_overlap_count": row[
                        "top_and_below_threshold_overlap_count"
                    ],
                }
            )
    written["threshold_analysis.csv"] = thresh_path

    # 3. confusion_matrix.csv
    cm_path = output_dir / "confusion_matrix.csv"
    labels = report["confusion_matrix"]["labels"]
    matrix = report["confusion_matrix"]["matrix"]
    with cm_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["true_label\\pred_label", *labels])
        for row_label, counts in zip(labels, matrix):
            writer.writerow([row_label, *counts])
    written["confusion_matrix.csv"] = cm_path

    # 4. reliability_bins.csv
    bins_path = output_dir / "reliability_bins.csv"
    with bins_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "bin_index",
                "bin_lower",
                "bin_upper",
                "sample_count",
                "mean_confidence",
                "observed_accuracy",
                "calibration_gap",
                "ece_contribution",
            ],
        )
        writer.writeheader()
        for row in report["calibration"]["bins"]:
            writer.writerow(
                {
                    "bin_index": row["bin_index"],
                    "bin_lower": f"{row['bin_lower']:.2f}",
                    "bin_upper": f"{row['bin_upper']:.2f}",
                    "sample_count": row["sample_count"],
                    "mean_confidence": _fmt_float(row["mean_confidence"]),
                    "observed_accuracy": _fmt_float(row["observed_accuracy"]),
                    "calibration_gap": _fmt_float(row["calibration_gap"]),
                    "ece_contribution": _fmt_float(row["ece_contribution"]),
                }
            )
    written["reliability_bins.csv"] = bins_path

    return written


def evaluate_directory(
    data_dir: Path,
    output_dir: Path,
    batch_size: int = DEFAULT_BATCH_SIZE,
    warmup_iterations: int = DEFAULT_LATENCY_WARMUP,
    measured_iterations: int = DEFAULT_LATENCY_RUNS,
) -> dict[str, Any]:
    """Load local offline ViT checkpoint, evaluate `data_dir`, and save artifacts."""
    vybe_main._load_classifier()
    assert vybe_main.processor is not None
    assert vybe_main.model is not None
    assert vybe_main.id_to_class is not None

    ordered_labels = get_ordered_model_labels(vybe_main.id_to_class)
    samples, class_counts = discover_and_validate_dataset(data_dir, ordered_labels)

    y_true = [s.true_label_index for s in samples]
    y_pred, confidences, avg_loss, cpu_latency = run_offline_inference(
        samples=samples,
        processor=vybe_main.processor,
        model=vybe_main.model,
        batch_size=batch_size,
        warmup_iterations=warmup_iterations,
        measured_iterations=measured_iterations,
    )

    report = build_evaluation_report(
        dataset_label=data_dir.name or str(data_dir),
        class_counts=class_counts,
        ordered_labels=ordered_labels,
        y_true=y_true,
        y_pred=y_pred,
        confidences=confidences,
        avg_loss=avg_loss,
        cpu_latency=cpu_latency,
    )
    write_evaluation_artifacts(output_dir, report)
    return report


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Evaluate VYBE's offline six-class clothing classifier on an "
            "independently labelled held-out directory dataset."
        )
    )
    parser.add_argument(
        "--data-dir",
        required=True,
        type=Path,
        help="Path to labelled held-out dataset directory containing six class folders.",
    )
    parser.add_argument(
        "--output-dir",
        required=True,
        type=Path,
        help="Directory where JSON and CSV evaluation artifacts will be written.",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=DEFAULT_BATCH_SIZE,
        help=f"Inference batch size on CPU (default: {DEFAULT_BATCH_SIZE}).",
    )
    parser.add_argument(
        "--latency-warmup",
        type=int,
        default=DEFAULT_LATENCY_WARMUP,
        help=f"Unmeasured warm-up iterations for latency timing (default: {DEFAULT_LATENCY_WARMUP}).",
    )
    parser.add_argument(
        "--latency-runs",
        type=int,
        default=DEFAULT_LATENCY_RUNS,
        help=f"Measured CPU inference passes for latency stats (default: {DEFAULT_LATENCY_RUNS}).",
    )
    return parser.parse_args(argv)


def main() -> int:
    args = parse_args()
    try:
        report = evaluate_directory(
            data_dir=args.data_dir,
            output_dir=args.output_dir,
            batch_size=args.batch_size,
            warmup_iterations=args.latency_warmup,
            measured_iterations=args.latency_runs,
        )
    except DatasetValidationError as exc:
        print(f"Dataset validation error: {exc}", file=sys.stderr)
        return 2
    except Exception as exc:
        print(f"Evaluation failed ({type(exc).__name__}): {exc}", file=sys.stderr)
        return 1

    overall = report["overall_metrics"]
    cal = report["calibration"]
    lat_img = report["cpu_latency"]["per_image_ms"]
    print(
        f"Evaluated {report['dataset']['evaluated_samples']} images | "
        f"Accuracy={overall['accuracy']:.4f} | Macro-F1={overall['macro_f1']:.4f} | "
        f"ECE={cal['ece']:.4f} | CPU mean/image={lat_img['mean']:.2f} ms"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

