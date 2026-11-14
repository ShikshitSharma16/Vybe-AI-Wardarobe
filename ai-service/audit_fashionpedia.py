"""Audit a local Fashionpedia annotation JSON file for VYBE's eight labels.

This script reads annotation metadata only. It does not download or open images.
Ambiguous annotations are written to the manifest for human review, not training.

Official annotation files are linked from:
https://github.com/cvdfoundation/fashionpedia#download

Example in Google Colab:
    !python /content/audit_fashionpedia.py \\
        --annotation-json /content/instances_attributes_train2020.json \\
        --source fashionpedia_train2020 \\
        --manifest /content/fashionpedia_candidates.csv
"""

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path


VYBE_LABELS = (
    "shirt",
    "t-shirt",
    "hoodie",
    "sweater",
    "jeans",
    "trousers",
    "shorts",
    "shoes",
)

REVIEW_STATUSES = ("direct", "attribute_derived", "manual_review")


def normalize_name(value):
    """Make taxonomy names easier to compare without changing their meaning."""
    return " ".join(str(value).strip().lower().split())


def attribute_matches_t_shirt(attribute_name):
    """Return True only for an attribute that explicitly mentions a T-shirt."""
    name = normalize_name(attribute_name)
    return "t-shirt" in name or "tshirt" in name


def find_candidate(category_name, attribute_names):
    """Return (VYBE label, review status), or None for unrelated garments."""
    category = normalize_name(category_name)
    attributes = {normalize_name(name) for name in attribute_names}

    if category == "shirt, blouse":
        return "shirt", "direct"

    if category == "top, t-shirt, sweatshirt":
        if "hoodie" in attributes:
            return "hoodie", "attribute_derived"
        if any(attribute_matches_t_shirt(name) for name in attributes):
            return "t-shirt", "attribute_derived"
        # The combined category alone cannot distinguish a tee from a sweatshirt.
        return "t-shirt", "manual_review"

    if category in {"sweater", "cardigan"}:
        return "sweater", "direct"

    if category == "pants":
        if "jeans" in attributes:
            return "jeans", "attribute_derived"
        # Pants without a jeans attribute may be jeans, trousers, leggings, etc.
        return "trousers", "manual_review"

    if category == "shorts":
        return "shorts", "direct"

    if category == "shoe":
        return "shoes", "direct"

    return None


def audit_annotations(annotation_path, source, split, manifest_path):
    """Read taxonomy and annotations, print counts, and write candidate rows."""
    with annotation_path.open("r", encoding="utf-8") as annotation_file:
        data = json.load(annotation_file)

    required_sections = ("categories", "attributes", "images", "annotations")
    missing_sections = [name for name in required_sections if name not in data]
    if missing_sections:
        raise ValueError(
            "This does not look like a Fashionpedia instance-annotation JSON. "
            f"Missing sections: {', '.join(missing_sections)}"
        )

    category_names = {item["id"]: item["name"] for item in data["categories"]}
    attribute_names = {item["id"]: item["name"] for item in data["attributes"]}
    image_by_id = {item["id"]: item for item in data["images"]}
    license_by_id = {
        item.get("id"): item for item in data.get("licenses", [])
    }

    category_instance_counts = defaultdict(int)
    attribute_instance_counts = defaultdict(int)
    candidate_counts = {
        label: {
            status: {"instances": 0, "image_ids": set()}
            for status in REVIEW_STATUSES
        }
        for label in VYBE_LABELS
    }

    manifest_columns = [
        "filename",
        "source",
        "original_image_id",
        "annotation_id",
        "candidate_label",
        "review_status",
        "group_id",
        "split",
        "original_image_url",
        "image_license",
    ]

    with manifest_path.open("w", newline="", encoding="utf-8") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=manifest_columns)
        writer.writeheader()

        for annotation in data["annotations"]:
            category_id = annotation.get("category_id")
            image_id = annotation.get("image_id")
            category_name = category_names.get(category_id, "unknown category")
            category_instance_counts[category_id] += 1

            annotation_attribute_ids = annotation.get("attribute_ids", [])
            names_for_annotation = []
            for attribute_id in annotation_attribute_ids:
                attribute_instance_counts[attribute_id] += 1
                names_for_annotation.append(
                    attribute_names.get(attribute_id, "unknown attribute")
                )

            candidate = find_candidate(category_name, names_for_annotation)
            if candidate is None:
                continue

            candidate_label, review_status = candidate
            candidate_summary = candidate_counts[candidate_label][review_status]
            candidate_summary["instances"] += 1
            candidate_summary["image_ids"].add(image_id)

            image = image_by_id.get(image_id, {})
            license_id = image.get("license")
            license_details = license_by_id.get(license_id)
            if license_details is None:
                image_license = "unknown"
            else:
                license_parts = [f"id={license_id}"]
                if license_details.get("name"):
                    license_parts.append(f"name={license_details['name']}")
                if license_details.get("url"):
                    license_parts.append(f"url={license_details['url']}")
                image_license = "; ".join(license_parts)

            writer.writerow(
                {
                    "filename": image.get("file_name", ""),
                    "source": source,
                    "original_image_id": image_id,
                    "annotation_id": annotation.get("id", ""),
                    "candidate_label": candidate_label,
                    "review_status": review_status,
                    # Keep all crops from one source image in the same later split.
                    "group_id": f"fashionpedia:{image_id}",
                    # Split is supplied by the caller; blank preserves old behavior.
                    "split": split,
                    "original_image_url": image.get("original_url", "") or "",
                    "image_license": image_license,
                }
            )

    print("Fashionpedia category taxonomy and annotation counts")
    for category in data["categories"]:
        category_id = category["id"]
        print(
            f"  id={category_id}: {category['name']} "
            f"({category_instance_counts[category_id]} garment instances)"
        )

    print("\nVYBE-relevant attributes and annotation counts")
    relevant_attributes = []
    for attribute in data["attributes"]:
        name = attribute["name"]
        normalized = normalize_name(name)
        if normalized == "hoodie" or normalized == "jeans" or attribute_matches_t_shirt(name):
            relevant_attributes.append(attribute)

    if relevant_attributes:
        for attribute in relevant_attributes:
            attribute_id = attribute["id"]
            print(
                f"  id={attribute_id}: {attribute['name']} "
                f"({attribute_instance_counts[attribute_id]} garment instances)"
            )
    else:
        print("  No hoodie, jeans, or explicit T-shirt attributes were found.")

    print("\nVYBE candidate counts")
    print("label | review status | garment instances | unique source images")
    for label in VYBE_LABELS:
        for status in REVIEW_STATUSES:
            result = candidate_counts[label][status]
            print(
                f"{label} | {status} | {result['instances']} | "
                f"{len(result['image_ids'])}"
            )

    print(f"\nCandidate manifest written to: {manifest_path}")
    print("Rows marked manual_review are candidates only, not training labels.")
    print("The split column is blank until group-aware splitting is done later.")


def main():
    parser = argparse.ArgumentParser(
        description=(
            "Count Fashionpedia garment annotations that may map to VYBE labels. "
            "No images are downloaded or opened."
        )
    )
    parser.add_argument(
        "--annotation-json",
        required=True,
        type=Path,
        help="Path to a Fashionpedia instances_attributes JSON file already available locally.",
    )
    parser.add_argument(
        "--source",
        default="Fashionpedia",
        help="Source name to record in the CSV manifest (default: Fashionpedia).",
    )
    parser.add_argument(
        "--split",
        choices=("train", "validation"),
        default="",
        help=(
            "Official Fashionpedia split for this annotation file. "
            "Leave blank to preserve the previous default."
        ),
    )
    parser.add_argument(
        "--manifest",
        type=Path,
        default=Path("fashionpedia_vybe_candidates.csv"),
        help="CSV output path (default: fashionpedia_vybe_candidates.csv).",
    )
    args = parser.parse_args()

    if not args.annotation_json.is_file():
        parser.error(f"Annotation JSON not found: {args.annotation_json}")

    audit_annotations(args.annotation_json, args.source, args.split, args.manifest)


if __name__ == "__main__":
    main()
