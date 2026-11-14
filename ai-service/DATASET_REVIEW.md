# VYBE Fashionpedia Pilot Review

This workflow creates a small CSV queue for people to inspect. It does not
download photographs, install packages, train a model, or create a final
training dataset.

## Files

- `audit_fashionpedia.py` reads a local Fashionpedia annotation JSON file and
  creates candidate rows. Its original count logic and original CSV columns are
  preserved. Optional metadata columns record the official image URL and image
  license metadata when those values exist in the JSON.
- `select_fashionpedia_pilot.py` reads separate train and validation candidate
  CSV files and writes a reproducible manual-review CSV.
- `fashionpedia_pilot_review.csv` is a generated output; do not commit or share
  it with image files unless the relevant image terms allow that use.

## Create train and validation candidate manifests

Use the annotation JSON files that are already available locally or in the
user's Colab session. These commands only read annotation metadata:

```text
python audit_fashionpedia.py \
  --annotation-json instances_attributes_train2020.json \
  --source fashionpedia_train2020 \
  --split train \
  --manifest fashionpedia_train_candidates.csv

python audit_fashionpedia.py \
  --annotation-json instances_attributes_val2020.json \
  --source fashionpedia_val2020 \
  --split validation \
  --manifest fashionpedia_validation_candidates.csv
```

The audit script does not fetch either JSON file. Fashionpedia's official
project page links its annotation files and describes the COCO-style JSON
fields. The train/validation input is supplied separately so the split is
explicit in each output row.

## Select the pilot

Run the selector with the two manifests kept separate:

```text
python select_fashionpedia_pilot.py \
  --train-manifest fashionpedia_train_candidates.csv \
  --validation-manifest fashionpedia_validation_candidates.csv \
  --review-csv fashionpedia_pilot_review.csv
```

Sampling uses a fixed random seed of 42. The maximum is 100 candidates per
class, with a smaller cap of 60 for hoodies. If both splits have candidates,
the caps are divided 80% train and 20% validation (80/20 for a 100-item cap;
48/12 for hoodies). The script selects at most one annotation per `group_id`
within each class and split. If a split has fewer unique groups than its quota,
the output is smaller; the unused quota is not moved into the other split.

The selector rejects a group ID appearing in both official input splits. It
does not reassign examples between splits. Keep the validation rows separate;
they are for manual review and later evaluation, never for training.

## Review CSV fields and decisions

The review CSV contains:

- `candidate_label`: label suggested by the annotation audit.
- `reviewed_label`: blank until a person reviews the image.
- `review_status`: `manual_review` for ambiguous audit candidates and
  `pending_review` for direct or attribute-derived candidates.
- `original_image_id`, `annotation_id`, and `group_id`: identifiers that keep
  the candidate connected to its source annotation and image.
- `source`, `split`, and `filename`: source manifest information and official
  split.
- `audit_review_status`: the status originally written by the audit script.
- `original_image_url` and `image_license`: source metadata copied from the
  annotation JSON when present. Missing values remain blank or `unknown`.
- `license_check_status`: starts as `pending_review` when source metadata is
  present and `unknown` when it is missing. It is never automatically approved.

After visually checking an example, a reviewer can enter a VYBE label in
`reviewed_label` and set `review_status` to `accepted` when it matches the
candidate, `corrected` when another VYBE label is correct, or `rejected` when it
is unsuitable or outside the eight classes. Keep ambiguous examples at
`manual_review` until a person makes a decision. Do not use a blank or
`manual_review` row as a training label.

Before any photograph is retrieved, check the image's original source terms
and record one of `allowed_for_project`, `not_permitted`, or `unclear` in
`license_check_status`. The `image_license` field is provenance supplied by
Fashionpedia; it is not proof that an image may be used to train or distribute
a model. Fashionpedia's annotation/ontology terms and the individual image
terms are separate. If the source URL or usage rights are missing or unclear,
do not retrieve or use that photograph until the rights are resolved.

An example can be considered for a later training manifest only after both its
label review and image-use review are complete: `review_status` must be
`accepted` or `corrected`, `reviewed_label` must be one of VYBE's eight labels,
and `license_check_status` must be `allowed_for_project`. This workflow itself
does not make that final manifest.

## View permitted crops in Google Colab

Only after an image's use is confirmed as permitted, a reviewer can place that
individual image in the Colab runtime (or use a previously authorized local
copy). Look up its `original_image_id` and `annotation_id` in the matching
annotation JSON, then use the annotation's `bbox` coordinates to display a
crop with Colab's available Pillow (`PIL`) image tools. A segmentation mask can
give a tighter garment crop, but the bounding box is sufficient for the first
visual label check. Review the crop beside its image ID, annotation ID,
candidate label, and license status.

Do not bulk-fetch photos, retrieve images with unknown or disallowed rights, or
redistribute photographs or crops. No image-viewing code in this project
performs network requests.

## Leakage and later evaluation

All garment annotations from the same original image share its `group_id`; the
selector limits each class/split to one candidate from a group. It also keeps
the official Fashionpedia train and validation inputs separate. If later
photograph access is authorized, check for duplicate or near-duplicate images
across the official splits. Flag duplicates and exclude them from evaluation;
do not move validation examples into training. Augmented versions of a photo
must remain in its original split.
