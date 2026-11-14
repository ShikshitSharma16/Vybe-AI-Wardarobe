"""Create a small, reproducible manual-review queue from audit CSV files.

This script reads CSV metadata only. It does not download images or create a
training dataset. Train and validation manifests must be supplied separately.

Example:
    python select_fashionpedia_pilot.py \\
        --train-manifest fashionpedia_train_candidates.csv \\
        --validation-manifest fashionpedia_validation_candidates.csv \\
        --review-csv fashionpedia_pilot_review.csv
"""

import argparse
import csv
import random
from collections import defaultdict
from pathlib import Path


RANDOM_SEED = 42
MAX_CANDIDATES_PER_CLASS = 100
MAX_HOODIE_CANDIDATES = 60
CLASS_ORDER = (
    "shirt",
    "t-shirt",
    "hoodie",
    "sweater",
    "jeans",
    "trousers",
    "shorts",
    "shoes",
)
SPLIT_ORDER = ("train", "validation")

REQUIRED_INPUT_COLUMNS = {
    "filename",
    "source",
    "original_image_id",
    "annotation_id",
    "candidate_label",
    "review_status",
    "group_id",
}

REVIEW_COLUMNS = [
    "candidate_label",
    "reviewed_label",
    "review_status",
    "original_image_id",
    "annotation_id",
    "group_id",
    "source",
    "split",
    "filename",
    "audit_review_status",
    "license_check_status",
    "original_image_url",
    "image_license",
]


def read_candidates(manifest_path, official_split):
    """Read one split's audit CSV and label it with its official split."""
    candidates = []
    with manifest_path.open("r", newline="", encoding="utf-8-sig") as csv_file:
        reader = csv.DictReader(csv_file)
        if reader.fieldnames is None:
            raise ValueError(f"Manifest has no CSV header: {manifest_path}")

        missing_columns = REQUIRED_INPUT_COLUMNS - set(reader.fieldnames)
        if missing_columns:
            missing = ", ".join(sorted(missing_columns))
            raise ValueError(f"{manifest_path} is missing required columns: {missing}")

        for row in reader:
            row_split = (row.get("split") or "").strip()
            if row_split and row_split != official_split:
                raise ValueError(
                    f"{manifest_path} contains split={row_split!r}, but it was "
                    f"provided as the official {official_split} manifest."
                )

            label = (row.get("candidate_label") or "").strip()
            if label not in CLASS_ORDER:
                raise ValueError(
                    f"Unknown candidate label {label!r} in {manifest_path}."
                )

            group_id = (row.get("group_id") or "").strip()
            if not group_id:
                raise ValueError(
                    f"A candidate has no group_id in {manifest_path}; "
                    "cannot safely limit samples by source image."
                )

            candidate = dict(row)
            candidate["candidate_label"] = label
            candidate["group_id"] = group_id
            candidate["split"] = official_split
            candidate["audit_review_status"] = (
                row.get("review_status") or "unknown"
            ).strip()
            candidate["original_image_url"] = (
                row.get("original_image_url") or ""
            ).strip()
            candidate["image_license"] = (
                row.get("image_license") or "unknown"
            ).strip()
            candidates.append(candidate)

    return candidates


def initial_review_status(audit_status):
    """Keep ambiguity visible; never mark a sampled candidate as accepted."""
    if audit_status == "manual_review":
        return "manual_review"
    return "pending_review"


def license_review_status(original_image_url, image_license):
    """Record whether provenance is present, without approving usage rights."""
    if not original_image_url or not image_license or image_license == "unknown":
        return "unknown"
    return "pending_review"


def quota_for(label, split):
    """Reserve 80% of the cap for train and 20% for validation."""
    class_cap = (
        MAX_HOODIE_CANDIDATES if label == "hoodie" else MAX_CANDIDATES_PER_CLASS
    )
    train_quota = int(class_cap * 0.8)
    if split == "train":
        return train_quota
    return class_cap - train_quota


def sample_one_per_group(candidates, limit, rng):
    """Pick no more than one annotation for each source-image group."""
    rows_by_group = defaultdict(list)
    for candidate in candidates:
        rows_by_group[candidate["group_id"]].append(candidate)

    # Sorting makes the same seed reproducible even if CSV row order changes.
    group_ids = sorted(rows_by_group)
    one_row_per_group = []
    for group_id in group_ids:
        rows = sorted(
            rows_by_group[group_id],
            key=lambda row: str(row.get("annotation_id", "")),
        )
        one_row_per_group.append(rng.choice(rows))

    if len(one_row_per_group) <= limit:
        return one_row_per_group
    return rng.sample(one_row_per_group, limit)


def select_pilot(train_candidates, validation_candidates):
    """Sample each class and official split independently with a fixed seed."""
    rng = random.Random(RANDOM_SEED)
    candidates_by_split_and_label = {
        split: {label: [] for label in CLASS_ORDER}
        for split in SPLIT_ORDER
    }

    for candidate in train_candidates:
        candidates_by_split_and_label["train"][candidate["candidate_label"]].append(
            candidate
        )
    for candidate in validation_candidates:
        candidates_by_split_and_label["validation"][
            candidate["candidate_label"]
        ].append(candidate)

    selected = []
    for label in CLASS_ORDER:
        for split in SPLIT_ORDER:
            pool = candidates_by_split_and_label[split][label]
            selected.extend(sample_one_per_group(pool, quota_for(label, split), rng))
    return selected


def write_review_csv(review_path, selected_candidates):
    """Write candidates for people to review; never writes accepted labels."""
    with review_path.open("w", newline="", encoding="utf-8") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=REVIEW_COLUMNS)
        writer.writeheader()

        for candidate in selected_candidates:
            image_url = candidate["original_image_url"]
            image_license = candidate["image_license"]
            writer.writerow(
                {
                    "candidate_label": candidate["candidate_label"],
                    "reviewed_label": "",
                    "review_status": initial_review_status(
                        candidate["audit_review_status"]
                    ),
                    "original_image_id": candidate.get("original_image_id", ""),
                    "annotation_id": candidate.get("annotation_id", ""),
                    "group_id": candidate["group_id"],
                    "source": candidate.get("source", ""),
                    "split": candidate["split"],
                    "filename": candidate.get("filename", ""),
                    "audit_review_status": candidate["audit_review_status"],
                    "license_check_status": license_review_status(
                        image_url, image_license
                    ),
                    "original_image_url": image_url,
                    "image_license": image_license,
                }
            )


def main():
    parser = argparse.ArgumentParser(
        description=(
            "Select a small Fashionpedia review pilot from separate official "
            "train and validation candidate manifests. No images are downloaded."
        )
    )
    parser.add_argument(
        "--train-manifest",
        required=True,
        type=Path,
        help="Candidate CSV generated from Fashionpedia's official training annotations.",
    )
    parser.add_argument(
        "--validation-manifest",
        required=True,
        type=Path,
        help="Candidate CSV generated from Fashionpedia's official validation annotations.",
    )
    parser.add_argument(
        "--review-csv",
        type=Path,
        default=Path("fashionpedia_pilot_review.csv"),
        help="Review CSV output path (default: fashionpedia_pilot_review.csv).",
    )
    args = parser.parse_args()

    for manifest_path in (args.train_manifest, args.validation_manifest):
        if not manifest_path.is_file():
            parser.error(f"Candidate manifest not found: {manifest_path}")

    train_candidates = read_candidates(args.train_manifest, "train")
    validation_candidates = read_candidates(args.validation_manifest, "validation")

    group_splits = {}
    for split, candidates in (
        ("train", train_candidates),
        ("validation", validation_candidates),
    ):
        for candidate in candidates:
            group_id = candidate["group_id"]
            previous_split = group_splits.get(group_id)
            if previous_split and previous_split != split:
                raise ValueError(
                    f"Group {group_id!r} appears in both official splits. "
                    "Resolve this duplicate before preparing the review pilot."
                )
            group_splits[group_id] = split

    selected = select_pilot(train_candidates, validation_candidates)
    write_review_csv(args.review_csv, selected)

    print(f"Fixed random seed: {RANDOM_SEED}")
    print("Selected review candidates by class and official split:")
    for label in CLASS_ORDER:
        for split in SPLIT_ORDER:
            count = sum(
                candidate["candidate_label"] == label
                and candidate["split"] == split
                for candidate in selected
            )
            print(f"  {label} / {split}: {count}")
    print(f"Review CSV written to: {args.review_csv}")
    print("No candidate is automatically approved for training or image use.")


if __name__ == "__main__":
    main()
